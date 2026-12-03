"""Smart packing routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.smart_packing_service import SmartPackingService

router = APIRouter()


@router.post(
    "/{trip_id}/packing/generate-smart",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def generate_smart_packing(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = SmartPackingService(db)
    res = await svc.generate_smart_packing(trip_id)
    await db.commit()
    return res
