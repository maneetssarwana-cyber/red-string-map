"""Pydantic models for maps, rooms, asymmetric player views, and WebSocket events."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Side = Literal["west", "east"]
MapId = Literal["crimson_harbor", "kyoto_lanterns", "astral_meridian"]
RoomStatus = Literal["waiting_for_partner", "playing", "solved"]
Difficulty = Literal["Gentle", "Medium", "Intricate"]

LandmarkIcon = Literal[
    "lighthouse",
    "bell",
    "crane",
    "stack",
    "lantern",
    "compass",
    "teahouse",
    "torii",
    "fox",
    "bridge",
    "koi",
    "pagoda",
    "sundial",
    "astrolabe",
    "cliff",
    "star",
    "pool",
    "chime",
]

FeatureKind = Literal[
    "water",
    "coast",
    "mountain",
    "river",
    "road",
    "forest",
    "courtyard",
    "constellation",
    "island",
]


class PointLabel(BaseModel):
    """Named point on the 800x500 unified map coordinate space."""

    x: float
    y: float
    label: str


class TerrainFeature(BaseModel):
    """Vector terrain stroke or region on one half of the map."""

    kind: FeatureKind
    path: str
    fill: str | None = None
    stroke: str | None = None
    stroke_width: float = 2.0
    dashed: bool = False
    opacity: float = 1.0


class Landmark(BaseModel):
    """Interactive landmark on one player's half of the map."""

    id: str
    name: str
    x: float
    y: float
    icon: LandmarkIcon
    lore: str
    unlocks_clue_id: str | None = None


class ClueToken(BaseModel):
    """Private clue card and token belonging to one half of the map."""

    id: str
    side: Side
    title: str
    symbol: str
    badge_text: str
    riddle: str
    landmark_id: str


class SeamNode(BaseModel):
    """Candidate convergence crossing along the torn parchment seam (x=400)."""

    id: str
    y: float
    west_label: str
    west_inscription: str
    east_label: str
    east_inscription: str
    unified_name: str


class PuzzleLock(BaseModel):
    """A 2-player clue-combining lock requiring one West token and one East token."""

    stage: Literal[1, 2]
    title: str
    prompt: str
    expected_west_token_id: str
    expected_east_token_id: str
    reward_text: str
    hint_text: str


class MapDefinition(BaseModel):
    """Canonical server-only map and puzzle definition."""

    id: MapId
    order: int
    title: str
    subtitle: str
    difficulty: Difficulty
    duration_seconds: int
    theme_pastel: str
    water_tint: str
    land_tint: str
    west_start: PointLabel
    east_start: PointLabel
    west_features: list[TerrainFeature]
    east_features: list[TerrainFeature]
    west_landmarks: list[Landmark]
    east_landmarks: list[Landmark]
    west_clues: list[ClueToken]
    east_clues: list[ClueToken]
    seam_nodes: list[SeamNode]
    locks: list[PuzzleLock]
    meeting_seam_id: str
    stage3_prompt: str
    stage3_hint: str
    finale_story: str


class MapSummary(BaseModel):
    """Public metadata for selecting among available maps."""

    id: MapId
    order: int
    title: str
    subtitle: str
    difficulty: Difficulty
    duration_seconds: int
    theme_pastel: str
    water_tint: str
    land_tint: str


class SeamNodeView(BaseModel):
    """Filtered seam node sent to one player (other side hidden until solved)."""

    id: str
    y: float
    my_label: str
    my_inscription: str
    unified_name: str | None = None
    other_label: str | None = None


class HalfMapView(BaseModel):
    """Asymmetric half-map data strictly for one player."""

    side: Side
    start_point: PointLabel
    features: list[TerrainFeature]
    landmarks: list[Landmark]
    clues: list[ClueToken]
    discovered_landmark_ids: list[str]


class LockSlotState(BaseModel):
    """Current tokens slotted into the active shared lock."""

    west_token_id: str | None = None
    west_token_badge: str | None = None
    west_token_symbol: str | None = None
    east_token_id: str | None = None
    east_token_badge: str | None = None
    east_token_symbol: str | None = None
    last_feedback: str | None = None
    last_feedback_kind: Literal["info", "error", "success"] = "info"


class SeamSelectionState(BaseModel):
    """Stage 3 convergence pin choices."""

    west_seam_id: str | None = None
    east_seam_id: str | None = None
    feedback: str | None = None


class SharedNote(BaseModel):
    """A clue note shared to the center synthesis table."""

    id: str
    side: Side
    author: str
    title: str
    text: str


class MapPing(BaseModel):
    """Transient coordinate pulse on a player's half or the shared seam."""

    id: str
    side: Side
    author: str
    x: float
    y: float
    label: str
    created_at: float


class ChatMessage(BaseModel):
    """In-room message between the two strangers."""

    id: str
    side: Side | Literal["system"]
    author: str
    text: str
    timestamp: str


class FullMapReveal(BaseModel):
    """Complete map revealed to both players once the meeting point is solved."""

    west_start: PointLabel
    east_start: PointLabel
    west_features: list[TerrainFeature]
    east_features: list[TerrainFeature]
    west_landmarks: list[Landmark]
    east_landmarks: list[Landmark]
    meeting_node: SeamNode
    finale_story: str


class RoomView(BaseModel):
    """Asymmetric, per-player projection of a shared game room."""

    room_code: str
    status: RoomStatus
    my_side: Side
    my_codename: str
    partner_codename: str | None
    partner_connected: bool
    map_meta: MapSummary
    available_maps: list[MapSummary]
    stage: Literal[1, 2, 3, 4]
    current_lock_title: str
    current_lock_prompt: str
    time_remaining_seconds: int
    elapsed_seconds: int
    penalty_seconds: int
    hints_used: list[int] = Field(default_factory=list)
    revealed_hints: dict[int, str] = Field(default_factory=dict)
    unlocked_rewards: list[str] = Field(default_factory=list)
    lock_slots: LockSlotState
    seam_selections: SeamSelectionState
    my_half: HalfMapView
    seam_nodes: list[SeamNodeView]
    shared_notes: list[SharedNote] = Field(default_factory=list)
    pings: list[MapPing] = Field(default_factory=list)
    chat: list[ChatMessage] = Field(default_factory=list)
    revealed_full_map: FullMapReveal | None = None
