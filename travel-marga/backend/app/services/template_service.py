"""Trip templates service."""

from __future__ import annotations

from datetime import date
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.template import TripTemplate
from app.models.trips import Trip


class TemplateService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def save_as_template(self, trip_id: str, user_id: str, data: dict[str, Any]) -> TripTemplate:
        trip = await self.session.get(Trip, trip_id)
        if not trip or trip.is_deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
        tpl = TripTemplate(
            title=data.get("title") or trip.title,
            description=data.get("description") or "",
            destination=trip.destination,
            duration_days=trip.trip_days,
            season=data.get("season") or "",
            tags=data.get("tags") or trip.tags or [],
            estimated_cost_inr=data.get("estimated_cost_inr") or getattr(trip, "estimated_budget_inr", 0),
            estimated_cost_usd=data.get("estimated_cost_usd") or trip.budget_minor,
            source_trip_id=trip_id,
            creator_id=user_id,
            fork_count=0,
            is_featured=bool(data.get("is_featured", False)),
        )
        self.session.add(tpl)
        await self.session.flush()
        await self.session.refresh(tpl)
        return tpl

    async def list_templates(self, destination: str | None = None, tag: str | None = None) -> list[TripTemplate]:
        q = select(TripTemplate)
        if destination:
            q = q.where(TripTemplate.destination.ilike(f"%{destination}%"))
        if tag:
            q = q.where(TripTemplate.tags.contains([tag]))
        result = await self.session.execute(q.order_by(TripTemplate.created_at.desc()))
        return list(result.scalars().all())

    async def fork_template(self, template_id: str, user_id: str) -> Trip:
        tpl = await self.session.get(TripTemplate, template_id)
        if not tpl:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")
        trip = Trip(
            owner_id=user_id,
            title=f"{tpl.title} (Copy)",
            destination=tpl.destination,
            start_date=date.today(),
            end_date=date.today(),
            travelers=1,
            budget_minor=tpl.estimated_cost_usd or 0,
            currency="USD",
            estimated_budget_inr=tpl.estimated_cost_inr or 0,
            preferences={},
            tags=tpl.tags or [],
            is_public=False,
            forked_from_id=tpl.source_trip_id,
        )
        self.session.add(trip)
        await self.session.flush()
        tpl.fork_count += 1
        await self.session.flush()
        await self.session.refresh(trip)
        return trip
