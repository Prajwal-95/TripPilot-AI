"""Redis-backed sliding-window rate limiter.

Algorithm: a sorted set per key holds one member per request (a unique token
derived from the current time).  Each call trims members older than the window,
adds the current request, and counts remaining members.  This gives a true
sliding-window count rather than the jagged fixed-window behaviour of plain
INCR+TTL.

Tests use a real Redis instance flushed between each test, so the production
and test code paths are identical.
"""

from __future__ import annotations

import secrets
import time
from dataclasses import dataclass

from app.core.errors import RateLimitError
from app.core.logging import get_logger, security_alert
from app.integrations.cache import get_cache

logger = get_logger(__name__)


@dataclass(frozen=True)
class RateLimitResult:
    """Outcome of a single rate-limit check."""

    allowed: bool
    limit: int
    remaining: int
    reset_at: float  # epoch seconds when the window fully resets
    retry_after: int | None = None  # seconds to wait when not allowed


class RateLimiter:
    """Sliding-window rate limiter backed by a Redis-compatible client."""

    def __init__(self, cache_key_prefix: str = "rl") -> None:
        self.prefix = cache_key_prefix

    def _key(self, scope: str, identifier: str) -> str:
        return f"{self.prefix}:{scope}:{identifier}"

    async def hit(
        self,
        scope: str,
        identifier: str,
        limit: int,
        window_seconds: int,
    ) -> RateLimitResult:
        """Record one request and return whether it is within the limit."""
        if limit <= 0:
            return RateLimitResult(
                allowed=False, limit=limit, remaining=0, reset_at=time.time(), retry_after=1
            )

        cache = get_cache()
        key = self._key(scope, identifier)
        now = time.time()
        cutoff = now - window_seconds
        member = f"{now}:{secrets.token_hex(4)}"

        pipe = cache.pipeline()
        pipe.zremrangebyscore(key, 0, cutoff)  # drop expired requests
        pipe.zadd(key, {member: now})  # record current request
        pipe.zcard(key)
        pipe.expire(key, window_seconds + 2)
        _, _, count, _ = await pipe.execute()

        remaining = max(0, limit - count)
        if count <= limit:
            reset_at = now + window_seconds
            return RateLimitResult(
                allowed=True, limit=limit, remaining=remaining, reset_at=reset_at
            )

        # Over limit — compute how long until the oldest request falls out.
        oldest = await cache.zrange(key, 0, 0, withscores=True)
        if oldest:
            retry_after = int(float(oldest[0][1]) + window_seconds - now) + 1
        else:
            retry_after = window_seconds
        logger.warning(
            "rate_limit_exceeded scope=%s identifier=%s count=%d limit=%d retry_after=%d",
            scope,
            identifier,
            count,
            limit,
            retry_after,
        )
        if scope in ("auth", "register", "password_reset"):
            security_alert(
                "rate_limit_exceeded",
                scope=scope,
                identifier=identifier,
                count=count,
                limit=limit,
                retry_after=retry_after,
            )
        return RateLimitResult(
            allowed=False,
            limit=limit,
            remaining=0,
            reset_at=now + retry_after,
            retry_after=max(1, retry_after),
        )

    async def check(
        self,
        scope: str,
        identifier: str,
        limit: int,
        window_seconds: int,
    ) -> RateLimitResult:
        """Convenience wrapper that raises ``RateLimitError`` when over the limit."""
        result = await self.hit(scope, identifier, limit, window_seconds)
        if not result.allowed:
            raise RateLimitError(
                message=f"Rate limit exceeded for {scope}",
                retry_after=result.retry_after or 60,
            )
        return result


# Module-level singleton used by the FastAPI dependency.
limiter = RateLimiter()
