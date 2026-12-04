"""AI Smart Packing List & Shared Group Checklist routes.

Mounted under ``/api/v1/trips`` so the effective paths are::

    GET    /api/v1/trips/{trip_id}/packing                 # personal + group items
    POST   /api/v1/trips/{trip_id}/packing/generate        # AI-generate a tailored list
    POST   /api/v1/trips/{trip_id}/packing                 # add a custom item
    PATCH  /api/v1/trips/{trip_id}/packing/{item_id}       # toggle packed / qty / claim
    DELETE /api/v1/trips/{trip_id}/packing/{item_id}       # delete (owner / creator)

Every route is gated by ``require_role("member")`` (non-members ``404``,
viewers ``403``).  This is intentionally separate from the legacy
``/packing/items`` and ``/packing/generate-smart`` subsystems.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, require_role
from app.core.database import get_db
from app.schemas.trip_packing import (
    PackingItemCreateRequest,
    PackingItemUpdateRequest,
    PackingListOut,
)
from app.services.trip_packing_service import TripPackingService

router = APIRouter()


@router.get(
    "/{trip_id}/packing",
    response_model=PackingListOut,
    summary="List personal + shared group packing items (members only)",
)
async def list_packing(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = TripPackingService(db)
    return await svc.list_items(trip_id, member["user_id"])


@router.post(
    "/{trip_id}/packing/generate",
    response_model=PackingListOut,
    status_code=status.HTTP_201_CREATED,
    summary="AI-generate a tailored packing list (members only)",
)
async def generate_packing(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = TripPackingService(db)
    result = await svc.generate(trip_id, current_user_id=member["user_id"])
    await db.commit()
    return result


@router.post(
    "/{trip_id}/packing",
    response_model=dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    summary="Add a custom personal or group packing item (members only)",
)
async def add_packing_item(
    trip_id: str,
    body: PackingItemCreateRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = TripPackingService(db)
    item = await svc.add_item(
        trip_id,
        current_user_id=member["user_id"],
        item_name=body.item_name,
        category=body.category,
        quantity=body.quantity,
        scope=body.scope,
    )
    await db.commit()
    return await svc._serialize(item)


@router.patch(
    "/{trip_id}/packing/{item_id}",
    response_model=dict[str, Any],
    summary="Toggle packed, update quantity, or claim/unclaim a group item",
)
async def update_packing_item(
    trip_id: str,
    item_id: str,
    body: PackingItemUpdateRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = TripPackingService(db)
    item = await svc.update_item(
        item_id=item_id,
        current_user_id=member["user_id"],
        role=member.get("role") or "",
        data=body.model_dump(exclude_unset=True),
    )
    await db.commit()
    return await svc._serialize(item)


@router.delete(
    "/{trip_id}/packing/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a packing item (personal owner, group creator, or trip owner)",
)
async def delete_packing_item(
    trip_id: str,
    item_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = TripPackingService(db)
    await svc.delete_item(
        item_id=item_id,
        current_user_id=member["user_id"],
        role=member.get("role") or "",
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)