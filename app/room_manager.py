"""In-memory room manager, matchmaking queue, and asymmetric state projection."""

from __future__ import annotations

import asyncio
import secrets
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime

from fastapi import WebSocket

from app.maps_data import get_map, list_map_summaries
from app.models import (
    ChatMessage,
    ClueToken,
    FullMapReveal,
    HalfMapView,
    LockSlotState,
    MapId,
    MapPing,
    MapSummary,
    PuzzleLock,
    RoomStatus,
    RoomView,
    SeamNode,
    SeamNodeView,
    SeamSelectionState,
    SharedNote,
    Side,
)

CODENAME_ADJECTIVES = (
    "Paper",
    "Silent",
    "Crimson",
    "Silver",
    "Misty",
    "Autumn",
    "Amber",
    "Cedar",
    "Velvet",
    "Moonlit",
)
CODENAME_NOUNS = (
    "Heron",
    "Crane",
    "Lantern",
    "Compass",
    "Sparrow",
    "Harbor",
    "Fox",
    "Willow",
    "Drifter",
    "Astrolabe",
)


def generate_codename() -> str:
    """Return a poetic anonymous traveler name."""
    adj = secrets.choice(CODENAME_ADJECTIVES)
    noun = secrets.choice(CODENAME_NOUNS)
    return f"{adj} {noun}"


