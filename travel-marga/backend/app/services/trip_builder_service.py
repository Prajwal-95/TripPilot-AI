"""Natural language trip builder service."""

from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.trips import Trip


class TripBuilderService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def _parse_prompt(self, prompt: str) -> dict[str, Any]:
        result = {}
        m = re.search(r"to\s+([A-Za-z\s]+?)(?:\s+in|\s+for|\s+under|\s+\d|$)", prompt, re.I)
        if m:
            result["destination"] = m.group(1).strip().title()
        else:
            result["destination"] = "Unknown"
        m2 = re.search(r"(\d+)[\s-]*(day|days)", prompt, re.I)
        if m2:
            result["days"] = int(m2.group(1))
        else:
            result["days"] = 3
        m3 = re.search(r"under\s*[^\d]*(\d+[,\d]*)", prompt, re.I)
        if m3:
            result["budget"] = int(m3.group(1).replace(",", ""))
        else:
            result["budget"] = 50000
        result["title"] = f"Trip to {result['destination']}"
        return result

    async def build_from_prompt(self, user_id: str, prompt: str, currency: str = "INR") -> Trip:
        parsed = self._parse_prompt(prompt)
        start = date.today()
        end = start + timedelta(days=parsed["days"] - 1) if parsed["days"] > 0 else start
        budget_inr = parsed["budget"] if currency == "INR" else int(parsed["budget"] * 83)
        trip = Trip(
            owner_id=user_id,
            title=parsed["title"],
            destination=parsed["destination"],
            start_date=start,
            end_date=end,
            travelers=1,
            budget_minor=parsed["budget"] if currency != "INR" else budget_inr,
            currency=currency,
            estimated_budget_inr=budget_inr,
            preferences={"generated_by": "nlp"},
            tags=[],
        )
        self.session.add(trip)
        await self.session.flush()
        version = ItineraryVersion(trip_id=trip.id, version_number=1, source="ai", is_current=True, generation_meta={"prompt": prompt})
        self.session.add(version)
        await self.session.flush()
        for i in range(parsed["days"]):
            day = Day(itinerary_version_id=version.id, date=start + timedelta(days=i), day_index=i, theme="")
            self.session.add(day)
        await self.session.flush()
        await self.session.refresh(trip)
        return trip
