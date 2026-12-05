"""Live destination weather via Open-Meteo (zero API key).

Two-step flow:
  1. Geocode the trip destination (or reuse the first activity's lat/lng).
  2. Fetch current conditions + a 7-14 day daily forecast.

Responses are cached in-memory for 30 minutes per ``(destination, start_date)``
so repeated page loads are instant and never rate-limited. Trips more than 14
days out degrade gracefully to ``forecast_mode="seasonal_preview"`` (current
destination weather + a clear message) instead of failing.
"""

from __future__ import annotations

import time
from datetime import date, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import get_logger
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.trips import Trip

logger = get_logger(__name__)

# In-memory TTL cache: (destination, start_date) -> (expires_at, payload)
_CACHE: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}
_CACHE_TTL_SECONDS = 30 * 60
_FORECAST_WINDOW_DAYS = 14

# WMO weather code -> (condition, icon key, is_rainy)
_WMO: dict[int, tuple[str, str, bool]] = {
    0: ("Clear Sky", "sun", False),
    1: ("Mainly Clear", "sun", False),
    2: ("Partly Cloudy", "cloud-sun", False),
    3: ("Overcast", "cloud", False),
    45: ("Fog", "cloud-fog", False),
    48: ("Depositing Rime Fog", "cloud-fog", False),
    51: ("Light Drizzle", "cloud-rain", True),
    53: ("Moderate Drizzle", "cloud-rain", True),
    55: ("Heavy Drizzle", "cloud-rain", True),
    56: ("Light Freezing Drizzle", "cloud-rain", True),
    57: ("Heavy Freezing Drizzle", "cloud-rain", True),
    61: ("Light Rain", "cloud-rain", True),
    63: ("Moderate Rain", "cloud-rain", True),
    65: ("Heavy Rain", "cloud-rain", True),
    66: ("Light Freezing Rain", "cloud-rain", True),
    67: ("Heavy Freezing Rain", "cloud-rain", True),
    71: ("Light Snow", "cloud", True),
    73: ("Moderate Snow", "cloud", True),
    75: ("Heavy Snow", "cloud", True),
    77: ("Snow Grains", "cloud", True),
    80: ("Light Rain Showers", "cloud-rain", True),
    81: ("Moderate Rain Showers", "cloud-rain", True),
    82: ("Violent Rain Showers", "cloud-rain", True),
    85: ("Light Snow Showers", "cloud", True),
    86: ("Heavy Snow Showers", "cloud", True),
    95: ("Thunderstorm", "zap", True),
    96: ("Thunderstorm with Slight Hail", "zap", True),
    99: ("Thunderstorm with Heavy Hail", "zap", True),
}


def _map_code(code: Any) -> tuple[str, str, bool]:
    try:
        return _WMO.get(int(code), ("Unknown", "cloud", False))
    except (TypeError, ValueError):
        return ("Unknown", "cloud", False)


def _rain_alert(precip_prob: Any, is_rainy: bool) -> bool:
    try:
        prob = float(precip_prob)
    except (TypeError, ValueError):
        prob = 0.0
    return is_rainy or prob >= 50


async def _get_json(url: str, params: dict[str, Any]) -> dict[str, Any]:
    """Perform a single GET returning parsed JSON (isolated for easy mocking)."""
    async with httpx.AsyncClient(timeout=float(settings.openmeteo_timeout_seconds)) as client:
        resp = await client.get(url, params=params)
        resp.raise_for_status()
        return resp.json()


async def _geocode(destination: str) -> dict[str, Any] | None:
    try:
        data = await _get_json(
            settings.openmeteo_geocode_url,
            {"name": destination, "count": 1, "language": "en", "format": "json"},
        )
    except Exception as exc:  # noqa: BLE001 - geocoding is best-effort
        logger.warning("live_weather_geocode_failed dest=%s err=%s", destination, exc)
        return None
    results = data.get("results") or []
    if not results:
        return None
    top = results[0]
    return {
        "name": top.get("name") or destination,
        "country": top.get("country") or "",
        "latitude": top.get("latitude"),
        "longitude": top.get("longitude"),
    }


async def _fetch_forecast(latitude: float, longitude: float) -> dict[str, Any] | None:
    try:
        return await _get_json(
            settings.openmeteo_forecast_url,
            {
                "latitude": latitude,
                "longitude": longitude,
                "current": (
                    "temperature_2m,relative_humidity_2m,apparent_temperature,"
                    "weather_code,wind_speed_10m"
                ),
                "daily": (
                    "weather_code,temperature_2m_max,temperature_2m_min,"
                    "precipitation_probability_max,sunrise,sunset"
                ),
                "timezone": "auto",
            },
        )
    except Exception as exc:  # noqa: BLE001 - forecast is best-effort
        logger.warning("live_weather_forecast_failed lat=%s err=%s", latitude, exc)
        return None


async def _first_activity_coords(db: AsyncSession, trip_id: str) -> tuple[float, float] | None:
    version = (
        await db.execute(
            select(ItineraryVersion).where(
                ItineraryVersion.trip_id == trip_id,
                ItineraryVersion.is_current == True,  # noqa: E712
            )
        )
    ).scalar_one_or_none()
    if version is None:
        return None
    first_day = (
        await db.execute(
            select(Day)
            .where(Day.itinerary_version_id == version.id)
            .order_by(Day.day_index)
            .limit(1)
        )
    ).scalar_one_or_none()
    if first_day is None:
        return None
    act = (
        await db.execute(
            select(Activity)
            .where(Activity.day_id == first_day.id)
            .order_by(Activity.position)
            .limit(1)
        )
    ).scalar_one_or_none()
    if act is not None and act.lat is not None and act.lng is not None:
        return float(act.lat), float(act.lng)
    return None


