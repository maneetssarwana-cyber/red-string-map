"""FastAPI application supporting both Vercel serverless HTTP sync and local WebSockets."""

from __future__ import annotations

import asyncio
import time
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.maps_data import MAPS, list_map_summaries
from app.models import MapId, MapSummary, RoomView
from app.room_manager import GameRoom, QueueEntry, RoomError, RoomManager
from app.supabase_store import SupabaseStore, is_supabase_configured

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"

manager = RoomManager()
sb_store = SupabaseStore(manager)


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


class MatchmakeEnqueueRequest(BaseModel):
    map_id: MapId = "crimson_harbor"
    codename: str | None = None
    client_id: str = ""
    allow_self: bool = False


class MatchmakeQueueRequest(BaseModel):
    queue_id: str


class RoomActionRequest(BaseModel):
    player_id: str
    action: str
    payload: dict[str, Any] = {}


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


@app.get("/room/{room_code}")
async def room_page(room_code: str) -> FileResponse:
    """Serve the SPA directly for shareable /room/ROOM_ID URLs and QR codes."""
    _ = room_code
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    supabase_on = is_supabase_configured()
    return {
        "status": "ok",
        "backend": "supabase" if supabase_on else "memory",
        "realtime_mode": "http" if supabase_on else "hybrid",
        "active_rooms": len(manager.rooms),
        "queue_size": len(manager.queue) + len(manager.http_queue),
    }


@app.get("/api/maps", response_model=list[MapSummary])
async def get_maps() -> list[MapSummary]:
    return list_map_summaries()


@app.post("/api/rooms", response_model=RoomCredentialsResponse)
async def create_room(body: CreateRoomRequest) -> RoomCredentialsResponse:
    if is_supabase_configured():
        try:
            room, player = await sb_store.create_room(map_id=body.map_id, codename=body.codename)
        except RoomError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    else:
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
        if is_supabase_configured():
            room, player = await sb_store.join_room(
                room_code=body.room_code, codename=body.codename, player_id=body.player_id
            )
        else:
            room, player = manager.join_room(
                room_code=body.room_code, codename=body.codename, player_id=body.player_id
            )
            await broadcast_room(room)
    except RoomError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return RoomCredentialsResponse(
        room_code=room.room_code,
        player_id=player.player_id,
        side=player.side,
        codename=player.codename,
    )


@app.get("/api/rooms/{room_code}/state", response_model=RoomView)
async def get_room_state(room_code: str, player_id: str = Query(...)) -> RoomView:
    try:
        if is_supabase_configured():
            return await sb_store.get_room_view(room_code, player_id)
        code = room_code.strip().upper()
        room = manager.rooms.get(code)
        if room is None:
            raise RoomError(f"Room '{code}' was not found or has expired.")
        player = room.get_player_by_id(player_id)
        if player is None:
            raise RoomError("Invalid player credentials for this room.")
        player.last_seen = time.time()
        return manager.build_player_view(room, player)
    except RoomError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/rooms/{room_code}/action", response_model=RoomView)
async def post_room_action(room_code: str, body: RoomActionRequest) -> RoomView:
    try:
        if is_supabase_configured():
            return await sb_store.apply_room_action(
                room_code=room_code,
                player_id=body.player_id,
                action=body.action,
                payload=body.payload,
            )
        code = room_code.strip().upper()
        room = manager.rooms.get(code)
        if room is None:
            raise RoomError(f"Room '{code}' was not found or has expired.")
        player = room.get_player_by_id(body.player_id)
        if player is None:
            raise RoomError("Invalid player credentials for this room.")
        manager.apply_action(room, player, body.action, body.payload)
        await broadcast_room(room)
        return manager.build_player_view(room, player)
    except RoomError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/matchmake/enqueue")
async def matchmake_enqueue(body: MatchmakeEnqueueRequest) -> dict[str, Any]:
    if is_supabase_configured():
        return await sb_store.matchmake_enqueue(
            codename=body.codename,
            map_id=body.map_id,
            client_id=body.client_id,
            allow_self=body.allow_self,
        )
    return await manager.http_matchmake_enqueue(
        codename=body.codename,
        map_id=body.map_id,
        client_id=body.client_id,
        allow_self=body.allow_self,
    )


@app.get("/api/matchmake/status")
async def matchmake_status(queue_id: str = Query(...)) -> dict[str, Any]:
    if is_supabase_configured():
        return await sb_store.matchmake_status(queue_id)
    return await manager.http_matchmake_status(queue_id)


@app.post("/api/matchmake/cancel")
async def matchmake_cancel(body: MatchmakeQueueRequest) -> dict[str, Any]:
    if is_supabase_configured():
        return await sb_store.matchmake_cancel(body.queue_id)
    return await manager.http_matchmake_cancel(body.queue_id)


@app.websocket("/ws/matchmake")
async def ws_matchmake(
    websocket: WebSocket,
    codename: str = "",
    map_id: MapId = "crimson_harbor",
    client_id: str = "",
    allow_self: bool = False,
) -> None:
    """Pair two strangers uniformly at random from the live WebSocket matchmaking pool."""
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
        _, east_p = manager.join_room(room_code=room.room_code, codename=entry.codename)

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
                    "player_id": east_p.player_id,
                    "side": east_p.side,
                    "codename": east_p.codename,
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
    """Real-time asymmetric room channel for local WebSocket mode."""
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
    player.last_seen = time.time()
    room.touch()
    await broadcast_room(room)

    try:
        while True:
            raw: Any = await websocket.receive_json()
            if not isinstance(raw, dict):
                continue
            action = str(raw.get("action", ""))
            payload = raw.get("payload") or {}
            if not isinstance(payload, dict):
                payload = {}
            manager.apply_action(room, player, action, payload)
            await broadcast_room(room)
    except WebSocketDisconnect:
        player.websocket = None
        player.last_seen = time.time()
        room.touch()
        await broadcast_room(room)
