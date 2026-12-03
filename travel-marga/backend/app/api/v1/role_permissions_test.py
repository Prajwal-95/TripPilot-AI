"""Role permissions routes for testing."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.core.permissions import has_capability, Capability

router = APIRouter()


@router.delete(
    "/{trip_id}/test-delete-trip",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def test_delete_trip(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return {"ok": True}


@router.post(
    "/{trip_id}/test-budget-edit",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def test_budget_edit_owner(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return {"ok": True}
