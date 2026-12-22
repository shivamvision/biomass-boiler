"""The Document Center: upload, browse, inspect, re-index, download, delete."""

from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta, timezone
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
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import selectinload

from app.api.deps import AdminUser, CurrentUser, DbSession, Pagination
from app.models.boiler import BoilerModel, document_boiler_models
from app.models.document import (
    IMAGE_CATEGORY,
    OTHER_CATEGORY,
    Collection,
    Document,
    DocumentChunk,
    DocumentStatus,
    DocumentVersion,
    DocumentView,
)
from app.models.taxonomy import DocumentCategoryRecord
from app.models.user import UserRole
from app.schemas.common import Message, Page
from app.schemas.document import (
    CategoryCount,
    ChunkRead,
    DocumentDetail,
    DocumentMove,
    DocumentRead,
    DocumentUpdate,
    DocumentVersionRead,
    IndexingState,
    RecentlyViewed,
    SearchHit,
    UploadResponse,
    UploadResult,
)
from app.services.extraction import IMAGE_EXTENSIONS, UPLOADABLE_EXTENSIONS
from app.services.folders import subtree_ids
from app.services.ingestion import (
    STALE_PROCESSING_MINUTES,
    indexing_pause_info,
    notify_new_documents,
    provider_paused_for,
    reclaim_stale_documents,
    set_indexing_paused,
)
from app.services.search import find_similar, for_boiler_model
from app.services.storage import StorageError, storage

router = APIRouter(prefix="/documents", tags=["documents"])

TEXT_PREVIEW_CHARS = 8000
DOCUMENT_LOADS = (
    selectinload(Document.uploader),
    selectinload(Document.collection),
    selectinload(Document.boiler_models),
)


async def _valid_category(db, slug: str | None, *, fallback: str) -> str:
    """Resolve a category slug against the admin-managed list."""
    if not slug:
        return fallback
    exists = (
        await db.execute(
            select(DocumentCategoryRecord.slug).where(DocumentCategoryRecord.slug == slug)
        )
    ).scalar_one_or_none()
    if exists is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown document category '{slug}'"
        )
    return exists


async def _load_boiler_models(db, ids: list[uuid.UUID]) -> list[BoilerModel]:
    unique = list(dict.fromkeys(ids))
    if not unique:
        return []
    models = list(
        (await db.execute(select(BoilerModel).where(BoilerModel.id.in_(unique)))).scalars()
    )
    if len(models) != len(unique):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Boiler model not found"
        )
    return models


def _split_tags(raw: str | None) -> list[str]:
    if not raw:
        return []
    seen: dict[str, None] = {}
    for tag in raw.split(","):
        cleaned = tag.strip().lower()[:60]
        if cleaned:
            seen[cleaned] = None
    return list(seen)


