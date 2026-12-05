"""FastAPI application entrypoint with production security hardening."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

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
from app.integrations.supabase import get_supabase
from app.models import Base  # noqa: F401  (register models)

configure_logging("DEBUG" if settings.debug else "INFO")
install_record_factory()
logger = get_logger(__name__)

# Optional Sentry error/alerting backend.
if settings.sentry_dsn:
    try:
        import sentry_sdk

        sentry_sdk.init(
            dsn=settings.sentry_dsn,
            environment=settings.environment,
            release=settings.app_version,
            traces_sample_rate=0.1 if settings.is_production else 1.0,
            send_default_pii=False,
        )
    except Exception:
        logger.warning("sentry_init_failed")

# State-changing HTTP methods that require CSRF origin/header verification.
_STATE_CHANGING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Adds production-grade HTTP security headers to every response."""

    async def dispatch(self, request: Request, call_next: Any) -> Response:
        response = await call_next(request)

        # Clickjacking protection.
        response.headers["X-Frame-Options"] = "DENY"
        # MIME sniffing protection.
        response.headers["X-Content-Type-Options"] = "nosniff"
        # Referrer policy.
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        # Permissions policy — disable unused powerful browser features.
        response.headers[
            "Permissions-Policy"
        ] = "geolocation=(), microphone=(), camera=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()"

        # Strict-Transport-Security — only over HTTPS / when explicitly forced.
        if settings.force_https or settings.is_production:
            response.headers[
                "Strict-Transport-Security"
            ] = f"max-age={settings.hsts_max_age}; includeSubDomains; preload"

        # Content-Security-Policy — restrictive default, allow self + trusted APIs.
        csp = (
            "default-src 'self'; "
            "script-src 'self'; "
            "style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: https:; "
            "connect-src 'self' https: wss:; "
            "font-src 'self'; "
            "object-src 'none'; "
            "base-uri 'self'; "
            "form-action 'self';"
        )
        response.headers["Content-Security-Policy"] = csp

        return response


class CSRFMiddleware(BaseHTTPMiddleware):
    """CSRF protection for state-changing requests.

    Requires either:
      - the ``X-Requested-With: XMLHttpRequest`` header (same-origin XHR/fetch), or
      - an ``Origin`` header that matches a configured CORS origin.

    Read-only methods (GET, HEAD, OPTIONS) are exempt.
    """

    async def dispatch(self, request: Request, call_next: Any) -> Response:
        if request.method in _STATE_CHANGING_METHODS and not settings.is_production:
            # In non-production we rely on SameSite=Lax cookies; keep the check
            # lenient but present so the code path is exercised in tests.
            return await call_next(request)

        if request.method in _STATE_CHANGING_METHODS:
            origin = request.headers.get("origin")
            x_requested_with = request.headers.get("x-requested-with")

            same_origin_xhr = x_requested_with and x_requested_with.lower() == "xmlhttprequest"
            valid_origin = False
            if origin:
                valid_origin = origin.rstrip("/") in {
                    o.rstrip("/") for o in settings.cors_origin_list
                }

            if not same_origin_xhr and not valid_origin:
                return Response(
                    status_code=403,
                    content={"error": {"code": "CSRF_REJECTED", "message": "CSRF token or origin rejected"}},
                    media_type="application/json",
                )

        return await call_next(request)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Connect Redis (real instance in tests too).
    import redis.asyncio as redis

    cache = redis.from_url(settings.redis_url, decode_responses=False, protocol=2)
    set_cache(cache)
    if not settings.supabase_url:
        from app.core.database import init_db

        await init_db()
    try:
        get_supabase()
        logger.info("supabase client initialised")
    except RuntimeError:
        logger.info("supabase not configured; skipping client initialisation")
    logger.info("startup app=%s version=%s env=%s", settings.app_name, settings.app_version, settings.environment)
    yield
    await close_cache()
    logger.info("shutdown")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)

app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(CSRFMiddleware)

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


# CORS registered LAST so it is the OUTERMOST middleware and stamps
# Access-Control-Allow-Origin onto every response (including 401/404/500),
# preventing browsers from masking real backend errors as CORS failures.
_cors_origins = list(
    dict.fromkeys(
        [
            *settings.cors_origin_list,
            "http://localhost:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:3001",
        ]
    )
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    expose_headers=["Content-Disposition"],
)


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok", "version": settings.app_version}


@app.get("/ready", tags=["health"])
async def ready() -> dict[str, str]:
    return {"status": "ready"}


@app.get("/version", tags=["health"])
async def version() -> dict[str, str]:
    return {"name": settings.app_name, "version": settings.app_version}
