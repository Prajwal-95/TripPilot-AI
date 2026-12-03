"""Join request routes: /api/v1/trips/join-requests and /api/v1/trips/{trip_id}/join-requests.

Stranger-side:
  POST   /trips/join-requests          — request to join via invite code
  GET    /users/me/join-requests      — list my own requests
  DELETE /users/me/join-requests/{id} — cancel my pending request

Host-side:
  GET    /trips/{trip_id}/join-requests            — list requests (owner/admin)
  PATCH  /trips/{trip_id}/join-requests/{id}       — approve/reject (owner/admin)
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.core.errors import AppError
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.join_request import (
    JoinRequestAction,
    JoinRequestCreate,
    JoinRequestResponse,
)
from app.services.join_request_service import JoinRequestService

router = APIRouter()


def _format_join_request(r: Any) -> dict[str, Any]:
    return {
        "id": r.id,
        "trip_id": r.trip_id,
        "user_id": r.user_id,
        "invite_id": r.invite_id,
        "status": r.status if isinstance(r.status, str) else r.status.value,
        "created_at": r.created_at.isoformat() if r.created_at else "",
        "updated_at": r.updated_at.isoformat() if r.updated_at else "",
    }


# ---------------------------------------------------------------------------
# Stranger-side
# ---------------------------------------------------------------------------


@router.post(
    "/trips/join-requests",
    status_code=201,
    summary="Request to join a trip via invite code",
)
async def request_to_join(
    body: JoinRequestCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = JoinRequestService(db)
    try:
        request = await svc.request_to_join(user.id, body.invite_code)
    except AppError:
        raise
    await db.commit()
    return _format_join_request(request)


@router.get(
    "/users/me/join-requests",
    response_model=list[JoinRequestResponse],
    summary="List my own join requests",
)
async def list_my_join_requests(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = JoinRequestService(db)
    requests = await svc.list_requests_for_user(user.id)
    return [_format_join_request(r) for r in requests]


@router.delete(
    "/users/me/join-requests/{request_id}",
    status_code=204,
    response_model=None,
    summary="Cancel my pending join request",
)
async def cancel_my_join_request(
    request_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = JoinRequestService(db)
    try:
        await svc.cancel(request_id, user.id)
    except AppError:
        raise
    await db.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------------------
# Host-side
# ---------------------------------------------------------------------------


@router.get(
    "/trips/{trip_id}/join-requests",
    response_model=list[JoinRequestResponse],
    summary="List join requests for a trip (owner/admin only)",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def list_join_requests(
    trip_id: str,
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = JoinRequestService(db)
    requests = await svc.list_requests_for_trip(trip_id, status_filter=status)
    return [_format_join_request(r) for r in requests]


@router.patch(
    "/trips/{trip_id}/join-requests/{request_id}",
    response_model=JoinRequestResponse,
    summary="Approve or reject a join request (owner/admin only)",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def action_join_request(
    trip_id: str,
    request_id: str,
    body: JoinRequestAction,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = JoinRequestService(db)
    try:
        if body.action == "approve":
            request = await svc.approve(request_id, user.id)
        else:
            request = await svc.reject(request_id, user.id)
    except AppError:
        raise
    await db.commit()
    return _format_join_request(request)