import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class _Named(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    position: int = Field(default=100, ge=0, le=9999)


# --------------------------------------------------------------------------- #
# Document categories
# --------------------------------------------------------------------------- #
class DocumentCategoryCreate(_Named):
    slug: str | None = Field(
        default=None,
        max_length=40,
        pattern=r"^[a-z0-9_]+$",
        description="Stored on documents and used by the apps. Generated from the name if omitted.",
    )
    icon: str | None = Field(default=None, max_length=40, description="Ionicons name")
    color: str | None = Field(default=None, max_length=20)


class DocumentCategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    icon: str | None = Field(default=None, max_length=40)
    color: str | None = Field(default=None, max_length=20)
    position: int | None = Field(default=None, ge=0, le=9999)


class DocumentCategoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    description: str | None
    icon: str | None
    color: str | None
    position: int
    is_system: bool
    created_at: datetime
    updated_at: datetime
    document_count: int = 0


# --------------------------------------------------------------------------- #
# Fault types
# --------------------------------------------------------------------------- #
class FaultTypeCreate(_Named):
    slug: str | None = Field(default=None, max_length=60, pattern=r"^[a-z0-9_]+$")
    is_active: bool = True


class FaultTypeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    position: int | None = Field(default=None, ge=0, le=9999)
    is_active: bool | None = None


class FaultTypeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    description: str | None
    position: int
    is_active: bool
    created_at: datetime
    updated_at: datetime
    issue_count: int = 0


class FaultTypeBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str


# --------------------------------------------------------------------------- #
# Boiler categories
# --------------------------------------------------------------------------- #
class BoilerCategoryCreate(_Named):
    slug: str | None = Field(default=None, max_length=60, pattern=r"^[a-z0-9_]+$")
    icon: str | None = Field(default=None, max_length=40)


class BoilerCategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    icon: str | None = Field(default=None, max_length=40)
    position: int | None = Field(default=None, ge=0, le=9999)


class BoilerCategoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    description: str | None
    icon: str | None
    position: int
    created_at: datetime
    updated_at: datetime
    model_count: int = 0


class BoilerCategoryBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    icon: str | None = None
