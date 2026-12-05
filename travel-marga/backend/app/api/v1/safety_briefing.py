"""AI Local Scam, Etiquette & Safety Briefing route ("Know Before You Go").

Mounted under ``/api/v1/trips`` so the effective path is::

    POST /api/v1/trips/{trip_id}/safety-briefing/generate

Gated by ``require_role("member")`` (non-members -> 404, viewers -> 403).
Returns a tailored, destination-specific safety + cultural guide with four
sections (common scams, cultural etiquette, transit & women's safety, money &
tipping). LLM-powered with an in-memory 1-hour cache and a deterministic offline
fallback so it never fails. No extra database tables are required.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.models.trips import Trip
from app.services.safety_briefing_service import SafetyBriefingService

router = APIRouter()


class SafetyBriefingRequest(BaseModel):
    # ``None`` / omitted -> auto (defaults from the trip's group preference).
    focus: Literal["general", "ladies_only", "solo", "nightlife"] | None = None


@router.post(
    "/{trip_id}/safety-briefing/generate",
    response_model=dict[str, Any],
    summary="Generate an AI local scam, etiquette & safety briefing (members only)",
)
async def generate_safety_briefing(
    trip_id: str,
    payload: SafetyBriefingRequest | None = None,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    trip = await db.get(Trip, trip_id)
    if trip is None:
        raise NotFoundError("Trip not found")
    req = payload or SafetyBriefingRequest()
    svc = SafetyBriefingService(db)
    return await svc.generate(trip, focus=req.focus)