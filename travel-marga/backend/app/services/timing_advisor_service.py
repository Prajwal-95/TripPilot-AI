"""AI "Golden Hour & Crowd-Beat" Smart Timing Advisor.

Inspects a single trip day's ordered stops and returns insider timing
intelligence:

  * ``golden_hour_window`` / ``morning_golden_hour_window`` — the day's best
    soft-light windows.
  * ``headline_insight`` — a 1–2 sentence actionable summary.
  * ``stop_insights`` — one entry per activity with ``current_slot``,
    ``recommended_slot``, ``crowd_level``, ``heat_risk``, ``is_golden_hour_pick``
    and a concise insider ``tip``.
  * ``optimized_activities`` — the day's activities re-sequenced / re-timed into
    their ideal slots, preserving every activity's ``id``, ``title``,
    ``priority``, ``lat``, ``lng`` and ``notes``.

The LLM is tried first; if the provider is unavailable or returns invalid JSON
we fall back to a deterministic classifier (outdoor/beach/viewpoint/fort stops
→ early-morning or sunset golden-hour windows; cafes/museums/markets → midday)
so the endpoint **never** fails with ``500``/``502``. Results are cached
in-memory for 30 minutes keyed by ``(trip_id, day_number, activity_signature)``.

No database migrations are required — everything is assembled from existing
tables (``trips`` + the current itinerary version's day activities).
"""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.integrations.llm import get_llm_provider
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.trips import Trip

logger = get_logger(__name__)

# In-memory TTL cache: (trip_id, day_number, signature) -> (expires_at, payload)
_CACHE: dict[tuple[str, int, str], tuple[float, dict[str, Any]]] = {}
_CACHE_TTL_SECONDS = 60 * 30  # 30 minutes

_EVENING_GOLDEN = "05:30 PM – 06:15 PM"
_MORNING_GOLDEN = "06:15 AM – 07:00 AM"

# Keyword heuristics (zero-config, offline).
_SUNSET_HINTS = (
    "beach", "fort", "viewpoint", "view point", "sunset", "lighthouse", "cape",
    "point", "pier", "dock", "harbor", "harbour", "island", "lake", "overlook",
    "cliff", "bay", "coast", "shore", "jetty", "ghat", "backwater", "cruise",
    "river", "sunrise point", "scenic", "lookout", "terrace", "rooftop",
)
_MORNING_HINTS = (
    "sunrise", "temple", "monument", "palace", "hike", "trek", "trail", "nature",
    "wildlife", "safari", "falls", "waterfall", "ruins", "garden", "park",
    "fort", "lake", "bird", "sanctuary", "heritage", "old town", "market",
)
_INDOOR_HINTS = (
    "cafe", "café", "restaurant", "museum", "gallery", "mall", "shop", "indoor",
    "spa", "lunch", "dinner", "breakfast", "bar", "pub", "lounge", "theater",
    "theatre", "cinema", "show", "workshop", "class", "tasting", "wine",
    "brewery", "spa", "buffet", "food", "kitchen",
)


# --------------------------------------------------------------------------- #
# Time helpers (all "HH:MM" 24-hour strings)
# --------------------------------------------------------------------------- #
def _to_minutes(hhmm: str) -> int | None:
    try:
        parts = str(hhmm).strip().split(":")
        h = int(parts[0])
        m = int(parts[1]) if len(parts) > 1 else 0
        if 0 <= h < 24 and 0 <= m < 60:
            return h * 60 + m
    except (ValueError, IndexError):
        return None
    return None


def _to_hhmm(mins: int) -> str:
    mins %= 24 * 60
    return f"{mins // 60:02d}:{mins % 60:02d}"


def _end_time(start_time: str, duration_min: int) -> str:
    start = _to_minutes(start_time)
    if start is None:
        return start_time
    return _to_hhmm(start + max(0, int(duration_min or 0)))


def _slot(start_time: str, duration_min: int) -> str:
    return f"{start_time} – {_end_time(start_time, duration_min)}"


# --------------------------------------------------------------------------- #
# Classification (shared by fallback + defensive normalisation)
# --------------------------------------------------------------------------- #
def _classify(name: str, category: str, location: str) -> str:
    """Return one of ``"sunset"``, ``"morning"`` or ``"midday"``."""
    text = f"{name} {category} {location}".lower()
    if any(h in text for h in _INDOOR_HINTS):
        return "midday"
    if any(h in text for h in _SUNSET_HINTS):
        return "sunset"
    if any(h in text for h in _MORNING_HINTS):
        return "morning"
    cat = (category or "").lower()
    if cat in ("nature", "sightseeing"):
        return "morning"
    return "midday"


