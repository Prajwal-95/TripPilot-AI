"""Presence & live collaboration routes."""

from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.presence_service import presence_manager

router = APIRouter()


@router.get(
    "/{trip_id}/presence",
    summary="Get active presence for a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_presence(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    presence = await presence_manager.get_presence(trip_id)
    return presence


@router.websocket("/trips/{trip_id}/ws/presence")
async def presence_websocket(websocket: WebSocket, trip_id: str) -> None:
    await websocket.accept()
    connection_id = str(uuid.uuid4())
    # Try to get user from query/token if present - simplified
    user_id = websocket.query_params.get("user_id") or "anonymous"
    await presence_manager.connect(trip_id, connection_id, websocket, user_id)
    try:
        await presence_manager.broadcast(
            trip_id,
            {"type": "presence_join", "connection_id": connection_id, "user_id": user_id},
            exclude=connection_id,
        )
        while True:
            data = await websocket.receive_text()
            try:
                msg = json.loads(data)
            except Exception:
                continue
            mtype = msg.get("type")
            if mtype == "heartbeat" or mtype == "ping":
                await presence_manager.heartbeat(trip_id, connection_id)
                await websocket.send_text(json.dumps({"type": "pong"}))
            elif mtype == "cursor" or mtype == "update":
                meta = msg.get("meta") or {}
                await presence_manager.update(trip_id, connection_id, meta=meta)
                await presence_manager.broadcast(
                    trip_id,
                    {
                        "type": "presence_update",
                        "connection_id": connection_id,
                        "user_id": user_id,
                        "meta": meta,
                    },
                    exclude=connection_id,
                )
            elif mtype == "leave":
                break
    except WebSocketDisconnect:
        pass
    finally:
        await presence_manager.disconnect(trip_id, connection_id)
        await presence_manager.broadcast(
            trip_id,
            {"type": "presence_leave", "connection_id": connection_id, "user_id": user_id},
        )
