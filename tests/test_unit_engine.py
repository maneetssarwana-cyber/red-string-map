"""Synchronous unit tests for RoomManager, asymmetric security, and all 3 map solve paths."""

from __future__ import annotations

import pytest

from app.maps_data import MAPS, get_map
from app.models import MapId
from app.room_manager import RoomError, RoomManager


def test_create_join_and_error_cases() -> None:
    mgr = RoomManager()
    room, west = mgr.create_room("crimson_harbor", "Paper Heron")
    assert room.status == "waiting_for_partner"
    assert west.side == "west"

    with pytest.raises(RoomError):
        mgr.join_room("ZZZZZ")

    _, east = mgr.join_room(room.room_code, "Silent Crane")
    assert east.side == "east"
    assert mgr.build_player_view(room, west).status == "playing"

    with pytest.raises(RoomError):
        mgr.join_room(room.room_code, "Third Wheel")

    # Reconnect with existing player_id succeeds
    _, reconnected = mgr.join_room(room.room_code, player_id=west.player_id)
    assert reconnected.player_id == west.player_id


@pytest.mark.parametrize("map_id", ["crimson_harbor", "kyoto_lanterns", "astral_meridian"])
def test_complete_game_progression_and_asymmetry(map_id: MapId) -> None:
    mgr = RoomManager()
    m = get_map(map_id)
    room, west = mgr.create_room(map_id, "West Traveler")
    _, east = mgr.join_room(room.room_code, "East Traveler")

    # Landmark discovery & clue sharing
    assert mgr.handle_discover_landmark(room, west, m.west_landmarks[0].id) is True
    assert mgr.handle_discover_landmark(room, west, m.east_landmarks[0].id) is False
    mgr.handle_share_clue_note(room, west, m.west_clues[0].id)
    mgr.handle_chat(room, west, "Found the first clue!")
    assert len(room.shared_notes) == 1

    # Stage 1 wrong pair resets cleanly
    mgr.handle_slot_token(room, west, m.west_clues[2].id)
    mgr.handle_slot_token(room, east, m.east_clues[2].id)
    assert room.stage == 1
    assert room.lock_slots.last_feedback_kind == "error"

    # Unslot check
    mgr.handle_slot_token(room, west, m.west_clues[0].id)
    assert room.lock_slots.west_token_id == m.west_clues[0].id
    mgr.handle_unslot_token(room, west)
    assert room.lock_slots.west_token_id is None

    # Solve Lock I
    mgr.handle_slot_token(room, west, m.locks[0].expected_west_token_id)
    mgr.handle_slot_token(room, east, m.locks[0].expected_east_token_id)
    assert room.stage == 2

    # Hint penalty (+15s)
    mgr.handle_request_hint(room, east)
    assert room.penalty_seconds == 15
    assert 2 in room.hints_used

    # Solve Lock II
    mgr.handle_slot_token(room, west, m.locks[1].expected_west_token_id)
    mgr.handle_slot_token(room, east, m.locks[1].expected_east_token_id)
    assert room.stage == 3

    # Verify full map is STILL hidden before Stage 3 convergence
    w_view_mid = mgr.build_player_view(room, west)
    e_view_mid = mgr.build_player_view(room, east)
    assert w_view_mid.revealed_full_map is None
    assert e_view_mid.revealed_full_map is None

    # Wrong seam convergence fails safely
    wrong_seam = next(sn.id for sn in m.seam_nodes if sn.id != m.meeting_seam_id)
    mgr.handle_select_seam(room, west, wrong_seam)
    mgr.handle_select_seam(room, east, wrong_seam)
    assert room.status == "playing"
    assert room.stage == 3

    # Correct convergence solves and reveals unified map
    mgr.handle_select_seam(room, west, m.meeting_seam_id)
    mgr.handle_select_seam(room, east, m.meeting_seam_id)
    assert room.status == "solved"
    assert room.stage == 4

    w_final = mgr.build_player_view(room, west)
    e_final = mgr.build_player_view(room, east)
    assert w_final.revealed_full_map is not None
    assert e_final.revealed_full_map is not None
    assert w_final.revealed_full_map.meeting_node.id == m.meeting_seam_id

    # Switching map resets cleanly for multi-map play
    next_id: MapId = next(mid for mid in MAPS if mid != map_id)
    room.reset_for_map(next_id, west.codename)
    assert room.status == "playing"
    assert room.stage == 1
    assert room.penalty_seconds == 0


def test_cleanup_expired_rooms() -> None:
    mgr = RoomManager()
    active_room, _ = mgr.create_room("crimson_harbor", "Active")
    old_abandoned, _ = mgr.create_room("kyoto_lanterns", "Old")
    old_solved, _ = mgr.create_room("astral_meridian", "Solved")
    old_solved.status = "solved"

    now = active_room.last_activity_at + 2000.0
    active_room.last_activity_at = now - 30.0
    old_abandoned.last_activity_at = now - 700.0
    old_solved.last_activity_at = now - 1900.0

    pruned = mgr.cleanup_expired_rooms(now=now)
    assert pruned == 2
    assert active_room.room_code in mgr.rooms
    assert old_abandoned.room_code not in mgr.rooms
    assert old_solved.room_code not in mgr.rooms

