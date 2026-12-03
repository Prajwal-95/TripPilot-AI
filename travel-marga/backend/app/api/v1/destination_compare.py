"""Destination comparison routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.users import User
from app.services.destination_compare_service import DestinationCompareService

router = APIRouter()


@router.post("/destinations/compare")
async def compare_destinations(
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    destinations = body.get("destinations") or []
    if len(destinations) < 2:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="At least 2 destinations required")
    if len(destinations) > 5:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Maximum 5 destinations allowed")
    dates = body.get("dates") or {}
    budget_currency = body.get("budget_currency") or "INR"
    svc = DestinationCompareService(db)
    res = await svc.compare_destinations(destinations, dates, budget_currency)
    await db.commit()
    return res
