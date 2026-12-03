"""AI-powered travel booking parser (IRCTC/airline/hotel)."""

from __future__ import annotations

import json
from typing import Any

from app.core.config import settings
from app.core.errors import ValidationError
from app.integrations.llm import BaseLLMProvider, MockLLMProvider, LLMResponseError
from app.schemas.booking import ParsedBookingPreview

# Valid booking types and statuses
_VALID_TYPES = {"flight", "train", "lodging", "rental_cab"}
_VALID_STATUSES = {"confirmed", "waitlisted", "cancelled"}


class BookingParserService:
    """Parses raw booking text (IRCTC, airline, hotel) into structured fields."""

    def __init__(self, provider: BaseLLMProvider | None = None) -> None:
        self._provider = provider

    @property
    def provider(self) -> BaseLLMProvider:
        if self._provider is not None:
            return self._provider
        if settings.llm_api_key:
            from app.integrations.llm import AnthropicProvider
            return AnthropicProvider()
        return MockLLMProvider()

    @staticmethod
    def _system_prompt() -> str:
        return (
            "You are a travel booking parser. Extract structured booking data from raw text "
            "(IRCTC train, airline, hotel, cab rental). Return ONLY valid JSON with this schema:\n"
            "{\n"
            '  "booking_type": "flight|train|lodging|rental_cab",\n'
            '  "provider_name": "string (airline/railway/hotel/cab company)",\n'
            '  "confirmation_code": "string (PNR / booking reference)",\n'
            '  "title": "short human readable title",\n'
            '  "start_time": "ISO-8601 datetime string (arrival/departure/check-in)",\n'
            '  "end_time": "ISO-8601 datetime string or null",\n'
            '  "location_start": "string or null",\n'
            '  "location_end": "string or null",\n'
            '  "details": {"flight_number": "string or null", "train_number": "string or null", "seat_number": "string or null", "coach": "string or null"} or null,\n'
            '  "cost": "number or null",\n'
            '  "currency": "ISO 4217 code (default INR)",\n'
            "  \"notes\": \"string or null\"\n"
            "}\n"
            "If a field is unknown, use null. Never include extra keys."
        )

    @staticmethod
    def _user_prompt(raw_text: str) -> str:
        return f"Parse the following booking text:\n\n{raw_text}"

    async def parse(self, raw_text: str) -> ParsedBookingPreview:
        """Parse raw booking text and return a structured preview."""
        try:
            data = await self.provider.generate(
                self._system_prompt(), self._user_prompt(raw_text)
            )
        except LLMResponseError as exc:
            raise ValidationError(f"LLM parsing failed: {exc}") from exc

        booking_type = data.get("booking_type") or "other"
        if booking_type not in _VALID_TYPES:
            booking_type = "other"

        status = data.get("status") or "confirmed"
        if status not in _VALID_STATUSES:
            status = "confirmed"

        cost = data.get("cost")
        if cost is not None:
            try:
                cost = float(cost)
            except (TypeError, ValueError):
                cost = None

        return ParsedBookingPreview(
            booking_type=booking_type,
            provider_name=data.get("provider_name") or "",
            confirmation_code=data.get("confirmation_code") or "",
            title=data.get("title") or "",
            start_time=data.get("start_time") or "",
            end_time=data.get("end_time"),
            location_start=data.get("location_start"),
            location_end=data.get("location_end"),
            details=data.get("details") if isinstance(data.get("details"), dict) else None,
            cost=cost,
            currency=data.get("currency") or "INR",
        )