def document_search_filter(term: str):
    pattern = f"%{term.strip()}%"
    return or_(
        Document.title.ilike(pattern),
        Document.original_filename.ilike(pattern),
        Document.description.ilike(pattern),
        Document.tags.any(term.strip().lower()),
        Document.id.in_(
            select(document_boiler_models.c.document_id)
            .join(BoilerModel, BoilerModel.id == document_boiler_models.c.boiler_model_id)
            .where(or_(BoilerModel.name.ilike(pattern), BoilerModel.model_number.ilike(pattern)))
        ),
    )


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
    collection_id: uuid.UUID | None = Query(None, description="Documents in this folder"),
    include_subfolders: bool = Query(
        False, description="With collection_id, also documents in every folder beneath it"
    ),
    unfiled: bool = Query(False, description="Only documents in no folder (the top level)"),
    uploader_id: uuid.UUID | None = None,
    extension: str | None = None,
    tag: list[str] | None = Query(None),
    category: str | None = None,
    boiler_model_id: uuid.UUID | None = None,
    include_general: bool = Query(
        False, description="With boiler_model_id, also include documents linked to no model"
    ),
    sort: str = Query(
        "created_at",
        pattern="^(created_at|updated_at|title|size_bytes|chunk_count|popular)$",
        description="popular = most opened across all users",
    ),
    order: str = Query("desc", pattern="^(asc|desc)$"),
) -> Page[DocumentRead]:
    filters = []
    if search:
        filters.append(document_search_filter(search))
    if category is not None:
        filters.append(Document.category == category)
    if boiler_model_id is not None:
        if include_general:
            filters.append(for_boiler_model(boiler_model_id))
        else:
            filters.append(
                Document.id.in_(
                    select(document_boiler_models.c.document_id).where(
                        document_boiler_models.c.boiler_model_id == boiler_model_id
                    )
                )
            )
    if status_filter is not None:
        filters.append(Document.status == status_filter)
    if collection_id is not None:
        if include_subfolders:
            filters.append(Document.collection_id.in_(await subtree_ids(db, collection_id)))
        else:
            filters.append(Document.collection_id == collection_id)
    elif unfiled:
        filters.append(Document.collection_id.is_(None))
    if uploader_id is not None:
        filters.append(Document.uploaded_by_id == uploader_id)
    if extension:
        filters.append(Document.extension == extension.lstrip(".").lower())
    if tag:
        filters.append(Document.tags.overlap([t.lower() for t in tag]))

    total = (
        await db.execute(select(func.count()).select_from(Document).where(*filters))
    ).scalar_one()

    stmt = select(Document).options(*DOCUMENT_LOADS).where(*filters)
    if sort == "popular":
        views = (
            select(DocumentView.document_id, func.sum(DocumentView.view_count).label("views"))
            .group_by(DocumentView.document_id)
            .subquery()
        )
        column = func.coalesce(views.c.views, 0)
        stmt = stmt.outerjoin(views, views.c.document_id == Document.id)
    else:
        column = getattr(Document, sort)
    stmt = (
        stmt.order_by(column.desc() if order == "desc" else column.asc(), Document.title)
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
    return UPLOADABLE_EXTENSIONS


@router.get("/categories", response_model=list[CategoryCount])
async def list_categories(
    db: DbSession,
    _: CurrentUser,
    ready_only: bool = Query(True, description="Count only documents that can be opened"),
    boiler_model_id: uuid.UUID | None = None,
) -> list[CategoryCount]:
    stmt = select(Document.category, func.count()).group_by(Document.category)
    if ready_only:
        stmt = stmt.where(Document.status == DocumentStatus.READY)
    if boiler_model_id is not None:
        stmt = stmt.where(for_boiler_model(boiler_model_id))
    counts = dict((await db.execute(stmt)).all())

    categories = (
        await db.execute(
            select(DocumentCategoryRecord).order_by(
                DocumentCategoryRecord.position, DocumentCategoryRecord.name
            )
        )
    ).scalars()
    return [
        CategoryCount(
            value=category.slug,
            label=category.name,
            count=counts.get(category.slug, 0),
            icon=category.icon,
            color=category.color,
            position=category.position,
        )
        for category in categories
    ]


@router.get("/recently-viewed", response_model=list[RecentlyViewed])
async def recently_viewed(
    db: DbSession,
    user: CurrentUser,
    limit: int = Query(10, ge=1, le=50),
) -> list[RecentlyViewed]:
    rows = await db.execute(
        select(DocumentView)
        .options(selectinload(DocumentView.document).options(*DOCUMENT_LOADS))
        .where(DocumentView.user_id == user.id)
        .order_by(DocumentView.viewed_at.desc())
        .limit(limit)
    )
    return [
        RecentlyViewed(
            viewed_at=view.viewed_at,
            view_count=view.view_count,
            document=DocumentRead.model_validate(view.document),
        )
        for view in rows.scalars()
    ]


# --------------------------------------------------------------------------- #
# Upload
# --------------------------------------------------------------------------- #
async def _indexing_state(
    db, collection_id: uuid.UUID | None = None, include_subfolders: bool = True
) -> IndexingState:
    filters = []
    if collection_id is not None:
        if include_subfolders:
            filters.append(Document.collection_id.in_(await subtree_ids(db, collection_id)))
        else:
            filters.append(Document.collection_id == collection_id)
    rows = (
        await db.execute(
            select(Document.status, func.count()).where(*filters).group_by(Document.status)
        )
    ).all()
    counts = {state.value: 0 for state in DocumentStatus}
    for state, count in rows:
        counts[getattr(state, "value", state)] = count
    pause = await indexing_pause_info(db)
    return IndexingState(
        **counts,
        paused=bool(pause.get("paused")),
        paused_at=pause.get("paused_at"),
        paused_by=pause.get("paused_by"),
        provider_wait_seconds=int(provider_paused_for()),
    )


@router.get("/status-counts", response_model=IndexingState)
async def status_counts(
    db: DbSession,
    _: CurrentUser,
    collection_id: uuid.UUID | None = Query(None, description="Only documents under this folder"),
    include_subfolders: bool = Query(True, description="With collection_id, count its subfolders too"),
) -> IndexingState:
    """How many documents sit in each indexing state, library-wide or under one folder,
    and whether indexing is stopped.

    The Document Centre uses this to flag failed documents wherever you are in
    the tree, not only on the page that happens to list them.
    """
    return await _indexing_state(db, collection_id, include_subfolders)


@router.post("/indexing/pause", response_model=IndexingState)
async def pause_indexing(db: DbSession, user: AdminUser) -> IndexingState:
    """Stop indexing. Queued documents keep their place; documents being indexed
    go back to the queue at their next batch. Nothing is lost."""
    await set_indexing_paused(db, True, by=user.full_name or user.email)
    return await _indexing_state(db)


@router.post("/indexing/resume", response_model=IndexingState)
async def resume_indexing(db: DbSession, _: AdminUser) -> IndexingState:
    """Let the worker pick up the queue again."""
    await set_indexing_paused(db, False)
    return await _indexing_state(db)


@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_documents(
    db: DbSession,
    user: CurrentUser,
    files: list[UploadFile] = File(..., description="One or more documents"),
    collection_id: uuid.UUID | None = Form(None),
    tags: str | None = Form(None, description="Comma-separated"),
    description: str | None = Form(None),
    category: str | None = Form(
        None, description="Omit to file images under Image and everything else under Other"
    ),
    boiler_model_ids: str | None = Form(None, description="Comma-separated boiler model ids"),
) -> UploadResponse:
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="No files were provided"
        )

    try:
        parsed_model_ids = [
            uuid.UUID(part.strip()) for part in (boiler_model_ids or "").split(",") if part.strip()
        ]
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="boiler_model_ids must be comma-separated UUIDs",
        ) from None
    boiler_models = await _load_boiler_models(db, parsed_model_ids)
    chosen_category = await _valid_category(db, category, fallback="")

    if collection_id is not None:
        exists = (
            await db.execute(select(Collection.id).where(Collection.id == collection_id))
        ).scalar_one_or_none()
        if exists is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Folder not found"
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

        if extension not in UPLOADABLE_EXTENSIONS:
            results.append(
                UploadResult(
                    filename=filename,
                    ok=False,
                    error=(
                        f"Unsupported type '.{extension or '?'}'. Allowed: "
                        + ", ".join(sorted(UPLOADABLE_EXTENSIONS))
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
            category=chosen_category
            or (IMAGE_CATEGORY if extension in IMAGE_EXTENSIONS else OTHER_CATEGORY),
            original_filename=filename[:500],
            storage_key=stored.storage_key,
            content_type=upload.content_type or UPLOADABLE_EXTENSIONS[extension],
            extension=extension,
            size_bytes=stored.size_bytes,
            checksum_sha256=stored.checksum_sha256,
            status=DocumentStatus.PENDING,
            uploaded_by_id=user.id,
            collection_id=collection_id,
            boiler_models=list(boiler_models),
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
                    .options(*DOCUMENT_LOADS)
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
            select(Document).options(*DOCUMENT_LOADS).where(Document.id == document_id)
        )
    ).scalar_one_or_none()
    if document is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    return document


def _may_modify(user, document: Document) -> bool:
    return user.role == UserRole.ADMIN or document.uploaded_by_id == user.id


def _requeueable(document: Document) -> bool:
    """A document may be re-indexed unless the worker is genuinely busy with it.

    One left in `processing` for longer than the worker's own stale limit was
    interrupted (a restart, a crash) and may be requeued like a failed one.
    """
    if document.status != DocumentStatus.PROCESSING:
        return True
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=STALE_PROCESSING_MINUTES)
    return document.updated_at < cutoff


