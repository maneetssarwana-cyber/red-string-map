import { iconSvg } from "./icons.js";
import { renderMapSvg, renderPingsMarkup } from "./mapRenderer.js";
import { playThreadMatchSequence } from "./threadMatch.js";

const appEl = document.getElementById("app");

function getOrCreateClientId() {
  let cid = localStorage.getItem("rst_client_id");
  if (!cid) {
    cid =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("rst_client_id", cid);
  }
  return cid;
}

const state = {
  screen: "lobby", // "lobby" | "room"
  maps: [],
  selectedMapId: "crimson_harbor",
  codenameInput: "",
  joinCodeInput: "",
  allowSelfMatch: false,
  clientId: getOrCreateClientId(),
  lobbyStatus: null,
  matchingWs: null,
  creds: null,
  roomWs: null,
  roomView: null,
  activeLandmarkId: null,
  revealedHighlightIds: [],
  lastKnownStage: null,
  lastKnownMapId: null,
  lastMapRenderKey: null,
  copiedNotice: false,
  chatDraft: "",
};

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatTimer(seconds) {
  if (seconds < 0) {
    const abs = Math.abs(seconds);
    const m = String(Math.floor(abs / 60)).padStart(2, "0");
    const s = String(abs % 60).padStart(2, "0");
    return `+${m}:${s} OT`;
  }
  const m = String(Math.floor(seconds / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function wsUrl(path) {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}`;
}

function saveCreds(creds) {
  state.creds = creds;
  sessionStorage.setItem("rst_creds", JSON.stringify(creds));
  const url = new URL(window.location.href);
  url.searchParams.set("room", creds.room_code);
  window.history.replaceState({}, "", url.toString());
}

function clearCreds() {
  state.creds = null;
  state.roomView = null;
  state.lastKnownStage = null;
  state.lastKnownMapId = null;
  state.revealedHighlightIds = [];
  if (state.roomWs) {
    state.roomWs.close();
    state.roomWs = null;
  }
  sessionStorage.removeItem("rst_creds");
  const url = new URL(window.location.href);
  url.searchParams.delete("room");
  window.history.replaceState({}, "", url.toString());
}

async function fetchMaps() {
  const res = await fetch("/api/maps");
  if (res.ok) {
    state.maps = await res.json();
    render();
  }
}

function triggerMatchAnimationForTransition(prevStage, nextView) {
  if (!nextView) return;
  const nextStage = nextView.stage;
  if (prevStage === null || nextStage <= prevStage) return;

  const isSolved = nextView.status === "solved" && nextView.revealed_full_map;
  const highlightTargets = isSolved
    ? [nextView.revealed_full_map.meeting_node.id]
    : nextView.my_half.landmarks.slice(0, 2).map((lm) => lm.id);

  const title = isSolved
    ? `Threads United · ${nextView.revealed_full_map.meeting_node.unified_name}`
    : nextStage === 2
      ? "First Seal Linked · Threads Align"
      : "Second Seal Linked · Seam Revealed";

  const subtitle = isSolved
    ? nextView.revealed_full_map.finale_story
    : nextView.unlocked_rewards[nextView.unlocked_rewards.length - 1] ||
      "Both halves resonate across the parchment seam.";

  playThreadMatchSequence({
    title,
    subtitle,
    onRevealMap: () => {
      state.revealedHighlightIds = highlightTargets;
      render();
      setTimeout(() => {
        state.revealedHighlightIds = [];
        render();
      }, 4200);
    },
  });
}

function connectRoomSocket() {
  if (!state.creds) return;
  if (state.roomWs) {
    state.roomWs.close();
  }
  const { room_code, player_id } = state.creds;
  const ws = new WebSocket(wsUrl(`/ws/room/${room_code}/${player_id}`));
  state.roomWs = ws;

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "room_state") {
      const nextView = msg.payload;
      const sameMap = state.lastKnownMapId === nextView.map_meta.id;
      const prevStage = sameMap ? state.lastKnownStage : null;

      state.roomView = nextView;
      state.screen = "room";
      state.lastKnownStage = nextView.stage;
      state.lastKnownMapId = nextView.map_meta.id;
      render();

      if (sameMap && prevStage !== null && nextView.stage > prevStage) {
        triggerMatchAnimationForTransition(prevStage, nextView);
      }
    } else if (msg.type === "timer_tick" && state.roomView) {
      state.roomView.time_remaining_seconds = msg.payload.time_remaining_seconds;
      state.roomView.elapsed_seconds = msg.payload.elapsed_seconds;
      state.roomView.penalty_seconds = msg.payload.penalty_seconds;
      const timerEl = document.getElementById("timer-readout");
      const badgeEl = document.getElementById("timer-badge");
      if (timerEl) {
        timerEl.textContent = formatTimer(msg.payload.time_remaining_seconds);
      }
      if (badgeEl) {
        badgeEl.classList.toggle("overtime", msg.payload.time_remaining_seconds < 0);
      }
    }
  };

  ws.onclose = (ev) => {
    if (ev.code === 4403 || ev.code === 4404) {
      clearCreds();
      state.screen = "lobby";
      state.lobbyStatus = { kind: "error", text: "Expedition room expired or closed." };
      render();
    }
  };
}

function sendAction(action, payload = {}) {
  if (state.roomWs && state.roomWs.readyState === WebSocket.OPEN) {
    state.roomWs.send(JSON.stringify({ action, payload }));
  }
}

async function handleCreateRoom() {
  state.lobbyStatus = null;
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      map_id: state.selectedMapId,
      codename: state.codenameInput || null,
    }),
  });
  if (!res.ok) {
    state.lobbyStatus = { kind: "error", text: "Could not open expedition room. Try again." };
    render();
    return;
  }
  const creds = await res.json();
  saveCreds(creds);
  connectRoomSocket();
}

async function handleJoinRoom(codeOverride = null) {
  const code = (codeOverride ?? state.joinCodeInput).trim().toUpperCase();
  if (!code) {
    state.lobbyStatus = { kind: "error", text: "Enter a 5-letter room code to join." };
    render();
    return;
  }
  const res = await fetch("/api/rooms/join", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      room_code: code,
      codename: state.codenameInput || null,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    state.lobbyStatus = { kind: "error", text: err.detail || "Unable to join that expedition." };
    render();
    return;
  }
  const creds = await res.json();
  saveCreds(creds);
  connectRoomSocket();
}

function handleFindStranger() {
  if (state.matchingWs) {
    state.matchingWs.close();
    state.matchingWs = null;
    state.lobbyStatus = null;
    render();
    return;
  }
  const params = new URLSearchParams({
    codename: state.codenameInput || "",
    map_id: state.selectedMapId,
    client_id: state.clientId,
    allow_self: state.allowSelfMatch ? "true" : "false",
  });
  const ws = new WebSocket(wsUrl(`/ws/matchmake?${params.toString()}`));
  state.matchingWs = ws;
  state.lobbyStatus = {
    kind: "waiting",
    text: state.allowSelfMatch
      ? "Listening in pool (Solo 2-tab test mode enabled)..."
      : "Listening across the meridian for another traveler (same-browser self-match blocked)...",
  };
  render();

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "matched") {
      state.matchingWs = null;
      state.lobbyStatus = null;
      saveCreds(msg.payload);
      connectRoomSocket();
    }
  };
  ws.onclose = () => {
    if (state.matchingWs === ws) {
      state.matchingWs = null;
    }
  };
}

function renderLobby() {
  const mapList = state.maps
    .map((m) => {
      const selected = m.id === state.selectedMapId;
      return `
        <button type="button" class="chart-pick ${selected ? "selected" : ""}" data-pick-map="${m.id}">
          <div>
            <div class="chart-pick-title">${m.order}. ${escapeHtml(m.title)}</div>
            <div class="chart-pick-sub">${escapeHtml(m.subtitle)}</div>
          </div>
          <span class="pill pill-gold">${escapeHtml(m.difficulty)} · ${Math.round(
            m.duration_seconds / 60
          )}m</span>
        </button>
      `;
    })
    .join("");

  return `
    <header class="archive-bar">
      <div class="archive-brand">
        <span class="pulse-dot" aria-hidden="true"></span>
        <span>RED STRING ARCHIVE · CARTOGRAPHY DIVISION · TWO HALVES</span>
      </div>
      <div class="archive-actions">
        <button type="button" id="top-create-btn" class="btn btn-sm btn-obsidian">[+] NEW EXPEDITION</button>
        <button type="button" id="top-focus-join-btn" class="btn btn-sm btn-brass">ENTER CODE</button>
      </div>
    </header>

    <main class="landing-spread">
      <article class="dossier-sheet">
        <div>
          <div class="dossier-meta-row">
            <span class="dossier-file-tag">FILE 003-A · CLASSIFICATION: ASYMMETRIC</span>
            <span class="rubber-stamp">HALF MAP · EYES ONLY</span>
          </div>

          <h1 class="dossier-title">TWO STRANGERS. ONE TORN MAP.</h1>

          <p class="dossier-body">
            Two travelers awaken with opposite halves of an antique parchment chart. Your sheet
            carries half the coastlines, carved landmarks, and riddle fragments—while a stranger
            across the table holds the missing half. Share field notes in the expedition room,
            align two dual-key seals, and weave the crimson thread where your journeys intersect.
          </p>

          <div class="dossier-warning">
            NOTICE: NEITHER HALVES NOR CLUES ARE SHARED BY DEFAULT. COOPERATION IS MANDATORY.
          </div>
        </div>

        <div class="dossier-controls">
          <div>
            <label for="codename-input" class="mono" style="display:block;font-size:0.74rem;color:#4a3525;margin-bottom:5px;">
              TRAVELER CODENAME (OPTIONAL)
            </label>
            <input
              id="codename-input"
              class="dossier-input"
              style="width:100%;"
              maxlength="28"
              placeholder="e.g. Paper Heron (leave blank for random alias)"
              value="${escapeHtml(state.codenameInput)}"
            />
          </div>

          ${
            state.lobbyStatus
              ? `<div class="status-banner ${state.lobbyStatus.kind}">
                  <span>${escapeHtml(state.lobbyStatus.text)}</span>
                  ${
                    state.matchingWs
                      ? `<button type="button" id="cancel-match-btn" class="btn btn-sm">Cancel</button>`
                      : ""
                  }
                </div>`
              : ""
          }

          <div class="dossier-cta-row">
            <button type="button" id="find-stranger-btn" class="btn btn-crimson">
              ${iconSvg("users", 16)} ${state.matchingWs ? "SEARCHING..." : "FIND A STRANGER →"}
            </button>
            <button type="button" id="create-room-btn" class="btn btn-obsidian">
              ${iconSvg("compass", 16)} CREATE PRIVATE ROOM
            </button>
          </div>
          <label class="mono" style="display:flex;align-items:center;gap:8px;font-size:0.75rem;color:#4a3525;cursor:pointer;user-select:none;">
            <input type="checkbox" id="allow-self-toggle" ${state.allowSelfMatch ? "checked" : ""} />
            Allow same-browser 2-tab matchmaking test (disables self-match guard)
          </label>
        </div>
      </article>

      <aside class="evidence-console">
        <div class="evidence-frame">
          <div class="evidence-map-stage">
            <img src="/static/assets/map_west_parchment.png" alt="Torn West treasure map half" />
            <img src="/static/assets/map_east_parchment.png" alt="Torn East treasure map half" />
            <svg class="evidence-thread-overlay" viewBox="0 0 420 200" aria-hidden="true">
              <path
                d="M 86 112 C 145 78, 185 128, 210 100 C 238 72, 282 128, 336 122"
                fill="none"
                stroke="#DE3339"
                stroke-width="2.6"
                stroke-dasharray="6 4"
              />
              <circle cx="86" cy="112" r="5" fill="#3D5873" stroke="#F0DFBE" stroke-width="1.5" />
              <circle cx="336" cy="122" r="5" fill="#B72025" stroke="#F0DFBE" stroke-width="1.5" />
              <circle cx="210" cy="100" r="7" fill="#DE3339" stroke="#F0C265" stroke-width="2" />
            </svg>
          </div>
          <div class="evidence-footer">
            <span>CLASSIFIED · TWO HALVES</span>
            <span class="live-trace-tag">LIVE TRACE</span>
          </div>
        </div>

        <div>
          <div class="mono" style="font-size:0.74rem;color:var(--ink-cream-muted);margin-bottom:7px;">
            SELECT EXPEDITION CHART (3 MAPS + TIMER)
          </div>
          <div class="chart-list">${mapList}</div>
        </div>

        <div class="vault-teaser">
          <img src="/static/assets/treasure_chest.jpg" alt="Ancient runic treasure chest reward" />
          <div>
            <div style="font-family:var(--font-display);font-size:0.9rem;color:var(--gold-bright);">
              The Convergence Vault
            </div>
            <div style="font-size:0.79rem;color:var(--ink-cream-muted);">
              Unite both torn halves before the expedition clock enters overtime to unlock the chest.
            </div>
          </div>
        </div>

        <form id="join-form" class="join-row">
          <input
            id="join-code-input"
            class="text-input mono"
            maxlength="6"
            placeholder="ENTER ROOM CODE"
            value="${escapeHtml(state.joinCodeInput)}"
          />
          <button type="submit" class="btn btn-brass">JOIN ROOM</button>
        </form>
      </aside>
    </main>

    <section class="chronicle-strip" aria-label="Expedition protocol">
      <div class="chronicle-head">
        <span class="dots-row" aria-hidden="true">
          <span style="background:#b72025;"></span>
          <span style="background:#c99742;"></span>
          <span style="background:#4c6c4d;"></span>
        </span>
        <span>EXPEDITION/JOURNAL · ASYMMETRIC CARTOGRAPHY PROTOCOL V3.0</span>
      </div>
      <div class="chronicle-lines">
        <div>&gt; west_half: renders left torn parchment, harbor/valley landmarks &amp; private riddles.</div>
        <div>&gt; east_half: renders right torn parchment, compass/constellation ciphers &amp; seam crests.</div>
        <div>&gt; thread_match: hands clasp when clues align, illuminating the crimson route &amp; treasure vault.</div>
      </div>
    </section>
  `;
}

function renderRoom(v) {
  const isWest = v.my_side === "west";
  const sideLabel = isWest ? "West Half" : "East Half";
  const sidePillClass = isWest ? "pill-mist" : "pill-blossom";
  const partnerLabel = v.partner_codename
    ? `${v.partner_codename} (${v.partner_connected ? "Online" : "Reconnecting"})`
    : "Awaiting Partner";

  const activeLandmark = v.my_half.landmarks.find((l) => l.id === state.activeLandmarkId);
  const mySlottedId = isWest ? v.lock_slots.west_token_id : v.lock_slots.east_token_id;
  const activeHint = v.revealed_hints[v.stage] || v.revealed_hints[String(v.stage)];

  const cluesHtml = v.my_half.clues
    .map((c) => {
      const isHighlighted = activeLandmark && activeLandmark.unlocks_clue_id === c.id;
      const isSlotted = mySlottedId === c.id;
      const isShared = v.shared_notes.some((n) => n.id === `${v.my_side}:${c.id}`);
      const canSlot = v.status === "playing" && (v.stage === 1 || v.stage === 2);

      return `
        <article class="clue-card ${isHighlighted ? "highlighted" : ""}">
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span class="pill ${isWest ? "pill-mist" : "pill-blossom"}">
                ${iconSvg(c.symbol, 13)} ${escapeHtml(c.badge_text)}
              </span>
            </div>
            <h3 class="clue-title">${escapeHtml(c.title)}</h3>
            <p class="clue-body">${escapeHtml(c.riddle)}</p>
          </div>
          <div class="clue-actions">
            ${
              canSlot
                ? `<button type="button" class="btn btn-sm ${
                    isSlotted ? "btn-crimson" : "btn-obsidian"
                  }" data-slot-token="${c.id}">
                    ${isSlotted ? "Slotted" : "Slot to Lock"}
                  </button>`
                : ""
            }
            <button type="button" class="btn btn-sm btn-parchment" data-share-clue="${c.id}" ${
              isShared ? "disabled" : ""
            }>
              ${iconSvg("share", 13)} ${isShared ? "Pinned" : "Pin Note"}
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  const lockBoardHtml = (() => {
    if (v.status === "waiting_for_partner") {
      return `
        <div class="status-banner waiting">
          <span>Share room code <strong class="mono">${escapeHtml(
            v.room_code
          )}</strong> or open a partner tab to begin.</span>
          <button type="button" class="btn btn-sm btn-parchment" data-open-partner="1">
            ${iconSvg("external", 14)} Open 2nd Tab
          </button>
        </div>
      `;
    }

    if (v.status === "solved" && v.revealed_full_map) {
      return `
        <div class="finale-card">
          <div class="finale-chest-banner">
            <img src="/static/assets/treasure_chest.jpg" alt="Discovered runic treasure chest" />
            <div class="finale-chest-scrim"></div>
          </div>
          <div class="finale-chest-body">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
              <span class="pill pill-crimson">${iconSvg("thread", 13)} Treasure Vault Unlocked</span>
              <span class="mono" style="font-size:0.82rem;color:var(--gold-bright);">Solved in ${
                v.elapsed_seconds
              }s</span>
            </div>
            <h3 style="font-size:1.22rem;color:var(--gold-bright);margin-bottom:6px;">
              ${escapeHtml(v.revealed_full_map.meeting_node.unified_name)}
            </h3>
            <p style="font-family:var(--font-serif);font-size:0.9rem;color:var(--ink-cream);margin-bottom:12px;">
              ${escapeHtml(v.revealed_full_map.finale_story)}
            </p>
            <button type="button" id="replay-match-btn" class="btn btn-sm btn-brass">
              ${iconSvg("thread", 13)} Replay Thread Match
            </button>
          </div>
        </div>
        <div style="font-size:0.84rem;font-weight:600;color:var(--ink-cream-muted);">
          Unfold another chart:
        </div>
        <div class="map-switch-row">
          ${v.available_maps
            .map(
              (m) => `
            <button type="button" class="btn btn-sm ${
              m.id === v.map_meta.id ? "btn-brass" : ""
            }" data-switch-map="${m.id}">
              ${m.order}. ${escapeHtml(m.title)}
            </button>
          `
            )
            .join("")}
        </div>
      `;
    }

    if (v.stage === 1 || v.stage === 2) {
      const wFilled = Boolean(v.lock_slots.west_token_id);
      const eFilled = Boolean(v.lock_slots.east_token_id);
      return `
        <p style="font-size:0.87rem;color:var(--ink-cream-muted);">${escapeHtml(
          v.current_lock_prompt
        )}</p>
        <div class="lock-pair-box">
          <div class="slot-well ${wFilled ? "filled-west" : ""}">
            <span class="slot-side-label">West Token</span>
            <span class="slot-value">${
              v.lock_slots.west_token_badge
                ? escapeHtml(v.lock_slots.west_token_badge)
                : "Awaiting West..."
            }</span>
            ${
              isWest && wFilled
                ? `<button type="button" id="unslot-btn" class="btn btn-sm" style="margin-top:4px;min-height:28px;">Remove</button>`
                : ""
            }
          </div>
          <div style="color:var(--gold-bright);font-weight:700;font-size:1.1rem;">+</div>
          <div class="slot-well ${eFilled ? "filled-east" : ""}">
            <span class="slot-side-label">East Token</span>
            <span class="slot-value">${
              v.lock_slots.east_token_badge
                ? escapeHtml(v.lock_slots.east_token_badge)
                : "Awaiting East..."
            }</span>
            ${
              !isWest && eFilled
                ? `<button type="button" id="unslot-btn" class="btn btn-sm" style="margin-top:4px;min-height:28px;">Remove</button>`
                : ""
            }
          </div>
        </div>
        ${
          v.lock_slots.last_feedback
            ? `<div class="status-banner ${v.lock_slots.last_feedback_kind}" style="margin-bottom:8px;">
                <span>${escapeHtml(v.lock_slots.last_feedback)}</span>
              </div>`
            : ""
        }
      `;
    }

    const mySeam = isWest ? v.seam_selections.west_seam_id : v.seam_selections.east_seam_id;
    const partnerSeam = isWest ? v.seam_selections.east_seam_id : v.seam_selections.west_seam_id;
    return `
      <p style="font-size:0.87rem;color:var(--ink-cream-muted);">${escapeHtml(
        v.current_lock_prompt
      )}</p>
      <div class="seam-list">
        ${v.seam_nodes
          .map((sn) => {
            const pickedByMe = sn.id === mySeam;
            const pickedByPartner = sn.id === partnerSeam;
            return `
              <button type="button" class="seam-choice ${pickedByMe ? "mine" : ""}" data-select-seam="${
                sn.id
              }">
                <div>
                  <div style="font-weight:700;font-size:0.9rem;color:var(--ink-cream);">${escapeHtml(
                    sn.my_label
                  )}</div>
                  <div style="font-size:0.79rem;color:var(--ink-cream-muted);">${escapeHtml(
                    sn.my_inscription
                  )}</div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                  ${
                    pickedByMe
                      ? `<span class="pill pill-crimson">${iconSvg("pin", 12)} Your Pin</span>`
                      : `<span class="pill pill-gold">Pin Crossing</span>`
                  }
                  ${
                    pickedByPartner
                      ? `<span class="pill pill-sage">Partner Pinned Here</span>`
                      : ""
                  }
                </div>
              </button>
            `;
          })
          .join("")}
      </div>
      ${
        v.seam_selections.feedback
          ? `<div class="status-banner error">${escapeHtml(v.seam_selections.feedback)}</div>`
          : ""
      }
    `;
  })();

  const mapSelectorBar = v.available_maps
    .map(
      (m) => `<option value="${m.id}" ${m.id === v.map_meta.id ? "selected" : ""}>Map ${
        m.order
      }: ${escapeHtml(m.title)}</option>`
    )
    .join("");

  return `
    <header class="room-topbar">
      <div class="topbar-left">
        <span class="pill pill-crimson">${iconSvg("thread", 14)} Red String</span>
        <h1 class="topbar-title">${escapeHtml(v.map_meta.title)}</h1>
        <span class="pill ${sidePillClass}">${sideLabel} · ${escapeHtml(v.my_codename)}</span>
        <span class="pill ${v.partner_connected ? "pill-sage" : "pill-gold"}">
          ${iconSvg("users", 13)} ${escapeHtml(partnerLabel)}
        </span>
      </div>
      <div class="topbar-right">
        <select id="map-switch-select" class="text-input" style="min-height:34px;padding:4px 10px;font-size:0.83rem;" aria-label="Switch map">
          ${mapSelectorBar}
        </select>
        <div class="room-code-chip">
          <span>${escapeHtml(v.room_code)}</span>
          <button type="button" id="copy-link-btn" class="btn btn-sm" style="min-height:28px;padding:2px 8px;">
            ${iconSvg("copy", 13)} ${state.copiedNotice ? "Copied" : "Invite"}
          </button>
          <button type="button" class="btn btn-sm btn-brass" data-open-partner="1" style="min-height:28px;padding:2px 8px;">
            ${iconSvg("external", 13)} 2nd Tab
          </button>
        </div>
        <div id="timer-badge" class="timer-badge ${
          v.time_remaining_seconds < 0 ? "overtime" : ""
        }">
          ${iconSvg("clock", 15)}
          <span id="timer-readout" class="tabular-nums">${formatTimer(
            v.time_remaining_seconds
          )}</span>
        </div>
        <button type="button" id="leave-room-btn" class="btn btn-sm">Lobby</button>
      </div>
    </header>

    <main class="room-grid">
      <section class="left-column">
        <div class="desk-panel">
          <div class="map-header-row">
            <div>
              <h2 style="font-size:1.15rem;color:var(--parchment-light);">
                ${
                  v.status === "solved"
                    ? "Unified Expedition Chart · Thread Knotted"
                    : `Private Chart Fragment (${sideLabel})`
                }
              </h2>
              <p style="font-size:0.82rem;color:var(--ink-cream-muted);">
                ${
                  v.status === "solved"
                    ? "Both torn halves are mended—follow the crimson thread to the meeting point."
                    : "Click landmarks on your parchment half to inspect clues, or click open terrain to ping."
                }
              </p>
            </div>
            ${
              activeLandmark
                ? `<div class="pill pill-gold">${iconSvg("pin", 13)} ${escapeHtml(
                    activeLandmark.name
                  )}: ${escapeHtml(activeLandmark.lore)}</div>`
                : ""
            }
          </div>

          <div id="map-frame-slot" class="map-frame ${v.status === "solved" ? "solved" : ""}">
            ${renderMapSvg(v, state.activeLandmarkId, state.revealedHighlightIds)}
          </div>

          <div class="map-caption-bar">
            <span>Camp: <strong style="color:var(--parchment-light);">${escapeHtml(
              v.my_half.start_point.label
            )}</strong></span>
            <span>Landmarks logged: <strong class="tabular-nums" style="color:var(--parchment-light);">${
              v.my_half.discovered_landmark_ids.length
            }/${v.my_half.landmarks.length}</strong></span>
          </div>
        </div>

        <div class="desk-panel">
          <div class="map-header-row" style="margin-bottom:10px;">
            <h2 style="font-size:1.08rem;color:var(--parchment-light);">Private Field Notes</h2>
            <span class="mono" style="font-size:0.75rem;color:var(--ink-cream-muted);">ONLY VISIBLE TO ${sideLabel.toUpperCase()}</span>
          </div>
          <div class="clues-grid">${cluesHtml}</div>
        </div>
      </section>

      <aside class="right-column">
        <section class="desk-panel">
          <div class="stage-stepper">
            <div class="stage-step ${v.stage === 1 ? "active" : v.stage > 1 ? "done" : ""}">
              I. First Seal
            </div>
            <div class="stage-step ${v.stage === 2 ? "active" : v.stage > 2 ? "done" : ""}">
              II. Second Seal
            </div>
            <div class="stage-step ${v.stage === 3 ? "active" : v.stage > 3 ? "done" : ""}">
              III. Meeting Pin
            </div>
          </div>

          <div class="map-header-row" style="margin-bottom:8px;">
            <h2 style="font-size:1.12rem;color:var(--parchment-light);">${escapeHtml(
              v.current_lock_title
            )}</h2>
            ${
              v.status === "playing" && v.stage <= 3
                ? `<button type="button" id="hint-btn" class="btn btn-sm btn-brass" ${
                    v.hints_used.includes(v.stage) ? "disabled" : ""
                  }>
                    ${iconSvg("hint", 14)} ${
                      v.hints_used.includes(v.stage) ? "Hint Shown" : "Shared Hint (+15s)"
                    }
                  </button>`
                : ""
            }
          </div>

          ${lockBoardHtml}

          ${
            activeHint
              ? `<div class="hint-box"><strong>Explorer Hint:</strong> ${escapeHtml(activeHint)}</div>`
              : ""
          }

          ${
            v.unlocked_rewards.length > 0
              ? `<div class="reward-list">
                  ${v.unlocked_rewards
                    .map(
                      (r) => `<div class="reward-item">${iconSvg("unlock", 13)} ${escapeHtml(r)}</div>`
                    )
                    .join("")}
                </div>`
              : ""
          }
        </section>

        <section class="desk-panel">
          <div class="map-header-row" style="margin-bottom:8px;">
            <h2 style="font-size:1.02rem;color:var(--parchment-light);">Shared Evidence Board</h2>
            <span class="mono" style="font-size:0.75rem;color:var(--ink-cream-muted);">${
              v.shared_notes.length
            } PINNED</span>
          </div>
          ${
            v.shared_notes.length === 0
              ? `<p style="font-size:0.83rem;color:var(--ink-cream-muted);">Pin a private field note to share its wording across the seam.</p>`
              : `<div class="notes-list">
                  ${v.shared_notes
                    .map(
                      (n) => `
                    <div class="note-item">
                      <div style="font-weight:700;margin-bottom:2px;">
                        ${escapeHtml(n.author)} · ${escapeHtml(n.title)}
                      </div>
                      <div style="color:#3a291b;">${escapeHtml(n.text)}</div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
          }
        </section>

        <section class="desk-panel">
          <div class="map-header-row" style="margin-bottom:8px;">
            <h2 style="font-size:1.02rem;color:var(--parchment-light);">Expedition Dispatch</h2>
          </div>
          <div id="chat-feed" class="chat-feed">
            ${v.chat
              .map(
                (m) => `
              <div class="chat-msg ${m.side}">
                <div class="chat-meta">
                  <span>${escapeHtml(m.author)}</span>
                  <span class="tabular-nums">${escapeHtml(m.timestamp)}</span>
                </div>
                <div>${escapeHtml(m.text)}</div>
              </div>
            `
              )
              .join("")}
          </div>
          <form id="chat-form" class="chat-form">
            <input
              id="chat-input"
              class="text-input"
              maxlength="300"
              placeholder="Compare clues or seam carvings..."
              value="${escapeHtml(state.chatDraft)}"
            />
            <button type="submit" class="btn btn-crimson btn-sm">
              ${iconSvg("send", 14)} Send
            </button>
          </form>
        </section>
      </aside>
    </main>
  `;
}

function bindEvents() {
  if (state.screen === "lobby") {
    const codeInput = document.getElementById("codename-input");
    if (codeInput) {
      codeInput.addEventListener("input", (e) => {
        state.codenameInput = e.target.value;
      });
    }
    const joinInput = document.getElementById("join-code-input");
    if (joinInput) {
      joinInput.addEventListener("input", (e) => {
        state.joinCodeInput = e.target.value.toUpperCase();
      });
    }
    document.querySelectorAll("[data-pick-map]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedMapId = btn.dataset.pickMap;
        render();
      });
    });
    document.getElementById("create-room-btn")?.addEventListener("click", handleCreateRoom);
    document.getElementById("top-create-btn")?.addEventListener("click", handleCreateRoom);
    document.getElementById("top-focus-join-btn")?.addEventListener("click", () => {
      document.getElementById("join-code-input")?.focus();
    });
    document.getElementById("find-stranger-btn")?.addEventListener("click", handleFindStranger);
    document.getElementById("cancel-match-btn")?.addEventListener("click", handleFindStranger);
    document.getElementById("allow-self-toggle")?.addEventListener("change", (e) => {
      state.allowSelfMatch = Boolean(e.target.checked);
    });
    document.getElementById("join-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      handleJoinRoom();
    });
    return;
  }

  document.getElementById("leave-room-btn")?.addEventListener("click", () => {
    clearCreds();
    state.screen = "lobby";
    render();
  });

  document.getElementById("copy-link-btn")?.addEventListener("click", async () => {
    if (!state.roomView) return;
    const shareUrl = `${window.location.origin}/?room=${state.roomView.room_code}`;
    await navigator.clipboard?.writeText(shareUrl).catch(() => {});
    state.copiedNotice = true;
    render();
    setTimeout(() => {
      state.copiedNotice = false;
      render();
    }, 1800);
  });

  document.querySelectorAll("[data-open-partner]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.roomView) return;
      const partnerUrl = `${window.location.origin}/?room=${state.roomView.room_code}`;
      window.open(partnerUrl, "_blank", "noopener");
    });
  });

  document.getElementById("map-switch-select")?.addEventListener("change", (e) => {
    sendAction("switch_map", { map_id: e.target.value });
    state.activeLandmarkId = null;
  });

  document.querySelectorAll("[data-switch-map]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sendAction("switch_map", { map_id: btn.dataset.switchMap });
      state.activeLandmarkId = null;
    });
  });

  document.querySelectorAll("[data-slot-token]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sendAction("slot_token", { token_id: btn.dataset.slotToken });
    });
  });

  document.getElementById("unslot-btn")?.addEventListener("click", () => {
    sendAction("unslot_token");
  });

  document.querySelectorAll("[data-share-clue]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sendAction("share_clue_note", { clue_id: btn.dataset.shareClue });
    });
  });

  document.querySelectorAll("[data-select-seam]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sendAction("select_seam", { seam_id: btn.dataset.selectSeam });
    });
  });

  document.getElementById("hint-btn")?.addEventListener("click", () => {
    sendAction("request_hint");
  });

  document.getElementById("replay-match-btn")?.addEventListener("click", () => {
    if (state.roomView?.status === "solved") {
      triggerMatchAnimationForTransition(3, state.roomView);
    }
  });

  const mapSvg = document.getElementById("map-svg");
  if (mapSvg) {
    mapSvg.querySelectorAll("[data-landmark-id]").forEach((node) => {
      node.addEventListener("click", (e) => {
        e.stopPropagation();
        const lmId = node.dataset.landmarkId;
        state.activeLandmarkId = lmId;
        sendAction("discover_landmark", { landmark_id: lmId });
        render();
      });
    });

    mapSvg.querySelectorAll("[data-seam-id]").forEach((node) => {
      node.addEventListener("click", (e) => {
        e.stopPropagation();
        const seamId = node.dataset.seamId;
        if (state.roomView?.stage === 3) {
          sendAction("select_seam", { seam_id: seamId });
        } else {
          const seam = state.roomView?.seam_nodes.find((s) => s.id === seamId);
          if (seam) {
            sendAction("ping_map", { x: 400, y: seam.y, label: seam.my_label });
          }
        }
      });
    });

    mapSvg.addEventListener("click", (e) => {
      const pt = mapSvg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const ctm = mapSvg.getScreenCTM();
      if (!ctm) return;
      const mapped = pt.matrixTransform(ctm.inverse());
      sendAction("ping_map", { x: mapped.x, y: mapped.y, label: "Coordinate Ping" });
    });
  }

  const chatInput = document.getElementById("chat-input");
  if (chatInput) {
    chatInput.addEventListener("input", (e) => {
      state.chatDraft = e.target.value;
    });
  }
  document.getElementById("chat-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = state.chatDraft.trim();
    if (!text) return;
    state.chatDraft = "";
    sendAction("send_chat", { text });
  });

  const chatFeed = document.getElementById("chat-feed");
  if (chatFeed) {
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }
}

