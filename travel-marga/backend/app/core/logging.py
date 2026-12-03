"""Structured JSON logging with request id and user id context.

The request id / user id are injected via a ``logging.setLogRecordFactory``
wrapper around the default factory.  Every record produced by *any* logger
(including third-party ones such as passlib/httpx/uvicorn) therefore carries
``request_id`` and ``user_id`` attributes, and the formatter can safely render
them.  This replaces the old ``logging.Filter`` approach, which only worked on
the logger the filter was attached to and silently missed propagated records.
"""

from __future__ import annotations

import logging
import sys
import uuid
from contextvars import ContextVar
from typing import Any

request_id: ContextVar[str] = ContextVar("request_id", default="-")
user_id: ContextVar[str] = ContextVar("user_id", default="-")

# Keep a reference to the factory we wrap so configure_logging is idempotent.
_default_factory: Any = logging.getLogRecordFactory()


def _record_factory(*args: Any, **kwargs: Any) -> logging.LogRecord:
    record = _default_factory(*args, **kwargs)
    record.request_id = request_id.get()
    record.user_id = user_id.get()
    return record  # type: ignore[no-any-return]


def install_record_factory() -> None:
    """Idempotently install the contextvars-aware record factory."""
    global _default_factory
    current = logging.getLogRecordFactory()
    if current is _record_factory:
        return
    # If a previous wrapper exists, chain to it rather than replacing it.
    if current is not _default_factory:
        _default_factory = current
    logging.setLogRecordFactory(_record_factory)


class _ContextFilter(logging.Filter):
    """Backwards-compatible no-op filter kept for external callers.

    The real work is done by the record factory; this exists so that code which
    historically did ``logger.addFilter(RequestIdFilter())`` still imports.
    """

    def filter(self, record: logging.LogRecord) -> bool:  # noqa: A003
        record.request_id = request_id.get()
        record.user_id = user_id.get()
        return True


RequestIdFilter = _ContextFilter


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(name)


def configure_logging(level: str = "INFO") -> None:
    install_record_factory()
    handler = logging.StreamHandler(sys.stdout)
    formatter = logging.Formatter(
        "%(asctime)s %(levelname)s [%(request_id)s:%(user_id)s] %(name)s - %(message)s"
    )
    handler.setFormatter(formatter)
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())


def new_request_id() -> str:
    rid = uuid.uuid4().hex[:16]
    request_id.set(rid)
    return rid


def set_user_id(uid: str | None) -> None:
    user_id.set(uid if uid is not None else "-")


def log_event(level: str, event: str, **fields: Any) -> None:
    logger = get_logger("app")
    message = event
    if fields:
        message += " " + " ".join(f"{k}={v!r}" for k, v in fields.items())
    getattr(logger, level)()("%s", message)


def security_alert(event: str, **fields: Any) -> None:
    """Log a security-relevant alert and capture to Sentry when configured."""
    logger = get_logger("app.security")
    message = event
    if fields:
        message += " " + " ".join(f"{k}={v!r}" for k, v in fields.items())
    logger.warning("%s", message)
    try:
        import sentry_sdk

        sentry_sdk.capture_message(message, level="warning")
    except Exception:
        pass
