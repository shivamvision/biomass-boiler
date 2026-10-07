"""The signed-in user's own things: favorites and the boilers they look after."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import selectinload

from app.api.deps import CurrentUser, DbSession
from app.api.v1.boiler_models import with_counts
from app.api.v1.documents import DOCUMENT_LOADS
from app.models.account import Favorite, UserBoiler
from app.models.boiler import BoilerModel
from app.models.document import Document
from app.models.user import User
from app.schemas.account import (
    FavoriteIds,
    Favorites,
    UserBoilerCreate,
    UserBoilerRead,
    UserBoilerUpdate,
)
from app.schemas.common import Message
from app.schemas.document import DocumentRead

router = APIRouter(prefix="/me", tags=["me"])


# --------------------------------------------------------------------------- #
# Favorites
# --------------------------------------------------------------------------- #
@router.get("/favorites", response_model=Favorites)
async def list_favorites(db: DbSession, user: CurrentUser) -> Favorites:
    documents = list(
        (
            await db.execute(
                select(Document)
                .options(*DOCUMENT_LOADS)
                .join(Favorite, Favorite.document_id == Document.id)
                .where(Favorite.user_id == user.id)
                .order_by(Favorite.created_at.desc())
            )
        ).scalars()
    )
    models = list(
        (
            await db.execute(
                select(BoilerModel)
                .join(Favorite, Favorite.boiler_model_id == BoilerModel.id)
                .where(Favorite.user_id == user.id, BoilerModel.is_active.is_(True))
                .order_by(Favorite.created_at.desc())
            )
        ).scalars()
    )
    return Favorites(
        documents=[DocumentRead.model_validate(d) for d in documents],
        boiler_models=await with_counts(db, models),
    )


@router.get("/favorites/ids", response_model=FavoriteIds)
async def favorite_ids(db: DbSession, user: CurrentUser) -> FavoriteIds:
    rows = (
        await db.execute(
            select(Favorite.document_id, Favorite.boiler_model_id).where(Favorite.user_id == user.id)
        )
    ).all()
    return FavoriteIds(
        document_ids=[d for d, _ in rows if d is not None],
        boiler_model_ids=[m for _, m in rows if m is not None],
    )


async def _add_favorite(db, user: User, *, document_id=None, boiler_model_id=None) -> None:
    target = (
        await db.get(Document, document_id) if document_id else await db.get(BoilerModel, boiler_model_id)
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    await db.execute(
        insert(Favorite)
        .values(
            id=uuid.uuid4(),
            user_id=user.id,
            document_id=document_id,
            boiler_model_id=boiler_model_id,
        )
        .on_conflict_do_nothing()
    )
    await db.commit()


@router.put("/favorites/documents/{document_id}", response_model=Message)
async def favorite_document(document_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Message:
    await _add_favorite(db, user, document_id=document_id)
    return Message(detail="Added to favorites")


@router.delete("/favorites/documents/{document_id}", response_model=Message)
async def unfavorite_document(document_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Message:
    await db.execute(
        delete(Favorite).where(Favorite.user_id == user.id, Favorite.document_id == document_id)
    )
    await db.commit()
    return Message(detail="Removed from favorites")


@router.put("/favorites/boiler-models/{model_id}", response_model=Message)
async def favorite_boiler_model(model_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Message:
    await _add_favorite(db, user, boiler_model_id=model_id)
    return Message(detail="Added to favorites")


@router.delete("/favorites/boiler-models/{model_id}", response_model=Message)
async def unfavorite_boiler_model(model_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Message:
    await db.execute(
        delete(Favorite).where(Favorite.user_id == user.id, Favorite.boiler_model_id == model_id)
    )
    await db.commit()
    return Message(detail="Removed from favorites")


# --------------------------------------------------------------------------- #
# Registered boilers
# --------------------------------------------------------------------------- #
async def _get_boiler(db, boiler_id: uuid.UUID, user: User) -> UserBoiler:
    boiler = (
        await db.execute(
            select(UserBoiler)
            .options(selectinload(UserBoiler.boiler_model))
            .where(UserBoiler.id == boiler_id, UserBoiler.user_id == user.id)
        )
    ).scalar_one_or_none()
    if boiler is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Boiler not found")
    return boiler


async def _read_boilers(db, boilers: list[UserBoiler]) -> list[UserBoilerRead]:
    models = [b.boiler_model for b in boilers if b.boiler_model is not None]
    by_id = {m.id: m for m in await with_counts(db, models)}
    return [
        UserBoilerRead.model_validate(b).model_copy(
            update={"boiler_model": by_id.get(b.boiler_model_id)}
        )
        for b in boilers
    ]


async def _ensure_model(db, model_id: uuid.UUID | None) -> None:
    if model_id is not None and await db.get(BoilerModel, model_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Boiler model not found")


def _clean(data: dict) -> dict:
    return {k: (v.strip() or None) if isinstance(v, str) else v for k, v in data.items()}


@router.get("/boilers", response_model=list[UserBoilerRead])
async def list_my_boilers(db: DbSession, user: CurrentUser) -> list[UserBoilerRead]:
    boilers = list(
        (
            await db.execute(
                select(UserBoiler)
                .options(selectinload(UserBoiler.boiler_model))
                .where(UserBoiler.user_id == user.id)
                .order_by(UserBoiler.created_at.desc())
            )
        ).scalars()
    )
    return await _read_boilers(db, boilers)


@router.post("/boilers", response_model=UserBoilerRead, status_code=status.HTTP_201_CREATED)
async def register_boiler(
    payload: UserBoilerCreate, db: DbSession, user: CurrentUser
) -> UserBoilerRead:
    await _ensure_model(db, payload.boiler_model_id)
    data = _clean(payload.model_dump())
    if not any(data.get(k) for k in ("boiler_model_id", "serial_number", "nickname")):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Give the boiler a model, a serial number or a name",
        )
    boiler = UserBoiler(**data, user_id=user.id)
    db.add(boiler)
    await db.commit()
    boiler_id = boiler.id
    db.expire(boiler)
    return (await _read_boilers(db, [await _get_boiler(db, boiler_id, user)]))[0]


@router.patch("/boilers/{boiler_id}", response_model=UserBoilerRead)
async def update_boiler(
    boiler_id: uuid.UUID, payload: UserBoilerUpdate, db: DbSession, user: CurrentUser
) -> UserBoilerRead:
    boiler = await _get_boiler(db, boiler_id, user)
    data = _clean(payload.model_dump(exclude_unset=True))
    if "boiler_model_id" in data:
        await _ensure_model(db, data["boiler_model_id"])
    for field, value in data.items():
        setattr(boiler, field, value)
    await db.commit()
    db.expire(boiler)
    return (await _read_boilers(db, [await _get_boiler(db, boiler_id, user)]))[0]


@router.delete("/boilers/{boiler_id}", response_model=Message)
async def remove_boiler(boiler_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Message:
    boiler = await _get_boiler(db, boiler_id, user)
    await db.delete(boiler)
    await db.commit()
    return Message(detail="Boiler removed")
