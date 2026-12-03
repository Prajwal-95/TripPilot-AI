"""Calendar sync API: /api/v1/trips/{trip_id}/calendar/* and /api/v1/cal/{token}.ics"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.calendar import CalendarTokenResponse
from app.services.calendar_sync_service import CalendarSyncService

# Router for authenticated token management under /trips/{trip_id}/calendar
router = APIRouter()

# Router for the public ICS feed at /cal/{token}.ics (mounted without prefix)
calendar_feed_router = APIRouter()


@router.get(
    "/{trip_id}/calendar/token",
    response_model=CalendarTokenResponse,
    summary="Get or create calendar sync token for a trip",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def get_calendar_token(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = CalendarSyncService(db)
    token = await svc.get_or_create_token(trip_id=trip_id, user_id=user.id)
    return {
        "token": token,
        "feed_url": f"/api/v1/cal/{token}.ics",
        "webcal_url": f"webcal://localhost/api/v1/cal/{token}.ics",
    }


@router.delete(
    "/{trip_id}/calendar/token",
    response_model=dict[str, Any],
    summary="Revoke calendar sync token for a trip",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def revoke_calendar_token(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = CalendarSyncService(db)
    await svc.revoke_token(trip_id=trip_id, user_id=user.id)
    return {"ok": True, "revoked": True}


@calendar_feed_router.get(
    "/cal/{token}.ics",
    summary="Download ICS calendar feed for a trip",
    response_class=Response,
)
async def get_calendar_feed(
    token: str,
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = CalendarSyncService(db)
    ics_content = await svc.build_ics(token=token)
    return Response(
        content=ics_content,
        media_type="text/calendar",
        headers={
            "Content-Disposition": f"attachment; filename={token}.ics",
            "Cache-Control": "public, max-age=3600",
        },
    )