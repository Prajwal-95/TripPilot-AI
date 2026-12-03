"""Member management routes: /api/v1/trips/{trip_id}/members/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.schemas.member import MemberResponse, MemberRoleUpdate
from app.services.member_service import MemberService

router = APIRouter()


def _format_member(m: Any) -> dict[str, Any]:
    return {
        "id": m.id,
        "trip_id": m.trip_id,
        "user_id": m.user_id,
        "role": m.role if isinstance(m.role, str) else m.role.value,
        "created_at": m.created_at.isoformat() if m.created_at else "",
    }


@router.get(
    "/{trip_id}/members",
    response_model=list[MemberResponse],
    summary="List members of a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_members(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    member_svc = MemberService(db)
    members = await member_svc.list_members(trip_id)
    return [_format_member(m) for m in members]


@router.patch(
    "/{trip_id}/members/{user_id}",
    response_model=MemberResponse,
    summary="Update member role",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def update_member_role(
    trip_id: str,
    user_id: str,
    body: MemberRoleUpdate,
    db: AsyncSession = Depends(get_db),
) -> Any:
    member_svc = MemberService(db)
    member = await member_svc.get_member(trip_id, user_id)
    if not member:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Member not found")

    new_role = MemberRole(body.role)
    updated = await member_svc.demote_owner(member, new_role)
    await db.commit()
    return _format_member(updated)


@router.delete(
    "/{trip_id}/members/{user_id}",
    status_code=204,
    response_model=None,
    summary="Remove a member",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def remove_member(
    trip_id: str,
    user_id: str,
    db: AsyncSession = Depends(get_db),
) -> Response:
    member_svc = MemberService(db)
    member = await member_svc.get_member(trip_id, user_id)
    if not member:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Member not found")

    await member_svc.remove_owner(member)
    await db.commit()
    return Response(status_code=204)
