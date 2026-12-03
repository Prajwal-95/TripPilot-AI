"""Budget & enhanced expense schemas."""

from __future__ import annotations

from datetime import date
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class SetBudgetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total: float = Field(ge=0)


class BudgetCategoryCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=64)
    allocated_amount: float = Field(default=0, ge=0)
    color: str | None = Field(default=None, max_length=16)


class BudgetCategoryUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    name: str | None = Field(default=None, min_length=1, max_length=64)
    allocated_amount: float | None = Field(default=None, ge=0)
    color: str | None = Field(default=None, max_length=16)


class BudgetCategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    name: str
    allocated_amount: float
    color: str | None = None
    created_at: str


class BudgetSummaryResponse(BaseModel):
    trip_id: str
    total_budget: float = 0.0
    total_spent: float = 0.0
    remaining: float = 0.0
    categories: list[dict[str, Any]] = Field(default_factory=list)
    per_member: dict[str, float] = Field(default_factory=dict)


class SpendingTimelineItem(BaseModel):
    date: str
    amount: float


class SpendingTimelineResponse(BaseModel):
    trip_id: str
    interval: str
    items: list[SpendingTimelineItem] = Field(default_factory=list)


class ExpenseUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    description: str | None = None
    amount_minor: int | None = None
    currency: str | None = None
    category_id: str | None = None
    expense_date: date | None = None
    notes: str | None = None