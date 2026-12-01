"""Tests for asymmetric map filtering, multiplayer locks, hints, matchmaking, and all 3 maps."""

from __future__ import annotations

import asyncio
import json
import socket
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
import uvicorn
import websockets

from app.main import app, manager
from app.maps_data import MAPS, get_map
from app.models import MapId


@pytest.fixture(autouse=True)
def clear_rooms() -> None:
    manager.rooms.clear()
    manager.queue.clear()


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@pytest.fixture
async def live_base_url() -> AsyncIterator[str]:
    port = _free_port()
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)
    task = asyncio.create_task(server.serve())
    while not server.started:
        await asyncio.sleep(0.02)
    try:
        yield f"127.0.0.1:{port}"
    finally:
        server.should_exit = True
        await task


async def recv_state(ws: Any, predicate: Any = None) -> dict[str, Any]:
    """Receive next room_state message matching an optional predicate, skipping timer ticks."""
    for _ in range(20):
        raw = await asyncio.wait_for(ws.recv(), timeout=3.0)
        msg = json.loads(raw)
        if msg.get("type") != "room_state":
            continue
        payload: dict[str, Any] = msg["payload"]
        if predicate is None or predicate(payload):
            return payload
    raise AssertionError("Did not receive matching room_state within 20 messages")


def test_all_three_maps_are_internally_consistent() -> None:
    expected_ids: set[MapId] = {"crimson_harbor", "kyoto_lanterns", "astral_meridian"}
    assert set(MAPS.keys()) == expected_ids

    for map_id, m in MAPS.items():
        west_clue_ids = {c.id for c in m.west_clues}
        east_clue_ids = {c.id for c in m.east_clues}
        seam_ids = {s.id for s in m.seam_nodes}

        assert len(m.locks) == 2, f"{map_id} must have 2 clue locks"
        for lock in m.locks:
            assert lock.expected_west_token_id in west_clue_ids
            assert lock.expected_east_token_id in east_clue_ids

        assert m.meeting_seam_id in seam_ids
        assert all(lm.x <= 410 for lm in m.west_landmarks)
        assert all(lm.x >= 390 for lm in m.east_landmarks)


def test_asymmetric_projection_hides_other_half_until_solved() -> None:
    room, west = manager.create_room("crimson_harbor", "Paper Heron")
    _, east = manager.join_room(room.room_code, "Silent Crane")

    west_view = manager.build_player_view(room, west)
    east_view = manager.build_player_view(room, east)

    assert west_view.my_half.side == "west"
    assert east_view.my_half.side == "east"
    assert west_view.revealed_full_map is None
    assert east_view.revealed_full_map is None

    west_clue_ids = {c.id for c in west_view.my_half.clues}
    east_clue_ids = {c.id for c in east_view.my_half.clues}
    assert west_clue_ids.isdisjoint(east_clue_ids)
    assert all(sn.other_label is None and sn.unified_name is None for sn in west_view.seam_nodes)
    assert all(sn.other_label is None and sn.unified_name is None for sn in east_view.seam_nodes)


