"""Boiler models — the product catalogue documentation and issues hang off."""

from __future__ import annotations

import asyncio
import io
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from slugify import slugify
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import AdminUser, CurrentUser, DbSession, Pagination
from app.models.boiler import BoilerModel, document_boiler_models
from app.models.document import Document, DocumentStatus
from app.models.issue import Issue, IssueStatus
from app.models.user import UserRole
from app.schemas.boiler import (
    BoilerModelCreate,
    BoilerModelDetail,
    BoilerModelRead,
    BoilerModelUpdate,
)
from app.models.taxonomy import BoilerCategory, DocumentCategoryRecord
from app.schemas.common import Message, Page
from app.schemas.document import CategoryCount
from app.services.images import PHOTO_MAX_UPLOAD_BYTES, ImageError, boiler_photo
from app.services.storage import StorageError, storage

router = APIRouter(prefix="/boiler-models", tags=["boiler models"])

MODEL_LOADS = (selectinload(BoilerModel.category),)


async def _unique_slug(db, name: str, exclude_id: uuid.UUID | None = None) -> str:
    base = slugify(name)[:200] or "boiler-model"
    slug = base
    suffix = 2
    while True:
        stmt = select(BoilerModel.id).where(BoilerModel.slug == slug)
        if exclude_id:
            stmt = stmt.where(BoilerModel.id != exclude_id)
        if (await db.execute(stmt)).scalar_one_or_none() is None:
            return slug
        slug = f"{base}-{suffix}"
        suffix += 1


def search_filter(term: str):
    pattern = f"%{term.strip()}%"
    return or_(
        BoilerModel.name.ilike(pattern),
        BoilerModel.model_number.ilike(pattern),
        BoilerModel.manufacturer.ilike(pattern),
        BoilerModel.series.ilike(pattern),
    )


