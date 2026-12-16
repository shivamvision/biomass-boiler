"""Semantic search over document chunks, plus grounded question answering."""

from __future__ import annotations

import time
import uuid

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.factory import get_chat_provider, get_embedding_provider
from app.models.boiler import document_boiler_models
from app.models.document import Document, DocumentChunk, DocumentStatus
from app.schemas.document import AskResponse, SearchHit, SearchRequest, SearchResponse
from app.services.folders import subtree_ids

ANSWER_SYSTEM_PROMPT = """You are the document assistant for a biomass boiler \
engineering knowledge base.

Answer strictly from the numbered excerpts supplied in the user message. Rules:
- Cite the excerpts you used inline as [1], [2], ... matching their numbers.
- If the excerpts do not contain the answer, say so plainly and name what \
additional document would be needed. Never fill gaps from general knowledge.
- Preserve units, tolerances, model numbers and safety limits exactly as written.
- Be concise and technical; use short paragraphs or bullets."""


def for_boiler_model(boiler_model_id: uuid.UUID):
    """Documents linked to this model, or general documents linked to no model."""
    linked = select(document_boiler_models.c.document_id).where(
        document_boiler_models.c.boiler_model_id == boiler_model_id
    )
    any_model = select(document_boiler_models.c.document_id)
    return or_(Document.id.in_(linked), Document.id.not_in(any_model))


async def semantic_search(
    db: AsyncSession, params: SearchRequest
) -> tuple[list[SearchHit], int]:
    started = time.perf_counter()
    embedder = get_embedding_provider()
    query_vector = await embedder.embed_query(params.query)

    # pgvector cosine distance in [0, 2]; convert to a [0, 1] similarity score.
    distance = DocumentChunk.embedding.cosine_distance(query_vector).label("distance")

    stmt = (
        select(DocumentChunk, Document, distance)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(Document.status == DocumentStatus.READY)
        .order_by(distance)
        .limit(params.limit)
    )

    if params.collection_id:
        # A folder filter means "this folder and everything beneath it".
        stmt = stmt.where(
            Document.collection_id.in_(await subtree_ids(db, params.collection_id))
        )
    if params.tags:
        stmt = stmt.where(Document.tags.overlap(params.tags))
    if params.boiler_model_id:
        stmt = stmt.where(for_boiler_model(params.boiler_model_id))

    rows = (await db.execute(stmt)).all()

    hits: list[SearchHit] = []
    for chunk, document, dist in rows:
        score = max(0.0, 1.0 - (float(dist) / 2.0))
        if score < params.min_score:
            continue
        hits.append(
            SearchHit(
                chunk_id=chunk.id,
                document_id=document.id,
                document_title=document.title,
                original_filename=document.original_filename,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                content=chunk.content,
                score=round(score, 4),
            )
        )

    took_ms = int((time.perf_counter() - started) * 1000)
    return hits, took_ms


async def search(db: AsyncSession, params: SearchRequest) -> SearchResponse:
    hits, took_ms = await semantic_search(db, params)
    return SearchResponse(query=params.query, hits=hits, took_ms=took_ms)


def build_context(hits: list[SearchHit]) -> str:
    blocks = []
    for i, hit in enumerate(hits, start=1):
        location = f", page {hit.page_number}" if hit.page_number else ""
        blocks.append(
            f"[{i}] Source: {hit.document_title} ({hit.original_filename}{location})\n"
            f"{hit.content}"
        )
    return "\n\n---\n\n".join(blocks)


async def ask(db: AsyncSession, params: SearchRequest) -> AskResponse:
    chat = get_chat_provider()
    hits, _ = await semantic_search(db, params)

    if not hits:
        return AskResponse(
            query=params.query,
            answer=(
                "No indexed document matched that question. Upload a relevant "
                "document, or widen the folder/tag filters and try again."
            ),
            provider=chat.name,
            model=chat.model,
            sources=[],
        )

    user_message = (
        f"Question: {params.query}\n\n"
        f"Excerpts from the knowledge base:\n\n{build_context(hits)}"
    )
    answer = await chat.complete(
        system=ANSWER_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": user_message}],
        max_tokens=4096,
    )

    return AskResponse(
        query=params.query,
        answer=answer,
        provider=chat.name,
        model=chat.model,
        sources=hits,
    )


async def find_similar(
    db: AsyncSession, document_id: uuid.UUID, limit: int = 5
) -> list[SearchHit]:
    """Documents whose centroid chunk is nearest to this document's first chunk."""
    anchor = (
        await db.execute(
            select(DocumentChunk)
            .where(DocumentChunk.document_id == document_id)
            .order_by(DocumentChunk.chunk_index)
            .limit(1)
        )
    ).scalar_one_or_none()
    if anchor is None:
        return []

    distance = DocumentChunk.embedding.cosine_distance(anchor.embedding).label("distance")
    rows = (
        await db.execute(
            select(DocumentChunk, Document, distance)
            .join(Document, Document.id == DocumentChunk.document_id)
            .where(
                Document.id != document_id,
                Document.status == DocumentStatus.READY,
            )
            .order_by(distance)
            .limit(limit)
        )
    ).all()

    return [
        SearchHit(
            chunk_id=chunk.id,
            document_id=document.id,
            document_title=document.title,
            original_filename=document.original_filename,
            chunk_index=chunk.chunk_index,
            page_number=chunk.page_number,
            content=chunk.content[:400],
            score=round(max(0.0, 1.0 - float(dist) / 2.0), 4),
        )
        for chunk, document, dist in rows
    ]
