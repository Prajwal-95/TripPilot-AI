"""Secure file-upload validation.

Validates uploads by *magic bytes* (not extension), enforces a maximum size,
and sanitizes filenames so they can never be used for path traversal or XSS.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.core.config import settings

# Magic-byte signatures -> MIME type.  Only these are permitted.
_MAGIC: dict[bytes, str] = {
    b"\xff\xd8\xff": "image/jpeg",
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"RIFF": "image/webp",  # WebP starts with RIFF....WEBP
    b"%PDF": "application/pdf",
}

_WEBP_MARK = b"WEBP"

# Filename sanitization: keep only safe characters; reject anything else.
_SAFE_NAME = re.compile(r"^[A-Za-z0-9._-]+$")


class UploadSecurityError(Exception):
    """Raised when an upload fails validation."""


@dataclass(frozen=True)
class ValidatedUpload:
    content: bytes
    filename: str
    mime_type: str
    size: int


def _looks_like_webp(content: bytes) -> bool:
    return content.startswith(b"RIFF") and content[8:12] == _WEBP_MARK


def validate_upload(
    content: bytes,
    filename: str | None,
    max_size: int | None = None,
) -> ValidatedUpload:
    """Return a :class:`ValidatedUpload` or raise :class:`UploadSecurityError`.

    Checks:
      - non-empty payload
      - size within ``max_upload_size_bytes``
      - MIME type detected from magic bytes (webp needs the WEBP mark)
      - filename contains only safe characters
    """
    max_size = max_size if max_size is not None else settings.max_upload_size_bytes

    if not content:
        raise UploadSecurityError("Empty file")

    if len(content) > max_size:
        raise UploadSecurityError(
            f"File too large: {len(content)} bytes (max {max_size})"
        )

    mime_type: str | None = None
    for sig, mt in _MAGIC.items():
        if content.startswith(sig):
            if mt == "image/webp":
                if _looks_like_webp(content):
                    mime_type = mt
            else:
                mime_type = mt
            break

    if mime_type is None:
        raise UploadSecurityError("Unsupported file type")

    allowed = {m.strip() for m in (settings.allowed_upload_mime_types or "").split(",") if m.strip()}
    if mime_type not in allowed:
        raise UploadSecurityError(f"MIME type {mime_type} not permitted")

    safe_filename = filename or "upload"
    # Strip directory components and keep only the basename.
    safe_filename = safe_filename.replace("\\", "/").split("/")[-1]
    if not _SAFE_NAME.match(safe_filename) or safe_filename in {".", ".."}:
        safe_filename = "upload"

    return ValidatedUpload(
        content=content,
        filename=safe_filename,
        mime_type=mime_type,
        size=len(content),
    )
