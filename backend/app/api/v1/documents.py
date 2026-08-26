"""The Document Center: upload, browse, inspect, re-index, download, delete."""

from __future__ import annotations

import asyncio
import uuid
from pathlib import Path

from fastapi import (
    APIRouter,
    Body,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy import distinct, func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import AdminUser, CurrentUser, DbSession, Pagination
from app.models.document import Collection, Document, DocumentChunk, DocumentStatus
from app.models.user import UserRole
from app.schemas.common import Message, Page
from app.schemas.document import (
    ChunkRead,
    DocumentDetail,
    DocumentRead,
    DocumentUpdate,
    SearchHit,
    UploadResponse,
    UploadResult,
)
from app.services.extraction import SUPPORTED_EXTENSIONS
from app.services.ingestion import notify_new_documents
from app.services.search import find_similar
from app.services.storage import StorageError, storage

router = APIRouter(prefix="/documents", tags=["documents"])

TEXT_PREVIEW_CHARS = 8000
_DOCUMENT_LOADS = (
    selectinload(Document.uploader),
    selectinload(Document.collection),
)


def _split_tags(raw: str | None) -> list[str]:
    if not raw:
        return []
    seen: dict[str, None] = {}
    for tag in raw.split(","):
        cleaned = tag.strip().lower()[:60]
        if cleaned:
            seen[cleaned] = None
    return list(seen)


# --------------------------------------------------------------------------- #
# Listing
# --------------------------------------------------------------------------- #
@router.get("", response_model=Page[DocumentRead])
async def list_documents(
    db: DbSession,
    _: CurrentUser,
    pagination: Pagination,
    search: str | None = Query(None, description="Match title, filename or description"),
    status_filter: DocumentStatus | None = Query(None, alias="status"),
    collection_id: uuid.UUID | None = None,
    uploader_id: uuid.UUID | None = None,
    extension: str | None = None,
    tag: list[str] | None = Query(None),
    sort: str = Query("created_at", pattern="^(created_at|title|size_bytes|chunk_count)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
) -> Page[DocumentRead]:
    filters = []
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                Document.title.ilike(pattern),
                Document.original_filename.ilike(pattern),
                Document.description.ilike(pattern),
            )
        )
    if status_filter is not None:
        filters.append(Document.status == status_filter)
    if collection_id is not None:
        filters.append(Document.collection_id == collection_id)
    if uploader_id is not None:
        filters.append(Document.uploaded_by_id == uploader_id)
    if extension:
        filters.append(Document.extension == extension.lstrip(".").lower())
    if tag:
        filters.append(Document.tags.overlap([t.lower() for t in tag]))

    total = (
        await db.execute(select(func.count()).select_from(Document).where(*filters))
    ).scalar_one()

    column = getattr(Document, sort)
    stmt = (
        select(Document)
        .options(*_DOCUMENT_LOADS)
        .where(*filters)
        .order_by(column.desc() if order == "desc" else column.asc())
        .offset(pagination.offset)
        .limit(pagination.page_size)
    )
    documents = list((await db.execute(stmt)).scalars())

    return Page[DocumentRead](
        items=[DocumentRead.model_validate(d) for d in documents],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.get("/tags", response_model=list[str])
async def list_tags(db: DbSession, _: CurrentUser) -> list[str]:
    rows = await db.execute(select(distinct(func.unnest(Document.tags))).order_by(1))
    return [row[0] for row in rows.all()]


@router.get("/supported-types", response_model=dict[str, str])
async def supported_types(_: CurrentUser) -> dict[str, str]:
    return SUPPORTED_EXTENSIONS


# --------------------------------------------------------------------------- #
# Upload
# --------------------------------------------------------------------------- #
@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_documents(
    db: DbSession,
    user: CurrentUser,
    files: list[UploadFile] = File(..., description="One or more documents"),
    collection_id: uuid.UUID | None = Form(None),
    tags: str | None = Form(None, description="Comma-separated"),
    description: str | None = Form(None),
) -> UploadResponse:
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="No files were provided"
        )

    if collection_id is not None:
        exists = (
            await db.execute(select(Collection.id).where(Collection.id == collection_id))
        ).scalar_one_or_none()
        if exists is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Collection not found"
            )

    parsed_tags = _split_tags(tags)
    results: list[UploadResult] = []
    # result-index -> document id, so the response can be filled in after the
    # commit from a query that eagerly loads uploader/collection. Serialising
    # the freshly-flushed object here would lazy-load a relationship inside the
    # async context and raise MissingGreenlet.
    pending: dict[int, uuid.UUID] = {}

    for upload in files:
        filename = upload.filename or "untitled"
        extension = Path(filename).suffix.lstrip(".").lower()

        if extension not in SUPPORTED_EXTENSIONS:
            results.append(
                UploadResult(
                    filename=filename,
                    ok=False,
                    error=(
                        f"Unsupported type '.{extension or '?'}'. Allowed: "
                        + ", ".join(sorted(SUPPORTED_EXTENSIONS))
                    ),
                )
            )
            continue

        try:
            stored = await asyncio.to_thread(storage.save, upload.file, extension)
        except StorageError as exc:
            results.append(UploadResult(filename=filename, ok=False, error=str(exc)))
            continue
        finally:
            await upload.close()

        duplicate = (
            await db.execute(
                select(Document).where(Document.checksum_sha256 == stored.checksum_sha256)
            )
        ).scalar_one_or_none()
        if duplicate is not None:
            storage.delete(stored.storage_key)
            results.append(
                UploadResult(
                    filename=filename,
                    ok=False,
                    error=f"Identical content already indexed as '{duplicate.title}'",
                )
            )
            continue

        document = Document(
            title=Path(filename).stem[:500] or filename,
            description=description,
            tags=parsed_tags,
            original_filename=filename[:500],
            storage_key=stored.storage_key,
            content_type=upload.content_type or SUPPORTED_EXTENSIONS[extension],
            extension=extension,
            size_bytes=stored.size_bytes,
            checksum_sha256=stored.checksum_sha256,
            status=DocumentStatus.PENDING,
            uploaded_by_id=user.id,
            collection_id=collection_id,
        )
        db.add(document)
        await db.flush()
        pending[len(results)] = document.id
        results.append(UploadResult(filename=filename, ok=True))

    await db.commit()

    if pending:
        loaded = {
            d.id: DocumentRead.model_validate(d)
            for d in (
                await db.execute(
                    select(Document)
                    .options(*_DOCUMENT_LOADS)
                    .where(Document.id.in_(list(pending.values())))
                )
            ).scalars()
        }
        for position, document_id in pending.items():
            results[position].document = loaded.get(document_id)

    if pending:
        notify_new_documents()

    return UploadResponse(
        uploaded=sum(1 for r in results if r.ok),
        failed=sum(1 for r in results if not r.ok),
        results=results,
    )


