/**
 * Signature Interaction: Illustrated Two-Hands Thread-Matching Sequence.
 * 1. Two illustrated explorer hands appear from opposite sides.
 * 2. Both hands move toward each other.
 * 3. An illustrated crimson thread connects the two hands.
 * 4. The hands clasp together in a handshake-like connection.
 * 5. The connecting thread flares with a warm golden highlight.
 * 6. Calls `onRevealMap()` as the sequence resolves so matching map locations pulse.
 */

let activeCleanup = null;

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function playThreadMatchSequence({ title, subtitle, onRevealMap }) {
  const root = document.getElementById("thread-match-root");
  if (!root) return;

  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  root.innerHTML = `
    <div id="tm-overlay" class="tm-overlay" role="dialog" aria-modal="true" aria-label="Thread Match Sequence">
      <div class="tm-stage">
        <svg class="tm-svg" viewBox="0 0 820 330" aria-hidden="true">
          <defs>
            <radialGradient id="tm-ember-glow" cx="50%" cy="48%" r="48%">
              <stop offset="0%" stop-color="#F6B859" stop-opacity="0.55" />
              <stop offset="45%" stop-color="#C82832" stop-opacity="0.22" />
              <stop offset="100%" stop-color="#120B07" stop-opacity="0" />
            </radialGradient>
            <linearGradient id="tm-skin-left" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#E7C296" />
              <stop offset="65%" stop-color="#C99968" />
              <stop offset="100%" stop-color="#9A6A42" />
            </linearGradient>
            <linearGradient id="tm-skin-right" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#E5BE92" />
              <stop offset="65%" stop-color="#C39262" />
              <stop offset="100%" stop-color="#94653E" />
            </linearGradient>
            <linearGradient id="tm-thread-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#C82832" />
              <stop offset="50%" stop-color="#F5B452" />
              <stop offset="100%" stop-color="#C82832" />
            </linearGradient>
          </defs>

          <!-- Warm candlelight ambient field + ember dust -->
          <rect x="0" y="0" width="820" height="330" fill="url(#tm-ember-glow)" />
          <g fill="#F4C26B" opacity="0.48">
            <circle cx="385" cy="95" r="2.2" />
            <circle cx="436" cy="112" r="1.6" />
            <circle cx="410" cy="74" r="1.8" />
            <circle cx="394" cy="224" r="1.9" />
            <circle cx="445" cy="212" r="2.4" />
            <circle cx="362" cy="198" r="1.4" />
            <circle cx="468" cy="142" r="1.5" />
          </g>

          <!-- Connecting illustrated crimson thread -->
          <path
            class="tm-thread-bridge"
            d="M 155 152 C 245 128, 325 186, 410 162 C 495 138, 575 186, 665 156"
            fill="none"
            stroke="url(#tm-thread-grad)"
            stroke-width="3.6"
            stroke-linecap="round"
          />

          <!-- Left Explorer Hand (antique ink & parchment illustration) -->
          <g class="tm-hand-left">
            <!-- Sleeve & brass cuff -->
            <path d="M 18 158 L 128 142 L 136 206 L 18 228 Z" fill="#2A1B12" stroke="#140C08" stroke-width="2" />
            <path d="M 122 140 L 146 138 L 154 206 L 130 208 Z" fill="#D4B584" stroke="#3D291A" stroke-width="1.8" />
            <circle cx="137" cy="192" r="4" fill="#C99742" stroke="#4D3521" stroke-width="1.2" />

            <!-- Wrist wrap red thread -->
            <path d="M 96 146 C 118 164, 128 192, 166 202 C 194 210, 224 198, 250 176" fill="none" stroke="#C82832" stroke-width="3" stroke-linecap="round" />

            <!-- Palm & articulated fingers reaching right -->
            <path
              d="M 146 146 C 185 132, 232 126, 272 132 L 328 138 C 338 140, 340 152, 328 154 L 278 153 L 348 156 C 360 157, 360 170, 347 171 L 280 172 L 340 177 C 351 179, 349 191, 336 191 L 276 189 L 316 196 C 325 199, 322 209, 310 208 L 246 202 C 212 202, 178 206, 152 200 Z"
              fill="url(#tm-skin-left)"
              stroke="#3B2415"
              stroke-width="2.1"
              stroke-linejoin="round"
            />
            <!-- Thumb arching above palm -->
            <path
              d="M 218 134 C 242 114, 278 112, 304 126 C 312 131, 307 142, 295 140 C 276 136, 252 138, 236 146"
              fill="url(#tm-skin-left)"
              stroke="#3B2415"
              stroke-width="2"
              stroke-linecap="round"
            />
            <!-- Ink knuckle & hatching lines -->
            <path d="M 240 156 Q 260 154 275 156 M 242 174 Q 262 173 276 174 M 238 190 Q 258 189 270 190" fill="none" stroke="#5A3923" stroke-width="1.3" opacity="0.7" />
          </g>

          <!-- Right Explorer Hand (mirrored antique ink & parchment illustration) -->
          <g class="tm-hand-right">
            <!-- Sleeve & brass cuff -->
            <path d="M 802 158 L 692 142 L 684 206 L 802 228 Z" fill="#2A1B12" stroke="#140C08" stroke-width="2" />
            <path d="M 698 140 L 674 138 L 666 206 L 690 208 Z" fill="#D4B584" stroke="#3D291A" stroke-width="1.8" />
            <circle cx="683" cy="192" r="4" fill="#C99742" stroke="#4D3521" stroke-width="1.2" />

            <!-- Wrist wrap red thread -->
            <path d="M 724 148 C 702 168, 688 194, 650 200 C 622 204, 592 194, 566 174" fill="none" stroke="#C82832" stroke-width="3" stroke-linecap="round" />

            <!-- Palm & articulated fingers reaching left -->
            <path
              d="M 674 146 C 635 132, 588 126, 548 132 L 492 138 C 482 140, 480 152, 492 154 L 542 153 L 472 156 C 460 157, 460 170, 473 171 L 540 172 L 480 177 C 469 179, 471 191, 484 191 L 544 189 L 504 196 C 495 199, 498 209, 510 208 L 574 202 C 608 202, 642 206, 668 200 Z"
              fill="url(#tm-skin-right)"
              stroke="#3B2415"
              stroke-width="2.1"
              stroke-linejoin="round"
            />
            <!-- Thumb arching above palm -->
            <path
              d="M 602 134 C 578 114, 542 112, 516 126 C 508 131, 513 142, 525 140 C 544 136, 568 138, 584 146"
              fill="url(#tm-skin-right)"
              stroke="#3B2415"
              stroke-width="2"
              stroke-linecap="round"
            />
            <!-- Ink knuckle & hatching lines -->
            <path d="M 580 156 Q 560 154 545 156 M 578 174 Q 558 173 544 174 M 582 190 Q 562 189 550 190" fill="none" stroke="#5A3923" stroke-width="1.3" opacity="0.7" />
          </g>

          <!-- Handshake spark & golden knot flare -->
          <g class="tm-spark" transform="translate(410, 162)">
            <circle cx="0" cy="0" r="40" fill="url(#tm-ember-glow)" />
            <circle cx="0" cy="0" r="18" fill="none" stroke="#F5C366" stroke-width="1.8" stroke-dasharray="4 3" />
            <path d="M 0 -24 L 4 -5 L 24 0 L 4 5 L 0 24 L -4 5 L -24 0 L -4 -5 Z" fill="#FFF3CF" />
          </g>
        </svg>

        <div class="tm-caption">
          <h3 class="tm-title">${escapeHtml(title)}</h3>
          <p class="tm-sub">${escapeHtml(subtitle)}</p>
          <button type="button" id="tm-continue-btn" class="btn btn-parchment btn-sm">
            Reveal on Chart
          </button>
        </div>
      </div>
    </div>
  `;

  const overlay = document.getElementById("tm-overlay");
  const timers = [];
  let finished = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    timers.forEach((t) => clearTimeout(t));
    if (overlay) {
      overlay.classList.remove("active");
    }
    setTimeout(() => {
      root.innerHTML = "";
      onRevealMap?.();
    }, 320);
  };

  activeCleanup = () => {
    timers.forEach((t) => clearTimeout(t));
    root.innerHTML = "";
  };

  document.getElementById("tm-continue-btn")?.addEventListener("click", finish);
  overlay?.addEventListener("click", (ev) => {
    if (ev.target === overlay) finish();
  });

  // Staged choreography across steps 1-6
  requestAnimationFrame(() => {
    overlay?.classList.add("active");
  });
  timers.push(setTimeout(() => overlay?.classList.add("phase-approach"), 80));
  timers.push(setTimeout(() => overlay?.classList.add("phase-thread"), 620));
  timers.push(setTimeout(() => overlay?.classList.add("phase-clasp"), 1260));
  timers.push(setTimeout(finish, 2900));
}
