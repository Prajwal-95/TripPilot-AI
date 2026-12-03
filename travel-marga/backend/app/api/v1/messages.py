"""Trip chat message routes: /api/v1/trips/{trip_id}/messages/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.messages import Message
from app.models.users import User
from app.schemas.message import (
    MessageCreateRequest,
    MessageResponse,
    MessageUpdateRequest,
)
from app.services.message_service import MessageService

router = APIRouter()


def _format_message(m: Message, user: dict[str, Any] | None = None, reply_count: int = 0) -> dict[str, Any]:
    return {
        "id": m.id,
        "trip_id": m.trip_id,
        "user_id": m.user_id,
        "parent_id": m.parent_id,
        "body": m.body,
        "created_at": m.created_at.isoformat() if m.created_at else "",
        "updated_at": m.updated_at.isoformat() if m.updated_at else "",
        "user": user,
        "reply_count": reply_count,
    }


def _user_dict(u: User) -> dict[str, Any]:
    return {
        "id": u.id,
        "email": u.email,
        "display_name": u.display_name,
        "avatar_url": u.avatar_url,
    }


@router.post(
    "/{trip_id}/messages",
    response_model=MessageResponse,
    status_code=201,
    summary="Post a chat message",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def post_message(
    trip_id: str,
    body: MessageCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = MessageService(db)
    msg = await svc.create(
        trip_id=trip_id,
        user_id=user.id,
        body=body.body,
        parent_id=body.parent_id,
    )
    await db.commit()
    return _format_message(msg, _user_dict(user))


@router.get(
    "/{trip_id}/messages",
    response_model=list[MessageResponse],
    summary="List chat messages",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_messages(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
    limit: int = Query(default=100, ge=1, le=500),
    before: str | None = Query(default=None),
) -> Any:
    svc = MessageService(db)
    messages = await svc.list(trip_id, limit=limit, before=before)

    out = []
    for m in messages:
        reply_count = await svc.count_replies(m.id) if m.parent_id is None else 0
        user = await db.get(User, m.user_id)
        out.append(_format_message(m, _user_dict(user) if user else None, reply_count))
    return out


@router.patch(
    "/{trip_id}/messages/{message_id}",
    response_model=MessageResponse,
    summary="Edit own message",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def update_message(
    trip_id: str,
    message_id: str,
    body: MessageUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = MessageService(db)
    msg = await svc.get(message_id)
    if msg is None:
        raise HTTPException(status_code=404, detail="Message not found")
    if msg.user_id != user.id:
        raise HTTPException(status_code=403, detail="Can only edit your own messages")
    updated = await svc.update(msg, body.body)
    await db.commit()
    return _format_message(updated, _user_dict(user))


@router.delete(
    "/{trip_id}/messages/{message_id}",
    status_code=204,
    response_model=None,
    summary="Soft-delete own message",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def delete_message(
    trip_id: str,
    message_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = MessageService(db)
    msg = await svc.get(message_id)
    if msg is None:
        raise HTTPException(status_code=404, detail="Message not found")
    if msg.user_id != user.id:
        raise HTTPException(status_code=403, detail="Can only delete your own messages")
    await svc.soft_delete(msg)
    await db.commit()
    return Response(status_code=204)