# --------------------------------------------------------------------------- #
# Single document
# --------------------------------------------------------------------------- #
async def _get_document(db, document_id: uuid.UUID) -> Document:
    document = (
        await db.execute(
            select(Document).options(*_DOCUMENT_LOADS).where(Document.id == document_id)
        )
    ).scalar_one_or_none()
    if document is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    return document


def _may_modify(user, document: Document) -> bool:
    return user.role == UserRole.ADMIN or document.uploaded_by_id == user.id


@router.get("/{document_id}", response_model=DocumentDetail)
async def get_document(
    document_id: uuid.UUID, db: DbSession, _: CurrentUser
) -> DocumentDetail:
    document = await _get_document(db, document_id)
    detail = DocumentDetail.model_validate(document)
    detail.text_preview = (document.extracted_text or "")[:TEXT_PREVIEW_CHARS] or None
    return detail


@router.patch("/{document_id}", response_model=DocumentRead)
async def update_document(
    document_id: uuid.UUID, payload: DocumentUpdate, db: DbSession, user: CurrentUser
) -> DocumentRead:
    document = await _get_document(db, document_id)
    if not _may_modify(user, document):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only edit documents you uploaded",
        )

    data = payload.model_dump(exclude_unset=True)
    if "tags" in data and data["tags"] is not None:
        data["tags"] = _split_tags(",".join(data["tags"]))
    if data.get("collection_id") is not None:
        exists = (
            await db.execute(
                select(Collection.id).where(Collection.id == data["collection_id"])
            )
        ).scalar_one_or_none()
        if exists is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Collection not found"
            )

    for field, value in data.items():
        setattr(document, field, value)
    await db.commit()

    return DocumentRead.model_validate(await _get_document(db, document_id))


