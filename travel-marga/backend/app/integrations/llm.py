"""LLM provider abstraction for AI itinerary generation and copilot.

Supports Groq as primary provider with transparent fallback to MockLLMProvider
when no API key is configured.
"""

from __future__ import annotations

import json
import re
from abc import ABC, abstractmethod
from typing import Any

import httpx

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

MAX_REPAIR_ATTEMPTS = 2

# --- Groq generation tuning -------------------------------------------------
# Multi-day itineraries easily exceed 4096 tokens; 8192 is the largest output
# budget accepted by the JSON-capable Groq models we use. Long trips are also
# generated in day chunks (see trips.py) so no single completion has to emit a
# full 10-14 day JSON document, which is what previously truncated mid-array.
GROQ_MAX_TOKENS = 8192
# Total completion attempts (initial + up to 2 retries) when the provider
# rejects the JSON (HTTP 400 json_validate_failed) or the content is malformed.
GROQ_MAX_ATTEMPTS = 3
# Appended to the system prompt to reduce JSON syntax typos (missing quotes,
# trailing commas, truncation) on multi-day itineraries.
STRICT_JSON_REMINDER = (
    "\n\nRespond with strictly valid RFC 8259 JSON only: a single JSON object, "
    "every string double-quoted, no trailing commas, no unescaped quotes or "
    "control characters, and no commentary or markdown code fences."
)
# Preferred JSON-capable models, in priority order, used when the configured
# model is not available on the account.
PREFERRED_GROQ_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]

# Deprecated/unsupported model IDs that Groq may reject with 404.
DEPRECATED_GROQ_MODELS = {
    "llama3-8b-8192",
    "llama3-70b-8192",
    "llama-3-8b-instruct",
    "llama-3-70b-instruct",
    "llama-3.3-70b-versatile",
    "mixtral-8x7b-32768",
    "gemma-7b-it",
}
# Primary default Groq model. This account exposes openai/gpt-oss-120b; the
# legacy llama-3.3-70b-versatile is not accessible and must not be the default.
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
GROQ_BASE_URL = "https://api.groq.com/openai/v1"


