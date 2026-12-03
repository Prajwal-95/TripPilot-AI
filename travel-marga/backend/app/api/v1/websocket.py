"""WebSocket endpoint for real-time trip collaboration.

Handles authentication (query params), heartbeat keep-alives, chat messages,
typing indicators, and trip join-request notifications. All events are
broadcast to the room via :data:`ws_manager`, which fans out over Redis
Pub/Sub when available or falls back to in-memory broadcasting.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query

from app.core.websocket_manager import ws_manager, HEARTBEAT_TIMEOUT_SECONDS

router = APIRouter()
logger = logging.getLogger("websocket")

# Background cleanup task started with the router.
_cleanup_task: asyncio.Task | None = None


async def _stale_connection_sweep() -> None:
    """Periodically evict connections that have missed heartbeats (>30s)."""
    while True:
        await asyncio.sleep(HEARTBEAT_TIMEOUT_SECONDS)
        try:
            await ws_manager.cleanup_stale(HEARTBEAT_TIMEOUT_SECONDS)
        except Exception as exc:  # noqa: BLE001
            logger.warning("websocket_stale_sweep_error reason=%s", exc)


@router.on_event("startup")
async def _startup() -> None:
    global _cleanup_task
    if _cleanup_task is None:
        _cleanup_task = asyncio.create_task(_stale_connection_sweep())


@router.on_event("shutdown")
async def _shutdown() -> None:
    global _cleanup_task
    if _cleanup_task:
        _cleanup_task.cancel()
        _cleanup_task = None


@router.websocket("/ws/trips/{trip_id}")
async def trip_websocket_endpoint(
    websocket: WebSocket,
    trip_id: str,
    user_id: str = Query(default="anon"),
    user_name: str = Query(default="Traveler"),
    avatar: str = Query(default=""),
) -> None:
    room_id = f"trip_{trip_id}"
    user_info = {
        "id": user_id,
        "name": user_name,
        "avatar": avatar,
        "color": f"hsl({(hash(user_id) % 360)}, 70%, 50%)",
    }

    await ws_manager.connect(websocket, room_id, user_info)
    try:
        while True:
            raw_data = await websocket.receive_text()
            try:
                message = json.loads(raw_data)
            except json.JSONDecodeError:
                continue

            event_type = message.get("type")
            data = message.get("data", {})

            if event_type == "ping":
                await ws_manager.heartbeat(websocket)
                await websocket.send_text(json.dumps({"type": "pong"}))

            elif event_type == "chat:message":
                await ws_manager.broadcast_to_room(
                    room_id=room_id,
                    event_type="chat:message",
                    data=data,
                )

            elif event_type == "chat:typing":
                await ws_manager.broadcast_to_room(
                    room_id=room_id,
                    event_type="chat:typing",
                    data={
                        "userId": user_id,
                        "userName": user_name,
                        "isTyping": bool(data.get("isTyping", False)),
                    },
                    exclude_socket=websocket,
                )

            elif event_type == "trip:join_request":
                await ws_manager.broadcast_to_room(
                    room_id=room_id,
                    event_type="trip:join_request",
                    data=data,
                )

            elif event_type == "presence:update":
                meta = data or {}
                async with ws_manager._lock:  # noqa: SLF001
                    info = ws_manager.socket_user_map.get(websocket)
                    if info and isinstance(meta, dict):
                        info.update(meta)
                await ws_manager.broadcast_presence(room_id)

    except WebSocketDisconnect:
        room_id, user_info = ws_manager.disconnect(websocket)
        if room_id:
            await ws_manager.broadcast_presence(room_id)
    except Exception as exc:  # noqa: BLE001
        logger.error("websocket_error trip_id=%s user_id=%s reason=%s", trip_id, user_id, exc)
        ws_manager.disconnect(websocket)
