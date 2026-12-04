"""Weather provider integration and conflict detection backed by Open-Meteo.

Open-Meteo is a free, API-key-free weather service:
- Geocoding: https://geocoding-api.open-meteo.com/v1/search
- Forecast:  https://api.open-meteo.com/v1/forecast

All external requests happen in this backend service. React components never
call Open-Meteo directly. Results are cached in Redis (geocoding) and the
WeatherCache table (forecasts) to avoid unnecessary repeated API requests.
"""

from __future__ import annotations

import json
import logging
from abc import ABC, abstractmethod
from datetime import date, datetime, timedelta
from typing import Any

import httpx
import sqlalchemy as sa
from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import AppError, NotFoundError
from app.core.logging import get_logger
from app.integrations.cache import get_cache
from app.models import Activity, Day, ItineraryVersion, Trip, WeatherCache

logger = get_logger(__name__)


# --------------------------------------------------------------------------- #
# Errors
# --------------------------------------------------------------------------- #


class WeatherError(AppError):
    """Base weather-service error."""


class InvalidDestinationError(WeatherError):
    """Raised when a destination cannot be geocoded."""

    def __init__(self, destination: str) -> None:
        super().__init__(
            "INVALID_DESTINATION",
            f"Could not find coordinates for destination: {destination}",
            status.HTTP_400_BAD_REQUEST,
            {"destination": destination},
        )