async def document_counts(db, model_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    """Ready documents per model. Counts only what an engineer can actually open."""
    if not model_ids:
        return {}
    rows = await db.execute(
        select(document_boiler_models.c.boiler_model_id, func.count())
        .join(Document, Document.id == document_boiler_models.c.document_id)
        .where(
            document_boiler_models.c.boiler_model_id.in_(model_ids),
            Document.status == DocumentStatus.READY,
        )
        .group_by(document_boiler_models.c.boiler_model_id)
    )
    return dict(rows.all())


async def with_counts(db, models: list[BoilerModel]) -> list[BoilerModelRead]:
    counts = await document_counts(db, [m.id for m in models])
    return [
        BoilerModelRead.model_validate(m).model_copy(
            update={"document_count": counts.get(m.id, 0)}
        )
        for m in models
    ]


async def _get_model(db, model_id: uuid.UUID) -> BoilerModel:
    model = (
        await db.execute(select(BoilerModel).options(*MODEL_LOADS).where(BoilerModel.id == model_id))
    ).scalar_one_or_none()
    if model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Boiler model not found")
    return model


async def _valid_category(db, category_id: uuid.UUID | None) -> None:
    if category_id is not None and await db.get(BoilerCategory, category_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Boiler category not found"
        )


@router.get("", response_model=Page[BoilerModelRead])
async def list_boiler_models(
    db: DbSession,
    user: CurrentUser,
    pagination: Pagination,
    search: str | None = Query(None, description="Match name, model number, manufacturer, series"),
    fuel_type: str | None = None,
    category_id: uuid.UUID | None = None,
    is_active: bool | None = Query(
        None, description="Admins only; others always see active. false = archived"
    ),
    sort: str = Query("name", pattern="^(name|created_at|model_number|manufacturer)$"),
    order: str = Query("asc", pattern="^(asc|desc)$"),
) -> Page[BoilerModelRead]:
    filters = []
    if search:
        filters.append(search_filter(search))
    if fuel_type:
        filters.append(BoilerModel.fuel_type.ilike(fuel_type.strip()))
    if category_id is not None:
        filters.append(BoilerModel.category_id == category_id)
    if user.role != UserRole.ADMIN:
        filters.append(BoilerModel.is_active.is_(True))
    elif is_active is not None:
        filters.append(BoilerModel.is_active.is_(is_active))

    total = (
        await db.execute(select(func.count()).select_from(BoilerModel).where(*filters))
    ).scalar_one()

    column = getattr(BoilerModel, sort)
    models = list(
        (
            await db.execute(
                select(BoilerModel)
                .options(*MODEL_LOADS)
                .where(*filters)
                .order_by(column.desc() if order == "desc" else column.asc(), BoilerModel.id)
                .offset(pagination.offset)
                .limit(pagination.page_size)
            )
        ).scalars()
    )

    return Page[BoilerModelRead](
        items=await with_counts(db, models),
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.get("/fuel-types", response_model=list[str])
async def list_fuel_types(db: DbSession, _: CurrentUser) -> list[str]:
    rows = await db.execute(
        select(BoilerModel.fuel_type)
        .where(BoilerModel.fuel_type.is_not(None), BoilerModel.is_active.is_(True))
        .distinct()
        .order_by(BoilerModel.fuel_type)
    )
    return [row[0] for row in rows.all()]


@router.get("/{model_id}", response_model=BoilerModelDetail)
async def get_boiler_model(
    model_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> BoilerModelDetail:
    model = await _get_model(db, model_id)
    if not model.is_active and user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Boiler model not found")

    by_category = dict(
        (
            await db.execute(
                select(Document.category, func.count())
                .join(
                    document_boiler_models,
                    document_boiler_models.c.document_id == Document.id,
                )
                .where(
                    document_boiler_models.c.boiler_model_id == model_id,
                    Document.status == DocumentStatus.READY,
                )
                .group_by(Document.category)
            )
        ).all()
    )
    open_issues = (
        await db.execute(
            select(func.count())
            .select_from(Issue)
            .where(
                Issue.boiler_model_id == model_id,
                Issue.status.in_([IssueStatus.OPEN, IssueStatus.IN_PROGRESS]),
            )
        )
    ).scalar_one()

    shelves = (
        await db.execute(
            select(DocumentCategoryRecord).order_by(
                DocumentCategoryRecord.position, DocumentCategoryRecord.name
            )
        )
    ).scalars()

    return BoilerModelDetail(
        **BoilerModelRead.model_validate(model).model_dump()
        | {
            "document_count": sum(by_category.values()),
            "categories": [
                CategoryCount(
                    value=shelf.slug,
                    label=shelf.name,
                    count=by_category.get(shelf.slug, 0),
                    icon=shelf.icon,
                    color=shelf.color,
                    position=shelf.position,
                )
                for shelf in shelves
            ],
            "open_issue_count": open_issues,
        }
    )


@router.post("", response_model=BoilerModelRead, status_code=status.HTTP_201_CREATED)
async def create_boiler_model(
    payload: BoilerModelCreate, db: DbSession, admin: AdminUser
) -> BoilerModelRead:
    await _valid_category(db, payload.category_id)
    data = payload.model_dump()
    data["name"] = data["name"].strip()
    model = BoilerModel(
        **data,
        slug=await _unique_slug(db, data["name"]),
        created_by_id=admin.id,
    )
    db.add(model)
    await db.commit()
    model_id = model.id
    db.expire(model)
    return (await with_counts(db, [await _get_model(db, model_id)]))[0]


@router.patch("/{model_id}", response_model=BoilerModelRead)
async def update_boiler_model(
    model_id: uuid.UUID, payload: BoilerModelUpdate, db: DbSession, _: AdminUser
) -> BoilerModelRead:
    model = await _get_model(db, model_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("name"):
        data["name"] = data["name"].strip()
        model.slug = await _unique_slug(db, data["name"], exclude_id=model.id)
    elif "name" in data:
        data.pop("name")  # an explicit null name is ignored rather than erroring
    for required in ("features", "specifications", "is_active"):
        if required in data and data[required] is None:
            data.pop(required)
    if "category_id" in data:
        await _valid_category(db, data["category_id"])

    low = data.get("output_min_kw", model.output_min_kw)
    high = data.get("output_max_kw", model.output_max_kw)
    if low is not None and high is not None and low > high:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="output_min_kw cannot be greater than output_max_kw",
        )

    for field, value in data.items():
        setattr(model, field, value)

    await db.commit()
    # refresh() would expire the eagerly-loaded category and lazy-load it on
    # access, which async SQLAlchemy cannot do; re-read it instead.
    db.expire(model)
    return (await with_counts(db, [await _get_model(db, model_id)]))[0]


@router.get("/{model_id}/image")
async def get_boiler_model_image(model_id: uuid.UUID, db: DbSession, user: CurrentUser):
    model = await _get_model(db, model_id)
    if not model.image_key or (not model.is_active and user.role != UserRole.ADMIN):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No photo for this model")
    try:
        path = storage.absolute_path(model.image_key)
    except StorageError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    # URLs carry a version parameter, so a long private cache is safe.
    return FileResponse(
        path, media_type="image/webp", headers={"Cache-Control": "private, max-age=2592000"}
    )


@router.put("/{model_id}/image", response_model=BoilerModelRead)
async def upload_boiler_model_image(
    model_id: uuid.UUID,
    db: DbSession,
    _: AdminUser,
    file: UploadFile = File(..., description="PNG, JPEG or WebP product photo"),
) -> BoilerModelRead:
    model = await _get_model(db, model_id)
    data = await file.read(PHOTO_MAX_UPLOAD_BYTES + 1)
    await file.close()
    if len(data) > PHOTO_MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Photos are limited to {PHOTO_MAX_UPLOAD_BYTES // (1024 * 1024)} MB",
        )
    try:
        webp = await asyncio.to_thread(boiler_photo, data)
    except ImageError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    stored = await asyncio.to_thread(storage.save, io.BytesIO(webp), "webp")
    previous = model.image_key
    model.image_key = stored.storage_key
    model.image_updated_at = datetime.now(timezone.utc)
    await db.commit()
    if previous:
        storage.delete(previous)
    db.expire(model)
    return (await with_counts(db, [await _get_model(db, model_id)]))[0]


@router.delete("/{model_id}/image", response_model=BoilerModelRead)
async def delete_boiler_model_image(
    model_id: uuid.UUID, db: DbSession, _: AdminUser
) -> BoilerModelRead:
    model = await _get_model(db, model_id)
    previous = model.image_key
    model.image_key = None
    model.image_updated_at = None
    await db.commit()
    if previous:
        storage.delete(previous)
    db.expire(model)
    return (await with_counts(db, [await _get_model(db, model_id)]))[0]


@router.delete("/{model_id}", response_model=Message)
async def delete_boiler_model(model_id: uuid.UUID, db: DbSession, _: AdminUser) -> Message:
    model = await _get_model(db, model_id)
    image_key = model.image_key
    # Document links cascade away; documents themselves and issues are kept.
    await db.delete(model)
    await db.commit()
    if image_key:
        storage.delete(image_key)
    return Message(
        detail="Boiler model deleted. Its documents and issues were kept and unlinked."
    )
