"""Supabase client module for Travel Marga backend.

Provides:
- ``get_supabase_service_client()`` — admin client with service role key (bypasses RLS).
- ``get_supabase_user_client(access_token)`` — user-scoped client that respects RLS.
- ``verify_supabase_jwt(access_token)`` — verifies a Supabase JWT and returns the user.

All synchronous Supabase calls are executed off the event loop via
``asyncio.to_thread`` so FastAPI async endpoints stay non-blocking.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Any, ParamSpec, TypeVar

from supabase import Client, create_client

from app.core import config as _config
from app.core.logging import get_logger

logger = get_logger(__name__)

P = ParamSpec("P")
T = TypeVar("T")

_service_client: Client | None = None


def _clean_supabase_url(url: str) -> str:
    """Strip trailing /rest/v1 or /rest/v1/ from Supabase URL.

    The supabase-py client appends /rest/v1 to the base URL, so a URL that
    already ends with /rest/v1 would produce a double path (e.g.
    https://x.supabase.co/rest/v1/rest/v1/...).
    """
    while url.endswith("/rest/v1") or url.endswith("/rest/v1/"):
        url = url[: -len("/rest/v1")] if url.endswith("/rest/v1") else url[: -len("/rest/v1/")]
    return url


def get_supabase_service_client() -> Client:
    """Return the cached Supabase service-role client (bypasses RLS).

    Server-side only. Never expose the service role key to the browser.
    """
    settings = _config.settings
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError(
            "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in the environment"
        )
    global _service_client
    if _service_client is None:
        _service_client = create_client(
            _clean_supabase_url(settings.supabase_url), settings.supabase_service_role_key
        )
    return _service_client


def get_supabase_user_client(access_token: str) -> Client:
    """Return a Supabase client scoped to an authenticated user.

    The client carries the user's JWT so RLS policies are enforced on every
    query. Suitable for frontend-backed requests where the access token is
    passed in the Authorization header.
    """
    settings = _config.settings
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise RuntimeError(
            "SUPABASE_URL and SUPABASE_ANON_KEY must be set in the environment"
        )
    client = create_client(_clean_supabase_url(settings.supabase_url), settings.supabase_anon_key)
    client.auth.set_session(access_token, "")
    return client


def set_supabase_service_client(client: Client | None) -> None:
    """Swap the active service client (tests use this to inject a mock)."""
    global _service_client
    _service_client = client


@asynccontextmanager
async def supabase_service_scope(client: Client | None) -> AsyncIterator[Client]:
    """Temporarily swap the Supabase service client (for tests)."""
    previous = _service_client
    set_supabase_service_client(client)
    try:
        yield client if client is not None else previous  # type: ignore[misc]
    finally:
        set_supabase_service_client(previous)


def verify_supabase_jwt(access_token: str) -> dict[str, Any] | None:
    """Verify a Supabase JWT and return the user payload, or None if invalid.

    Uses the service-role client to call ``auth.admin.get_user_by_id`` which
    validates the JWT signature and expiry without making a network round-trip
    to the client-facing auth endpoint.
    """
    try:
        client = get_supabase_service_client()
        user_response = client.auth.get_user(access_token)
        if user_response.user is None:
            return None
        return {
            "id": user_response.user.id,
            "email": user_response.user.email,
            "aud": user_response.user.aud,
            "role": user_response.user.role,
            "app_metadata": user_response.user.app_metadata or {},
            "user_metadata": user_response.user.user_metadata or {},
        }
    except Exception as exc:  # noqa: BLE001
        logger.warning("supabase_jwt_verification_failed error=%s", exc)
        return None


async def verify_supabase_jwt_async(access_token: str) -> dict[str, Any] | None:
    """Async wrapper around ``verify_supabase_jwt``."""
    return await asyncio.to_thread(verify_supabase_jwt, access_token)


async def run_supabase(func: Callable[P, T], *args: P.args, **kwargs: P.kwargs) -> T:
    """Run a synchronous Supabase call off the event loop."""
    return await asyncio.to_thread(func, *args, **kwargs)


def supabase_json_error(exc: Exception) -> str:
    """Extract a human-readable error message from a Supabase exception."""
    try:
        body = getattr(exc, "body", None)
        if body:
            parsed = json.loads(body) if isinstance(body, str) else body
            if isinstance(parsed, dict):
                return parsed.get("message", str(exc))
    except Exception:  # noqa: BLE001
        pass
    return str(exc)
