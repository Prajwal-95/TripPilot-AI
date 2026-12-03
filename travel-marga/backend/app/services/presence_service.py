"""Presence service for live collaboration cursors."""

from __future__ import annotations

import asyncio
import json
import time
from typing import Any

from fastapi import WebSocket


class PresenceConnectionManager:
    def __init__(self) -> None:
        # trip_id -> {connection_id: {"ws": ws, "user_id": ..., "meta": {...}, "last_ping": ...}}
        self._rooms: dict[str, dict[str, dict[str, Any]]] = {}
        self._lock = asyncio.Lock()

    async def connect(
        self,
        trip_id: str,
        connection_id: str,
        websocket: WebSocket,
        user_id: str,
        meta: dict[str, Any] | None = None,
    ) -> None:
        async with self._lock:
            self._rooms.setdefault(trip_id, {})[connection_id] = {
                "ws": websocket,
                "user_id": user_id,
                "meta": meta or {},
                "last_ping": time.time(),
            }

    async def disconnect(self, trip_id: str, connection_id: str) -> None:
        async with self._lock:
            room = self._rooms.get(trip_id)
            if room and connection_id in room:
                room.pop(connection_id)
                if not room:
                    self._rooms.pop(trip_id, None)

    async def update(self, trip_id: str, connection_id: str, **kwargs: Any) -> None:
        async with self._lock:
            room = self._rooms.get(trip_id)
            if not room or connection_id not in room:
                return
            conn = room[connection_id]
            if "meta" in kwargs and isinstance(kwargs["meta"], dict):
                conn["meta"].update(kwargs["meta"])
            if "cursor" in kwargs:
                conn["meta"]["cursor"] = kwargs["cursor"]
            if "view" in kwargs:
                conn["meta"]["view"] = kwargs["view"]
            if "active_day_id" in kwargs:
                conn["meta"]["active_day_id"] = kwargs["active_day_id"]
            if "active_activity_id" in kwargs:
                conn["meta"]["active_activity_id"] = kwargs["active_activity_id"]
            conn["last_ping"] = time.time()

    async def heartbeat(self, trip_id: str, connection_id: str) -> None:
        async with self._lock:
            room = self._rooms.get(trip_id)
            if room and connection_id in room:
                room[connection_id]["last_ping"] = time.time()

    async def broadcast(self, trip_id: str, message: dict[str, Any], exclude: str | None = None) -> None:
        dead = []
        async with self._lock:
            room = self._rooms.get(trip_id, {})
            for cid, conn in room.items():
                if exclude and cid == exclude:
                    continue
                try:
                    ws = conn["ws"]
                    await ws.send_text(json.dumps(message))
                except Exception:
                    dead.append(cid)
        for cid in dead:
            await self.disconnect(trip_id, cid)

    async def get_presence(self, trip_id: str) -> list[dict[str, Any]]:
        now = time.time()
        result = []
        async with self._lock:
            room = self._rooms.get(trip_id, {})
            for cid, conn in room.items():
                if now - conn["last_ping"] > 30:
                    continue
                result.append(
                    {
                        "connection_id": cid,
                        "user_id": conn["user_id"],
                        "meta": conn["meta"],
                        "last_ping": conn["last_ping"],
                    }
                )
        return result

    async def cleanup_stale(self, timeout: float = 30) -> None:
        now = time.time()
        to_remove = []
        async with self._lock:
            for trip_id, room in self._rooms.items():
                for cid, conn in room.items():
                    if now - conn["last_ping"] > timeout:
                        to_remove.append((trip_id, cid))
        for trip_id, cid in to_remove:
            await self.disconnect(trip_id, cid)


presence_manager = PresenceConnectionManager()
