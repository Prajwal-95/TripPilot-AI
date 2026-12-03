"""Tests for chunked/continued AI itinerary generation."""

from __future__ import annotations

import pytest

from app.api.v1.trips import (
    _build_generation_prompt,
    _enforce_budget,
    _generate_days_with_continuation,
    _missing_day_indices,
)


def _day(idx: int, activities: int = 3) -> dict:
    return {
        "day_index": idx,
        "theme": f"Day {idx}",
        "date": f"2026-07-{idx:02d}",
        "activities": [
            {
                "name": f"Activity {idx}-{j}",
                "category": "sightseeing",
                "start_time": f"{9 + j:02d}:00",
                "duration_min": 60,
                "estimated_cost_minor": 1000,
                "location_name": "Rome",
                "notes": "Short note.",
            }
            for j in range(activities)
        ],
    }


class _ScriptedProvider:
    """Returns one batch of days per call and records the prompts it received."""

    def __init__(self, batches: list[list[dict]]) -> None:
        self.batches = list(batches)
        self.prompts: list[tuple[str, str]] = []

    async def generate(self, system_prompt: str, user_prompt: str) -> dict:
        self.prompts.append((system_prompt, user_prompt))
        return {"destination": "Rome", "days": self.batches.pop(0)}


_TRIP = {
    "destination": "Rome",
    "start_date": "2026-07-01",
    "end_date": "2026-07-11",
    "travelers": 2,
    "budget_minor": 100000,
    "currency": "EUR",
    "preferences": {"trip_style": ["comfortable"]},
}


def test_missing_day_indices():
    assert _missing_day_indices([_day(1), _day(3)], 4) == [2, 4]
    assert _missing_day_indices([_day(i) for i in range(1, 12)], 11) == []


def test_enforce_budget_scales_and_absorbs_remainder():
    days = [
        {
            "activities": [
                {"estimated_cost_minor": 1000},
                {"estimated_cost_minor": 2000},
            ]
        }
    ]
    _enforce_budget(days, 1500)
    assert sum(a["estimated_cost_minor"] for a in days[0]["activities"]) == 1500


def test_subset_prompt_is_compact_and_explicit():
    prompt = _build_generation_prompt(
        _TRIP, 11, ["Colosseum"], day_indices=[9, 10, 11], previous_days_summary="Day 1: old"
    )
    assert "Days to output: 9, 10, 11" in prompt
    assert "ONLY these days" in prompt
    assert "Dates (day=date): 9=2026-07-09, 10=2026-07-10, 11=2026-07-11" in prompt
    assert "3-4 activities per day" in prompt
    assert "max 120 characters" in prompt
    assert "Already planned" in prompt
    assert "Day 1: old" in prompt
    # The old verbose date-array/schema scaffolding is gone.
    assert '"date": "YYYY-MM-DD"' not in prompt.replace('"date":"YYYY-MM-DD"', "")


def test_prompt_requests_pacing_and_exact_venues():
    trip = {**_TRIP, "preferences": {"trip_style": ["comfortable"], "max_places_per_day": 6}}
    prompt = _build_generation_prompt(trip, 3, [])

    assert "Max places per day: 6" in prompt
    assert "3-6 activities per day" in prompt
    assert "REAL, specific venue/landmark names" in prompt
    assert "complete street/neighborhood/city address" in prompt
    assert "accurate numeric lat and lng" in prompt


@pytest.mark.asyncio
async def test_long_trip_is_chunked_and_merged():
    provider = _ScriptedProvider(
        [
            [_day(i) for i in range(1, 6)],
            [_day(i) for i in range(6, 11)],
            [_day(11)],
        ]
    )
    days = await _generate_days_with_continuation(provider, _TRIP, 11, [])

    assert [d["day_index"] for d in days] == list(range(1, 12))
    assert all(len(d["activities"]) == 3 for d in days)
    assert len(provider.prompts) == 3
    assert "Days to output: 1, 2, 3, 4, 5" in provider.prompts[0][0]
    assert "Days to output: 6, 7, 8, 9, 10" in provider.prompts[1][0]
    assert "Days to output: 11" in provider.prompts[2][0]
    assert "Already planned" in provider.prompts[2][0]


@pytest.mark.asyncio
async def test_incomplete_short_trip_is_continued():
    provider = _ScriptedProvider([[_day(1), _day(2)], [_day(3)]])
    trip = {**_TRIP, "end_date": "2026-07-03"}
    days = await _generate_days_with_continuation(provider, trip, 3, [])

    assert [d["day_index"] for d in days] == [1, 2, 3]
    assert len(provider.prompts) == 2
    assert "Days to output: 3" in provider.prompts[1][0]
