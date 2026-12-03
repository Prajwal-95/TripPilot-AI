"""AI Travel Buddy: context-aware chat assistant via LLM."""

from __future__ import annotations

import json
import logging
from datetime import date, datetime, timedelta
from typing import Any

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.integrations.llm import LLMResponseError, get_llm_provider
from app.models import Activity, Day, Trip, WeatherCache

logger = logging.getLogger(__name__)


async def _gather_trip_context(
    session: AsyncSession,
    trip_id: str,
    day_index: int | None = None,
) -> dict[str, Any]:
    from app.models.itinerary_versions import ItineraryVersion

    trip_result = await session.execute(
        sa.select(Trip).where(Trip.id == trip_id)
    )
    trip = trip_result.scalar_one_or_none()
    if trip is None:
        raise NotFoundError("Trip not found", code="trip_not_found")

    # Get the current itinerary version
    version_result = await session.execute(
        sa.select(ItineraryVersion).where(
            ItineraryVersion.trip_id == trip_id,
            ItineraryVersion.is_current == True,  # noqa: E712
        )
    )
    version = version_result.scalar_one_or_none()
    if version is None:
        # Fallback: pick latest version by version_number
        version_result = await session.execute(
            sa.select(ItineraryVersion)
            .where(ItineraryVersion.trip_id == trip_id)
            .order_by(ItineraryVersion.version_number.desc())
            .limit(1)
        )
        version = version_result.scalar_one_or_none()
    if version is None:
        # No version yet, return empty days
        days = []
    else:
        days_query = (
            sa.select(Day)
            .where(Day.itinerary_version_id == version.id)
            .order_by(Day.day_index)
        )
        if day_index is not None:
            days_query = days_query.where(Day.day_index == day_index)
        days_result = await session.execute(days_query)
        days = list(days_result.scalars().all())

    activities_by_day: dict[str, list[dict[str, Any]]] = {}
    for day in days:
        act_result = await session.execute(
            sa.select(Activity)
            .where(Activity.day_id == day.id)
            .order_by(Activity.position)
        )
        activities_by_day[day.id] = [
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
            }
            for a in act_result.scalars().all()
        ]

    weather: list[dict[str, Any]] = []
    for day in days:
        day_date = day.date
        if day_date is None:
            continue
        wc_result = await session.execute(
            sa.select(WeatherCache).where(
                WeatherCache.trip_id == trip_id,
                WeatherCache.date == day_date,
            )
        )
        wc = wc_result.scalar_one_or_none()
        if wc:
            weather.append(
                {
                    "date": day_date.isoformat(),
                    "temp_max": wc.temperature_max,
                    "temp_min": wc.temperature_min,
                    "precip_prob": wc.precipitation_probability,
                    "condition": wc.condition,
                    "outdoor_friendly": wc.is_outdoor_friendly,
                }
            )

    return {
        "trip": {
            "id": trip.id,
            "title": trip.title,
            "destination": trip.destination,
            "start_date": trip.start_date.isoformat() if trip.start_date else None,
            "end_date": trip.end_date.isoformat() if trip.end_date else None,
            "budget_minor": trip.budget_minor,
            "currency": trip.currency,
            "preferences": trip.preferences or {},
        },
        "version": {
            "id": version.id if version else None,
            "version_number": version.version_number if version else None,
        } if version else None,
        "days": [
            {
                "id": d.id,
                "day_index": d.day_index,
                "date": d.date.isoformat() if d.date else None,
                "theme": d.theme,
                "activities": activities_by_day.get(d.id, []),
            }
            for d in days
        ],
        "weather": weather,
    }


async def ask_copilot(
    session: AsyncSession,
    *,
    trip_id: str,
    day_index: int | None = None,
    user_question: str,
) -> dict[str, Any]:
    """Build context, ask LLM, return structured suggestions."""
    context = await _gather_trip_context(session, trip_id, day_index)

    system_prompt = (
        "You are Travel Buddy, a friendly, helpful travel assistant. "
        "Answer the user's question in a warm, conversational tone — like a knowledgeable "
        "friend helping them plan their journey. If the question is about their trip, "
        "use the trip context (JSON) to give specific advice. If it's a general question "
        "(recommendations, packing tips, local customs, food, etc.), answer it naturally "
        "without forcing it to be about their trip. Keep replies concise but friendly.\n\n"
        "Respond strictly as JSON with:\n"
        '- "summary": concise human-readable answer.\n'
        '- "suggested_actions": list of {"type": str, "description": str, "day_number": int|null}.\n'
        "- No markdown fences, no extra keys."
    )
    user_prompt = f"TRIP CONTEXT:\n{json.dumps(context, default=str)}\n\nQUESTION:\n{user_question}"

    provider = get_llm_provider()
    try:
        parsed = await provider.generate(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
        )
    except LLMResponseError as exc:
        logger.warning(
            "travel_buddy_llm_failed status=%s message=%s",
            exc.status_code,
            exc.message,
        )
        return {
            "summary": "I'm having trouble connecting right now. Please try again in a moment.",
            "suggested_actions": [],
            "context": context,
            "error": exc.message,
        }
    except Exception:
        logger.exception("travel_buddy_unexpected_error")
        return {
            "summary": "I'm having trouble right now. Please try again in a moment.",
            "suggested_actions": [],
            "context": context,
            "error": "Unexpected error while generating a response.",
        }

    if not isinstance(parsed, dict):
        parsed = {"summary": str(parsed), "suggested_actions": []}

    parsed.setdefault("summary", "")
    parsed.setdefault("suggested_actions", [])
    parsed["context"] = context
    return parsed