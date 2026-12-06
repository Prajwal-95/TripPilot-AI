"""Unit tests for the sightseeing-only food policy in AI itinerary generation.

Product rule: food / tea / coffee / breakfast / lunch / dinner stops are NEVER
added as itinerary stops unless the traveller explicitly selects ``"food"`` (or
``"culinary"``) in their ``travel_styles``.

Covers:
1. ``travel_styles=["nature", "heritage"]`` -> ZERO food-category stops and ZERO
   tea / coffee / breakfast / lunch / dinner / restaurant / cafe stops.
2. ``travel_styles=["food", "culture"]`` -> authentic food stops are kept.
"""

from __future__ import annotations

import pytest

from app.api.v1.trips import _normalize_days
from app.integrations.llm import MockLLMProvider
from app.services.food_filter import (
    apply_food_policy,
    food_prompt_rule,
    food_requested,
    is_food_stop,
    normalize_styles,
)

# Keywords that must never appear in a sightseeing-only itinerary stop.
FOOD_KEYWORDS = (
    "tea",
    "coffee",
    "breakfast",
    "lunch",
    "dinner",
    "cafe",
    "café",
    "restaurant",
    "street food",
    "street-food",
    "buffet",
    "pub",
    "bar",
)


def _activity(name: str, category: str, location: str = "Goa, India") -> dict:
    return {
        "name": name,
        "category": category,
        "start_time": "09:00",
        "duration_min": 60,
        "estimated_cost_minor": 0,
        "location_name": location,
        "notes": "",
        "lat": None,
        "lng": None,
    }


def _day_with_mixed_stops() -> dict:
    """A day deliberately seeded with food / drink stops of every flavour."""
    return {
        "day_index": 1,
        "theme": "Mixed",
        "activities": [
            _activity("Baga Beach Sunrise Walk", "nature"),
            _activity("Cafe Coffee Day", "cafe"),
            _activity("Lunch at Fisherman's Wharf", "food"),
            _activity("Fort Aguada Lighthouse", "sightseeing"),
            _activity("Evening Chai Tapri", "other", "Tea Stall, Candolim, Goa"),
            _activity("Dinner at Gunpowder", "restaurant"),
        ],
    }


def _contains_food_keyword(text: str) -> bool:
    low = text.lower()
    return any(kw in low for kw in FOOD_KEYWORDS)


# ---------------------------------------------------------------------------
# food_requested / normalize_styles
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "styles,expected",
    [
        (["nature", "heritage"], False),
        (["comfortable"], False),
        ([], False),
        (None, False),
        ("nature", False),
        (["food", "culture"], True),
        (["culinary"], True),
        ("food", True),
        (["Food", "CULTURE"], True),
        (["street-food"], True),
    ],
)
def test_food_requested(styles, expected):
    assert food_requested(styles) is expected


def test_normalize_styles_coerces_string_and_none():
    assert normalize_styles(None) == []
    assert normalize_styles("nature") == ["nature"]
    assert normalize_styles(["a", "b"]) == ["a", "b"]


# ---------------------------------------------------------------------------
# is_food_stop
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "activity",
    [
        _activity("Lunch at local spot", "food"),
        _activity("Cafe Coffee Day", "cafe"),
        _activity("Morning breakfast buffet", "other"),
        _activity("Dinner experience", "restaurant"),
        _activity("Evening Chai Tapri", "other", "Tea Stall, Candolim"),
        _activity("Iced coffee break", "other"),
    ],
)
def test_is_food_stop_true(activity):
    assert is_food_stop(activity) is True


@pytest.mark.parametrize(
    "activity",
    [
        _activity("Fort Aguada Lighthouse", "sightseeing"),
        _activity("Barcelona Cathedral", "sightseeing"),  # 'bar' must not match
        _activity("Public Garden", "nature"),  # 'pub' must not match
        _activity("City Museum", "culture"),
    ],
)
def test_is_food_stop_false(activity):
    assert is_food_stop(activity) is False


# ---------------------------------------------------------------------------
# food_prompt_rule
# ---------------------------------------------------------------------------


