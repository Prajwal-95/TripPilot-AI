"""Offline Zero-Signal Survival Pack export route.

Mounted under ``/api/v1/trips`` so the effective path is::

    GET /api/v1/trips/{trip_id}/survival-pack

The endpoint assembles a single, self-contained ``.html`` file (all CSS + a few
lines of vanilla JS inlined, zero external network dependencies) that opens
instantly in any phone browser in Airplane Mode / Zero Signal.

Gated by ``require_role("member")`` — non-members get ``404`` (no info leak),
viewers get ``403``.  No database migrations are required: everything is read
from existing tables.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, require_role
from app.core.database import get_db
from app.services.survival_pack_service import SurvivalPackService

router = APIRouter()


@router.get(
    "/{trip_id}/survival-pack",
    response_class=Response,
    summary="Download the offline zero-signal survival pack (.html, members only)",
)
async def get_survival_pack(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = SurvivalPackService(db)
    html_str, slug = await svc.build(trip_id, current_user_id=member["user_id"])
    return Response(
        content=html_str,
        media_type="text/html; charset=utf-8",
        headers={
            "Content-Disposition": (
                f'attachment; filename="{slug}-offline-survival-pack.html"'
            ),
        },
    )