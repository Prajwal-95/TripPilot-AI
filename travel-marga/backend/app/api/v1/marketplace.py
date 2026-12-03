"""Marketplace & itinerary forking endpoints (Suite 4)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.marketplace_service import MarketplaceService

router = APIRouter()


@router.get(
    "/marketplace/itineraries",
    response_model=list[dict[str, Any]],
    summary="List public itineraries from the community marketplace",
)
async def list_public_itineraries(
    tag: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = MarketplaceService(db)
    trips = await svc.list_public_itineraries(tag)
    return [
        {
            "id": t.id,
            "title": t.title,
            "destination": t.destination,
            "owner_id": t.owner_id,
            "fork_count": t.fork_count,
            "tags": t.tags,
            "start_date": t.start_date.isoformat() if t.start_date else None,
            "end_date": t.end_date.isoformat() if t.end_date else None,
        }
        for t in trips
    ]


@router.post(
    "/trips/{trip_id}/fork",
    response_model=dict[str, Any],
    summary="Fork a public itinerary to the current user's account",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
    status_code=201,
)
async def fork_trip(
    trip_id: str,
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = MarketplaceService(db)
    forked = await svc.fork_trip(trip_id, user.id, body.get("new_title"))
    await db.commit()
    return {"id": forked.id, "title": forked.title, "forked_from_id": forked.forked_from_id}