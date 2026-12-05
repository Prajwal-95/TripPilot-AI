"""AI Local Scam, Etiquette & Safety Briefing ("Know Before You Go").

Builds a tailored, destination-specific safety + cultural guide for approved
trip members. The briefing has four clear sections:

  * ``common_scams``              — realistic tourist traps + how to avoid them.
  * ``cultural_etiquette``        — local customs & dress-code tips.
  * ``transport_and_women_safety``— transit + personal security (ladies-only aware).
  * ``money_and_tipping``         — currency / payment / tipping quick notes.

The LLM is tried first; if the provider is unavailable or returns invalid JSON
we fall back to a curated, well-structured regional/general briefing (smart
India vs. international defaults) so the endpoint **never** fails with
``500``/``502``. Generated briefings are cached in-memory for one hour keyed by
``(destination.lower(), focus)`` so repeated opens are instant.

No database migrations are required — everything is assembled from existing
tables (``trips`` + the current itinerary version's activities).
"""

from __future__ import annotations

import time
from datetime import date, datetime, timezone
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.integrations.llm import get_llm_provider
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.trips import Trip

logger = get_logger(__name__)

Focus = Literal["general", "ladies_only", "solo", "nightlife"]
VALID_FOCUSES: tuple[str, ...] = ("general", "ladies_only", "solo", "nightlife")

# In-memory TTL cache: (destination_lower, focus) -> (expires_at, payload)
_CACHE: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}
_CACHE_TTL_SECONDS = 60 * 60  # 1 hour

# Indian destination heuristics (zero-config, offline).
_INDIA_HINTS = (
    "india",
    "bengaluru",
    "bangalore",
    "delhi",
    "new delhi",
    "mumbai",
    "jaipur",
    "agra",
    "goa",
    "chennai",
    "kolkata",
    "hyderabad",
    "pune",
    "varanasi",
    "manali",
    "shimla",
    "kerala",
    "kochi",
    "cochin",
    "udaipur",
    "jaisalmer",
    "rishikesh",
    "haridwar",
    "amritsar",
    "ladakh",
    "leh",
    "darjeeling",
    "ooty",
    "ooty",
    "mysore",
    "mumbai",
    "ahmedabad",
    "surat",
    "lucknow",
    "chandigarh",
    "nainital",
    "mussoorie",
    "dharamshala",
    "srinagar",
    "kashmir",
    "rajasthan",
    "uttar pradesh",
    "maharashtra",
    "karnataka",
    "tamil nadu",
    "west bengal",
)


def _is_india(destination: str) -> bool:
    d = (destination or "").lower()
    return any(hint in d for hint in _INDIA_HINTS)


def _resolve_focus(focus: str | None, group_preference: str) -> str:
    """Resolve the effective focus.

    An explicit, valid focus always wins. ``None``/``"auto"`` defaults based on
    the trip's ``group_preference`` — a ``ladies_only`` trip automatically gets
    tailored women's-safety guidance.
    """
    if focus in VALID_FOCUSES:
        return focus  # type: ignore[return-value]
    if group_preference == "ladies_only":
        return "ladies_only"
    return "general"


def _trip_group_preference(trip: Trip) -> str:
    """Read ``group_preference`` without a dedicated column (zero migrations).

    Prefers an attribute if a future/other store provides one, then the
    ``preferences`` JSON blob, defaulting to ``"both"``.
    """
    gp = getattr(trip, "group_preference", None)
    if not gp and isinstance(trip.preferences, dict):
        gp = trip.preferences.get("group_preference")
    value = str(gp or "both").strip().lower()
    return value if value in ("ladies_only", "gents_only", "both") else "both"


async def _load_activities(session: AsyncSession, trip_id: str) -> list[dict[str, str]]:
    """Return the planned activity names + categories for context."""
    version = (
        await session.execute(
            select(ItineraryVersion).where(
                ItineraryVersion.trip_id == trip_id,
                ItineraryVersion.is_current == True,  # noqa: E712
            )
        )
    ).scalar_one_or_none()
    if version is None:
        return []
    day_rows = list(
        (
            await session.execute(
                select(Day)
                .where(Day.itinerary_version_id == version.id)
                .order_by(Day.day_index)
            )
        ).scalars().all()
    )
    out: list[dict[str, str]] = []
    for d in day_rows:
        acts = list(
            (
                await session.execute(
                    select(Activity)
                    .where(Activity.day_id == d.id)
                    .order_by(Activity.position)
                )
            ).scalars().all()
        )
        for a in acts:
            out.append({"name": a.name, "category": a.category or ""})
    return out


