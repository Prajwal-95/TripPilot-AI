"""FastAPI application entrypoint."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import router as v1_router
from app.core.config import settings
from app.core.errors import register_error_handlers
from app.core.logging import (
    configure_logging,
    get_logger,
    install_record_factory,
    new_request_id,
    request_id,
    set_user_id,
)
from app.integrations.cache import close_cache, set_cache
from app.models import Base  # noqa: F401  (register models)

configure_logging("DEBUG" if settings.debug else "INFO")
install_record_factory()
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Connect Redis (real instance in tests too).
    import redis.asyncio as redis

    cache = redis.from_url(settings.redis_url, decode_responses=False, protocol=2)
    set_cache(cache)
    logger.info("startup app=%s version=%s", settings.app_name, settings.app_version)
    yield
    await close_cache()
    logger.info("shutdown")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins.split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_error_handlers(app)
app.include_router(v1_router)


@app.middleware("http")
async def add_request_id(request: Request, call_next: Any) -> Response:
    rid = request.headers.get("X-Request-ID") or new_request_id()
    request.state.request_id = rid
    request_id.set(rid)
    set_user_id(None)
    response = await call_next(request)
    response.headers["X-Request-ID"] = rid
    return response  # type: ignore[no-any-return]


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok", "version": settings.app_version}


@app.get("/ready", tags=["health"])
async def ready() -> dict[str, str]:
    return {"status": "ready"}


@app.get("/version", tags=["health"])
async def version() -> dict[str, str]:
    return {"name": settings.app_name, "version": settings.app_version}