def _heat_for(bucket: str, category: str) -> str:
    if _classify("", category, "") == "midday" and bucket == "midday":
        return "low"  # indoor midday stop
    if bucket == "midday":
        return "high"
    if bucket == "sunset":
        return "moderate"
    return "low"


def _crowd_for(bucket: str) -> str:
    if bucket in ("sunset", "midday"):
        return "peak"
    return "moderate"


def _tip_for(bucket: str, golden_start: str) -> str:
    if bucket == "sunset":
        return f"Best sunset lighting around {golden_start} — arrive 20 min early to claim a spot."
    if bucket == "morning":
        return "Arrive before 8:30 AM to beat tour buses and the midday heat."
    return "Keep this for the 12:30–3:00 PM heat peak — a cool, shaded midday escape."


# --------------------------------------------------------------------------- #
# Data loading
# --------------------------------------------------------------------------- #
async def _load_day_activities(
    session: AsyncSession, trip_id: str, day_number: int
) -> tuple[Day | None, list[Activity]]:
    version = (
        await session.execute(
            select(ItineraryVersion).where(
                ItineraryVersion.trip_id == trip_id,
                ItineraryVersion.is_current == True,  # noqa: E712
            )
        )
    ).scalar_one_or_none()
    if version is None:
        return None, []
    day = (
        await session.execute(
            select(Day)
            .where(
                Day.itinerary_version_id == version.id,
                Day.day_index == day_number,
            )
        )
    ).scalar_one_or_none()
    if day is None:
        return None, []
    acts = list(
        (
            await session.execute(
                select(Activity)
                .where(Activity.day_id == day.id)
                .order_by(Activity.position)
            )
        ).scalars().all()
    )
    return day, acts


def _signature(acts: list[Activity]) -> str:
    return "|".join(f"{a.id}:{a.start_time}:{a.duration_min}" for a in acts)


def _activity_brief(a: Activity) -> dict[str, Any]:
    return {
        "id": a.id,
        "title": a.name,
        "category": a.category or "",
        "start_time": a.start_time,
        "end_time": _end_time(a.start_time, a.duration_min),
        "duration_min": a.duration_min,
        "priority": a.priority or "flexible",
        "lat": a.lat,
        "lng": a.lng,
        "notes": a.notes or "",
        "location_name": a.location_name or "",
    }


# --------------------------------------------------------------------------- #
# Prompt
# --------------------------------------------------------------------------- #
def _system_prompt() -> str:
    return (
        "You are an expert local photographer + crowd-savvy travel planner. "
        "Analyse each stop on the given day and return insider timing intelligence: "
        "which stops hit golden hour around sunset/sunrise, which outdoor stops get "
        "uncomfortably hot at midday, and when tourist crowds peak. Re-sequence and "
        "re-time the day into ideal slots. "
        "Return ONLY valid JSON with exactly these keys: "
        '"golden_hour_window": str (e.g. "05:30 PM – 06:15 PM"); '
        '"morning_golden_hour_window": str; '
        '"headline_insight": str (1-2 sentence actionable summary); '
        '"stop_insights": a list with one object per activity each {"activity_id": str, '
        '"title": str, "current_slot": str, "recommended_slot": str, '
        '"crowd_level": one of "low"|"moderate"|"peak", '
        '"heat_risk": one of "low"|"moderate"|"high", '
        '"is_golden_hour_pick": bool, "tip": str}; '
        '"optimized_activities": a list of {"activity_id": str, "start_time": "HH:MM", '
        '"end_time": "HH:MM"} in the recommended order. No prose outside the JSON.'
    )


def _context_block(destination: str, date_str: str, acts: list[dict[str, Any]]) -> str:
    lines = [f"Destination: {destination}", f"Date: {date_str or 'flexible'}"]
    if acts:
        lines.append("Ordered stops for the day:")
        for a in acts:
            lines.append(
                f"- id={a['id']} | {a['title']} | category={a['category']} | "
                f"{a['start_time']}–{a['end_time']} | priority={a['priority']}"
            )
    else:
        lines.append("No stops planned for this day.")
    return "\n".join(lines)