async def _trip_days(db: AsyncSession, trip_id: str) -> list[dict[str, Any]]:
    version = (
        await db.execute(
            select(ItineraryVersion).where(
                ItineraryVersion.trip_id == trip_id,
                ItineraryVersion.is_current == True,  # noqa: E712
            )
        )
    ).scalar_one_or_none()
    if version is None:
        return []
    days = list(
        (
            await db.execute(
                select(Day)
                .where(Day.itinerary_version_id == version.id)
                .order_by(Day.day_index)
            )
        ).scalars().all()
    )
    return [{"day_index": d.day_index, "date": d.date} for d in days]


def _build_days(
    trip_days: list[dict[str, Any]], daily: dict[str, Any]
) -> list[dict[str, Any]]:
    times = daily.get("time") or []
    if not times:
        return []
    by_date: dict[str, dict[str, Any]] = {}
    for i, t in enumerate(times):
        by_date[str(t)] = {
            "weather_code": (daily.get("weather_code") or [None] * (i + 1))[i],
            "temp_max": (daily.get("temperature_2m_max") or [None] * (i + 1))[i],
            "temp_min": (daily.get("temperature_2m_min") or [None] * (i + 1))[i],
            "precip": (daily.get("precipitation_probability_max") or [None] * (i + 1))[i],
            "sunrise": (daily.get("sunrise") or [None] * (i + 1))[i],
            "sunset": (daily.get("sunset") or [None] * (i + 1))[i],
        }

    out: list[dict[str, Any]] = []
    for td in trip_days:
        d = td["date"]
        key = d.isoformat() if isinstance(d, date) else str(d)
        entry = by_date.get(key)
        if entry is None:
            continue
        condition, icon, is_rainy = _map_code(entry["weather_code"])
        out.append(
            {
                "date": key,
                "day_index": td["day_index"],
                "day_label": f"Day {td['day_index']}",
                "weather_code": entry["weather_code"],
                "condition": condition,
                "icon": icon,
                "temp_max": entry["temp_max"],
                "temp_min": entry["temp_min"],
                "precipitation_probability_max": entry["precip"],
                "rain_alert": _rain_alert(entry["precip"], is_rainy),
                "sunrise": entry["sunrise"],
                "sunset": entry["sunset"],
            }
        )
    return out


class LiveWeatherService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_live_weather(self, trip_id: str, destination: str) -> dict[str, Any]:
        trip = await self.session.get(Trip, trip_id)
        start_date: date | None = trip.start_date if trip is not None else None
        cache_key = (destination or "", start_date.isoformat() if start_date else "")
        cached = _CACHE.get(cache_key)
        if cached and cached[0] > time.time():
            return cached[1]

        trip_days = await _trip_days(self.session, trip_id)

        # Resolve coordinates: prefer the first activity's, else geocode.
        coords = await _first_activity_coords(self.session, trip_id)
        resolved: dict[str, Any]
        if coords is not None:
            resolved = {
                "name": destination,
                "country": "",
                "latitude": coords[0],
                "longitude": coords[1],
            }
        else:
            geo = await _geocode(destination) if destination else None
            if geo is None or geo.get("latitude") is None:
                # Never fail: return an empty-but-valid payload.
                payload = {
                    "destination": destination,
                    "resolved_location": None,
                    "forecast_mode": "seasonal_preview",
                    "message": "Live weather is unavailable for this destination right now.",
                    "current": None,
                    "days": [],
                    "source": "open-meteo",
                }
                _CACHE[cache_key] = (time.time() + _CACHE_TTL_SECONDS, payload)
                return payload
            resolved = geo

        forecast = await _fetch_forecast(resolved["latitude"], resolved["longitude"])
        if forecast is None:
            payload = {
                "destination": destination,
                "resolved_location": resolved,
                "forecast_mode": "seasonal_preview",
                "message": "Live forecast is temporarily unavailable; showing destination only.",
                "current": None,
                "days": [],
                "source": "open-meteo",
            }
            _CACHE[cache_key] = (time.time() + _CACHE_TTL_SECONDS, payload)
            return payload

        current_raw = forecast.get("current") or {}
        c_code = current_raw.get("weather_code")
        c_condition, c_icon, c_rainy = _map_code(c_code)
        current = {
            "temperature_2m": current_raw.get("temperature_2m"),
            "apparent_temperature": current_raw.get("apparent_temperature"),
            "relative_humidity_2m": current_raw.get("relative_humidity_2m"),
            "weather_code": c_code,
            "condition": c_condition,
            "icon": c_icon,
            "wind_speed_10m": current_raw.get("wind_speed_10m"),
            "rain_alert": _rain_alert(None, c_rainy),
        }

        # Determine live vs seasonal preview.
        today = date.today()
        is_future = start_date is not None and (start_date - today).days > _FORECAST_WINDOW_DAYS
        mode = "seasonal_preview" if is_future else "live"
        days = [] if is_future else _build_days(trip_days, forecast.get("daily") or {})
        message = (
            f"Your trip to {destination} is more than {_FORECAST_WINDOW_DAYS} days away — "
            "here's the current destination weather. A precise day-by-day forecast will appear "
            "closer to departure."
            if is_future
            else ""
        )

        payload = {
            "destination": destination,
            "resolved_location": resolved,
            "forecast_mode": mode,
            "message": message,
            "current": current,
            "days": days,
            "source": "open-meteo",
        }
        _CACHE[cache_key] = (time.time() + _CACHE_TTL_SECONDS, payload)
        return payload