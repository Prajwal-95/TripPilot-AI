"""Budget & enhanced expense service."""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.budget_category import BudgetCategory
from app.models.expenses import Expense
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip


class BudgetService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _ensure_member(self, trip_id: str, user_id: str) -> TripMember:
        result = await self.session.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user_id,
            )
        )
        member = result.scalar_one_or_none()
        if member is None:
            raise NotFoundError("Trip not found")
        return member

    async def _ensure_owner(self, trip_id: str, user_id: str) -> TripMember:
        member = await self._ensure_member(trip_id, user_id)
        if member.role != MemberRole.OWNER:
            raise NotFoundError("Trip not found")
        return member

    async def set_trip_budget(self, trip_id: str, total: float) -> Trip:
        trip = await self.session.get(Trip, trip_id)
        if trip is None:
            raise NotFoundError("Trip not found")
        trip.budget_minor = int(round(total * 100))
        trip.updated_at = datetime.now(UTC)
        await self.session.flush()
        await self.session.refresh(trip)
        return trip

    async def create_category(
        self, trip_id: str, name: str, allocated_amount: float, color: str | None = None
    ) -> BudgetCategory:
        cat = BudgetCategory(
            trip_id=trip_id, name=name,
            allocated_amount=Decimal(str(allocated_amount)), color=color,
        )
        self.session.add(cat)
        await self.session.flush()
        await self.session.refresh(cat)
        return cat

    async def list_categories(self, trip_id: str) -> list[BudgetCategory]:
        result = await self.session.execute(
            select(BudgetCategory).where(BudgetCategory.trip_id == trip_id)
        )
        return list(result.scalars().all())

    async def update_category(
        self, category_id: str, name: str | None = None,
        allocated_amount: float | None = None, color: str | None = None
    ) -> BudgetCategory:
        cat = await self.session.get(BudgetCategory, category_id)
        if cat is None:
            raise NotFoundError("Category not found")
        if name is not None:
            cat.name = name
        if allocated_amount is not None:
            cat.allocated_amount = Decimal(str(allocated_amount))
        if color is not None:
            cat.color = color
        await self.session.flush()
        await self.session.refresh(cat)
        return cat

    async def delete_category(self, category_id: str) -> None:
        cat = await self.session.get(BudgetCategory, category_id)
        if cat is None:
            raise NotFoundError("Category not found")
        await self.session.delete(cat)
        await self.session.flush()

    async def get_budget_summary(self, trip_id: str) -> dict:
        trip = await self.session.get(Trip, trip_id)
        if trip is None:
            raise NotFoundError("Trip not found")
        total_budget = (trip.budget_minor or 0) / 100.0
        spent_stmt = (
            select(func.coalesce(func.sum(Expense.amount_minor), 0))
            .where(Expense.trip_id == trip_id, Expense.deleted_at.is_(None))
        )
        total_spent = int((await self.session.execute(spent_stmt)).scalar() or 0) / 100.0
        cats = await self.list_categories(trip_id)
        cat_breakdown = []
        for c in cats:
            spent_cat_stmt = (
                select(func.coalesce(func.sum(Expense.amount_minor), 0))
                .where(
                    Expense.trip_id == trip_id,
                    Expense.category == c.name,
                    Expense.deleted_at.is_(None),
                )
            )
            spent_cat = int((await self.session.execute(spent_cat_stmt)).scalar() or 0) / 100.0
            cat_breakdown.append({
                "category_id": c.id, "name": c.name,
                "allocated": float(c.allocated_amount), "spent": spent_cat, "color": c.color,
            })
        member_stmt = (
            select(Expense.paid_by_user_id, func.coalesce(func.sum(Expense.amount_minor), 0))
            .where(Expense.trip_id == trip_id, Expense.deleted_at.is_(None))
            .group_by(Expense.paid_by_user_id)
        )
        per_member = {}
        for uid, amt in (await self.session.execute(member_stmt)).all():
            per_member[uid] = int(amt or 0) / 100.0
        return {
            "trip_id": trip_id, "total_budget": total_budget,
            "total_spent": total_spent, "remaining": total_budget - total_spent,
            "categories": cat_breakdown, "per_member": per_member,
        }

    async def get_spending_timeline(self, trip_id: str, interval: str = "day") -> list[dict]:
        result = await self.session.execute(
            select(Expense).where(
                Expense.trip_id == trip_id, Expense.deleted_at.is_(None)
            )
        )
        expenses = list(result.scalars().all())
        buckets: dict[str, float] = {}
        for e in expenses:
            if e.spent_on is None:
                continue
            if interval == "day":
                key = e.spent_on.isoformat()
            elif interval == "week":
                iso = e.spent_on.isocalendar()
                key = f"{iso.year}-W{iso.week:02d}"
            elif interval == "month":
                key = f"{e.spent_on.year}-{e.spent_on.month:02d}"
            else:
                key = e.spent_on.isoformat()
            amt = (e.amount_minor or 0) / 100.0
            buckets[key] = buckets.get(key, 0.0) + amt
        return [{"date": k, "amount": v} for k, v in sorted(buckets.items())]