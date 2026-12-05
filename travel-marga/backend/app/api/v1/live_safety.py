"""Live Trip Mode & one-tap safety check-in routes.

Mounted under ``/api/v1/trips`` so the effective paths are::

    GET  /api/v1/trips/{trip_id}/live                 # statuses + feed + emergency info
    POST /api/v1/trips/{trip_id}/live/checkin         # record a safety check-in
    POST /api/v1/trips/{trip_id}/live/cab-card        # local-language cab card

Every route is gated by ``require_role("member")`` (non-members ``404``,
viewers ``403``).
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, get_supabase_service_client_dep, require_role
from app.core.database import get_db
from app.core.logging import get_logger
from app.core.supabase import run_supabase
from app.models.trips import Trip
from app.models.users import User
from app.schemas.live_safety import (
    ApplyReorganizationRequest,
    CabCardRequest,
    CheckinRequest,
    LocationPingRequest,
    ReorganizeRequest,
)
from app.services.live_safety_service import LiveSafetyService, announcement_text

logger = get_logger(__name__)

router = APIRouter()


async def _display_name(db: AsyncSession, user_id: str) -> str:
    row = (
        await db.execute(
            select(User.display_name, User.email).where(User.id == user_id)
        )
    ).first()
    if row is None:
        return user_id
    return row[0] or (row[1].split("@")[0] if row[1] else user_id)


async def _destination(db: AsyncSession, trip_id: str) -> str:
    trip = await db.get(Trip, trip_id)
    return trip.destination if trip is not None else ""


@router.get(
    "/{trip_id}/live",
    response_model=dict[str, Any],
    summary="Live member statuses, recent check-ins & emergency info (members only)",
)
async def get_live(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = LiveSafetyService(db)
    destination = await _destination(db, trip_id)
    return await svc.build_status(trip_id, destination)


@router.post(
    "/{trip_id}/live/checkin",
    response_model=dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    summary="Post a one-tap safety check-in (members only)",
)
async def post_checkin(
    trip_id: str,
    body: CheckinRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
    supabase=Depends(get_supabase_service_client_dep),
) -> Any:
    svc = LiveSafetyService(db)
    user_id = member["user_id"]
    user_name = await _display_name(db, user_id)

    checkin = await svc.record_checkin(
        trip_id,
        user_id=user_id,
        user_name=user_name,
        status=body.status,
        place_name=body.place_name,
        note=body.note,
    )
    destination = await _destination(db, trip_id)
    await db.commit()

    # Best-effort: broadcast the check-in into the private group chat.
    try:
        content = announcement_text(user_name, body.status, body.place_name)
        if body.note:
            content = f"{content} — {body.note}"
        await run_supabase(
            lambda: supabase.from_("trip_group_messages").insert(
                {
                    "trip_id": trip_id,
                    "sender_id": user_id,
                    "sender_name": user_name,
                    "content": content,
                }
            ).execute()
        )
    except Exception:  # pragma: no cover - announcement is non-critical
        logger.warning("checkin announcement failed trip_id=%s", trip_id)

    return await svc.build_status(trip_id, destination)


@router.post(
    "/{trip_id}/live/cab-card",
    response_model=dict[str, Any],
    summary="Local-language 'Show Cab Driver' card (members only)",
)
async def cab_card(
    trip_id: str,
    body: CabCardRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = LiveSafetyService(db)
    destination = body.destination or await _destination(db, trip_id)
    return await svc.cab_card(
        place_name=body.place_name,
        address=body.address,
        destination=destination,
    )


@router.post(
    "/{trip_id}/live/location-ping",
    response_model=dict[str, Any],
    summary="Report live GPS + clock; detect schedule delay (members only)",
)
async def location_ping(
    trip_id: str,
    body: LocationPingRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = LiveSafetyService(db)
    user_id = member["user_id"]
    user_name = await _display_name(db, user_id)
    result = await svc.location_ping(
        trip_id,
        user_id=user_id,
        user_name=user_name,
        lat=body.lat,
        lng=body.lng,
        current_time_iso=body.current_time_iso,
        day_number=body.day_number,
        accuracy_m=body.accuracy_m,
    )
    await db.commit()
    return result


@router.post(
    "/{trip_id}/live/reorganize",
    response_model=dict[str, Any],
    summary="Preview a priority-aware AI re-organization (members only)",
)
async def reorganize(
    trip_id: str,
    body: ReorganizeRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = LiveSafetyService(db)
    destination = await _destination(db, trip_id)
    return await svc.reorganize(
        trip_id,
        lat=body.lat,
        lng=body.lng,
        current_time_iso=body.current_time_iso,
        day_number=body.day_number,
        visited_activity_ids=body.visited_activity_ids,
        delay_minutes=body.delay_minutes,
        destination=destination,
    )


@router.post(
    "/{trip_id}/live/apply-reorganization",
    response_model=dict[str, Any],
    summary="Apply an accepted re-organized schedule (editors only)",
)
async def apply_reorganization(
    trip_id: str,
    body: ApplyReorganizationRequest,
    editor: CurrentUser = Depends(require_role("editor")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = LiveSafetyService(db)
    try:
        result = await svc.apply_reorganization(
            trip_id,
            day_number=body.day_number,
            updated_today_activities=body.updated_today_activities,
            moved_to_tomorrow=body.moved_to_tomorrow,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await db.commit()
    return result