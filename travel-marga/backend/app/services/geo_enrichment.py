"""Best-effort geocoding verification for AI-generated activities.

The LLM is asked for real venues with street-level ``location_name`` values and
numeric ``lat``/``lng``. When those coordinates are missing, malformed or far
outside the destination region, this module looks the venue up through the
existing maps provider (OpenStreetMap Nominatim by default). Lookups are
memoised in memory in addition to the provider's Redis cache, capped per
generation run, and never raise: rate limits or outages must not fail
itinerary generation.
"""

from __future__ import annotations

import time
from math import asin, cos, isfinite, radians, sin, sqrt
from typing import Any

from app.core.logging import get_logger
from app.integrations.maps import get_maps_provider
from app.integrations.maps.provider import GeocodeResult

logger = get_logger(__name__)

_CACHE_TTL_SECONDS = 60 * 60
_MAX_LOOKUPS_PER_RUN = 12
_REGION_RADIUS_KM = 120.0
_GENERIC_NAMES = {
    "", "place", "city", "city tour", "activity", "attraction", "stop", "tbd", "unknown"
}

# query -> (expires_at, result|None). None is cached too, so a rate-limited
# lookup is not retried for every activity in the same generation run.
_memo: dict[str, tuple[float, GeocodeResult | None]] = {}


def _number(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not isfinite(number) or not -180.0 <= number <= 180.0:
        return None
    return number


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    dlat = radians(lat2 - lat1)
    dlng = radians(lng2 - lng1)
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlng / 2) ** 2
    return 6371.0 * 2 * asin(sqrt(min(1.0, a)))


async def _geocode(query: str) -> GeocodeResult | None:
    key = query.strip().lower()
    if not key:
        return None
    now = time.monotonic()
    cached = _memo.get(key)
    if cached is not None and cached[0] > now:
        return cached[1]
    try:
        result = await get_maps_provider().geocode(query)
    except Exception as exc:  # noqa: BLE001 - geocoding must never break generation
        logger.warning("geo_enrichment_lookup_failed query=%s err=%s", query, exc)
        result = None
    # Bound memory growth on long-running servers.
    if len(_memo) > 512:
        _memo.clear()
    _memo[key] = (now + _CACHE_TTL_SECONDS, result)
    return result


def _is_generic(value: str, destination: str) -> bool:
    normalized = value.strip().lower()
    if normalized in _GENERIC_NAMES:
        return True
    return bool(destination) and normalized == destination.strip().lower()


def _lookup_query(activity: dict[str, Any], destination: str) -> str:
    location = str(activity.get("location_name") or "").strip()
    if _is_generic(location, destination):
        return destination
    if destination and destination.lower() not in location.lower():
        return f"{location}, {destination}"
    return location


async def enrich_activity_locations(days: list[dict[str, Any]], destination: str) -> None:
    """Fill in accurate ``lat``/``lng`` and set ``location_unverified``.

    Mutates the activity dictionaries in place. Verified coordinates are kept;
    a coarse destination fallback is used only when a venue lookup fails, and
    is always flagged as unverified.
    """
    if not days:
        return
    dest = str(destination or "").strip()
    dest_center = await _geocode(dest) if dest else None
    lookups = 0

    for day in days:
        if not isinstance(day, dict):
            continue
        activities = day.get("activities")
        if not isinstance(activities, list):
            continue
        for activity in activities:
            if not isinstance(activity, dict):
                continue
            lat = _number(activity.get("lat"))
            lng = _number(activity.get("lng"))
            in_region = bool(
                lat is not None
                and lng is not None
                and (
                    dest_center is None
                    or _haversine_km(lat, lng, dest_center.lat, dest_center.lng)
                    <= _REGION_RADIUS_KM
                )
            )
            location = str(activity.get("location_name") or "").strip()
            needs_lookup = not in_region or _is_generic(location, dest)

            if not needs_lookup:
                activity["lat"] = lat
                activity["lng"] = lng
                activity["location_unverified"] = False
                continue

            result: GeocodeResult | None = None
            query = _lookup_query(activity, dest)
            if query and lookups < _MAX_LOOKUPS_PER_RUN:
                lookups += 1
                result = await _geocode(query)

            found_lat = _number(result.lat) if result else None
            found_lng = _number(result.lng) if result else None
            if result is not None and found_lat is not None and found_lng is not None:
                activity["lat"] = found_lat
                activity["lng"] = found_lng
                activity["location_unverified"] = not bool(result.verified)
                if result.display_name and _is_generic(location, dest):
                    activity["location_name"] = result.display_name[:200]
            elif dest_center is not None:
                # Graceful fallback: a coarse pin at the destination centre.
                activity["lat"] = float(dest_center.lat)
                activity["lng"] = float(dest_center.lng)
                activity["location_unverified"] = True
            else:
                activity["lat"] = None
                activity["lng"] = None
                activity["location_unverified"] = True
