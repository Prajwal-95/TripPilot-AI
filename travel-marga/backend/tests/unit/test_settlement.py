"""Unit tests for SettlementService (PRD section 9).

Invariants & Scenarios tested:
- Zero balances (everyone is square / no expenses) -> no transfers
- Single payer equal split (1 pays for all N) -> N-1 transfers to payer
- Uneven splits (custom shares per user) -> exact minor-unit transfers
- Remainder cents (rounding splits) -> invariant holds, exact balancing
- Many members (scale to 10+ members) -> sum of balances == 0 invariant
- Determinism (same input produces identical transfers list across calls)
- Sum-of-balances-equals-zero invariant across all test cases
"""

from __future__ import annotations

from datetime import date

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.expense_splits import ExpenseSplit
from app.models.expenses import Expense
from app.models.trips import Trip
from app.models.users import User
from app.services.settlement_service import SettlementService


@pytest.fixture
async def sample_trip(session: AsyncSession) -> Trip:
    owner = User(email="owner@settle.com", display_name="Owner", password_hash="hash")
    session.add(owner)
    await session.flush()

    trip = Trip(
        owner_id=owner.id,
        title="Settlement Test Trip",
        destination="Paris",
        start_date=date(2026, 6, 1),
        end_date=date(2026, 6, 10),
    )
    session.add(trip)
    await session.flush()
    return trip


@pytest.mark.asyncio
async def test_settlement_zero_balances(session: AsyncSession, sample_trip: Trip):
    """Zero balances / no expenses -> no net balances, no transfers."""
    svc = SettlementService(session)
    result = await svc.compute(sample_trip.id)

    assert result["trip_id"] == sample_trip.id
    assert result["net_balances"] == {}
    assert result["transfers"] == []
    # Invariant: sum of balances == 0
    assert sum(result["net_balances"].values()) == 0


@pytest.mark.asyncio
async def test_settlement_single_payer_equal_split(session: AsyncSession, sample_trip: Trip):
    """User A pays 3000 minor units ($30.00) split equally between A, B, C (1000 each).
    Net: A is owed +2000, B owes -1000, C owes -1000.
    """
    users = []
    for name in ["A", "B", "C"]:
        u = User(email=f"{name.lower()}@settle.com", display_name=name, password_hash="hash")
        session.add(u)
        users.append(u)
    await session.flush()
    u_a, u_b, u_c = users

    expense = Expense(
        trip_id=sample_trip.id,
        paid_by_user_id=u_a.id,
        description="Dinner",
        amount_minor=3000,
        spent_on=date(2026, 6, 2),
    )
    session.add(expense)
    await session.flush()

    for u in [u_a, u_b, u_c]:
        session.add(ExpenseSplit(expense_id=expense.id, user_id=u.id, share_minor=1000))
    await session.flush()

    svc = SettlementService(session)
    res = await svc.compute(sample_trip.id)

    balances = res["net_balances"]
    assert balances[u_a.id] == 2000
    assert balances[u_b.id] == -1000
    assert balances[u_c.id] == -1000

    # Sum of balances invariant
    assert sum(balances.values()) == 0

    # Two equal transfers settle the two -1000 debtors back to the payer.
    transfers = res["transfers"]
    assert len(transfers) == 2
    for t in transfers:
        assert t["to_user_id"] == u_a.id
        assert t["amount_minor"] == 1000


@pytest.mark.asyncio
async def test_settlement_uneven_splits(session: AsyncSession, sample_trip: Trip):
    """User A pays 10000. Splits: A=2000, B=5000, C=3000.
    Net: A paid 10000, owes 2000 -> +8000; B owes 5000; C owes 3000.
    Transfers: B->A 5000, C->A 3000 (2 transfers).
    """
    users = []
    for name in ["A", "B", "C"]:
        u = User(email=f"uneven_{name.lower()}@settle.com", display_name=name, password_hash="hash")
        session.add(u)
        users.append(u)
    await session.flush()
    u_a, u_b, u_c = users

    expense = Expense(
        trip_id=sample_trip.id,
        paid_by_user_id=u_a.id,
        description="Hotel",
        amount_minor=10000,
        spent_on=date(2026, 6, 3),
    )
    session.add(expense)
    await session.flush()

    session.add(ExpenseSplit(expense_id=expense.id, user_id=u_a.id, share_minor=2000))
    session.add(ExpenseSplit(expense_id=expense.id, user_id=u_b.id, share_minor=5000))
    session.add(ExpenseSplit(expense_id=expense.id, user_id=u_c.id, share_minor=3000))
    await session.flush()

    svc = SettlementService(session)
    res = await svc.compute(sample_trip.id)

    balances = res["net_balances"]
    assert balances[u_a.id] == 8000
    assert balances[u_b.id] == -5000
    assert balances[u_c.id] == -3000
    assert sum(balances.values()) == 0

    # The greedy algorithm pays each debtor to creditors, so the total paid
    # back to A must equal 8000 across transfers.
    total_back_to_a = sum(
        t["amount_minor"] for t in res["transfers"] if t["to_user_id"] == u_a.id
    )
    assert total_back_to_a == 8000


