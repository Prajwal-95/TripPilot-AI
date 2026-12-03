"""Notification preferences routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.notification_preference import NotificationPreference
from app.models.users import User

router = APIRouter()


@router.get("/users/me/notification-preferences")
async def get_prefs(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    res = await db.execute(select(NotificationPreference).where(NotificationPreference.user_id == user.id))
    prefs = res.scalar_one_or_none()
    if not prefs:
        prefs = NotificationPreference(user_id=user.id)
        db.add(prefs)
        await db.commit()
        await db.refresh(prefs)
    return {
        "user_id": prefs.user_id,
        "email_digests": prefs.email_digests,
        "trip_reminders": prefs.trip_reminders,
        "budget_alerts": prefs.budget_alerts,
    }


@router.put("/users/me/notification-preferences")
async def update_prefs(
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    res = await db.execute(select(NotificationPreference).where(NotificationPreference.user_id == user.id))
    prefs = res.scalar_one_or_none()
    if not prefs:
        prefs = NotificationPreference(user_id=user.id)
        db.add(prefs)
    for k in ["email_digests", "trip_reminders", "budget_alerts"]:
        if k in body:
            setattr(prefs, k, bool(body[k]))
    await db.commit()
    await db.refresh(prefs)
    return {
        "user_id": prefs.user_id,
        "email_digests": prefs.email_digests,
        "trip_reminders": prefs.trip_reminders,
        "budget_alerts": prefs.budget_alerts,
    }


@router.post("/notifications/trigger-digest")
async def trigger_digest(
    body: dict[str, Any] | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    from app.services.digest_service import DigestService
    svc = DigestService(db)
    res = await svc.generate_daily_digest(user.id)
    await db.commit()
    return res