def _requeue(document: Document) -> None:
    document.status = DocumentStatus.PENDING
    document.error_message = None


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
    model_ids = data.pop("boiler_model_ids", None)
    if model_ids is not None:
        document.boiler_models = await _load_boiler_models(db, model_ids)
    if "category" in data:
        if data["category"] is None:
            data.pop("category")  # the column is required; null means "leave as is"
        else:
            data["category"] = await _valid_category(db, data["category"], fallback=OTHER_CATEGORY)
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
                status_code=status.HTTP_404_NOT_FOUND, detail="Folder not found"
            )

    for field, value in data.items():
        setattr(document, field, value)
    await db.commit()
    # Sessions don't expire on commit, so without this the re-read below would
    # return the stale `collection` relationship after a collection change.
    db.expire(document)

    return DocumentRead.model_validate(await _get_document(db, document_id))


@router.post("/{document_id}/view", response_model=Message)
async def record_view(document_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Message:
    """Called by the mobile app whenever a document is opened."""
    await _get_document(db, document_id)
    stmt = insert(DocumentView).values(
        id=uuid.uuid4(), user_id=user.id, document_id=document_id
    )
    await db.execute(
        stmt.on_conflict_do_update(
            constraint="uq_document_view_per_user",
            set_={
                "viewed_at": func.now(),
                "view_count": DocumentView.view_count + 1,
            },
        )
    )
    await db.commit()
    return Message(detail="View recorded")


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


@router.get("/{document_id}/thumbnail")
async def document_thumbnail(document_id: uuid.UUID, db: DbSession, _: CurrentUser):
    document = await _get_document(db, document_id)
    if not document.thumbnail_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No thumbnail")
    try:
        path = storage.absolute_path(document.thumbnail_key)
    except StorageError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    # The URL is versioned by processing time, so caching for a month is safe.
    return FileResponse(
        path, media_type="image/webp", headers={"Cache-Control": "private, max-age=2592000"}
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
    if not _requeueable(document):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="This document is already processing"
        )

    _requeue(document)
    await db.commit()

    notify_new_documents()
    return Message(detail="Re-indexing has been queued")


@router.get("/{document_id}/versions", response_model=list[DocumentVersionRead])
async def list_versions(
    document_id: uuid.UUID, db: DbSession, _: CurrentUser
) -> list[DocumentVersionRead]:
    await _get_document(db, document_id)
    versions = (
        await db.execute(
            select(DocumentVersion)
            .options(selectinload(DocumentVersion.replaced_by))
            .where(DocumentVersion.document_id == document_id)
            .order_by(DocumentVersion.version.desc())
        )
    ).scalars()
    return [DocumentVersionRead.model_validate(v) for v in versions]


@router.post(
    "/{document_id}/versions", response_model=DocumentDetail, status_code=status.HTTP_201_CREATED
)
async def upload_new_version(
    document_id: uuid.UUID,
    db: DbSession,
    user: CurrentUser,
    file: UploadFile = File(..., description="The replacement file"),
    note: str | None = Form(None, description="What changed in this revision"),
) -> DocumentDetail:
    """Replace a document's file, keeping the old one in its version history.

    Title, category, tags and model links stay as they are, and the new file is
    re-indexed so the assistant only ever quotes the current revision.
    """
    document = await _get_document(db, document_id)
    if not _may_modify(user, document):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only replace documents you uploaded",
        )

    filename = file.filename or "untitled"
    extension = Path(filename).suffix.lstrip(".").lower()
    if extension not in UPLOADABLE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported type '.{extension or '?'}'. Allowed: "
            + ", ".join(sorted(UPLOADABLE_EXTENSIONS)),
        )

    try:
        stored = await asyncio.to_thread(storage.save, file.file, extension)
    except StorageError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    finally:
        await file.close()

    if stored.checksum_sha256 == document.checksum_sha256:
        storage.delete(stored.storage_key)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That file is identical to the current version",
        )

    # Archive what is being replaced, then point the document at the new file.
    db.add(
        DocumentVersion(
            document_id=document.id,
            version=document.version,
            original_filename=document.original_filename,
            storage_key=document.storage_key,
            content_type=document.content_type,
            extension=document.extension,
            size_bytes=document.size_bytes,
            checksum_sha256=document.checksum_sha256,
            page_count=document.page_count,
            note=(note or None) and note.strip()[:300],
            replaced_by_id=user.id,
        )
    )
    document.version += 1
    document.original_filename = filename[:500]
    document.storage_key = stored.storage_key
    document.content_type = file.content_type or UPLOADABLE_EXTENSIONS[extension]
    document.extension = extension
    document.size_bytes = stored.size_bytes
    document.checksum_sha256 = stored.checksum_sha256
    document.page_count = None
    document.status = DocumentStatus.PENDING
    document.error_message = None
    document.processed_at = None
    await db.commit()

    notify_new_documents()
    db.expire(document)
    detail = DocumentDetail.model_validate(await _get_document(db, document_id))
    return detail


