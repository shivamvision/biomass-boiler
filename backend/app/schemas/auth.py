from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.schemas.user import ProfileFields, UserRead

Language = Literal["en", "it"]


class ForgotPasswordRequest(BaseModel):
    email: EmailStr
    language: Language | None = Field(
        default=None, description="Email language; defaults to the account's language"
    )


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\s*\d{6}\s*$")
    new_password: str = Field(min_length=10, max_length=128)


class ProfileUpdate(ProfileFields):
    """Self-service edits. Email and role stay admin-managed."""

    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    language: Language | None = None
    notify_case_updates: bool | None = None
    notify_new_cases: bool | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserRead


class RefreshRequest(BaseModel):
    refresh_token: str


class AccessToken(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
