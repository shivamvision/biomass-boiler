"""Document ingestion pipeline: extract -> chunk -> embed -> store vectors.

Work is driven by a single background worker per process rather than per-request
background tasks. Documents are claimed from the `pending` queue atomically with
`FOR UPDATE SKIP LOCKED`, so two API workers can never process the same document
even when several are running behind a load balancer.

The upload endpoint just marks rows `pending` and calls `notify_new_documents()`
to wake the worker, so queueing survives a crash: anything left `pending` is
picked up on the next sweep instead of being lost with the request that created it.

When you outgrow in-process workers, `process_document` takes only a document
UUID — point Celery/ARQ at it and delete the sweeper.
"""

from __future__ import annotations

import asyncio
import io
import logging
import uuid as uuid_lib
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from app.ai.base import AIProviderBusy, AIProviderError
from app.ai.factory import get_embedding_provider
from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.account import AppSetting
from app.models.document import Document, DocumentChunk, DocumentStatus
from app.services.chunking import chunk_pages
from app.services.extraction import (
    IMAGE_EXTENSIONS,
    PAGINATED_EXTENSIONS,
    ExtractionError,
    extract,
)
from app.services.images import ImageError, document_thumbnail
from app.services.storage import StorageError, storage

logger = logging.getLogger(__name__)

# How many documents one process handles at once.
MAX_CONCURRENT_INGESTS = 3
# How long the worker sleeps when the queue is empty and nothing wakes it.
SWEEP_INTERVAL_SECONDS = 20
# A `processing` row untouched for this long was orphaned by a crash or restart.
STALE_PROCESSING_MINUTES = 30
# How much of the extracted text we keep on the document row for previewing.
TEXT_PREVIEW_LIMIT = 200_000

_semaphore = asyncio.Semaphore(MAX_CONCURRENT_INGESTS)
_wakeup = asyncio.Event()
# While the AI provider is rate-limited or out of quota the worker holds off
# until this moment instead of failing every queued document in turn.
_paused_until: datetime | None = None
# Never pause for longer than this, whatever the provider asked for.
MAX_PROVIDER_PAUSE_SECONDS = 60 * 60


# Administrators can stop indexing from the Document Centre. The flag lives in
# app_settings so every API process sees it and it survives a restart.
INDEXING_SETTING_KEY = "indexing"


class IndexingStopped(Exception):
    """Raised inside the pipeline when an administrator paused indexing mid-document."""


async def indexing_paused(db=None) -> bool:
    if db is not None:
        setting = await db.get(AppSetting, INDEXING_SETTING_KEY)
        return bool(setting and setting.value.get("paused"))
    async with AsyncSessionLocal() as session:
        return await indexing_paused(session)


async def indexing_pause_info(db) -> dict:
    setting = await db.get(AppSetting, INDEXING_SETTING_KEY)
    return dict(setting.value) if setting else {}


async def set_indexing_paused(db, paused: bool, *, by: str | None = None) -> dict:
    """Pause or resume indexing for every API process; returns the stored state."""
    value = {"paused": paused}
    if paused:
        value["paused_at"] = datetime.now(timezone.utc).isoformat()
        if by:
            value["paused_by"] = by
    await db.execute(
        insert(AppSetting)
        .values(key=INDEXING_SETTING_KEY, value=value)
        .on_conflict_do_update(index_elements=["key"], set_={"value": value})
    )
    await db.commit()
    if not paused:
        notify_new_documents()
    return value


def provider_paused_for() -> float:
    """Seconds the worker is still holding off for the AI provider, 0 if it is not."""
    if _paused_until is None:
        return 0.0
    return max(0.0, (_paused_until - datetime.now(timezone.utc)).total_seconds())


def _pause_worker(seconds: float) -> None:
    global _paused_until
    seconds = min(max(seconds, 5.0), MAX_PROVIDER_PAUSE_SECONDS)
    until = datetime.now(timezone.utc) + timedelta(seconds=seconds)
    if _paused_until is None or until > _paused_until:
        _paused_until = until


