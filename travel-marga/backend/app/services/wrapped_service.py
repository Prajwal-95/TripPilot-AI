"""Post-trip retrospective and Wrapped generation service (Suite 5)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.llm import get_llm_provider
from app.models.expenses import Expense
from app.models.trip_photos import TripPhoto
from app.models.trips import Trip


class WrappedService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def generate_wrapped(self, trip_id: str) -> dict[str, Any]:
        trip = await self.session.get(Trip, trip_id)
        if trip is None:
            return {}

        # Query expenses summary
        exp_res = await self.session.execute(
            select(func.sum(Expense.amount_minor), func.count(Expense.id)).where(
                Expense.trip_id == trip_id, Expense.deleted_at.is_(None)
            )
        )
        total_spent, expense_count = exp_res.first() or (0, 0)

        # Query photo count
        photo_res = await self.session.execute(
            select(func.count(TripPhoto.id)).where(TripPhoto.trip_id == trip_id)
        )
        photo_count = photo_res.scalar() or 0

        # Generate AI Travelogue via LLM
        llm = get_llm_provider()
        system_prompt = "You are an AI travel chronicler. Write a vibrant, engaging post-trip retrospective summary (under 150 words)."
        user_prompt = f"Trip to {trip.destination} titled '{trip.title}'. Total spent: {total_spent}, Photos: {photo_count}."
        try:
            ai_res = await llm.generate(system_prompt, user_prompt)
            travelogue = ai_res.get("summary", f"An unforgettable journey to {trip.destination}!")
        except Exception:
            travelogue = f"An incredible trip to {trip.destination} with {photo_count} captured moments!"

        return {
            "trip_id": trip_id,
            "title": trip.title,
            "destination": trip.destination,
            "total_spent_minor": total_spent or 0,
            "expense_count": expense_count or 0,
            "photo_count": photo_count,
            "travelogue": travelogue,
        }