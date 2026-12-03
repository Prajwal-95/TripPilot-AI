"""Unit tests for the job-based generation service prompt."""

from __future__ import annotations

from datetime import date
from types import SimpleNamespace
from unittest import mock

import pytest

from app.models.generation_jobs import GenerationJobStatus
from app.services.generation_service import GenerationService


class _FakeSession:
    def __init__(self, job, trip) -> None:
        self.job = job
        self.trip = trip

    async def get(self, model, key):
        return self.job if getattr(model, "__name__", "") == "GenerationJob" else self.trip

    async def flush(self):
        return None

    async def refresh(self, obj):
        return None


class _RecordingProvider:
    def __init__(self) -> None:
        self.user_prompt = ""

    async def generate(self, system_prompt: str, user_prompt: str) -> dict:
        self.user_prompt = user_prompt
        return {
            "destination": "Rome",
            "days": [
                {
                    "day_index": 1,
                    "theme": "Day 1",
                    "activities": [],
                }
            ],
        }


@pytest.mark.asyncio
async def test_job_prompt_uses_trip_date_range_and_compact_rules():
    job = SimpleNamespace(
        id="job-1",
        trip_id="trip-1",
        status=GenerationJobStatus.QUEUED,
        attempts=0,
        meta={"user_prompt": "Rome"},
        error=None,
    )
    trip = SimpleNamespace(start_date=date(2026, 7, 1), end_date=date(2026, 7, 11))
    provider = _RecordingProvider()

    with mock.patch(
        "app.services.generation_service.get_llm_provider", return_value=provider
    ):
        result = await GenerationService(_FakeSession(job, trip)).poll_job("job-1")

    assert result.status == GenerationJobStatus.SUCCEEDED
    assert "Number of days: 11" in provider.user_prompt
    assert provider.user_prompt.count("\n") <= 3