@pytest.mark.parametrize("map_id", ["crimson_harbor", "kyoto_lanterns", "astral_meridian"])
async def test_full_two_player_solve_flow_via_websockets(
    live_base_url: str, map_id: MapId
) -> None:
    m = get_map(map_id)
    async with httpx.AsyncClient(base_url=f"http://{live_base_url}") as client:
        res_create = await client.post(
            "/api/rooms", json={"map_id": map_id, "codename": "Traveler A"}
        )
        assert res_create.status_code == 200
        w_creds = res_create.json()

        res_join = await client.post(
            "/api/rooms/join",
            json={"room_code": w_creds["room_code"], "codename": "Traveler B"},
        )
        assert res_join.status_code == 200
        e_creds = res_join.json()
        assert e_creds["side"] == "east"

    w_url = f"ws://{live_base_url}/ws/room/{w_creds['room_code']}/{w_creds['player_id']}"
    e_url = f"ws://{live_base_url}/ws/room/{e_creds['room_code']}/{e_creds['player_id']}"

    async with websockets.connect(w_url) as ws_w, websockets.connect(e_url) as ws_e:
        state_w = await recv_state(ws_w, lambda p: p["partner_connected"] is True)
        state_e = await recv_state(ws_e, lambda p: p["partner_connected"] is True)
        assert state_w["status"] == "playing"
        assert state_e["status"] == "playing"

        # Wrong pair on Lock I gives clean error feedback and keeps stage 1
        await ws_w.send(
            json.dumps({"action": "slot_token", "payload": {"token_id": m.west_clues[2].id}})
        )
        await recv_state(ws_w, lambda p: p["lock_slots"]["west_token_id"] == m.west_clues[2].id)
        await ws_e.send(
            json.dumps({"action": "slot_token", "payload": {"token_id": m.east_clues[2].id}})
        )
        after_err_w = await recv_state(
            ws_w, lambda p: p["lock_slots"]["last_feedback_kind"] == "error"
        )
        assert after_err_w["stage"] == 1

        # Solve Lock I
        lock1 = m.locks[0]
        await ws_w.send(
            json.dumps(
                {"action": "slot_token", "payload": {"token_id": lock1.expected_west_token_id}}
            )
        )
        await recv_state(
            ws_w, lambda p: p["lock_slots"]["west_token_id"] == lock1.expected_west_token_id
        )
        await ws_e.send(
            json.dumps(
                {"action": "slot_token", "payload": {"token_id": lock1.expected_east_token_id}}
            )
        )
        after_l1 = await recv_state(ws_w, lambda p: p["stage"] == 2)
        assert len(after_l1["unlocked_rewards"]) == 1

        # Request shared hint on Stage 2 (+15s penalty)
        await ws_w.send(json.dumps({"action": "request_hint", "payload": {}}))
        after_hint = await recv_state(ws_w, lambda p: p["penalty_seconds"] == 15)
        assert 2 in after_hint["hints_used"]

        # Solve Lock II
        lock2 = m.locks[1]
        await ws_w.send(
            json.dumps(
                {"action": "slot_token", "payload": {"token_id": lock2.expected_west_token_id}}
            )
        )
        await recv_state(
            ws_w, lambda p: p["lock_slots"]["west_token_id"] == lock2.expected_west_token_id
        )
        await ws_e.send(
            json.dumps(
                {"action": "slot_token", "payload": {"token_id": lock2.expected_east_token_id}}
            )
        )
        after_l2 = await recv_state(ws_w, lambda p: p["stage"] == 3)
        assert len(after_l2["unlocked_rewards"]) == 2

        # Stage 3: both select the true meeting seam node
        await ws_w.send(
            json.dumps({"action": "select_seam", "payload": {"seam_id": m.meeting_seam_id}})
        )
        await recv_state(
            ws_w, lambda p: p["seam_selections"]["west_seam_id"] == m.meeting_seam_id
        )
        await ws_e.send(
            json.dumps({"action": "select_seam", "payload": {"seam_id": m.meeting_seam_id}})
        )
        solved_w = await recv_state(ws_w, lambda p: p["status"] == "solved")
        solved_e = await recv_state(ws_e, lambda p: p["status"] == "solved")

        assert solved_w["stage"] == 4
        assert solved_w["revealed_full_map"] is not None
        assert solved_e["revealed_full_map"] is not None
        assert solved_w["revealed_full_map"]["meeting_node"]["id"] == m.meeting_seam_id


