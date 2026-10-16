"""Admin-managed lists: document categories, fault types, boiler categories.

These used to be enums in code. They are tables so an administrator can add,
rename and reorder entries without a deploy. Each row carries a stable `slug`
(what the API and the apps store) and a display `name`.
"""

from __future__ import annotations

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.boiler import BoilerModel


class DocumentCategoryRecord(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A shelf in the documentation library (Installation, Service Manual, ...)."""

    __tablename__ = "document_categories"

    slug: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    # Ionicons name and colour token, so the apps can draw a sensible chip for
    # categories that did not exist when they were built.
    icon: Mapped[str | None] = mapped_column(String(40))
    color: Mapped[str | None] = mapped_column(String(20))
    position: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    # `other` is the fallback documents are moved to; it cannot be deleted.
    is_system: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )


class FaultType(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """What went wrong, chosen when a case is logged. Drives "Most Common Faults"."""

    __tablename__ = "fault_types"

    slug: Mapped[str] = mapped_column(String(60), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    position: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False
    )


class BoilerCategory(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """How the catalogue is grouped: Pellet Boilers, Wood Chip Boilers, ..."""

    __tablename__ = "boiler_categories"

    slug: Mapped[str] = mapped_column(String(60), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    icon: Mapped[str | None] = mapped_column(String(40))
    position: Mapped[int] = mapped_column(Integer, default=100, nullable=False)

    models: Mapped[list["BoilerModel"]] = relationship(back_populates="category")


DEFAULT_DOCUMENT_CATEGORIES: list[dict] = [
    {"slug": "installation", "name": "Installation", "icon": "construct-outline", "color": "primary", "position": 10},
    {"slug": "assembly_guide", "name": "Assembly Guide", "icon": "cube-outline", "color": "primary", "position": 15},
    {"slug": "operation", "name": "Operation", "icon": "settings-outline", "color": "teal", "position": 20},
    {"slug": "troubleshooting", "name": "Troubleshooting", "icon": "warning-outline", "color": "danger", "position": 30},
    {"slug": "maintenance", "name": "Maintenance", "icon": "build-outline", "color": "purple", "position": 40},
    {"slug": "user_manual", "name": "User Manual", "icon": "book-outline", "color": "info", "position": 50},
    {"slug": "service_manual", "name": "Service Manual", "icon": "document-text-outline", "color": "danger", "position": 60},
    {"slug": "technical_manual", "name": "Technical Manual", "icon": "library-outline", "color": "info", "position": 70},
    {"slug": "service_bulletin", "name": "Service Bulletin", "icon": "megaphone-outline", "color": "warning", "position": 80},
    {"slug": "technical_bulletin", "name": "Technical Bulletin", "icon": "newspaper-outline", "color": "warning", "position": 85},
    {"slug": "wiring_diagram", "name": "Wiring Diagram", "icon": "git-network-outline", "color": "warning", "position": 90},
    {"slug": "parts_image", "name": "Parts Image", "icon": "cube-outline", "color": "slate", "position": 100},
    {"slug": "image", "name": "Image", "icon": "image-outline", "color": "slate", "position": 110},
    {"slug": "other", "name": "Other", "icon": "document-outline", "color": "slate", "position": 999, "is_system": True},
]

DEFAULT_FAULT_TYPES: list[dict] = [
    {"slug": "ignition_failure", "name": "Ignition / flame failure", "position": 10},
    {"slug": "fuel_feed", "name": "Fuel feed or auger jam", "position": 20},
    {"slug": "ash_removal", "name": "Ash removal", "position": 30},
    {"slug": "flue_gas", "name": "Flue gas temperature / draught", "position": 40},
    {"slug": "sensor_fault", "name": "Sensor or probe fault", "position": 50},
    {"slug": "electrical", "name": "Electrical / wiring", "position": 60},
    {"slug": "hydraulic", "name": "Hydraulic / pressure", "position": 70},
    {"slug": "control_unit", "name": "Control unit or software", "position": 80},
    {"slug": "cleaning", "name": "Cleaning / heat exchanger", "position": 90},
    {"slug": "other", "name": "Other", "position": 999},
]

DEFAULT_BOILER_CATEGORIES: list[dict] = [
    {"slug": "pellet", "name": "Pellet Boilers", "icon": "leaf-outline", "position": 10},
    {"slug": "wood_chip", "name": "Wood Chip Boilers", "icon": "cloud-outline", "position": 20},
    {"slug": "log_wood", "name": "Log Wood Boilers", "icon": "flame-outline", "position": 30},
]