function computeMapRenderKey(v) {
  return JSON.stringify([
    v.room_code,
    v.map_meta.id,
    v.status,
    v.my_side,
    v.stage,
    v.seam_selections.west_seam_id,
    v.seam_selections.east_seam_id,
    v.my_half.discovered_landmark_ids,
    state.activeLandmarkId,
    state.revealedHighlightIds,
  ]);
}

function render() {
  if (!appEl) return;
  const activeId = document.activeElement?.id;
  const selStart =
    document.activeElement && "selectionStart" in document.activeElement
      ? document.activeElement.selectionStart
      : null;

  const isRoom = state.screen === "room" && Boolean(state.roomView);
  const nextMapKey = isRoom ? computeMapRenderKey(state.roomView) : null;
  const existingMapSvg =
    isRoom && nextMapKey === state.lastMapRenderKey ? document.getElementById("map-svg") : null;

  appEl.innerHTML = isRoom ? renderRoom(state.roomView) : renderLobby();

  if (existingMapSvg) {
    const slot = document.getElementById("map-frame-slot");
    const freshSvg = document.getElementById("map-svg");
    if (slot && freshSvg) {
      slot.replaceChild(existingMapSvg, freshSvg);
      const pingsLayer = document.getElementById("map-pings-layer");
      if (pingsLayer) {
        pingsLayer.innerHTML = renderPingsMarkup(state.roomView.pings);
      }
    }
  }
  state.lastMapRenderKey = nextMapKey;

  bindEvents();

  if (activeId) {
    const restored = document.getElementById(activeId);
    if (restored) {
      restored.focus();
      if (selStart !== null && "setSelectionRange" in restored) {
        try {
          restored.setSelectionRange(selStart, selStart);
        } catch {
          // ignore non-text inputs
        }
      }
    }
  }
}

async function boot() {
  await fetchMaps();
  const saved = sessionStorage.getItem("rst_creds");
  const urlRoom = new URL(window.location.href).searchParams.get("room");

  if (saved) {
    const parsed = JSON.parse(saved);
    if (!urlRoom || urlRoom.toUpperCase() === parsed.room_code) {
      state.creds = parsed;
      connectRoomSocket();
      return;
    }
  }

  if (urlRoom) {
    state.joinCodeInput = urlRoom.toUpperCase();
    await handleJoinRoom(urlRoom);
    return;
  }

  render();
}

boot();
