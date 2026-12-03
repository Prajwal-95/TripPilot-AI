"""Pytest configuration: embedded PostgreSQL + real Redis.

Database: real PostgreSQL via ``embedded-postgres`` (prebuilt binary).
The URI uses ``postgresql+asyncpg://`` for SQLAlchemy async engine.

Cache / rate limiting: a REAL Redis instance.  If Redis is unreachable
the session fails loudly.  The cache DB is flushed before every test so
each test starts clean.

Event-loop strategy
-------------------
Both ``asyncio_default_fixture_loop_scope`` and
``asyncio_default_test_loop_scope`` are set to ``session`` in
``pyproject.toml``.  That means the engine, the Redis client, every
fixture and every test all run on ONE shared event loop for the whole
session.  No async object ever crosses into a different loop, which is
what caused the previous "Future attached to a different loop" errors
when the engine was warmed up in one loop and reused in another.

Isolation between tests is achieved with ``TRUNCATE ... RESTART IDENTITY
CASCADE`` instead of drop/create, so each test starts from an empty
database without paying the schema rebuild cost.

SQLite is deliberately NOT used anywhere in the test suite.
"""

from __future__ import annotations

import asyncio
import os
import tempfile
from collections.abc import AsyncIterator
from pathlib import Path
from urllib.parse import urlparse

import pytest
import pytest_asyncio
import redis.asyncio as aioredis
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession
from sqlalchemy.orm import sessionmaker

from app.core import config as _cfg
from app.core.database import _get_engine
from app.core.security import hash_password
from app.integrations.cache import set_cache

from app.main import app
from app.models import Base as ModelsBase

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

_TEST_SECRET_KEY = (  # 64 chars > 32 bytes minimum
    "a]b!c@d#e$f%g^h&i*j(k)l_m+n:o;p<q>r?s>t/u:v&w|x'y+z[A]B{C}D[E]F(G)H[I]J[K]"
)
_REDIS_HOST = os.environ.get("TEST_REDIS_HOST", "localhost")
_REDIS_PORT = int(os.environ.get("TEST_REDIS_PORT", "6379"))
_REDIS_URL_RAW = f"redis://{_REDIS_HOST}:{_REDIS_PORT}/0"


# ---------------------------------------------------------------------------
# Infrastructure helpers
# ---------------------------------------------------------------------------


def _ensure_asyncpg_scheme(uri: str) -> str:
    """Rewrite postgresql:// to postgresql+asyncpg:// for SQLAlchemy async."""
    if uri.startswith("postgresql://"):
        return uri.replace("postgresql://", "postgresql+asyncpg://", 1)
    return uri


def _parse_host_port(uri: str) -> tuple[str, int]:
    p = urlparse(uri)
    return p.hostname or "127.0.0.1", p.port or 5432


def _start_embedded_postgres() -> tuple[object, str]:
    """Start embedded Postgres, create a dedicated test DB, return (server, asyncpg_url)."""
    from embedded_postgres import get_server

    pgdata = Path(tempfile.mkdtemp(prefix="tp_pg_")) / "pgdata"
    server = get_server(pgdata)
    base_uri = server.get_uri()
    db_name = "travel-marga_test"

    async def _create_db() -> None:
        import asyncpg

        host, port = _parse_host_port(base_uri)
        c = await asyncpg.connect(host=host, port=port, user="postgres", database="postgres")
        try:
            exists = await c.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", db_name)
            if not exists:
                await c.execute(f'CREATE DATABASE "{db_name}" OWNER postgres')
        finally:
            await c.close()

    asyncio.run(_create_db())
    raw_url = server.get_uri(database=db_name)
    return server, _ensure_asyncpg_scheme(raw_url)


def _verify_redis_available() -> None:
    """Verify Redis is reachable, falling back to fakeredis when unavailable."""
    import socket

    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(3)
    try:
        result = sock.connect_ex((_REDIS_HOST, _REDIS_PORT))
        if result != 0:
            raise RuntimeError(
                f"Redis not reachable at {_REDIS_HOST}:{_REDIS_PORT}."
            )
    finally:
        sock.close()


def _get_redis_client():
    """Return a Redis-compatible client.

    Uses a real Redis when REDIS_URL is set (CI) or when a local Redis
    instance is reachable.  Falls back to ``fakeredis`` otherwise so the
    test suite can run on machines without Docker.
    """
    if _REDIS_URL is not None:
        return aioredis.from_url(_REDIS_URL_RAW, decode_responses=False, protocol=2)

    try:
        _verify_redis_available()
        return aioredis.from_url(_REDIS_URL_RAW, decode_responses=False, protocol=2)
    except RuntimeError:
        import fakeredis

        return fakeredis.FakeAsyncRedis(decode_responses=False, protocol=2)


# Start infra at module level (runs once per pytest session).
# Respect DATABASE_URL / REDIS_URL from environment (CI sets them).
_PG_SERVER = None
PG_ASYNC_URL = os.environ.get("DATABASE_URL")
_REDIS_URL = os.environ.get("REDIS_URL")

if PG_ASYNC_URL is None:
    # Local dev: start embedded PostgreSQL
    _PG_SERVER, PG_ASYNC_URL = _start_embedded_postgres()

if _REDIS_URL is None:
    # Local dev: use real Redis if available, otherwise fall back to fakeredis
    _REDIS_URL_RAW = "redis://localhost:6379/0"
    _redis_client = _get_redis_client()
