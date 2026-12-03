"""Settlement service: compute net balances and minimal transfers."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.expense_splits import ExpenseSplit
from app.models.expenses import Expense


class SettlementService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def compute(self, trip_id: str) -> dict[str, Any]:
        expenses_result = await self.session.execute(
            select(Expense).where(
                Expense.trip_id == trip_id,
                Expense.deleted_at.is_(None),
            )
        )
        expenses = list(expenses_result.scalars().all())

        # Net balance per user (positive = owed to them)
        balances: dict[str, int] = {}
        for e in expenses:
            paid_by = e.paid_by_user_id
            balances[paid_by] = balances.get(paid_by, 0) + e.amount_minor

            splits_result = await self.session.execute(
                select(ExpenseSplit).where(ExpenseSplit.expense_id == e.id)
            )
            for s in splits_result.scalars().all():
                balances[s.user_id] = balances.get(s.user_id, 0) - s.share_minor

        # Remove zero balances
        balances = {uid: bal for uid, bal in balances.items() if bal != 0}

        transfers = self._minimize_transfers(balances)
        return {
            "trip_id": trip_id,
            "net_balances": balances,
            "transfers": transfers,
            "settled_at": datetime.now(UTC).isoformat(),
        }

    @staticmethod
    def generate_upi_uri(upi_id: str, payee_name: str, amount_minor: int, note: str = "") -> str:
        """Generate a UPI payment deep link URI (e.g. PhonePe, GPay, Paytm)."""
        amount_major = f"{amount_minor / 100:.2f}"
        return f"upi://pay?pa={upi_id}&pn={payee_name}&am={amount_major}&cu=INR&tn={note}"

    @staticmethod
    def _minimize_transfers(balances: dict[str, int]) -> list[dict[str, Any]]:
        """Greedy minimal-payment settlement."""
        creditors = [(uid, bal) for uid, bal in balances.items() if bal > 0]
        debtors = [(uid, -bal) for uid, bal in balances.items() if bal < 0]

        transfers: list[dict[str, Any]] = []
        i = j = 0
        while i < len(creditors) and j < len(debtors):
            cid, c_bal = creditors[i]
            did, d_bal = debtors[j]
            amount = min(c_bal, d_bal)
            transfers.append(
                {
                    "from_user_id": did,
                    "to_user_id": cid,
                    "amount_minor": amount,
                }
            )
            creditors[i] = (cid, c_bal - amount)
            debtors[j] = (did, d_bal - amount)
            if creditors[i][1] == 0:
                i += 1
            if debtors[j][1] == 0:
                j += 1
        return transfers
