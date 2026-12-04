"""Pydantic schemas for the Splitwise-style trip expense splitter."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Category = Literal["stay", "food", "transport", "activities", "other"]
SplitType = Literal["equal", "custom"]


class SplitInput(BaseModel):
    """A single custom share supplied by the client."""

    model_config = ConfigDict(extra="forbid")

    user_id: str
    share_amount: float = Field(ge=0)


class ExpenseCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=255)
    amount: float = Field(gt=0)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    category: Category = "other"
    paid_by_id: str | None = None
    split_type: SplitType = "equal"
    participant_ids: list[str] = Field(default_factory=list)
    splits: list[SplitInput] = Field(default_factory=list)
    notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def _check_custom_shares(self) -> "ExpenseCreateRequest":
        """Custom splits must add up to the expense amount (within 0.01)."""
        if self.split_type == "custom":
            if not self.splits:
                raise ValueError("Custom split requires at least one share")
            total = round(sum(s.share_amount for s in self.splits), 2)
            if abs(total - round(self.amount, 2)) > 0.01:
                raise ValueError(
                    f"Custom shares ({total}) must sum to the amount "
                    f"({round(self.amount, 2)})"
                )
        return self


class SettlementRequest(BaseModel):
    """Record a payback from one member to another."""

    model_config = ConfigDict(extra="forbid")

    from_user_id: str
    to_user_id: str
    amount: float = Field(gt=0)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    notes: str | None = Field(default=None, max_length=2000)


class ExpenseSplitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: str
    user_name: str
    share_amount: float


class ExpenseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    paid_by_id: str
    paid_by_name: str
    title: str
    category: str
    amount: float
    currency: str
    split_type: str
    is_settlement: bool
    notes: str | None = None
    created_at: str
    splits: list[ExpenseSplitOut] = Field(default_factory=list)


class MemberBalance(BaseModel):
    user_id: str
    user_name: str
    paid: float
    owed: float
    net: float


class SettlementSuggestion(BaseModel):
    from_user_id: str
    from_name: str
    to_user_id: str
    to_name: str
    amount: float
    currency: str


class TripExpenseSummary(BaseModel):
    trip_id: str
    currency: str
    total_spend: float
    category_breakdown: dict[str, float]
    member_balances: list[MemberBalance]
    settlements: list[SettlementSuggestion]
    expenses: list[ExpenseOut]