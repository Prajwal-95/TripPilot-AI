"""Transit & PNR intelligence endpoints (Suite 2)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.services.transit_service import TransitService

router = APIRouter()


@router.post(
    "/{trip_id}/transit/pnr",
    response_model=dict[str, Any],
    summary="Look up live PNR / flight / train status",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def lookup_pnr(
    trip_id: str,
    body: dict[str, Any],
    db: AsyncSession = Depends(get_db),
) -> Any:
    pnr = body.get("pnr", "")
    svc = TransitService(db)
    return await svc.lookup_pnr(pnr)