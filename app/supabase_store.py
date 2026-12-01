"""Supabase PostgreSQL persistence and atomic matchmaking store for Vercel serverless."""

from __future__ import annotations

import os
import secrets
import time
from typing import Any

import httpx

from app.maps_data import get_map
from app.models import MapId, RoomView
from app.room_manager import (
    GameRoom,
    PlayerSlot,
    RoomError,
    RoomManager,
    generate_codename,
    generate_room_code,
)


def is_supabase_configured() -> bool:
    """Return True when Supabase URL and service-role or RPC secret credentials exist."""
    url = os.getenv("SUPABASE_URL", "").strip()
    if not url:
        return False
    if os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip():
        return True
    api_key = (
        os.getenv("SUPABASE_ANON_KEY") or os.getenv("SUPABASE_PUBLISHABLE_KEY") or ""
    ).strip()
    rpc_secret = os.getenv("SUPABASE_RPC_SECRET", "").strip()
    return bool(api_key and rpc_secret)


class SupabaseStore:
    """Stateless async client backed by Supabase PostgREST RPCs."""

    def __init__(self, helper: RoomManager) -> None:
        self.helper = helper

    def _base_url(self) -> str:
        return os.environ["SUPABASE_URL"].rstrip("/")

    def _api_key(self) -> str:
        return (
            os.getenv("SUPABASE_SERVICE_ROLE_KEY")
            or os.getenv("SUPABASE_ANON_KEY")
            or os.getenv("SUPABASE_PUBLISHABLE_KEY")
            or ""
        ).strip()

    def _headers(self) -> dict[str, str]:
        key = self._api_key()
        headers = {
            "apikey": key,
            "Content-Type": "application/json",
        }
        if key.count(".") == 2:
            headers["Authorization"] = f"Bearer {key}"
        return headers

    async def _rpc(self, fn_name: str, payload: dict[str, Any]) -> Any:
        body = {**payload, "p_secret": os.getenv("SUPABASE_RPC_SECRET", "")}
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.post(
                f"{self._base_url()}/rest/v1/rpc/{fn_name}",
                headers=self._headers(),
                json=body,
            )
            res.raise_for_status()
            return res.json()

    async def _fetch_room_row(self, code: str) -> tuple[GameRoom, str]:
        clean_code = code.strip().upper()
        data = await self._rpc("rst_get_room", {"p_room_code": clean_code})
        if not data or not isinstance(data, dict):
            raise RoomError(f"Room '{clean_code}' was not found or has expired.")
        return GameRoom.from_dict(data["state_json"]), str(data["updated_at"])

    async def _save_room_row(self, room: GameRoom, prev_updated_at: str) -> bool:
        updated = await self._rpc(
            "rst_save_room",
            {
                "p_room_code": room.room_code,
                "p_prev_updated_at": prev_updated_at,
                "p_map_id": room.map_id,
                "p_status": room.status,
                "p_state_json": room.to_dict(),
            },
        )
        return bool(updated)

    async def create_room(
        self, map_id: MapId, codename: str | None
    ) -> tuple[GameRoom, PlayerSlot]:
        clean_name = (codename or "").strip()[:28] or generate_codename()
        player = PlayerSlot(
            player_id=secrets.token_urlsafe(12),
            side="west",
            codename=clean_name,
        )
        for _ in range(5):
            code = generate_room_code()
            room = GameRoom(room_code=code, map_id=map_id, west=player)
            room.add_system_chat(
                f"{clean_name} opened the West half of {get_map(map_id).title}. "
                "Waiting for a stranger to bring the East half."
            )
            created = await self._rpc(
                "rst_create_room",
                {
                    "p_room_code": code,
                    "p_map_id": map_id,
                    "p_status": room.status,
                    "p_state_json": room.to_dict(),
                },
            )
            if bool(created):
                return room, player
        raise RoomError("Could not allocate a unique room code. Please retry.")

    async def join_room(
        self, room_code: str, codename: str | None, player_id: str | None
    ) -> tuple[GameRoom, PlayerSlot]:
        for _ in range(4):
            room, prev_updated = await self._fetch_room_row(room_code)
            if player_id:
                existing = room.get_player_by_id(player_id)
                if existing is not None:
                    existing.last_seen = time.time()
                    await self._save_room_row(room, prev_updated)
                    return room, existing

            clean_name = (codename or "").strip()[:28] or generate_codename()
            if room.west is None:
                player = PlayerSlot(
                    player_id=secrets.token_urlsafe(12),
                    side="west",
                    codename=clean_name,
                )
                room.west = player
            elif room.east is None:
                player = PlayerSlot(
                    player_id=secrets.token_urlsafe(12),
                    side="east",
                    codename=clean_name,
                )
                room.east = player
            else:
                raise RoomError(f"Room '{room.room_code}' already has both travelers.")

            if room.west and room.east and room.status == "waiting_for_partner":
                room.status = "playing"
                room.started_at = time.time()
                room.add_system_chat(
                    f"{clean_name} joined with the East half. "
                    "Combine your clues to find the meeting point."
                )
            room.touch()
            if await self._save_room_row(room, prev_updated):
                return room, player
        raise RoomError("Room was updated concurrently. Please retry.")

    async def get_room_view(self, room_code: str, player_id: str) -> RoomView:
        room, prev_updated = await self._fetch_room_row(room_code)
        player = room.get_player_by_id(player_id)
        if player is None:
            raise RoomError("Invalid player credentials for this room.")
        now = time.time()
        if (now - player.last_seen) > 3.0:
            player.last_seen = now
            await self._save_room_row(room, prev_updated)
        return self.helper.build_player_view(room, player)

    async def apply_room_action(
        self, room_code: str, player_id: str, action: str, payload: dict[str, Any]
    ) -> RoomView:
        for _ in range(4):
            room, prev_updated = await self._fetch_room_row(room_code)
            player = room.get_player_by_id(player_id)
            if player is None:
                raise RoomError("Invalid player credentials for this room.")
            self.helper.apply_action(room, player, action, payload)
            if await self._save_room_row(room, prev_updated):
                return self.helper.build_player_view(room, player)
        raise RoomError("Concurrent room update conflict. Please retry.")

    async def matchmake_enqueue(
        self,
        codename: str | None,
        map_id: MapId,
        client_id: str,
        allow_self: bool,
    ) -> dict[str, Any]:
        clean_name = (codename or "").strip()[:28] or generate_codename()
        queue_id = secrets.token_urlsafe(10)
        room_code = generate_room_code()
        west_pid = secrets.token_urlsafe(12)
        east_pid = secrets.token_urlsafe(12)

        now = time.time()
        template_room = GameRoom(
            room_code=room_code,
            map_id=map_id,
            west=PlayerSlot(player_id=west_pid, side="west", codename="Partner", last_seen=now),
            east=PlayerSlot(player_id=east_pid, side="east", codename=clean_name, last_seen=now),
            status="playing",
            started_at=now,
            last_activity_at=now,
        )
        template_room.add_system_chat(
            "Both halves connected! Compare your clues to find the meeting point."
        )

        data = await self._rpc(
            "rst_matchmake_enqueue",
            {
                "p_queue_id": queue_id,
                "p_client_id": client_id.strip()[:64],
                "p_codename": clean_name,
                "p_map_id": map_id,
                "p_allow_self": allow_self,
                "p_room_code": room_code,
                "p_west_player_id": west_pid,
                "p_east_player_id": east_pid,
                "p_initial_room_state": template_room.to_dict(),
            },
        )
        if not isinstance(data, dict):
            raise RoomError("Unexpected matchmaking response.")
        return data

    async def matchmake_status(self, queue_id: str) -> dict[str, Any]:
        data = await self._rpc("rst_matchmake_status", {"p_queue_id": queue_id})
        if not isinstance(data, dict):
            return {"status": "expired", "queue_id": queue_id}
        return data

    async def matchmake_cancel(self, queue_id: str) -> dict[str, Any]:
        data = await self._rpc("rst_matchmake_cancel", {"p_queue_id": queue_id})
        if not isinstance(data, dict):
            return {"status": "cancelled", "queue_id": queue_id}
        return data
