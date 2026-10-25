"""Domain error types and FastAPI exception handlers."""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError as PydanticValidationError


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

    def to_response(self) -> JSONResponse:
        return JSONResponse(
            status_code=self.status_code,
            content={
                "error": {"code": self.code, "message": self.message, "details": self.details}
            },
        )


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
        super().__init__("BUDGET_EXCEEDED", message, status.HTTP_422_UNPROCESSABLE_CONTENT)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        return exc.to_response()

    @app.exception_handler(RequestValidationError)
    async def handle_request_validation(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = {"errors": _serialise_errors(exc.errors())}
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Validation failed",
                    "details": details,
                }
            },
        )

    @app.exception_handler(PydanticValidationError)
    async def handle_pydantic_validation(
        _request: Request, exc: PydanticValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Validation failed",
                    "details": {"errors": _serialise_errors(exc.errors())},
                }
            },
        )

    @app.exception_handler(ValueError)
    async def handle_value_error(_request: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": str(exc) or "Validation failed",
                    "details": {},
                }
            },
        )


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
