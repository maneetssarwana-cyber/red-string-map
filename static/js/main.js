import { openInteractiveDemo } from "./demoModal.js";
import { iconSvg } from "./icons.js";
import { runCompassLoader } from "./loadingScreen.js";
import { renderMapSvg, renderPingsMarkup } from "./mapRenderer.js";
import { renderQrSvg } from "./qr.js";
import { cartographyStage } from "./scene3d.js";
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
  realtimeMode: "hybrid", // "http" | "hybrid"
  maps: [],
  selectedMapId: "crimson_harbor",
  codenameInput: "",
  joinCodeInput: "",
  allowSelfMatch: false,
  clientId: getOrCreateClientId(),
  lobbyStatus: null,
  activeQueueId: null,
  matchPollTimer: null,
  creds: null,
  roomWs: null,
  roomPollTimer: null,
  roomLocalTickTimer: null,
  roomView: null,
  activeLandmarkId: null,
  revealedHighlightIds: [],
  lastKnownStage: null,
  lastKnownMapId: null,
  lastPartnerConnected: null,
  lastMapRenderKey: null,
  showInviteDrawer: false,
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

function getRoomCodeFromUrl() {
  const match = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{4,8})\/?$/);
  if (match) return match[1].toUpperCase();
  const q = new URL(window.location.href).searchParams.get("room");
  return q ? q.trim().toUpperCase() : null;
}

function buildShareUrl(roomCode) {
  return `${window.location.origin}/room/${roomCode}`;
}

function saveCreds(creds) {
  state.creds = creds;
  sessionStorage.setItem("rst_creds", JSON.stringify(creds));
  window.history.replaceState({}, "", `/room/${creds.room_code}`);
}

function stopRoomTransport() {
  if (state.roomWs) {
    state.roomWs.close();
    state.roomWs = null;
  }
  if (state.roomPollTimer) {
    clearInterval(state.roomPollTimer);
    state.roomPollTimer = null;
  }
  if (state.roomLocalTickTimer) {
    clearInterval(state.roomLocalTickTimer);
    state.roomLocalTickTimer = null;
  }
}

function clearCreds() {
  stopRoomTransport();
  state.creds = null;
  state.roomView = null;
  state.lastKnownStage = null;
  state.lastKnownMapId = null;
  state.lastPartnerConnected = null;
  state.lastMapRenderKey = null;
  state.revealedHighlightIds = [];
  state.showInviteDrawer = false;
  sessionStorage.removeItem("rst_creds");
  window.history.replaceState({}, "", "/");
}

