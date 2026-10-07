import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.boiler import BoilerModelRead
from app.schemas.document import DocumentRead


# --------------------------------------------------------------------------- #
# Favorites
# --------------------------------------------------------------------------- #
class FavoriteIds(BaseModel):
    """Cheap membership check for drawing filled/empty hearts."""

    document_ids: list[uuid.UUID]
    boiler_model_ids: list[uuid.UUID]


class Favorites(BaseModel):
    documents: list[DocumentRead]
    boiler_models: list[BoilerModelRead]


# --------------------------------------------------------------------------- #
# Registered boilers
# --------------------------------------------------------------------------- #
class UserBoilerBase(BaseModel):
    nickname: str | None = Field(default=None, max_length=120)
    serial_number: str | None = Field(default=None, max_length=120)
    site_name: str | None = Field(default=None, max_length=200)
    site_address: str | None = Field(default=None, max_length=2000)
    installed_on: date | None = None
    notes: str | None = Field(default=None, max_length=5000)


class UserBoilerCreate(UserBoilerBase):
    boiler_model_id: uuid.UUID | None = None


class UserBoilerUpdate(UserBoilerBase):
    boiler_model_id: uuid.UUID | None = None


class UserBoilerRead(UserBoilerBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    boiler_model: BoilerModelRead | None = None
    created_at: datetime
    updated_at: datetime


# --------------------------------------------------------------------------- #
# Help & Support
# --------------------------------------------------------------------------- #
class SupportInfo(BaseModel):
    """Contact details shown on the app's Help & Support page."""

    company_name: str = Field(default="HERZ Energia", max_length=200)
    phone: str | None = Field(default=None, max_length=60)
    whatsapp: str | None = Field(default=None, max_length=60)
    email: EmailStr | None = None
    website: str | None = Field(default=None, max_length=300)
    address: str | None = Field(default=None, max_length=1000)
    hours: str | None = Field(default=None, max_length=500)
    message: str | None = Field(default=None, max_length=2000)
    emergency_phone: str | None = Field(default=None, max_length=60)
