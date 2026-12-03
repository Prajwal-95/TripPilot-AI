"""Audit log routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.audit_service import AuditService

router = APIRouter()


def _format(e: Any) -> dict[str, Any]:
    return {
        "id": e.id,
        "trip_id": e.trip_id,
        "actor_id": e.user_id,
        "user_id": e.user_id,
        "action": e.action,
        "entity_type": e.entity_type,
        "entity_id": e.entity_id,
        "details": e.diff or {},
        "diff": e.diff or {},
        "created_at": e.created_at.isoformat() if e.created_at else "",
    }


@router.get(
    "/{trip_id}/audit-log",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def get_audit_log(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    actor_id: str | None = Query(default=None),
    action: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=50, ge=1, le=100),
) -> dict[str, Any]:
    svc = AuditService(db)
    items, total = await svc.list_audit_log(trip_id, actor_id=actor_id, action=action, page=page, per_page=per_page)
    await db.commit()
    return {"items": [_format(i) for i in items], "total": total, "page": page, "per_page": per_page}
