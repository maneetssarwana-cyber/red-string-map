import { landmarkGlyphInner } from "./icons.js";

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderFeatures(features) {
  return (features || [])
    .map((f) => {
      const stroke = f.stroke || "none";
      const fill = f.kind === "water" || f.kind === "river" ? "none" : f.fill || "none";
      const dash = f.dashed ? 'stroke-dasharray="5 5"' : "";
      const opacity = f.kind === "water" ? 0.28 : f.opacity ?? 0.85;
      const strokeColor =
        f.kind === "road" ? "#5C1B22" : stroke === "none" ? "rgba(74, 63, 51, 0.35)" : stroke;
      return `<path d="${escapeHtml(f.path)}" fill="${fill}" stroke="${strokeColor}" stroke-width="${
        f.stroke_width || 1.9
      }" ${dash} opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join("");
}

function renderLandmarks(landmarks, discoveredIds, activeLandmarkId, revealedIds, side) {
  const accent = side === "west" ? "#3E4A36" : "#741D25";
  const parchmentFill = side === "west" ? "#DCE2D3" : "#EAD9D5";

  return (landmarks || [])
    .map((lm) => {
      const isDiscovered = discoveredIds.includes(lm.id);
      const isActive = lm.id === activeLandmarkId;
      const isRevealed = revealedIds.includes(lm.id);
      const ringColor = isActive ? "#741D25" : isDiscovered ? "#535E48" : accent;
      const fillBg = isActive ? "#F2E7CF" : isDiscovered ? "#D6DED0" : parchmentFill;

      return `
        <g class="landmark-node" data-landmark-id="${escapeHtml(lm.id)}" transform="translate(${lm.x}, ${lm.y})">
          <circle cx="0" cy="0" r="24" fill="transparent" />
          <g class="landmark-inner">
            ${
              isRevealed
                ? `<circle cx="0" cy="0" r="24" fill="none" stroke="#C49B4B" stroke-width="2.2" class="vintage-reveal-ring" />`
                : ""
            }
            ${
              isActive
                ? `<circle cx="0" cy="0" r="22" fill="none" stroke="#741D25" stroke-width="1.6" stroke-dasharray="3 3" opacity="0.85" />`
                : ""
            }
            <circle cx="0" cy="0" r="16" fill="${fillBg}" stroke="${ringColor}" stroke-width="${
              isActive ? 2.3 : 1.8
            }" />
            <circle cx="0" cy="0" r="12.5" fill="none" stroke="${ringColor}" stroke-width="0.7" opacity="0.45" />
            <g fill="none" stroke="${ringColor}" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
              ${landmarkGlyphInner(lm.icon)}
            </g>
          </g>
          <rect x="-58" y="21" width="116" height="19" rx="3" fill="rgba(234, 224, 203, 0.95)" stroke="rgba(22, 19, 16, 0.35)" stroke-width="1" />
          <text x="0" y="34" text-anchor="middle" font-size="10.2" font-weight="600" fill="#161310" font-family="Figtree, sans-serif">
            ${escapeHtml(lm.name)}
          </text>
        </g>
      `;
    })
    .join("");
}

function renderStartPoint(pt, side) {
  const fill = side === "west" ? "#3E4A36" : "#741D25";
  return `
    <g transform="translate(${pt.x}, ${pt.y})">
      <circle cx="0" cy="0" r="9.5" fill="#F1EAE0" stroke="${fill}" stroke-width="2.4" />
      <circle cx="0" cy="0" r="4" fill="#741D25" />
      <rect x="-52" y="-31" width="104" height="19" rx="3" fill="${fill}" stroke="rgba(196,155,75,0.55)" stroke-width="0.9" />
      <text x="0" y="-18" text-anchor="middle" font-size="10" font-weight="600" fill="#F1EAE0" font-family="Figtree, sans-serif">
        ${escapeHtml(pt.label)}
      </text>
    </g>
  `;
}

function renderSeamNodes(state, revealedIds) {
  const isSolved = state.status === "solved";
  const mySide = state.my_side;
  const mySelection =
    mySide === "west" ? state.seam_selections.west_seam_id : state.seam_selections.east_seam_id;
  const partnerSelection =
    mySide === "west" ? state.seam_selections.east_seam_id : state.seam_selections.west_seam_id;
  const meetingId = state.revealed_full_map?.meeting_node?.id || null;

  return state.seam_nodes
    .map((sn) => {
      const isMine = sn.id === mySelection;
      const isPartner = sn.id === partnerSelection;
      const isMeeting = isSolved && sn.id === meetingId;
      const isRevealed = isMeeting || revealedIds.includes(sn.id);
      const label = isSolved ? sn.unified_name || sn.my_label : sn.my_label;
      const labelX = isMeeting ? 0 : isSolved ? 18 : mySide === "west" ? -18 : 18;
      const labelY = isMeeting ? -25.5 : 3.5;
      const anchor = isMeeting ? "middle" : isSolved ? "start" : mySide === "west" ? "end" : "start";
      const boxX = isMeeting ? -74 : isSolved ? 12 : mySide === "west" ? -138 : 12;
      const boxY = isMeeting ? -40 : -11;
      const boxW = isMeeting ? 148 : 126;

      return `
        <g class="seam-node" data-seam-id="${escapeHtml(sn.id)}" transform="translate(400, ${sn.y})">
          ${
            isRevealed
              ? `<circle cx="0" cy="0" r="24" fill="none" stroke="#C49B4B" stroke-width="2" class="vintage-reveal-ring" />`
              : ""
          }
          ${
            isMeeting
              ? `<g class="knot-pulse"><circle cx="0" cy="0" r="22" fill="rgba(116,29,37,0.28)" /></g>`
              : ""
          }
          <circle
            cx="0"
            cy="0"
            r="${isMeeting ? 11 : isMine ? 10 : 8}"
            fill="${isMeeting ? "#741D25" : isMine ? "#9E2B36" : "#EAE0CB"}"
            stroke="${isMine || isMeeting ? "#C49B4B" : "#4A3F33"}"
            stroke-width="2"
          />
          ${
            isPartner && !isSolved
              ? `<circle cx="0" cy="0" r="14" fill="none" stroke="#C49B4B" stroke-width="1.8" stroke-dasharray="3 2" />`
              : ""
          }
          <rect x="${boxX}" y="${boxY}" width="${boxW}" height="22" rx="3" fill="${
            isMeeting ? "#741D25" : isMine ? "#EBDAD9" : "rgba(234, 224, 203, 0.96)"
          }" stroke="${isMeeting ? "#C49B4B" : "rgba(22, 19, 16, 0.34)"}" stroke-width="1" />
          <text
            x="${labelX}"
            y="${labelY}"
            text-anchor="${anchor}"
            font-size="10.2"
            font-weight="600"
            fill="${isMeeting ? "#F1EAE0" : "#161310"}"
            font-family="Figtree, sans-serif"
          >
            ${escapeHtml(label)}
          </text>
        </g>
      `;
    })
    .join("");
}

export function renderPingsMarkup(pings) {
  return (pings || [])
    .map((p) => {
      const color = p.side === "west" ? "#535E48" : "#741D25";
      return `
        <g transform="translate(${p.x}, ${p.y})" pointer-events="none">
          <circle cx="0" cy="0" r="12" fill="none" stroke="${color}" stroke-width="2" class="ping-ripple" />
          <circle cx="0" cy="0" r="4" fill="${color}" />
        </g>
      `;
    })
    .join("");
}

function renderRedThread(fullMap) {
  const ws = fullMap.west_start;
  const es = fullMap.east_start;
  const mn = fullMap.meeting_node;

  const leftCurve = `M ${ws.x} ${ws.y} C ${ws.x + 120} ${ws.y - 45}, 290 ${mn.y + 35}, 400 ${mn.y}`;
  const rightCurve = `M ${es.x} ${es.y} C ${es.x - 120} ${es.y + 40}, 510 ${mn.y - 35}, 400 ${mn.y}`;

  return `
    <g pointer-events="none">
      <path d="${leftCurve}" fill="none" stroke="rgba(196,155,75,0.45)" stroke-width="9" stroke-linecap="round" class="red-thread-path" />
      <path d="${rightCurve}" fill="none" stroke="rgba(196,155,75,0.45)" stroke-width="9" stroke-linecap="round" class="red-thread-path" />
      <path d="${leftCurve}" fill="none" stroke="#741D25" stroke-width="3.8" stroke-linecap="round" class="red-thread-path" />
      <path d="${rightCurve}" fill="none" stroke="#741D25" stroke-width="3.8" stroke-linecap="round" class="red-thread-path" />
      <g transform="translate(400, ${mn.y})">
        <g class="knot-pulse">
          <circle cx="0" cy="0" r="16" fill="none" stroke="#C49B4B" stroke-width="2" stroke-dasharray="4 3" />
          <path d="M-8 -4 C-3 -10, 3 10, 8 4 M-8 4 C-3 10, 3 -10, 8 -4" fill="none" stroke="#741D25" stroke-width="2.4" stroke-linecap="round" />
        </g>
      </g>
    </g>
  `;
}

function renderCartographicFrame(viewWidth, offsetX, mapTitle, order) {
  const ticks = [];
  for (let x = offsetX + 20; x < offsetX + viewWidth - 10; x += 40) {
    ticks.push(`<line x1="${x}" y1="6" x2="${x}" y2="12" stroke="rgba(196,155,75,0.48)" stroke-width="1" />`);
    ticks.push(`<line x1="${x}" y1="488" x2="${x}" y2="494" stroke="rgba(196,155,75,0.48)" stroke-width="1" />`);
  }
  return `
    <g pointer-events="none">
      ${ticks.join("")}
      <g transform="translate(${offsetX + 16}, 16)">
        <rect x="0" y="0" width="218" height="24" rx="3" fill="rgba(15, 14, 13, 0.9)" stroke="rgba(196,155,75,0.5)" stroke-width="1" />
        <text x="10" y="15.5" font-size="10" font-weight="500" fill="#E0BB71" font-family="JetBrains Mono, monospace">
          FOLIO 0${order} · ${escapeHtml(mapTitle.toUpperCase())}
        </text>
      </g>
    </g>
  `;
}

export function renderMapSvg(state, activeLandmarkId, revealedIds = []) {
  const isSolved = state.status === "solved" && state.revealed_full_map;
  const side = state.my_side;

  const viewBox = isSolved
    ? "0 0 800 500"
    : side === "west"
      ? "0 0 438 500"
      : "362 0 438 500";

  const mapTintOverlay =
    state.map_meta.id === "kyoto_lanterns"
      ? "rgba(83, 94, 72, 0.14)"
      : state.map_meta.id === "astral_meridian"
        ? "rgba(42, 46, 54, 0.14)"
        : "rgba(150, 118, 72, 0.08)";

  let parchmentLayer = "";
  let featuresMarkup = "";
  let landmarksMarkup = "";
  let startsMarkup = "";

  if (isSolved) {
    const full = state.revealed_full_map;
    parchmentLayer = `
      <image href="/static/assets/map_west_parchment.webp" x="14" y="14" width="398" height="472" preserveAspectRatio="none" />
      <image href="/static/assets/map_east_parchment.webp" x="394" y="14" width="392" height="472" preserveAspectRatio="none" />
      <rect x="14" y="14" width="772" height="472" fill="${mapTintOverlay}" pointer-events="none" />
    `;
    featuresMarkup = renderFeatures(full.west_features) + renderFeatures(full.east_features);
    landmarksMarkup =
      renderLandmarks(full.west_landmarks, state.my_half.discovered_landmark_ids, activeLandmarkId, revealedIds, "west") +
      renderLandmarks(full.east_landmarks, state.my_half.discovered_landmark_ids, activeLandmarkId, revealedIds, "east");
    startsMarkup = renderStartPoint(full.west_start, "west") + renderStartPoint(full.east_start, "east");
  } else if (side === "west") {
    parchmentLayer = `
      <image href="/static/assets/map_west_parchment.webp" x="12" y="14" width="406" height="472" preserveAspectRatio="none" />
      <rect x="12" y="14" width="406" height="472" fill="${mapTintOverlay}" pointer-events="none" />
    `;
    featuresMarkup = renderFeatures(state.my_half.features);
    landmarksMarkup = renderLandmarks(
      state.my_half.landmarks,
      state.my_half.discovered_landmark_ids,
      activeLandmarkId,
      revealedIds,
      "west"
    );
    startsMarkup = renderStartPoint(state.my_half.start_point, "west");
  } else {
    parchmentLayer = `
      <image href="/static/assets/map_east_parchment.webp" x="382" y="14" width="406" height="472" preserveAspectRatio="none" />
      <rect x="382" y="14" width="406" height="472" fill="${mapTintOverlay}" pointer-events="none" />
    `;
    featuresMarkup = renderFeatures(state.my_half.features);
    landmarksMarkup = renderLandmarks(
      state.my_half.landmarks,
      state.my_half.discovered_landmark_ids,
      activeLandmarkId,
      revealedIds,
      "east"
    );
    startsMarkup = renderStartPoint(state.my_half.start_point, "east");
  }

  const seamLine = isSolved
    ? `<line x1="400" y1="14" x2="400" y2="486" stroke="rgba(196, 155, 75, 0.42)" stroke-width="1.6" stroke-dasharray="6 6" />`
    : "";

  const frameMarkup = isSolved
    ? renderCartographicFrame(800, 0, state.map_meta.title, state.map_meta.order)
    : renderCartographicFrame(438, side === "west" ? 0 : 362, state.map_meta.title, state.map_meta.order);

  return `
    <svg id="map-svg" class="map-svg" viewBox="${viewBox}" role="img" aria-label="Antique cartography map">
      ${parchmentLayer}
      <g opacity="0.22" pointer-events="none">
        <line x1="0" y1="125" x2="800" y2="125" stroke="#4A3F33" stroke-width="0.7" stroke-dasharray="2 7" />
        <line x1="0" y1="250" x2="800" y2="250" stroke="#4A3F33" stroke-width="0.7" stroke-dasharray="2 7" />
        <line x1="0" y1="375" x2="800" y2="375" stroke="#4A3F33" stroke-width="0.7" stroke-dasharray="2 7" />
      </g>
      ${featuresMarkup}
      ${seamLine}
      ${frameMarkup}
      ${startsMarkup}
      ${landmarksMarkup}
      ${isSolved ? renderRedThread(state.revealed_full_map) : ""}
      ${renderSeamNodes(state, revealedIds)}
      <g id="map-pings-layer">${renderPingsMarkup(state.pings)}</g>
    </svg>
  `;
}
