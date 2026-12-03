"""Notification service + WebSocket connection manager."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.members import TripMember
from app.models.notification import Notification


class ConnectionManager:
    """Tracks active WebSocket connections per user_id."""

    def __init__(self) -> None:
        self._connections: dict[str, set[Any]] = {}

    async def connect(self, user_id: str, websocket: Any) -> None:
        self._connections.setdefault(user_id, set()).add(websocket)

    def disconnect(self, user_id: str, websocket: Any) -> None:
        conns = self._connections.get(user_id)
        if conns:
            conns.discard(websocket)
            if not conns:
                self._connections.pop(user_id, None)

    async def send_to_user(self, user_id: str, event: dict) -> None:
        conns = self._connections.get(user_id, set())
        dead = []
        for ws in conns:
            try:
                await ws.send_text(json.dumps(event))
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(user_id, ws)

    async def broadcast_to_trip(
        self, session: AsyncSession, trip_id: str, event: dict, exclude_user_id: str | None = None
    ) -> None:
        result = await session.execute(
            select(TripMember.user_id).where(TripMember.trip_id == trip_id)
        )
        user_ids = [r[0] for r in result.all()]
        for uid in user_ids:
            if uid == exclude_user_id:
                continue
            await self.send_to_user(uid, event)


class NotificationService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.ws = ConnectionManager()

    async def create_and_dispatch(
        self,
        user_id: str,
        trip_id: str | None,
        event_type: str,
        payload: dict,
    ) -> Notification:
        notif = Notification(
            user_id=user_id,
            trip_id=trip_id,
            event_type=event_type,
            payload=payload,
        )
        self.session.add(notif)
        await self.session.flush()
        await self.session.refresh(notif)
        event = {
            "type": event_type,
            "notification_id": notif.id,
            "trip_id": trip_id,
            "payload": payload,
            "created_at": notif.created_at.isoformat() if notif.created_at else None,
        }
        await self.ws.send_to_user(user_id, event)
        return notif

    async def list_notifications(
        self, user_id: str, is_read: bool | None = None, page: int = 1, per_page: int = 20
    ) -> tuple[list[Notification], int]:
        from sqlalchemy import func as sqlfunc

        base = select(Notification).where(Notification.user_id == user_id)
        if is_read is not None:
            base = base.where(Notification.is_read == is_read)
        base = base.order_by(Notification.created_at.desc())
        count_stmt = select(sqlfunc.count()).select_from(base.subquery())
        total = int((await self.session.execute(count_stmt)).scalar() or 0)
        offset = (page - 1) * per_page
        result = await self.session.execute(base.offset(offset).limit(per_page))
        return list(result.scalars().all()), total

    async def mark_read(self, notification_id: str, user_id: str) -> Notification:
        notif = await self.session.get(Notification, notification_id)
        if notif is None or notif.user_id != user_id:
            raise NotFoundError("Notification not found")
        notif.is_read = True
        await self.session.flush()
        await self.session.refresh(notif)
        return notif

    async def mark_all_read(self, user_id: str) -> int:
        result = await self.session.execute(
            select(Notification).where(
                Notification.user_id == user_id,
                Notification.is_read.is_(False),
            )
        )
        count = 0
        for n in result.scalars().all():
            n.is_read = True
            count += 1
        await self.session.flush()
        return count