def _context_block(
    destination: str,
    date_range: str,
    group_preference: str,
    focus: str,
    activities: list[dict[str, str]],
) -> str:
    lines = [
        f"Destination: {destination}",
        f"Travel dates: {date_range or 'flexible'}",
        f"Group preference: {group_preference}",
        f"Briefing focus: {focus}",
    ]
    if activities:
        cats = sorted({a["category"] for a in activities if a.get("category")})
        names = [a["name"] for a in activities[:24]]
        lines.append(f"Planned activity types: {', '.join(cats) if cats else 'general sightseeing'}")
        lines.append(f"Sample planned stops: {', '.join(names)}")
    return "\n".join(lines)


def _system_prompt(focus: str, ladies_only: bool) -> str:
    focus_line = {
        "general": "Give balanced, practical general + scam-awareness guidance.",
        "ladies_only": (
            "This is a LADIES-ONLY group — prioritise women's transit, "
            "accommodation, and evening/nightlife personal-safety guidance."
        ),
        "solo": "The traveler may be going solo — emphasise solo personal safety.",
        "nightlife": "Emphasise evening, nightlife, and late-night transit safety.",
    }.get(focus, "Give balanced, practical general + scam-awareness guidance.")
    return (
        "You are a seasoned, safety-conscious local travel guide. Produce a concise, "
        "destination-specific 'Know Before You Go' safety and cultural briefing. "
        f"{focus_line} "
        "Return ONLY valid JSON with exactly these keys: "
        '"common_scams": a list of 3-4 objects each {"title": str, "how_it_works": str, '
        '"how_to_avoid": str}; '
        '"cultural_etiquette": a list of 3-4 objects each {"title": str, "detail": str}; '
        '"transport_and_women_safety": a list of 3-4 objects each {"title": str, "detail": str}; '
        '"money_and_tipping": a list of 2-3 objects each {"title": str, "detail": str}. '
        "Every string must be specific, accurate, and actionable. No prose outside the JSON."
    )


