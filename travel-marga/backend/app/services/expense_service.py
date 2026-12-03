"""Expense service: create, soft-delete, list."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.expense_splits import ExpenseSplit
from app.models.expenses import Expense


class ExpenseService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, trip_id: str, payload: dict[str, Any]) -> Expense:
        expense = Expense(trip_id=trip_id, **payload)
        self.session.add(expense)
        await self.session.flush()
        await self.session.refresh(expense)
        return expense

    async def get(self, expense_id: str) -> Expense:
        expense = await self.session.get(Expense, expense_id)
        if not expense or expense.is_deleted:
            raise NotFoundError("Expense not found")
        return expense

    async def soft_delete(self, expense: Expense) -> None:
        expense.deleted_at = datetime.now(UTC)
        await self.session.flush()

    async def list_expenses(self, trip_id: str) -> list[Expense]:
        stmt = select(Expense).where(
            Expense.trip_id == trip_id,
            Expense.deleted_at.is_(None),
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_splits(self, expense_id: str) -> list[ExpenseSplit]:
        stmt = select(ExpenseSplit).where(ExpenseSplit.expense_id == expense_id)
        return list((await self.session.execute(stmt)).scalars().all())

    async def add_split(self, expense_id: str, user_id: str, share_minor: int) -> ExpenseSplit:
        split = ExpenseSplit(expense_id=expense_id, user_id=user_id, share_minor=share_minor)
        self.session.add(split)
        await self.session.flush()
        await self.session.refresh(split)
        return split
