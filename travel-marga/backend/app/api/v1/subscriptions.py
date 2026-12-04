"""Subscription / pricing tier endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.users import User
from app.services.user_service import UserService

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
async def my_subscription(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    # The JWT-derived user only carries id/email; load the DB row for the
    # authoritative subscription tier (falls back to the claim if absent).
    tier = None
    user_id = user["id"] if isinstance(user, dict) else getattr(user, "id", None)
    if user_id:
        db_user = await UserService(db).get_by_id(user_id)
        if db_user is not None:
            tier = db_user.subscription_tier
    if not tier:
        tier = getattr(user, "subscription_tier", None) or "free"
    return {"tier": tier, "limits": TIERS.get(tier, TIERS["free"])}
