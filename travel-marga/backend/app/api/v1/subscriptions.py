"""Subscription / pricing tier endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.users import User

router = APIRouter()

TIERS = {
    "free": {"active_trips": 1, "ai": "basic", "vault_exports": False},
    "premium": {"active_trips": -1, "ai": "advanced", "vault_exports": True},
    "group": {"active_trips": -1, "ai": "advanced", "vault_exports": True, "shared_billing": True},
}


@router.get("/tiers")
async def list_tiers() -> dict:
    return TIERS


@router.get("/me")
async def my_subscription(user: User = Depends(get_current_user)) -> dict:
    tier = getattr(user, "subscription_tier", "free") or "free"
    return {"tier": tier, "limits": TIERS.get(tier, TIERS["free"])}
