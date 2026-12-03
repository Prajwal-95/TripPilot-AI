"""Unit tests for itinerary activity-count normalization/validation."""

from __future__ import annotations

from app.api.v1.trips import _normalize_days


def _day(idx: int, n: int) -> dict:
    return {
        "day_index": idx,
        "theme": f"Day {idx}",
        "activities": [
            {
                "name": f"A{j}",
                "category": "sightseeing",
                "start_time": "09:00",
                "duration_min": 60,
                "estimated_cost_minor": 0,
                "location_name": "X",
                "notes": "",
            }
            for j in range(n)
        ],
    }


def test_more_than_six_activities_trimmed():
    days = _normalize_days([_day(1, 7), _day(2, 8)], "Rome")
    assert len(days[0]["activities"]) == 6
    assert len(days[1]["activities"]) == 6


def test_fewer_than_four_preserved_for_validation():
    days = _normalize_days([_day(1, 3)], "Rome")
    assert len(days[0]["activities"]) == 3


def test_normal_count_unchanged():
    days = _normalize_days([_day(1, 5)], "Rome")
    assert len(days[0]["activities"]) == 5