"""Trip export service: JSON and CSV exports of trip data."""

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.activities import Activity
from app.models.days import Day
from app.models.expenses import Expense
from app.models.itinerary_versions import ItineraryVersion
from app.models.members import TripMember
from app.models.trips import Trip


class ExportService:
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

    async def export_trip_json(self, trip_id: str, user_id: str) -> dict[str, Any]:
        await self._ensure_member(trip_id, user_id)
        trip = await self.session.get(Trip, trip_id)
        if trip is None:
            raise NotFoundError("Trip not found")
        members = await self.session.execute(
            select(TripMember).where(TripMember.trip_id == trip_id)
        )
        members_list = list(members.scalars().all())
        # Resolve the current itinerary version and its days.
        versions = await self.session.execute(
            select(ItineraryVersion)
            .where(ItineraryVersion.trip_id == trip_id)
            .order_by(ItineraryVersion.version_number.desc())
        )
        version_list = list(versions.scalars().all())
        current_version = next(
            (v for v in version_list if v.is_current), version_list[0] if version_list else None
        )
        days_list: list[Day] = []
        activities_list: list[Activity] = []
        if current_version is not None:
            days = await self.session.execute(
                select(Day)
                .where(Day.itinerary_version_id == current_version.id)
                .order_by(Day.day_index)
            )
            days_list = list(days.scalars().all())
            if days_list:
                activities = await self.session.execute(
                    select(Activity).where(Activity.day_id.in_([d.id for d in days_list]))
                )
                activities_list = list(activities.scalars().all())
        expenses = await self.session.execute(
            select(Expense).where(
                Expense.trip_id == trip_id,
                Expense.deleted_at.is_(None),
            )
        )
        expenses_list = list(expenses.scalars().all())
        return {
            "trip": {
                "id": trip.id,
                "title": trip.title,
                "destination": trip.destination,
                "start_date": trip.start_date.isoformat(),
                "end_date": trip.end_date.isoformat(),
                "travelers": trip.travelers,
                "budget_minor": trip.budget_minor,
                "currency": trip.currency,
                "preferences": trip.preferences,
                "created_at": trip.created_at.isoformat() if trip.created_at else None,
            },
            "members": [
                {
                    "user_id": m.user_id,
                    "role": m.role,
                    "joined_at": m.created_at.isoformat() if m.created_at else None,
                }
                for m in members_list
            ],
            "days": [
                {
                    "id": d.id,
                    "day_index": d.day_index,
                    "date": d.date.isoformat(),
                    "activities": [
                        {
                            "id": a.id,
                            "name": a.name,
                            "category": a.category,
                            "start_time": a.start_time,
                            "duration_min": a.duration_min,
                            "estimated_cost_minor": a.estimated_cost_minor,
                            "location_name": a.location_name,
                            "lat": a.lat,
                            "lng": a.lng,
                            "notes": a.notes,
                        }
                        for a in activities_list
                        if a.day_id == d.id
                    ],
                }
                for d in days_list
            ],
            "expenses": [
                {
                    "id": e.id,
                    "paid_by_user_id": e.paid_by_user_id,
                    "description": e.description,
                    "amount_minor": e.amount_minor,
                    "currency": e.currency,
                    "category": e.category,
                    "spent_on": e.spent_on.isoformat() if e.spent_on else None,
                }
                for e in expenses_list
            ],
            "exported_at": datetime.now(UTC).isoformat(),
        }

    async def export_trip_csv(self, trip_id: str, user_id: str) -> str:
        data = await self.export_trip_json(trip_id, user_id)
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Trip Export"])
        writer.writerow([])
        t = data["trip"]
        writer.writerow(["Field", "Value"])
        for k, v in t.items():
            writer.writerow([k, v])
        writer.writerow([])
        writer.writerow(["Members"])
        writer.writerow(["user_id", "role", "joined_at"])
        for m in data["members"]:
            writer.writerow([m["user_id"], m["role"], m["joined_at"]])
        writer.writerow([])
        writer.writerow(["Expenses"])
        writer.writerow([
            "id", "paid_by_user_id", "description", "amount_minor",
            "currency", "category", "spent_on",
        ])
        for e in data["expenses"]:
            writer.writerow([
                e["id"], e["paid_by_user_id"], e["description"], e["amount_minor"],
                e["currency"], e["category"], e["spent_on"],
            ])
        writer.writerow([])
        writer.writerow(["Activities"])
        writer.writerow(["day_index", "date", "id", "name", "category", "start_time", "duration_min", "estimated_cost_minor", "location_name", "notes"])
        for d in data["days"]:
            for a in d["activities"]:
                writer.writerow([
                    d["day_index"], d["date"], a["id"], a["name"], a["category"],
                    a["start_time"], a["duration_min"], a["estimated_cost_minor"],
                    a["location_name"], a["notes"],
                ])
        return output.getvalue()