def test_food_prompt_rule_forbids_when_not_selected():
    rule = food_prompt_rule(["nature", "heritage"])
    assert "NOT selected" in rule
    assert "STRICTLY FORBID" in rule


def test_food_prompt_rule_allows_when_selected():
    rule = food_prompt_rule(["food", "culture"])
    assert "IS selected" in rule


# ---------------------------------------------------------------------------
# _normalize_days — sightseeing-only enforcement
# ---------------------------------------------------------------------------


def test_normalize_days_sightseeing_only_produces_zero_food():
    days = _normalize_days(
        [_day_with_mixed_stops()],
        "Goa, India",
        max_places_per_day=6,
        travel_styles=["nature", "heritage"],
    )
    acts = days[0]["activities"]

    # Zero food-category stops.
    assert all(a["category"] not in {"food", "restaurant", "cafe", "café"} for a in acts)
    # Zero tea / coffee / breakfast / lunch / dinner / restaurant / cafe stops.
    for a in acts:
        assert not _contains_food_keyword(a["name"]), a["name"]
        assert not _contains_food_keyword(a["location_name"]), a["location_name"]
    # The non-food sightseeing stops are preserved.
    names = {a["name"] for a in acts}
    assert "Baga Beach Sunrise Walk" in names
    assert "Fort Aguada Lighthouse" in names
    # Count is preserved (food stops are replaced, never dropped).
    assert len(acts) == 6


def test_normalize_days_food_selected_keeps_food_stops():
    days = _normalize_days(
        [_day_with_mixed_stops()],
        "Goa, India",
        max_places_per_day=6,
        travel_styles=["food", "culture"],
    )
    acts = days[0]["activities"]
    categories = {a["category"] for a in acts}
    assert "food" in categories
    assert "restaurant" in categories
    names = {a["name"] for a in acts}
    assert "Lunch at Fisherman's Wharf" in names
    assert "Dinner at Gunpowder" in names


def test_normalize_days_no_styles_defaults_to_no_filtering():
    # Backward-compat: callers that do not pass travel_styles keep food stops.
    days = _normalize_days([_day_with_mixed_stops()], "Goa, India", max_places_per_day=6)
    categories = {a["category"] for a in days[0]["activities"]}
    assert "food" in categories


# ---------------------------------------------------------------------------
# apply_food_policy (used by the async generation job + AI optimize)
# ---------------------------------------------------------------------------


def test_apply_food_policy_replaces_food_when_not_selected():
    days = [_day_with_mixed_stops()]
    apply_food_policy(days, ["nature", "heritage"])
    acts = days[0]["activities"]
    assert all(a["category"] not in {"food", "restaurant", "cafe", "café"} for a in acts)
    assert all(not _contains_food_keyword(a["name"]) for a in acts)
    assert len(acts) == 6


def test_apply_food_policy_noop_when_food_selected():
    days = [_day_with_mixed_stops()]
    apply_food_policy(days, ["food"])
    categories = {a["category"] for a in days[0]["activities"]}
    assert "food" in categories


# ---------------------------------------------------------------------------
# MockLLMProvider fallback builder honours the food policy
# ---------------------------------------------------------------------------


async def _mock_generate(travel_styles: list[str]) -> list[dict]:
    provider = MockLLMProvider()
    system_prompt = "You are an expert travel planner.\n" + food_prompt_rule(travel_styles)
    user_prompt = "Destination: Goa, India\nNumber of days: 2\n"
    result = await provider.generate(system_prompt, user_prompt)
    # Run the result through the same normalization the API uses.
    normalized = _normalize_days(
        result["days"], "Goa, India", max_places_per_day=6, travel_styles=travel_styles
    )
    return [a for day in normalized for a in day["activities"]]


@pytest.mark.asyncio
async def test_mock_provider_sightseeing_only_has_zero_food():
    acts = await _mock_generate(["nature", "heritage"])
    assert acts, "mock provider must produce activities"
    assert all(a["category"] != "food" for a in acts)
    assert all(not _contains_food_keyword(a["name"]) for a in acts)


@pytest.mark.asyncio
async def test_mock_provider_food_selected_includes_food():
    acts = await _mock_generate(["food", "culture"])
    assert any(a["category"] == "food" for a in acts)