"""Dashboard aggregates for the admin panel."""

from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession
from app.api.v1.documents import DOCUMENT_LOADS
from app.models.document import Document, DocumentChunk
from app.models.issue import Issue, IssueStatus
from app.models.user import User, UserRole
from app.schemas.document import DocumentRead, DocumentStats
from app.schemas.issue import IssueStats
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

    return DocumentStats(
        total_documents=total_documents,
        total_chunks=total_chunks,
        total_size_bytes=int(total_size),
        by_status=by_status,
        by_extension=by_extension,
        total_users=total_users,
        active_users=active_users,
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
