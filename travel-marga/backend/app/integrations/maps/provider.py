"""Geocoding provider abstraction (Nominatim + Mock).

Resolves location names to lat/lng coordinates using the public Nominatim API.
Results are cached in Redis for `geocode_cache_ttl_days` to respect rate limits.
When MAPS_PROVIDER is set to 'mock', returns deterministic fake coordinates.
"""

from __future__ import annotations

import hashlib
from abc import ABC, abstractmethod
from dataclasses import dataclass

import httpx

from app.core.config import settings
from app.core.logging import get_logger
from app.integrations.cache import get_cache

logger = get_logger(__name__)


@dataclass(frozen=True)
class GeocodeResult:
    lat: float
    lng: float
    display_name: str
    verified: bool = True


class BaseMapsProvider(ABC):
    @abstractmethod
    async def geocode(self, query: str) -> GeocodeResult | None:
        ...


class NominatimProvider(BaseMapsProvider):
    """Public OpenStreetMap Nominatim geocoder with Redis caching."""

    BASE_URL = "https://nominatim.openstreetmap.org/search"
    USER_AGENT = "TravelMarga/0.1 (dev)"

    async def geocode(self, query: str) -> GeocodeResult | None:
        if not query or not query.strip():
            return None

        cache_key = f"geo:{hashlib.sha256(query.lower().encode()).hexdigest()[:32]}"
        ttl_seconds = settings.geocode_cache_ttl_days * 86400

        # Try cache first
        try:
            cache = get_cache()
            cached = await cache.get(cache_key)
            if cached:
                import json
                data = json.loads(cached)
                return GeocodeResult(**data)
        except Exception:
            pass  # Cache miss or unavailable — fall through to live lookup

        # Live geocode
        params = {"q": query.strip(), "format": "json", "limit": 1}
        headers = {"User-Agent": self.USER_AGENT}

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(self.BASE_URL, params=params, headers=headers)
                resp.raise_for_status()
                results = resp.json()
        except Exception as exc:
            logger.warning("nominatim_geocode_failed query=%s err=%s", query, exc)
            return None

        if not results:
            return None

        top = results[0]
        result = GeocodeResult(
            lat=float(top["lat"]),
            lng=float(top["lon"]),
            display_name=top.get("display_name", query),
            verified=True,
        )

        # Store in cache
        try:
            import json
            cache = get_cache()
            await cache.setex(cache_key, ttl_seconds, json.dumps({
                "lat": result.lat, "lng": result.lng,
                "display_name": result.display_name, "verified": result.verified,
            }))
        except Exception:
            pass  # Non-fatal

        return result


class MockMapsProvider(BaseMapsProvider):
    """Deterministic mock geocoder for tests and offline development."""

    # Fixed coordinate offsets per character hash for reproducibility
    _BASE_LAT = 48.8566  # Paris
    _BASE_LNG = 2.3522

    async def geocode(self, query: str) -> GeocodeResult | None:
        if not query or not query.strip():
            return None
        h = int(hashlib.md5(query.lower().encode()).hexdigest()[:8], 16)
        lat_offset = ((h % 1000) - 500) / 10000.0
        lng_offset = (((h >> 10) % 1000) - 500) / 10000.0
        return GeocodeResult(
            lat=self._BASE_LAT + lat_offset,
            lng=self._BASE_LNG + lng_offset,
            display_name=f"{query} (mock)",
            verified=False,
        )


def get_maps_provider() -> BaseMapsProvider:
    """Factory that selects provider based on configuration."""
    if settings.maps_provider == "mock":
        return MockMapsProvider()
    return NominatimProvider()