"""Multi-turn AI assistant: retrieval-grounded answers inside a named conversation."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.base import ChatMessage
from app.ai.factory import get_chat_provider
from app.models.boiler import BoilerModel
from app.models.conversation import ConversationMessage, MessageRole
from app.models.issue import Issue
from app.schemas.document import SearchHit, SearchRequest
from app.services.search import build_context, semantic_search

ASSISTANT_SYSTEM_PROMPT = """You are the diagnostic assistant for field engineers \
servicing biomass boilers.

The latest user message contains the engineer's question followed by numbered \
excerpts from the documentation library. Earlier turns are the conversation so far.

Rules:
- Ground every technical claim in the excerpts and cite them inline as [1], [2], \
matching their numbers. Earlier turns are context, not a source.
- If the excerpts do not cover the question, say so plainly and name the kind of \
document that would (service manual, wiring diagram, technical bulletin, ...). \
Never fill gaps from general knowledge.
- Preserve units, tolerances, error codes, model numbers and safety limits exactly.
- For fault finding, give an ordered checklist the engineer can work through on site.
- Where work involves electrical, pressure or combustion hazards, remind the \
engineer to isolate the boiler as the manual instructs before starting.
- Be concise; engineers read this on a phone."""

# Turns of prior conversation sent back to the model for context.
HISTORY_MESSAGES = 12
RETRIEVAL_LIMIT = 8
NO_MATCH_ANSWER = {
    "en": (
        "I couldn't find anything in the documentation library that covers this. "
        "Try rephrasing with the error code or component name, or browse the "
        "service manuals and wiring diagrams for this boiler model."
    ),
    "it": (
        "Non ho trovato nulla nella documentazione che tratti questo argomento. "
        "Prova a riformulare indicando il codice di errore o il componente, oppure "
        "consulta i manuali di servizio e gli schemi elettrici di questo modello."
    ),
}
# Languages other than English that answers are explicitly asked to use.
REPLY_LANGUAGES = {"it": "Italian"}


@dataclass(slots=True)
class AssistantReply:
    content: str
    sources: list[SearchHit]
    provider: str
    model: str


def _context_header(boiler_model: BoilerModel | None, issue: Issue | None) -> str:
    lines = []
    if boiler_model is not None:
        label = boiler_model.name
        if boiler_model.model_number:
            label += f" (model {boiler_model.model_number})"
        lines.append(f"Boiler model: {label}")
    if issue is not None:
        lines.append(f"Reported issue {issue.reference}: {issue.title}")
        lines.append(f"Issue description: {issue.description}")
    return "\n".join(lines)


def _retrieval_query(history: list[ConversationMessage], question: str) -> str:
    """Short follow-ups ("what about the fan?") retrieve poorly on their own, so
    the previous question is folded in to keep retrieval on topic."""
    previous = next(
        (m.content for m in reversed(history) if m.role == MessageRole.USER), None
    )
    query = f"{previous}\n{question}" if previous else question
    return query[-2000:]


async def answer(
    db: AsyncSession,
    *,
    question: str,
    history: list[ConversationMessage],
    boiler_model: BoilerModel | None,
    issue: Issue | None,
    language: str = "en",
) -> AssistantReply:
    chat = get_chat_provider()
    hits, _ = await semantic_search(
        db,
        SearchRequest(
            query=_retrieval_query(history, question),
            limit=RETRIEVAL_LIMIT,
            boiler_model_id=boiler_model.id if boiler_model else None,
        ),
    )

    if not hits:
        return AssistantReply(
            content=NO_MATCH_ANSWER.get(language, NO_MATCH_ANSWER["en"]),
            sources=[],
            provider=chat.name,
            model=chat.model,
        )

    messages: list[ChatMessage] = [
        {"role": m.role.value, "content": m.content}
        for m in history[-HISTORY_MESSAGES:]
    ]
    # Providers require the conversation to open with a user turn.
    while messages and messages[0]["role"] != "user":
        messages.pop(0)

    header = _context_header(boiler_model, issue)
    messages.append(
        {
            "role": "user",
            "content": (
                (f"{header}\n\n" if header else "")
                + f"Question: {question}\n\n"
                + f"Excerpts from the documentation library:\n\n{build_context(hits)}"
            ),
        }
    )

    system = ASSISTANT_SYSTEM_PROMPT
    if language in REPLY_LANGUAGES:
        system += (
            f"\n- Reply in {REPLY_LANGUAGES[language]}. Quote error codes, part numbers "
            "and values exactly as the excerpts give them, even when they are in another language."
        )
    content = await chat.complete(system=system, messages=messages, max_tokens=4096)
    return AssistantReply(content=content, sources=hits, provider=chat.name, model=chat.model)


def title_from(question: str) -> str:
    """Name a conversation after its opening question."""
    title = " ".join(question.split())
    return title if len(title) <= 80 else title[:77].rstrip() + "..."
