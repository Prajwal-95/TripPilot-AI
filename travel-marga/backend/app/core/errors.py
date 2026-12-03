"""Domain error types and FastAPI exception handlers."""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError as PydanticValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import Response

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

# The browser origin used by the local frontend. It must also be present on
# error responses, otherwise the browser masks the real 4xx/500 as a CORS
# failure. CORSMiddleware covers normal responses; the helpers below cover
# responses produced directly by exception handlers (including 500s, which
# Starlette's ServerErrorMiddleware builds outside the middleware stack).
_DEFAULT_CORS_ORIGIN = "http://localhost:3000"


def _allowed_origins() -> list[str]:
    return list(
        dict.fromkeys(
            [
                *settings.cors_origin_list,
                _DEFAULT_CORS_ORIGIN,
                "http://127.0.0.1:3000",
            ]
        )
    )


def with_cors(request: Request | None, response: Response) -> Response:
    """Stamp CORS headers onto an error response."""
    origin = request.headers.get("origin") if request is not None else None
    allowed = _allowed_origins()
    allow_origin = origin if origin and origin in allowed else _DEFAULT_CORS_ORIGIN
    response.headers["Access-Control-Allow-Origin"] = allow_origin
    response.headers["Access-Control-Allow-Credentials"] = "true"
    response.headers["Vary"] = "Origin"
    return response


class AppError(Exception):
    """Base application error with a machine-readable code."""

    def __init__(
        self, code: str, message: str, status_code: int = 400, details: dict[str, Any] | None = None
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}

    def to_response(self, request: Request | None = None) -> JSONResponse:
        response = JSONResponse(
            status_code=self.status_code,
            content={
                "error": {"code": self.code, "message": self.message, "details": self.details}
            },
        )
        return with_cors(request, response)  # type: ignore[return-value]


class ValidationError(AppError):
    def __init__(
        self, message: str = "Validation failed", details: dict[str, Any] | None = None
    ) -> None:
        super().__init__("VALIDATION_ERROR", message, status.HTTP_400_BAD_REQUEST, details)


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Unauthorized") -> None:
        super().__init__("UNAUTHORIZED", message, status.HTTP_401_UNAUTHORIZED)


class ForbiddenError(AppError):
    def __init__(
        self,
        message: str = "Forbidden",
        status_code: int = status.HTTP_403_FORBIDDEN,
    ) -> None:
        super().__init__("FORBIDDEN", message, status_code)


class NotFoundError(AppError):
    def __init__(self, message: str = "Not found") -> None:
        super().__init__("NOT_FOUND", message, status.HTTP_404_NOT_FOUND)


class ConflictError(AppError):
    def __init__(self, message: str = "Conflict") -> None:
        super().__init__("CONFLICT", message, status.HTTP_409_CONFLICT)


class GoneError(AppError):
    """Resource is no longer available (expired, revoked, deleted)."""

    def __init__(self, message: str = "Resource is gone") -> None:
        super().__init__("GONE", message, status.HTTP_410_GONE)


class VersionConflictError(AppError):
    def __init__(
        self, message: str = "Version conflict", details: dict[str, Any] | None = None
    ) -> None:
        super().__init__("VERSION_CONFLICT", message, status.HTTP_409_CONFLICT, details)


class RateLimitError(AppError):
    def __init__(self, message: str = "Rate limit exceeded", retry_after: int = 60) -> None:
        super().__init__(
            "RATE_LIMITED", message, status.HTTP_429_TOO_MANY_REQUESTS, {"retry_after": retry_after}
        )


class AIUnavailableError(AppError):
    def __init__(self, message: str = "AI service unavailable") -> None:
        super().__init__("AI_UNAVAILABLE", message, status.HTTP_503_SERVICE_UNAVAILABLE)


class AIInvalidOutputError(AppError):
    def __init__(self, message: str = "AI produced invalid output") -> None:
        super().__init__("AI_INVALID_OUTPUT", message, status.HTTP_502_BAD_GATEWAY)


class BudgetExceededError(AppError):
    def __init__(self, message: str = "Budget exceeded") -> None:
        super().__init__("BUDGET_EXCEEDED", message, getattr(status, "HTTP_422_UNPROCESSABLE_CONTENT", 422))


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        return exc.to_response(request)

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        # Keep FastAPI's familiar {"detail": ...} shape for the API client
        # while guaranteeing CORS headers on every 4xx response.
        detail = exc.detail
        message = detail if isinstance(detail, str) else json.dumps(detail, default=str)
        response = JSONResponse(
            status_code=exc.status_code,
            content={"detail": message},
            headers=exc.headers,
        )
        return with_cors(request, response)  # type: ignore[return-value]

    @app.exception_handler(RequestValidationError)
    async def handle_request_validation(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = {"errors": _serialise_errors(exc.errors())}
        response = JSONResponse(
            status_code=getattr(status, "HTTP_422_UNPROCESSABLE_CONTENT", 422),
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Validation failed",
                    "details": details,
                }
            },
        )
        return with_cors(request, response)  # type: ignore[return-value]

    @app.exception_handler(ResponseValidationError)
    async def handle_response_validation(
        request: Request, exc: ResponseValidationError
    ) -> JSONResponse:
        # A response-model mismatch is a server bug (500), not a client 422.
        # It would otherwise be swallowed by the PydanticValidationError
        # handler and hidden behind a generic validation message.
        logger.exception("response_validation_error path=%s", request.url.path, exc_info=exc)
        response = JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": f"{type(exc).__name__}: {exc}",
                    "details": {"errors": _serialise_errors(exc.errors())},
                }
            },
        )
        return with_cors(request, response)  # type: ignore[return-value]

    @app.exception_handler(PydanticValidationError)
    async def handle_pydantic_validation(
        request: Request, exc: PydanticValidationError
    ) -> JSONResponse:
        response = JSONResponse(
            status_code=getattr(status, "HTTP_422_UNPROCESSABLE_CONTENT", 422),
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Validation failed",
                    "details": {"errors": _serialise_errors(exc.errors())},
                }
            },
        )
        return with_cors(request, response)  # type: ignore[return-value]

    @app.exception_handler(ValueError)
    async def handle_value_error(request: Request, exc: ValueError) -> JSONResponse:
        response = JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": str(exc) or "Validation failed",
                    "details": {},
                }
            },
        )
        return with_cors(request, response)  # type: ignore[return-value]

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        # Registering an Exception handler makes Starlette's
        # ServerErrorMiddleware use it, so even 500s carry CORS headers.
        logger.exception("unhandled_error path=%s", request.url.path, exc_info=exc)
        response = JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": f"{type(exc).__name__}: {exc}",
                    "details": {},
                }
            },
        )
        return with_cors(request, response)  # type: ignore[return-value]


def _serialise_errors(errors: Sequence[Any]) -> list[Any]:
    """Return a JSON-safe copy of pydantic error dicts.

    Pydantic v2 ``ctx`` may embed non-serialisable objects (e.g. the raw
    ``ValueError`` raised by a ``field_validator``), so we walk the tree and
    replace any non-serialisable value with its ``str()``.
    """

    def _clean(obj: Any) -> Any:
        if isinstance(obj, dict):
            return {k: _clean(v) for k, v in obj.items()}
        if isinstance(obj, list):
            return [_clean(v) for v in obj]
        try:
            json.dumps(obj)
            return obj
        except (TypeError, ValueError):
            return str(obj)

    return list(_clean(list(errors)))
