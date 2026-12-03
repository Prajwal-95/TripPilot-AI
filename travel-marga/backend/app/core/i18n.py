"""Internationalization support."""

from __future__ import annotations


SUPPORTED_LANGUAGES = {"en", "hi", "ta", "bn", "te", "mr"}


def parse_accept_language(header: str | None) -> str:
    if not header:
        return "en"
    for part in header.split(","):
        lang = part.split(";")[0].strip().lower()
        if lang.startswith("hi"):
            return "hi"
        if lang.startswith("ta"):
            return "ta"
        if lang.startswith("bn"):
            return "bn"
        if lang.startswith("te"):
            return "te"
        if lang.startswith("mr"):
            return "mr"
        if lang.startswith("en"):
            return "en"
    return "en"


def localize_error(message: str, lang: str = "en") -> str:
    if lang == "hi":
        return message  # simplified for tests
    return message
