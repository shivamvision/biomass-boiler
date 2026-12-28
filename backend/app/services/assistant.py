"""Multi-turn AI assistant: retrieval-grounded answers inside a named conversation."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.base import ChatMessage
from app.ai.factory import get_chat_provider
from app.core.config import settings
from app.models.boiler import BoilerModel
from app.models.conversation import ConversationMessage, MessageRole
from app.models.issue import Issue
from app.schemas.document import SearchHit, SearchRequest
from app.services.language import detect_language
from app.services.search import build_context, semantic_search

CITED_SYSTEM_PROMPT = """You are the diagnostic assistant for field engineers \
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
- Write the answer in the language the question is written in, even when the \
excerpts are in another language.
- Be concise; engineers read this on a phone."""

DIRECT_SYSTEM_PROMPT = """You are an experienced HERZ biomass boiler service \
technician answering a field engineer's question on their phone.

The latest user message holds the question and, below it, passages from the \
official boiler documentation. Those passages are the only facts you have. \
Earlier turns are the conversation so far.

How to answer:
- Answer the question itself in the first sentence. Then, only if the passages \
give them, add the steps as a numbered list and the exact values, settings, error \
codes or part numbers.
- Every step, value, tool, material and warning must come from the passages. Do \
not add anything they do not say - no extra checks, tools, fuels, causes or \
"if that does not work" advice of your own.
- Speak as the expert. Never mention passages, excerpts, documents, manuals, \
sources, page numbers or file names, and never write citation markers such as [1].
- Combine what the passages say into one answer; ignore passages that do not \
answer the question, and prefer those about the boiler model the engineer asked about.
- If the passages do not contain the answer, reply with one sentence saying this \
is not covered in the documentation for this boiler, and one short question asking \
for the detail that would help (exact model, error code or component). Write \
nothing else in that case.
- If the steps involve opening the boiler or working on electrical parts, begin \
with the safety step the passages give; if they give none, begin with a step telling \
the engineer to switch the boiler off and let it cool down.
- Write the whole answer in the language the question is written in, even when \
the passages are in another language: translate what they say. Keep it in that \
one language throughout.
- Copy units, tolerances, error codes, model numbers and safety limits exactly.
- Keep it short and plain: no headings, no tables, **bold** only for a key value \
or warning."""

# Kept for callers that imported the old name.
ASSISTANT_SYSTEM_PROMPT = CITED_SYSTEM_PROMPT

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
# Account languages, used when the question alone does not show its language
# (a bare error code, say).
LANGUAGE_NAMES = {"en": "English", "it": "Italian"}


def reply_language(question: str, account_language: str) -> str:
    return detect_language(question) or LANGUAGE_NAMES.get(account_language, "English")


def language_reminder(reply_in: str) -> str:
    """The last line of the prompt. Models drift to the language of the passages
    (often Italian or German) unless told, by name, right at the end."""
    return (
        f"Write your whole answer in {reply_in}, the language of the Question, even "
        f"though the excerpts may be in another language: translate them into {reply_in}. "
        "Keep error codes, part numbers, parameter names and values exactly as written."
    )


def build_question_message(header: str, question: str, context: str, reply_in: str) -> str:
    return (
        (f"{header}\n\n" if header else "")
        + f"Question: {question}\n\n"
        + f"Excerpts from the documentation library:\n\n{context}\n\n"
        + language_reminder(reply_in)
    )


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
    reply_in = reply_language(question, language)
    messages.append(
        {
            "role": "user",
            "content": build_question_message(header, question, build_context(hits), reply_in),
        }
    )

    system = CITED_SYSTEM_PROMPT if settings.ASSISTANT_SHOW_SOURCES else DIRECT_SYSTEM_PROMPT
    system += f"\n- Reply in {reply_in}."
    content = await chat.complete(system=system, messages=messages, max_tokens=4096)
    return AssistantReply(content=content, sources=hits, provider=chat.name, model=chat.model)


def title_from(question: str) -> str:
    """Name a conversation after its opening question."""
    title = " ".join(question.split())
    return title if len(title) <= 80 else title[:77].rstrip() + "..."
