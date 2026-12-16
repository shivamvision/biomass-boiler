"""Collections: the folder tree of the document centre.

Folders nest to any depth. Every endpoint returns the counts the explorer
needs (direct documents, documents in the whole subtree, subfolders), and
`GET /collections/{id}` adds the breadcrumb trail for deep links.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, Query, status
from slugify import slugify
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app.api.deps import AdminUser, CurrentUser, DbSession
from app.models.document import Collection, Document
from app.schemas.common import Message
from app.schemas.document import (
    CollectionBrief,
    CollectionCreate,
    CollectionDetail,
    CollectionRead,
    CollectionUpdate,
)
from app.services.folders import ancestors, subtree_ids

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


async def _get_folder(db, folder_id: uuid.UUID) -> Collection:
    folder = await db.get(Collection, folder_id)
    if folder is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Folder not found")
    return folder


async def _assert_name_free(
    db, name: str, parent_id: uuid.UUID | None, exclude_id: uuid.UUID | None = None
) -> None:
    """Two folders side by side may not share a name (case-insensitive), like a file system."""
    stmt = select(Collection.id).where(func.lower(Collection.name) == name.lower())
    stmt = (
        stmt.where(Collection.parent_id.is_(None))
        if parent_id is None
        else stmt.where(Collection.parent_id == parent_id)
    )
    if exclude_id is not None:
        stmt = stmt.where(Collection.id != exclude_id)
    if (await db.execute(stmt)).scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A folder named '{name}' already exists here",
        )


async def _read_all(db) -> dict[uuid.UUID, CollectionRead]:
    """Every folder with its counts, keyed by id. Subtree totals are summed in Python:
    the whole tree is small and already loaded, so no second query."""
    counts = (
        select(Document.collection_id, func.count().label("n"))
        .group_by(Document.collection_id)
        .subquery()
    )
    rows = (
        await db.execute(
            select(Collection, func.coalesce(counts.c.n, 0))
            .outerjoin(counts, counts.c.collection_id == Collection.id)
            .order_by(Collection.name)
        )
    ).all()

    folders: dict[uuid.UUID, CollectionRead] = {}
    children: dict[uuid.UUID | None, list[uuid.UUID]] = {}
    for folder, direct in rows:
        folders[folder.id] = CollectionRead(
            **CollectionRead.model_validate(folder).model_dump()
            | {"document_count": direct, "total_document_count": direct}
        )
        children.setdefault(folder.parent_id, []).append(folder.id)

    for folder in folders.values():
        folder.child_count = len(children.get(folder.id, []))

    # Roll each folder's direct count up through its ancestors.
    for folder in folders.values():
        parent_id = folder.parent_id
        hops = 0
        while parent_id is not None and parent_id in folders and hops < len(folders):
            folders[parent_id].total_document_count += folder.document_count
            parent_id = folders[parent_id].parent_id
            hops += 1
    return folders


@router.get("", response_model=list[CollectionRead])
async def list_collections(
    db: DbSession,
    _: CurrentUser,
    parent_id: uuid.UUID | None = Query(
        None, description="Only the direct subfolders of this folder"
    ),
    root_only: bool = Query(False, description="Only top-level folders"),
) -> list[CollectionRead]:
    """The whole tree as a flat list (default), or one level of it."""
    folders = list((await _read_all(db)).values())
    if parent_id is not None:
        folders = [f for f in folders if f.parent_id == parent_id]
    elif root_only:
        folders = [f for f in folders if f.parent_id is None]
    return folders


@router.get("/{collection_id}", response_model=CollectionDetail)
async def get_collection(
    collection_id: uuid.UUID, db: DbSession, _: CurrentUser
) -> CollectionDetail:
    folder = await _get_folder(db, collection_id)
    folders = await _read_all(db)
    trail = [CollectionBrief.model_validate(a) for a in await ancestors(db, folder)]
    return CollectionDetail(
        **folders[folder.id].model_dump(),
        ancestors=trail,
        children=[f for f in folders.values() if f.parent_id == folder.id],
    )


@router.post("", response_model=CollectionRead, status_code=status.HTTP_201_CREATED)
async def create_collection(
    payload: CollectionCreate, db: DbSession, admin: AdminUser
) -> CollectionRead:
    name = payload.name.strip()
    if payload.parent_id is not None:
        await _get_folder(db, payload.parent_id)
    await _assert_name_free(db, name, payload.parent_id)

    collection = Collection(
        name=name,
        slug=await _unique_slug(db, name),
        description=payload.description,
        color=payload.color,
        parent_id=payload.parent_id,
        created_by_id=admin.id,
    )
    db.add(collection)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="That folder already exists"
        ) from None
    return (await _read_all(db))[collection.id]


@router.patch("/{collection_id}", response_model=CollectionRead)
async def update_collection(
    collection_id: uuid.UUID, payload: CollectionUpdate, db: DbSession, _: AdminUser
) -> CollectionRead:
    """Rename, recolour or move a folder (send `parent_id`, null for the top level)."""
    collection = await _get_folder(db, collection_id)
    data = payload.model_dump(exclude_unset=True)

    new_parent = data["parent_id"] if "parent_id" in data else collection.parent_id
    if "parent_id" in data and new_parent != collection.parent_id:
        if new_parent is not None:
            if new_parent == collection.id or new_parent in await subtree_ids(db, collection.id):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="A folder cannot be moved into itself or one of its subfolders",
                )
            await _get_folder(db, new_parent)

    new_name = data["name"].strip() if data.get("name") else collection.name
    if new_name != collection.name or new_parent != collection.parent_id:
        await _assert_name_free(db, new_name, new_parent, exclude_id=collection.id)
    if data.get("name"):
        data["name"] = new_name
        collection.slug = await _unique_slug(db, new_name, exclude_id=collection.id)

    for field, value in data.items():
        setattr(collection, field, value)
    await db.commit()
    return (await _read_all(db))[collection.id]


@router.delete("/{collection_id}", response_model=Message)
async def delete_collection(
    collection_id: uuid.UUID, db: DbSession, _: AdminUser
) -> Message:
    """Delete a folder. Nothing inside is destroyed: its documents and subfolders
    move up into the parent folder (or to the top level)."""
    collection = await _get_folder(db, collection_id)
    parent_id = collection.parent_id

    moved_docs = await db.execute(
        update(Document)
        .where(Document.collection_id == collection_id)
        .values(collection_id=parent_id)
    )
    moved_folders = await db.execute(
        update(Collection)
        .where(Collection.parent_id == collection_id)
        .values(parent_id=parent_id)
    )
    await db.delete(collection)
    await db.commit()

    where = "the parent folder" if parent_id else "the top level"
    return Message(
        detail=(
            f"Folder deleted. {moved_docs.rowcount or 0} document(s) and "
            f"{moved_folders.rowcount or 0} subfolder(s) moved to {where}."
        )
    )
