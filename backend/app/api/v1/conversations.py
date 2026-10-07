"""AI assistant conversations: named, multi-turn, optionally tied to an issue."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.ai.base import AIProviderError
from app.api.deps import CurrentUser, DbSession, Pagination
from app.models.boiler import BoilerModel
from app.models.conversation import Conversation, ConversationMessage, MessageRole
from app.models.issue import AssistanceMethod, Issue
from app.models.user import User, UserRole
from app.schemas.common import Message, Page
from app.schemas.conversation import (
    ConversationCreate,
    ConversationDetail,
    ConversationRead,
    ConversationUpdate,
    MessageCreate,
    MessageExchange,
    MessageRead,
)
from app.services import assistant

router = APIRouter(prefix="/conversations", tags=["ai assistant"])

DEFAULT_TITLE = "New conversation"
PREVIEW_CHARS = 140
_CONVERSATION_LOADS = (
    selectinload(Conversation.boiler_model),
    selectinload(Conversation.issue),
)


async def _get_conversation(
    db, conversation_id: uuid.UUID, user: User, *, owner_only: bool = False
) -> Conversation:
    conversation = (
        await db.execute(
            select(Conversation)
            .options(*_CONVERSATION_LOADS, selectinload(Conversation.messages))
            .where(Conversation.id == conversation_id)
        )
    ).scalar_one_or_none()
    allowed = conversation is not None and (
        conversation.user_id == user.id or (not owner_only and user.role == UserRole.ADMIN)
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found"
        )
    return conversation


async def _summaries(db, conversations: list[Conversation]) -> list[ConversationRead]:
    ids = [c.id for c in conversations]
    counts: dict[uuid.UUID, int] = {}
    previews: dict[uuid.UUID, str] = {}
    if ids:
        counts = dict(
            (
                await db.execute(
                    select(ConversationMessage.conversation_id, func.count())
                    .where(ConversationMessage.conversation_id.in_(ids))
                    .group_by(ConversationMessage.conversation_id)
                )
            ).all()
        )
        previews = dict(
            (
                await db.execute(
                    select(ConversationMessage.conversation_id, ConversationMessage.content)
                    .where(ConversationMessage.conversation_id.in_(ids))
                    .distinct(ConversationMessage.conversation_id)
                    .order_by(
                        ConversationMessage.conversation_id,
                        ConversationMessage.created_at.desc(),
                    )
                )
            ).all()
        )
    return [
        ConversationRead.model_validate(c).model_copy(
            update={
                "message_count": counts.get(c.id, 0),
                "last_message_preview": _preview(previews.get(c.id)),
            }
        )
        for c in conversations
    ]


def _preview(content: str | None) -> str | None:
    if not content:
        return None
    flat = " ".join(content.split())
    return flat if len(flat) <= PREVIEW_CHARS else flat[: PREVIEW_CHARS - 3].rstrip() + "..."


def _detail(conversation: Conversation) -> ConversationDetail:
    messages = [MessageRead.model_validate(m) for m in conversation.messages]
    return ConversationDetail(
        **ConversationRead.model_validate(conversation).model_dump()
        | {
            "message_count": len(messages),
            "last_message_preview": _preview(messages[-1].content) if messages else None,
            "messages": messages,
        }
    )


async def _exchange(
    db, conversation: Conversation, question: str, *, language: str
) -> MessageExchange:
    """Answer `question` and persist both turns together.

    Nothing is written if the provider fails, so the app can simply retry the
    same text without leaving an orphaned, unanswered question in the thread.
    """
    asked_at = datetime.now(timezone.utc)
    try:
        reply = await assistant.answer(
            db,
            question=question,
            history=list(conversation.messages),
            boiler_model=conversation.boiler_model,
            issue=conversation.issue,
            language=language,
        )
    except AIProviderError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    user_message = ConversationMessage(
        conversation_id=conversation.id,
        role=MessageRole.USER,
        content=question,
        sources=[],
        provider=None,
        model=None,
        created_at=asked_at,
    )
    assistant_message = ConversationMessage(
        conversation_id=conversation.id,
        role=MessageRole.ASSISTANT,
        content=reply.content,
        sources=[hit.model_dump(mode="json") for hit in reply.sources],
        provider=reply.provider,
        model=reply.model,
        created_at=datetime.now(timezone.utc),
    )
    db.add_all([user_message, assistant_message])

    if not conversation.messages and conversation.title == DEFAULT_TITLE:
        conversation.title = assistant.title_from(question)
    conversation.last_message_at = assistant_message.created_at
    await db.commit()

    return MessageExchange(
        user_message=MessageRead.model_validate(user_message),
        assistant_message=MessageRead.model_validate(assistant_message),
    )


@router.get("", response_model=Page[ConversationRead])
async def list_conversations(
    db: DbSession,
    user: CurrentUser,
    pagination: Pagination,
    search: str | None = Query(None, description="Match conversation names"),
    issue_id: uuid.UUID | None = None,
    all_users: bool = Query(False, description="Admins only: include everyone's conversations"),
) -> Page[ConversationRead]:
    filters = []
    if not (all_users and user.role == UserRole.ADMIN):
        filters.append(Conversation.user_id == user.id)
    if search:
        filters.append(Conversation.title.ilike(f"%{search.strip()}%"))
    if issue_id is not None:
        filters.append(Conversation.issue_id == issue_id)

    total = (
        await db.execute(select(func.count()).select_from(Conversation).where(*filters))
    ).scalar_one()
    conversations = list(
        (
            await db.execute(
                select(Conversation)
                .options(*_CONVERSATION_LOADS)
                .where(*filters)
                .order_by(
                    func.coalesce(Conversation.last_message_at, Conversation.created_at).desc()
                )
                .offset(pagination.offset)
                .limit(pagination.page_size)
            )
        ).scalars()
    )
    return Page[ConversationRead](
        items=await _summaries(db, conversations),
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.post("", response_model=ConversationDetail, status_code=status.HTTP_201_CREATED)
async def create_conversation(
    payload: ConversationCreate, db: DbSession, user: CurrentUser
) -> ConversationDetail:
    boiler_model_id = payload.boiler_model_id

    if payload.issue_id is not None:
        issue = await db.get(Issue, payload.issue_id)
        if issue is None or (user.role != UserRole.ADMIN and issue.reported_by_id != user.id):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")
        boiler_model_id = boiler_model_id or issue.boiler_model_id
        if issue.assistance_method is None:
            issue.assistance_method = AssistanceMethod.AI_ASSISTANT

    if boiler_model_id is not None and await db.get(BoilerModel, boiler_model_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Boiler model not found")

    title = (payload.title or "").strip() or DEFAULT_TITLE
    conversation = Conversation(
        title=title,
        user_id=user.id,
        issue_id=payload.issue_id,
        boiler_model_id=boiler_model_id,
    )
    db.add(conversation)
    await db.commit()
    conversation_id = conversation.id
    db.expire(conversation)
    return _detail(await _get_conversation(db, conversation_id, user))


@router.get("/{conversation_id}", response_model=ConversationDetail)
async def get_conversation(
    conversation_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> ConversationDetail:
    return _detail(await _get_conversation(db, conversation_id, user))


@router.patch("/{conversation_id}", response_model=ConversationRead)
async def update_conversation(
    conversation_id: uuid.UUID, payload: ConversationUpdate, db: DbSession, user: CurrentUser
) -> ConversationRead:
    """Rename, and/or attach to (or detach from) one of the user's issues."""
    conversation = await _get_conversation(db, conversation_id, user, owner_only=True)
    data = payload.model_dump(exclude_unset=True)

    if data.get("title"):
        conversation.title = data["title"].strip()
    if "issue_id" in data:
        issue_id = data["issue_id"]
        if issue_id is not None:
            issue = await db.get(Issue, issue_id)
            if issue is None or (user.role != UserRole.ADMIN and issue.reported_by_id != user.id):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")
            if conversation.boiler_model_id is None:
                conversation.boiler_model_id = issue.boiler_model_id
            if issue.assistance_method is None:
                issue.assistance_method = AssistanceMethod.AI_ASSISTANT
        conversation.issue_id = issue_id

    await db.commit()
    db.expire(conversation)  # updated_at is set by the database
    conversation = await _get_conversation(db, conversation_id, user)
    return (await _summaries(db, [conversation]))[0]


@router.post("/{conversation_id}/messages", response_model=MessageExchange)
async def send_message(
    conversation_id: uuid.UUID, payload: MessageCreate, db: DbSession, user: CurrentUser
) -> MessageExchange:
    question = payload.content.strip()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Message is empty"
        )
    conversation = await _get_conversation(db, conversation_id, user, owner_only=True)
    return await _exchange(db, conversation, question, language=user.language)


@router.delete("/{conversation_id}", response_model=Message)
async def delete_conversation(
    conversation_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> Message:
    conversation = await _get_conversation(db, conversation_id, user)
    await db.delete(conversation)
    await db.commit()
    return Message(detail="Conversation deleted")
