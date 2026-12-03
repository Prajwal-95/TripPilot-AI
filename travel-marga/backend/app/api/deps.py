"""Shared API dependencies (current user, Supabase client, rate limiting, RBAC)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated, Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.supabase import (
    get_supabase_service_client,
    get_supabase_user_client,
    run_supabase,
    verify_supabase_jwt_async,
)
from app.core.logging import get_logger, set_user_id
from app.integrations.rate_limit import RateLimitResult, limiter

logger = get_logger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)

# Re-export for convenience.
RateLimit = Annotated[RateLimitResult, Depends]


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    """Resolve a Supabase JWT bearer token to a user payload, else 401.

    Always strict — there is no development bypass.  A missing or invalid
    token always results in a 401 so that protected routes never fail open.
    """
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = await verify_supabase_jwt_async(credentials.credentials)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Keep the raw bearer token on the internal user dict so user-scoped
    # Supabase clients can be built with a valid JWT and RLS applies correctly.
    # This dict is never serialised into an API response.
    user["access_token"] = credentials.credentials
    set_user_id(user["id"])
    return user


def get_supabase_client(
    user: dict[str, Any] = Depends(get_current_user),
):
    """Return a Supabase client scoped to the authenticated user.

    Enables RLS policies on every query. Use this for routes that read/write
    user-owned data via Supabase instead of SQLAlchemy.
    """
    return get_supabase_user_client(user.get("access_token", ""))


def get_supabase_service_client_dep():
    """Return the Supabase service-role client (bypasses RLS).

    Use for admin operations or when the backend must write on behalf of a
    user without RLS restrictions. A missing configuration is a client-visible
    400 (not an unhandled 500) so the frontend can show a useful message.
    """
    try:
        return get_supabase_service_client()
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Backend database is not configured. Set SUPABASE_URL and "
                "SUPABASE_SERVICE_ROLE_KEY on the server."
            ),
        ) from exc


# ---------------------------------------------------------------------------
# RBAC dependency factory
# ---------------------------------------------------------------------------


def require_role(min_role: str) -> Callable[..., Any]:
    """Return a FastAPI dependency that requires the caller to have at least
    ``min_role`` on the trip identified by the ``trip_id`` path parameter.

    This checks the ``trip_members`` table via Supabase (RLS-enforced).
    Non-members receive 404 to prevent information leakage.
    """
    hierarchy = {"viewer": 1, "editor": 2, "owner": 3}
    min_level = hierarchy[min_role]

    async def _check(
        request: Request,
        user: dict[str, Any] = Depends(get_current_user),
        supabase=Depends(get_supabase_service_client_dep),
    ) -> dict[str, Any]:
        trip_id = request.path_params.get("trip_id", "")
        if not trip_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )

        # Check trip existence + soft-delete status.
        # supabase-py returns None (not an APIResponse) when maybe_single()
        # matches zero rows, so never dereference the result without a check.
        trip_resp = await run_supabase(
            lambda: supabase.from_("trips").select("id, deleted_at, owner_id").eq("id", trip_id).maybe_single().execute()
        )
        trip = trip_resp.data if trip_resp else None
        if not trip or trip.get("deleted_at"):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )

        # Owner bypasses role check.
        if trip["owner_id"] == user["id"]:
            return {"role": "owner", "trip_id": trip_id, "user_id": user["id"]}

        # Check membership. The same None-on-zero-rows rule applies here.
        member_resp = await run_supabase(
            lambda: supabase.from_("trip_members").select("role, user_id").eq("trip_id", trip_id).eq("user_id", user["id"]).maybe_single().execute()
        )
        member = member_resp.data if member_resp else None
        if not member:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )

        role_level = hierarchy.get(member["role"], 0)
        if role_level < min_level:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires role '{min_role}', you are '{member['role']}'",
            )
        return {"role": member["role"], "trip_id": trip_id, "user_id": user["id"]}

    return _check


# ---------------------------------------------------------------------------
# Rate-limit dependencies
# ---------------------------------------------------------------------------


async def rate_limit_disabled(_request: Request) -> RateLimitResult:
    """Test-only dependency that always allows the request through."""
    return RateLimitResult(allowed=True, limit=9999, remaining=9999, reset_at=0)


async def rate_limit_auth(
    request: Request,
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
) -> RateLimitResult:
    identifier = request.client.host if request.client else "unknown"
    return await limiter.check(
        scope="register",
        identifier=identifier,
        limit=100,
        window_seconds=3600,
    )


async def rate_limit_refresh(
    request: Request,
) -> RateLimitResult:
    identifier = request.client.host if request.client else "unknown"
    return await limiter.check(
        scope="refresh",
        identifier=identifier,
        limit=30,
        window_seconds=60,
    )


def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Dependency that requires the caller to be a site admin.

    Admin status is stored in the ``profiles`` table (``is_admin`` column).
    """
    if not user.get("is_admin", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required",
        )
    return user
