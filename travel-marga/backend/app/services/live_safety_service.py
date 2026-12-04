"""Live Trip Mode service: safety check-ins, status aggregation, destination
emergency numbers, and cab-driver translation cards.

Everything degrades gracefully: emergency numbers fall back to safe
international defaults and the cab card falls back to English-only when the LLM
is unavailable (so it never fails offline / in tests).
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.integrations.llm import get_llm_provider
from app.models.trip_safety_checkins import TripSafetyCheckin

logger = get_logger(__name__)

# Status → (emoji, short label, past-tense phrase)
_STATUS_META = {
    "reached_safely": ("✅", "Reached Safely", "checked in: Reached Safely"),
    "heading_next": ("🚕", "Heading to Next", "is Heading to Next Stop"),
    "need_help": ("🚨", "Need Help", "needs help"),
}


def announcement_text(name: str, status: str, place_name: str | None) -> str:
    """Build the group-chat announcement string for a check-in."""
    place = (place_name or "").strip()
    if status == "need_help":
        return f"🚨 SOS / Need Help from {name} — please check in immediately!"
    if status == "heading_next":
        if place:
            return f"🚕 {name} is Heading to Next Stop: {place}"
        return f"🚕 {name} is Heading to the Next Stop"
    # reached_safely
    if place:
        return f"✅ {name} checked in: Reached Safely at {place}"
    return f"✅ {name} checked in: Reached Safely"


# --------------------------------------------------------------------------- #
# Destination-aware emergency numbers
# --------------------------------------------------------------------------- #
_INDIA = {
    "police": ["112", "100"],
    "ambulance": ["108", "112"],
    "women_helpline": ["1091", "181"],
    "tourist_helpline": ["1363"],
    "safety_tip": "In India, 112 is the unified emergency number. Keep your hotel's address saved offline.",
}
_INTERNATIONAL = {
    "police": ["112"],
    "ambulance": ["112"],
    "women_helpline": ["112"],
    "tourist_helpline": ["112"],
    "safety_tip": "112 works across the EU and most GSM networks worldwide. Confirm local numbers on arrival.",
}
_COUNTRY_HINTS = {
    "india": _INDIA,
    "goa": _INDIA,
    "delhi": _INDIA,
    "mumbai": _INDIA,
    "bengaluru": _INDIA,
    "bangalore": _INDIA,
    "karnataka": _INDIA,
    "jaipur": _INDIA,
    "agra": _INDIA,
    "manali": _INDIA,
    "kerala": _INDIA,
    "tamil nadu": _INDIA,
}


def emergency_info(destination: str) -> dict[str, Any]:
    dest = (destination or "").lower()
    for hint, data in _COUNTRY_HINTS.items():
        if hint in dest:
            return {
                "police": data["police"],
                "ambulance": data["ambulance"],
                "women_helpline": data["women_helpline"],
                "tourist_helpline": data["tourist_helpline"],
                "safety_tip": data["safety_tip"],
            }
    return {
        "police": _INTERNATIONAL["police"],
        "ambulance": _INTERNATIONAL["ambulance"],
        "women_helpline": _INTERNATIONAL["women_helpline"],
        "tourist_helpline": _INTERNATIONAL["tourist_helpline"],
        "safety_tip": _INTERNATIONAL["safety_tip"],
    }


# Local-language fallback for the cab card (used when the LLM is unavailable).
_CAB_FALLBACK = {
    "india": {"local": "कृपया मुझे इस पते पर ले चलें", "phonetic": "Kripya mujhe is pate par le chalen", "language": "Hindi"},
    "goa": {"local": "कृपया मुझे इस पते पर ले चलें", "phonetic": "Kripya mujhe is pate par le chalen", "language": "Hindi"},
    "japan": {"local": "この住所までお願いします", "phonetic": "Kono jūsho made onegaishimasu", "language": "Japanese"},
    "thailand": {"local": "กรุณาพาฉัน�ไปที่ที่อยู่นี้", "phonetic": "Karuna pha chan pai thi thi yu ni", "language": "Thai"},
    "france": {"local": "S'il vous plaît, emmenez-moi à cette adresse", "phonetic": "Seel voo play, emmone mwah a set adresse", "language": "French"},
}


def _cab_fallback(destination: str) -> dict[str, Any]:
    dest = (destination or "").lower()
    for hint, data in _CAB_FALLBACK.items():
        if hint in dest:
            return data
    return {"local": "", "phonetic": "", "language": ""}


class LiveSafetyService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def record_checkin(
        self,
        trip_id: str,
        *,
        user_id: str,
        user_name: str,
        status: str,
        place_name: str | None,
        note: str | None,
    ) -> TripSafetyCheckin:
        checkin = TripSafetyCheckin(
            trip_id=trip_id,
            user_id=user_id,
            user_name=user_name,
            status=status,
            place_name=(place_name or None),
            note=(note or None),
        )
        self.session.add(checkin)
        await self.session.flush()
        return checkin

    async def build_status(self, trip_id: str, destination: str) -> dict[str, Any]:
        rows = list(
            (
                await self.session.execute(
                    select(TripSafetyCheckin)
                    .where(TripSafetyCheckin.trip_id == trip_id)
                    .order_by(TripSafetyCheckin.created_at.asc())
                )
            ).scalars().all()
        )

        latest: dict[str, TripSafetyCheckin] = {}
        for r in rows:
            latest[r.user_id] = r  # rows are ascending → last write wins

        latest_member_statuses = [
            self._serialize(c) for c in sorted(latest.values(), key=lambda c: c.created_at, reverse=True)
        ]
        recent_checkins = [self._serialize(c) for c in reversed(rows[-30:])]

        return {
            "latest_member_statuses": latest_member_statuses,
            "recent_checkins": recent_checkins,
            "emergency_info": emergency_info(destination),
        }

    @staticmethod
    def _serialize(c: TripSafetyCheckin) -> dict:
        return {
            "id": c.id,
            "user_id": c.user_id,
            "user_name": c.user_name,
            "status": c.status,
            "place_name": c.place_name,
            "note": c.note,
            "created_at": c.created_at.isoformat() if c.created_at else "",
        }

    async def cab_card(self, *, place_name: str, address: str, destination: str) -> dict[str, Any]:
        system_prompt = (
            "You are a real-time travel translator. Given a place and destination, return ONLY "
            'compact JSON: {"local": <the place/address request written in the primary local '
            "language script>, \"phonetic\": <latin phonetic pronunciation>, \"language\": <language "
            "name>}. Translate a polite request to take the driver to this address. No prose."
        )
        user_prompt = (
            f"Destination: {destination}\nPlace: {place_name}\nAddress: {address}\n"
            "Return the JSON now."
        )
        try:
            provider = get_llm_provider()
            result = await provider.generate(system_prompt, user_prompt)
            if isinstance(result, dict) and (result.get("local") or result.get("phonetic")):
                return {
                    "english": place_name if not address else f"{place_name}, {address}",
                    "local": str(result.get("local") or ""),
                    "phonetic": str(result.get("phonetic") or ""),
                    "language": str(result.get("language") or ""),
                }
        except Exception as exc:  # noqa: BLE001 - translation is best-effort
            logger.warning("cab_card_llm_failed err=%s; using fallback", exc)

        fb = _cab_fallback(destination)
        return {
            "english": place_name if not address else f"{place_name}, {address}",
            "local": fb["local"],
            "phonetic": fb["phonetic"],
            "language": fb["language"],
        }