@router.get("/{document_id}/versions/{version_id}/download")
async def download_version(
    document_id: uuid.UUID, version_id: uuid.UUID, db: DbSession, _: CurrentUser
):
    version = (
        await db.execute(
            select(DocumentVersion).where(
                DocumentVersion.id == version_id, DocumentVersion.document_id == document_id
            )
        )
    ).scalar_one_or_none()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")
    try:
        path = storage.absolute_path(version.storage_key)
    except StorageError as exc:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=str(exc)) from exc
    return FileResponse(
        path, filename=version.original_filename, media_type=version.content_type
    )


@router.post("/reindex-all", response_model=Message)
async def reindex_all(db: DbSession, _: AdminUser) -> Message:
    """Requeue every indexable document; used by AI Knowledge Management."""
    result = await db.execute(
        Document.__table__.update()
        .where(Document.status.in_([DocumentStatus.READY, DocumentStatus.FAILED]))
        .values(status=DocumentStatus.PENDING, error_message=None)
    )
    await db.commit()
    notify_new_documents()
    return Message(detail=f"{result.rowcount or 0} document(s) queued for re-indexing")


@router.post("/reindex-failed", response_model=Message)
async def reindex_failed(
    db: DbSession,
    _: AdminUser,
    collection_id: uuid.UUID | None = Query(None, description="Only documents under this folder"),
    include_subfolders: bool = Query(True, description="With collection_id, its subfolders too"),
) -> Message:
    """Requeue every failed document, library-wide or beneath one folder.

    Documents stuck in `processing` since before the worker's stale limit are
    requeued as well: they were interrupted, not indexed.
    """
    filters = [Document.status == DocumentStatus.FAILED]
    if collection_id is not None:
        if include_subfolders:
            filters.append(Document.collection_id.in_(await subtree_ids(db, collection_id)))
        else:
            filters.append(Document.collection_id == collection_id)
    result = await db.execute(
        Document.__table__.update()
        .where(*filters)
        .values(status=DocumentStatus.PENDING, error_message=None)
    )
    await db.commit()
    failed = result.rowcount or 0
    stuck = await reclaim_stale_documents()
    if failed or stuck:
        notify_new_documents()
    detail = f"{failed} failed document(s) queued for re-indexing"
    if stuck:
        detail += f", plus {stuck} that had stalled while indexing"
    return Message(detail=detail)


