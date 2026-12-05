"""AI Local Food & Must-Try Dishes Guide route.

Mounted under ``/api/v1/trips`` so the effective path is::

    POST /api/v1/trips/{trip_id}/local-food/generate

Gated by ``require_role("member")`` (non-members -> 404, viewers -> 403).
Returns a tailored culinary guide (must-try dishes + recommended local spots)
for the whole trip or a specific itinerary day, honouring a dietary filter.
LLM-powered with an in-memory 1-hour cache and a deterministic offline fallback
so it never fails. No extra database tables are required.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.models.trips import Trip
from app.services.local_food_service import LocalFoodService

router = APIRouter()


class LocalFoodRequest(BaseModel):
    day_number: int | None = Field(default=None, ge=1, le=60)
    dietary: Literal["all", "veg", "non_veg", "street_food"] = "all"


@router.post(
    "/{trip_id}/local-food/generate",
    response_model=dict[str, Any],
    summary="Generate an AI local food & must-try dishes guide (members only)",
)
async def generate_local_food(
    trip_id: str,
    payload: LocalFoodRequest | None = None,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    trip = await db.get(Trip, trip_id)
    if trip is None:
        raise NotFoundError("Trip not found")
    req = payload or LocalFoodRequest()
    svc = LocalFoodService(db)
    return await svc.generate(trip, day_number=req.day_number, dietary=req.dietary)