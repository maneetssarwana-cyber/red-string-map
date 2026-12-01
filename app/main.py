"""FastAPI application with REST room setup, WebSocket gameplay, and stranger matchmaking."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.maps_data import MAPS, list_map_summaries
from app.models import MapId, MapSummary
from app.room_manager import GameRoom, QueueEntry, RoomError, RoomManager

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"

manager = RoomManager()


class CreateRoomRequest(BaseModel):
    map_id: MapId = "crimson_harbor"
    codename: str | None = None


class JoinRoomRequest(BaseModel):
    room_code: str
    codename: str | None = None
    player_id: str | None = None


class RoomCredentialsResponse(BaseModel):
    room_code: str
    player_id: str
    side: str
    codename: str


async def broadcast_room(room: GameRoom) -> None:
    """Emit each player's strictly filtered RoomView over their active WebSocket."""
    for slot in (room.west, room.east):
        if slot is not None and slot.websocket is not None:
            view = manager.build_player_view(room, slot)
            try:
                await slot.websocket.send_json(
                    {"type": "room_state", "payload": view.model_dump()}
                )
            except RuntimeError:
                slot.websocket = None


async def timer_heartbeat_loop() -> None:
    """Broadcast synced remaining time every second and prune expired rooms periodically."""
    tick_count = 0
    while True:
        await asyncio.sleep(1.0)
        tick_count += 1
        if tick_count % 30 == 0:
            manager.cleanup_expired_rooms()
        for room in list(manager.rooms.values()):
            if room.status == "playing" and room.started_at is not None:
                elapsed, remaining = room.compute_timers()
                payload = {
                    "type": "timer_tick",
                    "payload": {
                        "elapsed_seconds": elapsed,
                        "time_remaining_seconds": remaining,
                        "penalty_seconds": room.penalty_seconds,
                    },
                }
                for slot in (room.west, room.east):
                    if slot is not None and slot.websocket is not None:
                        try:
                            await slot.websocket.send_json(payload)
                        except RuntimeError:
                            slot.websocket = None


@asynccontextmanager
async def lifespan(_app: FastAPI) -> Any:
    task = asyncio.create_task(timer_heartbeat_loop())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(title="Red String Theory — Two Halves of a Map", lifespan=lifespan)

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "active_rooms": len(manager.rooms),
        "queue_size": len(manager.queue),
    }


@app.get("/api/maps", response_model=list[MapSummary])
async def get_maps() -> list[MapSummary]:
    return list_map_summaries()


@app.post("/api/rooms", response_model=RoomCredentialsResponse)
async def create_room(body: CreateRoomRequest) -> RoomCredentialsResponse:
    room, player = manager.create_room(map_id=body.map_id, codename=body.codename)
    return RoomCredentialsResponse(
        room_code=room.room_code,
        player_id=player.player_id,
        side=player.side,
        codename=player.codename,
    )


@app.post("/api/rooms/join", response_model=RoomCredentialsResponse)
async def join_room(body: JoinRoomRequest) -> RoomCredentialsResponse:
    try:
        room, player = manager.join_room(
            room_code=body.room_code, codename=body.codename, player_id=body.player_id
        )
    except RoomError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return RoomCredentialsResponse(
        room_code=room.room_code,
        player_id=player.player_id,
        side=player.side,
        codename=player.codename,
    )