@router.post("/bulk-reprocess", response_model=Message)
async def bulk_reprocess(
    db: DbSession,
    user: CurrentUser,
    document_ids: list[uuid.UUID] = Body(..., embed=True),
) -> Message:
    """Requeue the selected documents. Administrators any; other users their own uploads."""
    ids = list(dict.fromkeys(document_ids))
    if not ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="No documents were selected"
        )
    documents = list(
        (await db.execute(select(Document).where(Document.id.in_(ids)))).scalars()
    )
    if len(documents) != len(ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    if any(not _may_modify(user, d) for d in documents):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only re-index documents you uploaded",
        )

    queued = busy = 0
    for document in documents:
        if _requeueable(document):
            _requeue(document)
            queued += 1
        else:
            busy += 1
    await db.commit()
    if queued:
        notify_new_documents()
    detail = f"{queued} document(s) queued for re-indexing"
    if busy:
        detail += f"; {busy} already indexing"
    return Message(detail=detail)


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

    keys = [k for k in (document.storage_key, document.thumbnail_key) if k]
    keys += (
        (
            await db.execute(
                select(DocumentVersion.storage_key).where(
                    DocumentVersion.document_id == document_id
                )
            )
        )
        .scalars()
        .all()
    )
    await db.delete(document)  # chunks and versions cascade
    await db.commit()
    for key in keys:
        storage.delete(key)
    return Message(detail="Document deleted")


@router.post("/move", response_model=Message)
async def move_documents(payload: DocumentMove, db: DbSession, user: CurrentUser) -> Message:
    """File documents into a folder (or, with a null folder, back at the top level).

    Administrators move anything; other users only what they uploaded.
    """
    if payload.collection_id is not None:
        exists = (
            await db.execute(
                select(Collection.id).where(Collection.id == payload.collection_id)
            )
        ).scalar_one_or_none()
        if exists is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Folder not found")

    ids = list(dict.fromkeys(payload.document_ids))
    documents = list(
        (await db.execute(select(Document).where(Document.id.in_(ids)))).scalars()
    )
    if len(documents) != len(ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    denied = [d for d in documents if not _may_modify(user, d)]
    if denied:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only move documents you uploaded",
        )

    for document in documents:
        document.collection_id = payload.collection_id
    await db.commit()
    return Message(detail=f"Moved {len(documents)} document(s)")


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
        (
            await db.execute(
                select(Document)
                .options(selectinload(Document.boiler_models))
                .where(Document.id.in_(document_ids))
            )
        ).scalars()
    )
    keys = [k for d in documents for k in (d.storage_key, d.thumbnail_key) if k]
    keys += (
        (
            await db.execute(
                select(DocumentVersion.storage_key).where(
                    DocumentVersion.document_id.in_(document_ids)
                )
            )
        )
        .scalars()
        .all()
    )
    for document in documents:
        await db.delete(document)
    await db.commit()
    for key in keys:
        storage.delete(key)
    return Message(detail=f"Deleted {len(documents)} document(s)")
