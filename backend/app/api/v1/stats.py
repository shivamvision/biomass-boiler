"""Dashboard aggregates for the admin panel."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.api.deps import AdminUser, CurrentUser, DbSession
from app.api.v1.documents import DOCUMENT_LOADS
from app.models.boiler import BoilerModel, document_boiler_models
from app.models.document import Document, DocumentChunk, DocumentStatus
from app.models.issue import Issue, IssueStatus
from app.models.taxonomy import DocumentCategoryRecord, FaultType
from app.models.user import User, UserRole
from app.schemas.document import CategoryCount, DocumentRead, DocumentStats
from app.schemas.issue import IssueStats
from app.schemas.stats import FailedDocument, FaultCount, FaultStats, KnowledgeStats
from app.services.storage import storage

router = APIRouter(tags=["dashboard"])


@router.get("/stats", response_model=DocumentStats)
async def dashboard_stats(db: DbSession, _: CurrentUser) -> DocumentStats:
    total_documents = (
        await db.execute(select(func.count()).select_from(Document))
    ).scalar_one()
    total_chunks = (
        await db.execute(select(func.count()).select_from(DocumentChunk))
    ).scalar_one()
    total_size = (
        await db.execute(select(func.coalesce(func.sum(Document.size_bytes), 0)))
    ).scalar_one()

    by_status = {
        str(getattr(row[0], "value", row[0])): row[1]
        for row in (
            await db.execute(select(Document.status, func.count()).group_by(Document.status))
        ).all()
    }
    by_extension = {
        row[0]: row[1]
        for row in (
            await db.execute(
                select(Document.extension, func.count())
                .group_by(Document.extension)
                .order_by(func.count().desc())
            )
        ).all()
    }

    total_users = (await db.execute(select(func.count()).select_from(User))).scalar_one()
    active_users = (
        await db.execute(
            select(func.count()).select_from(User).where(User.is_active.is_(True))
        )
    ).scalar_one()
    technicians = (
        await db.execute(
            select(func.count()).select_from(User).where(User.role == UserRole.USER)
        )
    ).scalar_one()
    active_technicians = (
        await db.execute(
            select(func.count())
            .select_from(User)
            .where(User.role == UserRole.USER, User.is_active.is_(True))
        )
    ).scalar_one()
    boiler_models = (
        await db.execute(select(func.count()).select_from(BoilerModel))
    ).scalar_one()

    return DocumentStats(
        total_documents=total_documents,
        total_chunks=total_chunks,
        total_size_bytes=int(total_size),
        by_status=by_status,
        by_extension=by_extension,
        total_users=total_users,
        active_users=active_users,
        technicians=technicians,
        active_technicians=active_technicians,
        administrators=total_users - technicians,
        boiler_models=boiler_models,
    )


@router.get("/stats/faults", response_model=FaultStats)
async def fault_stats(
    db: DbSession,
    _: AdminUser,
    days: int | None = Query(None, ge=1, le=3650, description="Only cases raised in this window"),
    boiler_model_id: uuid.UUID | None = None,
    limit: int = Query(8, ge=1, le=50),
) -> FaultStats:
    """Most common faults, for the admin dashboard."""
    filters = []
    if days is not None:
        filters.append(Issue.created_at >= datetime.now(timezone.utc) - timedelta(days=days))
    if boiler_model_id is not None:
        filters.append(Issue.boiler_model_id == boiler_model_id)

    open_states = (IssueStatus.OPEN, IssueStatus.IN_PROGRESS)
    rows = (
        await db.execute(
            select(
                Issue.fault_type_id,
                FaultType.slug,
                FaultType.name,
                func.count().label("total"),
                func.count().filter(Issue.status.in_(open_states)).label("open"),
            )
            .join(FaultType, FaultType.id == Issue.fault_type_id, isouter=True)
            .where(*filters)
            .group_by(Issue.fault_type_id, FaultType.slug, FaultType.name)
            .order_by(func.count().desc())
        )
    ).all()

    items = [
        FaultCount(
            fault_type_id=fault_type_id,
            slug=slug,
            name=name or "Not categorised",
            count=total,
            open_count=open_count,
        )
        for fault_type_id, slug, name, total, open_count in rows
    ]
    categorised = sum(i.count for i in items if i.fault_type_id is not None)
    uncategorised = sum(i.count for i in items if i.fault_type_id is None)
    return FaultStats(
        total_cases=categorised + uncategorised,
        categorised=categorised,
        uncategorised=uncategorised,
        period_days=days,
        items=items[:limit],
    )


@router.get("/stats/knowledge", response_model=KnowledgeStats)
async def knowledge_stats(db: DbSession, _: AdminUser) -> KnowledgeStats:
    """What the AI can answer from: coverage, indexing state and failures."""
    by_status = {
        str(getattr(row[0], "value", row[0])): row[1]
        for row in (
            await db.execute(select(Document.status, func.count()).group_by(Document.status))
        ).all()
    }
    total_documents = sum(by_status.values())
    chunks = (await db.execute(select(func.count()).select_from(DocumentChunk))).scalar_one()
    # Ready but with no chunks: images and anything else with no text layer.
    not_indexable = (
        await db.execute(
            select(func.count())
            .select_from(Document)
            .where(Document.status == DocumentStatus.READY, Document.chunk_count == 0)
        )
    ).scalar_one()
    embedding_models = [
        row[0]
        for row in (
            await db.execute(
                select(Document.embedding_model)
                .where(Document.embedding_model.is_not(None))
                .distinct()
            )
        ).all()
    ]
    last_indexed_at = (
        await db.execute(select(func.max(Document.processed_at)))
    ).scalar_one_or_none()

    counts = dict(
        (
            await db.execute(
                select(Document.category, func.count())
                .where(Document.status == DocumentStatus.READY)
                .group_by(Document.category)
            )
        ).all()
    )
    shelves = (
        await db.execute(
            select(DocumentCategoryRecord).order_by(
                DocumentCategoryRecord.position, DocumentCategoryRecord.name
            )
        )
    ).scalars()
    by_category = [
        CategoryCount(
            value=shelf.slug,
            label=shelf.name,
            count=counts.get(shelf.slug, 0),
            icon=shelf.icon,
            color=shelf.color,
            position=shelf.position,
        )
        for shelf in shelves
    ]

    failures = [
        FailedDocument(
            id=row.id,
            title=row.title,
            original_filename=row.original_filename,
            error_message=row.error_message,
        )
        for row in (
            await db.execute(
                select(Document)
                .where(Document.status == DocumentStatus.FAILED)
                .order_by(Document.updated_at.desc())
                .limit(20)
            )
        ).scalars()
    ]

    linked_models = select(document_boiler_models.c.boiler_model_id).distinct()
    uncovered = (
        await db.execute(
            select(func.count())
            .select_from(BoilerModel)
            .where(BoilerModel.is_active.is_(True), BoilerModel.id.not_in(linked_models))
        )
    ).scalar_one()

    return KnowledgeStats(
        documents=total_documents,
        indexed=by_status.get(DocumentStatus.READY.value, 0) - not_indexable,
        pending=by_status.get(DocumentStatus.PENDING.value, 0),
        processing=by_status.get(DocumentStatus.PROCESSING.value, 0),
        failed=by_status.get(DocumentStatus.FAILED.value, 0),
        not_indexable=not_indexable,
        chunks=chunks,
        embedding_models=embedding_models,
        last_indexed_at=last_indexed_at,
        by_category=by_category,
        failures=failures,
        boiler_models_without_documents=uncovered,
    )


@router.get("/stats/recent-documents", response_model=list[DocumentRead])
async def recent_documents(db: DbSession, _: CurrentUser, limit: int = 8) -> list[DocumentRead]:
    documents = list(
        (
            await db.execute(
                select(Document)
                .options(*DOCUMENT_LOADS)
                .order_by(Document.created_at.desc())
                .limit(min(limit, 50))
            )
        ).scalars()
    )
    return [DocumentRead.model_validate(d) for d in documents]


@router.get("/stats/issues", response_model=IssueStats)
async def issue_stats(db: DbSession, user: CurrentUser) -> IssueStats:
    # Same visibility as GET /issues: non-admins only count what they reported.
    scope = [] if user.role == UserRole.ADMIN else [Issue.reported_by_id == user.id]
    by_status = {
        str(getattr(row[0], "value", row[0])): row[1]
        for row in (
            await db.execute(
                select(Issue.status, func.count()).where(*scope).group_by(Issue.status)
            )
        ).all()
    }
    by_priority = {
        str(getattr(row[0], "value", row[0])): row[1]
        for row in (
            await db.execute(
                select(Issue.priority, func.count()).where(*scope).group_by(Issue.priority)
            )
        ).all()
    }
    return IssueStats(
        total=sum(by_status.values()),
        open_total=by_status.get(IssueStatus.OPEN.value, 0)
        + by_status.get(IssueStatus.IN_PROGRESS.value, 0),
        by_status=by_status,
        by_priority=by_priority,
    )


@router.get("/stats/storage", response_model=dict[str, int])
async def storage_stats(_: CurrentUser) -> dict[str, int]:
    return {
        "used_bytes": storage.usage_bytes(),
        "free_bytes": storage.free_space_bytes(),
    }
