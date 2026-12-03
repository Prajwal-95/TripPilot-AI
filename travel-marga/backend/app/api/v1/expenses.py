"""Expense & Settlement API endpoints: /api/v1/trips/{trip_id}/expenses/*"""

from __future__ import annotations

from datetime import date as _date
from typing import Any

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.expense import (
    AddExpenseRequest,
    ExpenseResponse,
    ExpenseSplitItem,
    SettleResponse,
    SettlementTransfer,
)
from app.services.expense_service import ExpenseService
from app.services.settlement_service import SettlementService

router = APIRouter()


def _format_expense(e: Any, splits: list[Any] | None = None) -> dict[str, Any]:
    return {
        "id": e.id,
        "trip_id": e.trip_id,
        "paid_by_user_id": e.paid_by_user_id,
        "description": e.description,
        "amount_minor": e.amount_minor,
        "currency": e.currency,
        "category": e.category,
        "spent_on": e.spent_on.isoformat() if hasattr(e.spent_on, "isoformat") else str(e.spent_on),
        "version": e.version,
        "created_at": e.created_at.isoformat() if e.created_at else "",
        "updated_at": e.updated_at.isoformat() if e.updated_at else "",
        "splits": [
            {"user_id": s.user_id, "share_minor": s.share_minor}
            for s in (splits or [])
        ],
    }


@router.post(
    "/{trip_id}/expenses",
    response_model=dict[str, Any],
    status_code=201,
    summary="Add an expense to a trip",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def add_expense(
    trip_id: str,
    body: AddExpenseRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ExpenseService(db)

    payload = body.model_dump(exclude={"splits"})
    # Parse spent_on string to date
    if isinstance(payload.get("spent_on"), str):
        payload["spent_on"] = _date.fromisoformat(payload["spent_on"])
    # Default paid_by to current user if not specified
    if not payload.get("paid_by_user_id"):
        payload["paid_by_user_id"] = user.id

    expense = await svc.add(trip_id, payload)

    # Add splits
    splits_data = body.splits
    if splits_data:
        for split in splits_data:
            await svc.add_split(expense.id, split.user_id, split.share_minor)
    else:
        # Equal split among all members who should share
        from app.services.member_service import MemberService

        member_svc = MemberService(db)
        members = await member_svc.list_members(trip_id)
        n = len(members)
        if n > 0:
            per_person = expense.amount_minor // n
            remainder = expense.amount_minor % n
            for i, m in enumerate(members):
                share = per_person + (1 if i < remainder else 0)
                await svc.add_split(expense.id, m.user_id, share)

    await db.commit()
    all_splits = await svc.get_splits(expense.id)
    return _format_expense(expense, all_splits)


@router.get(
    "/{trip_id}/expenses",
    response_model=list[dict[str, Any]],
    summary="List all expenses for a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_expenses(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ExpenseService(db)
    expenses = await svc.list_expenses(trip_id)
    results = []
    for e in expenses:
        splits = await svc.get_splits(e.id)
        results.append(_format_expense(e, splits))
    return results


@router.delete(
    "/{trip_id}/expenses/{expense_id}",
    status_code=204,
    response_model=None,
    summary="Soft-delete an expense",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def delete_expense(
    trip_id: str,
    expense_id: str,
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = ExpenseService(db)
    expense = await svc.get(expense_id)
    if expense.trip_id != trip_id:
        from app.core.errors import NotFoundError

        raise NotFoundError("Expense not found in this trip")
    await svc.soft_delete(expense)
    await db.commit()
    return Response(status_code=204)


@router.get(
    "/{trip_id}/settlement",
    response_model=SettleResponse,
    summary="Compute settlement (who owes whom)",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def compute_settlement(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = SettlementService(db)
    result = await svc.compute(trip_id)
    return result