async function fetchHealthAndMaps() {
  const [healthRes, mapsRes] = await Promise.all([
    fetch("/api/health").catch(() => null),
    fetch("/api/maps").catch(() => null),
  ]);
  if (healthRes && healthRes.ok) {
    const h = await healthRes.json();
    state.realtimeMode = h.realtime_mode || "hybrid";
  }
  if (mapsRes && mapsRes.ok) {
    state.maps = await mapsRes.json();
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
    ? `Meeting Point Found · ${nextView.revealed_full_map.meeting_node.unified_name}`
    : nextStage === 2
      ? "Clue Pair Matched · Step 1 Complete"
      : "Second Clue Matched · Final Step Unlocked";

  const subtitle = isSolved
    ? nextView.revealed_full_map.finale_story
    : nextView.unlocked_rewards[nextView.unlocked_rewards.length - 1] ||
      "Both halves align—check your new clue below.";

  playThreadMatchSequence({
    title,
    subtitle,
    onRevealMap: () => {
      state.revealedHighlightIds = highlightTargets;
      render();
      setTimeout(() => {
        state.revealedHighlightIds = [];
        render();
      }, 4000);
    },
  });
}

function applyIncomingRoomView(nextView) {
  const sameMap = state.lastKnownMapId === nextView.map_meta.id;
  const prevStage = sameMap ? state.lastKnownStage : null;
  const prevPartner = sameMap ? state.lastPartnerConnected : null;

  state.roomView = nextView;
  state.screen = "room";
  state.lastKnownStage = nextView.stage;
  state.lastKnownMapId = nextView.map_meta.id;
  state.lastPartnerConnected = nextView.partner_connected;
  cartographyStage.setMode("room");
  cartographyStage.setMatchState("idle");
  render();

  if (sameMap && prevPartner === false && nextView.partner_connected && nextView.stage === 1) {
    playThreadMatchSequence({
      title: `Partner Joined · ${nextView.partner_codename || "Traveler"}`,
      subtitle: "Both halves of the map are now connected. Compare clues to begin!",
      onRevealMap: () => {},
    });
  } else if (sameMap && prevStage !== null && nextView.stage > prevStage) {
    triggerMatchAnimationForTransition(prevStage, nextView);
  }
}

function updateTimerDom(remainingSeconds) {
  const timerEl = document.getElementById("timer-readout");
  const badgeEl = document.getElementById("timer-badge");
  if (timerEl) timerEl.textContent = formatTimer(remainingSeconds);
  if (badgeEl) badgeEl.classList.toggle("overtime", remainingSeconds < 0);
}

async function pollRoomStateOnce() {
  if (!state.creds) return;
  const { room_code, player_id } = state.creds;
  const res = await fetch(
    `/api/rooms/${encodeURIComponent(room_code)}/state?player_id=${encodeURIComponent(player_id)}`
  ).catch(() => null);
  if (!res) return;
  if (res.status === 404 || res.status === 403) {
    clearCreds();
    state.screen = "lobby";
    cartographyStage.setMode("lobby");
    state.lobbyStatus = { kind: "error", text: "Room expired or no longer active." };
    render();
    return;
  }
  if (res.ok) {
    const view = await res.json();
    applyIncomingRoomView(view);
  }
}

function startRoomHttpPolling() {
  if (state.roomPollTimer) return;
  pollRoomStateOnce();
  state.roomPollTimer = setInterval(pollRoomStateOnce, 950);
  state.roomLocalTickTimer = setInterval(() => {
    if (state.roomView && state.roomView.status === "playing") {
      state.roomView.time_remaining_seconds -= 1;
      state.roomView.elapsed_seconds += 1;
      updateTimerDom(state.roomView.time_remaining_seconds);
    }
  }, 1000);
}

function connectRoomTransport() {
  if (!state.creds) return;
  stopRoomTransport();

  if (state.realtimeMode === "http") {
    startRoomHttpPolling();
    return;
  }

  const { room_code, player_id } = state.creds;
  let opened = false;
  try {
    const ws = new WebSocket(wsUrl(`/ws/room/${room_code}/${player_id}`));
    state.roomWs = ws;

    ws.onopen = () => {
      opened = true;
    };

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === "room_state") {
        applyIncomingRoomView(msg.payload);
      } else if (msg.type === "timer_tick" && state.roomView) {
        state.roomView.time_remaining_seconds = msg.payload.time_remaining_seconds;
        state.roomView.elapsed_seconds = msg.payload.elapsed_seconds;
        state.roomView.penalty_seconds = msg.payload.penalty_seconds;
        updateTimerDom(msg.payload.time_remaining_seconds);
      }
    };

    ws.onclose = (ev) => {
      if (state.roomWs !== ws) return;
      state.roomWs = null;
      if (ev.code === 4403 || ev.code === 4404) {
        clearCreds();
        state.screen = "lobby";
        cartographyStage.setMode("lobby");
        state.lobbyStatus = { kind: "error", text: "Room expired or closed." };
        render();
      } else if (!opened) {
        // Serverless hosts that reject WebSockets automatically fall back to HTTP sync
        state.realtimeMode = "http";
        startRoomHttpPolling();
      }
    };
  } catch {
    state.realtimeMode = "http";
    startRoomHttpPolling();
  }
}

