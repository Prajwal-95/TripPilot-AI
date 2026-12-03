"""Smoke tests for M0: health, version, models import."""

from __future__ import annotations


async def test_health(client):
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


async def test_ready(client):
    resp = await client.get("/ready")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ready"


async def test_version(client):
    resp = await client.get("/version")
    assert resp.status_code == 200
    assert resp.json()["name"] == "Travel Marga"


async def test_models_import():
    from app.models import (
        Activity,
        AuditLog,
        Day,
        Expense,
        ExpenseSplit,
        GenerationJob,
        Invite,
        ItineraryVersion,
        MemberRole,
        RefreshToken,
        Trip,
        TripMember,
        User,
    )

    assert all(
        [
            AuditLog,
            Activity,
            Day,
            ExpenseSplit,
            Expense,
            GenerationJob,
            Invite,
            ItineraryVersion,
            MemberRole,
            TripMember,
            RefreshToken,
            Trip,
            User,
        ]
    )
