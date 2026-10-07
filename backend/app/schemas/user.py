import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import UserRole


class UserBase(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=200)
    role: UserRole = UserRole.USER
    is_active: bool = True


class UserCreate(UserBase):
    password: str | None = Field(
        default=None,
        min_length=10,
        max_length=128,
        description="Omit to have the server generate a temporary password.",
    )
    must_change_password: bool = True


class ProfileFields(BaseModel):
    """Contact details and address the user maintains from the mobile app."""

    phone: str | None = Field(default=None, max_length=40)
    company: str | None = Field(default=None, max_length=200)
    job_title: str | None = Field(default=None, max_length=120)
    address_line1: str | None = Field(default=None, max_length=200)
    address_line2: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=20)
    region: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=120)


class UserUpdate(ProfileFields):
    email: EmailStr | None = None
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    role: UserRole | None = None
    is_active: bool | None = None


class PasswordReset(BaseModel):
    new_password: str | None = Field(default=None, min_length=10, max_length=128)
    must_change_password: bool = True


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=10, max_length=128)


class UserRead(UserBase, ProfileFields):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    must_change_password: bool
    language: str = "en"
    notify_case_updates: bool = True
    notify_new_cases: bool = True
    last_login_at: datetime | None
    created_at: datetime
    updated_at: datetime


class UserCreated(BaseModel):
    """Returned once on creation / password reset — carries the temp password."""

    user: UserRead
    temporary_password: str | None = None