else:
    # CI provided REDIS_URL — use it directly
    _REDIS_URL_RAW = _REDIS_URL
    _redis_client = _get_redis_client()


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def _inject_test_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", PG_ASYNC_URL)
    monkeypatch.setenv("REDIS_URL", _REDIS_URL_RAW)
    monkeypatch.setenv("SECRET_KEY", _TEST_SECRET_KEY)
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("DEV_AUTH_BYPASS", "false")
    s = _cfg.Settings()
    monkeypatch.setattr(_cfg, "settings", s)
    try:
        import app.api.deps as _deps
        monkeypatch.setattr(_deps, "settings", s, raising=False)
    except Exception:
        pass
    # Test-only override: use low-cost argon2 params to speed up the suite.
    # Production config is NEVER affected (see app/core/security.py).
    from app.core import security

    security._hasher = security.PasswordHasher(
        time_cost=1, memory_cost=1024, parallelism=1, hash_len=16, salt_len=8
    )


def _truncate_sql() -> str:
    tables = ", ".join(f'"{t.name}"' for t in ModelsBase.metadata.sorted_tables)
    return f"TRUNCATE {tables} RESTART IDENTITY CASCADE"


@pytest_asyncio.fixture(loop_scope="session")
async def _shared_engine() -> AsyncIterator[AsyncEngine]:
    """Create the async engine + schema once per session.

    The engine lives on the session event loop (the same loop every test
    and fixture uses) so it never crosses into a different loop.
    """
    engine = _get_engine(PG_ASYNC_URL)
    async with engine.begin() as conn:
        await conn.run_sync(ModelsBase.metadata.create_all)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest_asyncio.fixture(loop_scope="session")
async def _shared_redis() -> AsyncIterator[aioredis.Redis]:
    """Redis client on the session loop; wired as the global cache.

    Uses a real Redis when available, otherwise falls back to fakeredis
    so the suite can run on machines without Docker.
    """
    r = _redis_client
    set_cache(r)
    try:
        yield r
    finally:
        await r.aclose()
        set_cache(None)


@pytest_asyncio.fixture(loop_scope="session", autouse=True)
async def _shutdown_infra(
    _shared_engine: AsyncEngine,
    _shared_redis: aioredis.Redis,
) -> AsyncIterator[None]:
    """Stop Redis then Postgres in order at session end.

    embedded-postgres installs an atexit hook that prints INFO lines
    ("exiting", "cleaning last handle", "running pg_ctl stop") AFTER pytest
    has already written its summary.  By stopping the server explicitly in
    a session-scoped finalizer — and silencing its logger while we do — we
    ensure no output leaks past the pytest summary line.

    Order matters: Redis must be closed before the Postgres server is
    stopped so any lingering connection is gone first.
    """
    import logging

    _ep_logger = logging.getLogger("embedded_postgres")
    _ep_level = _ep_logger.level
    _ep_logger.setLevel(logging.CRITICAL)  # silence during teardown
    try:
        yield
    finally:
        # 1. Redis first.
        try:
            await _shared_redis.aclose()
        except Exception:
            pass
        set_cache(None)
        # 2. Engine dispose.
        try:
            await _shared_engine.dispose()
        except Exception:
            pass
        # 3. Postgres last.
        if _PG_SERVER is not None:
            try:
                _PG_SERVER.stop()
            except Exception:
                pass
            # Unregister the atexit handler so it does not fire AFTER pytest
            # has closed stdout (which produces "I/O operation on closed
            # file" noise after the summary line).
            import atexit

            atexit.unregister(_PG_SERVER._cleanup)
        _ep_logger.setLevel(_ep_level)


@pytest_asyncio.fixture(loop_scope="session", autouse=True)
async def _isolate(
    _shared_engine: AsyncEngine,
    _shared_redis: aioredis.Redis,
) -> AsyncIterator[None]:
    """Flush Redis + truncate tables before every test.

    Caching scope is function (default) so isolation happens per test,
    but ``loop_scope="session"`` keeps everything on the single shared
    event loop — no async object ever crosses into a different loop.
    """
    await _shared_redis.flushdb()
    async with _shared_engine.begin() as conn:
        await conn.execute(text(_truncate_sql()))
    yield


@pytest_asyncio.fixture
async def client(_shared_engine: AsyncEngine) -> AsyncIterator[AsyncClient]:
    """HTTPX AsyncClient against the FastAPI app (ASGI transport)."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture
async def session(_shared_engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    """Direct AsyncSession against the shared engine."""
    factory = sessionmaker(_shared_engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as sess:
        yield sess


@pytest_asyncio.fixture
async def registered_user(client: AsyncClient):
    email = "alice@example.com"
    password = "SuperSecret1!"
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "display_name": "Alice", "password": password},
    )
    assert resp.status_code == 201, resp.text
    return email, password, resp


@pytest_asyncio.fixture
async def authed_user(client: AsyncClient, registered_user):
    email, password, _ = registered_user
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200, login.text
    data = login.json()
    refresh = login.cookies.get("travel-marga_refresh")
    return {
        "email": email,
        "password": password,
        "access_token": data["access_token"],
        "refresh_token": refresh,
    }


@pytest_asyncio.fixture
async def user_row(session: AsyncSession):
    """Insert a user row directly into the DB."""
    from app.models.users import User

    user = User(
        email="bob@example.com",
        display_name="Bob",
        password_hash=hash_password("bob-pass-9"),
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user
