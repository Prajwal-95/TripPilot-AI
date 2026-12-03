"""Redis-backed cache abstraction.

Uses ``redis.asyncio`` for both production and test environments.
Tests inject a real Redis client through the ``set_cache`` helper so every
code path is identical.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from redis.asyncio import Redis

from app.core.logging import get_logger

logger = get_logger(__name__)

# Module-level handle. Tests replace it via ``set_cache``.
_cache: Redis | None = None


def get_cache() -> Redis:
    """Return the active Redis client (or raise if not configured)."""
    if _cache is None:
        raise RuntimeError("cache not initialised; call set_cache() first")
    return _cache


def set_cache(client: Redis | None) -> None:
    """Swap the active Redis client (used by tests to inject a real Redis instance)."""
    global _cache
    _cache = client


@asynccontextmanager
async def cache_scope(client: Redis | None) -> AsyncIterator[Redis]:
    """Context manager that temporarily swaps the cache client."""
    previous = _cache
    set_cache(client)
    try:
        yield client if client is not None else previous  # type: ignore[misc]
    finally:
        set_cache(previous)


async def ping_cache() -> bool:
    """Return True when the cache is reachable."""
    try:
        return bool(await get_cache().ping())
    except Exception:
        return False


async def close_cache() -> None:
    """Close the active cache connection (used in app shutdown)."""
    if _cache is not None:
        await _cache.aclose()
        set_cache(None)
        logger.info("cache closed")
