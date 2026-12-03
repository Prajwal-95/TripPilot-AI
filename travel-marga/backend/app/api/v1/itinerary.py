"""Itinerary & Audit API endpoints: /api/v1/trips/{trip_id}/itinerary/*"""

from __future__ import annotations

import traceback
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_supabase_service_client_dep, require_role
from app.core.database import get_db
from app.core.errors import AppError
from app.core.logging import get_logger
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.itinerary import (
    ActivityCreateRequest,
    ActivityMoveRequest,
    ActivityResponse,
    ActivityUpdateRequest,
    AuditEntryResponse,
    DayCreateRequest,
    DayReorderRequest,
    DayResponse,
    DayUpdateRequest,
    ItineraryResponse,
    RouteSummary,
)
from app.services.audit_service import AuditService
from app.services.itinerary_service import ItineraryService
from app.services.itinerary_supabase_read import (
    is_db_connectivity_error,
    read_itinerary_from_supabase,
)

router = APIRouter()
logger = get_logger(__name__)


def _format_activity(a: Any) -> dict[str, Any]:
    return {
        "id": a.id,
        "day_id": a.day_id,
        "position": a.position,
        "name": a.name,
        "category": a.category,
        "start_time": a.start_time,
        "duration_min": a.duration_min,
        "estimated_cost_minor": a.estimated_cost_minor,
        "location_name": a.location_name,
        "lat": a.lat,
        "lng": a.lng,
        "location_unverified": a.location_unverified,
        "notes": a.notes,
        "version": a.version,
        "created_at": a.created_at.isoformat() if a.created_at else "",
        "updated_at": a.updated_at.isoformat() if a.updated_at else "",
    }


def _format_day(d: Any, activities: list[Any] | None = None) -> dict[str, Any]:
    acts = activities or getattr(d, "activities", [])
    return {
        "id": d.id,
        "itinerary_version_id": d.itinerary_version_id,
        "date": d.date.isoformat() if hasattr(d.date, "isoformat") else str(d.date),
        "day_index": d.day_index,
        "theme": d.theme or "",
        "version": d.version,
        "activities": [_format_activity(a) for a in acts],
    }


def _format_version(
    v: Any,
    days: list[Any] | None = None,
    activities_by_day: dict[str, list[Any]] | None = None,
) -> dict[str, Any]:
    formatted_days = days if days is not None else getattr(v, "days", [])
    by_day = activities_by_day or {}
    return {
        "id": v.id,
        "trip_id": v.trip_id,
        "version_number": v.version_number,
        "source": v.source if isinstance(v.source, str) else v.source.value,
        "is_current": v.is_current,
        "generation_meta": v.generation_meta or {},
        "created_at": v.created_at.isoformat() if v.created_at else "",
        "days": [_format_day(d, by_day.get(d.id, [])) for d in formatted_days],
    }


# ---------------------------------------------------------------------------
# Itinerary / Route summary
# ---------------------------------------------------------------------------


@router.get(
    "/{trip_id}/itinerary",
    response_model=ItineraryResponse,
    summary="Get current itinerary and version history",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_itinerary(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
    supabase=Depends(get_supabase_service_client_dep),
) -> Any:
    # Print the exact traceback to the terminal for any failure on this route
    # (dependencies aside) so a 500 can never be debugged by guessing.
    try:
        svc = ItineraryService(db)
        current = await svc.get_current(trip_id)
        if current is None:
            # No itinerary yet is a normal state, not a server error.
            return {"current_version": None, "versions": []}
        versions = await svc.list_versions(trip_id)
        current_days = await svc.list_days(current.id)

        formatted_versions = []
        for ver in versions:
            if ver.id == current.id:
                days, activities = current_days, await svc.list_activities_by_day(current.id)
            else:
                days = await svc.list_days(ver.id)
                activities = await svc.list_activities_by_day(ver.id)
            formatted_versions.append(_format_version(ver, days, activities))

        cur_formatted = next(
            (fv for fv in formatted_versions if fv["id"] == current.id), None
        )
        if cur_formatted is None:
            # Defensive: the current version disappeared between the two reads.
            return {"current_version": None, "versions": formatted_versions}
        return {
            "current_version": cur_formatted,
            "versions": formatted_versions,
        }
    except (HTTPException, AppError):
        raise
    except Exception as exc:
        # Direct Postgres is optional in local dev (ports 5432/6543 are often
        # blocked). The Supabase REST client writes the same rows, so fall
        # back to it instead of returning a 500 for a connectivity failure.
        if is_db_connectivity_error(exc):
            try:
                fallback = await read_itinerary_from_supabase(trip_id, supabase)
            except Exception as fallback_exc:  # noqa: BLE001
                logger.warning(
                    "itinerary_supabase_fallback_failed trip_id=%s error=%s",
                    trip_id,
                    fallback_exc,
                )
            else:
                logger.warning(
                    "itinerary_read_used_supabase_fallback trip_id=%s", trip_id
                )
                return fallback
        # Never hide the real cause behind a generic "Internal server error".
        # The global handler returns this exact text as JSON with CORS headers.
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"{type(exc).__name__}: {exc}",
        ) from exc


