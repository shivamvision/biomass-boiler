"""In-app notifications: who hears about what, and how it reads in each language."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.issue import Issue
from app.models.notification import Notification
from app.models.user import User, UserRole

SUPPORTED_LANGUAGES = ("en", "it")

ISSUE_CREATED = "issue_created"
ISSUE_STATUS_CHANGED = "issue_status_changed"
ISSUE_PRIORITY_CHANGED = "issue_priority_changed"

_STATUS = {
    "en": {"open": "Open", "in_progress": "In progress", "resolved": "Resolved", "closed": "Closed"},
    "it": {"open": "Aperto", "in_progress": "In lavorazione", "resolved": "Risolto", "closed": "Chiuso"},
}
_PRIORITY = {
    "en": {"low": "Low", "medium": "Medium", "high": "High", "critical": "Critical"},
    "it": {"low": "Bassa", "medium": "Media", "high": "Alta", "critical": "Critica"},
}

# (title, body) per kind and language. Placeholders come from Notification.params
# plus the translated `status_label` / `priority_label`.
_TEMPLATES: dict[str, dict[str, tuple[str, str]]] = {
    ISSUE_CREATED: {
        "en": ("New case {reference}", "{reporter} reported \"{title}\" ({priority_label} priority)."),
        "it": ("Nuovo caso {reference}", "{reporter} ha segnalato \"{title}\" (priorità {priority_label})."),
    },
    ISSUE_STATUS_CHANGED: {
        "en": ("{reference} is now {status_label}", "\"{title}\" was updated by {actor}."),
        "it": ("{reference} ora è {status_label}", "\"{title}\" è stato aggiornato da {actor}."),
    },
    ISSUE_PRIORITY_CHANGED: {
        "en": ("{reference} priority: {priority_label}", "\"{title}\" was reprioritised by {actor}."),
        "it": ("{reference} priorità: {priority_label}", "La priorità di \"{title}\" è stata cambiata da {actor}."),
    },
}


def normalise_language(language: str | None) -> str:
    return language if language in SUPPORTED_LANGUAGES else "en"


def render(notification: Notification, language: str) -> tuple[str, str]:
    lang = normalise_language(language)
    templates = _TEMPLATES.get(notification.kind)
    if templates is None:
        return notification.kind, ""
    values = {
        **notification.params,
        "status_label": _STATUS[lang].get(notification.params.get("status", ""), ""),
        "priority_label": _PRIORITY[lang].get(notification.params.get("priority", ""), ""),
    }
    title, body = templates[lang]
    try:
        return title.format(**values), body.format(**values)
    except (KeyError, IndexError):
        return title, ""


def _issue_params(issue: Issue) -> dict:
    return {
        "reference": issue.reference,
        "title": issue.title,
        "status": issue.status.value,
        "priority": issue.priority.value,
    }


async def notify_issue_created(db: AsyncSession, issue: Issue, reporter: User) -> None:
    """Every active administrator except the reporter hears about a new case."""
    admin_ids = (
        await db.execute(
            select(User.id).where(
                User.role == UserRole.ADMIN,
                User.is_active.is_(True),
                User.notify_new_cases.is_(True),
                User.id != reporter.id,
            )
        )
    ).scalars()
    params = {**_issue_params(issue), "reporter": reporter.full_name}
    db.add_all(
        Notification(user_id=admin_id, kind=ISSUE_CREATED, params=params, issue_id=issue.id)
        for admin_id in admin_ids
    )


async def notify_issue_changed(
    db: AsyncSession,
    issue: Issue,
    actor: User,
    *,
    status_changed: bool,
    priority_changed: bool,
) -> None:
    """The reporter hears when someone else moves their case along."""
    recipient: uuid.UUID | None = issue.reported_by_id
    if recipient is None or recipient == actor.id or not (status_changed or priority_changed):
        return
    wants_updates = (
        await db.execute(select(User.notify_case_updates).where(User.id == recipient))
    ).scalar_one_or_none()
    if not wants_updates:
        return
    params = {**_issue_params(issue), "actor": actor.full_name}
    if status_changed:
        db.add(Notification(user_id=recipient, kind=ISSUE_STATUS_CHANGED, params=params, issue_id=issue.id))
    if priority_changed:
        db.add(Notification(user_id=recipient, kind=ISSUE_PRIORITY_CHANGED, params=params, issue_id=issue.id))
