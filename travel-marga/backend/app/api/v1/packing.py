"""Packing checklist routes: /api/v1/trips/{trip_id}/packing/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.packing import (
    PackingItemCreateRequest,
    PackingItemResponse,
    PackingItemUpdateRequest,
    PackingSummaryResponse,
)
from app.services.packing_service import PackingService

router = APIRouter()


def _user_dict(u: User) -> dict[str, Any]:
    return {"id": u.id, "email": u.email, "display_name": u.display_name, "avatar_url": u.avatar_url}


def _format_packing_item(p: Any) -> dict[str, Any]:
    return {
        "id": p.id,
        "trip_id": p.trip_id,
        "name": p.name,
        "category": p.category,
        "quantity": p.quantity,
        "assigned_to": p.assigned_to,
        "is_packed": p.is_packed,
        "packed_by": p.packed_by,
        "packed_at": p.packed_at.isoformat() if p.packed_at else None,
        "created_by": p.created_by,
        "created_at": p.created_at.isoformat() if p.created_at else "",
        "updated_at": p.updated_at.isoformat() if p.updated_at else "",
        "creator": None,
    }


@router.post(
    "/{trip_id}/packing/items",
    response_model=PackingItemResponse,
    status_code=201,
    summary="Add a packing item",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def add_packing_item(
    trip_id: str,
    body: PackingItemCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = PackingService(db)
    item = await svc.add_item(trip_id, user.id, body.model_dump())
    await db.commit()
    return _format_packing_item(item)


@router.post(
    "/{trip_id}/packing/items/bulk",
    response_model=list[PackingItemResponse],
    status_code=201,
    summary="Bulk-add packing items",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def bulk_add_packing_items(
    trip_id: str,
    body: list[PackingItemCreateRequest],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = PackingService(db)
    items = await svc.bulk_add(trip_id, user.id, [b.model_dump() for b in body])
    await db.commit()
    return [_format_packing_item(i) for i in items]


@router.patch(
    "/{trip_id}/packing/items/{item_id}",
    response_model=PackingItemResponse,
    summary="Update a packing item (e.g., toggle packed)",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def update_packing_item(
    trip_id: str,
    item_id: str,
    body: PackingItemUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = PackingService(db)
    item = await svc.update_item(item_id, user.id, body.model_dump(exclude_unset=True))
    await db.commit()
    return _format_packing_item(item)


@router.delete(
    "/{trip_id}/packing/items/{item_id}",
    status_code=204,
    response_model=None,
    summary="Delete a packing item",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def delete_packing_item(
    trip_id: str,
    item_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = PackingService(db)
    is_owner = False
    from app.models.members import TripMember
    from sqlalchemy import select as sql_select

    result = await db.execute(
        sql_select(TripMember).where(
            TripMember.trip_id == trip_id,
            TripMember.user_id == user.id,
        )
    )
    member = result.scalar_one_or_none()
    if member is not None and member.role == MemberRole.OWNER:
        is_owner = True
    await svc.delete_item(item_id, user.id, is_owner)
    await db.commit()
    return Response(status_code=204)


@router.get(
    "/{trip_id}/packing/items",
    response_model=list[PackingItemResponse],
    summary="List packing items with filters",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_packing_items(
    trip_id: str,
    category: str | None = Query(default=None),
    assigned_to: str | None = Query(default=None),
    is_packed: bool | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = PackingService(db)
    items = await svc.list_items(trip_id, category, assigned_to, is_packed)
    return [_format_packing_item(i) for i in items]


@router.get(
    "/{trip_id}/packing/summary",
    response_model=PackingSummaryResponse,
    summary="Get packing checklist summary",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_packing_summary(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = PackingService(db)
    summary = await svc.get_summary(trip_id)
    return summary