def notify_new_documents() -> None:
    """Ask the worker to sweep now instead of waiting for the next interval."""
    _wakeup.set()


# --------------------------------------------------------------------------- #
# Queue
# --------------------------------------------------------------------------- #
async def claim_pending_documents(limit: int) -> list[uuid_lib.UUID]:
    """Atomically move up to `limit` pending documents to `processing`.

    SKIP LOCKED is what makes this safe with more than one API worker: a row
    another transaction has already locked is passed over rather than waited on.
    """
    async with AsyncSessionLocal() as db:
        candidates = (
            select(Document.id)
            .where(Document.status == DocumentStatus.PENDING)
            .order_by(Document.created_at)
            .limit(limit)
            .with_for_update(skip_locked=True)
            .scalar_subquery()
        )
        result = await db.execute(
            update(Document)
            .where(Document.id.in_(candidates))
            .values(status=DocumentStatus.PROCESSING, error_message=None)
            .returning(Document.id)
        )
        claimed = [row[0] for row in result.all()]
        await db.commit()
        return claimed


async def reclaim_stale_documents() -> int:
    """Return documents orphaned mid-processing to the pending queue.

    Only rows untouched for STALE_PROCESSING_MINUTES are touched, so this stays
    safe if a second worker starts while the first is genuinely busy.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=STALE_PROCESSING_MINUTES)
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            update(Document)
            .where(
                Document.status == DocumentStatus.PROCESSING,
                Document.updated_at < cutoff,
            )
            .values(
                status=DocumentStatus.PENDING,
                error_message="Interrupted before completion - requeued.",
            )
        )
        await db.commit()
        return result.rowcount or 0


async def pending_count() -> int:
    async with AsyncSessionLocal() as db:
        from sqlalchemy import func

        return (
            await db.execute(
                select(func.count())
                .select_from(Document)
                .where(Document.status == DocumentStatus.PENDING)
            )
        ).scalar_one()


# --------------------------------------------------------------------------- #
# Worker
# --------------------------------------------------------------------------- #
async def ingestion_worker(stop: asyncio.Event) -> None:
    """Long-lived task: claim pending documents and process them until stopped."""
    logger.info("Ingestion worker started")
    try:
        while not stop.is_set():
            pause = provider_paused_for()
            if pause > 0:
                logger.info("AI provider busy; ingestion resumes in %.0fs", pause)
                stop_waiter = asyncio.create_task(stop.wait())
                await asyncio.wait({stop_waiter}, timeout=pause)
                stop_waiter.cancel()
                continue

            try:
                if await indexing_paused():
                    claimed = []  # stopped by an administrator: idle until resumed
                else:
                    claimed = await claim_pending_documents(MAX_CONCURRENT_INGESTS)
            except Exception:  # noqa: BLE001 - never let the loop die
                logger.exception("Could not claim pending documents")
                claimed = []

            if claimed:
                await asyncio.gather(
                    *(process_document(doc_id) for doc_id in claimed),
                    return_exceptions=True,
                )
                continue  # there may be more waiting - sweep again immediately

            # Idle: wait for an upload to wake us, the interval to elapse, or shutdown.
            _wakeup.clear()
            waiters = [
                asyncio.create_task(_wakeup.wait()),
                asyncio.create_task(stop.wait()),
            ]
            _, unfinished = await asyncio.wait(
                waiters,
                timeout=SWEEP_INTERVAL_SECONDS,
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in unfinished:
                task.cancel()
    except asyncio.CancelledError:
        raise
    finally:
        logger.info("Ingestion worker stopped")


# --------------------------------------------------------------------------- #
# Pipeline
# --------------------------------------------------------------------------- #
async def process_document(document_id: uuid_lib.UUID) -> None:
    """Idempotent: safe to re-run on an already-processed document."""
    async with _semaphore:
        async with AsyncSessionLocal() as db:
            document = await db.get(Document, document_id)
            if document is None:
                logger.warning("Ingestion skipped, document %s not found", document_id)
                return

            if document.status is not DocumentStatus.PROCESSING:
                document.status = DocumentStatus.PROCESSING
                document.error_message = None
                await db.commit()

            try:
                await _run_pipeline(db, document)
            except AIProviderBusy as exc:
                await _defer(db, document, str(exc), exc.retry_after)
            except IndexingStopped:
                await _requeue(db, document, "Indexing was stopped by an administrator")
            except (ExtractionError, StorageError, AIProviderError) as exc:
                await _fail(db, document, str(exc))
            except Exception as exc:  # noqa: BLE001
                logger.exception("Unexpected ingestion failure for %s", document_id)
                await _fail(db, document, f"Unexpected error: {exc}")


async def _run_pipeline(db, document: Document) -> None:
    if document.extension in IMAGE_EXTENSIONS:
        await _store_without_indexing(db, document)
        return

    embedder = get_embedding_provider()

    # 1. Extract (blocking IO/CPU -> worker thread)
    path = storage.absolute_path(document.storage_key)
    pages, meta = await asyncio.to_thread(extract, path, document.extension)

    # 2. Chunk
    chunks = chunk_pages(pages, paginated=document.extension in PAGINATED_EXTENSIONS)
    if not chunks:
        raise ExtractionError("Document produced no chunks")

    # 3. Embed in batches. Vectors an earlier, interrupted run already saved
    #    with this same model are reused, so a large document that was sent
    #    back to the queue (rate limit, Stop, restart) picks up where it left
    #    off instead of starting from chunk one.
    model_tag = f"{embedder.name}:{embedder.model}"
    vectors: list[list[float] | None] = [None] * len(chunks)
    if document.embedding_model == model_tag:
        saved = await _saved_vectors(db, document)
        for position, chunk in enumerate(chunks):
            vectors[position] = saved.get((chunk.index, chunk.content))
    todo = [position for position, vector in enumerate(vectors) if vector is None]
    if todo and len(todo) < len(chunks):
        logger.info(
            "Resuming %s: %d of %d chunks already embedded", document.id, len(chunks) - len(todo), len(chunks)
        )

    batch_size = max(1, settings.EMBED_BATCH_SIZE)
    started = False
    try:
        for start in range(0, len(todo), batch_size):
            if started and await indexing_paused(db):
                raise IndexingStopped
            positions = todo[start : start + batch_size]
            embedded = await embedder.embed_documents([chunks[p].content for p in positions])
            if len(embedded) != len(positions):
                raise AIProviderError(
                    f"Embedding provider returned {len(embedded)} vectors for {len(positions)} chunks"
                )
            for position, vector in zip(positions, embedded, strict=True):
                vectors[position] = vector
            started = True
    except (AIProviderBusy, IndexingStopped):
        # Keep what was embedded so far; the document is going back to the queue.
        await _save_chunks(db, document, chunks, vectors, model_tag)
        raise

    # 4. Replace any previous vectors with the complete set
    await _save_chunks(db, document, chunks, vectors, model_tag, commit=False)

    full_text = "\n\n".join(pages)
    document.extracted_text = full_text[:TEXT_PREVIEW_LIMIT]
    document.char_count = len(full_text)
    document.chunk_count = len(chunks)
    document.page_count = meta.get("page_count") or (len(pages) if len(pages) > 1 else None)
    document.embedding_model = model_tag
    document.doc_metadata = {**(document.doc_metadata or {}), **meta}
    document.status = DocumentStatus.READY
    document.error_message = None
    document.processed_at = datetime.now(timezone.utc)
    replaced_thumbnail = await attach_thumbnail(document, path)

    await db.commit()
    if replaced_thumbnail:
        storage.delete(replaced_thumbnail)
    logger.info("Indexed document %s (%d chunks)", document.id, len(chunks))


async def _saved_vectors(db, document: Document) -> dict[tuple[int, str], list[float]]:
    """Vectors already stored for this document, keyed by chunk index and text."""
    rows = await db.execute(
        select(DocumentChunk.chunk_index, DocumentChunk.content, DocumentChunk.embedding).where(
            DocumentChunk.document_id == document.id, DocumentChunk.embedding.is_not(None)
        )
    )
    return {(index, content): list(embedding) for index, content, embedding in rows.all()}


async def _save_chunks(
    db,
    document: Document,
    chunks,
    vectors: list[list[float] | None],
    model_tag: str,
    *,
    commit: bool = True,
) -> None:
    """Replace the document's chunk rows with those that have a vector.

    Called with a partial set when indexing is interrupted (the rows are the
    saved progress) and with the full set when it completes.
    """
    await db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document.id))
    db.add_all(
        [
            DocumentChunk(
                document_id=document.id,
                chunk_index=chunk.index,
                content=chunk.content,
                token_estimate=chunk.token_estimate,
                page_number=chunk.page_number,
                embedding=vector,
            )
            for chunk, vector in zip(chunks, vectors, strict=True)
            if vector is not None
        ]
    )
    document.embedding_model = model_tag
    if commit:
        await db.commit()
        logger.info(
            "Saved %d/%d embedded chunks of %s before pausing",
            sum(v is not None for v in vectors), len(vectors), document.id,
        )


async def _store_without_indexing(db, document: Document) -> None:
    """Images are library content only: confirm the file exists, then mark ready."""
    path = storage.absolute_path(document.storage_key)  # raises StorageError if missing

    await db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document.id))
    document.extracted_text = None
    document.char_count = 0
    document.chunk_count = 0
    document.page_count = None
    document.embedding_model = None
    document.status = DocumentStatus.READY
    document.error_message = None
    document.processed_at = datetime.now(timezone.utc)
    replaced_thumbnail = await attach_thumbnail(document, path)

    await db.commit()
    if replaced_thumbnail:
        storage.delete(replaced_thumbnail)
    logger.info("Stored image %s (not indexed)", document.id)


async def attach_thumbnail(document: Document, path: Path) -> str | None:
    """Render and store a cover for `document`, setting thumbnail_key.

    Returns the previous thumbnail's storage key, for the caller to delete once
    the new key is committed. A thumbnail is a nicety: any failure is logged and
    the document keeps whatever cover it had.
    """
    try:
        webp = await asyncio.to_thread(document_thumbnail, path, document.extension)
        if webp is None:
            return None
        stored = await asyncio.to_thread(storage.save, io.BytesIO(webp), "webp")
    except (ImageError, StorageError) as exc:
        logger.warning("No thumbnail for %s: %s", document.id, exc)
        return None
    previous = document.thumbnail_key
    document.thumbnail_key = stored.storage_key
    return previous


async def _requeue(db, document: Document, note: str) -> None:
    """Back to the queue with a note; nothing is wrong with the document itself."""
    await db.rollback()
    document.status = DocumentStatus.PENDING
    document.error_message = note[:2000]
    await db.commit()
    logger.info("Ingestion of %s requeued: %s", document.id, note)


async def _defer(db, document: Document, message: str, retry_after: float) -> None:
    """The provider is busy, not broken: back to the queue, and hold the worker off."""
    await _requeue(db, document, f"Waiting for the AI provider: {message}")
    _pause_worker(retry_after)
    logger.warning(
        "Ingestion of %s deferred for %.0fs: %s", document.id, provider_paused_for(), message
    )


async def _fail(db, document: Document, message: str) -> None:
    await db.rollback()
    document.status = DocumentStatus.FAILED
    document.error_message = message[:2000]
    document.chunk_count = 0
    await db.commit()
    logger.error("Ingestion failed for %s: %s", document.id, message)