class WeatherProviderError(WeatherError):
    """Raised when the Open-Meteo provider times out or fails."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            "WEATHER_PROVIDER_ERROR",
            message,
            status.HTTP_502_BAD_GATEWAY,
            details or {},
        )


# --------------------------------------------------------------------------- #
# Provider interface
# --------------------------------------------------------------------------- #


class BaseWeatherProvider(ABC):
    """Interface for weather providers. Tests may inject a mock implementation."""

    @abstractmethod
    async def geocode(self, destination: str) -> dict[str, Any]:
        """Resolve a destination name to {latitude, longitude, name, country}."""

    @abstractmethod
    async def forecast(
        self,
        latitude: float,
        longitude: float,
        start_date: date,
        end_date: date,
    ) -> dict[str, Any]:
        """Return {date: forecast_dict, "hourly": [...], "source": "open-meteo"}."""


# --------------------------------------------------------------------------- #
# Open-Meteo provider
# --------------------------------------------------------------------------- #


_WEATHER_CODE_CONDITIONS: dict[int, str] = {
    0: "Clear",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Heavy drizzle",
    56: "Light freezing drizzle",
    57: "Heavy freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow fall",
    73: "Moderate snow fall",
    75: "Heavy snow fall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}


def _condition_for_code(code: int | None) -> str:
    if code is None:
        return "unknown"
    return _WEATHER_CODE_CONDITIONS.get(code, "unknown")


def _is_outdoor_friendly(condition: str, precip_probability: int | None) -> bool:
    if precip_probability is not None and precip_probability > 60:
        return False
    lower = condition.lower()
    return not any(
        k in lower for k in ("rain", "thunderstorm", "snow", "showers")
    )


class OpenMeteoWeatherProvider(BaseWeatherProvider):
    """Open-Meteo geocoding + forecast provider with Redis-backed geocode cache."""

    def __init__(self) -> None:
        self.geocode_url = settings.openmeteo_geocode_url
        self.forecast_url = settings.openmeteo_forecast_url
        self.timeout = float(settings.openmeteo_timeout_seconds)
        self.cache_ttl = int(settings.openmeteo_cache_ttl_seconds)

    # -- geocoding ---------------------------------------------------------- #
    async def geocode(self, destination: str) -> dict[str, Any]:
        cached = self._get_cached_geocode(destination)
        if cached is not None:
            return cached

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.get(
                    self.geocode_url,
                    params={
                        "name": destination,
                        "count": 1,
                        "language": "en",
                        "format": "json",
                    },
                )
                resp.raise_for_status()
                data = resp.json()
        except httpx.TimeoutException as exc:
            raise WeatherProviderError(
                f"Geocoding request timed out for {destination}",
                {"destination": destination, "error": "timeout"},
            ) from exc
        except httpx.HTTPStatusError as exc:
            raise WeatherProviderError(
                f"Geocoding API returned HTTP {exc.response.status_code}",
                {"destination": destination, "status": exc.response.status_code},
            ) from exc
        except httpx.RequestError as exc:
            raise WeatherProviderError(
                f"Geocoding request failed for {destination}",
                {"destination": destination, "error": str(exc)},
            ) from exc

        results = data.get("results") or []
        if not results:
            raise InvalidDestinationError(destination)

        result = results[0]
        geocoded = {
            "latitude": float(result["latitude"]),
            "longitude": float(result["longitude"]),
            "name": result.get("name", destination),
            "country": result.get("country", ""),
        }
        self._set_cached_geocode(destination, geocoded)
        return geocoded

    def _cache_key(self, destination: str) -> str:
        return f"weather:geocode:{destination.strip().lower()}"

    def _get_cached_geocode(self, destination: str) -> dict[str, Any] | None:
        try:
            cache = get_cache()
            raw = cache.get(self._cache_key(destination))  # type: ignore[attr-defined]
            if raw is None:
                return None
            return json.loads(raw.decode() if isinstance(raw, bytes) else raw)
        except Exception:
            return None

    def _set_cached_geocode(self, destination: str, value: dict[str, Any]) -> None:
        try:
            cache = get_cache()
            cache.set(  # type: ignore[attr-defined]
                self._cache_key(destination),
                json.dumps(value).encode(),
                ex=self.cache_ttl,
            )
        except Exception:
            pass

    # -- forecast ----------------------------------------------------------- #
    async def forecast(
        self,
        latitude: float,
        longitude: float,
        start_date: date,
        end_date: date,
    ) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.get(
                    self.forecast_url,
                    params={
                        "latitude": latitude,
                        "longitude": longitude,
                        "start_date": start_date.isoformat(),
                        "end_date": end_date.isoformat(),
                        "daily": [
                            "weathercode",
                            "temperature_2m_max",
                            "temperature_2m_min",
                            "precipitation_probability_max",
                            "precipitation_sum",
                            "windspeed_10m_max",
                        ],
                        "hourly": [
                            "temperature_2m",
                            "precipitation_probability",
                            "windspeed_10m",
                            "weathercode",
                        ],
                        "timezone": "auto",
                    },
                )
                resp.raise_for_status()
                data = resp.json()
        except httpx.TimeoutException as exc:
            raise WeatherProviderError(
                f"Forecast request timed out for {latitude},{longitude}",
                {"lat": latitude, "lng": longitude, "error": "timeout"},
            ) from exc
        except httpx.HTTPStatusError as exc:
            raise WeatherProviderError(
                f"Forecast API returned HTTP {exc.response.status_code}",
                {"lat": latitude, "lng": longitude, "status": exc.response.status_code},
            ) from exc
        except httpx.RequestError as exc:
            raise WeatherProviderError(
                f"Forecast request failed for {latitude},{longitude}",
                {"lat": latitude, "lng": longitude, "error": str(exc)},
            ) from exc

        daily = data.get("daily") or {}
        times = daily.get("time") or []
        forecast_by_date: dict[str, dict[str, Any]] = {}
        for i, t in enumerate(times):
            precip_prob = daily.get("precipitation_probability_max", [None] * len(times))[i]
            code = daily.get("weathercode", [None] * len(times))[i]
            condition = _condition_for_code(code)
            forecast_by_date[t] = {
                "date": t,
                "temp_max": daily.get("temperature_2m_max", [None] * len(times))[i],
                "temp_min": daily.get("temperature_2m_min", [None] * len(times))[i],
                "precipitation_probability": precip_prob,
                "precipitation_sum": daily.get("precipitation_sum", [None] * len(times))[i],
                "wind_speed": daily.get("windspeed_10m_max", [None] * len(times))[i],
                "condition": condition,
                "is_outdoor_friendly": _is_outdoor_friendly(
                    condition, precip_prob if isinstance(precip_prob, (int, float)) else None
                ),
                "is_available": True,
                "source": "open-meteo",
            }

        # Build hourly series grouped by date.
        hourly = data.get("hourly") or {}
        hourly_times = hourly.get("time") or []
        hourly_by_date: dict[str, list[dict[str, Any]]] = {}
        for i, t in enumerate(hourly_times):
            day_key = t[:10]
            hourly_by_date.setdefault(day_key, []).append(
                {
                    "time": t,
                    "temperature": hourly.get("temperature_2m", [None] * len(hourly_times))[i],
                    "precipitation_probability": hourly.get(
                        "precipitation_probability", [None] * len(hourly_times)
                    )[i],
                    "wind_speed": hourly.get("windspeed_10m", [None] * len(hourly_times))[i],
                    "condition": _condition_for_code(
                        hourly.get("weathercode", [None] * len(hourly_times))[i]
                    ),
                }
            )

        return {
            "latitude": data.get("latitude"),
            "longitude": data.get("longitude"),
            "daily": forecast_by_date,
            "hourly": hourly_by_date,
            "source": "open-meteo",
        }


# --------------------------------------------------------------------------- #
# Default provider (Open-Meteo in production; tests inject a mock)
# --------------------------------------------------------------------------- #


_default_provider: BaseWeatherProvider | None = None


def get_weather_provider() -> BaseWeatherProvider:
    global _default_provider
    if _default_provider is None:
        _default_provider = OpenMeteoWeatherProvider()
    return _default_provider


def set_weather_provider(provider: BaseWeatherProvider | None) -> None:
    global _default_provider
    _default_provider = provider


# --------------------------------------------------------------------------- #
# Service operations
# --------------------------------------------------------------------------- #


async def _geocode_trip(trip: Trip) -> dict[str, Any]:
    provider = get_weather_provider()
    return await provider.geocode(trip.destination)


async def _is_fresh(row: WeatherCache) -> bool:
    """Return True if a cached forecast row is still within the TTL."""
    if row.updated_at is None:
        return False
    updated = row.updated_at
    if updated.tzinfo is None:
        updated = updated.replace(tzinfo=None)  # compare naive
    now = datetime.utcnow()
    return (now - updated).total_seconds() < settings.openmeteo_cache_ttl_seconds


async def refresh_weather(
    session: AsyncSession,
    *,
    trip_id: str,
    days: int | None = None,
    provider: BaseWeatherProvider | None = None,
) -> list[WeatherCache]:
    """Fetch and cache weather for a trip's itinerary dates.

    Backward compatible: ``days`` is accepted but ignored in favour of the
    trip's start_date..end_date range so forecast dates match itinerary dates.

    A cached row that was refreshed within the Open-Meteo cache TTL is reused
    to avoid unnecessary repeated calls to the provider.
    """
    trip = await session.get(Trip, trip_id)
    if trip is None:
        raise NotFoundError("Trip not found", code="trip_not_found")

    provider = provider or get_weather_provider()

    start = trip.start_date
    end = trip.end_date or date.today()

    # Collect existing cached rows for the trip's date range.
    existing_rows: dict[date, WeatherCache] = {}
    result = await session.execute(
        sa.select(WeatherCache).where(
            WeatherCache.trip_id == trip_id,
            WeatherCache.date >= start,
            WeatherCache.date <= end,
        )
    )
    for row in result.scalars().all():
        existing_rows[row.date] = row

    # If every date in the range has a fresh cached forecast, reuse it.
    dates_needed: list[date] = []
    current = start
    while current <= end:
        row = existing_rows.get(current)
        if row is None or not await _is_fresh(row):
            dates_needed.append(current)
        current += timedelta(days=1)

    daily: dict[str, dict[str, Any]] = {}
    hourly: dict[str, list[dict[str, Any]]] = {}
    latitude: float | None = None
    longitude: float | None = None

    if dates_needed:
        geocoded = await _geocode_trip(trip)
        latitude = geocoded["latitude"]
        longitude = geocoded["longitude"]
        try:
            forecast_data = await provider.forecast(
                latitude, longitude, dates_needed[0], dates_needed[-1]
            )
            daily = forecast_data.get("daily", {})
            hourly = forecast_data.get("hourly", {})
        except WeatherProviderError:
            # Provider outage or a date range outside the forecast window (e.g.
            # a past trip). Degrade gracefully: every needed date is marked
            # unavailable below rather than failing the whole request with 502.
            logger.warning(
                "weather_forecast_unavailable trip_id=%s start=%s end=%s",
                trip_id,
                dates_needed[0],
                dates_needed[-1],
            )
            daily = {}
            hourly = {}

    records: list[WeatherCache] = []
    current = start
    while current <= end:
        row = existing_rows.get(current)
        if row is not None and await _is_fresh(row):
            records.append(row)
            current += timedelta(days=1)
            continue

        date_key = current.isoformat()
        day_forecast = daily.get(date_key) if dates_needed else None

        if day_forecast is None:
            # Date outside the Open-Meteo forecast window — mark unavailable.
            row = await _upsert_cache(
                session,
                trip_id,
                current,
                temp_max=None,
                temp_min=None,
                precip_prob=None,
                condition="unavailable",
                is_outdoor_friendly=False,
                source="unavailable",
                is_available=False,
            )
        else:
            row = await _upsert_cache(
                session,
                trip_id,
                current,
                temp_max=day_forecast.get("temp_max"),
                temp_min=day_forecast.get("temp_min"),
                precip_prob=day_forecast.get("precipitation_probability"),
                condition=day_forecast.get("condition", "unknown"),
                is_outdoor_friendly=day_forecast.get("is_outdoor_friendly", True),
                source="open-meteo",
                is_available=True,
            )

        records.append(row)
        current += timedelta(days=1)

    await session.flush()
    return records


async def _upsert_cache(
    session: AsyncSession,
    trip_id: str,
    target_date: date,
    *,
    temp_max: float | None,
    temp_min: float | None,
    precip_prob: int | None,
    condition: str,
    is_outdoor_friendly: bool,
    source: str,
    is_available: bool,
) -> WeatherCache:
    existing = await session.execute(
        sa.select(WeatherCache).where(
            WeatherCache.trip_id == trip_id,
            WeatherCache.date == target_date,
        )
    )
    row = existing.scalar_one_or_none()
    if row is None:
        row = WeatherCache(
            trip_id=trip_id,
            date=target_date,
            temperature_max=temp_max if temp_max is not None else 0.0,
            temperature_min=temp_min if temp_min is not None else 0.0,
            precipitation_probability=precip_prob if precip_prob is not None else 0,
            condition=condition,
            is_outdoor_friendly=is_outdoor_friendly,
        )
        session.add(row)
    else:
        row.temperature_max = temp_max if temp_max is not None else row.temperature_max
        row.temperature_min = temp_min if temp_min is not None else row.temperature_min
        row.precipitation_probability = (
            precip_prob if precip_prob is not None else row.precipitation_probability
        )
        row.condition = condition
        row.is_outdoor_friendly = is_outdoor_friendly
    return row


async def check_weather_conflicts(
    session: AsyncSession,
    *,
    trip_id: str,
) -> list[dict[str, Any]]:
    """Return a list of activities whose day has poor weather."""

    version_result = await session.execute(
        sa.select(ItineraryVersion).where(
            ItineraryVersion.trip_id == trip_id,
            ItineraryVersion.is_current == True,  # noqa: E712
        )
    )
    version = version_result.scalar_one_or_none()
    if version is None:
        return []

    result = await session.execute(
        sa.select(WeatherCache).where(WeatherCache.trip_id == trip_id)
    )
    rows = list(result.scalars().all())
    bad_dates = {r.date for r in rows if not r.is_outdoor_friendly}

    if not bad_dates:
        return []

    day_result = await session.execute(
        sa.select(Day).where(
            Day.itinerary_version_id == version.id,
            Day.date.in_(list(bad_dates)),
        )
    )
    days = list(day_result.scalars().all())
    bad_day_ids = [d.id for d in days]

    conflicts: list[dict[str, Any]] = []
    if bad_day_ids:
        act_result = await session.execute(
            sa.select(Activity).where(Activity.day_id.in_(bad_day_ids))
        )
        for act in act_result.scalars().all():
            day = await session.get(Day, act.day_id)
            wc = (
                next((r for r in rows if r.date == day.date), None)
                if day and day.date is not None
                else None
            )
            conflicts.append(
                {
                    "activity_id": act.id,
                    "activity_title": act.name,
                    "day_id": act.day_id,
                    "date": wc.date.isoformat() if wc else None,
                    "condition": wc.condition if wc else None,
                    "precipitation_probability": (
                        wc.precipitation_probability if wc else None
                    ),
                    "suggested_action": "move_indoor_or_reschedule",
                }
            )
    return conflicts


async def apply_day_swap(
    session: AsyncSession,
    *,
    trip_id: str,
    from_day_id: str,
    to_day_id: str,
) -> dict[str, Any]:
    if from_day_id == to_day_id:
        raise AppError("Cannot swap a day with itself", code="invalid_swap")

    a = await session.get(Day, from_day_id)
    b = await session.get(Day, to_day_id)
    if a is None or b is None:
        raise NotFoundError("One or both days not found", code="day_not_found")

    version_a = await session.get(ItineraryVersion, a.itinerary_version_id)
    version_b = await session.get(ItineraryVersion, b.itinerary_version_id)
    if version_a is None or version_b is None:
        raise NotFoundError("Version missing", code="version_not_found")
    if version_a.trip_id != trip_id or version_b.trip_id != trip_id:
        raise NotFoundError("Day does not belong to trip", code="day_not_found")
    if version_a.id != version_b.id:
        raise AppError("Cannot swap days from different versions", code="invalid_swap")

    a.day_index, b.day_index = b.day_index, a.day_index
    a.date, b.date = b.date, a.date
    await session.flush()
    return {
        "swapped": [from_day_id, to_day_id],
        "new_order": sorted([a.day_index, b.day_index]),
    }