def generate_room_code() -> str:
    """Return an unambiguous 5-character room code."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(5))


def _now_hhmm() -> str:
    return datetime.now(UTC).strftime("%H:%M")


@dataclass
class PlayerSlot:
    """Represents one side (West or East) inside a room."""

    player_id: str
    side: Side
    codename: str
    websocket: WebSocket | None = None
    discovered_landmark_ids: list[str] = field(default_factory=list)


@dataclass
class GameRoom:
    """Mutable canonical state for a two-player asymmetric map room."""

    room_code: str
    map_id: MapId
    west: PlayerSlot | None = None
    east: PlayerSlot | None = None
    status: RoomStatus = "waiting_for_partner"
    stage: int = 1  # 1=Lock I, 2=Lock II, 3=Seam Convergence, 4=Solved
    started_at: float | None = None
    solved_elapsed_seconds: int | None = None
    penalty_seconds: int = 0
    hints_used: list[int] = field(default_factory=list)
    revealed_hints: dict[int, str] = field(default_factory=dict)
    unlocked_rewards: list[str] = field(default_factory=list)
    lock_slots: LockSlotState = field(default_factory=LockSlotState)
    seam_selections: SeamSelectionState = field(default_factory=SeamSelectionState)
    shared_notes: list[SharedNote] = field(default_factory=list)
    pings: list[MapPing] = field(default_factory=list)
    chat: list[ChatMessage] = field(default_factory=list)
    last_activity_at: float = field(default_factory=time.monotonic)

    def touch(self) -> None:
        """Record activity timestamp for TTL cleanup."""
        self.last_activity_at = time.monotonic()

    def get_player_by_id(self, player_id: str) -> PlayerSlot | None:
        if self.west and self.west.player_id == player_id:
            return self.west
        if self.east and self.east.player_id == player_id:
            return self.east
        return None

    def get_partner(self, side: Side) -> PlayerSlot | None:
        return self.east if side == "west" else self.west

    def compute_timers(self, now: float | None = None) -> tuple[int, int]:
        """Return (elapsed_seconds, time_remaining_seconds)."""
        map_def = get_map(self.map_id)
        if self.status == "solved" and self.solved_elapsed_seconds is not None:
            elapsed = self.solved_elapsed_seconds
        elif self.started_at is None:
            elapsed = self.penalty_seconds
        else:
            current = time.monotonic() if now is None else now
            elapsed = max(0, int(current - self.started_at)) + self.penalty_seconds
        remaining = map_def.duration_seconds - elapsed
        return elapsed, remaining

    def reset_for_map(self, new_map_id: MapId, switched_by: str) -> None:
        """Reset puzzle progress while keeping the two travelers paired."""
        self.map_id = new_map_id
        self.stage = 1
        self.penalty_seconds = 0
        self.solved_elapsed_seconds = None
        self.hints_used = []
        self.revealed_hints = {}
        self.unlocked_rewards = []
        self.lock_slots = LockSlotState()
        self.seam_selections = SeamSelectionState()
        self.shared_notes = []
        self.pings = []
        if self.west:
            self.west.discovered_landmark_ids = []
        if self.east:
            self.east.discovered_landmark_ids = []
        if self.west and self.east:
            self.status = "playing"
            self.started_at = time.monotonic()
        else:
            self.status = "waiting_for_partner"
            self.started_at = None
        map_def = get_map(new_map_id)
        self.add_system_chat(f"{switched_by} unfolded Map {map_def.order}: {map_def.title}.")
        self.touch()

    def add_system_chat(self, text: str) -> None:
        self.chat.append(
            ChatMessage(
                id=secrets.token_hex(4),
                side="system",
                author="Chronicle",
                text=text,
                timestamp=_now_hhmm(),
            )
        )
        if len(self.chat) > 60:
            self.chat = self.chat[-60:]


@dataclass
class QueueEntry:
    """A traveler waiting in the Find-a-Stranger queue."""

    websocket: WebSocket
    codename: str
    map_id: MapId
    client_id: str = ""


class RoomError(Exception):
    """Domain error for invalid room operations."""


class RoomManager:
    """Coordinates room creation, matchmaking, puzzle state transitions, and broadcasts."""

    def __init__(self) -> None:
        self.rooms: dict[str, GameRoom] = {}
        self.queue: list[QueueEntry] = []
        self.queue_lock: asyncio.Lock = asyncio.Lock()

    def pick_random_match(self, eligible: list[QueueEntry]) -> QueueEntry:
        """Select a partner uniformly at random from eligible live waiters."""
        return secrets.choice(eligible)

    def cleanup_expired_rooms(
        self,
        idle_abandoned_s: float = 600.0,
        idle_solved_s: float = 1800.0,
        now: float | None = None,
    ) -> int:
        """Remove abandoned or long-finished rooms from memory and return pruned count."""
        current = time.monotonic() if now is None else now
        to_delete: list[str] = []
        for code, room in self.rooms.items():
            both_disconnected = (
                (room.west is None or room.west.websocket is None)
                and (room.east is None or room.east.websocket is None)
            )
            age = current - room.last_activity_at
            if (both_disconnected and age > idle_abandoned_s) or (
                room.status == "solved" and age > idle_solved_s
            ):
                to_delete.append(code)
        for code in to_delete:
            del self.rooms[code]
        return len(to_delete)

    def create_room(
        self, map_id: MapId = "crimson_harbor", codename: str | None = None
    ) -> tuple[GameRoom, PlayerSlot]:
        code = generate_room_code()
        while code in self.rooms:
            code = generate_room_code()
        clean_name = (codename or "").strip()[:28] or generate_codename()
        player = PlayerSlot(
            player_id=secrets.token_urlsafe(12),
            side="west",
            codename=clean_name,
        )
        room = GameRoom(room_code=code, map_id=map_id, west=player)
        room.add_system_chat(
            f"{clean_name} opened the West half of {get_map(map_id).title}. "
            f"Waiting for a stranger to bring the East half."
        )
        self.rooms[code] = room
        return room, player

    def join_room(
        self, room_code: str, codename: str | None = None, player_id: str | None = None
    ) -> tuple[GameRoom, PlayerSlot]:
        code = room_code.strip().upper()
        room = self.rooms.get(code)
        if room is None:
            raise RoomError(f"Room '{code}' was not found.")

        if player_id:
            existing = room.get_player_by_id(player_id)
            if existing is not None:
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
            raise RoomError(f"Room '{code}' already has both travelers.")

        if room.west and room.east and room.status == "waiting_for_partner":
            room.status = "playing"
            room.started_at = time.monotonic()
            room.add_system_chat(
                f"{clean_name} joined with the East half. "
                "Combine your clues to find the meeting point."
            )
        room.touch()
        return room, player

    def handle_discover_landmark(
        self, room: GameRoom, player: PlayerSlot, landmark_id: str
    ) -> bool:
        map_def = get_map(room.map_id)
        landmarks = map_def.west_landmarks if player.side == "west" else map_def.east_landmarks
        if not any(lm.id == landmark_id for lm in landmarks):
            return False
        if landmark_id not in player.discovered_landmark_ids:
            player.discovered_landmark_ids.append(landmark_id)
        return True

    def _find_clue(self, room: GameRoom, side: Side, clue_id: str) -> ClueToken | None:
        map_def = get_map(room.map_id)
        clues = map_def.west_clues if side == "west" else map_def.east_clues
        return next((c for c in clues if c.id == clue_id), None)

    def handle_slot_token(self, room: GameRoom, player: PlayerSlot, token_id: str) -> None:
        if room.status != "playing" or room.stage not in (1, 2):
            return
        clue = self._find_clue(room, player.side, token_id)
        if clue is None:
            return

        if player.side == "west":
            room.lock_slots.west_token_id = clue.id
            room.lock_slots.west_token_badge = clue.badge_text
            room.lock_slots.west_token_symbol = clue.symbol
        else:
            room.lock_slots.east_token_id = clue.id
            room.lock_slots.east_token_badge = clue.badge_text
            room.lock_slots.east_token_symbol = clue.symbol

        room.lock_slots.last_feedback = None
        room.lock_slots.last_feedback_kind = "info"

        if room.lock_slots.west_token_id and room.lock_slots.east_token_id:
            map_def = get_map(room.map_id)
            active_lock: PuzzleLock | None = next(
                (lk for lk in map_def.locks if lk.stage == room.stage), None
            )
            if active_lock is None:
                return
            if (
                room.lock_slots.west_token_id == active_lock.expected_west_token_id
                and room.lock_slots.east_token_id == active_lock.expected_east_token_id
            ):
                room.unlocked_rewards.append(active_lock.reward_text)
                room.add_system_chat(f"{active_lock.title} solved! {active_lock.reward_text}")
                room.stage = 2 if room.stage == 1 else 3
                room.lock_slots = LockSlotState(
                    last_feedback=f"{active_lock.title} unlocked!",
                    last_feedback_kind="success",
                )
            else:
                room.lock_slots = LockSlotState(
                    last_feedback=(
                        "Those two clues don't align for this lock. "
                        "Compare your riddles and try another pair."
                    ),
                    last_feedback_kind="error",
                )

    def handle_unslot_token(self, room: GameRoom, player: PlayerSlot) -> None:
        if room.status != "playing" or room.stage not in (1, 2):
            return
        if player.side == "west":
            room.lock_slots.west_token_id = None
            room.lock_slots.west_token_badge = None
            room.lock_slots.west_token_symbol = None
        else:
            room.lock_slots.east_token_id = None
            room.lock_slots.east_token_badge = None
            room.lock_slots.east_token_symbol = None
        room.lock_slots.last_feedback = None
        room.lock_slots.last_feedback_kind = "info"

    def handle_select_seam(self, room: GameRoom, player: PlayerSlot, seam_id: str) -> None:
        if room.status != "playing" or room.stage != 3:
            return
        map_def = get_map(room.map_id)
        if not any(sn.id == seam_id for sn in map_def.seam_nodes):
            return

        if player.side == "west":
            room.seam_selections.west_seam_id = seam_id
        else:
            room.seam_selections.east_seam_id = seam_id
        room.seam_selections.feedback = None

        w_sel = room.seam_selections.west_seam_id
        e_sel = room.seam_selections.east_seam_id
        if w_sel and e_sel:
            if w_sel == e_sel == map_def.meeting_seam_id:
                elapsed, _ = room.compute_timers()
                room.solved_elapsed_seconds = elapsed
                room.status = "solved"
                room.stage = 4
                meeting = next(sn for sn in map_def.seam_nodes if sn.id == map_def.meeting_seam_id)
                room.seam_selections.feedback = f"Convergence verified at {meeting.unified_name}!"
                room.add_system_chat(
                    f"Destiny knotted! Both halves united at {meeting.unified_name} in {elapsed}s."
                )
            elif w_sel == e_sel:
                room.seam_selections = SeamSelectionState(
                    feedback=(
                        "You both pinned the same crossing, but it contradicts one of your clues. "
                        "Re-check the Lock I & II rewards!"
                    )
                )
            else:
                room.seam_selections.feedback = (
                    "Your pins are on different crossings—compare your seam inscriptions in chat."
                )

    def handle_request_hint(self, room: GameRoom, player: PlayerSlot) -> None:
        if room.status != "playing" or room.stage not in (1, 2, 3):
            return
        if room.stage in room.hints_used:
            return
        map_def = get_map(room.map_id)
        if room.stage in (1, 2):
            lock = next((lk for lk in map_def.locks if lk.stage == room.stage), None)
            hint = lock.hint_text if lock else ""
        else:
            hint = map_def.stage3_hint
        room.penalty_seconds += 15
        room.hints_used.append(room.stage)
        room.revealed_hints[room.stage] = hint
        room.add_system_chat(f"{player.codename} used a Shared Hint (+15s): {hint}")

    def handle_share_clue_note(self, room: GameRoom, player: PlayerSlot, clue_id: str) -> None:
        clue = self._find_clue(room, player.side, clue_id)
        if clue is None:
            return
        note_id = f"{player.side}:{clue.id}"
        if any(n.id == note_id for n in room.shared_notes):
            return
        room.shared_notes.append(
            SharedNote(
                id=note_id,
                side=player.side,
                author=player.codename,
                title=f"[{clue.badge_text}] {clue.title}",
                text=clue.riddle,
            )
        )
        if len(room.shared_notes) > 10:
            room.shared_notes = room.shared_notes[-10:]

    def handle_ping_map(
        self, room: GameRoom, player: PlayerSlot, x: float, y: float, label: str
    ) -> None:
        clamped_x = max(0.0, min(800.0, x))
        clamped_y = max(0.0, min(500.0, y))
        ping = MapPing(
            id=secrets.token_hex(4),
            side=player.side,
            author=player.codename,
            x=clamped_x,
            y=clamped_y,
            label=label.strip()[:32] or "Ping",
            created_at=time.time(),
        )
        room.pings.append(ping)
        if len(room.pings) > 6:
            room.pings = room.pings[-6:]

    def handle_chat(self, room: GameRoom, player: PlayerSlot, text: str) -> None:
        cleaned = text.strip()[:300]
        if not cleaned:
            return
        room.chat.append(
            ChatMessage(
                id=secrets.token_hex(4),
                side=player.side,
                author=player.codename,
                text=cleaned,
                timestamp=_now_hhmm(),
            )
        )
        if len(room.chat) > 60:
            room.chat = room.chat[-60:]

    def build_player_view(self, room: GameRoom, player: PlayerSlot) -> RoomView:
        """Build the strictly filtered RoomView for one player's socket."""
        map_def = get_map(room.map_id)
        partner = room.get_partner(player.side)
        elapsed, remaining = room.compute_timers()
        is_solved = room.status == "solved"

        if player.side == "west":
            half_view = HalfMapView(
                side="west",
                start_point=map_def.west_start,
                features=map_def.west_features,
                landmarks=map_def.west_landmarks,
                clues=map_def.west_clues,
                discovered_landmark_ids=list(player.discovered_landmark_ids),
            )
        else:
            half_view = HalfMapView(
                side="east",
                start_point=map_def.east_start,
                features=map_def.east_features,
                landmarks=map_def.east_landmarks,
                clues=map_def.east_clues,
                discovered_landmark_ids=list(player.discovered_landmark_ids),
            )

        seam_views: list[SeamNodeView] = []
        for sn in map_def.seam_nodes:
            my_label = sn.west_label if player.side == "west" else sn.east_label
            my_insc = sn.west_inscription if player.side == "west" else sn.east_inscription
            other_lbl = sn.east_label if player.side == "west" else sn.west_label
            seam_views.append(
                SeamNodeView(
                    id=sn.id,
                    y=sn.y,
                    my_label=my_label,
                    my_inscription=my_insc,
                    unified_name=sn.unified_name if is_solved else None,
                    other_label=other_lbl if is_solved else None,
                )
            )

        if room.stage in (1, 2):
            active_lock = next(lk for lk in map_def.locks if lk.stage == room.stage)
            lock_title = active_lock.title
            lock_prompt = active_lock.prompt
        elif room.stage == 3:
            lock_title = "Stage III · Pin the Meeting Point"
            lock_prompt = map_def.stage3_prompt
        else:
            lock_title = "Red Thread Tied"
            lock_prompt = map_def.finale_story

        full_reveal: FullMapReveal | None = None
        if is_solved:
            meeting_node: SeamNode = next(
                sn for sn in map_def.seam_nodes if sn.id == map_def.meeting_seam_id
            )
            full_reveal = FullMapReveal(
                west_start=map_def.west_start,
                east_start=map_def.east_start,
                west_features=map_def.west_features,
                east_features=map_def.east_features,
                west_landmarks=map_def.west_landmarks,
                east_landmarks=map_def.east_landmarks,
                meeting_node=meeting_node,
                finale_story=map_def.finale_story,
            )

        stage_literal = room.stage if room.stage in (1, 2, 3, 4) else 1
        summary = MapSummary(
            id=map_def.id,
            order=map_def.order,
            title=map_def.title,
            subtitle=map_def.subtitle,
            difficulty=map_def.difficulty,
            duration_seconds=map_def.duration_seconds,
            theme_pastel=map_def.theme_pastel,
            water_tint=map_def.water_tint,
            land_tint=map_def.land_tint,
        )

        # Keep only recent pings (< 12s old)
        now_ts = time.time()
        room.pings = [p for p in room.pings if now_ts - p.created_at < 12.0]

        return RoomView(
            room_code=room.room_code,
            status=room.status,
            my_side=player.side,
            my_codename=player.codename,
            partner_codename=partner.codename if partner else None,
            partner_connected=bool(partner and partner.websocket is not None),
            map_meta=summary,
            available_maps=list_map_summaries(),
            stage=stage_literal,  # type: ignore[arg-type]
            current_lock_title=lock_title,
            current_lock_prompt=lock_prompt,
            time_remaining_seconds=remaining,
            elapsed_seconds=elapsed,
            penalty_seconds=room.penalty_seconds,
            hints_used=list(room.hints_used),
            revealed_hints=dict(room.revealed_hints),
            unlocked_rewards=list(room.unlocked_rewards),
            lock_slots=room.lock_slots,
            seam_selections=room.seam_selections,
            my_half=half_view,
            seam_nodes=seam_views,
            shared_notes=list(room.shared_notes),
            pings=list(room.pings),
            chat=list(room.chat),
            revealed_full_map=full_reveal,
        )
