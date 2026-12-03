"""Digest and notification services."""

from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification_preference import NotificationPreference


class DigestService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def send_trip_countdown_reminders(self) -> dict[str, Any]:
        # Mock implementation
        return {"sent": 0}

    async def send_budget_threshold_alert(self, trip_id: str, percentage: float) -> dict[str, Any]:
        return {"sent": True, "trip_id": trip_id, "percentage": percentage}

    async def generate_daily_digest(self, user_id: str) -> dict[str, Any]:
        return {"user_id": user_id, "content": "digest"}
