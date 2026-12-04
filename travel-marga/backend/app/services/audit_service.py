"""Audit log service."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AuditLog


class AuditService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def record_audit_event(
        self,
        trip_id: str,
        actor_id: str | None,
        action: str,
        entity_type: str,
        entity_id: str,
        details: dict[str, Any] | None = None,
    ) -> AuditLog:
        entry = AuditLog(
            trip_id=trip_id,
            user_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            diff=details or {},
        )
        self.session.add(entry)
        await self.session.flush()
        await self.session.refresh(entry)
        return entry

    async def list_audit_log(
        self,
        trip_id: str,
        actor_id: str | None = None,
        action: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> tuple[list[AuditLog], int]:
        from sqlalchemy import func

        base = select(AuditLog).where(AuditLog.trip_id == trip_id)
        if actor_id:
            base = base.where(AuditLog.user_id == actor_id)
        if action:
            base = base.where(AuditLog.action == action)
        base = base.order_by(AuditLog.created_at.desc())
        count_stmt = select(func.count()).select_from(base.subquery())
        total = int((await self.session.execute(count_stmt)).scalar() or 0)
        offset = (page - 1) * per_page
        result = await self.session.execute(base.offset(offset).limit(per_page))
        return list(result.scalars().all()), total

    async def list_for_trip(self, trip_id: str) -> list[AuditLog]:
        """Return every audit entry for a trip, newest first (no pagination)."""
        stmt = (
            select(AuditLog)
            .where(AuditLog.trip_id == trip_id)
            .order_by(AuditLog.created_at.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