async function sendAction(action, payload = {}) {
  if (state.roomWs && state.roomWs.readyState === WebSocket.OPEN) {
    state.roomWs.send(JSON.stringify({ action, payload }));
    return;
  }
  if (!state.creds) return;
  const { room_code, player_id } = state.creds;
  const res = await fetch(`/api/rooms/${encodeURIComponent(room_code)}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ player_id, action, payload }),
  }).catch(() => null);
  if (res && res.ok) {
    const view = await res.json();
    applyIncomingRoomView(view);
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
  }).catch(() => null);
  if (!res || !res.ok) {
    state.lobbyStatus = { kind: "error", text: "Could not create room. Please try again." };
    render();
    return;
  }
  const creds = await res.json();
  saveCreds(creds);
  connectRoomTransport();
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
  }).catch(() => null);
  if (!res || !res.ok) {
    const err = res ? await res.json().catch(() => ({})) : {};
    state.lobbyStatus = { kind: "error", text: err.detail || "Room code not found or already full." };
    state.screen = "lobby";
    render();
    return;
  }
  const creds = await res.json();
  saveCreds(creds);
  connectRoomTransport();
}

function stopMatchPolling() {
  if (state.matchPollTimer) {
    clearInterval(state.matchPollTimer);
    state.matchPollTimer = null;
  }
}

function handleMatchedPayload(data) {
  stopMatchPolling();
  state.activeQueueId = null;
  cartographyStage.setMatchState("matched");
  const creds = {
    room_code: data.room_code,
    player_id: data.player_id,
    side: data.side,
    codename: data.codename,
  };
  saveCreds(creds);
  connectRoomTransport();
  playThreadMatchSequence({
    title: `Matched! Room ${creds.room_code}`,
    subtitle: `You hold the ${
      creds.side === "west" ? "West" : "East"
    } half of the map. Your partner is waiting inside.`,
    onRevealMap: () => {},
  });
}

async function cancelRandomMatch() {
  const qid = state.activeQueueId;
  stopMatchPolling();
  state.activeQueueId = null;
  state.lobbyStatus = null;
  cartographyStage.setMatchState("idle");
  render();
  if (qid) {
    await fetch("/api/matchmake/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queue_id: qid }),
    }).catch(() => {});
  }
}

async function handleFindStranger() {
  if (state.activeQueueId) {
    await cancelRandomMatch();
    return;
  }

  cartographyStage.setMatchState("searching");
  state.lobbyStatus = {
    kind: "waiting",
    text: state.allowSelfMatch
      ? "Searching in Solo 2-Tab mode—waiting for your second tab..."
      : "Searching for an online partner (same-browser self-match blocked)...",
  };
  render();

  const res = await fetch("/api/matchmake/enqueue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      map_id: state.selectedMapId,
      codename: state.codenameInput || null,
      client_id: state.clientId,
      allow_self: state.allowSelfMatch,
    }),
  }).catch(() => null);

  if (!res || !res.ok) {
    cartographyStage.setMatchState("idle");
    state.lobbyStatus = { kind: "error", text: "Could not reach matchmaking service. Please retry." };
    render();
    return;
  }

  const data = await res.json();
  if (data.status === "matched") {
    handleMatchedPayload(data);
    return;
  }

  state.activeQueueId = data.queue_id;
  state.matchPollTimer = setInterval(async () => {
    if (!state.activeQueueId) return;
    const sRes = await fetch(
      `/api/matchmake/status?queue_id=${encodeURIComponent(state.activeQueueId)}`
    ).catch(() => null);
    if (!sRes || !sRes.ok) return;
    const statusData = await sRes.json();
    if (statusData.status === "matched") {
      handleMatchedPayload(statusData);
    } else if (statusData.status === "expired" || statusData.status === "cancelled") {
      stopMatchPolling();
      state.activeQueueId = null;
      cartographyStage.setMatchState("idle");
      state.lobbyStatus = { kind: "error", text: "Queue session expired. Click Random Match to retry." };
      render();
    }
  }, 900);
}

function openDemoModal() {
  openInteractiveDemo({
    onStartRealMatch: () => {
      document.getElementById("find-stranger-btn")?.focus();
    },
  });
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

  const isSearching = Boolean(state.activeQueueId);

  return `
    <header class="masthead">
      <div class="masthead-brand">
        <span class="masthead-dot" aria-hidden="true"></span>
        <span>ATLAS OF CONVERGENCE · TWO HALVES OF A MAP</span>
      </div>
      <nav class="masthead-nav" aria-label="Primary actions">
        <button type="button" id="nav-demo-btn" class="btn btn-sm btn-gold">
          How to Play
        </button>
        <button type="button" id="top-create-btn" class="btn btn-sm btn-burgundy">
          Create Room
        </button>
      </nav>
    </header>

    <main id="landing-story" class="landing-compact">
      <div class="landing-shell">
        <section class="landing-intro">
          <div class="hero-folio-tag">2-PLAYER ASYMMETRIC PUZZLE</div>
          <h1 class="hero-display" style="font-size:clamp(2.1rem,4vw,3.35rem);max-width:16ch;">
            Two Strangers. Two Halves of a Map.
          </h1>
          <p class="hero-subtitle" style="margin:14px 0 22px;font-size:1.08rem;">
            You see only half of an antique map. Pair up randomly or invite a friend by QR code,
            combine your clues, and find where your paths meet.
          </p>

          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" id="hero-demo-btn" class="btn btn-gold">
              ${iconSvg("compass", 16)} How to Play (60s Demo)
            </button>
            <button type="button" id="hero-create-btn" class="btn">
              ${iconSvg("users", 16)} Create Room &amp; QR Invite
            </button>
          </div>

          <div class="landing-steps-inline">
            <div class="landing-step-pill">
              <strong>1. RANDOM MATCH</strong>
              Pair live with an online player from any device.
            </div>
            <div class="landing-step-pill">
              <strong>2. CREATE A ROOM</strong>
              Share a scannable QR code or room link.
            </div>
            <div class="landing-step-pill">
              <strong>3. SOLVE TOGETHER</strong>
              Combine clues to tie the thread at the meeting point.
            </div>
          </div>
        </section>

        <section id="expedition-console-section" class="desk-panel" style="padding:24px;">
          <div class="parchment-dossier" style="padding:20px;margin-bottom:16px;">
            <div class="dossier-head-row">
              <span class="mono" style="font-size:0.72rem;color:#4a3f33;">CHOOSE HOW TO PLAY</span>
              <span class="archive-stamp">2 PLAYERS</span>
            </div>

            <div>
              <label for="codename-input" class="mono" style="display:block;font-size:0.71rem;color:#4a3f33;margin-bottom:4px;">
                YOUR DISPLAY NAME (OPTIONAL)
              </label>
              <input
                id="codename-input"
                class="dossier-input"
                maxlength="28"
                placeholder="Leave blank for a random alias"
                value="${escapeHtml(state.codenameInput)}"
              />
            </div>

            <div class="match-beacon">
              <div class="astrolabe-ring ${isSearching ? "searching" : ""}" aria-hidden="true"></div>
              <div style="flex:1;">
                <div class="mono" style="font-size:0.71rem;color:var(--gold-bright);">
                  ${isSearching ? "SEARCHING FOR PARTNER..." : "READY TO MATCH"}
                </div>
                <div style="font-size:0.82rem;color:var(--ivory-muted);">
                  ${
                    state.lobbyStatus
                      ? escapeHtml(state.lobbyStatus.text)
                      : "Match randomly with an online player or create a private room."
                  }
                </div>
              </div>
              ${
                isSearching
                  ? `<button type="button" id="cancel-match-btn" class="btn btn-sm">Cancel</button>`
                  : ""
              }
            </div>

            <div class="cta-pair">
              <button type="button" id="find-stranger-btn" class="btn btn-burgundy">
                ${iconSvg("users", 16)} ${isSearching ? "Searching..." : "Random Match"}
              </button>
              <button type="button" id="create-room-btn" class="btn btn-parchment">
                ${iconSvg("compass", 16)} Create a Room
              </button>
            </div>

            <label class="mono" style="display:flex;align-items:center;gap:8px;font-size:0.72rem;color:#4a3f33;cursor:pointer;user-select:none;">
              <input type="checkbox" id="allow-self-toggle" ${state.allowSelfMatch ? "checked" : ""} />
              Solo 2-tab test (allow Random Match in same browser)
            </label>
          </div>

          <div style="margin-bottom:14px;">
            <div class="mono" style="font-size:0.71rem;color:var(--gold);margin-bottom:6px;">
              SELECT MAP (3 MAPS · TIMED)
            </div>
            <div class="chart-list">${mapList}</div>
          </div>

          <form id="join-form" class="join-row">
            <input
              id="join-code-input"
              class="text-input mono"
              maxlength="6"
              placeholder="ENTER ROOM CODE"
              value="${escapeHtml(state.joinCodeInput)}"
            />
            <button type="submit" class="btn btn-gold">Join Room</button>
          </form>
        </section>
      </div>
    </main>
  `;
}

function getSimpleObjective(v) {
  if (v.status === "waiting_for_partner") {
    return "Waiting for your partner! Scan the QR code from another phone, or copy the invite link below.";
  }
  if (v.stage === 1) {
    return "<strong>Step 1 of 3:</strong> Click a landmark on your map to read a clue, talk in Chat, then click <strong>Use This Clue</strong> on the matching card.";
  }
  if (v.stage === 2) {
    return "<strong>Step 2 of 3:</strong> Great! Match one more West + East clue pair to reveal the exact seam rule.";
  }
  if (v.stage === 3) {
    return "<strong>Final Step:</strong> Compare your crossing descriptions in Chat, then click the matching spot below (or on the map seam)!";
  }
  return "<strong>Solved!</strong> Both halves are united. Try Map 2 or Map 3 below!";
}

function renderInviteCard(v) {
  const shareUrl = buildShareUrl(v.room_code);
  return `
    <div class="invite-qr-card">
      <div class="qr-box">${renderQrSvg(shareUrl)}</div>
      <div>
        <div class="mono" style="font-size:0.72rem;color:#4a3f33;letter-spacing:0.08em;">
          INVITE PARTNER · ROOM <strong style="font-size:0.9rem;">${escapeHtml(v.room_code)}</strong>
        </div>
        <h3 style="font-size:1.15rem;color:var(--ink);margin:4px 0;">Scan QR or Share Link</h3>
        <div class="invite-url-chip">${escapeHtml(shareUrl)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="card-copy-link-btn" class="btn btn-sm btn-burgundy">
            ${iconSvg("copy", 13)} ${state.copiedNotice ? "Link copied!" : "Copy Invite Link"}
          </button>
          <button type="button" class="btn btn-sm btn-parchment" data-open-partner="1">
            ${iconSvg("external", 13)} Open 2nd Tab
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderRoom(v) {
  const isWest = v.my_side === "west";
  const sideLabel = isWest ? "West Half" : "East Half";
  const sidePillClass = isWest ? "pill-olive" : "pill-burgundy";
  const partnerLabel = v.partner_codename
    ? `${v.partner_codename} (${v.partner_connected ? "Online" : "Offline"})`
    : "Waiting for Partner";

  const activeLandmark = v.my_half.landmarks.find((l) => l.id === state.activeLandmarkId);
  const mySlottedId = isWest ? v.lock_slots.west_token_id : v.lock_slots.east_token_id;
  const activeHint = v.revealed_hints[v.stage] || v.revealed_hints[String(v.stage)];

  const cluesHtml = v.my_half.clues
    .map((c) => {
      const isHighlighted = activeLandmark && activeLandmark.unlocks_clue_id === c.id;
      const isSlotted = mySlottedId === c.id;
      const canSlot = v.status === "playing" && (v.stage === 1 || v.stage === 2);

      return `
        <article class="clue-card ${isHighlighted ? "highlighted" : ""}">
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span class="pill ${isWest ? "pill-olive" : "pill-burgundy"}">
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
                    isSlotted ? "btn-burgundy" : "btn-parchment"
                  }" data-slot-token="${c.id}">
                    ${isSlotted ? "Selected" : "Use This Clue"}
                  </button>`
                : ""
            }
            <button type="button" class="btn btn-sm" data-chat-clue="${c.id}">
              ${iconSvg("send", 13)} Share in Chat
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  const lockBoardHtml = (() => {
    if (v.status === "waiting_for_partner") {
      return renderInviteCard(v);
    }

    if (v.status === "solved" && v.revealed_full_map) {
      return `
        <div class="finale-card">
          <div class="finale-chest-banner">
            <img src="/static/assets/treasure_chest.jpg" alt="Vault artifact discovered" />
            <div class="finale-chest-scrim"></div>
          </div>
          <div class="finale-chest-body">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
              <span class="pill pill-burgundy">${iconSvg("thread", 13)} Meeting Point Found</span>
              <span class="mono" style="font-size:0.82rem;color:var(--gold-bright);">Solved in ${
                v.elapsed_seconds
              }s</span>
            </div>
            <h3 style="font-size:1.24rem;color:var(--gold-bright);margin-bottom:6px;">
              ${escapeHtml(v.revealed_full_map.meeting_node.unified_name)}
            </h3>
            <p style="font-family:var(--font-serif);font-size:0.95rem;color:var(--parchment);margin-bottom:14px;">
              ${escapeHtml(v.revealed_full_map.finale_story)}
            </p>
            <button type="button" id="replay-match-btn" class="btn btn-sm btn-gold">
              ${iconSvg("thread", 13)} Replay Hands Animation
            </button>
          </div>
        </div>
        <div style="font-size:0.82rem;color:var(--ivory-muted);">Play another map:</div>
        <div class="map-switch-row">
          ${v.available_maps
            .map(
              (m) => `
            <button type="button" class="btn btn-sm ${
              m.id === v.map_meta.id ? "btn-gold" : ""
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
        <div class="lock-pair-box">
          <div class="slot-well ${wFilled ? "filled-west" : ""}">
            <span class="slot-side-label">West Clue</span>
            <span class="slot-value">${
              v.lock_slots.west_token_badge
                ? escapeHtml(v.lock_slots.west_token_badge)
                : "Waiting..."
            }</span>
            ${
              isWest && wFilled
                ? `<button type="button" id="unslot-btn" class="btn btn-sm" style="margin-top:4px;min-height:28px;">Change</button>`
                : ""
            }
          </div>
          <div style="color:var(--gold-bright);font-weight:600;font-size:1.1rem;">+</div>
          <div class="slot-well ${eFilled ? "filled-east" : ""}">
            <span class="slot-side-label">East Clue</span>
            <span class="slot-value">${
              v.lock_slots.east_token_badge
                ? escapeHtml(v.lock_slots.east_token_badge)
                : "Waiting..."
            }</span>
            ${
              !isWest && eFilled
                ? `<button type="button" id="unslot-btn" class="btn btn-sm" style="margin-top:4px;min-height:28px;">Change</button>`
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
                  <div style="font-weight:600;font-size:0.9rem;color:var(--ivory);">${escapeHtml(
                    sn.my_label
                  )}</div>
                  <div style="font-family:var(--font-serif);font-size:0.84rem;color:var(--ivory-muted);">${escapeHtml(
                    sn.my_inscription
                  )}</div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                  ${
                    pickedByMe
                      ? `<span class="pill pill-burgundy">${iconSvg("pin", 12)} Your Pin</span>`
                      : `<span class="pill pill-gold">Pick Spot</span>`
                  }
                  ${
                    pickedByPartner
                      ? `<span class="pill pill-olive">Partner Picked</span>`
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
        <span class="pill pill-burgundy">${iconSvg("thread", 14)} Atlas</span>
        <h1 class="topbar-title">${escapeHtml(v.map_meta.title)}</h1>
        <span class="pill ${sidePillClass}">${sideLabel} · ${escapeHtml(v.my_codename)}</span>
        <span class="pill ${v.partner_connected ? "pill-olive" : "pill-gold"}">
          ${iconSvg("users", 13)} ${escapeHtml(partnerLabel)}
        </span>
      </div>
      <div class="topbar-right">
        <select id="map-switch-select" class="text-input" style="min-height:36px;padding:4px 10px;font-size:0.82rem;" aria-label="Switch map">
          ${mapSelectorBar}
        </select>
        <div class="room-code-chip">
          <span>${escapeHtml(v.room_code)}</span>
          <button type="button" id="copy-link-btn" class="btn btn-sm" style="min-height:28px;padding:2px 8px;">
            ${iconSvg("copy", 13)} ${state.copiedNotice ? "Link copied!" : "Copy Invite Link"}
          </button>
          <button type="button" id="toggle-qr-btn" class="btn btn-sm btn-gold" style="min-height:28px;padding:2px 8px;">
            QR
          </button>
          <button type="button" class="btn btn-sm" data-open-partner="1" style="min-height:28px;padding:2px 8px;">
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
        <button type="button" id="room-demo-btn" class="btn btn-sm">Help</button>
        <button type="button" id="leave-room-btn" class="btn btn-sm">Lobby</button>
      </div>
    </header>

    ${state.showInviteDrawer && v.status !== "waiting_for_partner" ? renderInviteCard(v) : ""}

    <main class="room-grid">
      <section class="left-column">
        <div class="desk-panel">
          <div class="map-header-row">
            <div>
              <h2 style="font-size:1.12rem;color:var(--parchment-light);">
                ${
                  v.status === "solved"
                    ? "Complete Map · Thread Connected"
                    : `Your Half of the Map (${sideLabel})`
                }
              </h2>
              <p style="font-size:0.84rem;color:var(--ivory-muted);">
                ${
                  v.status === "solved"
                    ? "Both halves are united along the crimson thread."
                    : "Click any circle marker on your map to highlight its clue below."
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

          <div class="map-3d-stage">
            <div id="map-frame-slot" class="map-frame ${v.status === "solved" ? "solved" : ""}">
              ${renderMapSvg(v, state.activeLandmarkId, state.revealedHighlightIds)}
            </div>
          </div>

          <div class="map-caption-bar">
            <span>Start: <strong style="color:var(--parchment-light);">${escapeHtml(
              v.my_half.start_point.label
            )}</strong></span>
            <span>Explored: <strong class="tabular-nums" style="color:var(--parchment-light);">${
              v.my_half.discovered_landmark_ids.length
            }/${v.my_half.landmarks.length}</strong></span>
          </div>
        </div>

        <div class="desk-panel">
          <div class="map-header-row" style="margin-bottom:10px;">
            <h2 style="font-size:1.06rem;color:var(--parchment-light);">Your Private Clues</h2>
            <span class="mono" style="font-size:0.74rem;color:var(--gold);">ONLY YOU CAN SEE THESE</span>
          </div>
          <div class="clues-grid">${cluesHtml}</div>
        </div>
      </section>

      <aside class="right-column">
        <section class="desk-panel">
          <div class="stage-stepper">
            <div class="stage-step ${v.stage === 1 ? "active" : v.stage > 1 ? "done" : ""}">
              1. First Match
            </div>
            <div class="stage-step ${v.stage === 2 ? "active" : v.stage > 2 ? "done" : ""}">
              2. Second Match
            </div>
            <div class="stage-step ${v.stage === 3 ? "active" : v.stage > 3 ? "done" : ""}">
              3. Meeting Point
            </div>
          </div>

          <div class="objective-banner">${getSimpleObjective(v)}</div>

          <div class="map-header-row" style="margin-bottom:8px;">
            <h2 style="font-size:1.06rem;color:var(--parchment-light);">${escapeHtml(
              v.current_lock_title
            )}</h2>
            ${
              v.status === "playing" && v.stage <= 3
                ? `<button type="button" id="hint-btn" class="btn btn-sm btn-gold" ${
                    v.hints_used.includes(v.stage) ? "disabled" : ""
                  }>
                    ${iconSvg("hint", 14)} ${
                      v.hints_used.includes(v.stage) ? "Hint Shown" : "Get a Hint (+15s)"
                    }
                  </button>`
                : ""
            }
          </div>

          ${lockBoardHtml}

          ${
            activeHint
              ? `<div class="hint-box"><strong>Hint:</strong> ${escapeHtml(activeHint)}</div>`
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
            <h2 style="font-size:1.02rem;color:var(--parchment-light);">Partner Chat</h2>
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
              placeholder="Message your partner..."
              value="${escapeHtml(state.chatDraft)}"
            />
            <button type="submit" class="btn btn-burgundy btn-sm">
              ${iconSvg("send", 14)} Send
            </button>
          </form>
        </section>
      </aside>
    </main>
  `;
}

function attachMap3dTilt() {
  const frame = document.getElementById("map-frame-slot");
  if (!frame) return;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  if (reducedMotion) return;

  frame.addEventListener("pointermove", (e) => {
    const rect = frame.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    frame.style.setProperty("--tilt-y", `${(nx * 4).toFixed(2)}deg`);
    frame.style.setProperty("--tilt-x", `${(-ny * 3).toFixed(2)}deg`);
    frame.style.setProperty("--lamp-x", `${((nx + 0.5) * 100).toFixed(1)}%`);
    frame.style.setProperty("--lamp-y", `${((ny + 0.5) * 100).toFixed(1)}%`);
  });

  frame.addEventListener("pointerleave", () => {
    frame.style.setProperty("--tilt-y", "0deg");
    frame.style.setProperty("--tilt-x", "0deg");
    frame.style.setProperty("--lamp-x", "50%");
    frame.style.setProperty("--lamp-y", "45%");
  });
}

async function copyInviteUrl() {
  if (!state.roomView) return;
  const shareUrl = buildShareUrl(state.roomView.room_code);
  await navigator.clipboard?.writeText(shareUrl).catch(() => {});
  state.copiedNotice = true;
  render();
  setTimeout(() => {
    state.copiedNotice = false;
    render();
  }, 2000);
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

    document.getElementById("nav-demo-btn")?.addEventListener("click", openDemoModal);
    document.getElementById("hero-demo-btn")?.addEventListener("click", openDemoModal);
    document.getElementById("hero-create-btn")?.addEventListener("click", handleCreateRoom);
    document.getElementById("create-room-btn")?.addEventListener("click", handleCreateRoom);
    document.getElementById("top-create-btn")?.addEventListener("click", handleCreateRoom);
    document.getElementById("find-stranger-btn")?.addEventListener("click", handleFindStranger);
    document.getElementById("cancel-match-btn")?.addEventListener("click", cancelRandomMatch);
    document.getElementById("allow-self-toggle")?.addEventListener("change", (e) => {
      state.allowSelfMatch = Boolean(e.target.checked);
    });
    document.getElementById("join-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      handleJoinRoom();
    });

    cartographyStage.setMode("lobby");
    return;
  }

  cartographyStage.clearScrollTriggers();
  cartographyStage.setMode("room");

  document.getElementById("room-demo-btn")?.addEventListener("click", openDemoModal);
  document.getElementById("toggle-qr-btn")?.addEventListener("click", () => {
    state.showInviteDrawer = !state.showInviteDrawer;
    render();
  });

  document.getElementById("leave-room-btn")?.addEventListener("click", () => {
    clearCreds();
    state.screen = "lobby";
    cartographyStage.setMode("lobby");
    render();
  });

  document.getElementById("copy-link-btn")?.addEventListener("click", copyInviteUrl);
  document.getElementById("card-copy-link-btn")?.addEventListener("click", copyInviteUrl);

  document.querySelectorAll("[data-open-partner]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.roomView) return;
      window.open(buildShareUrl(state.roomView.room_code), "_blank", "noopener");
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

  document.querySelectorAll("[data-chat-clue]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const clueId = btn.dataset.chatClue;
      const clue = state.roomView?.my_half.clues.find((c) => c.id === clueId);
      if (clue) {
        sendAction("send_chat", { text: `Clue [${clue.badge_text}]: ${clue.riddle}` });
      }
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

  attachMap3dTilt();

  const mapSvg = document.getElementById("map-svg");
  if (mapSvg && !mapSvg.dataset.bound) {
    mapSvg.dataset.bound = "1";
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
  const fontsReady = document.fonts?.ready
    ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))])
    : Promise.resolve();

  await runCompassLoader(Promise.all([fetchHealthAndMaps(), fontsReady]));

  const saved = sessionStorage.getItem("rst_creds");
  const urlRoom = getRoomCodeFromUrl();

  if (saved) {
    const parsed = JSON.parse(saved);
    if (!urlRoom || urlRoom === parsed.room_code) {
      state.creds = parsed;
      connectRoomTransport();
      return;
    }
  }

  if (urlRoom) {
    state.joinCodeInput = urlRoom;
    await handleJoinRoom(urlRoom);
    return;
  }

  render();
}

boot();
