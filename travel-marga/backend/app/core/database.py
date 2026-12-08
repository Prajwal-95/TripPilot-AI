"""Database engine and session management.

The engine is selected from `settings.database_url`. Both production and tests
use `postgresql+asyncpg://...` via embedded PostgreSQL.

Engines are created lazily and cached by URL so that test fixtures which
monkeypatch `settings` (and therefore `settings.database_url`) can swap the
database without restarting the process.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core import config as _config

_engines: dict[str, AsyncEngine] = {}

# Supabase DB URLs are usually driver-less ``postgresql://``. SQLAlchemy 2.1
# resolves those to psycopg, whose async mode cannot use Windows' default
# Proactor event loop. asyncpg is already a project dependency and works in
# both the test suite and production, so make the async driver explicit.
_ASYNC_DRIVER_BY_SCHEME = {
    "postgresql": "postgresql+asyncpg",
    "postgres": "postgresql+asyncpg",
    "postgresql+psycopg": "postgresql+asyncpg",
    "postgresql+psycopg2": "postgresql+asyncpg",
}
_SUPABASE_HOST_SUFFIXES = (".supabase.co", ".supabase.net", ".supabase.com")
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def normalize_async_database_url(url: str) -> str:
    """Return a URL that SQLAlchemy's async engine can connect with.

    - ``postgresql://`` / ``postgresql+psycopg://`` → ``postgresql+asyncpg://``
    - Supabase hosts get ``ssl=require`` (asyncpg does **not** accept the
      ``sslmode`` query parameter that libpq/psycopg uses).
    """
    parts = urlsplit(url)
    drivername = _ASYNC_DRIVER_BY_SCHEME.get(parts.scheme, parts.scheme)

    # Preserve explicit query params while translating libpq's sslmode.
    if "sslmode=" in parts.query or "ssl=" in parts.query:
        pairs = []
        for pair in parts.query.split("&"):
            if not pair:
                continue
            key, _, value = pair.partition("=")
            if key == "sslmode":
                key = "ssl"
            pairs.append(f"{key}={value}")
        query = "&".join(pairs)
    else:
        pairs = [pair for pair in parts.query.split("&") if pair]
        host = (parts.hostname or "").lower()
        if (
            host
            and host not in _LOCAL_HOSTS
            and host.endswith(_SUPABASE_HOST_SUFFIXES)
        ):
            pairs.append("ssl=require")
        query = "&".join(pairs)
    # Rebuild from parsed parts so an existing query is replaced, not appended.
    return parts._replace(scheme=drivername, query=query).geturl()


def _get_engine(url: str) -> AsyncEngine:
    normalized = normalize_async_database_url(url)
    if normalized not in _engines:
        kwargs: dict[str, object] = {
            "echo": _config.settings.debug,
            "future": True,
            # ``pool_pre_ping`` pings connections on every pool checkout.
            # asyncpg is a pure-async driver whose ``Connection.ping()`` runs
            # ``await_()`` synchronously, which raises
            # ``MissingGreenlet`` outside a ``greenlet_spawn`` context (see
            # the ``do_ping`` path in ``sqlalchemy.dialects.postgresql.asyncpg``).
            # Disable it for asyncpg so checkouts never raise
            # ``MissingGreenlet``; other drivers keep pre-ping.
            "pool_pre_ping": "asyncpg" not in normalized,
        }
        _engines[normalized] = create_async_engine(normalized, **kwargs)
    return _engines[normalized]


def _get_session_factory(url: str) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(
        _get_engine(url),
        class_=AsyncSession,
        expire_on_commit=False,
        autocommit=False,
        autoflush=False,
    )


async def get_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency that yields a transactional session."""
    factory = _get_session_factory(        _config.settings.effective_database_url)
    async with factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db() -> None:
    """Create all tables (used in dev/test; production uses Alembic)."""
    from app.models import Base  # noqa: WPS433  (lazy import to avoid cycles)

    async with _get_engine(        _config.settings.effective_database_url).begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


@asynccontextmanager
async def session_scope() -> AsyncIterator[AsyncSession]:
    """Convenience context manager for non-FastAPI code."""
    factory = _get_session_factory(        _config.settings.effective_database_url)
    async with factory() as session:
        yield session
