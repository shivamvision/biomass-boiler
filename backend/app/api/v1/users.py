"""Admin user management: create, list, search, update, disable, reset password."""

from __future__ import annotations

import secrets
import string
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError

from app.api.deps import AdminUser, DbSession, Pagination
from app.core.security import hash_password
from app.models.document import Document
from app.models.user import RefreshToken, User, UserRole
from app.schemas.common import Message, Page
from app.schemas.user import (
    PasswordReset,
    UserCreate,
    UserCreated,
    UserRead,
    UserUpdate,
)

router = APIRouter(prefix="/users", tags=["users"])

_ALPHABET = string.ascii_letters + string.digits + "!@#$%^&*"


def generate_temporary_password(length: int = 16) -> str:
    """Random password guaranteed to satisfy the usual complexity rules."""
    while True:
        candidate = "".join(secrets.choice(_ALPHABET) for _ in range(length))
        if (
            any(c.islower() for c in candidate)
            and any(c.isupper() for c in candidate)
            and any(c.isdigit() for c in candidate)
        ):
            return candidate


@router.get("", response_model=Page[UserRead])
async def list_users(
    db: DbSession,
    _: AdminUser,
    pagination: Pagination,
    search: str | None = Query(None, description="Match against name or email"),
    role: UserRole | None = None,
    is_active: bool | None = None,
    sort: str = Query("created_at", pattern="^(created_at|full_name|email|last_login_at)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
) -> Page[UserRead]:
    filters = []
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(or_(User.full_name.ilike(pattern), User.email.ilike(pattern)))
    if role is not None:
        filters.append(User.role == role)
    if is_active is not None:
        filters.append(User.is_active.is_(is_active))

    total = (
        await db.execute(select(func.count()).select_from(User).where(*filters))
    ).scalar_one()

    column = getattr(User, sort)
    stmt = (
        select(User)
        .where(*filters)
        .order_by(column.desc() if order == "desc" else column.asc())
        .offset(pagination.offset)
        .limit(pagination.page_size)
    )
    users = list((await db.execute(stmt)).scalars())

    return Page[UserRead](
        items=[UserRead.model_validate(u) for u in users],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.post("", response_model=UserCreated, status_code=status.HTTP_201_CREATED)
async def create_user(payload: UserCreate, db: DbSession, _: AdminUser) -> UserCreated:
    email = payload.email.lower()
    exists = (
        await db.execute(select(User.id).where(User.email == email))
    ).scalar_one_or_none()
    if exists:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists",
        )

    generated = payload.password is None
    raw_password = payload.password or generate_temporary_password()

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(raw_password),
        role=payload.role,
        is_active=payload.is_active,
        must_change_password=payload.must_change_password,
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists",
        ) from None
    await db.refresh(user)

    return UserCreated(
        user=UserRead.model_validate(user),
        temporary_password=raw_password if generated else None,
    )


@router.get("/{user_id}", response_model=UserRead)
async def get_user(user_id: uuid.UUID, db: DbSession, _: AdminUser) -> UserRead:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return UserRead.model_validate(user)


@router.patch("/{user_id}", response_model=UserRead)
async def update_user(
    user_id: uuid.UUID, payload: UserUpdate, db: DbSession, admin: AdminUser
) -> UserRead:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    data = payload.model_dump(exclude_unset=True)

    if user.id == admin.id:
        if data.get("is_active") is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot disable your own account",
            )
        if data.get("role") not in (None, UserRole.ADMIN):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot remove your own administrator role",
            )

    if "role" in data and user.role == UserRole.ADMIN and data["role"] != UserRole.ADMIN:
        await _guard_last_admin(db, user.id)
    if data.get("is_active") is False and user.role == UserRole.ADMIN:
        await _guard_last_admin(db, user.id)

    if "email" in data and data["email"]:
        data["email"] = data["email"].lower()

    for field, value in data.items():
        setattr(user, field, value)

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="That email is already in use"
        ) from None
    await db.refresh(user)
    return UserRead.model_validate(user)


@router.post("/{user_id}/reset-password", response_model=UserCreated)
async def reset_password(
    user_id: uuid.UUID, payload: PasswordReset, db: DbSession, _: AdminUser
) -> UserCreated:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    generated = payload.new_password is None
    raw_password = payload.new_password or generate_temporary_password()
    user.hashed_password = hash_password(raw_password)
    user.must_change_password = payload.must_change_password

    # Force every existing session for this user to re-authenticate.
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()
    await db.refresh(user)

    return UserCreated(
        user=UserRead.model_validate(user),
        temporary_password=raw_password if generated else None,
    )


@router.delete("/{user_id}", response_model=Message)
async def delete_user(user_id: uuid.UUID, db: DbSession, admin: AdminUser) -> Message:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own account",
        )
    if user.role == UserRole.ADMIN:
        await _guard_last_admin(db, user.id)

    # Documents survive their uploader (uploaded_by_id is ON DELETE SET NULL),
    # so deleting a user never destroys the knowledge base.
    document_count = (
        await db.execute(
            select(func.count()).select_from(Document).where(Document.uploaded_by_id == user.id)
        )
    ).scalar_one()

    await db.delete(user)
    await db.commit()
    return Message(
        detail=f"User deleted. {document_count} document(s) were kept and are now unassigned."
    )


async def _guard_last_admin(db, excluded_user_id: uuid.UUID) -> None:
    remaining = (
        await db.execute(
            select(func.count())
            .select_from(User)
            .where(
                User.role == UserRole.ADMIN,
                User.is_active.is_(True),
                User.id != excluded_user_id,
            )
        )
    ).scalar_one()
    if remaining == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one active administrator must remain",
        )
