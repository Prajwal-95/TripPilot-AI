"""Audit service: immutable record of who did what to what.

Every mutating operation writes an ``AuditLog`` row inside the *same*
transaction as the mutation itself (the caller commits once).  The ``diff``
field carries a before/after snapshot so the change is reconstructable.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AuditLog


class AuditService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def record(
        self,
        *,
        action: str,
        entity_type: str,
        entity_id: str,
        user_id: str | None = None,
        trip_id: str | None = None,
        diff: dict[str, Any] | None = None,
    ) -> AuditLog:
        """Persist one audit entry.  Returns the flushed ``AuditLog`` row."""
        entry = AuditLog(
            trip_id=trip_id,
            user_id=user_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            diff=diff or {},
        )
        self.session.add(entry)
        await self.session.flush()
        await self.session.refresh(entry)
        return entry

    async def list_for_entity(self, entity_id: str) -> list[AuditLog]:
        """All audit entries for a given entity, oldest first."""
        result = await self.session.execute(
            select(AuditLog)
            .where(AuditLog.entity_id == entity_id)
            .order_by(AuditLog.created_at)
        )
        return list(result.scalars().all())

    async def list_for_trip(self, trip_id: str) -> list[AuditLog]:
        """All audit entries for a trip, oldest first."""
        result = await self.session.execute(
            select(AuditLog)
            .where(AuditLog.trip_id == trip_id)
            .order_by(AuditLog.created_at)
        )
        return list(result.scalars().all())
