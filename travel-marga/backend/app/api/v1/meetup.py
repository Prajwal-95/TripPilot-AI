"""Meetup Point & Live Countdown routes.

Mounted under ``/api/v1/trips`` so the effective paths are::

    GET    /api/v1/trips/{trip_id}/meetup    # active pin (members only)
    PUT    /api/v1/trips/{trip_id}/meetup    # pin / update (editors/hosts)
    DELETE /api/v1/trips/{trip_id}/meetup    # clear the pin (editors/hosts)

``GET`` is gated by ``require_role("member")`` (non-members ``404``, viewers
``403``); ``PUT`` / ``DELETE`` are gated by ``require_role("editor")`` (regular
members ``403``). Pinning also posts a clear announcement card into the private
``trip_group_messages`` so every co-traveler sees it without opening the banner.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, get_supabase_service_client_dep, require_role
from app.core.database import get_db
from app.core.logging import get_logger
from app.core.supabase import run_supabase
from app.models.trips import Trip
from app.models.users import User
from app.schemas.live_safety import MeetupPinRequest
from app.services.meetup_service import (
    MeetupService,
    announcement_text,
    resolve_meet_at,
    serialize,
)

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


@router.get(
    "/{trip_id}/meetup",
    response_model=dict[str, Any],
    summary="Get the active meetup pin (members only)",
)
async def get_meetup(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = MeetupService(db)
    try:
        return await svc.get_active(trip_id)
    except SQLAlchemyError as exc:  # patch_meetup_pin.sql not applied yet
        await db.rollback()
        logger.warning("meetup lookup skipped trip_id=%s error=%s", trip_id, exc)
        return {"active": False, "meetup": None}


@router.put(
    "/{trip_id}/meetup",
    response_model=dict[str, Any],
    summary="Pin or update the active meetup point (editors/hosts only)",
)
async def put_meetup(
    trip_id: str,
    body: MeetupPinRequest,
    editor: CurrentUser = Depends(require_role("editor")),
    db: AsyncSession = Depends(get_db),
    supabase=Depends(get_supabase_service_client_dep),
) -> Any:
    trip = await db.get(Trip, trip_id)
    if trip is None:
        # require_role already 404s for missing trips; defensive guard.
        from app.core.errors import NotFoundError

        raise NotFoundError("Trip not found")

    user_id = editor["user_id"]
    user_name = await _display_name(db, user_id)
    meet_at = resolve_meet_at(body.meet_at_iso, body.minutes_from_now)

    svc = MeetupService(db)
    pin = await svc.set_pin(
        trip_id,
        place_name=body.place_name,
        landmark_note=body.landmark_note,
        lat=body.lat,
        lng=body.lng,
        meet_at=meet_at,
        pinned_by_id=user_id,
        pinned_by_name=user_name,
    )
    await db.commit()

    # Best-effort: announce the pinned meetup into the private group chat.
    try:
        content = announcement_text(body.place_name, body.landmark_note, meet_at)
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
        logger.warning("meetup announcement failed trip_id=%s", trip_id)

    return {"active": True, "meetup": serialize(pin)}


@router.delete(
    "/{trip_id}/meetup",
    response_model=dict[str, Any],
    summary="Clear the active meetup pin (editors/hosts only)",
)
async def delete_meetup(
    trip_id: str,
    editor: CurrentUser = Depends(require_role("editor")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = MeetupService(db)
    await svc.clear(trip_id)
    await db.commit()
    return {"active": False, "meetup": None}