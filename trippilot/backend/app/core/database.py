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

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core import config as _config

_engines: dict[str, AsyncEngine] = {}


def _get_engine(url: str) -> AsyncEngine:
    if url not in _engines:
        kwargs: dict[str, object] = {
            "echo": _config.settings.debug,
            "future": True,
            "pool_pre_ping": True,
        }
        _engines[url] = create_async_engine(url, **kwargs)
    return _engines[url]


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
    factory = _get_session_factory(_config.settings.database_url)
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

    async with _get_engine(_config.settings.database_url).begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


@asynccontextmanager
async def session_scope() -> AsyncIterator[AsyncSession]:
    """Convenience context manager for non-FastAPI code."""
    factory = _get_session_factory(_config.settings.database_url)
    async with factory() as session:
        yield session
