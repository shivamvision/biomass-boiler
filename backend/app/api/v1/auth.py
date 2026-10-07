"""Authentication: login, refresh with rotation, logout, self-service profile."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, status
from sqlalchemy import select, update

from app.api.deps import CurrentUser, DbSession
from app.core.config import settings
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    needs_rehash,
    refresh_token_expiry,
    verify_password,
)
from app.models.user import RefreshToken, User
from app.schemas.auth import (
    AccessToken,
    ForgotPasswordRequest,
    LoginRequest,
    ProfileUpdate,
    RefreshRequest,
    ResetPasswordRequest,
    TokenPair,
)
from app.schemas.common import Message
from app.schemas.user import PasswordChange, UserRead
from app.services import password_reset

router = APIRouter(prefix="/auth", tags=["auth"])

_INVALID_LOGIN = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password"
)


async def _issue_refresh_token(db, user: User, request: Request) -> str:
    raw, digest = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=digest,
            expires_at=refresh_token_expiry(),
            user_agent=(request.headers.get("user-agent") or "")[:400] or None,
            ip_address=request.client.host if request.client else None,
        )
    )
    return raw


@router.post("/login", response_model=TokenPair)
async def login(payload: LoginRequest, request: Request, db: DbSession) -> TokenPair:
    user = (
        await db.execute(select(User).where(User.email == payload.email.lower()))
    ).scalar_one_or_none()

    # Always run a verification so a missing account and a wrong password take
    # comparable time (mitigates account enumeration by timing).
    reference_hash = user.hashed_password if user else hash_password("dummy-password")
    if not verify_password(payload.password, reference_hash) or user is None:
        raise _INVALID_LOGIN
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="This account is disabled"
        )

    if needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(payload.password)

    user.last_login_at = datetime.now(timezone.utc)
    refresh_raw = await _issue_refresh_token(db, user, request)
    await db.commit()
    await db.refresh(user)

    return TokenPair(
        access_token=create_access_token(user.id, user.role.value),
        refresh_token=refresh_raw,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserRead.model_validate(user),
    )


@router.post("/refresh", response_model=AccessToken)
async def refresh(payload: RefreshRequest, request: Request, db: DbSession) -> AccessToken:
    digest = hash_refresh_token(payload.refresh_token)
    token = (
        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == digest))
    ).scalar_one_or_none()

    now = datetime.now(timezone.utc)
    if token is None or token.revoked_at is not None or token.expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is invalid or expired",
        )

    user = await db.get(User, token.user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is unavailable"
        )

    # Rotation: the presented token is burned and replaced.
    token.revoked_at = now
    new_raw = await _issue_refresh_token(db, user, request)
    await db.commit()

    return AccessToken(
        access_token=create_access_token(user.id, user.role.value),
        refresh_token=new_raw,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.post("/logout", response_model=Message)
async def logout(payload: RefreshRequest, db: DbSession) -> Message:
    await db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.token_hash == hash_refresh_token(payload.refresh_token),
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return Message(detail="Signed out")


@router.get("/me", response_model=UserRead)
async def read_me(user: CurrentUser) -> UserRead:
    return UserRead.model_validate(user)


@router.patch("/me", response_model=UserRead)
async def update_me(payload: ProfileUpdate, user: CurrentUser, db: DbSession) -> UserRead:
    data = payload.model_dump(exclude_unset=True)
    for required in ("full_name", "language", "notify_case_updates", "notify_new_cases"):
        if required in data and data[required] is None:
            data.pop(required)
    for field, value in data.items():
        # Blank optional fields are stored as NULL, not as empty strings.
        if isinstance(value, str):
            value = value.strip() or None
        if value is None and field == "full_name":
            continue
        setattr(user, field, value)
    await db.commit()
    await db.refresh(user)
    return UserRead.model_validate(user)


_RESET_REQUESTED = Message(
    detail="If an account exists for that email, a 6-digit code is on its way."
)


@router.post("/forgot-password", response_model=Message)
async def forgot_password(
    payload: ForgotPasswordRequest, background: BackgroundTasks
) -> Message:
    """Always answers the same way, whether or not the account exists."""
    background.add_task(
        password_reset.request_reset_in_background, payload.email, payload.language
    )
    return _RESET_REQUESTED


@router.post("/reset-password", response_model=Message)
async def reset_password(payload: ResetPasswordRequest, db: DbSession) -> Message:
    try:
        await password_reset.reset_password(db, payload.email, payload.code, payload.new_password)
    except password_reset.InvalidResetCode:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That code is invalid or has expired. Request a new one.",
        ) from None
    return Message(detail="Password updated. Sign in with your new password.")


@router.post("/change-password", response_model=Message)
async def change_password(
    payload: PasswordChange, user: CurrentUser, db: DbSession
) -> Message:
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect"
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The new password must differ from the current one",
        )

    user.hashed_password = hash_password(payload.new_password)
    user.must_change_password = False

    # Changing a password invalidates every other session.
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return Message(detail="Password updated. Please sign in again.")
