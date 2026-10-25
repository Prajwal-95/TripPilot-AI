"""Trip endpoints: /api/v1/trips/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.trip import CreateTripRequest, TripResponse, UpdateTripRequest
from app.services.member_service import MemberService
from app.services.trip_service import TripService

router = APIRouter()


def _format_trip(t: Any) -> dict[str, Any]:
    return {
        "id": t.id,
        "owner_id": t.owner_id,
        "title": t.title,
        "destination": t.destination,
        "start_date": t.start_date,
        "end_date": t.end_date,
        "travelers": t.travelers,
        "budget_minor": t.budget_minor,
        "currency": t.currency,
        "preferences": t.preferences,
        "created_at": t.created_at.isoformat() if t.created_at else "",
        "updated_at": t.updated_at.isoformat() if t.updated_at else "",
    }


@router.post("", response_model=TripResponse, status_code=201, summary="Create a new trip")
async def create_trip(
    body: CreateTripRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    trip_svc = TripService(db)
    member_svc = MemberService(db)

    payload = body.model_dump()
    prefs = payload.pop("preferences", {})
    payload["preferences"] = prefs

    trip = await trip_svc.create(user.id, payload)
    # Add creator as owner member
    await member_svc.add_member(trip.id, user.id, MemberRole.OWNER)
    await db.commit()
    await db.refresh(trip)
    return _format_trip(trip)


@router.get("", response_model=list[TripResponse], summary="List trips for current user")
async def list_trips(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    from sqlalchemy import select

    from app.models.members import TripMember
    from app.models.trips import Trip

    # List trips where user is a member and trip is not soft-deleted
    stmt = (
        select(Trip)
        .join(TripMember, TripMember.trip_id == Trip.id)
        .where(TripMember.user_id == user.id, Trip.deleted_at.is_(None))
    )
    result = await db.execute(stmt)
    trips = result.scalars().all()
    return [_format_trip(t) for t in trips]


@router.get(
    "/{trip_id}",
    response_model=TripResponse,
    summary="Get trip details",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_trip(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    trip_svc = TripService(db)
    trip = await trip_svc.get(trip_id)
    return _format_trip(trip)


@router.patch(
    "/{trip_id}",
    response_model=TripResponse,
    summary="Update trip settings",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def update_trip(
    trip_id: str,
    body: UpdateTripRequest,
    db: AsyncSession = Depends(get_db),
) -> Any:
    trip_svc = TripService(db)
    trip = await trip_svc.get(trip_id)

    payload = body.model_dump(exclude_unset=True)
    if "preferences" in payload and payload["preferences"] is not None:
        payload["preferences"] = body.preferences.model_dump() if body.preferences else {}

    updated = await trip_svc.update(trip, payload)
    await db.commit()
    return _format_trip(updated)


@router.delete(
    "/{trip_id}",
    status_code=204,
    summary="Soft-delete trip",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def delete_trip(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> None:
    trip_svc = TripService(db)
    trip = await trip_svc.get(trip_id)
    await trip_svc.soft_delete(trip)
    await db.commit()
    return None
