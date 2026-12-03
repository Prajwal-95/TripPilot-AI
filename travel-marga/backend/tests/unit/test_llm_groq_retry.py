"""Unit tests for GroqProvider JSON-validate retry behaviour.

Verifies that an HTTP 400 ``json_validate_failed`` response from Groq triggers a
retry (up to 2 retries) and that generation succeeds on a subsequent attempt.
"""

from __future__ import annotations

import json
from unittest import mock

import httpx
import pytest

from app.integrations.llm import GroqProvider


class _FakeResponse:
    def __init__(self, status_code: int, json_data: dict):
        self.status_code = status_code
        self._json = json_data
        self.text = json.dumps(json_data)
        self.request = mock.MagicMock()
        self.request.url = "https://api.groq.com/openai/v1/chat/completions"

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise httpx.HTTPStatusError(
                "boom", request=self.request, response=self
            )

    def json(self) -> dict:
        return self._json


class _FakeAsyncClient:
    def __init__(self, responses: list[_FakeResponse]):
        self._responses = list(responses)
        self.timeout = None

    async def __aenter__(self) -> "_FakeAsyncClient":
        return self

    async def __aexit__(self, *args) -> bool:
        return False

    async def post(self, url, json=None, headers=None) -> _FakeResponse:
        return self._responses.pop(0)


def _install_fake_client(monkeypatch, responses: list[_FakeResponse]) -> None:
    fake = _FakeAsyncClient(responses)
    monkeypatch.setattr(
        "app.integrations.llm.httpx.AsyncClient", lambda *a, **k: fake
    )


def _make_provider() -> GroqProvider:
    provider = GroqProvider()
    provider.api_key = "test-key"
    # Avoid the /models network call in _select_model.
    provider._available_models = ["openai/gpt-oss-120b"]
    provider.model = "openai/gpt-oss-120b"
    return provider


def _ok_response() -> _FakeResponse:
    content = json.dumps({"destination": "Belagavi", "days": []})
    return _FakeResponse(
        200, {"choices": [{"message": {"content": content}}]}
    )


def _json_validate_error() -> _FakeResponse:
    return _FakeResponse(
        400,
        {"error": {"code": "json_validate_failed", "message": "invalid JSON"}},
    )


@pytest.mark.asyncio
async def test_json_validate_failed_triggers_retry_then_succeeds(monkeypatch):
    # Two rejections (initial + 1 retry) then success on the 3rd attempt.
    _install_fake_client(
        monkeypatch, [_json_validate_error(), _json_validate_error(), _ok_response()]
    )

    provider = _make_provider()
    result = await provider.generate("system", "user")

    assert result["destination"] == "Belagavi"


@pytest.mark.asyncio
async def test_json_validate_failed_exhausts_retries(monkeypatch):
    from app.integrations.llm import LLMResponseError

    _install_fake_client(
        monkeypatch,
        [_json_validate_error() for _ in range(3)],
    )

    provider = _make_provider()
    with pytest.raises(LLMResponseError):
        await provider.generate("system", "user")