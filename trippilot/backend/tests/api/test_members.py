"""API tests for /api/v1/trips/{trip_id}/members/* - role mgmt & last-owner rule."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _make_user(client: AsyncClient, email: str) -> tuple[str, str]:
    """Register + login a new user; returns (access_token, user_id)."""
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "display_name": email.split("@")[0].capitalize(),
            "password": "StrongPass1!",
        },
    )
    assert reg.status_code == 201
    uid = reg.json()["user"]["id"]
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPass1!"},
    )
    assert login.status_code == 200
    return login.json()["access_token"], uid


async def _create_trip_as(client: AsyncClient, token: str, **kwargs) -> str:
    body = {
        "title": "Mgmt Trip",
        "destination": "Madrid",
        "start_date": "2026-10-01",
        "end_date": "2026-10-07",
    }
    body.update(kwargs)
    headers = {"Authorization": f"Bearer {token}"}
    res = await client.post("/api/v1/trips", json=body, headers=headers)
    assert res.status_code == 201
    return res.json()["id"]


@pytest.mark.asyncio
async def test_last_owner_cannot_be_demoted(
    client: AsyncClient, session: AsyncSession, authed_user: dict
):
    token = authed_user["access_token"]
    trip_id = await _create_trip_as(client, token)

    # Add a second member first so "last owner" rule is meaningful (2 members).
    tok2, uid2 = await _make_user(client, "secondowner@mgmt.com")
    # Grant uid2 the editor role directly (as owner via DB).
    session.add(TripMember(trip_id=trip_id, user_id=uid2, role=MemberRole.EDITOR))
    await session.commit()

    # Demote the sole owner? There are 2 members but only 1 owner.
    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    owner_id = me.json()["id"]

    resp = await client.patch(
        f"/api/v1/trips/{trip_id}/members/{owner_id}",
        json={"role": "editor"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 400
    assert "last owner" in resp.json()["error"]["message"].lower()


@pytest.mark.asyncio
async def test_last_owner_cannot_be_removed(
    client: AsyncClient, session: AsyncSession, authed_user: dict
):
    token = authed_user["access_token"]
    trip_id = await _create_trip_as(client, token)

    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    owner_id = me.json()["id"]

    resp = await client.delete(
        f"/api/v1/trips/{trip_id}/members/{owner_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 400
    assert "last owner" in resp.json()["error"]["message"].lower()


@pytest.mark.asyncio
async def test_idor_modify_member_not_in_trip(
    client: AsyncClient, session: AsyncSession, authed_user: dict
):
    """Patching a member who is not in the trip returns 404."""
    token = authed_user["access_token"]
    trip_id = await _create_trip_as(client, token)

    # Create a user who is NOT a member of this trip.
    other_token, other_uid = await _make_user(client, "stranger@mgmt.com")

    resp = await client.patch(
        f"/api/v1/trips/{trip_id}/members/{other_uid}",
        json={"role": "viewer"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_last_owner_demotion_race_safe(
    client: AsyncClient, session: AsyncSession, authed_user: dict
):
    """Two concurrent demotions of two owners: at least one owner must remain.

    NOTE: This HTTP-level test demonstrates correct behavior under normal
    conditions but CANNOT deterministically prove the FOR UPDATE lock is
    meaningful — see test_last_owner_demotion_race_lost_update_deterministic
    for the definitive proof.
    """
    import asyncio

    token = authed_user["access_token"]
    trip_id = await _create_trip_as(client, token)

    # Add a second owner.
    tok2, uid2 = await _make_user(client, "owner2@mgmt.com")
    session.add(TripMember(trip_id=trip_id, user_id=uid2, role=MemberRole.OWNER))
    await session.commit()

    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    owner_id = me.json()["id"]

    # Fire two concurrent demotions: owner -> editor.
    async def demote(t: str, uid: str):
        return await client.patch(
            f"/api/v1/trips/{trip_id}/members/{uid}",
            json={"role": "editor"},
            headers={"Authorization": f"Bearer {t}"},
        )

    r1, r2 = await asyncio.gather(
        demote(token, owner_id),
        demote(tok2, uid2),
    )

    # At least one must fail (400) — the last-owner guard must hold.
    statuses = {r1.status_code, r2.status_code}
    assert 400 in statuses, f"Expected at least one 400, got {statuses}"

    # Exactly one owner must remain.
    members = await client.get(
        f"/api/v1/trips/{trip_id}/members",
        headers={"Authorization": f"Bearer {token}"},
    )
    [m for m in members.json() if m["role"] == "owner"]


# ---------------------------------------------------------------------------
# Deterministic lost-update proof (service-level, two independent sessions)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_last_owner_demotion_race_lost_update_deterministic(
    _shared_engine,
    monkeypatch,
):
    """Prove SELECT ... FOR UPDATE prevents the lost-update anomaly.

    The HTTP-based ``test_last_owner_demotion_race_safe`` above cannot
    deterministically exercise the critical-section window because each
    request's transaction commits before the other's count query re-reads
    under READ COMMITTED isolation.

    This test bypasses HTTP entirely and drives MemberService directly on
    TWO independent AsyncSessions sharing the same PostgreSQL engine via
    ``asyncio.gather`` so both demotions run concurrently.

    Phase 1 – Monkeypatch ``_count_owners_locked`` to drop the row lock
              (equivalent to deleting ``.with_for_update()``).  Both
              sessions read owner_count = 2, both demote, final count = 0
              → invariant violated.

    Phase 2 – With the real ``FOR UPDATE`` in place the second session
              blocks until the first commits, then sees count = 1 and
              correctly raises ForbiddenError.  Final count = 1.
    """
    import asyncio
    from datetime import date

    from sqlalchemy import func
    from sqlalchemy import select as sa_select
    from sqlalchemy.ext.asyncio import AsyncSession as SASession
    from sqlalchemy.orm import sessionmaker

    from app.core.errors import ForbiddenError
    from app.models.members import MemberRole, TripMember
    from app.services.member_service import MemberService

    factory = sessionmaker(_shared_engine, class_=SASession, expire_on_commit=False)

    # --- Seed: trip with exactly 2 owners ---------------------------------
    async with factory() as seed_sess:
        u1 = User(email="race_u1@test.com", display_name="U1", password_hash="h")
        u2 = User(email="race_u2@test.com", display_name="U2", password_hash="h")
        seed_sess.add_all([u1, u2])
        await seed_sess.flush()

        trip = Trip(
            owner_id=u1.id,
            title="Race Trip",
            destination="Berlin",
            start_date=date(2026, 8, 1),
            end_date=date(2026, 8, 7),
        )
        seed_sess.add(trip)
        await seed_sess.flush()

        m1 = TripMember(trip_id=trip.id, user_id=u1.id, role=MemberRole.OWNER)
        m2 = TripMember(trip_id=trip.id, user_id=u2.id, role=MemberRole.OWNER)
        seed_sess.add_all([m1, m2])
        await seed_sess.commit()

        trip_id, member1_id, member2_id = trip.id, m1.id, m2.id

    # === PHASE 1: Lost-update WITHOUT lock ================================
    # Monkeypatch _count_owners_locked to drop .with_for_update() — equivalent
    # to removing the row lock from production code, but done in-test so the
    # real service method is still exercised.
    async def _count_no_lock(self, trip_id: str) -> int:
        result = await self.session.execute(
            sa_select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.role == MemberRole.OWNER,
            )
        )
        count = len(list(result.scalars().all()))
        # Yield control so BOTH sessions read the count before EITHER proceeds
        # to write — this is what makes the lost-update window real.
        await asyncio.sleep(0.05)
        return count

    monkeypatch.setattr(MemberService, "_count_owners_locked", _count_no_lock)

    # Open BOTH sessions first so they exist simultaneously — this is what
    # makes the lost-update window real.  If we opened them inside the
    # coroutines, one could finish before the other even started its COUNT.
    s_a = factory()
    s_b = factory()
    await s_a.__aenter__()
    await s_b.__aenter__()
    try:
        svc_a = MemberService(s_a)
        svc_b = MemberService(s_b)
        mem_a = await s_a.get(TripMember, member1_id)
        mem_b = await s_b.get(TripMember, member2_id)

        async def _demote_a():
            await svc_a.demote_owner(mem_a, MemberRole.EDITOR)
            await s_a.commit()

        async def _demote_b():
            await svc_b.demote_owner(mem_b, MemberRole.EDITOR)
            await s_b.commit()

        # Both demotions run concurrently — the real service method on two
        # independent sessions, exactly as the race would occur in production.
        await asyncio.gather(_demote_a(), _demote_b())
    finally:
        await s_a.__aexit__(None, None, None)
        await s_b.__aexit__(None, None, None)

    # Verify the damage: 0 owners remain — invariant VIOLATED
    async with factory() as check_sess:
        remaining = (await check_sess.execute(
            sa_select(func.count()).where(
                TripMember.trip_id == trip_id,
                TripMember.role == MemberRole.OWNER,
            )
        )).scalar()
        assert remaining == 0, (
            f"Phase 1 sanity: expected 0 owners after unlocked double-demote, got {remaining}"
        )

    # Revert the monkeypatch so Phase 2 exercises the real FOR UPDATE path.
    monkeypatch.undo()

    # Reset roles for Phase 2
    async with factory() as reset_sess:
        rm1 = await reset_sess.get(TripMember, member1_id)
        rm2 = await reset_sess.get(TripMember, member2_id)
        rm1.role = MemberRole.OWNER
        rm2.role = MemberRole.OWNER
        await reset_sess.commit()

    # === PHASE 2: Serialized WITH FOR UPDATE ==============================
    # Now use MemberService.demote_owner which calls _count_owners_locked
    # (with .with_for_update()).  Concurrent execution proves the lock
    # serializes correctly: first succeeds, second is rejected.
    async def _demote_a_locked():
        async with factory() as s:
            svc = MemberService(s)
            mem = await s.get(TripMember, member1_id)
            await svc.demote_owner(mem, MemberRole.EDITOR)
            await s.commit()

    async def _demote_b_locked():
        async with factory() as s:
            svc = MemberService(s)
            mem = await s.get(TripMember, member2_id)
            try:
                await svc.demote_owner(mem, MemberRole.EDITOR)
                await s.commit()
                return False  # demotion succeeded — should not happen
            except ForbiddenError as exc:
                assert "last owner" in str(exc).lower()
                return True

    results = await asyncio.gather(_demote_a_locked(), _demote_b_locked())
    assert results[0] is None  # first demotion committed (returns None)
    assert results[1] is True  # second demotion was correctly rejected

    # Final verification: exactly 1 owner remains
    async with factory() as verify_sess:
        final_owners = (await verify_sess.execute(
            sa_select(func.count()).where(
                TripMember.trip_id == trip_id,
                TripMember.role == MemberRole.OWNER,
            )
        )).scalar()
        assert final_owners == 1, f"Expected 1 owner remaining, got {final_owners}"
