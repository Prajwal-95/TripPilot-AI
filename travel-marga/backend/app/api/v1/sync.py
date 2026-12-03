"""Offline-first delta sync endpoints (Suite 3)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.offline_sync_service import OfflineSyncService

router = APIRouter()


@router.post(
    "/{trip_id}/sync/push",
    response_model=dict[str, Any],
    summary="Push offline mutations to server",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def push_mutations(
    trip_id: str,
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = OfflineSyncService(db)
    mutations = body.get("mutations", [])
    results = await svc.push_mutations(trip_id, user.id, mutations)
    await db.commit()
    return {"pushed": len(results), "results": results}


@router.get(
    "/{trip_id}/sync/pull",
    response_model=list[dict[str, Any]],
    summary="Pull incremental deltas since last sync version",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def pull_deltas(
    trip_id: str,
    since_version: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = OfflineSyncService(db)
    logs = await svc.pull_deltas(trip_id, since_version)
    return [
        {
            "entity_id": l.entity_id,
            "operation": l.operation,
            "entity_type": l.entity_type,
            "payload": l.payload,
            "version_seq": l.version_seq,
            "server_timestamp": l.server_timestamp.isoformat() if l.server_timestamp else None,
        }
        for l in logs
    ]