"""Member service: role management, invites, acceptance."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.models.invites import Invite
from app.models.members import MemberRole, TripMember


class MemberService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add_member(self, trip_id: str, user_id: str, role: MemberRole) -> TripMember:
        existing = await self.session.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user_id,
            )
        )
        if existing.scalar_one_or_none():
            raise ConflictError("User is already a member")
        member = TripMember(trip_id=trip_id, user_id=user_id, role=role)
        self.session.add(member)
        await self.session.flush()
        await self.session.refresh(member)
        return member

    async def update_role(self, member: TripMember, role: MemberRole) -> TripMember:
        member.role = role
        await self.session.flush()
        await self.session.refresh(member)
        return member

    async def remove_member(self, member: TripMember) -> None:
        await self.session.delete(member)
        await self.session.flush()

    async def list_members(self, trip_id: str) -> list[TripMember]:
        result = await self.session.execute(select(TripMember).where(TripMember.trip_id == trip_id))
        return list(result.scalars().all())

    async def get_member(self, trip_id: str, user_id: str) -> TripMember | None:
        result = await self.session.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user_id,
            )
        )
        return result.scalar_one_or_none()

    # ------------------------------------------------------------------
    # Last-owner protection (race-safe)
    # ------------------------------------------------------------------

    async def _count_owners_locked(self, trip_id: str) -> int:
        """Count owners under a row lock so concurrent demotions cannot both pass."""
        result = await self.session.execute(
            select(TripMember)
            .where(
                TripMember.trip_id == trip_id,
                TripMember.role == MemberRole.OWNER,
            )
            .with_for_update()
        )
        return len(list(result.scalars().all()))

    async def demote_owner(self, member: TripMember, new_role: MemberRole) -> TripMember:
        """Demote an owner only when at least one other owner remains.

        Non-owners are simply role-changed via ``update_role``.

        Uses ``SELECT ... FOR UPDATE`` inside the same transaction so two
        concurrent demotions cannot both succeed.
        """
        if new_role == MemberRole.OWNER:
            return member
        if member.role != MemberRole.OWNER:
            return await self.update_role(member, new_role)
        owner_count = await self._count_owners_locked(member.trip_id)
        if owner_count <= 1:
            raise ForbiddenError(
                "Cannot demote the last owner of a trip",
                status_code=400,
            )
        return await self.update_role(member, new_role)

    async def remove_owner(self, member: TripMember) -> None:
        """Remove an owner only when at least one other owner remains.

        Non-owners are removed directly.
        """
        if member.role != MemberRole.OWNER:
            await self.remove_member(member)
            return
        owner_count = await self._count_owners_locked(member.trip_id)
        if owner_count <= 1:
            raise ForbiddenError(
                "Cannot remove the last owner of a trip",
                status_code=400,
            )
        await self.remove_member(member)

    # ------------------------------------------------------------------
    # Invite acceptance
    # ------------------------------------------------------------------

    async def accept_invite(self, token: str, user_id: str) -> TripMember:
        """Look up an invite by token hash and add the user as a member.

        Existing owners are never downgraded — if the user is already a
        member they keep their current role.
        """
        from app.core.security import hash_token

        token_hash = hash_token(token)
        result = await self.session.execute(
            select(Invite).where(Invite.token_hash == token_hash)
        )
        invite = result.scalar_one_or_none()
        if invite is None:
            raise NotFoundError("Invalid invite token")
        if invite.is_revoked:
            raise ForbiddenError("Invite has been revoked")
        if invite.is_expired:
            raise ForbiddenError("Invite has expired")
        if invite.role == MemberRole.OWNER:
            raise ForbiddenError("Invites cannot grant owner role")

        existing = await self.get_member(invite.trip_id, user_id)
        if existing is not None:
            # Existing owner accepting an editor invite is NOT downgraded.
            if existing.role == MemberRole.OWNER:
                return existing
            raise ConflictError("User is already a member")

        member = await self.add_member(invite.trip_id, user_id, MemberRole(invite.role))
        return member
