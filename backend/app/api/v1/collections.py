"""Collections — the folder structure of the document center."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, status
from slugify import slugify
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app.api.deps import AdminUser, CurrentUser, DbSession
from app.models.document import Collection, Document
from app.schemas.common import Message
from app.schemas.document import CollectionCreate, CollectionRead, CollectionUpdate

router = APIRouter(prefix="/collections", tags=["collections"])


async def _unique_slug(db, name: str, exclude_id: uuid.UUID | None = None) -> str:
    base = slugify(name)[:200] or "collection"
    slug = base
    suffix = 2
    while True:
        stmt = select(Collection.id).where(Collection.slug == slug)
        if exclude_id:
            stmt = stmt.where(Collection.id != exclude_id)
        if (await db.execute(stmt)).scalar_one_or_none() is None:
            return slug
        slug = f"{base}-{suffix}"
        suffix += 1


@router.get("", response_model=list[CollectionRead])
async def list_collections(db: DbSession, _: CurrentUser) -> list[CollectionRead]:
    counts = (
        select(Document.collection_id, func.count().label("n"))
        .group_by(Document.collection_id)
        .subquery()
    )
    rows = await db.execute(
        select(Collection, func.coalesce(counts.c.n, 0))
        .outerjoin(counts, counts.c.collection_id == Collection.id)
        .order_by(Collection.name)
    )
    return [
        CollectionRead(**CollectionRead.model_validate(c).model_dump() | {"document_count": n})
        for c, n in rows.all()
    ]


@router.post("", response_model=CollectionRead, status_code=status.HTTP_201_CREATED)
async def create_collection(
    payload: CollectionCreate, db: DbSession, admin: AdminUser
) -> CollectionRead:
    collection = Collection(
        name=payload.name.strip(),
        slug=await _unique_slug(db, payload.name),
        description=payload.description,
        color=payload.color,
        created_by_id=admin.id,
    )
    db.add(collection)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="That collection already exists"
        ) from None
    await db.refresh(collection)
    return CollectionRead.model_validate(collection)


@router.patch("/{collection_id}", response_model=CollectionRead)
async def update_collection(
    collection_id: uuid.UUID, payload: CollectionUpdate, db: DbSession, _: AdminUser
) -> CollectionRead:
    collection = await db.get(Collection, collection_id)
    if collection is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Collection not found"
        )

    data = payload.model_dump(exclude_unset=True)
    if data.get("name"):
        data["name"] = data["name"].strip()
        collection.slug = await _unique_slug(db, data["name"], exclude_id=collection.id)
    for field, value in data.items():
        setattr(collection, field, value)

    await db.commit()
    await db.refresh(collection)
    return CollectionRead.model_validate(collection)


@router.delete("/{collection_id}", response_model=Message)
async def delete_collection(
    collection_id: uuid.UUID, db: DbSession, _: AdminUser
) -> Message:
    collection = await db.get(Collection, collection_id)
    if collection is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Collection not found"
        )

    # Documents are never destroyed with their folder - they become unfiled.
    result = await db.execute(
        update(Document)
        .where(Document.collection_id == collection_id)
        .values(collection_id=None)
    )
    await db.delete(collection)
    await db.commit()
    return Message(
        detail=f"Collection deleted. {result.rowcount or 0} document(s) moved to Unfiled."
    )