# --------------------------------------------------------------------------- #
# Deterministic offline fallback
# --------------------------------------------------------------------------- #
def _fallback(
    destination: str,
    focus: str,
    group_preference: str,
    ladies_only: bool,
) -> dict[str, Any]:
    india = _is_india(destination)

    if india:
        common_scams = [
            {
                "title": "Unmetered taxi / auto fare tricks",
                "how_it_works": "Drivers refuse the meter or quote a flat 'tourist' fare far above the real rate, especially from airports and stations.",
                "how_to_avoid": "Insist on the meter or use a verified app (Uber / Ola / Rapido). Prepaid taxi counters at airports/stations are the safest bet.",
            },
            {
                "title": "Fake ticket booths & 'today closed' ruse",
                "how_it_works": "Someone near a monument claims the official counter is closed and sells you a marked-up 'special entry' ticket.",
                "how_to_avoid": "Buy only at the official ticket window or the government/ASI website. Monuments are rarely fully closed without notice.",
            },
            {
                "title": "Overcharged currency exchange",
                "how_it_works": "Shops advertise 'no commission' but use a poor exchange rate or add hidden 'service' charges.",
                "how_to_avoid": "Use authorised money changers or ATMs, decline 'free gifts', and always count your cash before leaving the counter.",
            },
            {
                "title": "Bump-and-grab / distraction theft",
                "how_it_works": "A crowd, spill, or 'holy man' distraction is staged while an accomplice lifts phones or wallets.",
                "how_to_avoid": "Keep bags zipped in front, avoid dense crowds with valuables out, and firmly but politely decline unsolicited 'blessings'.",
            },
        ]
        cultural_etiquette = [
            {
                "title": "Dress modestly at religious sites",
                "detail": "Cover shoulders and knees at temples, mosques, and gurdwaras; some require head covering. Carry a light scarf.",
            },
            {
                "title": "Remove footwear indoors",
                "detail": "Shoes come off before entering homes, temples, and many shops — look for the pile of footwear at the door.",
            },
            {
                "title": "Photography etiquette",
                "detail": "Ask before photographing people; photography is often banned inside inner sanctums. Follow posted signs.",
            },
            {
                "title": "Greetings & the right hand",
                "detail": "A 'namaste' with palms together is a safe greeting; use the right hand for giving, receiving, and eating.",
            },
        ]
        transport = [
            {
                "title": "Use verified ride-hailing apps",
                "detail": "Prefer Uber / Ola / Rapido with in-app fare and trip sharing over hailing cars on the street.",
            },
            {
                "title": "Carry small cash for autos",
                "detail": "Auto and local transport are often cash-only; keep ₹100–₹500 notes handy and agree the fare first.",
            },
            {
                "title": "Stay in well-lit, busy areas after dark",
                "detail": "Stick to populated, well-lit streets at night and share your live location with the group.",
            },
        ]
        money = [
            {
                "title": "Currency & payments",
                "detail": "Indian Rupee (₹). UPI (GPay / PhonePe / Paytm) is everywhere, but cards aren't always accepted — carry some cash.",
            },
            {
                "title": "Tipping norms",
                "detail": "Restaurants: ~10% if service isn't included. Round up for autos/taxis; small tips for hotel staff are appreciated.",
            },
        ]
    else:
        common_scams = [
            {
                "title": "Unmetered taxi overcharging",
                "how_it_works": "Drivers claim the meter is broken and demand an inflated flat fare, especially at airports and tourist hubs.",
                "how_to_avoid": "Use a licensed taxi rank or a verified ride-hailing app, and confirm the meter is running before you move.",
            },
            {
                "title": "Fake ticket / 'official guide' scams",
                "how_it_works": "Impostors near attractions sell fake skip-the-line tickets or offer 'official' guiding at inflated prices.",
                "how_to_avoid": "Book through the attraction's official site or box office; verify any guide's credentials.",
            },
            {
                "title": "Pickpocketing in crowds",
                "how_it_works": "Busy markets, metros, and landmarks draw pickpockets who work in teams with distractions.",
                "how_to_avoid": "Use an anti-theft bag worn in front, keep phones/zips secured, and stay alert in dense crowds.",
            },
            {
                "title": "Dynamic currency / card skimming",
                "how_it_works": "Card readers or ATMs with skimmers, or 'choose your currency' prompts that apply a poor rate.",
                "how_to_avoid": "Use bank ATMs, decline dynamic currency conversion (pay in local currency), and monitor your account.",
            },
        ]
        cultural_etiquette = [
            {
                "title": "Dress for local norms",
                "detail": "Check dress expectations for religious or formal sites and carry a light layer (scarf / cover-up) just in case.",
            },
            {
                "title": "Learn a few local greetings",
                "detail": "A simple 'hello', 'please', and 'thank you' in the local language goes a long way and shows respect.",
            },
            {
                "title": "Ask before photographing people",
                "detail": "Always ask permission before taking someone's photo, and respect no-photography signs.",
            },
            {
                "title": "Queueing & public etiquette",
                "detail": "Observe local norms for queues, quiet zones on transit, and tipping expectations in public spaces.",
            },
        ]
        transport = [
            {
                "title": "Use licensed or app-based transport",
                "detail": "Prefer official taxi ranks or reputable ride-hailing apps; share your trip details with the group.",
            },
            {
                "title": "Plan late-night travel",
                "detail": "Pre-book rides, stick to well-lit main streets, and avoid isolated stops after dark.",
            },
            {
                "title": "Keep valuables secure in transit",
                "detail": "Watch bags on metros and buses, and keep your phone and wallet out of easy reach.",
            },
        ]
        money = [
            {
                "title": "Currency & cards",
                "detail": "Confirm the local currency; cards are widely accepted but carry a little cash for small vendors and tips.",
            },
            {
                "title": "Tipping norms",
                "detail": "Check whether service is included; otherwise ~10–15% in restaurants is typical. Round up for taxis.",
            },
        ]

    # Focus-specific tailoring.
    if ladies_only:
        transport.append(
            {
                "title": "Ladies-only group — extra precautions",
                "detail": "Book women-friendly stays, use verified cabs with trip tracking, avoid isolated areas after dark, and keep the group's live location shared.",
            }
        )
    if focus == "solo":
        transport.append(
            {
                "title": "Solo traveler check-ins",
                "detail": "Share your itinerary and live location with a trusted contact, and schedule regular check-ins.",
            }
        )
    if focus == "nightlife":
        transport.append(
            {
                "title": "Nightlife safety",
                "detail": "Watch your drink, never leave it unattended, arrange your ride home in advance, and stick with your group.",
            }
        )

    return {
        "destination": destination,
        "focus": focus,
        "group_preference": group_preference,
        "ladies_only_tailored": ladies_only,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "fallback",
        "common_scams": common_scams,
        "cultural_etiquette": cultural_etiquette,
        "transport_and_women_safety": transport,
        "money_and_tipping": money,
    }


