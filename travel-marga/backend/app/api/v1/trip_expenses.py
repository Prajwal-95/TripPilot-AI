"""Splitwise-style group expense splitter & budget tracker routes.

Mounted under ``/api/v1/trips`` so the effective paths are::

    GET    /api/v1/trips/{trip_id}/split                # summary + balances + who-owes-whom
    POST   /api/v1/trips/{trip_id}/split                # log a shared expense
    POST   /api/v1/trips/{trip_id}/split/settle         # record a payback/settlement
    DELETE /api/v1/trips/{trip_id}/split/{expense_id}   # delete (payer or owner only)

Every route is gated by ``require_role("member")`` — non-members get ``404`` and
viewers get ``403``.  This is intentionally separate from the legacy
``/expenses`` subsystem.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, require_role
from app.core.database import get_db
from app.core.errors import ForbiddenError, NotFoundError
from app.core.logging import get_logger
from app.models.trips import Trip
from app.schemas.trip_expense import (
    ExpenseCreateRequest,
    ExpenseOut,
    SettlementRequest,
    TripExpenseSummary,
)
from app.services.member_service import MemberService
from app.services.trip_expense_service import TripExpenseService

router = APIRouter()

logger = get_logger(__name__)


async def _member_ids(db: AsyncSession, trip_id: str) -> list[str]:
    """Owner + every accepted member's user_id (de-duplicated, owner first)."""
    ids: list[str] = []
    trip = await db.get(Trip, trip_id)
    if trip is not None and trip.owner_id:
        ids.append(trip.owner_id)
    members = await MemberService(db).list_members(trip_id)
    for m in members:
        if m.user_id not in ids:
            ids.append(m.user_id)
    return ids


@router.get(
    "/{trip_id}/split",
    response_model=TripExpenseSummary,
    summary="Expense summary: totals, balances, and who-owes-whom",
)
async def get_expense_summary(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = TripExpenseService(db)
    member_ids = await _member_ids(db, trip_id)
    try:
        return await svc.compute_summary(trip_id, member_ids)
    except SQLAlchemyError as exc:  # patch_expenses.sql not applied yet
        await db.rollback()
        logger.warning(
            "expense summary skipped trip_id=%s error=%s", trip_id, exc
        )
        return TripExpenseSummary(
            trip_id=trip_id,
            currency="INR",
            total_spend=0.0,
            category_breakdown={},
            member_balances=[],
            settlements=[],
            expenses=[],
        )


@router.post(
    "/{trip_id}/split",
    response_model=ExpenseOut,
    status_code=status.HTTP_201_CREATED,
    summary="Log a new shared expense",
)
async def create_expense(
    trip_id: str,
    body: ExpenseCreateRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = TripExpenseService(db)
    member_ids = await _member_ids(db, trip_id)

    paid_by_id = body.paid_by_id or member["user_id"]
    if paid_by_id not in member_ids:
        raise ForbiddenError("Payer must be a trip member")

    # Resolve display names for the payer and every participant up-front so
    # stored split rows carry human names (not raw ids).
    name_ids = {paid_by_id, *body.participant_ids, *(s.user_id for s in body.splits)}
    name_map = await svc._resolve_names(name_ids)
    paid_by_name = name_map.get(paid_by_id) or paid_by_id

    custom_splits = [(s.user_id, s.share_amount) for s in body.splits]

    expense = await svc.add_expense(
        trip_id,
        title=body.title,
        amount=body.amount,
        currency=body.currency,
        category=body.category,
        paid_by_id=paid_by_id,
        paid_by_name=paid_by_name,
        split_type=body.split_type,
        participant_ids=body.participant_ids,
        custom_splits=custom_splits,
        notes=body.notes,
        member_ids=member_ids,
        name_map=name_map,
    )
    await db.commit()
    return await svc._serialize(expense)


@router.post(
    "/{trip_id}/split/settle",
    response_model=ExpenseOut,
    status_code=status.HTTP_201_CREATED,
    summary="Record a settlement (payback) between two members",
)
async def record_settlement(
    trip_id: str,
    body: SettlementRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = TripExpenseService(db)
    member_ids = await _member_ids(db, trip_id)

    from_name = await svc.display_name(body.from_user_id)
    to_name = await svc.display_name(body.to_user_id)

    expense = await svc.add_settlement(
        trip_id,
        from_user_id=body.from_user_id,
        from_name=from_name,
        to_user_id=body.to_user_id,
        to_name=to_name,
        amount=body.amount,
        currency=body.currency,
        notes=body.notes,
        member_ids=member_ids,
    )
    await db.commit()
    return await svc._serialize(expense)


@router.delete(
    "/{trip_id}/split/{expense_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete an expense (the payer or the trip owner only)",
)
async def delete_expense(
    trip_id: str,
    expense_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = TripExpenseService(db)
    expense = await svc.get(expense_id)
    if expense.trip_id != trip_id:
        raise NotFoundError("Expense not found in this trip")

    is_owner = member.get("role") == "owner"
    is_payer = expense.paid_by_id == member["user_id"]
    if not (is_owner or is_payer):
        raise ForbiddenError("Only the payer or the trip owner can delete an expense")

    await svc.delete_expense(expense)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)