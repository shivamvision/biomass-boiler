"""Help & Support contact details, edited by admins and shown in the mobile app."""

from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import AdminUser, DbSession
from app.models.account import AppSetting
from app.schemas.account import SupportInfo

router = APIRouter(prefix="/support", tags=["support"])

SUPPORT_KEY = "support"


@router.get("", response_model=SupportInfo)
async def get_support(db: DbSession) -> SupportInfo:
    """Public on purpose: the login and forgot-password screens link to it."""
    setting = await db.get(AppSetting, SUPPORT_KEY)
    return SupportInfo.model_validate(setting.value if setting else {})


@router.put("", response_model=SupportInfo)
async def update_support(payload: SupportInfo, db: DbSession, _: AdminUser) -> SupportInfo:
    value = payload.model_dump(mode="json")
    await db.execute(
        insert(AppSetting)
        .values(key=SUPPORT_KEY, value=value)
        .on_conflict_do_update(index_elements=["key"], set_={"value": value})
    )
    await db.commit()
    return payload
