"""The mobile app's notification bell."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select, update

from app.api.deps import CurrentUser, DbSession, Pagination
from app.models.notification import Notification
from app.schemas.common import Message, Page
from app.services.notifications import render

router = APIRouter(prefix="/notifications", tags=["notifications"])


class NotificationRead(BaseModel):
    id: uuid.UUID
    kind: str
    title: str
    body: str
    issue_id: uuid.UUID | None
    read: bool
    created_at: datetime


class UnreadCount(BaseModel):
    unread: int


def _read(notification: Notification, language: str) -> NotificationRead:
    title, body = render(notification, language)
    return NotificationRead(
        id=notification.id,
        kind=notification.kind,
        title=title,
        body=body,
        issue_id=notification.issue_id,
        read=notification.read_at is not None,
        created_at=notification.created_at,
    )


@router.get("", response_model=Page[NotificationRead])
async def list_notifications(
    db: DbSession,
    user: CurrentUser,
    pagination: Pagination,
    unread_only: bool = Query(False),
) -> Page[NotificationRead]:
    filters = [Notification.user_id == user.id]
    if unread_only:
        filters.append(Notification.read_at.is_(None))
    total = (
        await db.execute(select(func.count()).select_from(Notification).where(*filters))
    ).scalar_one()
    rows = (
        await db.execute(
            select(Notification)
            .where(*filters)
            .order_by(Notification.created_at.desc())
            .offset(pagination.offset)
            .limit(pagination.page_size)
        )
    ).scalars()
    return Page[NotificationRead](
        items=[_read(n, user.language) for n in rows],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.get("/unread-count", response_model=UnreadCount)
async def unread_count(db: DbSession, user: CurrentUser) -> UnreadCount:
    count = (
        await db.execute(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        )
    ).scalar_one()
    return UnreadCount(unread=count)


@router.post("/read-all", response_model=Message)
async def mark_all_read(db: DbSession, user: CurrentUser) -> Message:
    await db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return Message(detail="All notifications marked as read")


@router.post("/{notification_id}/read", response_model=NotificationRead)
async def mark_read(notification_id: uuid.UUID, db: DbSession, user: CurrentUser) -> NotificationRead:
    notification = await db.get(Notification, notification_id)
    if notification is None or notification.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc)
        await db.commit()
    return _read(notification, user.language)
