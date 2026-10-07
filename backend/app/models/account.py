"""Per-user extras behind the mobile app's Profile: favorites and registered boilers,
plus the admin-managed app settings (support contact details)."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.boiler import BoilerModel


class Favorite(Base, UUIDPrimaryKeyMixin):
    """A heart on either a document or a boiler model (exactly one of the two)."""

    __tablename__ = "favorites"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    boiler_model_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("boiler_models.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "(document_id IS NULL) <> (boiler_model_id IS NULL)",
            name="ck_favorite_exactly_one_target",
        ),
        UniqueConstraint("user_id", "document_id", name="uq_favorite_document"),
        UniqueConstraint("user_id", "boiler_model_id", name="uq_favorite_boiler_model"),
        Index("ix_favorites_user_created", "user_id", "created_at"),
    )


class UserBoiler(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A physical boiler an engineer looks after: model, serial and where it is."""

    __tablename__ = "user_boilers"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    boiler_model_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("boiler_models.id", ondelete="SET NULL"), index=True
    )
    nickname: Mapped[str | None] = mapped_column(String(120))
    serial_number: Mapped[str | None] = mapped_column(String(120))
    site_name: Mapped[str | None] = mapped_column(String(200))
    site_address: Mapped[str | None] = mapped_column(Text)
    installed_on: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)

    boiler_model: Mapped["BoilerModel | None"] = relationship()


class AppSetting(Base):
    """Small admin-editable configuration documents, keyed by name."""

    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