@app.websocket("/ws/matchmake")
async def ws_matchmake(
    websocket: WebSocket,
    codename: str = "",
    map_id: MapId = "crimson_harbor",
    client_id: str = "",
    allow_self: bool = False,
) -> None:
    """Pair two strangers uniformly at random from the live matchmaking pool."""
    await websocket.accept()
    clean_client_id = client_id.strip()[:64]
    entry = QueueEntry(
        websocket=websocket,
        codename=codename,
        map_id=map_id,
        client_id=clean_client_id,
    )

    partner: QueueEntry | None = None
    async with manager.queue_lock:
        # 1. Prune dead sockets and optionally replace stale duplicate from same client_id
        live_queue: list[QueueEntry] = []
        for candidate in manager.queue:
            try:
                await candidate.websocket.send_json({"type": "queue_ping"})
            except Exception:
                continue
            if (
                not allow_self
                and clean_client_id
                and candidate.client_id == clean_client_id
            ):
                with suppress(Exception):
                    await candidate.websocket.close(code=4001, reason="Replaced by newer queue tab")
                continue
            live_queue.append(candidate)

        manager.queue = live_queue

        # 2. Filter eligible strangers (excluding self unless allow_self=True)
        eligible = [
            c
            for c in manager.queue
            if allow_self or not clean_client_id or c.client_id != clean_client_id
        ]

        if eligible:
            partner = manager.pick_random_match(eligible)
            manager.queue.remove(partner)
        else:
            manager.queue.append(entry)
            await websocket.send_json(
                {
                    "type": "waiting",
                    "payload": {
                        "queue_size": len(manager.queue),
                        "self_guard_active": not allow_self and bool(clean_client_id),
                    },
                }
            )

    if partner is not None:
        chosen_map = partner.map_id if partner.map_id in MAPS else "crimson_harbor"
        room, west_player = manager.create_room(
            map_id=chosen_map, codename=partner.codename
        )
        _, east_player = manager.join_room(room_code=room.room_code, codename=entry.codename)

        await partner.websocket.send_json(
            {
                "type": "matched",
                "payload": {
                    "room_code": room.room_code,
                    "player_id": west_player.player_id,
                    "side": west_player.side,
                    "codename": west_player.codename,
                },
            }
        )
        await websocket.send_json(
            {
                "type": "matched",
                "payload": {
                    "room_code": room.room_code,
                    "player_id": east_player.player_id,
                    "side": east_player.side,
                    "codename": east_player.codename,
                },
            }
        )
        await partner.websocket.close()
        await websocket.close()
        return

    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        async with manager.queue_lock:
            if entry in manager.queue:
                manager.queue.remove(entry)


@app.websocket("/ws/room/{room_code}/{player_id}")
async def ws_room(websocket: WebSocket, room_code: str, player_id: str) -> None:
    """Real-time asymmetric room channel for one player."""
    code = room_code.strip().upper()
    room = manager.rooms.get(code)
    if room is None:
        await websocket.close(code=4404, reason="Room not found")
        return
    player = room.get_player_by_id(player_id)
    if player is None:
        await websocket.close(code=4403, reason="Invalid player credentials")
        return

    await websocket.accept()
    player.websocket = websocket
    room.touch()
    await broadcast_room(room)

    try:
        while True:
            raw: Any = await websocket.receive_json()
            if not isinstance(raw, dict):
                continue
            room.touch()
            action = raw.get("action")
            payload = raw.get("payload") or {}
            if not isinstance(payload, dict):
                payload = {}

            if action == "discover_landmark":
                lm_id = str(payload.get("landmark_id", ""))
                manager.handle_discover_landmark(room, player, lm_id)
            elif action == "slot_token":
                token_id = str(payload.get("token_id", ""))
                manager.handle_slot_token(room, player, token_id)
            elif action == "unslot_token":
                manager.handle_unslot_token(room, player)
            elif action == "select_seam":
                seam_id = str(payload.get("seam_id", ""))
                manager.handle_select_seam(room, player, seam_id)
            elif action == "request_hint":
                manager.handle_request_hint(room, player)
            elif action == "share_clue_note":
                clue_id = str(payload.get("clue_id", ""))
                manager.handle_share_clue_note(room, player, clue_id)
            elif action == "ping_map":
                x = float(payload.get("x", 400.0))
                y = float(payload.get("y", 250.0))
                label = str(payload.get("label", "Ping"))
                manager.handle_ping_map(room, player, x, y, label)
            elif action == "send_chat":
                text = str(payload.get("text", ""))
                manager.handle_chat(room, player, text)
            elif action == "switch_map":
                new_map_id = str(payload.get("map_id", ""))
                if new_map_id in MAPS:
                    room.reset_for_map(new_map_id, player.codename)

            await broadcast_room(room)
    except WebSocketDisconnect:
        player.websocket = None
        room.touch()
        await broadcast_room(room)
