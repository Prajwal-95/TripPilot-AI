"""Shared API dependencies (current user, Supabase client, rate limiting, RBAC)."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from typing import Annotated, Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy import select

from app.core.config import settings
from app.core.database import get_db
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


class CurrentUser(dict):
    """User payload that supports BOTH dict and attribute access.

    Historically ``get_current_user`` returned a plain ``dict`` and newer
    endpoints use ``user["id"]`` / ``user.get("id")``.  Many older endpoints
    were written against a SQLAlchemy ``User`` object and use ``user.id`` /
    ``user.email``.  This subclass bridges the two worlds:

    * ``user["id"]``, ``user.get("id")``, ``"id" in user`` — normal dict use.
    * ``user.id``, ``user.email``, ... — attribute access; missing optional
      fields return ``None`` instead of raising ``AttributeError``.
    * ``isinstance(user, dict)`` is ``True`` (it *is* a dict subclass), so any
      code or test that type-checks against ``dict`` keeps working.

    Dunder lookups (``__deepcopy__``, ``__getstate__``, ...) still raise
    ``AttributeError`` so ``copy``/``pickle`` behave normally.
    """

    def __getattr__(self, name: str) -> Any:
        # Only invoked when normal attribute lookup fails.  Protect dunder
        # protocol lookups so copy/pickle/serialization don't see phantom attrs.
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        try:
            return self[name]
        except KeyError:
            return None

    def __setattr__(self, name: str, value: Any) -> None:
        self[name] = value

    def __delattr__(self, name: str) -> None:
        try:
            del self[name]
        except KeyError as exc:  # pragma: no cover - defensive
            raise AttributeError(name) from exc


# Re-export for convenience.
RateLimit = Annotated[RateLimitResult, Depends]


async def _verify_local_jwt(token: str) -> dict[str, Any] | None:
    """Verify a local JWT (HS256 signed with app secret)."""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
        if payload.get("type") not in ("access", "refresh"):
            return None
        user_id = payload.get("sub")
        if not user_id:
            return None
        user: dict[str, Any] = {"id": user_id, "user_id": user_id}
        # Carry the email claim (present on locally-issued access tokens) so
        # attribute access such as ``user.email`` resolves without a DB hit.
        email = payload.get("email")
        if email:
            user["email"] = email
        # Carry optional profile claims so ``/profiles/me`` can derive a display
        # name / avatar straight from the token (no ``users`` table lookup).
        display_name = payload.get("display_name")
        if display_name:
            user["display_name"] = display_name
        avatar_url = payload.get("avatar_url")
        if avatar_url:
            user["avatar_url"] = avatar_url
        user_metadata = payload.get("user_metadata")
        if user_metadata:
            user["user_metadata"] = user_metadata
        return user
    except jwt.PyJWTError:
        return None


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> CurrentUser:
    """Resolve a Supabase JWT or local JWT bearer token to a user payload, else 401.

    Tries Supabase JWT first (production), then falls back to local JWT (tests).
    Always strict - a missing or invalid token always results in a 401.

    Returns a :class:`CurrentUser` (a ``dict`` subclass) so both
    ``user["id"]`` and ``user.id`` styles work across the codebase.
    """
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials

    # Try Supabase JWT first (production)
    user = await verify_supabase_jwt_async(token)
    if user is not None:
        user["access_token"] = token
        set_user_id(user["id"])
        return CurrentUser(user)

    # Fall back to local JWT (tests)
    user = await _verify_local_jwt(token)
    if user is not None:
        user["access_token"] = token
        set_user_id(user["id"])
        return CurrentUser(user)

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )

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


def is_valid_uuid(value: str) -> bool:
    """Return ``True`` when ``value`` is a well-formed UUID string.

    Trip ids are stored as native ``uuid`` columns in the live (Supabase/
    Postgres) database.  Passing a non-UUID string (e.g. a stale mock id like
    ``trip_1796484434534`` left over from offline/demo mode) to such a column
    raises a Postgres ``invalid input syntax for type uuid`` ``DataError`` which
    surfaces as an unhandled ``500``.  Guarding the format up front lets us
    return a clean ``404 Not Found`` instead.
    """
    if not value:
        return False
    try:
        uuid.UUID(str(value))
    except (ValueError, AttributeError, TypeError):
        return False
    return True


def require_role(min_role: str) -> Callable[..., Any]:
    """Return a FastAPI dependency that requires the caller to have at least
    ``min_role`` on the trip identified by the ``trip_id`` path parameter.

    Membership is resolved against the SQLAlchemy database first (the store the
    consuming routes read/write through ``get_db``).  If the trip is not present
    there — e.g. it was created through a Supabase-backed route — the check
    falls back to Supabase (RLS/service client).  Non-members receive 404 to
    prevent information leakage.

    The return value is a :class:`CurrentUser` (a ``dict`` subclass) so both
    ``member["role"]`` and ``member.role`` styles work.
    """
    hierarchy = {"viewer": 1, "member": 2, "editor": 3, "host": 4, "owner": 5}
    min_level = hierarchy[min_role]

    async def _check(
        request: Request,
        user: CurrentUser = Depends(get_current_user),
        db=Depends(get_db),
        supabase=Depends(get_supabase_service_client_dep),
    ) -> CurrentUser:
        from app.models.members import TripMember
        from app.models.trips import Trip

        trip_id = request.path_params.get("trip_id", "")
        if not trip_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )

        # Reject non-UUID ids (e.g. stale ``trip_*`` mock ids) before they reach
        # the Postgres ``uuid`` column and trigger a 500 ``DataError``.
        if not is_valid_uuid(trip_id):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )

        user_id = user["id"]

        # Carry the caller's identity (email / display_name / avatar /
        # user_metadata) into the role-scoped payload so downstream endpoints can
        # read it directly instead of querying the (non-existent) public.users
        # table. ``user`` here is the full payload from ``get_current_user``.
        identity_keys = ("email", "display_name", "avatar_url", "user_metadata")

        def _scoped(role_value: str) -> CurrentUser:
            scoped = CurrentUser(role=role_value, trip_id=trip_id, user_id=user_id)
            for key in identity_keys:
                value = user.get(key)
                if value is not None:
                    scoped[key] = value
            return scoped

        # --- Primary: SQLAlchemy (matches the routes that use get_db) --------
        trip = await db.get(Trip, trip_id)
        if trip is not None:
            if trip.deleted_at is not None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Trip not found",
                )
            # Owner bypasses role check.
            if trip.owner_id == user_id:
                return _scoped("owner")

            member = (
                await db.execute(
                    select(TripMember).where(
                        TripMember.trip_id == trip_id,
                        TripMember.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if member is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Trip not found",
                )
            role_value = member.role.value if hasattr(member.role, "value") else member.role
            role_level = hierarchy.get(role_value, 0)
            if role_level < min_level:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Requires role '{min_role}', you are '{role_value}'",
                )
            return _scoped(role_value)

        # --- Fallback: Supabase (trips created via Supabase-backed routes) ---
        if supabase is not None:
            trip_resp = await run_supabase(
                lambda: supabase.from_("trips").select("id, deleted_at, owner_id").eq("id", trip_id).maybe_single().execute()
            )
            trip_data = trip_resp.data if trip_resp else None
            if trip_data and not trip_data.get("deleted_at"):
                if trip_data["owner_id"] == user_id:
                    return _scoped("owner")
                member_resp = await run_supabase(
                    lambda: supabase.from_("trip_members").select("role, user_id").eq("trip_id", trip_id).eq("user_id", user_id).maybe_single().execute()
                )
                member_data = member_resp.data if member_resp else None
                if member_data:
                    role_value = member_data["role"]
                    role_level = hierarchy.get(role_value, 0)
                    if role_level < min_level:
                        raise HTTPException(
                            status_code=status.HTTP_403_FORBIDDEN,
                            detail=f"Requires role '{min_role}', you are '{role_value}'",
                        )
                    return _scoped(role_value)

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Trip not found",
        )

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
