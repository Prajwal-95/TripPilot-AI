"""Offline-first delta sync engine service (Suite 3)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.sync_log import SyncLog


class OfflineSyncService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def push_mutations(self, trip_id: str, user_id: str, mutations: list[dict[str, Any]]) -> list[dict[str, Any]]:
        results = []
        for mut in mutations:
            log = SyncLog(
                trip_id=trip_id,
                user_id=user_id,
                operation=mut.get("operation", "create"),
                entity_type=mut.get("entity_type", "activity"),
                entity_id=mut.get("entity_id"),
                client_timestamp=datetime.fromisoformat(mut["client_timestamp"].replace("Z", "+00:00")) if "client_timestamp" in mut else datetime.now(timezone.utc),
                payload=mut.get("payload", {}),
                version_seq=mut.get("version_seq", 1),
                status="applied",
            )
            self.session.add(log)
            results.append({"entity_id": mut.get("entity_id"), "status": "applied", "version_seq": log.version_seq})
        await self.session.flush()
        return results

    async def pull_deltas(self, trip_id: str, since_version: int = 0) -> list[SyncLog]:
        result = await self.session.execute(
            select(SyncLog)
            .where(SyncLog.trip_id == trip_id, SyncLog.version_seq > since_version)
            .order_by(SyncLog.version_seq.asc())
        )
        return list(result.scalars().all())