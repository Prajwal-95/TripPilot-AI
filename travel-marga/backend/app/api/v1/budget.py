"""Budget & enhanced expense routes: /api/v1/trips/{trip_id}/budget/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.budget import (
    BudgetCategoryCreateRequest,
    BudgetCategoryResponse,
    BudgetCategoryUpdateRequest,
    BudgetSummaryResponse,
    SetBudgetRequest,
    SpendingTimelineResponse,
)
from app.services.budget_service import BudgetService

router = APIRouter()


def _format_category(c: Any) -> dict[str, Any]:
    return {
        "id": c.id,
        "trip_id": c.trip_id,
        "name": c.name,
        "allocated_amount": float(c.allocated_amount),
        "color": c.color,
        "created_at": c.created_at.isoformat() if c.created_at else "",
    }


@router.put(
    "/{trip_id}/budget",
    response_model=dict[str, Any],
    summary="Set trip total budget",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def set_budget(
    trip_id: str,
    body: SetBudgetRequest,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BudgetService(db)
    trip = await svc.set_trip_budget(trip_id, body.total)
    await db.commit()
    return {"trip_id": trip_id, "total_budget": (trip.budget_minor or 0) / 100.0}


@router.post(
    "/{trip_id}/budget/categories",
    response_model=BudgetCategoryResponse,
    status_code=201,
    summary="Create a budget category",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def create_budget_category(
    trip_id: str,
    body: BudgetCategoryCreateRequest,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BudgetService(db)
    cat = await svc.create_category(
        trip_id, body.name, body.allocated_amount, body.color
    )
    await db.commit()
    return _format_category(cat)


@router.get(
    "/{trip_id}/budget/categories",
    response_model=list[BudgetCategoryResponse],
    summary="List budget categories",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_budget_categories(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BudgetService(db)
    cats = await svc.list_categories(trip_id)
    return [_format_category(c) for c in cats]


@router.patch(
    "/{trip_id}/budget/categories/{category_id}",
    response_model=BudgetCategoryResponse,
    summary="Update a budget category",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def update_budget_category(
    trip_id: str,
    category_id: str,
    body: BudgetCategoryUpdateRequest,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BudgetService(db)
    cat = await svc.update_category(
        category_id, body.name, body.allocated_amount, body.color
    )
    await db.commit()
    return _format_category(cat)


@router.delete(
    "/{trip_id}/budget/categories/{category_id}",
    status_code=204,
    response_model=None,
    summary="Delete a budget category",
    dependencies=[Depends(require_role(MemberRole.OWNER))],
)
async def delete_budget_category(
    trip_id: str,
    category_id: str,
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = BudgetService(db)
    await svc.delete_category(category_id)
    await db.commit()
    return Response(status_code=204)


@router.get(
    "/{trip_id}/budget/summary",
    response_model=BudgetSummaryResponse,
    summary="Get budget summary (spent, remaining, per-member, per-category)",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_budget_summary(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BudgetService(db)
    summary = await svc.get_budget_summary(trip_id)
    return summary


@router.get(
    "/{trip_id}/budget/timeline",
    response_model=SpendingTimelineResponse,
    summary="Get spending timeline",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_spending_timeline(
    trip_id: str,
    interval: str = Query(default="day", description="day|week|month"),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BudgetService(db)
    items = await svc.get_spending_timeline(trip_id, interval=interval)
    return {"trip_id": trip_id, "interval": interval, "items": items}