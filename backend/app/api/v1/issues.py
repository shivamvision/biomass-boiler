"""Issues raised from the mobile app's diagnose flow, triaged in the admin panel."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Body, HTTPException, Query, status
from sqlalchemy import String, case, cast, delete, func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import AdminUser, CurrentUser, DbSession, Pagination
from app.api.v1.documents import DOCUMENT_LOADS
from app.models.boiler import BoilerModel
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.issue import (
    AssistanceMethod,
    Issue,
    IssuePriority,
    IssueStatus,
    parse_reference,
)
from app.models.taxonomy import FaultType
from app.models.user import User, UserRole
from app.services.notifications import notify_issue_changed, notify_issue_created
from app.schemas.common import Message, Page
from app.schemas.document import DocumentRead
from app.schemas.issue import (
    ConversationBrief,
    IssueCreate,
    IssueDetail,
    IssueDocumentLink,
    IssueRead,
    IssueUpdate,
)

router = APIRouter(prefix="/issues", tags=["issues"])

_ISSUE_LOADS = (
    selectinload(Issue.boiler_model),
    selectinload(Issue.fault_type),
    selectinload(Issue.reporter),
)
_CLOSED_STATES = {IssueStatus.RESOLVED, IssueStatus.CLOSED}


async def _get_issue(db, issue_id: uuid.UUID, user: User, *, detail: bool = False) -> Issue:
    options = list(_ISSUE_LOADS)
    if detail:
        options += [
            selectinload(Issue.documents).options(*DOCUMENT_LOADS),
            selectinload(Issue.conversations),
        ]
    issue = (
        await db.execute(select(Issue).options(*options).where(Issue.id == issue_id))
    ).scalar_one_or_none()
    # Someone else's issue is reported as missing rather than forbidden, so ids
    # can't be probed for existence.
    if issue is None or not _may_access(user, issue):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")
    return issue


def _may_access(user: User, issue: Issue) -> bool:
    return user.role == UserRole.ADMIN or issue.reported_by_id == user.id


async def _ensure_boiler_model(db, model_id: uuid.UUID | None) -> None:
    if model_id is None:
        return
    if (
        await db.execute(select(BoilerModel.id).where(BoilerModel.id == model_id))
    ).scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Boiler model not found")


async def _ensure_fault_type(db, fault_type_id: uuid.UUID | None) -> None:
    if fault_type_id is None:
        return
    if await db.get(FaultType, fault_type_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fault type not found")


def issue_search_filter(term: str):
    term = term.strip()
    pattern = f"%{term}%"
    clauses = [
        Issue.title.ilike(pattern),
        Issue.description.ilike(pattern),
        Issue.serial_number.ilike(pattern),
        Issue.site_name.ilike(pattern),
        cast(Issue.number, String).ilike(pattern),
    ]
    number = parse_reference(term)
    if number is not None:
        clauses.append(Issue.number == number)
    return or_(*clauses)


def visible_issues(user: User):
    """Non-admins only ever see the cases they reported."""
    return [] if user.role == UserRole.ADMIN else [Issue.reported_by_id == user.id]


def _detail(issue: Issue) -> IssueDetail:
    conversations = sorted(
        issue.conversations,
        key=lambda c: c.last_message_at or c.created_at,
        reverse=True,
    )
    return IssueDetail(
        **IssueRead.model_validate(issue).model_dump(),
        documents=[DocumentRead.model_validate(d) for d in issue.documents],
        conversations=[ConversationBrief.model_validate(c) for c in conversations],
    )


@router.get("", response_model=Page[IssueRead])
async def list_issues(
    db: DbSession,
    user: CurrentUser,
    pagination: Pagination,
    search: str | None = Query(None, description="Match reference, title, description, serial, site"),
    status_filter: list[IssueStatus] | None = Query(None, alias="status"),
    priority: IssuePriority | None = None,
    boiler_model_id: uuid.UUID | None = None,
    fault_type_id: uuid.UUID | None = None,
    reported_by_id: uuid.UUID | None = Query(None, description="Admins only"),
    mine: bool = Query(False, description="Only issues I reported (always true for non-admins)"),
    sort: str = Query("created_at", pattern="^(created_at|updated_at|priority|number)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
) -> Page[IssueRead]:
    filters = visible_issues(user)
    if user.role == UserRole.ADMIN and mine:
        filters.append(Issue.reported_by_id == user.id)
    elif reported_by_id is not None:
        filters.append(Issue.reported_by_id == reported_by_id)

    if search:
        filters.append(issue_search_filter(search))
    if status_filter:
        filters.append(Issue.status.in_(status_filter))
    if priority is not None:
        filters.append(Issue.priority == priority)
    if boiler_model_id is not None:
        filters.append(Issue.boiler_model_id == boiler_model_id)
    if fault_type_id is not None:
        filters.append(Issue.fault_type_id == fault_type_id)

    total = (
        await db.execute(select(func.count()).select_from(Issue).where(*filters))
    ).scalar_one()

    if sort == "priority":
        # Stored as text, so rank explicitly: critical first when descending.
        column = case(
            {
                IssuePriority.LOW: 0,
                IssuePriority.MEDIUM: 1,
                IssuePriority.HIGH: 2,
                IssuePriority.CRITICAL: 3,
            },
            value=Issue.priority,
        )
    else:
        column = getattr(Issue, sort)

    issues = list(
        (
            await db.execute(
                select(Issue)
                .options(*_ISSUE_LOADS)
                .where(*filters)
                .order_by(column.desc() if order == "desc" else column.asc(), Issue.number.desc())
                .offset(pagination.offset)
                .limit(pagination.page_size)
            )
        ).scalars()
    )
    return Page[IssueRead](
        items=[IssueRead.model_validate(i) for i in issues],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.post("", response_model=IssueDetail, status_code=status.HTTP_201_CREATED)
async def create_issue(payload: IssueCreate, db: DbSession, user: CurrentUser) -> IssueDetail:
    await _ensure_boiler_model(db, payload.boiler_model_id)
    await _ensure_fault_type(db, payload.fault_type_id)
    data = payload.model_dump(exclude={"conversation_ids", "document_ids"})
    data["title"] = data["title"].strip()

    conversation_ids = list(dict.fromkeys(payload.conversation_ids))
    conversations = []
    if conversation_ids:
        conversations = list(
            (
                await db.execute(
                    select(Conversation).where(
                        Conversation.id.in_(conversation_ids), Conversation.user_id == user.id
                    )
                )
            ).scalars()
        )
        if len(conversations) != len(conversation_ids):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    document_ids = list(dict.fromkeys(payload.document_ids))
    documents = []
    if document_ids:
        documents = list(
            (await db.execute(select(Document).where(Document.id.in_(document_ids)))).scalars()
        )
        if len(documents) != len(document_ids):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    if data["assistance_method"] is None:
        if conversations:
            data["assistance_method"] = AssistanceMethod.AI_ASSISTANT
        elif documents:
            data["assistance_method"] = AssistanceMethod.DOCUMENTATION

    issue = Issue(**data, reported_by_id=user.id, status=IssueStatus.OPEN, documents=documents)
    db.add(issue)
    await db.flush()
    for conversation in conversations:
        conversation.issue_id = issue.id
        if conversation.boiler_model_id is None:
            conversation.boiler_model_id = issue.boiler_model_id
    await db.commit()

    issue_id = issue.id
    db.expire(issue)  # pick up the database-assigned number and timestamps
    issue = await _get_issue(db, issue_id, user, detail=True)
    await notify_issue_created(db, issue, user)
    await db.commit()
    return _detail(issue)


@router.get("/{issue_id}", response_model=IssueDetail)
async def get_issue(issue_id: uuid.UUID, db: DbSession, user: CurrentUser) -> IssueDetail:
    return _detail(await _get_issue(db, issue_id, user, detail=True))


@router.patch("/{issue_id}", response_model=IssueDetail)
async def update_issue(
    issue_id: uuid.UUID, payload: IssueUpdate, db: DbSession, user: CurrentUser
) -> IssueDetail:
    issue = await _get_issue(db, issue_id, user)
    data = payload.model_dump(exclude_unset=True)

    for required in ("title", "description", "status", "priority"):
        if required in data and data[required] is None:
            data.pop(required)
    if "boiler_model_id" in data:
        await _ensure_boiler_model(db, data["boiler_model_id"])
    if "fault_type_id" in data:
        await _ensure_fault_type(db, data["fault_type_id"])

    new_status = data.get("status")
    status_changed = new_status is not None and new_status != issue.status
    priority_changed = data.get("priority") is not None and data["priority"] != issue.priority
    if status_changed:
        if new_status in _CLOSED_STATES and issue.resolved_at is None:
            issue.resolved_at = datetime.now(timezone.utc)
        elif new_status not in _CLOSED_STATES:
            issue.resolved_at = None

    for field, value in data.items():
        setattr(issue, field, value)
    await notify_issue_changed(
        db, issue, user, status_changed=status_changed, priority_changed=priority_changed
    )
    await db.commit()
    db.expire(issue)
    return _detail(await _get_issue(db, issue_id, user, detail=True))


@router.post("/{issue_id}/documents", response_model=IssueDetail)
async def link_document(
    issue_id: uuid.UUID, payload: IssueDocumentLink, db: DbSession, user: CurrentUser
) -> IssueDetail:
    """Record that a document was consulted for this issue. Idempotent."""
    issue = await _get_issue(db, issue_id, user, detail=True)
    if not any(d.id == payload.document_id for d in issue.documents):
        document = await db.get(Document, payload.document_id)
        if document is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        issue.documents.append(document)
        if issue.assistance_method is None:
            issue.assistance_method = AssistanceMethod.DOCUMENTATION
        await db.commit()
        db.expire(issue)
        issue = await _get_issue(db, issue_id, user, detail=True)
    return _detail(issue)


@router.delete("/{issue_id}/documents/{document_id}", response_model=IssueDetail)
async def unlink_document(
    issue_id: uuid.UUID, document_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> IssueDetail:
    issue = await _get_issue(db, issue_id, user, detail=True)
    issue.documents = [d for d in issue.documents if d.id != document_id]
    await db.commit()
    db.expire(issue)
    return _detail(await _get_issue(db, issue_id, user, detail=True))


@router.post("/bulk-delete", response_model=Message)
async def bulk_delete_issues(
    db: DbSession,
    _: AdminUser,
    issue_ids: list[uuid.UUID] = Body(..., embed=True),
) -> Message:
    """Delete several issues at once. Linked conversations are kept, unlinked;
    document links and notifications about the issues go with them."""
    ids = list(dict.fromkeys(issue_ids))
    if not ids:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No issues were selected")
    result = await db.execute(delete(Issue).where(Issue.id.in_(ids)))
    await db.commit()
    deleted = result.rowcount or 0
    detail = f"Deleted {deleted} issue(s). Linked conversations were kept."
    if deleted < len(ids):
        detail += f" {len(ids) - deleted} were already gone."
    return Message(detail=detail)


@router.delete("/{issue_id}", response_model=Message)
async def delete_issue(issue_id: uuid.UUID, db: DbSession, admin: AdminUser) -> Message:
    issue = await _get_issue(db, issue_id, admin)
    reference = issue.reference
    await db.delete(issue)
    await db.commit()
    return Message(detail=f"{reference} deleted. Linked conversations were kept.")
