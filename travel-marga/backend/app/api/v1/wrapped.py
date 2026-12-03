"""Post-trip retrospective & Wrapped generation endpoints (Suite 5)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.services.wrapped_service import WrappedService

router = APIRouter()


@router.get(
    "/{trip_id}/wrapped",
    response_model=dict[str, Any],
    summary="Generate post-trip Wrapped with AI travelogue",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_wrapped(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = WrappedService(db)
    return await svc.generate_wrapped(trip_id)