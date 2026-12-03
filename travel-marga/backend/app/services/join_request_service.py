"""Join request service: request-to-join, approve, reject, cancel.

Flow:
  1. Stranger submits an invite code -> request_to_join()
  2. Host lists requests and approves/rejects -> approve()/reject()
  3. User can cancel their own pending request -> cancel()
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import (
    ConflictError,
    ForbiddenError,
    GoneError,
    NotFoundError,
)
from app.core.security import hash_token
from app.models.invites import Invite
from app.models.join_request import JoinRequest, JoinRequestStatus
from app.models.members import MemberRole
from app.services.member_service import MemberService


class JoinRequestService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ------------------------------------------------------------------
    # Lookup helpers
    # ------------------------------------------------------------------

    async def _get_request(self, request_id: str) -> JoinRequest:
        request = await self.session.get(JoinRequest, request_id)
        if request is None:
            raise NotFoundError("Join request not found")
        return request

    async def _get_invite_by_token(self, token: str) -> Invite:
        token_hash = hash_token(token)
        result = await self.session.execute(
            select(Invite).where(Invite.token_hash == token_hash)
        )
        invite = result.scalar_one_or_none()
        if invite is None:
            raise NotFoundError("Invalid invite code")
        return invite

    @staticmethod
    def _validate_invite(invite: Invite) -> None:
        """Raise the appropriate error if the invite is no longer usable."""
        if not invite.is_active or invite.is_revoked:
            raise GoneError("Invite has been revoked or deactivated")
        if invite.is_expired:
            raise GoneError("Invite has expired")
        if invite.is_maxed:
            raise ConflictError("Invite has reached its maximum uses")

    # ------------------------------------------------------------------
    # Stranger-side: request to join
    # ------------------------------------------------------------------

    async def request_to_join(self, user_id: str, invite_code: str) -> JoinRequest:
        invite = await self._get_invite_by_token(invite_code)
        self._validate_invite(invite)

        # Already a member?
        member_svc = MemberService(self.session)
        existing_member = await member_svc.get_member(invite.trip_id, user_id)
        if existing_member is not None:
            raise ConflictError("User is already a member of this trip")

        # Duplicate pending/approved/rejected request?
        existing = await self.session.execute(
            select(JoinRequest).where(
                JoinRequest.trip_id == invite.trip_id,
                JoinRequest.user_id == user_id,
            )
        )
        if existing.scalar_one_or_none() is not None:
            raise ConflictError(
                "You already have a join request for this trip"
            )

        request = JoinRequest(
            trip_id=invite.trip_id,
            user_id=user_id,
            invite_id=invite.id,
            status=JoinRequestStatus.PENDING,
        )
        self.session.add(request)
        await self.session.flush()
        await self.session.refresh(request)
        return request

    # ------------------------------------------------------------------
    # Listing
    # ------------------------------------------------------------------

    async def list_requests_for_trip(
        self, trip_id: str, status_filter: str | None = None
    ) -> list[JoinRequest]:
        stmt = select(JoinRequest).where(JoinRequest.trip_id == trip_id)
        if status_filter is not None:
            try:
                status_enum = JoinRequestStatus(status_filter)
            except ValueError:
                raise NotFoundError(f"Invalid status '{status_filter}'")
            stmt = stmt.where(JoinRequest.status == status_enum)
        stmt = stmt.order_by(JoinRequest.created_at)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def list_requests_for_user(self, user_id: str) -> list[JoinRequest]:
        result = await self.session.execute(
            select(JoinRequest)
            .where(JoinRequest.user_id == user_id)
            .order_by(JoinRequest.created_at)
        )
        return list(result.scalars().all())

    # ------------------------------------------------------------------
    # Host-side: approve / reject
    # ------------------------------------------------------------------

    async def approve(self, request_id: str, approver_id: str) -> JoinRequest:
        request = await self._get_request(request_id)
        if request.status != JoinRequestStatus.PENDING:
            raise ConflictError("Join request is not pending")

        # Re-validate the invite is still usable.
        invite = await self.session.get(Invite, request.invite_id)
        if invite is None:
            raise GoneError("Invite no longer exists")
        self._validate_invite(invite)

        # The approver must be a member of the trip (enforced by require_role
        # at the router level). We add the *requester* as a viewer.
        member_svc = MemberService(self.session)
        existing = await member_svc.get_member(request.trip_id, request.user_id)
        if existing is not None:
            raise ConflictError("User is already a member of this trip")
        await member_svc.add_member(
            request.trip_id, request.user_id, MemberRole.VIEWER
        )

        # Increment invite usage counter.
        invite.current_uses = (invite.current_uses or 0) + 1

        request.status = JoinRequestStatus.APPROVED
        await self.session.flush()
        await self.session.refresh(request)
        return request

    async def reject(self, request_id: str, approver_id: str) -> JoinRequest:
        request = await self._get_request(request_id)
        if request.status != JoinRequestStatus.PENDING:
            raise ConflictError("Join request is not pending")

        request.status = JoinRequestStatus.REJECTED
        await self.session.flush()
        await self.session.refresh(request)
        return request

    # ------------------------------------------------------------------
    # User-side: cancel own pending request
    # ------------------------------------------------------------------

    async def cancel(self, request_id: str, user_id: str) -> JoinRequest:
        request = await self._get_request(request_id)
        if request.user_id != user_id:
            raise ForbiddenError(
                "You can only cancel your own join requests"
            )
        if request.status != JoinRequestStatus.PENDING:
            raise ConflictError("Join request is not pending")

        request.status = JoinRequestStatus.CANCELLED
        await self.session.flush()
        await self.session.refresh(request)
        return request