# --------------------------------------------------------------------------- #
# Deterministic fallback
# --------------------------------------------------------------------------- #
def _fallback(destination: str, day_number: int, acts: list[dict[str, Any]]) -> dict[str, Any]:
    buckets: dict[str, list[dict[str, Any]]] = {"morning": [], "midday": [], "sunset": []}
    for a in acts:
        buckets[_classify(a["title"], a["category"], a.get("location_name", ""))].append(a)

    # Assign sequential slots within each bucket.
    starts = {"morning": _to_minutes("07:30") or 450, "midday": _to_minutes("12:30") or 750, "sunset": _to_minutes("17:00") or 1020}
    optimized: list[dict[str, Any]] = []
    ordered_acts: list[dict[str, Any]] = []
    for bucket in ("morning", "midday", "sunset"):
        cursor = starts[bucket]
        for a in buckets[bucket]:
            dur = int(a.get("duration_min") or 60)
            start_hhmm = _to_hhmm(cursor)
            end_hhmm = _to_hhmm(cursor + dur)
            entry = dict(a)
            entry["recommended_slot"] = f"{start_hhmm} – {end_hhmm}"
            entry["_bucket"] = bucket
            ordered_acts.append(entry)
            optimized.append(
                {
                    "id": a["id"],
                    "title": a["title"],
                    "category": a["category"],
                    "start_time": start_hhmm,
                    "end_time": end_hhmm,
                    "priority": a["priority"],
                    "lat": a["lat"],
                    "lng": a["lng"],
                    "notes": a["notes"],
                }
            )
            cursor += dur + 15  # 15-min buffer between stops

    stop_insights = []
    golden_pick = None
    indoor_pick = None
    for a in ordered_acts:
        bucket = a["_bucket"]
        if bucket == "sunset" and golden_pick is None:
            golden_pick = a["title"]
        if bucket == "midday" and indoor_pick is None and _classify("", a["category"], "") == "midday":
            indoor_pick = a["title"]
        stop_insights.append(
            {
                "activity_id": a["id"],
                "title": a["title"],
                "current_slot": _slot(a["start_time"], a.get("duration_min", 60)),
                "recommended_slot": a["recommended_slot"],
                "crowd_level": _crowd_for(bucket),
                "heat_risk": _heat_for(bucket, a["category"]),
                "is_golden_hour_pick": bucket == "sunset",
                "tip": _tip_for(bucket, _EVENING_GOLDEN.split(" – ")[0]),
            }
        )

    # Headline insight.
    if golden_pick or indoor_pick:
        parts = []
        if golden_pick:
            parts.append(f"move {golden_pick} to ~5:30 PM for sunset golden hour")
        if indoor_pick:
            parts.append(f"shift {indoor_pick} into the 12:30–3:00 PM heat peak")
        headline = "Insider timing: " + " and ".join(parts) + "."
    else:
        headline = (
            "Front-load outdoor sights early (before 10:30 AM) and keep midday free "
            "for shaded/indoor stops; save any scenic viewpoints for the evening golden hour."
        )

    return {
        "destination": destination,
        "day_number": day_number,
        "date": acts[0].get("date") if acts else None,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "fallback",
        "golden_hour_window": _EVENING_GOLDEN,
        "morning_golden_hour_window": _MORNING_GOLDEN,
        "headline_insight": headline,
        "stop_insights": stop_insights,
        "optimized_activities": optimized,
    }


# --------------------------------------------------------------------------- #
# Normalisation (defensive against odd LLM shapes)
# --------------------------------------------------------------------------- #
_VALID_CROWD = {"low", "moderate", "peak"}
_VALID_HEAT = {"low", "moderate", "high"}


def _norm_crowd(v: Any) -> str:
    s = str(v or "").strip().lower()
    return s if s in _VALID_CROWD else "moderate"


def _norm_heat(v: Any) -> str:
    s = str(v or "").strip().lower()
    return s if s in _VALID_HEAT else "low"


def _build_optimized(
    acts: list[dict[str, Any]], llm_optimized: Any
) -> list[dict[str, Any]]:
    """Reconstruct optimized activities preserving id/title/priority/lat/lng/notes."""
    time_map: dict[str, tuple[str, str]] = {}
    order: list[str] = []
    if isinstance(llm_optimized, list):
        for item in llm_optimized:
            if not isinstance(item, dict):
                continue
            aid = str(item.get("activity_id") or item.get("id") or "").strip()
            if not aid:
                continue
            st = item.get("start_time")
            et = item.get("end_time")
            if _to_minutes(st) is not None:
                time_map[aid] = (str(st), str(et) if _to_minutes(et) is not None else _end_time(str(st), 60))
            if aid not in order:
                order.append(aid)

    by_id = {a["id"]: a for a in acts}
    ordered_ids = [i for i in order if i in by_id] + [a["id"] for a in acts if a["id"] not in order]

    out: list[dict[str, Any]] = []
    for idx, aid in enumerate(ordered_ids):
        a = by_id[aid]
        if aid in time_map:
            st, et = time_map[aid]
        else:
            st = a["start_time"]
            et = a["end_time"]
        out.append(
            {
                "id": a["id"],
                "title": a["title"],
                "category": a["category"],
                "start_time": st,
                "end_time": et,
                "priority": a["priority"],
                "lat": a["lat"],
                "lng": a["lng"],
                "notes": a["notes"],
                "position": idx,
            }
        )
    return out


