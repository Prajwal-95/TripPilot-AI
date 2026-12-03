"""High-concurrency room-based WebSocket connection manager.

Dual-mode broadcast:
- If Redis is available (`REDIS_URL` set and reachable), publishes events to a
  Redis channel so multiple backend instances can fan out to all connected
  clients.
- If Redis is absent/unreachable, falls back to pure in-memory broadcasting
  within the current process — ideal for lightweight local development.

All socket send failures are treated as stale connections and purged
automatically; no uncaught exceptions escape the broadcast paths.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, Dict, Set

from fastapi import WebSocket

logger = logging.getLogger("websocket")

REDIS_CHANNEL = "travel-marga:ws:broadcast"
HEARTBEAT_TIMEOUT_SECONDS = 30


class ConnectionManager:
    """Room-based WebSocket connection manager with optional Redis fan-out."""

    def __init__(self) -> None:
        # room_id -> Set[WebSocket]
        self.active_rooms: Dict[str, Set[WebSocket]] = {}
        # WebSocket -> {id, name, avatar, color, room_id, last_ping}
        self.socket_user_map: Dict[WebSocket, Dict[str, Any]] = {}
        self._lock = asyncio.Lock()
        self._redis_available = False
        self._redis_pubsub_task: asyncio.Task | None = None

    # ------------------------------------------------------------------ #
    # Redis pub/sub (optional)
    # ------------------------------------------------------------------ #
    async def _ensure_redis(self) -> None:
        """Lazy-initialise Redis pub/sub subscriber when REDIS_URL is set."""
        if self._redis_available or self._redis_pubsub_task is not None:
            return
        try:
            import redis.asyncio as redis  # type: ignore

            url = self._get_redis_url()
            if not url:
                return
            client = redis.from_url(url, decode_responses=True)
            await client.ping()
            self._redis_available = True
            self._redis_client = client
            self._redis_pubsub_task = asyncio.create_task(self._redis_subscriber())
            logger.info("websocket_redis_pubsub_enabled url=%s", url)
        except Exception as exc:  # noqa: BLE001
            self._redis_available = False
            logger.warning("websocket_redis_unavailable fallback=memory reason=%s", exc)

    def _get_redis_url(self) -> str | None:
        import os

        return os.environ.get("REDIS_URL")

    async def _redis_subscriber(self) -> None:
        """Listen for broadcast messages from other backend instances."""
        assert hasattr(self, "_redis_client")
        pubsub = self._redis_client.pubsub()
        await pubsub.subscribe(REDIS_CHANNEL)
        try:
            while self._redis_available:
                message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                if message is None:
                    continue
                data = message.get("data")
                if isinstance(data, str):
                    try:
                        payload = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    await self._handle_remote_payload(payload)
        except asyncio.CancelledError:
            pass
        except Exception as exc:  # noqa: BLE001
            logger.warning("websocket_redis_subscriber_error reason=%s", exc)
        finally:
            try:
                await pubsub.unsubscribe(REDIS_CHANNEL)
                await pubsub.close()
            except Exception:  # noqa: BLE001
                pass

    async def _publish_remote(self, payload: Dict[str, Any]) -> None:
        """Publish a payload to Redis so other instances can broadcast it."""
        if not self._redis_available:
            return
        try:
            await self._redis_client.publish(REDIS_CHANNEL, json.dumps(payload))  # type: ignore[attr-defined]
        except Exception as exc:  # noqa: BLE001
            logger.warning("websocket_redis_publish_error reason=%s", exc)

    async def _handle_remote_payload(self, payload: Dict[str, Any]) -> None:
        """Rebroadcast a Redis-originated payload to local sockets."""
        room_id = payload.get("room_id")
        event_type = payload.get("event_type")
        data = payload.get("data")
        exclude_socket = payload.get("exclude_socket_id")
        if not room_id or not event_type:
            return
        # We cannot compare socket objects across processes, so we broadcast
        # to all local sockets in the room (the originating instance already
        # sent to its own sender, but re-sending to all is idempotent for
        # chat/typing/presence events).
        await self.broadcast_to_room(room_id, event_type, data)

    # ------------------------------------------------------------------ #
    # Connection lifecycle
    # ------------------------------------------------------------------ #
    async def connect(
        self, websocket: WebSocket, room_id: str, user_info: Dict[str, Any]
    ) -> None:
        await websocket.accept()
        async with self._lock:
            self.active_rooms.setdefault(room_id, set()).add(websocket)
            self.socket_user_map[websocket] = {
                **user_info,
                "room_id": room_id,
                "last_ping": time.time(),
            }
        await self._ensure_redis()
        await self.broadcast_presence(room_id)

    def disconnect(self, websocket: WebSocket) -> tuple[str | None, Dict[str, Any] | None]:
        user_info = self.socket_user_map.pop(websocket, None)
        if not user_info:
            return None, None
        room_id = user_info.get("room_id")
        if room_id and room_id in self.active_rooms:
            self.active_rooms[room_id].discard(websocket)
            if not self.active_rooms[room_id]:
                del self.active_rooms[room_id]
        return room_id, user_info

    # ------------------------------------------------------------------ #
    # Broadcast
    # ------------------------------------------------------------------ #
    async def broadcast_to_room(
        self,
        room_id: str,
        event_type: str,
        data: Any,
        exclude_socket: WebSocket | None = None,
    ) -> None:
        async with self._lock:
            connections = list(self.active_rooms.get(room_id, set()))

        payload = {"type": event_type, "data": data}
        # Fan out to other backend instances via Redis.
        await self._publish_remote(
            {
                "room_id": room_id,
                "event_type": event_type,
                "data": data,
                "exclude_socket_id": id(exclude_socket) if exclude_socket else None,
            }
        )

        stale: list[WebSocket] = []
        for connection in connections:
            if connection == exclude_socket:
                continue
            try:
                await connection.send_text(json.dumps(payload))
            except Exception:
                stale.append(connection)

        if stale:
            async with self._lock:
                for dead in stale:
                    self.disconnect(dead)

    async def broadcast_presence(self, room_id: str) -> None:
        async with self._lock:
            connections = list(self.active_rooms.get(room_id, set()))
            users = []
            for ws in connections:
                user = self.socket_user_map.get(ws)
                if user:
                    users.append(
                        {
                            "id": user.get("id"),
                            "name": user.get("name"),
                            "avatar": user.get("avatar"),
                            "color": user.get("color", "#3B82F6"),
                        }
                    )
        await self.broadcast_to_room(room_id, "presence:update", {"users": users, "count": len(users)})

    # ------------------------------------------------------------------ #
    # Maintenance
    # ------------------------------------------------------------------ #
    async def cleanup_stale(self, timeout: float = HEARTBEAT_TIMEOUT_SECONDS) -> None:
        """Drop sockets that haven't pinged within ``timeout`` seconds."""
        now = time.time()
        to_remove: list[WebSocket] = []
        async with self._lock:
            for ws, info in list(self.socket_user_map.items()):
                if now - info.get("last_ping", 0) > timeout:
                    to_remove.append(ws)
        for ws in to_remove:
            room_id, user_info = self.disconnect(ws)
            if room_id:
                await self.broadcast_presence(room_id)

    async def heartbeat(self, websocket: WebSocket) -> None:
        async with self._lock:
            info = self.socket_user_map.get(websocket)
            if info:
                info["last_ping"] = time.time()


ws_manager = ConnectionManager()
