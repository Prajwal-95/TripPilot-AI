"""AI Trip Story & Social Caption Generator route.

Mounted under ``/api/v1/trips`` so the effective path is::

    POST /api/v1/trips/{trip_id}/story/generate

Gated by ``require_role("member")`` (non-members -> 404, viewers -> 403).
Assembles the trip itinerary, co-travelers, and shared Drive album link into a
ready-to-copy social recap (instagram / whatsapp / blog) with an LLM and a
deterministic offline fallback. No extra database tables are required.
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
from app.services.trip_story_service import TripStoryService

router = APIRouter()


class StoryGenerateRequest(BaseModel):
    format: Literal["instagram", "whatsapp", "blog"] = "instagram"
    tone: Literal["adventurous", "funny", "aesthetic", "heartfelt"] = "adventurous"
    include_drive_link: bool = True


@router.post(
    "/{trip_id}/story/generate",
    response_model=dict[str, Any],
    summary="Generate an AI trip story / social caption (members only)",
)
async def generate_story(
    trip_id: str,
    payload: StoryGenerateRequest | None = None,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    trip = await db.get(Trip, trip_id)
    if trip is None:
        raise NotFoundError("Trip not found")
    req = payload or StoryGenerateRequest()
    svc = TripStoryService(db)
    return await svc.generate(
        trip,
        fmt=req.format,
        tone=req.tone,
        include_drive_link=req.include_drive_link,
    )