def _normalise_stop_insights(
    value: Any, acts: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    by_id = {a["id"]: a for a in acts}
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    if isinstance(value, list):
        for item in value:
            if not isinstance(item, dict):
                continue
            aid = str(item.get("activity_id") or item.get("id") or "").strip()
            src = by_id.get(aid)
            if src is None:
                continue
            seen.add(aid)
            out.append(
                {
                    "activity_id": aid,
                    "title": str(item.get("title") or src["title"]),
                    "current_slot": str(item.get("current_slot") or _slot(src["start_time"], src.get("duration_min", 60))),
                    "recommended_slot": str(item.get("recommended_slot") or src["start_time"]),
                    "crowd_level": _norm_crowd(item.get("crowd_level")),
                    "heat_risk": _norm_heat(item.get("heat_risk")),
                    "is_golden_hour_pick": bool(item.get("is_golden_hour_pick")),
                    "tip": str(item.get("tip") or ""),
                }
            )
    # Any activity the LLM omitted still gets an insight (defensive).
    for a in acts:
        if a["id"] in seen:
            continue
        bucket = _classify(a["title"], a["category"], a.get("location_name", ""))
        out.append(
            {
                "activity_id": a["id"],
                "title": a["title"],
                "current_slot": _slot(a["start_time"], a.get("duration_min", 60)),
                "recommended_slot": a["start_time"],
                "crowd_level": _crowd_for(bucket),
                "heat_risk": _heat_for(bucket, a["category"]),
                "is_golden_hour_pick": bucket == "sunset",
                "tip": _tip_for(bucket, _EVENING_GOLDEN.split(" – ")[0]),
            }
        )
    return out


def _valid_analysis(data: dict[str, Any]) -> bool:
    return bool(data.get("stop_insights")) and bool(data.get("optimized_activities"))


# --------------------------------------------------------------------------- #
# Service
# --------------------------------------------------------------------------- #
class TimingAdvisorService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def analyze(self, trip: Trip, *, day_number: int) -> dict[str, Any]:
        destination = trip.destination or ""
        day, day_acts = await _load_day_activities(self.session, trip.id, day_number)
        if day is None:
            from app.core.errors import NotFoundError

            raise NotFoundError("Day not found")

        acts = [_activity_brief(a) for a in day_acts]
        date_str = day.date.isoformat() if day.date else ""
        for a in acts:
            a["date"] = date_str

        sig = _signature(day_acts)
        cache_key = (trip.id, day_number, sig)
        cached = _CACHE.get(cache_key)
        if cached and cached[0] > time.time():
            return cached[1]

        payload: dict[str, Any] | None = None
        try:
            provider = get_llm_provider()
            result = await provider.generate(
                _system_prompt(), _context_block(destination, date_str, acts)
            )
            if isinstance(result, dict) and _valid_analysis(result):
                golden = str(result.get("golden_hour_window") or _EVENING_GOLDEN)
                payload = {
                    "destination": destination,
                    "day_number": day_number,
                    "date": date_str or None,
                    "generated_at": datetime.now(timezone.utc).isoformat(),
                    "source": "llm",
                    "golden_hour_window": golden,
                    "morning_golden_hour_window": str(
                        result.get("morning_golden_hour_window") or _MORNING_GOLDEN
                    ),
                    "headline_insight": str(result.get("headline_insight") or ""),
                    "stop_insights": _normalise_stop_insights(
                        result.get("stop_insights"), acts
                    ),
                    "optimized_activities": _build_optimized(
                        acts, result.get("optimized_activities")
                    ),
                }
            else:
                logger.warning(
                    "timing_advisor_llm_invalid trip=%s day=%s; using fallback",
                    trip.id,
                    day_number,
                )
        except Exception as exc:  # noqa: BLE001 - advisor is best-effort
            logger.warning(
                "timing_advisor_llm_failed trip=%s day=%s err=%s; using fallback",
                trip.id,
                day_number,
                exc,
            )

        if payload is None:
            payload = _fallback(destination, day_number, acts)

        _CACHE[cache_key] = (time.time() + _CACHE_TTL_SECONDS, payload)
        return payload