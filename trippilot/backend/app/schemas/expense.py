"""Expense + settlement schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class ExpenseSplitItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: str
    share_minor: int


class AddExpenseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str
    amount_minor: int
    currency: str = "USD"
    paid_by_user_id: str | None = None
    category: str = "other"
    spent_on: str
    splits: list[ExpenseSplitItem] = Field(default_factory=list)


class ExpenseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    paid_by_user_id: str
    description: str
    amount_minor: int
    currency: str
    category: str
    spent_on: str
    version: int
    created_at: str
    updated_at: str


class SettlementTransfer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    from_user_id: str
    to_user_id: str
    amount_minor: int


class SettleResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trip_id: str
    net_balances: dict[str, int]
    transfers: list[SettlementTransfer] = Field(default_factory=list)
    settled_at: str
