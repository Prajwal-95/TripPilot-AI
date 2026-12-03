"""Supabase client manager (server-side, service role key).

Lazy, cached client following the same pattern as ``app.integrations.cache``
(``get_supabase`` / ``set_supabase`` / ``supabase_scope``) so tests can inject
a mock client.

Supabase-py is synchronous, so every call is executed off the event loop via
``asyncio.to_thread`` to keep FastAPI async endpoints non-blocking.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import ParamSpec, TypeVar

from supabase import Client, create_client

from app.core import config as _config
from app.core.logging import get_logger
from app.core.supabase import _clean_supabase_url

logger = get_logger(__name__)

P = ParamSpec("P")
T = TypeVar("T")

_supabase: Client | None = None


def get_supabase() -> Client:
    """Return the active Supabase client (or raise if not configured)."""
    global _supabase
    settings = _config.settings
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError(
            "supabase not initialised; set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY"
        )
    if _supabase is None:
        _supabase = create_client(_clean_supabase_url(settings.supabase_url), settings.supabase_service_role_key)
    return _supabase


def set_supabase(client: Client | None) -> None:
    """Swap the active Supabase client (used by tests to inject a mock)."""
    global _supabase
    _supabase = client


@asynccontextmanager
async def supabase_scope(client: Client | None) -> AsyncIterator[Client]:
    """Context manager that temporarily swaps the Supabase client."""
    previous = _supabase
    set_supabase(client)
    try:
        yield client if client is not None else previous  # type: ignore[misc]
    finally:
        set_supabase(previous)


async def run_supabase(func: Callable[P, T], *args: P.args, **kwargs: P.kwargs) -> T:
    """Run a synchronous Supabase call off the event loop."""
    return await asyncio.to_thread(func, *args, **kwargs)
