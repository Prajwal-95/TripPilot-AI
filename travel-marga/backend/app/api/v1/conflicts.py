"""Conflicts routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.conflict_service import ConflictService

router = APIRouter()


@router.get(
    "/{trip_id}/conflicts",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_conflicts(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    svc = ConflictService(db)
    res = await svc.detect_conflicts(trip_id)
    await db.commit()
    return res


@router.post(
    "/{trip_id}/conflicts/auto-resolve",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def auto_resolve(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = ConflictService(db)
    res = await svc.auto_resolve(trip_id)
    await db.commit()
    return res
