"""Splitwise-style trip expense service.

Computes per-member balances and a *minimal* set of settlement transfers with a
greedy debtor-to-creditor matching algorithm.  All money is handled as
``Decimal`` (2 dp) and persisted in fixed ``NUMERIC(12, 2)`` columns.

A *settlement* is modelled as a regular expense with ``is_settlement=True``:
the debtor is recorded as ``paid_by`` and the creditor receives a matching
split.  This makes balance computation uniform (paid − owed) while keeping the
settlement out of the "total trip spend" / category totals.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationError
from app.models.expense_splits import ExpenseSplit  # noqa: F401  (legacy, unused)
from app.models.trip_expense_splits import TripExpenseSplit
from app.models.trip_expenses import TripExpense
from app.models.users import User

_CENT = Decimal("0.01")


def _money(value: Decimal | float | int | str) -> Decimal:
    """Quantise any numeric-like value to 2 decimal places."""
    return Decimal(str(value)).quantize(_CENT, rounding=ROUND_HALF_UP)


class TripExpenseService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ------------------------------------------------------------------ #
    # Lookups
    # ------------------------------------------------------------------ #
    async def list_expenses(self, trip_id: str) -> list[TripExpense]:
        result = await self.session.execute(
            select(TripExpense)
            .where(TripExpense.trip_id == trip_id)
            .order_by(TripExpense.created_at.asc())
        )
        return list(result.scalars().all())

    async def get(self, expense_id: str) -> TripExpense:
        expense = await self.session.get(TripExpense, expense_id)
        if expense is None:
            raise NotFoundError("Expense not found")
        return expense

    async def get_splits(self, expense_id: str) -> list[TripExpenseSplit]:
        result = await self.session.execute(
            select(TripExpenseSplit).where(TripExpenseSplit.expense_id == expense_id)
        )
        return list(result.scalars().all())

    # ------------------------------------------------------------------ #
    # Mutations
    # ------------------------------------------------------------------ #
    async def add_expense(
        self,
        trip_id: str,
        *,
        title: str,
        amount: Decimal,
        currency: str,
        category: str,
        paid_by_id: str,
        paid_by_name: str,
        split_type: str,
        participant_ids: list[str],
        custom_splits: list[tuple[str, Decimal]],
        notes: str | None,
        member_ids: list[str],
        name_map: dict[str, str] | None = None,
    ) -> TripExpense:
        """Create an expense and its splits.

        Equal splits distribute the remainder (paise/cents) across the first
        participants so the shares always sum to the exact amount.
        """
        name_map = name_map or {}
        amount = _money(amount)
        if amount <= 0:
            raise ValidationError("Amount must be greater than zero")

        member_set = set(member_ids)

        shares: list[tuple[str, Decimal]] = []
        if split_type == "custom":
            if not custom_splits:
                raise ValidationError("Custom split requires at least one share")
            shares = [(uid, _money(amt)) for uid, amt in custom_splits]
            for uid, amt in shares:
                if uid not in member_set:
                    raise ValidationError(f"Unknown participant: {uid}")
                if amt < 0:
                    raise ValidationError("Shares cannot be negative")
            if abs(sum((a for _, a in shares), Decimal("0")) - amount) > _CENT:
                raise ValidationError("Custom shares must sum to the amount")
        else:
            participants = list(dict.fromkeys(participant_ids)) or list(member_ids)
            participants = [uid for uid in participants if uid in member_set] or list(member_ids)
            if not participants:
                raise ValidationError("No participants available to split between")
            total_minor = int((amount * 100).to_integral_value(rounding=ROUND_HALF_UP))
            n = len(participants)
            per_person = total_minor // n
            remainder = total_minor % n
            shares = []
            for i, uid in enumerate(participants):
                minor = per_person + (1 if i < remainder else 0)
                shares.append((uid, Decimal(minor) / Decimal(100)))

        expense = TripExpense(
            trip_id=trip_id,
            paid_by_id=paid_by_id,
            paid_by_name=paid_by_name,
            title=title,
            category=category,
            amount=amount,
            currency=currency,
            split_type=split_type,
            is_settlement=False,
            notes=notes,
        )
        self.session.add(expense)
        await self.session.flush()

        for uid, amt in shares:
            self.session.add(
                TripExpenseSplit(
                    expense_id=expense.id,
                    user_id=uid,
                    user_name=name_map.get(uid) or (paid_by_name if uid == paid_by_id else uid),
                    share_amount=amt,
                )
            )
        await self.session.flush()
        return expense

    async def add_settlement(
        self,
        trip_id: str,
        *,
        from_user_id: str,
        from_name: str,
        to_user_id: str,
        to_name: str,
        amount: Decimal,
        currency: str,
        notes: str | None,
        member_ids: list[str],
    ) -> TripExpense:
        amount = _money(amount)
        if amount <= 0:
            raise ValidationError("Settlement amount must be greater than zero")
        member_set = set(member_ids)
        if from_user_id not in member_set or to_user_id not in member_set:
            raise ValidationError("Both parties must be trip members")
        if from_user_id == to_user_id:
            raise ValidationError("Cannot settle to yourself")

        expense = TripExpense(
            trip_id=trip_id,
            paid_by_id=from_user_id,
            paid_by_name=from_name,
            title="Settlement",
            category="other",
            amount=amount,
            currency=currency,
            split_type="custom",
            is_settlement=True,
            notes=notes,
        )
        self.session.add(expense)
        await self.session.flush()
        self.session.add(
            TripExpenseSplit(
                expense_id=expense.id,
                user_id=to_user_id,
                user_name=to_name,
                share_amount=amount,
            )
        )
        await self.session.flush()
        return expense

    async def delete_expense(self, expense: TripExpense) -> None:
        await self.session.delete(expense)
        await self.session.flush()

    # ------------------------------------------------------------------ #
    # Balance + settlement computation
    # ------------------------------------------------------------------ #
    async def _resolve_names(self, user_ids: set[str]) -> dict[str, str]:
        names: dict[str, str] = {}
        if not user_ids:
            return names
        result = await self.session.execute(
            select(User.id, User.display_name, User.email).where(User.id.in_(list(user_ids)))
        )
        for row in result.all():
            names[row[0]] = row[1] or (row[2].split("@")[0] if row[2] else row[0])
        return names

    async def display_name(self, user_id: str) -> str:
        """Resolve a single user's display name (id/email-prefix fallback)."""
        return (await self._resolve_names({user_id})).get(user_id, user_id)

    async def compute_summary(self, trip_id: str, member_ids: list[str]) -> dict:
        expenses = await self.list_expenses(trip_id)

        paid: dict[str, Decimal] = {uid: Decimal("0") for uid in member_ids}
        owed: dict[str, Decimal] = {uid: Decimal("0") for uid in member_ids}
        category_totals: dict[str, Decimal] = {
            "stay": Decimal("0"),
            "food": Decimal("0"),
            "transport": Decimal("0"),
            "activities": Decimal("0"),
            "other": Decimal("0"),
        }
        total_spend = Decimal("0")
        currency = "INR"
        referenced: set[str] = set(member_ids)

        for expense in expenses:
            currency = expense.currency or currency
            splits = await self.get_splits(expense.id)
            if expense.is_settlement:
                # Debtor paid → their net goes up; creditor's share → net down.
                paid[expense.paid_by_id] = paid.get(expense.paid_by_id, Decimal("0")) + expense.amount
                referenced.add(expense.paid_by_id)
                for s in splits:
                    owed[s.user_id] = owed.get(s.user_id, Decimal("0")) + s.share_amount
                    referenced.add(s.user_id)
                continue

            total_spend += expense.amount
            category_totals[expense.category] = (
                category_totals.get(expense.category, Decimal("0")) + expense.amount
            )
            paid[expense.paid_by_id] = paid.get(expense.paid_by_id, Decimal("0")) + expense.amount
            referenced.add(expense.paid_by_id)
            for s in splits:
                owed[s.user_id] = owed.get(s.user_id, Decimal("0")) + s.share_amount
                referenced.add(s.user_id)

        names = await self._resolve_names(referenced)
        for uid in referenced:
            paid.setdefault(uid, Decimal("0"))
            owed.setdefault(uid, Decimal("0"))

        balances = []
        net: dict[str, Decimal] = {}
        for uid in referenced:
            p = _money(paid.get(uid, Decimal("0")))
            o = _money(owed.get(uid, Decimal("0")))
            n = _money(p - o)
            net[uid] = n
            balances.append(
                {
                    "user_id": uid,
                    "user_name": names.get(uid, uid),
                    "paid": float(p),
                    "owed": float(o),
                    "net": float(n),
                }
            )

        transfers = self._minimize_transfers(net, names, currency)

        return {
            "trip_id": trip_id,
            "currency": currency,
            "total_spend": float(_money(total_spend)),
            "category_breakdown": {k: float(_money(v)) for k, v in category_totals.items()},
            "member_balances": balances,
            "settlements": transfers,
            "expenses": [await self._serialize(e) for e in expenses],
        }

    @staticmethod
    def _minimize_transfers(
        net: dict[str, Decimal], names: dict[str, str], currency: str
    ) -> list[dict]:
        """Greedy debtor→creditor matching → minimal settlement transfers."""
        creditors = sorted(
            ((uid, bal) for uid, bal in net.items() if bal > 0),
            key=lambda kv: kv[1],
            reverse=True,
        )
        debtors = sorted(
            ((uid, -bal) for uid, bal in net.items() if bal < 0),
            key=lambda kv: kv[1],
            reverse=True,
        )

        transfers: list[dict] = []
        i = j = 0
        while i < len(creditors) and j < len(debtors):
            cid, c_bal = creditors[i]
            did, d_bal = debtors[j]
            amount = min(c_bal, d_bal)
            if amount > 0:
                transfers.append(
                    {
                        "from_user_id": did,
                        "from_name": names.get(did, did),
                        "to_user_id": cid,
                        "to_name": names.get(cid, cid),
                        "amount": float(_money(amount)),
                        "currency": currency,
                    }
                )
            creditors[i] = (cid, c_bal - amount)
            debtors[j] = (did, d_bal - amount)
            if creditors[i][1] <= 0:
                i += 1
            if debtors[j][1] <= 0:
                j += 1
        return transfers

    async def _serialize(self, expense: TripExpense) -> dict:
        splits = await self.get_splits(expense.id)
        return {
            "id": expense.id,
            "trip_id": expense.trip_id,
            "paid_by_id": expense.paid_by_id,
            "paid_by_name": expense.paid_by_name,
            "title": expense.title,
            "category": expense.category,
            "amount": float(_money(expense.amount)),
            "currency": expense.currency,
            "split_type": expense.split_type,
            "is_settlement": expense.is_settlement,
            "notes": expense.notes,
            "created_at": expense.created_at.isoformat() if expense.created_at else "",
            "splits": [
                {
                    "user_id": s.user_id,
                    "user_name": s.user_name,
                    "share_amount": float(_money(s.share_amount)),
                }
                for s in splits
            ],
        }