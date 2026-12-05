"""AI "Golden Hour & Crowd-Beat" Smart Timing Advisor route.

Mounted under ``/api/v1/trips`` so the effective path is::

    POST /api/v1/trips/{trip_id}/timing-advisor/analyze

Gated by ``require_role("member")`` (non-members -> 404, viewers -> 403).
Analyses a single day's ordered stops and returns golden-hour windows, a
headline insight, per-stop crowd/heat/golden-hour insights and an optimized
re-sequenced/re-timed plan. LLM-powered with an in-memory 30-minute cache and a
deterministic offline fallback so it never fails. No extra database tables are
required.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.models.trips import Trip
from app.services.timing_advisor_service import TimingAdvisorService

router = APIRouter()


class TimingAdvisorRequest(BaseModel):
    day_number: int = Field(ge=1, le=60)


@router.post(
    "/{trip_id}/timing-advisor/analyze",
    response_model=dict[str, Any],
    summary="Analyze a day's stops for golden hour, crowds & heat (members only)",
)
async def analyze_timing(
    trip_id: str,
    payload: TimingAdvisorRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    trip = await db.get(Trip, trip_id)
    if trip is None:
        raise NotFoundError("Trip not found")
    svc = TimingAdvisorService(db)
    return await svc.analyze(trip, day_number=payload.day_number)