"""Folder-tree helpers shared by the collections, documents and search routes."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Collection


async def subtree_ids(db: AsyncSession, root_id: uuid.UUID) -> list[uuid.UUID]:
    """The folder and every folder nested under it, at any depth.

    A recursive CTE, so one round trip however deep the tree is. The root is
    included even if it does not exist (callers check that separately).
    """
    base = select(Collection.id).where(Collection.id == root_id).cte(recursive=True)
    nested = select(Collection.id).join(base, Collection.parent_id == base.c.id)
    tree = base.union_all(nested)
    rows = (await db.execute(select(tree.c.id))).scalars().all()
    return list(dict.fromkeys([root_id, *rows]))


async def ancestors(db: AsyncSession, folder: Collection) -> list[Collection]:
    """Root first, ending with the folder's direct parent: the breadcrumb trail."""
    trail: list[Collection] = []
    seen = {folder.id}
    current = folder
    while current.parent_id is not None and current.parent_id not in seen:
        parent = await db.get(Collection, current.parent_id)
        if parent is None:
            break
        trail.append(parent)
        seen.add(parent.id)
        current = parent
    trail.reverse()
    return trail