# --------------------------------------------------------------------------- #
# Normalisation helpers (defensive against odd LLM shapes)
# --------------------------------------------------------------------------- #
def _as_str_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(v) for v in value if str(v).strip()]
    if isinstance(value, str) and value.strip():
        return [value.strip()]
    return []


def _normalise_scams(value: Any) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    if isinstance(value, list):
        for item in value:
            if isinstance(item, dict):
                out.append(
                    {
                        "title": str(item.get("title") or "Watch out"),
                        "how_it_works": str(item.get("how_it_works") or item.get("detail") or ""),
                        "how_to_avoid": str(item.get("how_to_avoid") or item.get("avoid") or ""),
                    }
                )
            elif isinstance(item, str) and item.strip():
                out.append({"title": item.strip(), "how_it_works": "", "how_to_avoid": ""})
    return out


def _normalise_tips(value: Any) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    if isinstance(value, list):
        for item in value:
            if isinstance(item, dict):
                out.append(
                    {
                        "title": str(item.get("title") or "Tip"),
                        "detail": str(item.get("detail") or item.get("how_to_avoid") or ""),
                    }
                )
            elif isinstance(item, str) and item.strip():
                out.append({"title": item.strip(), "detail": ""})
    return out


def _valid_briefing(data: dict[str, Any]) -> bool:
    return bool(
        _normalise_scams(data.get("common_scams"))
        and _normalise_tips(data.get("cultural_etiquette"))
        and _normalise_tips(data.get("transport_and_women_safety"))
        and _normalise_tips(data.get("money_and_tipping"))
    )


class SafetyBriefingService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def generate(
        self,
        trip: Trip,
        *,
        focus: str | None = None,
    ) -> dict[str, Any]:
        destination = trip.destination or ""
        group_preference = _trip_group_preference(trip)
        resolved_focus = _resolve_focus(focus, group_preference)
        ladies_only = resolved_focus == "ladies_only" or group_preference == "ladies_only"

        cache_key = (destination.lower().strip(), resolved_focus)
        cached = _CACHE.get(cache_key)
        if cached and cached[0] > time.time():
            return cached[1]

        date_range = ""
        if trip.start_date and trip.end_date:
            date_range = f"{trip.start_date.isoformat()} to {trip.end_date.isoformat()}"

        activities = await _load_activities(self.session, trip.id)
        context_block = _context_block(
            destination, date_range, group_preference, resolved_focus, activities
        )

        payload: dict[str, Any] | None = None
        try:
            provider = get_llm_provider()
            result = await provider.generate(
                _system_prompt(resolved_focus, ladies_only), context_block
            )
            if isinstance(result, dict) and _valid_briefing(result):
                payload = {
                    "destination": destination,
                    "focus": resolved_focus,
                    "group_preference": group_preference,
                    "ladies_only_tailored": ladies_only,
                    "generated_at": datetime.now(timezone.utc).isoformat(),
                    "source": "llm",
                    "common_scams": _normalise_scams(result.get("common_scams")),
                    "cultural_etiquette": _normalise_tips(result.get("cultural_etiquette")),
                    "transport_and_women_safety": _normalise_tips(
                        result.get("transport_and_women_safety")
                    ),
                    "money_and_tipping": _normalise_tips(result.get("money_and_tipping")),
                }
            else:
                logger.warning(
                    "safety_briefing_llm_invalid dest=%s focus=%s; using fallback",
                    destination,
                    resolved_focus,
                )
        except Exception as exc:  # noqa: BLE001 - briefing is best-effort
            logger.warning(
                "safety_briefing_llm_failed dest=%s err=%s; using fallback",
                destination,
                exc,
            )

        if payload is None:
            payload = _fallback(destination, resolved_focus, group_preference, ladies_only)

        _CACHE[cache_key] = (time.time() + _CACHE_TTL_SECONDS, payload)
        return payload