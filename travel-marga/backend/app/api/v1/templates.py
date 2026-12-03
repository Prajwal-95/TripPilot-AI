"""Templates routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.template_service import TemplateService

router = APIRouter()


def _format_tpl(t: Any) -> dict[str, Any]:
    return {
        "id": t.id,
        "title": t.title,
        "description": t.description,
        "destination": t.destination,
        "duration_days": t.duration_days,
        "season": t.season,
        "tags": t.tags or [],
        "estimated_cost_inr": t.estimated_cost_inr,
        "estimated_cost_usd": t.estimated_cost_usd,
        "source_trip_id": t.source_trip_id,
        "creator_id": t.creator_id,
        "fork_count": t.fork_count,
        "is_featured": t.is_featured,
        "created_at": t.created_at.isoformat() if t.created_at else "",
    }


@router.post(
    "/trips/{trip_id}/save-as-template",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def save_as_template(
    trip_id: str,
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = TemplateService(db)
    tpl = await svc.save_as_template(trip_id, user.id, body)
    await db.commit()
    return _format_tpl(tpl)


@router.get("/templates")
async def list_templates(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    destination: str | None = Query(default=None),
    tag: str | None = Query(default=None),
) -> list[dict[str, Any]]:
    svc = TemplateService(db)
    items = await svc.list_templates(destination=destination, tag=tag)
    await db.commit()
    return [_format_tpl(i) for i in items]


@router.post("/templates/{template_id}/fork", status_code=201)
async def fork_template(
    template_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = TemplateService(db)
    trip = await svc.fork_template(template_id, user.id)
    await db.commit()
    return {"id": trip.id, "title": trip.title, "destination": trip.destination}
