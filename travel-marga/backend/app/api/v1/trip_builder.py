"""Trip builder routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.users import User
from app.services.trip_builder_service import TripBuilderService

router = APIRouter()


@router.post("/trips/build-from-prompt", status_code=201)
async def build_from_prompt(
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    prompt = body.get("prompt") or ""
    currency = body.get("currency") or "INR"
    svc = TripBuilderService(db)
    trip = await svc.build_from_prompt(user.id, prompt, currency)
    await db.commit()
    return {"id": trip.id, "title": trip.title, "destination": trip.destination, "start_date": trip.start_date.isoformat(), "end_date": trip.end_date.isoformat()}