class LLMResponseError(Exception):
    """Raised when the LLM provider returns an unusable response."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class LLMJsonValidateError(LLMResponseError):
    """Raised when the provider rejects the output as invalid JSON.

    Groq returns HTTP 400 with ``code == "json_validate_failed"`` when the model
    emits a JSON syntax typo. This is retryable, so it is a distinct type that
    :meth:`GroqProvider.generate` retries before surfacing the failure.
    """


def _normalize_groq_base_url(base_url: str | None) -> str:
    """Strictly normalize to the Groq OpenAI-compatible base URL.

    Returns the canonical Groq base URL with no trailing slash, no duplicate
    /openai/v1 segments, and no appended /chat/completions.
    """
    _ = base_url
    return GROQ_BASE_URL


def _resolve_groq_model(model: str | None) -> str:
    candidate = (model or "").strip().strip('"').strip("'") or DEFAULT_GROQ_MODEL
    if candidate in DEPRECATED_GROQ_MODELS:
        logger.warning(
            "deprecated_groq_model configured=%s fallback=%s",
            candidate,
            DEFAULT_GROQ_MODEL,
        )
        return DEFAULT_GROQ_MODEL
    return candidate


def _redacted_headers(headers: dict[str, str]) -> dict[str, str]:
    redacted: dict[str, str] = {}
    for k, v in headers.items():
        if k.lower() == "authorization" and v:
            parts = v.split(" ", 1)
            if len(parts) == 2 and len(parts[1]) > 8:
                redacted[k] = f"{parts[0]} ***{parts[1][-4:]}"
            else:
                redacted[k] = "***redacted***"
        else:
            redacted[k] = v
    return redacted


_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_FENCE_RE = re.compile(r"```[a-zA-Z0-9_]*\s*(.*?)```", re.DOTALL)


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    """Robustly extract a single JSON object from an LLM text response.

    Handles the common failure modes that previously produced
    "AI provider returned malformed content":
    - ``<think>...</think>`` reasoning blocks (some models emit these).
    - Markdown code fences (```json ... ``` or ``` ... ```).
    - Leading/trailing commentary around the JSON object.
    - Truncated arrays/objects are NOT repaired here (that is handled by a
      larger ``max_tokens`` + retry), but any parse error is surfaced with the
      exact reason for transparent logging.
    """
    text = (raw_text or "").strip()
    if not text:
        raise LLMResponseError("AI provider returned empty content.", status_code=502)

    # 1) Drop <think> blocks.
    text = _THINK_RE.sub("", text).strip()

    # 2) Unwrap markdown code fences, keeping the inner content.
    fence = _FENCE_RE.search(text)
    if fence:
        text = fence.group(1).strip()

    # 3) Extract the outermost { ... } object.
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise LLMResponseError(
            "AI provider returned content without a JSON object.", status_code=502
        )
    candidate = text[start : end + 1]

    try:
        parsed = json.loads(candidate)
    except json.JSONDecodeError as exc:
        raise LLMResponseError(
            f"AI provider returned malformed content: {exc.msg} (pos {exc.pos})",
            status_code=502,
        ) from exc

    if not isinstance(parsed, dict):
        raise LLMResponseError(
            "AI provider returned JSON that is not an object.", status_code=502
        )
    return parsed


class BaseLLMProvider(ABC):
    @abstractmethod
    async def generate(self, system_prompt: str, user_prompt: str) -> dict[str, Any]:
        ...


class GroqProvider(BaseLLMProvider):
    def __init__(self, api_key: str | None = None) -> None:
        # Prefer an explicitly supplied key (e.g. X-Groq-Api-Key header), then
        # fall back to backend configuration. Never take a key from trip JSON.
        self.api_key = (
            api_key or settings.groq_api_key or settings.llm_api_key or ""
        ).strip() or None
        self.model = _resolve_groq_model(settings.llm_model) or DEFAULT_GROQ_MODEL
        configured_base = (
            getattr(settings, "groq_base_url", None)
            or settings.llm_base_url
            or getattr(settings, "openai_base_url", None)
        )
        self.base_url = _normalize_groq_base_url(configured_base)
        self.timeout = settings.llm_timeout_seconds
        self.max_retries = settings.llm_max_retries
        self._available_models: list[str] | None = None

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    def _list_available_models(self) -> list[str]:
        """Fetch (and cache) the account's available model IDs from /models."""
        if self._available_models is not None:
            return self._available_models
        try:
            with httpx.Client(timeout=15.0) as client:
                r = client.get(
                    f"{self.base_url.rstrip('/')}/models", headers=self._headers()
                )
                r.raise_for_status()
                data = r.json()
            self._available_models = [
                m.get("id") for m in data.get("data", []) if isinstance(m, dict) and m.get("id")
            ]
        except Exception as exc:  # noqa: BLE001
            logger.warning("groq_list_models_failed error=%s", exc)
            self._available_models = []
        return self._available_models

    def _select_model(self) -> str:
        """Pick a reliable JSON-capable model that the account can access.

        Prefers the configured model; otherwise falls back to a known good
        JSON-capable model from /models so a missing/deprecated configured
        model never hard-fails generation.
        """
        available = self._list_available_models()
        if not available:
            return self.model
        if self.model in available:
            return self.model
        for candidate in [DEFAULT_GROQ_MODEL, *PREFERRED_GROQ_MODELS]:
            if candidate in available:
                logger.warning(
                    "groq_model_fallback configured=%s selected=%s", self.model, candidate
                )
                return candidate
        for candidate in available:
            if not candidate.startswith("whisper") and "guard" not in candidate:
                logger.warning(
                    "groq_model_fallback_last_resort configured=%s selected=%s",
                    self.model,
                    candidate,
                )
                return candidate
        return self.model

    async def _post_completion(
        self, model: str, system_prompt: str, user_prompt: str
    ) -> dict[str, Any]:
        full_url = f"{self.base_url.rstrip('/')}/chat/completions"
        payload: dict[str, Any] = {
            "model": model,
            "max_tokens": GROQ_MAX_TOKENS,
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt + STRICT_JSON_REMINDER},
                {"role": "user", "content": user_prompt},
            ],
        }
        # gpt-oss models accept reasoning_effort; keep it low to avoid burning
        # the token budget on hidden reasoning that truncates the JSON.
        if model.startswith("openai/gpt-oss"):
            payload["reasoning_effort"] = "low"

        headers = self._headers()
        logger.info(
            "groq_request url=%s model=%s max_tokens=%s response_format=json_object api_key_present=%s",
            full_url,
            model,
            GROQ_MAX_TOKENS,
            bool(self.api_key),
        )

        try:
            async with httpx.AsyncClient(timeout=float(self.timeout)) as client:
                r = await client.post(full_url, json=payload, headers=headers)
                r.raise_for_status()
                return r.json()
        except httpx.HTTPStatusError as exc:
            status = exc.response.status_code
            detail: Any = None
            try:
                body = exc.response.json()
                detail = body.get("error", body)
            except Exception:
                detail = exc.response.text
            debug_headers = _redacted_headers(headers)
            logger.error(
                "groq_http_error status=%s url=%s model=%s headers=%s detail=%s",
                status,
                str(exc.request.url),
                model,
                debug_headers,
                detail,
            )
            if status == 404:
                logger.error(
                    "groq_404_debug exact_url=%s targeted_model=%s request_headers=%s response_detail=%s",
                    str(exc.request.url),
                    model,
                    debug_headers,
                    detail,
                )
                raise LLMResponseError(
                    "AI provider endpoint or model was not found. Verify model and base URL configuration.",
                    status_code=502,
                ) from exc
            if status in (401, 403):
                raise LLMResponseError(
                    "Groq API key is invalid or unauthorized. Check GROQ_API_KEY "
                    "(or the X-Groq-Api-Key header) and try again.",
                    status_code=400,
                ) from exc
            if status == 429:
                raise LLMResponseError(
                    "AI provider rate limit exceeded. Please try again shortly.",
                    status_code=503,
                ) from exc
            if status == 400:
                code = None
                if isinstance(detail, dict):
                    code = detail.get("code") or detail.get("type")
                if code == "json_validate_failed":
                    logger.warning(
                        "groq_json_validate_failed model=%s detail=%s", model, detail
                    )
                    raise LLMJsonValidateError(
                        f"AI provider rejected JSON output (json_validate_failed): {detail}",
                        status_code=502,
                    ) from exc
            # A 400 may be a one-off bad parameter (e.g. response_format or
            # reasoning_effort); surface the detail so the retry can adjust.
            raise LLMResponseError(
                f"AI provider request failed (HTTP {status}): {detail}",
                status_code=502,
            ) from exc
        except httpx.TimeoutException:
            logger.error("groq_timeout url=%s model=%s", full_url, model)
            raise LLMResponseError(
                "AI provider request timed out. Please try again.",
                status_code=504,
            )
        except httpx.RequestError as exc:
            logger.error(
                "groq_request_error url=%s model=%s error=%s",
                full_url,
                model,
                exc,
            )
            raise LLMResponseError(
                "AI provider is unreachable right now.",
                status_code=502,
            ) from exc
        except LLMResponseError:
            raise
        except Exception:
            logger.exception("groq_unexpected_error url=%s model=%s", full_url, model)
            raise LLMResponseError(
                "Unexpected AI provider error.",
                status_code=502,
            )

    async def generate(self, system_prompt: str, user_prompt: str) -> dict[str, Any]:
        if not self.api_key:
            raise LLMResponseError(
                "Groq API key is not configured. Set GROQ_API_KEY in the backend environment.",
                status_code=400,
            )

        model = self._select_model()
        last_err: LLMResponseError | None = None

        for attempt in range(1, GROQ_MAX_ATTEMPTS + 1):
            try:
                data = await self._post_completion(model, system_prompt, user_prompt)
            except LLMJsonValidateError as exc:
                last_err = exc
                logger.warning(
                    "groq_json_validate_retry attempt=%d/%d model=%s reason=%s",
                    attempt,
                    GROQ_MAX_ATTEMPTS,
                    model,
                    exc.message,
                )
                continue

            try:
                raw = data["choices"][0]["message"]["content"]
            except Exception:
                logger.error(
                    "groq_invalid_response_shape model=%s data=%s", model, data
                )
                raise LLMResponseError(
                    "AI provider returned an invalid response.",
                    status_code=502,
                )

            try:
                parsed = _extract_json_object(raw or "")
            except LLMResponseError as exc:
                last_err = exc
                logger.warning(
                    "groq_invalid_json attempt=%d/%d model=%s reason=%s raw_prefix=%s",
                    attempt,
                    GROQ_MAX_ATTEMPTS,
                    model,
                    exc.message,
                    (raw or "")[:200].replace("\n", " "),
                )
                continue

            logger.info(
                "groq_json_ok attempt=%d/%d model=%s", attempt, GROQ_MAX_ATTEMPTS, model
            )
            return parsed

        assert last_err is not None
        raise last_err