async def test_stranger_matchmaking_pairs_two_waiting_clients(live_base_url: str) -> None:
    u1 = (
        f"ws://{live_base_url}/ws/matchmake"
        "?codename=Amber+Fox&map_id=kyoto_lanterns&client_id=client-a"
    )
    u2 = (
        f"ws://{live_base_url}/ws/matchmake"
        "?codename=Silver+Crane&map_id=crimson_harbor&client_id=client-b"
    )
    async with websockets.connect(u1) as ws1:
        waiting_msg = json.loads(await asyncio.wait_for(ws1.recv(), timeout=3.0))
        assert waiting_msg["type"] == "waiting"

        async with websockets.connect(u2) as ws2:
            msg1 = json.loads(await asyncio.wait_for(ws1.recv(), timeout=3.0))
            if msg1["type"] == "queue_ping":
                msg1 = json.loads(await asyncio.wait_for(ws1.recv(), timeout=3.0))
            msg2 = json.loads(await asyncio.wait_for(ws2.recv(), timeout=3.0))

            assert msg1["type"] == "matched"
            assert match_same_room(msg1, msg2)


def match_same_room(msg1: dict[str, Any], msg2: dict[str, Any]) -> bool:
    return bool(
        msg1["payload"]["room_code"] == msg2["payload"]["room_code"]
        and msg1["payload"]["side"] == "west"
        and msg2["payload"]["side"] == "east"
    )


async def test_matchmaking_self_guard_and_allow_self_override(live_base_url: str) -> None:
    base = f"ws://{live_base_url}/ws/matchmake?codename=Solo&map_id=crimson_harbor&client_id=same-id"
    async with websockets.connect(base) as ws1:
        w1 = json.loads(await asyncio.wait_for(ws1.recv(), timeout=3.0))
        assert w1["type"] == "waiting"
        assert w1["payload"]["self_guard_active"] is True

        # Second connection with same client_id & allow_self=false replaces ws1, never self-matches
        async with websockets.connect(base) as ws2:
            w2 = json.loads(await asyncio.wait_for(ws2.recv(), timeout=3.0))
            assert w2["type"] == "waiting"

            # Third connection with allow_self=true matches ws2 immediately
            async with websockets.connect(f"{base}&allow_self=true") as ws3:
                m2 = json.loads(await asyncio.wait_for(ws2.recv(), timeout=3.0))
                if m2["type"] == "queue_ping":
                    m2 = json.loads(await asyncio.wait_for(ws2.recv(), timeout=3.0))
                m3 = json.loads(await asyncio.wait_for(ws3.recv(), timeout=3.0))
                assert m2["type"] == "matched"
                assert m3["type"] == "matched"
                assert match_same_room(m2, m3)


async def test_health_endpoint_reports_counts(live_base_url: str) -> None:
    async with httpx.AsyncClient(base_url=f"http://{live_base_url}") as client:
        res = await client.get("/api/health")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert "active_rooms" in body
        assert "queue_size" in body


