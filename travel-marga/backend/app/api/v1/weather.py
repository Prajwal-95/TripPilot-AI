"""Live destination weather route (Open-Meteo, zero API key).

Mounted under ``/api/v1/trips`` so the effective path is::

    GET /api/v1/trips/{trip_id}/live-weather

Gated by ``require_role("member")`` (non-members ``404``, viewers ``403``).
This is intentionally separate from the legacy ``/weather/forecast`` copilot
route so there is no path collision.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.models.trips import Trip
from app.services.live_weather_service import LiveWeatherService

router = APIRouter()


@router.get(
    "/{trip_id}/live-weather",
    response_model=dict[str, Any],
    summary="Live destination weather + rain-aware day alerts (members only)",
)
async def get_live_weather(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    trip = await db.get(Trip, trip_id)
    if trip is None:
        raise NotFoundError("Trip not found")
    svc = LiveWeatherService(db)
    return await svc.get_live_weather(trip_id, trip.destination)