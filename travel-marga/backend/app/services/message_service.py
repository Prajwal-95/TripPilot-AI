"""Trip chat message service."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.messages import Message


class MessageService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(
        self,
        trip_id: str,
        user_id: str,
        body: str,
        parent_id: str | None = None,
    ) -> Message:
        msg = Message(
            trip_id=trip_id,
            user_id=user_id,
            body=body,
            parent_id=parent_id,
        )
        self.session.add(msg)
        await self.session.flush()
        await self.session.refresh(msg)
        return msg

    async def get(self, message_id: str) -> Message | None:
        return await self.session.get(Message, message_id)

    async def list(
        self,
        trip_id: str,
        *,
        limit: int = 100,
        before: str | None = None,
    ) -> list[Message]:
        stmt = (
            select(Message)
            .where(Message.trip_id == trip_id, Message.deleted_at.is_(None))
            .order_by(Message.created_at.desc())
            .limit(limit)
        )
        if before:
            # Cursor-based: messages created before the given message id
            cursor = await self.session.get(Message, before)
            if cursor is not None:
                stmt = stmt.where(Message.created_at < cursor.created_at)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def update(self, message: Message, body: str) -> Message:
        message.body = body
        message.updated_at = datetime.now(UTC)
        await self.session.flush()
        await self.session.refresh(message)
        return message

    async def soft_delete(self, message: Message) -> None:
        message.deleted_at = datetime.now(UTC)
        await self.session.flush()

    async def count_replies(self, parent_id: str) -> int:
        result = await self.session.execute(
            select(func.count(Message.id)).where(
                Message.parent_id == parent_id,
                Message.deleted_at.is_(None),
            )
        )
        return int(result.scalar() or 0)