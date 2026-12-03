"""Invite routes: /api/v1/trips/{trip_id}/invites and /api/v1/invites/accept.

Invite tokens are high-entropy opaque strings. Only the SHA-256 hash is
stored in the DB (``invites.token_hash``), never the raw token.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.member import (
    AcceptInviteRequest,
    InviteAcceptResponse,
    InviteCreateRequest,
)
from app.services.invite_service import InviteService
from app.services.member_service import MemberService

router = APIRouter()


def _format_invite(inv: Any) -> dict[str, Any]:
    return {
        "id": inv.id,
        "trip_id": inv.trip_id,
        "role": inv.role if isinstance(inv.role, str) else inv.role.value,
        "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
        "max_uses": inv.max_uses,
        "current_uses": inv.current_uses,
        "is_active": inv.is_active,
        "revoked": inv.is_revoked,
        "expired": inv.is_expired,
        "maxed": inv.is_maxed,
        "created_by": inv.created_by,
    }


@router.post(
    "/trips/{trip_id}/invites",
    status_code=201,
    summary="Create an invite link",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def create_invite(
    trip_id: str,
    body: InviteCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Generate a raw invite token; only its hash is persisted."""
    try:
        role = MemberRole(body.role)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid role '{body.role}'",
        ) from None

    svc = InviteService(db)
    invite, raw_token = await svc.create(
        trip_id=trip_id,
        role=role,
        expires_in_hours=body.expires_in_hours,
        created_by=user.id,
        max_uses=body.max_uses,
    )
    await db.commit()
    return {"invite": _format_invite(invite), "token": raw_token}


@router.get(
    "/trips/{trip_id}/invites",
    summary="List (non-revoked) invites for a trip",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def list_invites(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    svc = InviteService(db)
    invites = await svc.list_non_revoked(trip_id)
    return [_format_invite(i) for i in invites]


@router.delete(
    "/trips/{trip_id}/invites/{invite_id}",
    status_code=204,
    response_model=None,
    summary="Revoke an invite",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def revoke_invite(
    trip_id: str,
    invite_id: str,
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = InviteService(db)
    await svc.revoke(trip_id, invite_id)
    await db.commit()
    return Response(status_code=204)


@router.post(
    "/invites/accept",
    response_model=InviteAcceptResponse,
    summary="Accept an invite using a raw token (token in body, never URL)",
)
async def accept_invite(
    body: AcceptInviteRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    token = body.token
    if not token:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Missing invite token"
        )

    svc = MemberService(db)
    member = await svc.accept_invite(token, user.id)
    await db.commit()
    return {
        "trip_id": member.trip_id,
        "member_id": member.id,
        "role": member.role if isinstance(member.role, str) else member.role.value,
    }
