"""Comment + reaction routes: /api/v1/trips/{trip_id}/comments/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.comment import (
    CommentCreateRequest,
    CommentResponse,
    ReactionAggResponse,
    ReactionToggleRequest,
    ReactionToggleResponse,
)
from app.services.comment_service import CommentService

router = APIRouter()


def _user_dict(u: User) -> dict[str, Any]:
    return {"id": u.id, "email": u.email, "display_name": u.display_name, "avatar_url": u.avatar_url}


def _format_comment(c: Any, user: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "id": c.id,
        "trip_id": c.trip_id,
        "user_id": c.user_id,
        "target_type": c.target_type,
        "target_id": c.target_id,
        "content": c.content,
        "created_at": c.created_at.isoformat() if c.created_at else "",
        "updated_at": c.updated_at.isoformat() if c.updated_at else "",
        "user": user,
    }


@router.post(
    "/{trip_id}/comments",
    response_model=CommentResponse,
    status_code=201,
    summary="Post a comment on an activity/day/expense",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def create_comment(
    trip_id: str,
    body: CommentCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = CommentService(db)
    comment = await svc.add_comment(
        trip_id=trip_id,
        user_id=user.id,
        target_type=body.target_type,
        target_id=body.target_id,
        content=body.content,
    )
    await db.commit()
    return _format_comment(comment, _user_dict(user))


@router.get(
    "/{trip_id}/comments",
    response_model=list[CommentResponse],
    summary="List comments for a target",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_comments(
    trip_id: str,
    target_type: str = Query(..., description="activity|day|expense"),
    target_id: str = Query(...),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = CommentService(db)
    comments, _ = await svc.list_comments(trip_id, target_type, target_id)
    out = []
    for c in comments:
        u = await db.get(User, c.user_id)
        out.append(_format_comment(c, _user_dict(u) if u else None))
    return out


@router.delete(
    "/{trip_id}/comments/{comment_id}",
    status_code=204,
    response_model=None,
    summary="Delete own comment",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def delete_comment(
    trip_id: str,
    comment_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = CommentService(db)
    # Determine if user is owner of the trip
    from app.models.members import TripMember
    from sqlalchemy import select as sql_select

    result = await db.execute(
        sql_select(TripMember).where(
            TripMember.trip_id == trip_id,
            TripMember.user_id == user.id,
        )
    )
    member = result.scalar_one_or_none()
    is_owner = member is not None and member.role == MemberRole.OWNER
    await svc.delete_comment(comment_id, user.id, is_owner)
    await db.commit()
    return Response(status_code=204)


@router.post(
    "/{trip_id}/reactions",
    response_model=ReactionToggleResponse,
    status_code=201,
    summary="Toggle a reaction on a target",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def toggle_reaction(
    trip_id: str,
    body: ReactionToggleRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = CommentService(db)
    added, _ = await svc.toggle_reaction(
        trip_id=trip_id,
        user_id=user.id,
        target_type=body.target_type,
        target_id=body.target_id,
        emoji=body.emoji,
    )
    await db.commit()
    return {
        "action": "added" if added else "removed",
        "emoji": body.emoji,
        "target_type": body.target_type,
        "target_id": body.target_id,
    }


@router.get(
    "/{trip_id}/reactions",
    response_model=ReactionAggResponse,
    summary="Get aggregated reactions for a target",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_reactions(
    trip_id: str,
    target_type: str = Query(...),
    target_id: str = Query(...),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = CommentService(db)
    agg = await svc.get_reactions(trip_id, target_type, target_id)
    return {
        "target_type": target_type,
        "target_id": target_id,
        "reactions": agg,
    }