async def test_http_matchmaking_scenarios_and_room_urls(live_base_url: str) -> None:
    """Covers Scenarios 1-10 for Vercel-compatible HTTP matchmaking and /room/ID links."""
    manager.http_queue.clear()
    async with httpx.AsyncClient(base_url=f"http://{live_base_url}") as client:
        # Scenarios 1 & 2: Two users random match and receive same room
        r1 = (
            await client.post(
                "/api/matchmake/enqueue",
                json={"map_id": "crimson_harbor", "codename": "Laptop A", "client_id": "dev-a"},
            )
        ).json()
        assert r1["status"] == "waiting"

        r2 = (
            await client.post(
                "/api/matchmake/enqueue",
                json={"map_id": "kyoto_lanterns", "codename": "Phone B", "client_id": "dev-b"},
            )
        ).json()
        assert r2["status"] == "matched"
        r1_poll = (
            await client.get("/api/matchmake/status", params={"queue_id": r1["queue_id"]})
        ).json()
        assert r1_poll["status"] == "matched"
        assert r1_poll["room_code"] == r2["room_code"]
        assert {r1_poll["side"], r2["side"]} == {"west", "east"}

        # Duplicate enqueue from same client_id does not create simultaneous second match
        dup = (
            await client.post(
                "/api/matchmake/enqueue",
                json={"map_id": "crimson_harbor", "codename": "Laptop A", "client_id": "dev-a"},
            )
        ).json()
        assert dup["room_code"] == r1_poll["room_code"]

        # Scenario 3: Three users enter matchmaking -> 2 match, 1 waits
        u1 = (
            await client.post("/api/matchmake/enqueue", json={"client_id": "u1"})
        ).json()
        u2 = (
            await client.post("/api/matchmake/enqueue", json={"client_id": "u2"})
        ).json()
        u3 = (
            await client.post("/api/matchmake/enqueue", json={"client_id": "u3"})
        ).json()
        assert u1["status"] == "waiting"
        assert u2["status"] == "matched"
        assert u3["status"] == "waiting"

        # Scenario 4: User 3 cancels while waiting -> u4 waits instead of matching u3
        canc = (
            await client.post("/api/matchmake/cancel", json={"queue_id": u3["queue_id"]})
        ).json()
        assert canc["status"] == "cancelled"
        u4 = (
            await client.post("/api/matchmake/enqueue", json={"client_id": "u4"})
        ).json()
        assert u4["status"] == "waiting"

        # Scenario 5: Disconnected/expired waiter (>25s) is pruned cleanly
        manager.http_queue[u4["queue_id"]].last_seen -= 30.0
        u5 = (
            await client.post("/api/matchmake/enqueue", json={"client_id": "u5"})
        ).json()
        assert u5["status"] == "waiting"
        await client.post("/api/matchmake/cancel", json={"queue_id": u5["queue_id"]})

        # Scenarios 7, 8, 9, 10: Create room, /room/ID route, join via code, reconnect, HTTP solve
        cr = (
            await client.post(
                "/api/rooms", json={"map_id": "crimson_harbor", "codename": "Host"}
            )
        ).json()
        room_page = await client.get(f"/room/{cr['room_code']}")
        assert room_page.status_code == 200
        assert "ATLAS OF CONVERGENCE" in room_page.text

        jn = (
            await client.post(
                "/api/rooms/join",
                json={"room_code": cr["room_code"], "codename": "QR Guest"},
            )
        ).json()
        assert jn["side"] == "east"

        # Reconnect with existing player_id succeeds
        reconn = (
            await client.post(
                "/api/rooms/join",
                json={"room_code": cr["room_code"], "player_id": cr["player_id"]},
            )
        ).json()
        assert reconn["player_id"] == cr["player_id"]

        # Full HTTP action solve (Lock I -> Lock II -> Stage III)
        m = get_map("crimson_harbor")
        await client.post(
            f"/api/rooms/{cr['room_code']}/action",
            json={
                "player_id": cr["player_id"],
                "action": "slot_token",
                "payload": {"token_id": m.locks[0].expected_west_token_id},
            },
        )
        res_l1 = await client.post(
            f"/api/rooms/{cr['room_code']}/action",
            json={
                "player_id": jn["player_id"],
                "action": "slot_token",
                "payload": {"token_id": m.locks[0].expected_east_token_id},
            },
        )
        assert res_l1.json()["stage"] == 2

        await client.post(
            f"/api/rooms/{cr['room_code']}/action",
            json={
                "player_id": cr["player_id"],
                "action": "slot_token",
                "payload": {"token_id": m.locks[1].expected_west_token_id},
            },
        )
        res_l2 = await client.post(
            f"/api/rooms/{cr['room_code']}/action",
            json={
                "player_id": jn["player_id"],
                "action": "slot_token",
                "payload": {"token_id": m.locks[1].expected_east_token_id},
            },
        )
        assert res_l2.json()["stage"] == 3

        await client.post(
            f"/api/rooms/{cr['room_code']}/action",
            json={
                "player_id": cr["player_id"],
                "action": "select_seam",
                "payload": {"seam_id": m.meeting_seam_id},
            },
        )
        res_solved = await client.post(
            f"/api/rooms/{cr['room_code']}/action",
            json={
                "player_id": jn["player_id"],
                "action": "select_seam",
                "payload": {"seam_id": m.meeting_seam_id},
            },
        )
        assert res_solved.json()["status"] == "solved"
        assert res_solved.json()["revealed_full_map"] is not None