@pytest.mark.asyncio
async def test_settlement_remainder_cents(session: AsyncSession, sample_trip: Trip):
    """$10.00 split 3 ways with remainder cents: 334 + 333 + 333 = 1000.

    The payer (A) keeps the +1 remainder.  Sums of balances must be zero
    and transfers must settle every non-zero balance exactly.
    """
    users = []
    for name in ["A", "B", "C"]:
        u = User(email=f"rem_{name.lower()}@settle.com", display_name=name, password_hash="hash")
        session.add(u)
        users.append(u)
    await session.flush()
    u_a, u_b, u_c = users

    expense = Expense(
        trip_id=sample_trip.id,
        paid_by_user_id=u_a.id,
        description="Taxi",
        amount_minor=1000,
        spent_on=date(2026, 6, 4),
    )
    session.add(expense)
    await session.flush()

    # 1000 / 3 = 333.33; remainder (1) assigned to payer A.
    session.add(ExpenseSplit(expense_id=expense.id, user_id=u_a.id, share_minor=334))
    session.add(ExpenseSplit(expense_id=expense.id, user_id=u_b.id, share_minor=333))
    session.add(ExpenseSplit(expense_id=expense.id, user_id=u_c.id, share_minor=333))
    await session.flush()

    svc = SettlementService(session)
    res = await svc.compute(sample_trip.id)

    balances = res["net_balances"]
    # A paid 1000, owes 334 -> +666. B owes 333. C owes 333.
    assert balances[u_a.id] == 666
    assert balances[u_b.id] == -333
    assert balances[u_c.id] == -333
    assert sum(balances.values()) == 0

    # Every transfer is positive and integer minor units.
    for t in res["transfers"]:
        assert t["amount_minor"] > 0
        assert isinstance(t["amount_minor"], int)


@pytest.mark.asyncio
async def test_settlement_many_members(session: AsyncSession, sample_trip: Trip):
    """10 members. Member 0 pays 10000 split equally (1000 each).

    Payer nets +9000, each of the other 9 owes -1000.  Invariant holds and
    every non-zero balance is fully settled by the transfers.
    """
    users = []
    for i in range(10):
        u = User(email=f"m{i}@settle.com", display_name=f"M{i}", password_hash="hash")
        session.add(u)
        users.append(u)
    await session.flush()

    payer = users[0]
    expense = Expense(
        trip_id=sample_trip.id,
        paid_by_user_id=payer.id,
        description="Big Feast",
        amount_minor=10000,
        spent_on=date(2026, 6, 5),
    )
    session.add(expense)
    await session.flush()

    for u in users:
        session.add(ExpenseSplit(expense_id=expense.id, user_id=u.id, share_minor=1000))
    await session.flush()

    svc = SettlementService(session)
    res = await svc.compute(sample_trip.id)

    balances = res["net_balances"]
    assert balances[payer.id] == 9000
    for u in users[1:]:
        assert balances[u.id] == -1000

    assert sum(balances.values()) == 0

    # All transfers go to the single creditor (payer).
    total_back = sum(t["amount_minor"] for t in res["transfers"])
    assert total_back == 9000
    for t in res["transfers"]:
        assert t["to_user_id"] == payer.id


@pytest.mark.asyncio
async def test_settlement_deterministic(session: AsyncSession, sample_trip: Trip):
    """Computing the same trip twice must produce byte-identical balances
    and transfers (no reliance on dict ordering / randomisation)."""
    users = []
    for i in range(6):
        u = User(email=f"det{i}@settle.com", display_name=f"D{i}", password_hash="hash")
        session.add(u)
        users.append(u)
    await session.flush()

    payer = users[0]
    expense = Expense(
        trip_id=sample_trip.id,
        paid_by_user_id=payer.id,
        description="Lunch",
        amount_minor=6000,
        spent_on=date(2026, 6, 6),
    )
    session.add(expense)
    await session.flush()
    for u in users:
        session.add(ExpenseSplit(expense_id=expense.id, user_id=u.id, share_minor=1000))
    await session.flush()

    svc = SettlementService(session)
    r1 = await svc.compute(sample_trip.id)
    r2 = await svc.compute(sample_trip.id)
    r3 = await svc.compute(sample_trip.id)

    assert r1["net_balances"] == r2["net_balances"] == r3["net_balances"]
    assert r1["transfers"] == r2["transfers"] == r3["transfers"]
    assert sum(r1["net_balances"].values()) == 0
    # Payer paid 6000 for 6x1000 -> net +5000.
    assert r1["net_balances"][payer.id] == 5000