class MockLLMProvider(BaseLLMProvider):
    async def generate(self, system_prompt: str, user_prompt: str) -> dict[str, Any]:
        import re

        if "TRIP CONTEXT" in user_prompt or "suggested_actions" in system_prompt:
            question = ""
            if "QUESTION:" in user_prompt:
                question = user_prompt.split("QUESTION:", 1)[1].strip()
            destination = "your trip"
            m = re.search(r'"destination"\s*:\s*"([^"]+)"', user_prompt)
            if m:
                destination = m.group(1)
            summary = (
                f"For {destination}, I can help with itinerary pacing, local suggestions, and budget-aware planning."
            )
            if question:
                summary = f"{summary} You asked: {question[:180]}"
            return {
                "summary": summary,
                "suggested_actions": [
                    {"type": "check_weather", "description": "Review weather for upcoming days and adjust outdoor plans.", "day_number": None},
                    {"type": "optimize_route", "description": "Optimize activity order to reduce travel time.", "day_number": None},
                ],
            }

        destination = "Unknown Destination"
        days_count = 3
        for line in user_prompt.splitlines():
            lower = line.lower()
            if "destination:" in lower:
                parts = line.split(":", 1)
                if len(parts) == 2:
                    destination = parts[1].strip().rstrip(".")
            if "number of days:" in lower or "trip length:" in lower:
                nums = re.findall(r"\d+", line)
                if nums:
                    days_count = int(nums[0])

        # Also parse "<N>-day" / "<N> day" phrasing and "for <destination>".
        m_days = re.search(r"(\d+)\s*[- ]?\s*day", user_prompt, re.IGNORECASE)
        if m_days:
            days_count = int(m_days.group(1))
        m_dest = re.search(r"\bfor\s+(.+?)(?:\.|,?\s*$)", user_prompt, re.IGNORECASE)
        if m_dest and destination == "Unknown Destination":
            destination = m_dest.group(1).strip().rstrip(".")
        days_count = max(days_count, 1)

        # Food stops are only allowed when the trip opted into 'food'/'culinary'.
        # The generation prompts state this explicitly via the FOOD POLICY rule;
        # default to sightseeing-only when the rule is absent (other flows).
        food_ok = "not selected" not in system_prompt.lower()
        sightseeing_pool = [
            {"name": "Visit landmark", "category": "sightseeing", "duration_min": 90, "cost": 5000},
            {"name": "Museum visit", "category": "culture", "duration_min": 90, "cost": 2000},
            {"name": "Scenic walk", "category": "nature", "duration_min": 120, "cost": 0},
            {"name": "Heritage fort tour", "category": "sightseeing", "duration_min": 120, "cost": 4000},
            {"name": "Botanical garden", "category": "nature", "duration_min": 90, "cost": 1500},
        ]
        food_pool = [
            {"name": "Lunch at local spot", "category": "food", "duration_min": 60, "cost": 3000},
            {"name": "Dinner experience", "category": "food", "duration_min": 90, "cost": 8000},
        ]
        pool = sightseeing_pool + food_pool if food_ok else sightseeing_pool

        days: list[dict[str, Any]] = []
        idx = 0
        for day_num in range(1, days_count + 1):
            acts = []
            # 5 activities per day (within the required 4-6 range).
            for j in range(5):
                t = pool[idx % len(pool)]
                start_hour = 9 + j * 2  # 09:00, 11:00, 13:00, 15:00, 17:00
                acts.append({
                    "name": t["name"],
                    "category": t["category"],
                    "start_time": f"{start_hour:02d}:00",
                    "duration_min": t["duration_min"],
                    "estimated_cost_minor": t["cost"],
                    "location_name": destination,
                    "notes": "",
                })
                idx += 1
            days.append({"day_index": day_num, "theme": f"Day {day_num}", "activities": acts})

        return {"destination": destination, "days": days}


def get_llm_provider(api_key: str | None = None) -> BaseLLMProvider:
    """Return an LLM provider.

    ``api_key`` (when supplied by a caller such as the generation endpoint)
    takes precedence over backend configuration. Other endpoints keep the
    legacy mock fallback when no key is configured.
    """
    resolved_key = (api_key or settings.groq_api_key or settings.llm_api_key or "").strip()
    if resolved_key:
        resolved_model = _resolve_groq_model(settings.llm_model) or DEFAULT_GROQ_MODEL
        resolved_base = _normalize_groq_base_url(
            getattr(settings, "groq_base_url", None)
            or settings.llm_base_url
            or getattr(settings, "openai_base_url", None)
        )
        logger.info(
            "using GroqProvider model=%s base_url=%s api_key_present=%s",
            resolved_model,
            resolved_base,
            bool(resolved_key),
        )
        return GroqProvider(api_key=resolved_key)
    logger.info("no GROQ_API_KEY set - using MockLLMProvider")
    return MockLLMProvider()
