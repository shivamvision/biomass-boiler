"""Outgoing email over SMTP (stdlib only).

With SMTP_HOST unset, messages are logged instead of sent, so the password
reset flow can be exercised in development without a mail server.
"""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)


class EmailError(RuntimeError):
    pass


def _send_sync(message: EmailMessage) -> None:
    context = ssl.create_default_context()
    if settings.SMTP_SECURITY == "ssl":
        server: smtplib.SMTP = smtplib.SMTP_SSL(
            settings.SMTP_HOST, settings.SMTP_PORT, timeout=20, context=context
        )
    else:
        server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20)
    try:
        if settings.SMTP_SECURITY == "starttls":
            server.starttls(context=context)
        if settings.SMTP_USER:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(message)
    finally:
        try:
            server.quit()
        except smtplib.SMTPException:
            pass


async def send_email(to: str, subject: str, text: str) -> None:
    message = EmailMessage()
    message["From"] = settings.EMAIL_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)

    if not settings.SMTP_HOST:
        if settings.ENVIRONMENT == "production":
            raise EmailError("SMTP_HOST is not configured; cannot send email")
        logger.warning("SMTP_HOST not set - email NOT sent.\nTo: %s\nSubject: %s\n\n%s", to, subject, text)
        return

    try:
        await asyncio.to_thread(_send_sync, message)
    except (OSError, smtplib.SMTPException) as exc:
        raise EmailError(f"Could not send email: {exc}") from exc
