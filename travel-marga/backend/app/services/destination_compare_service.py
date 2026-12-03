"""Destination comparison service."""

from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession


class DestinationCompareService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def compare_destinations(self, destinations: list[str], dates: dict[str, str], budget_currency: str = "INR") -> dict[str, Any]:
        results = []
        for d in destinations:
            results.append(
                {
                    "destination": d,
                    "estimated_total_cost": 25000 if budget_currency == "INR" else 300,
                    "currency": budget_currency,
                    "weather_outlook": {"condition": "Partly cloudy", "temp_c": 25},
                    "safety_indicator": "good",
                    "top_attractions": ["Beach", "Museum", "Food Market"],
                    "recommended_duration": "3-5 days",
                    "ai_score": 0.85,
                }
            )
        return {"comparison": results, "recommendation": results[0]["destination"] if results else None}
