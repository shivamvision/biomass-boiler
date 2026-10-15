from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, String, Table, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.config import settings
from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.document import Document
    from app.models.taxonomy import BoilerCategory


# Feature badges on a model's page. The app owns the icon and translated label
# for each key, so the admin panel offers exactly this list.
BOILER_FEATURES = (
    "high_efficiency",
    "automatic_operation",
    "low_emissions",
    "condensing_technology",
    "compact_design",
    "remote_monitoring",
    "multi_fuel",
    "quiet_operation",
)


# A manual often covers a whole series, so documents and models are many-to-many.
# A document linked to no model at all is treated as general (applies to every model).
document_boiler_models = Table(
    "document_boiler_models",
    Base.metadata,
    Column(
        "document_id",
        ForeignKey("documents.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "boiler_model_id",
        ForeignKey("boiler_models.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    ),
)


class BoilerModel(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A boiler product that field engineers diagnose and look up documentation for."""

    __tablename__ = "boiler_models"

    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(220), unique=True, index=True, nullable=False)
    manufacturer: Mapped[str | None] = mapped_column(String(200))
    model_number: Mapped[str | None] = mapped_column(String(120), index=True)
    series: Mapped[str | None] = mapped_column(String(120))
    fuel_type: Mapped[str | None] = mapped_column(String(80))
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("boiler_categories.id", ondelete="SET NULL"), index=True
    )
    output_min_kw: Mapped[float | None] = mapped_column(Float)
    output_max_kw: Mapped[float | None] = mapped_column(Float)
    description: Mapped[str | None] = mapped_column(Text)
    features: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), default=list, server_default="{}", nullable=False
    )
    # Rows for the Specifications tab: [{"label": "Efficiency", "value": "94.5 %"}, ...]
    specifications: Mapped[list] = mapped_column(
        JSONB, default=list, server_default="[]", nullable=False
    )
    image_key: Mapped[str | None] = mapped_column(String(700))
    image_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )

    documents: Mapped[list["Document"]] = relationship(
        secondary=document_boiler_models, back_populates="boiler_models"
    )
    category: Mapped["BoilerCategory | None"] = relationship(back_populates="models")

    @property
    def image_url(self) -> str | None:
        """API path of the photo; the version query busts caches after a re-upload."""
        if not self.image_key or self.image_updated_at is None:
            return None
        version = int(self.image_updated_at.timestamp())
        return f"{settings.API_V1_PREFIX}/boiler-models/{self.id}/image?v={version}"
