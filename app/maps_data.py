"""Handcrafted asymmetric map definitions for PS 03 (Two Halves of a Map)."""

from __future__ import annotations

from app.models import (
    ClueToken,
    Landmark,
    MapDefinition,
    MapId,
    MapSummary,
    PointLabel,
    PuzzleLock,
    SeamNode,
    TerrainFeature,
)

MAPS: dict[MapId, MapDefinition] = {
    "crimson_harbor": MapDefinition(
        id="crimson_harbor",
        order=1,
        title="The Crimson Harbor",
        subtitle="Two tide-charts torn down the breakwater—pair bells with tides to meet.",
        difficulty="Gentle",
        duration_seconds=240,
        theme_pastel="#F6DFE1",
        water_tint="#DCE6F3",
        land_tint="#F4EAD9",
        west_start=PointLabel(x=72, y=240, label="Saltwind Pier"),
        east_start=PointLabel(x=708, y=340, label="Watchtower Point"),
        west_features=[
            TerrainFeature(
                kind="water",
                path="M 210 0 L 408 0 L 408 500 L 185 500 Q 250 380 230 265 Q 210 150 210 0 Z",
                fill="#DCE6F3",
                stroke="none",
                opacity=0.85,
            ),
            TerrainFeature(
                kind="coast",
                path="M 210 0 Q 210 150 230 265 Q 250 380 185 500",
                stroke="#8A7668",
                stroke_width=2.2,
            ),
            TerrainFeature(
                kind="mountain",
                path="M 45 95 L 78 58 L 110 95 M 82 95 L 106 68 L 132 95",
                stroke="#7E6B5D",
                stroke_width=2.0,
            ),
            TerrainFeature(
                kind="road",
                path="M 72 240 Q 150 245 225 250 Q 305 235 398 215",
                stroke="#9C6B4E",
                stroke_width=2.0,
                dashed=True,
            ),
            TerrainFeature(
                kind="river",
                path="M 285 110 Q 315 115 340 105 M 295 335 Q 330 342 360 330",
                stroke="#7B97B8",
                stroke_width=1.6,
            ),
        ],
        east_features=[
            TerrainFeature(
                kind="water",
                path="M 392 0 L 605 0 Q 570 140 595 265 Q 615 385 565 500 L 392 500 Z",
                fill="#DCE6F3",
                stroke="none",
                opacity=0.85,
            ),
            TerrainFeature(
                kind="coast",
                path="M 605 0 Q 570 140 595 265 Q 615 385 565 500",
                stroke="#8A7668",
                stroke_width=2.2,
            ),
            TerrainFeature(
                kind="island",
                path="M 455 155 Q 485 135 512 162 Q 492 188 455 155 Z",
                fill="#E8DEC8",
                stroke="#8A7668",
                stroke_width=1.6,
            ),
            TerrainFeature(
                kind="road",
                path="M 708 340 Q 625 295 555 235 Q 480 222 402 215",
                stroke="#9C6B4E",
                stroke_width=2.0,
                dashed=True,
            ),
            TerrainFeature(
                kind="river",
                path="M 445 275 Q 475 282 502 272 M 462 395 Q 495 402 522 392",
                stroke="#7B97B8",
                stroke_width=1.6,
            ),
        ],
        west_landmarks=[
            Landmark(
                id="w_lighthouse",
                name="Ochre Lighthouse",
                x=130,
                y=108,
                icon="lighthouse",
                lore="Warm salt air clings to the brass beacon. Three bell echoes linger.",
                unlocks_clue_id="wc_1",
            ),
            Landmark(
                id="w_bell",
                name="Tide Bell Pavilion",
                x=225,
                y=250,
                icon="bell",
                lore="A weathered cedar roof shelters a bronze bell etched with anchors.",
                unlocks_clue_id="wc_2",
            ),
            Landmark(
                id="w_crane",
                name="Old Timber Crane",
                x=160,
                y=385,
                icon="crane",
                lore="Used by harbor merchants to hoist crates at low tide.",
                unlocks_clue_id="wc_3",
            ),
        ],
        east_landmarks=[
            Landmark(
                id="e_stack",
                name="Twin Sea Stacks",
                x=645,
                y=130,
                icon="stack",
                lore="Limestone pillars carved by the fourth ebb tide.",
                unlocks_clue_id="ec_1",
            ),
            Landmark(
                id="e_lantern",
                name="Blue Harbor Lantern",
                x=618,
                y=222,
                icon="lantern",
                lore="A cobalt-glass signal lantern overlooking the eastern cove.",
                unlocks_clue_id="ec_2",
            ),
            Landmark(
                id="e_compass",
                name="Sunken Compass Rose",
                x=610,
                y=415,
                icon="compass",
                lore="Inlaid marble compass points etched into the watchtower terrace.",
                unlocks_clue_id="ec_3",
            ),
        ],
        west_clues=[
            ClueToken(
                id="wc_1",
                side="west",
                title="Three Brass Bells",
                symbol="bell",
                badge_text="Bell III",
                riddle=(
                    "The harbor keeper rang the fog bell three times at low tide. "
                    "Only a crossing marked with an ODD western stone numeral answers the chime."
                ),
                landmark_id="w_lighthouse",
            ),
            ClueToken(
                id="wc_2",
                side="west",
                title="Red Anchor Knot",
                symbol="anchor",
                badge_text="Anchor Knot",
                riddle=(
                    "Carved beneath the bronze bell: 'When the lantern shines blue across the "
                    "cove, tie the anchor knot where Twin Pines meet the arch.'"
                ),
                landmark_id="w_bell",
            ),
            ClueToken(
                id="wc_3",
                side="west",
                title="Northward Drift",
                symbol="compass",
                badge_text="North Drift",
                riddle=(
                    "Harbor current log: 'Skip the outer rocks—the safe meeting arch lies in "
                    "the middle channel.'"
                ),
                landmark_id="w_crane",
            ),
        ],
        east_clues=[
            ClueToken(
                id="ec_1",
                side="east",
                title="Tide Gate IV",
                symbol="wave",
                badge_text="Tide IV",
                riddle=(
                    "Engraved on the sea stack: 'Answer the Three Bells not at sunset, "
                    "but on the Fourth Ebb Tide marker.'"
                ),
                landmark_id="e_stack",
            ),
            ClueToken(
                id="ec_2",
                side="east",
                title="Blue Glass Signal",
                symbol="lantern",
                badge_text="Blue Signal",
                riddle=(
                    "Keeper's log: 'Lit the cobalt lantern tonight—whoever holds the Red Anchor "
                    "Knot should meet at the stone arch bearing the White Heron crest.'"
                ),
                landmark_id="e_lantern",
            ),
            ClueToken(
                id="ec_3",
                side="east",
                title="Cove Crest Note",
                symbol="compass",
                badge_text="Heron Note",
                riddle=(
                    "Watchtower margin note: 'Two eastern piers carry the White Heron crest—check "
                    "your partner's stone numerals to separate true from decoy.'"
                ),
                landmark_id="e_compass",
            ),
        ],
        seam_nodes=[
            SeamNode(
                id="seam_1",
                y=105,
                west_label="Stone Marker I",
                west_inscription="Outer North Breakwater — numeral I (closed in storm).",
                east_label="Crest: Sea Gull",
                east_inscription="Eastern plaque reads: 'Gull Berth'.",
                unified_name="North Gull Breakwater",
            ),
            SeamNode(
                id="seam_2",
                y=215,
                west_label="Stone Marker III",
                west_inscription="Twin Pines Pier — odd stone numeral III.",
                east_label="Crest: White Heron",
                east_inscription="Eastern plaque reads: 'Heron Stone Arch'.",
                unified_name="Heron & Pine Arch",
            ),
            SeamNode(
                id="seam_3",
                y=320,
                west_label="Stone Marker II",
                west_inscription="Copper Mooring — even stone numeral II.",
                east_label="Crest: White Heron",
                east_inscription="Eastern plaque reads: 'Lower Heron Steps'.",
                unified_name="Lower Copper Steps",
            ),
            SeamNode(
                id="seam_4",
                y=415,
                west_label="Stone Marker V",
                west_inscription="Outer South Reef — numeral V.",
                east_label="Crest: Brass Lantern",
                east_inscription="Eastern plaque reads: 'South Reef Beacon'.",
                unified_name="South Lantern Reef",
            ),
        ],
        locks=[
            PuzzleLock(
                stage=1,
                title="Lock I · Align the Harbor Signal",
                prompt="Combine West's fog bell clue with East's matching tide marker.",
                expected_west_token_id="wc_1",
                expected_east_token_id="ec_1",
                reward_text=(
                    "Signal Decoded: Both halves point away from the outer breakwaters "
                    "and into the middle cove."
                ),
                hint_text="Pair 'Bell III' (Ochre Lighthouse) with 'Tide IV' (Twin Sea Stacks).",
            ),
            PuzzleLock(
                stage=2,
                title="Lock II · Pair the Lantern Cipher",
                prompt="Match the West knot carving with the East lantern transmission.",
                expected_west_token_id="wc_2",
                expected_east_token_id="ec_2",
                reward_text=(
                    "Cipher Unlocked: Meet at the middle-cove crossing that has an ODD western "
                    "stone numeral AND the WHITE HERON crest on the east plaque."
                ),
                hint_text=(
                    "Pair 'Anchor Knot' (Tide Bell Pavilion) with 'Blue Signal' (Blue Lantern)."
                ),
            ),
        ],
        meeting_seam_id="seam_2",
        stage3_prompt=(
            "Compare your seam inscriptions! Both travelers must lock onto the one crossing "
            "that satisfies BOTH West's odd numeral and East's White Heron crest."
        ),
        stage3_hint=(
            "Stone Marker III (Twin Pines Pier) on the West aligns with White Heron Arch "
            "at the second crossing from the top."
        ),
        finale_story=(
            "At the Heron & Pine Arch, the cobalt harbor signal answers the third bronze bell—"
            "the torn tide charts mend along a single crimson knot."
        ),
    ),
    "kyoto_lanterns": MapDefinition(
        id="kyoto_lanterns",
        order=2,
        title="Lanterns of Kyoto",
        subtitle="A twilight river festival—match tea seals, fox shrines, and lantern bridges.",
        difficulty="Medium",
        duration_seconds=300,
        theme_pastel="#DCEAD7",
        water_tint="#DCE6F3",
        land_tint="#F7F1E3",
        west_start=PointLabel(x=85, y=275, label="Cedar Moss Gate"),
        east_start=PointLabel(x=705, y=130, label="Paper Lantern Alley"),
        west_features=[
            TerrainFeature(
                kind="river",
                path="M 335 0 Q 375 130 355 255 Q 340 375 370 500 L 408 500 L 408 0 Z",
                fill="#DCE6F3",
                stroke="none",
                opacity=0.88,
            ),
            TerrainFeature(
                kind="coast",
                path="M 335 0 Q 375 130 355 255 Q 340 375 370 500",
                stroke="#6C849E",
                stroke_width=2.0,
            ),
            TerrainFeature(
                kind="forest",
                path="M 65 245 Q 115 215 160 250 Q 130 295 65 245 Z M 130 330 Q 175 305 220 345",
                fill="#DCEAD7",
                stroke="#5E7E5F",
                stroke_width=1.6,
            ),
            TerrainFeature(
                kind="road",
                path="M 95 360 Q 185 320 265 225 Q 320 270 398 315",
                stroke="#9E7458",
                stroke_width=2.0,
                dashed=True,
            ),
        ],
        east_features=[
            TerrainFeature(
                kind="river",
                path="M 392 0 L 435 0 Q 418 145 438 265 Q 452 380 422 500 L 392 500 Z",
                fill="#DCE6F3",
                stroke="none",
                opacity=0.88,
            ),
            TerrainFeature(
                kind="coast",
                path="M 435 0 Q 418 145 438 265 Q 452 380 422 500",
                stroke="#6C849E",
                stroke_width=2.0,
            ),
            TerrainFeature(
                kind="courtyard",
                path="M 535 125 L 625 125 L 625 205 L 535 205 Z",
                fill="#F6DFE1",
                stroke="#B5505B",
                stroke_width=1.5,
                opacity=0.65,
            ),
            TerrainFeature(
                kind="road",
                path="M 705 130 Q 625 205 655 290 Q 545 315 402 315",
                stroke="#9E7458",
                stroke_width=2.0,
                dashed=True,
            ),
        ],
        west_landmarks=[
            Landmark(
                id="w_teahouse",
                name="Mist Teahouse",
                x=140,
                y=145,
                icon="teahouse",
                lore="Steam rises from cedar trays stamped with a round matcha seal.",
                unlocks_clue_id="wc_1",
            ),
            Landmark(
                id="w_fox",
                name="Stone Fox Shrine",
                x=265,
                y=225,
                icon="fox",
                lore="A mossy kitsune statue wearing a braided scarlet collar.",
                unlocks_clue_id="wc_2",
            ),
            Landmark(
                id="w_pagoda",
                name="West Bamboo Grove",
                x=205,
                y=390,
                icon="pagoda",
                lore="Wind chimes sway softly beside a three-tier wooden pagoda.",
                unlocks_clue_id="wc_3",
            ),
        ],
        east_landmarks=[
            Landmark(
                id="e_torii",
                name="Riverbank Torii",
                x=575,
                y=165,
                icon="torii",
                lore="Vermilion gates frame the lantern parade along the eastern shore.",
                unlocks_clue_id="ec_1",
            ),
            Landmark(
                id="e_lantern",
                name="Festival Drum Tower",
                x=655,
                y=290,
                icon="lantern",
                lore="Deep taiko rhythms mark each bridge along the river.",
                unlocks_clue_id="ec_2",
            ),
            Landmark(
                id="e_koi",
                name="Silent Koi Pond",
                x=540,
                y=395,
                icon="koi",
                lore="Paper boats carry wishes across still evening water.",
                unlocks_clue_id="ec_3",
            ),
        ],
        west_clues=[
            ClueToken(
                id="wc_1",
                side="west",
                title="Matcha Wax Seal",
                symbol="tea",
                badge_text="Tea Seal",
                riddle=(
                    "Inside the lacquer teacup lid: 'The first festival lock opens when "
                    "the Matcha Seal joins the Vermilion Paper Crest.'"
                ),
                landmark_id="w_teahouse",
            ),
            ClueToken(
                id="wc_2",
                side="west",
                title="Fox Collar Chime",
                symbol="fox",
                badge_text="Fox Chime",
                riddle=(
                    "Carved at the fox's pedestal: 'Pair this chime with the Festival Drum—"
                    "the true bridge rests beneath a crimson MAPLE canopy on the west bank.'"
                ),
                landmark_id="w_fox",
            ),
            ClueToken(
                id="wc_3",
                side="west",
                title="Bamboo Canopy Note",
                symbol="leaf",
                badge_text="Bamboo Note",
                riddle=(
                    "A monk's margin note: 'Two bridges share maple leaves on our bank—ask "
                    "East which lanterns burn without a banner.'"
                ),
                landmark_id="w_pagoda",
            ),
        ],
        east_clues=[
            ClueToken(
                id="ec_1",
                side="east",
                title="Vermilion Paper Crest",
                symbol="torii",
                badge_text="Paper Crest",
                riddle=(
                    "Tied to the torii beam: 'Seek the traveler carrying the Matcha Seal "
                    "to open the river festival's first gate.'"
                ),
                landmark_id="e_torii",
            ),
            ClueToken(
                id="ec_2",
                side="east",
                title="Taiko Drum Riddle",
                symbol="lantern",
                badge_text="Drum Beat",
                riddle=(
                    "Drum tower inscription: 'Only the bridge lit by THREE GOLD LANTERNS "
                    "with NO red banner leads to the meeting place.'"
                ),
                landmark_id="e_lantern",
            ),
            ClueToken(
                id="ec_3",
                side="east",
                title="Koi Pond Wish",
                symbol="wave",
                badge_text="Lotus Fold",
                riddle=(
                    "Written on a floating lotus: 'Any bridge draped with a red festival "
                    "banner on the east bank is reserved for parade floats, not strangers.'"
                ),
                landmark_id="e_koi",
            ),
        ],
        seam_nodes=[
            SeamNode(
                id="seam_1",
                y=110,
                west_label="Pine Canopy",
                west_inscription="Tall evergreen pines shade this timber footbridge.",
                east_label="3 Gold Lanterns",
                east_inscription="Three warm gold lanterns hang neatly, no banner.",
                unified_name="North Pine Footbridge",
            ),
            SeamNode(
                id="seam_2",
                y=215,
                west_label="Maple Canopy",
                west_inscription="Crimson maple boughs arch over the stone steps.",
                east_label="2 Gold + Red Banner",
                east_inscription="Two gold lanterns beneath a long red parade banner.",
                unified_name="Parade Maple Bridge",
            ),
            SeamNode(
                id="seam_3",
                y=315,
                west_label="Maple Canopy",
                west_inscription="Autumn maple leaves drift across the quiet stone arch.",
                east_label="3 Gold Lanterns",
                east_inscription="Three glowing gold lanterns, peaceful empty railing.",
                unified_name="Moonlit Maple Bridge",
            ),
            SeamNode(
                id="seam_4",
                y=415,
                west_label="Willow Canopy",
                west_inscription="Weeping willows sweep the river surface.",
                east_label="1 Blue Lantern",
                east_inscription="A lone blue lantern swings above the ferry dock.",
                unified_name="Willow Ferry Dock",
            ),
        ],
        locks=[
            PuzzleLock(
                stage=1,
                title="Lock I · Unseal the River Scroll",
                prompt="Combine the West teahouse seal with the East torii paper crest.",
                expected_west_token_id="wc_1",
                expected_east_token_id="ec_1",
                reward_text=(
                    "Scroll Unsealed: Both halves confirm the crossing lies in the upper "
                    "or middle river reaches—not the willow ferry."
                ),
                hint_text="Pair 'Tea Seal' (Mist Teahouse) with 'Paper Crest' (Riverbank Torii).",
            ),
            PuzzleLock(
                stage=2,
                title="Lock II · Harmonize the Festival Rhythm",
                prompt="Pair the West shrine chime with the East drum tower rhythm.",
                expected_west_token_id="wc_2",
                expected_east_token_id="ec_2",
                reward_text=(
                    "Rhythm Paired: Meet at the bridge with a MAPLE CANOPY on the West bank "
                    "and THREE GOLD LANTERNS (no red banner) on the East bank."
                ),
                hint_text="Pair 'Fox Chime' (Stone Fox Shrine) with 'Drum Beat' (Drum Tower).",
            ),
        ],
        meeting_seam_id="seam_3",
        stage3_prompt=(
            "Cross-check every bridge along the river seam! Lock onto the bridge with "
            "West's Maple Canopy AND East's Three Gold Lanterns."
        ),
        stage3_hint=(
            "The third crossing from the top pairs West's Maple Canopy with East's Three Gold "
            "Lanterns (Moonlit Maple Bridge)."
        ),
        finale_story=(
            "Under drifting maple leaves and three golden lanterns, two festival paths "
            "entwine across the Moonlit Maple Bridge."
        ),
    ),
    "astral_meridian": MapDefinition(
        id="astral_meridian",
        order=3,
        title="The Astral Meridian",
        subtitle="An ancient plateau observatory—align solar arcs and twin constellations.",
        difficulty="Intricate",
        duration_seconds=360,
        theme_pastel="#F9E8CC",
        water_tint="#DDE5F4",
        land_tint="#F7F0E2",
        west_start=PointLabel(x=105, y=130, label="Bronze Sundial"),
        east_start=PointLabel(x=695, y=385, label="Mirror Star Pool"),
        west_features=[
            TerrainFeature(
                kind="constellation",
                path="M 75 75 L 145 200 L 260 120 L 345 190",
                stroke="#A8722A",
                stroke_width=1.4,
                dashed=True,
                opacity=0.7,
            ),
            TerrainFeature(
                kind="mountain",
                path="M 55 315 L 115 245 L 170 315 M 145 315 L 200 260 L 250 315",
                stroke="#7C6A5B",
                stroke_width=2.0,
            ),
            TerrainFeature(
                kind="road",
                path="M 105 130 Q 195 235 280 285 Q 345 305 398 315",
                stroke="#8E6748",
                stroke_width=2.0,
                dashed=True,
            ),
        ],
        east_features=[
            TerrainFeature(
                kind="constellation",
                path="M 610 145 L 545 275 L 650 320 L 695 385",
                stroke="#4E6B8F",
                stroke_width=1.4,
                dashed=True,
                opacity=0.7,
            ),
            TerrainFeature(
                kind="water",
                path="M 505 245 Q 550 220 595 255 Q 585 310 520 305 Q 485 280 505 245 Z",
                fill="#DDE5F4",
                stroke="#647D9E",
                stroke_width=1.6,
            ),
            TerrainFeature(
                kind="road",
                path="M 695 385 Q 595 350 545 275 Q 475 295 402 315",
                stroke="#8E6748",
                stroke_width=2.0,
                dashed=True,
            ),
        ],
        west_landmarks=[
            Landmark(
                id="w_sundial",
                name="Gilded Sundial",
                x=145,
                y=200,
                icon="sundial",
                lore="Its bronze shadow stops cleanly at the 60-degree meridian notch.",
                unlocks_clue_id="wc_1",
            ),
            Landmark(
                id="w_astrolabe",
                name="Brass Astrolabe",
                x=260,
                y=120,
                icon="astrolabe",
                lore="A sighting needle fixed firmly onto Polaris.",
                unlocks_clue_id="wc_2",
            ),
            Landmark(
                id="w_cliff",
                name="Crescent Ridge",
                x=210,
                y=365,
                icon="cliff",
                lore="Weather-worn steps chiseled with degree markings.",
                unlocks_clue_id="wc_3",
            ),
        ],
        east_landmarks=[
            Landmark(
                id="e_star",
                name="Constellation Dome",
                x=610,
                y=145,
                icon="star",
                lore="A painted ceiling tracking lunar phases across the eastern ridge.",
                unlocks_clue_id="ec_1",
            ),
            Landmark(
                id="e_pool",
                name="Silver Mirror Pool",
                x=545,
                y=275,
                icon="pool",
                lore="Reflects starlight onto a submerged crystal prism.",
                unlocks_clue_id="ec_2",
            ),
            Landmark(
                id="e_chime",
                name="Celestial Wind Chime",
                x=675,
                y=235,
                icon="chime",
                lore="Seven brass tubes tuned to the equinox wind.",
                unlocks_clue_id="ec_3",
            ),
        ],
        west_clues=[
            ClueToken(
                id="wc_1",
                side="west",
                title="Solar Arc 60°",
                symbol="sundial",
                badge_text="Arc 60°",
                riddle=(
                    "Engraved on the gnomon: 'The Solar Arc pairs only with its nocturnal twin, "
                    "the Lunar Phase.'"
                ),
                landmark_id="w_sundial",
            ),
            ClueToken(
                id="wc_2",
                side="west",
                title="Polaris Sighting Needle",
                symbol="star",
                badge_text="Polaris Pin",
                riddle=(
                    "Astrolabe ring: 'Join Polaris Pin with the Mirror Prism to reveal the "
                    "celestial cipher. True gates carry an EVEN degree on the west dial.'"
                ),
                landmark_id="w_astrolabe",
            ),
            ClueToken(
                id="wc_3",
                side="west",
                title="Sandstone Margin",
                symbol="compass",
                badge_text="Even Dial",
                riddle=(
                    "Carved in sandstone: 'Ignore the southern cliff drop at 88°—the true "
                    "meeting gate lies among the central three star-gates.'"
                ),
                landmark_id="w_cliff",
            ),
        ],
        east_clues=[
            ClueToken(
                id="ec_1",
                side="east",
                title="Lunar Phase Ledger",
                symbol="moon",
                badge_text="Lunar Phase",
                riddle=(
                    "Dome ledger: 'Pair the Lunar Phase with the Solar Arc to unlock the "
                    "observatory's second ring.'"
                ),
                landmark_id="e_star",
            ),
            ClueToken(
                id="ec_2",
                side="east",
                title="Mirror Prism Refraction",
                symbol="prism",
                badge_text="Mirror Prism",
                riddle=(
                    "Pool inscription: 'Pair Mirror Prism with Polaris Pin—only the gate carved "
                    "with the TWIN CRANES constellation (never a Crescent Moon) is true.'"
                ),
                landmark_id="e_pool",
            ),
            ClueToken(
                id="ec_3",
                side="east",
                title="Equinox Chime Note",
                symbol="chime",
                badge_text="No Crescent",
                riddle=(
                    "Chime tag: 'Any east plaque displaying a Crescent Moon is a decoy built "
                    "for solstice watchers.'"
                ),
                landmark_id="e_chime",
            ),
        ],
        seam_nodes=[
            SeamNode(
                id="seam_1",
                y=115,
                west_label="Meridian 14°",
                west_inscription="West dial reads 14° (Even) — Old Stone Gate.",
                east_label="Crescent Moon",
                east_inscription="East plaque: Crescent Moon & Silver Owl.",
                unified_name="Owl Crescent Gate",
            ),
            SeamNode(
                id="seam_2",
                y=215,
                west_label="Meridian 27°",
                west_inscription="West dial reads 27° (Odd) — Sunlit Arch.",
                east_label="Twin Cranes",
                east_inscription="East plaque: Twin Cranes Constellation.",
                unified_name="Sunlit Crane Arch",
            ),
            SeamNode(
                id="seam_3",
                y=315,
                west_label="Meridian 42°",
                west_inscription="West dial reads 42° (Even) — Meridian Terrace.",
                east_label="Twin Cranes",
                east_inscription="East plaque: Twin Cranes Constellation (no moon).",
                unified_name="Meridian of Twin Cranes",
            ),
            SeamNode(
                id="seam_4",
                y=410,
                west_label="Meridian 88°",
                west_inscription="West dial reads 88° (Even) — South Cliff Drop.",
                east_label="Broken Compass",
                east_inscription="East plaque: Broken Compass & Crescent.",
                unified_name="South Observatory Drop",
            ),
        ],
        locks=[
            PuzzleLock(
                stage=1,
                title="Lock I · Align Solar & Lunar Rings",
                prompt="Combine West's Solar Arc measurement with East's Lunar Phase ledger.",
                expected_west_token_id="wc_1",
                expected_east_token_id="ec_1",
                reward_text=(
                    "First Ring Aligned: The true meridian gate carries an EVEN degree on the "
                    "west dial and sits above the south drop."
                ),
                hint_text=(
                    "Pair 'Arc 60°' (Gilded Sundial) with 'Lunar Phase' (Constellation Dome)."
                ),
            ),
            PuzzleLock(
                stage=2,
                title="Lock II · Focus the Meridian Prism",
                prompt="Pair the West astrolabe needle with the East mirror prism.",
                expected_west_token_id="wc_2",
                expected_east_token_id="ec_2",
                reward_text=(
                    "Prism Focused: Meet at the gate with an EVEN west degree AND the TWIN CRANES "
                    "constellation (no Crescent Moon) on the east plaque."
                ),
                hint_text="Pair 'Polaris Pin' (Brass Astrolabe) with 'Mirror Prism' (Mirror Pool).",
            ),
        ],
        meeting_seam_id="seam_3",
        stage3_prompt=(
            "Synthesize your readings along the meridian seam! Lock onto the gate that has "
            "an EVEN west degree AND the Twin Cranes east plaque."
        ),
        stage3_hint=(
            "Meridian 42° (Even) on the West meets Twin Cranes (no moon) at the third gate "
            "from the top."
        ),
        finale_story=(
            "Daylight sundial and midnight star-pool converge at Meridian 42°—the Twin Cranes "
            "bind two distant skies with a single crimson thread."
        ),
    ),
}


def get_map(map_id: MapId) -> MapDefinition:
    """Return canonical map definition by id."""
    return MAPS[map_id]


def list_map_summaries() -> list[MapSummary]:
    """Return ordered list of public map summaries."""
    ordered = sorted(MAPS.values(), key=lambda m: m.order)
    return [
        MapSummary(
            id=m.id,
            order=m.order,
            title=m.title,
            subtitle=m.subtitle,
            difficulty=m.difficulty,
            duration_seconds=m.duration_seconds,
            theme_pastel=m.theme_pastel,
            water_tint=m.water_tint,
            land_tint=m.land_tint,
        )
        for m in ordered
    ]
