"""Shared API dependencies (current user, session, rate limiting, RBAC)."""

from __future__ import annotations

import time
from collections.abc import Callable
from typing import Annotated, Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.logging import set_user_id
from app.core.security import decode_access_token
from app.integrations.rate_limit import RateLimitResult, limiter
from app.models import User
from app.models.members import MemberRole, TripMember

bearer_scheme = HTTPBearer(auto_error=False)

# Re-export for convenience.
RateLimit = Annotated[RateLimitResult, Depends]


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Resolve the JWT bearer token to a live user, else 401."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = decode_access_token(credentials.credentials)
    if payload is None or payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = await db.get(User, payload["sub"])
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User no longer exists",
            headers={"WWW-Authenticate": "Bearer"},
        )
    set_user_id(user.id)
    return user


# ---------------------------------------------------------------------------
# RBAC dependency factory
# ---------------------------------------------------------------------------


def require_role(min_role: MemberRole) -> Callable[..., Any]:
    """Return a FastAPI dependency that requires the caller to have at least
    ``min_role`` on the trip identified by the ``trip_id`` path parameter.

    This is the single place where per-trip role enforcement happens.
    Every trip-scoped route uses ``dependencies=[Depends(require_role(MemberRole.X))]``
    (or ``Annotated`` aliases) instead of ad-hoc permission checks in the handler.

    The dependency reads ``trip_id`` from the request path params, so it can be
    attached to any route that has a ``{trip_id}`` path segment.

    Security decision (documented in docs/assumptions.md):
    - Non-members receive **404 Not Found**, not 403. This prevents
      information leakage (an attacker can't distinguish "forbidden" from
      "doesn't exist").
    - Soft-deleted trips also return 404.
    """
    hierarchy = MemberRole.hierarchy()
    min_level = hierarchy[min_role]

    async def _check(
        request: Request,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> TripMember:
        trip_id = request.path_params.get("trip_id", "")
        if not trip_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )
        from sqlalchemy import select

        from app.models.trips import Trip

        # Check trip existence + soft-delete status first so that
        # soft-deleted trips return 404 for *every* role (PRD FR-TRIP-2).
        trip = await db.get(Trip, trip_id)
        if trip is None or trip.is_deleted:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )
        result = await db.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user.id,
            )
        )
        member = result.scalar_one_or_none()
        if member is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )
        role_level = hierarchy[MemberRole(member.role)]
        if role_level < min_level:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires role '{min_role.value}', you are '{member.role.value}'",
            )
        return member

    return _check


# ---------------------------------------------------------------------------
# Rate-limit dependencies
# ---------------------------------------------------------------------------


async def rate_limit_disabled(_request: Request) -> RateLimitResult:
    """Test-only dependency that always allows the request through."""
    return RateLimitResult(allowed=True, limit=9999, remaining=9999, reset_at=time.time())


async def rate_limit_auth(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> RateLimitResult:
    """Sliding-window rate limit keyed on the client IP for auth endpoints."""
    identifier = request.client.host if request.client else "unknown"
    return await limiter.check(
        scope="auth",
        identifier=identifier,
        limit=10,
        window_seconds=60,
    )


async def rate_limit_register(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> RateLimitResult:
    identifier = request.client.host if request.client else "unknown"
    return await limiter.check(
        scope="register",
        identifier=identifier,
        limit=5,
        window_seconds=3600,
    )


async def rate_limit_refresh(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> RateLimitResult:
    identifier = request.client.host if request.client else "unknown"
    return await limiter.check(
        scope="refresh",
        identifier=identifier,
        limit=30,
        window_seconds=60,
    )
