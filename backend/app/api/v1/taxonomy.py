"""Admin-managed lists: document categories, fault types, boiler categories.

Everyone signed in may read them (the apps draw filters from these); only
administrators may change them.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, Query, status
from slugify import slugify
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import AdminUser, CurrentUser, DbSession
from app.models.boiler import BoilerModel
from app.models.document import OTHER_CATEGORY, Document
from app.models.issue import Issue
from app.models.taxonomy import BoilerCategory, DocumentCategoryRecord, FaultType
from app.schemas.common import Message
from app.schemas.taxonomy import (
    BoilerCategoryCreate,
    BoilerCategoryRead,
    BoilerCategoryUpdate,
    DocumentCategoryCreate,
    DocumentCategoryRead,
    DocumentCategoryUpdate,
    FaultTypeCreate,
    FaultTypeRead,
    FaultTypeUpdate,
)

router = APIRouter(tags=["taxonomy"])


async def unique_slug(db, model, name: str, requested: str | None, length: int) -> str:
    base = (requested or slugify(name, separator="_"))[:length] or "item"
    slug = base
    suffix = 2
    while (await db.execute(select(model.id).where(model.slug == slug))).scalar_one_or_none():
        slug = f"{base[: length - 3]}_{suffix}"
        suffix += 1
    return slug


def _apply(record, data: dict) -> None:
    for field, value in data.items():
        if value is None and field in {"name", "position", "is_active"}:
            continue  # an explicit null on a required column means "leave it"
        setattr(record, field, value.strip() if isinstance(value, str) else value)


# --------------------------------------------------------------------------- #
# Document categories
# --------------------------------------------------------------------------- #
@router.get("/document-categories", response_model=list[DocumentCategoryRead])
async def list_document_categories(db: DbSession, _: CurrentUser) -> list[DocumentCategoryRead]:
    counts = dict(
        (await db.execute(select(Document.category, func.count()).group_by(Document.category))).all()
    )
    rows = (
        await db.execute(
            select(DocumentCategoryRecord).order_by(
                DocumentCategoryRecord.position, DocumentCategoryRecord.name
            )
        )
    ).scalars()
    return [
        DocumentCategoryRead.model_validate(row).model_copy(
            update={"document_count": counts.get(row.slug, 0)}
        )
        for row in rows
    ]


@router.post(
    "/document-categories", response_model=DocumentCategoryRead, status_code=status.HTTP_201_CREATED
)
async def create_document_category(
    payload: DocumentCategoryCreate, db: DbSession, _: AdminUser
) -> DocumentCategoryRead:
    data = payload.model_dump(exclude={"slug"})
    record = DocumentCategoryRecord(
        **data, slug=await unique_slug(db, DocumentCategoryRecord, payload.name, payload.slug, 40)
    )
    db.add(record)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="That category already exists"
        ) from None
    await db.refresh(record)
    return DocumentCategoryRead.model_validate(record)


@router.patch("/document-categories/{category_id}", response_model=DocumentCategoryRead)
async def update_document_category(
    category_id: uuid.UUID, payload: DocumentCategoryUpdate, db: DbSession, _: AdminUser
) -> DocumentCategoryRead:
    record = await db.get(DocumentCategoryRecord, category_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    _apply(record, payload.model_dump(exclude_unset=True))
    await db.commit()
    await db.refresh(record)
    return DocumentCategoryRead.model_validate(record)


@router.delete("/document-categories/{category_id}", response_model=Message)
async def delete_document_category(
    category_id: uuid.UUID, db: DbSession, _: AdminUser
) -> Message:
    record = await db.get(DocumentCategoryRecord, category_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    if record.is_system:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"'{record.name}' is built in and cannot be deleted",
        )

    # Documents are never deleted with their shelf - they move to Other.
    moved = (
        await db.execute(
            Document.__table__.update()
            .where(Document.category == record.slug)
            .values(category=OTHER_CATEGORY)
        )
    ).rowcount or 0
    await db.delete(record)
    await db.commit()
    return Message(detail=f"Category deleted. {moved} document(s) moved to Other.")


# --------------------------------------------------------------------------- #
# Fault types
# --------------------------------------------------------------------------- #
@router.get("/fault-types", response_model=list[FaultTypeRead])
async def list_fault_types(
    db: DbSession,
    _: CurrentUser,
    include_inactive: bool = Query(False, description="Admins listing the catalogue"),
) -> list[FaultTypeRead]:
    counts = dict(
        (
            await db.execute(
                select(Issue.fault_type_id, func.count())
                .where(Issue.fault_type_id.is_not(None))
                .group_by(Issue.fault_type_id)
            )
        ).all()
    )
    stmt = select(FaultType).order_by(FaultType.position, FaultType.name)
    if not include_inactive:
        stmt = stmt.where(FaultType.is_active.is_(True))
    return [
        FaultTypeRead.model_validate(row).model_copy(update={"issue_count": counts.get(row.id, 0)})
        for row in (await db.execute(stmt)).scalars()
    ]


@router.post("/fault-types", response_model=FaultTypeRead, status_code=status.HTTP_201_CREATED)
async def create_fault_type(
    payload: FaultTypeCreate, db: DbSession, _: AdminUser
) -> FaultTypeRead:
    data = payload.model_dump(exclude={"slug"})
    record = FaultType(
        **data, slug=await unique_slug(db, FaultType, payload.name, payload.slug, 60)
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return FaultTypeRead.model_validate(record)


@router.patch("/fault-types/{fault_type_id}", response_model=FaultTypeRead)
async def update_fault_type(
    fault_type_id: uuid.UUID, payload: FaultTypeUpdate, db: DbSession, _: AdminUser
) -> FaultTypeRead:
    record = await db.get(FaultType, fault_type_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fault type not found")
    _apply(record, payload.model_dump(exclude_unset=True))
    await db.commit()
    await db.refresh(record)
    return FaultTypeRead.model_validate(record)


@router.delete("/fault-types/{fault_type_id}", response_model=Message)
async def delete_fault_type(fault_type_id: uuid.UUID, db: DbSession, _: AdminUser) -> Message:
    record = await db.get(FaultType, fault_type_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fault type not found")
    # Cases keep their history; the reference is simply cleared (FK SET NULL).
    await db.delete(record)
    await db.commit()
    return Message(detail="Fault type deleted. Existing cases were kept.")


# --------------------------------------------------------------------------- #
# Boiler categories
# --------------------------------------------------------------------------- #
@router.get("/boiler-categories", response_model=list[BoilerCategoryRead])
async def list_boiler_categories(db: DbSession, _: CurrentUser) -> list[BoilerCategoryRead]:
    counts = dict(
        (
            await db.execute(
                select(BoilerModel.category_id, func.count())
                .where(BoilerModel.category_id.is_not(None))
                .group_by(BoilerModel.category_id)
            )
        ).all()
    )
    rows = (
        await db.execute(select(BoilerCategory).order_by(BoilerCategory.position, BoilerCategory.name))
    ).scalars()
    return [
        BoilerCategoryRead.model_validate(row).model_copy(
            update={"model_count": counts.get(row.id, 0)}
        )
        for row in rows
    ]


@router.post(
    "/boiler-categories", response_model=BoilerCategoryRead, status_code=status.HTTP_201_CREATED
)
async def create_boiler_category(
    payload: BoilerCategoryCreate, db: DbSession, _: AdminUser
) -> BoilerCategoryRead:
    data = payload.model_dump(exclude={"slug"})
    record = BoilerCategory(
        **data, slug=await unique_slug(db, BoilerCategory, payload.name, payload.slug, 60)
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return BoilerCategoryRead.model_validate(record)


@router.patch("/boiler-categories/{category_id}", response_model=BoilerCategoryRead)
async def update_boiler_category(
    category_id: uuid.UUID, payload: BoilerCategoryUpdate, db: DbSession, _: AdminUser
) -> BoilerCategoryRead:
    record = await db.get(BoilerCategory, category_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    _apply(record, payload.model_dump(exclude_unset=True))
    await db.commit()
    await db.refresh(record)
    return BoilerCategoryRead.model_validate(record)


@router.delete("/boiler-categories/{category_id}", response_model=Message)
async def delete_boiler_category(category_id: uuid.UUID, db: DbSession, _: AdminUser) -> Message:
    record = await db.get(BoilerCategory, category_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    await db.delete(record)  # models keep existing, their category is cleared
    await db.commit()
    return Message(detail="Category deleted. Its boiler models were kept and uncategorised.")
