"""AI Copilot & Route Optimization API endpoints: /api/v1/trips/{trip_id}/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.core.errors import ForbiddenError
from app.models.members import MemberRole, TripMember
from app.models.users import User
from app.schemas.weather import (
    CopilotAskRequest,
    CopilotAskResponse,
    DaySwapRequest,
    DaySwapResponse,
    OptimizeRequest,
    OptimizeResponse,
    WeatherForecastResponse,
    WeatherForecastOut,
    WeatherHourlyOut,
)
from app.services.copilot_service import ask_copilot
from app.services.route_optimization_service import optimize_day
from app.services.weather_service import (
    apply_day_swap,
    check_weather_conflicts,
    refresh_weather,
)

router = APIRouter()


@router.post(
    "/{trip_id}/optimize",
    response_model=OptimizeResponse,
    summary="Optimize activity order for a day (preview or apply)",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def optimize_trip_day(
    trip_id: str,
    body: OptimizeRequest,
    member: TripMember = Depends(require_role(MemberRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> Any:
    if body.apply:
        # Applying changes requires EDITOR or higher.
        if MemberRole.hierarchy()[MemberRole(member.role)] < MemberRole.hierarchy()[MemberRole.EDITOR]:
            raise ForbiddenError("Applying optimizations requires editor or owner role")
    result = await optimize_day(db, day_id=body.day_id, apply=body.apply)
    if body.apply:
        await db.commit()
    return result


@router.post(
    "/{trip_id}/copilot/chat",
    response_model=CopilotAskResponse,
    summary="Ask the AI In-Trip Copilot a question",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def chat_with_copilot(
    trip_id: str,
    body: CopilotAskRequest,
    db: AsyncSession = Depends(get_db),
) -> Any:
    return await ask_copilot(
        db,
        trip_id=trip_id,
        day_index=body.day_index,
        user_question=body.user_question,
    )


@router.get(
    "/{trip_id}/weather/forecast",
    response_model=WeatherForecastResponse,
    summary="Get weather forecast and detected conflicts for the trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_weather_forecast(
    trip_id: str,
    days: int | None = Query(default=None, ge=1, le=14),
    db: AsyncSession = Depends(get_db),
) -> Any:
    forecasts = await refresh_weather(db, trip_id=trip_id, days=days)
    conflicts = await check_weather_conflicts(db, trip_id=trip_id)
    await db.commit()
    return {
        "trip_id": trip_id,
        "forecasts": [
            {
                "date": r.date.isoformat(),
                "temp_max": r.temperature_max,
                "temp_min": r.temperature_min,
                "precipitation_probability": r.precipitation_probability,
                "condition": r.condition,
                "is_outdoor_friendly": r.is_outdoor_friendly,
                "latitude": r.latitude if hasattr(r, "latitude") else None,
                "longitude": r.longitude if hasattr(r, "longitude") else None,
                "wind_speed": r.wind_speed if hasattr(r, "wind_speed") else None,
                "precipitation_sum": (
                    r.precipitation_sum if hasattr(r, "precipitation_sum") else None
                ),
                "is_available": r.is_available if hasattr(r, "is_available") else True,
                "source": r.source if hasattr(r, "source") else "open-meteo",
            }
            for r in forecasts
        ],
        "conflicts": conflicts,
        "total_conflicts": len(conflicts),
        "latitude": None,
        "longitude": None,
        "hourly": {},
        "source": "open-meteo",
    }


@router.post(
    "/{trip_id}/weather/swap",
    response_model=DaySwapResponse,
    summary="Swap two days to resolve weather conflicts",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def swap_weather_days(
    trip_id: str,
    body: DaySwapRequest,
    db: AsyncSession = Depends(get_db),
) -> Any:
    result = await apply_day_swap(
        db,
        trip_id=trip_id,
        from_day_id=body.from_day_id,
        to_day_id=body.to_day_id,
    )
    await db.commit()
    return result