@router.get(
    "/{trip_id}/itinerary/versions",
    response_model=list[dict[str, Any]],
    summary="List all itinerary versions for a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_itinerary_versions(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    versions = await svc.list_versions(trip_id)
    return [_format_version(v) for v in versions]

# ---------------------------------------------------------------------------
# Days CRUD & Reorder
# ---------------------------------------------------------------------------


@router.get(
    "/{trip_id}/itinerary/days",
    response_model=list[DayResponse],
    summary="List all days in current itinerary",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_days(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    current = await svc.get_current(trip_id)
    if not current:
        return []
    days = await svc.list_days(current.id)
    return [_format_day(d) for d in days]


@router.post(
    "/{trip_id}/itinerary/days",
    response_model=DayResponse,
    status_code=201,
    summary="Add a new day to current itinerary",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def add_day(
    trip_id: str,
    body: DayCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    current = await svc.get_current(trip_id)
    if not current:
        raise HTTPException(status_code=404, detail="No current itinerary version")
    day = await svc.add_day(current.id, date_str=body.date, theme=body.theme)
    await svc._audit(
        trip_id=trip_id,
        user_id=user.id,
        action="day_created",
        entity_type="day",
        entity_id=day.id,
        diff={"date": body.date, "theme": body.theme, "day_index": day.day_index},
    )
    await db.commit()
    return _format_day(day)


@router.get(
    "/{trip_id}/itinerary/days/{day_id}",
    response_model=DayResponse,
    summary="Get day details by ID",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_day(
    trip_id: str,
    day_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    current = await svc.get_current(trip_id)
    if not current:
        raise HTTPException(status_code=404, detail="No current itinerary version")
    day, _ = await svc.get_day(trip_id, day_id)
    activities = await svc.list_activities(trip_id, day_id)
    return _format_day(day, activities)


@router.patch(
    "/{trip_id}/itinerary/days/{day_id}",
    response_model=DayResponse,
    summary="Update day (theme or date) with optimistic locking",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def update_day(
    trip_id: str,
    day_id: str,
    body: DayUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    current = await svc.get_current(trip_id)
    if not current:
        raise HTTPException(status_code=404, detail="No current itinerary version")
    old_day, _ = await svc.get_day(trip_id, day_id)
    old_diff = {"theme": old_day.theme, "date": str(old_day.date)}

    updated = await svc.update_day(
        day_id=day_id,
        expected_version=body.expected_version,
        theme=body.theme,
        date_str=body.date,
    )
    new_diff = {"theme": updated.theme, "date": str(updated.date)}
    await svc._audit(
        trip_id=trip_id,
        user_id=user.id,
        action="day_updated",
        entity_type="day",
        entity_id=day_id,
        diff={"old": old_diff, "new": new_diff},
    )
    await db.commit()
    return _format_day(updated)


@router.delete(
    "/{trip_id}/itinerary/days/{day_id}",
    status_code=204,
    response_model=None,
    summary="Delete a day from itinerary",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def delete_day(
    trip_id: str,
    day_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = ItineraryService(db)
    current = await svc.get_current(trip_id)
    if not current:
        raise HTTPException(status_code=404, detail="No current itinerary version")
    old_day, _ = await svc.get_day(trip_id, day_id)
    await svc.delete_day(trip_id, day_id)
    await svc._audit(
        trip_id=trip_id,
        user_id=user.id,
        action="day_deleted",
        entity_type="day",
        entity_id=day_id,
        diff={"date": str(old_day.date), "day_index": old_day.day_index},
    )
    await db.commit()
    return Response(status_code=204)


@router.put(
    "/{trip_id}/itinerary/days/reorder",
    response_model=list[DayResponse],
    summary="Reorder all days in current itinerary",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def reorder_days(
    trip_id: str,
    body: DayReorderRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    current = await svc.get_current(trip_id)
    if not current:
        raise HTTPException(status_code=404, detail="No current itinerary version")
    reordered = await svc.reorder_days(trip_id=trip_id, ordered_ids=body.ordered_ids)
    await svc._audit(
        trip_id=trip_id,
        user_id=user.id,
        action="days_reordered",
        entity_type="itinerary_version",
        entity_id=current.id,
        diff={"ordered_ids": body.ordered_ids},
    )
    await db.commit()
    return [_format_day(d) for d in reordered]

@router.get(
    "/{trip_id}/itinerary/route-summary",
    response_model=RouteSummary,
    summary="Get calculated route summary for the current itinerary",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_route_summary(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    current = await svc.get_current(trip_id)
    if not current:
        raise HTTPException(status_code=404, detail="No current itinerary version")
    return await svc.route_summary(trip_id)
# ---------------------------------------------------------------------------
# Activities CRUD & Move
# ---------------------------------------------------------------------------


@router.get(
    "/{trip_id}/itinerary/days/{day_id}/activities",
    response_model=list[ActivityResponse],
    summary="List activities for a day",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_activities(
    trip_id: str,
    day_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    activities = await svc.list_activities(trip_id, day_id)
    return [_format_activity(a) for a in activities]


@router.post(
    "/{trip_id}/itinerary/days/{day_id}/activities",
    response_model=ActivityResponse,
    status_code=201,
    summary="Add an activity to a day",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def add_activity(
    trip_id: str,
    day_id: str,
    body: ActivityCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    act = await svc.add_activity(trip_id, day_id, body.model_dump())
    await svc._audit(
        trip_id=trip_id,
        user_id=user.id,
        action="activity_created",
        entity_type="activity",
        entity_id=act.id,
        diff=body.model_dump(),
    )
    await db.commit()
    return _format_activity(act)


@router.get(
    "/{trip_id}/itinerary/activities/{activity_id}",
    response_model=ActivityResponse,
    summary="Get activity details by ID",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_activity(
    trip_id: str,
    activity_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    act, _ = await svc.get_activity(trip_id, activity_id)
    return _format_activity(act)


@router.patch(
    "/{trip_id}/itinerary/activities/{activity_id}",
    response_model=ActivityResponse,
    summary="Update activity with optimistic locking",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def update_activity(
    trip_id: str,
    activity_id: str,
    body: ActivityUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    old_act, _ = await svc.get_activity(trip_id, activity_id)
    patch_data = body.model_dump(exclude_unset=True, exclude={"expected_version"})

    updated = await svc.update_activity(
        activity_id=activity_id,
        expected_version=body.expected_version,
        changes=patch_data,
    )
    old_diff = {k: getattr(old_act, k, None) for k in patch_data}
    await svc._audit(
        trip_id=trip_id,
        user_id=user.id,
        action="activity_updated",
        entity_type="activity",
        entity_id=activity_id,
        diff={"old": old_diff, "new": patch_data},
    )
    await db.commit()
    return _format_activity(updated)


@router.delete(
    "/{trip_id}/itinerary/activities/{activity_id}",
    status_code=204,
    response_model=None,
    summary="Delete an activity",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def delete_activity(
    trip_id: str,
    activity_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = ItineraryService(db)
    old_act, _ = await svc.get_activity(trip_id, activity_id)
    await svc.delete_activity(trip_id, activity_id)
    await svc._audit(
        trip_id=trip_id,
        user_id=user.id,
        action="activity_deleted",
        entity_type="activity",
        entity_id=activity_id,
        diff={"name": old_act.name, "day_id": old_act.day_id, "position": old_act.position},
    )
    await db.commit()
    return Response(status_code=204)


@router.post(
    "/{trip_id}/itinerary/activities/{activity_id}/move",
    response_model=ActivityResponse,
    summary="Move activity within or across days using gap-based positioning",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def move_activity(
    trip_id: str,
    activity_id: str,
    body: ActivityMoveRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ItineraryService(db)
    old_act, _ = await svc.get_activity(trip_id, activity_id)
    moved = await svc.move_activity(
        trip_id=trip_id,
        activity_id=activity_id,
        target_day_id=body.day_id,
        position=body.position,
    )
    await svc._audit(
        trip_id=trip_id,
        user_id=user.id,
        action="activity_moved",
        entity_type="activity",
        entity_id=activity_id,
        diff={
            "from_day": old_act.day_id,
            "to_day": body.day_id,
            "target_index": body.position,
            "new_position": moved.position,
        },
    )
    await db.commit()
    return _format_activity(moved)


# ---------------------------------------------------------------------------
# Audit Logs
# ---------------------------------------------------------------------------


@router.get(
    "/{trip_id}/itinerary/audit",
    response_model=list[AuditEntryResponse],
    summary="List audit history for a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_audit_logs(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    audit_svc = AuditService(db)
    logs = await audit_svc.list_for_trip(trip_id)
    return [
        {
            "id": log.id,
            "trip_id": log.trip_id,
            "user_id": log.user_id,
            "action": log.action,
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "diff": log.diff or {},
            "created_at": log.created_at.isoformat() if log.created_at else "",
        }
        for log in logs
    ]
