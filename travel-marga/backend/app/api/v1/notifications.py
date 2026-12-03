"""Notification routes: /api/v1/notifications/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.users import User
from app.schemas.notification import (
    NotificationListResponse,
    NotificationResponse,
)
from app.services.notification_service import NotificationService

router = APIRouter()


def _format_notification(n: Any) -> dict[str, Any]:
    return {
        "id": n.id,
        "user_id": n.user_id,
        "trip_id": n.trip_id,
        "event_type": n.event_type,
        "payload": n.payload,
        "is_read": n.is_read,
        "created_at": n.created_at.isoformat() if n.created_at else "",
    }


@router.get(
    "/notifications",
    response_model=NotificationListResponse,
    summary="List notifications for current user",
)
async def list_notifications(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    is_read: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
) -> Any:
    svc = NotificationService(db)
    items, total = await svc.list_notifications(
        user.id, is_read=is_read, page=page, per_page=per_page
    )
    await db.commit()
    return {
        "items": [_format_notification(i) for i in items],
        "total": total,
        "page": page,
        "per_page": per_page,
    }


@router.patch(
    "/notifications/{notification_id}/read",
    response_model=NotificationResponse,
    summary="Mark a notification as read",
)
async def mark_notification_read(
    notification_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = NotificationService(db)
    notif = await svc.mark_read(notification_id, user.id)
    await db.commit()
    return _format_notification(notif)


@router.post(
    "/notifications/read-all",
    response_model=dict[str, int],
    summary="Mark all notifications as read",
)
async def mark_all_read(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = NotificationService(db)
    count = await svc.mark_all_read(user.id)
    await db.commit()
    return {"marked": count}