@router.get("/{document_id}/download")
async def download_document(document_id: uuid.UUID, db: DbSession, _: CurrentUser):
    document = await _get_document(db, document_id)
    try:
        path = storage.absolute_path(document.storage_key)
    except StorageError as exc:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=str(exc)) from exc
    return FileResponse(
        path, filename=document.original_filename, media_type=document.content_type
    )


@router.get("/{document_id}/chunks", response_model=Page[ChunkRead])
async def list_chunks(
    document_id: uuid.UUID, db: DbSession, _: CurrentUser, pagination: Pagination
) -> Page[ChunkRead]:
    await _get_document(db, document_id)
    total = (
        await db.execute(
            select(func.count())
            .select_from(DocumentChunk)
            .where(DocumentChunk.document_id == document_id)
        )
    ).scalar_one()
    chunks = list(
        (
            await db.execute(
                select(DocumentChunk)
                .where(DocumentChunk.document_id == document_id)
                .order_by(DocumentChunk.chunk_index)
                .offset(pagination.offset)
                .limit(pagination.page_size)
            )
        ).scalars()
    )
    return Page[ChunkRead](
        items=[ChunkRead.model_validate(c) for c in chunks],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.get("/{document_id}/similar", response_model=list[SearchHit])
async def similar_documents(
    document_id: uuid.UUID,
    db: DbSession,
    _: CurrentUser,
    limit: int = Query(5, ge=1, le=20),
) -> list[SearchHit]:
    await _get_document(db, document_id)
    return await find_similar(db, document_id, limit)


@router.post("/{document_id}/reprocess", response_model=Message)
async def reprocess_document(
    document_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> Message:
    document = await _get_document(db, document_id)
    if not _may_modify(user, document):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only reprocess documents you uploaded",
        )
    if document.status == DocumentStatus.PROCESSING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="This document is already processing"
        )

    document.status = DocumentStatus.PENDING
    document.error_message = None
    await db.commit()

    notify_new_documents()
    return Message(detail="Re-indexing has been queued")


@router.delete("/{document_id}", response_model=Message)
async def delete_document(
    document_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> Message:
    document = await _get_document(db, document_id)
    if not _may_modify(user, document):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete documents you uploaded",
        )

    storage_key = document.storage_key
    await db.delete(document)  # chunks cascade
    await db.commit()
    storage.delete(storage_key)
    return Message(detail="Document deleted")


@router.post("/bulk-delete", response_model=Message)
async def bulk_delete(
    db: DbSession,
    _: AdminUser,
    document_ids: list[uuid.UUID] = Body(..., embed=True),
) -> Message:
    if not document_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="No documents were selected"
        )
    documents = list(
        (await db.execute(select(Document).where(Document.id.in_(document_ids)))).scalars()
    )
    keys = [d.storage_key for d in documents]
    for document in documents:
        await db.delete(document)
    await db.commit()
    for key in keys:
        storage.delete(key)
    return Message(detail=f"Deleted {len(documents)} document(s)")
