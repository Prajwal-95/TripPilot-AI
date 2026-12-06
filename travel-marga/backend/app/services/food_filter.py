"""Food-stop policy for AI itinerary generation.

The product rule: **food, tea, coffee, breakfast, lunch and dinner spots are
NEVER added as itinerary stops unless the user explicitly selects ``"food"`` (or
``"culinary"``) in their trip's ``travel_styles``.**

This module is the single source of truth used by:

* the prompt builders (``generation_service.py`` / ``trips.py``) via
  :func:`food_prompt_rule`, and
* the deterministic post-processing filter (``trips.py`` ``_normalize_days`` /
  ``generation_service``) via :func:`is_food_stop` + :func:`sightseeing_filler`.

Keeping the logic here means the LLM prompt and the safety-net filter can never
drift apart.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from typing import Any

# Categories that always represent a food / drink stop.
FOOD_CATEGORIES: frozenset[str] = frozenset(
    {
        "food",
        "restaurant",
        "cafe",
        "café",
        "dining",
        "meal",
        "breakfast",
        "lunch",
        "dinner",
        "street-food",
        "street_food",
        "streetfood",
        "eatery",
        "bistro",
        "grill",
        "buffet",
        "brunch",
        "snack",
    }
)

# Style keys (normalised) that opt the trip INTO food stops.
_FOOD_STYLE_KEYS: frozenset[str] = frozenset(
    {
        "food",
        "culinary",
        "cuisine",
        "foodie",
        "dining",
        "street-food",
        "streetfood",
        "local-food",
    }
)

# Word-boundary keyword match so "Bar" does not match "Barcelona" and "Pub"
# does not match "Public". Matches tea / coffee / meals / cafes / restaurants.
_FOOD_KEYWORD_RE = re.compile(
    r"\b("
    r"tea|coffee|breakfast|lunch|dinner|brunch|cafe|café|restaurant|"
    r"street[\s-]?food|buffet|snack|eatery|bistro|grill|kitchen|pub|bar|"
    r"dining|meal|food|drinks?|juice|bakery|patisserie|dessert"
    r")\b",
    re.IGNORECASE,
)

# Deterministic sightseeing replacements used by the safety-net filter. None of
# these contain a food keyword, so a replaced stop can never re-trigger the
# filter. Kept generic-but-real so a fallback itinerary still reads sensibly.
SIGHTSEEING_FILLERS: tuple[tuple[str, str], ...] = (
    ("Heritage Fort & Ramparts", "sightseeing"),
    ("City Museum & Gallery", "culture"),
    ("Botanical Garden Walk", "nature"),
    ("Scenic Hilltop Viewpoint", "sightseeing"),
    ("Old Town Heritage Trail", "culture"),
    ("Lakeside Promenade", "nature"),
    ("Historic Temple Complex", "culture"),
    ("Sculpture & Art Park", "sightseeing"),
    ("Grand Cathedral Square", "sightseeing"),
    ("Riverside Gardens", "nature"),
    ("Ancient Rock Caves", "adventure"),
    ("Panoramic Ridge Trek", "adventure"),
)


def _style_key(value: str) -> str:
    return str(value).strip().lower().replace("_", "-").replace(" ", "-")


def normalize_styles(styles: Any) -> list[str]:
    """Coerce a ``travel_styles`` value (str / list / None) into a clean list."""
    if styles is None:
        return []
    if isinstance(styles, str):
        s = styles.strip()
        return [s] if s else []
    if isinstance(styles, (list, tuple, set)):
        return [str(v).strip() for v in styles if str(v).strip()]
    return [str(styles).strip()]


def food_requested(styles: Any) -> bool:
    """True when the traveller explicitly opted into food / culinary stops."""
    return any(_style_key(s) in _FOOD_STYLE_KEYS for s in normalize_styles(styles))


def is_food_stop(activity: Mapping[str, Any]) -> bool:
    """True when an activity is a food / drink stop (by category or keywords)."""
    category = str(activity.get("category") or "").strip().lower()
    if category in FOOD_CATEGORIES:
        return True
    name = str(activity.get("name") or "")
    if _FOOD_KEYWORD_RE.search(name):
        return True
    location = str(activity.get("location_name") or "")
    if _FOOD_KEYWORD_RE.search(location):
        return True
    return False


def food_prompt_rule(styles: Any) -> str:
    """Return the conditional prompt rule for the given ``travel_styles``."""
    if food_requested(styles):
        return (
            "FOOD POLICY: 'food'/'culinary' IS selected for this trip — you MAY "
            "include iconic local food experiences and signature restaurants "
            "alongside the sightseeing, landmarks, nature, heritage and viewpoint "
            "stops."
        )
    return (
        "FOOD POLICY: 'food'/'culinary' is NOT selected for this trip — EVERY stop "
        "MUST be sightseeing, landmarks, nature, temples/heritage, viewpoints, "
        "parks, museums, or adventure attractions ONLY. STRICTLY FORBID tea stalls, "
        "coffee shops (e.g. Cafe Coffee Day), breakfast spots, restaurants, "
        "street-food stops, buffets, pubs, bars, or any generic meal break as an "
        "itinerary item. Do NOT use the 'food' category for any activity."
    )


def sightseeing_filler(
    used_names: Iterable[str],
    destination: str,
    *,
    start_time: str,
    duration_min: int,
    priority: str = "flexible",
) -> dict[str, Any]:
    """Build a deterministic sightseeing stop that replaces a food stop.

    Picks the first filler whose name is not already used in the day so the
    replacement never duplicates an existing stop. Falls back to a destination
    suffixed name if every filler is taken.
    """
    used = {str(n).strip().lower() for n in used_names}
    chosen_name: str | None = None
    chosen_category = "sightseeing"
    for name, category in SIGHTSEEING_FILLERS:
        if name.lower() not in used:
            chosen_name = name
            chosen_category = category
            break
    if chosen_name is None:
        chosen_name = f"{destination} Scenic Landmark".strip()

    return {
        "name": chosen_name,
        "category": chosen_category,
        "priority": priority,
        "start_time": start_time,
        "duration_min": duration_min,
        "estimated_cost_minor": 0,
        "location_name": destination,
        "notes": "",
        "lat": None,
        "lng": None,
    }


def apply_food_policy(days: list[dict[str, Any]], styles: Any) -> list[dict[str, Any]]:
    """Replace food stops with sightseeing stops across ``days`` when not opted in.

    Mutates and returns ``days``. When ``food``/``culinary`` is selected the days
    are returned unchanged. Each replaced stop keeps its original time slot and
    duration so the schedule shape is preserved (never dropping below the
    per-day activity minimum).
    """
    if food_requested(styles):
        return days
    destination = ""
    for day in days:
        if not isinstance(day, dict):
            continue
        acts = day.get("activities")
        if not isinstance(acts, list):
            continue
        used: list[str] = []
        new_acts: list[dict[str, Any]] = []
        for act in acts:
            if not isinstance(act, dict):
                continue
            if is_food_stop(act):
                filler = sightseeing_filler(
                    used,
                    destination or str(act.get("location_name") or ""),
                    start_time=str(act.get("start_time") or "09:00"),
                    duration_min=int(act.get("duration_min") or 60),
                )
                new_acts.append(filler)
                used.append(filler["name"])
            else:
                new_acts.append(act)
                used.append(str(act.get("name") or ""))
        day["activities"] = new_acts
    return days