"""Self-service password reset with an emailed 6-digit code.

A code rather than a link: the engineer types it into the app on the same
phone, so there is no web page or deep link to host.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models.user import PasswordResetCode, RefreshToken, User
from app.services.email import EmailError, send_email
from app.services.notifications import normalise_language

logger = logging.getLogger(__name__)

_EMAIL = {
    "en": (
        "Your password reset code",
        "Hello {name},\n\n"
        "Use this code to reset your password in the HERZ Energia app:\n\n"
        "    {code}\n\n"
        "It expires in {minutes} minutes. If you didn't ask for this, you can "
        "ignore this email - your password has not changed.\n",
    ),
    "it": (
        "Il tuo codice per reimpostare la password",
        "Ciao {name},\n\n"
        "Usa questo codice per reimpostare la password nell'app HERZ Energia:\n\n"
        "    {code}\n\n"
        "Scade tra {minutes} minuti. Se non hai richiesto il codice, ignora "
        "questa email: la tua password non è stata modificata.\n",
    ),
}


class InvalidResetCode(Exception):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _digest(user_id: uuid.UUID, code: str) -> str:
    # Keyed and bound to the user, so a leaked table can't be matched against
    # the million possible codes without also knowing SECRET_KEY.
    return hmac.new(
        settings.SECRET_KEY.encode(), f"{user_id}:{code}".encode(), hashlib.sha256
    ).hexdigest()


async def request_reset_in_background(email: str, language: str | None) -> None:
    """Run after the response is sent, so response time never reveals whether
    an account exists. Uses its own session: the request's is already closed."""
    try:
        async with AsyncSessionLocal() as db:
            await request_reset(db, email, language)
    except Exception:  # noqa: BLE001 - nothing can surface to the client now
        logger.exception("Password reset request failed")


async def request_reset(db: AsyncSession, email: str, language: str | None) -> None:
    """Email a code if the account exists. Silent otherwise, by design."""
    user = (
        await db.execute(select(User).where(User.email == email.strip().lower()))
    ).scalar_one_or_none()
    if user is None or not user.is_active:
        return

    now = _now()
    window_start = now - timedelta(minutes=settings.PASSWORD_RESET_CODE_MINUTES)
    recent = (
        await db.execute(
            select(func.count())
            .select_from(PasswordResetCode)
            .where(PasswordResetCode.user_id == user.id, PasswordResetCode.created_at >= window_start)
        )
    ).scalar_one()
    if recent >= settings.PASSWORD_RESET_MAX_REQUESTS:
        logger.warning("Password reset throttled for %s", user.email)
        return

    # Only the newest code works.
    await db.execute(
        update(PasswordResetCode)
        .where(PasswordResetCode.user_id == user.id, PasswordResetCode.used_at.is_(None))
        .values(used_at=now)
    )
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(
        PasswordResetCode(
            user_id=user.id,
            code_hash=_digest(user.id, code),
            expires_at=now + timedelta(minutes=settings.PASSWORD_RESET_CODE_MINUTES),
        )
    )
    await db.commit()

    subject, body = _EMAIL[normalise_language(language or user.language)]
    try:
        await send_email(
            user.email,
            subject,
            body.format(name=user.full_name, code=code, minutes=settings.PASSWORD_RESET_CODE_MINUTES),
        )
    except EmailError:
        # Never reveal delivery problems to the requester; operators see the log.
        logger.exception("Password reset email to %s failed", user.email)


async def reset_password(db: AsyncSession, email: str, code: str, new_password: str) -> User:
    user = (
        await db.execute(select(User).where(User.email == email.strip().lower()))
    ).scalar_one_or_none()
    if user is None or not user.is_active:
        raise InvalidResetCode

    now = _now()
    active = (
        await db.execute(
            select(PasswordResetCode)
            .where(
                PasswordResetCode.user_id == user.id,
                PasswordResetCode.used_at.is_(None),
                PasswordResetCode.expires_at > now,
            )
            .order_by(PasswordResetCode.created_at.desc())
            .limit(1)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if active is None:
        raise InvalidResetCode

    if not hmac.compare_digest(active.code_hash, _digest(user.id, code.strip())):
        active.attempts += 1
        if active.attempts >= settings.PASSWORD_RESET_MAX_ATTEMPTS:
            active.used_at = now  # burned: request a new code
        await db.commit()
        raise InvalidResetCode

    active.used_at = now
    user.hashed_password = hash_password(new_password)
    user.must_change_password = False
    # A reset is a recovery path: sign out every existing session.
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await db.commit()
    return user
