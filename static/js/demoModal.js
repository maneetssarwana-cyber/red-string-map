/**
 * 3-Step Interactive Demo Walkthrough (<60s): lets visitors practice discovering a clue,
 * pairing with a partner's example clue, and pinning the meeting point without faking matchmaking.
 */
export function openInteractiveDemo({ onStartRealMatch }) {
  const root = document.getElementById("demo-modal-root");
  if (!root) return;

  let step = 1; // 1 | 2 | 3 | 4 (complete)
  let feedback = "";

  const close = () => {
    root.innerHTML = "";
  };

  const renderDemo = () => {
    const miniSvg = (() => {
      const showThread = step === 4;
      const pulseLandmark = step === 1;
      const showPins = step === 3 || step === 4;
      return `
        <svg class="demo-mini-svg" viewBox="0 0 480 230" role="img" aria-label="Interactive demo map">
          <image href="/static/assets/map_west_parchment.webp" x="10" y="10" width="228" height="210" preserveAspectRatio="none" />
          <image href="/static/assets/map_east_parchment.webp" x="242" y="10" width="228" height="210" preserveAspectRatio="none" opacity="${
            step === 4 ? "1" : "0.28"
          }" />
          <line x1="240" y1="12" x2="240" y2="218" stroke="rgba(196,155,75,0.45)" stroke-dasharray="5 5" stroke-width="1.4" />

          <!-- West clickable landmark in Step 1 -->
          <g id="demo-landmark-btn" transform="translate(88, 72)" style="cursor:${
            step === 1 ? "pointer" : "default"
          };">
            ${
              pulseLandmark
                ? `<circle cx="0" cy="0" r="22" fill="none" stroke="#c49b4b" stroke-width="2" class="vintage-reveal-ring" />`
                : ""
            }
            <circle cx="0" cy="0" r="14" fill="${
              step > 1 ? "#d6ded0" : "#f1eae0"
            }" stroke="#535e48" stroke-width="2" />
            <path d="M-4 6 L-2 -5 L2 -5 L4 6 Z M-5 6 L5 6" fill="none" stroke="#535e48" stroke-width="1.6" />
            <rect x="-54" y="18" width="108" height="18" rx="3" fill="rgba(234,224,203,0.95)" stroke="rgba(22,19,16,0.3)" />
            <text x="0" y="30.5" text-anchor="middle" font-size="9.5" font-weight="600" fill="#161310" font-family="Figtree, sans-serif">Ochre Lighthouse</text>
          </g>

          ${
            showPins
              ? `
            <g class="demo-seam-pin" data-demo-pin="wrong1" transform="translate(240, 56)" style="cursor:pointer;">
              <circle cx="0" cy="0" r="7" fill="#eae0cb" stroke="#4a3f33" stroke-width="1.8" />
              <rect x="-112" y="-10" width="98" height="19" rx="3" fill="rgba(234,224,203,0.95)" />
              <text x="-63" y="3" text-anchor="middle" font-size="9.5" font-weight="600" fill="#161310" font-family="Figtree, sans-serif">I. North Rocks</text>
            </g>
            <g class="demo-seam-pin" data-demo-pin="right" transform="translate(240, 118)" style="cursor:pointer;">
              ${
                step === 3
                  ? `<circle cx="0" cy="0" r="18" fill="none" stroke="#c49b4b" stroke-width="1.8" class="vintage-reveal-ring" />`
                  : ""
              }
              <circle cx="0" cy="0" r="8" fill="${
                step === 4 ? "#741d25" : "#eae0cb"
              }" stroke="#c49b4b" stroke-width="2" />
              <rect x="-126" y="-10" width="112" height="19" rx="3" fill="${
                step === 4 ? "#741d25" : "rgba(234,224,203,0.95)"
              }" />
              <text x="-70" y="3" text-anchor="middle" font-size="9.5" font-weight="600" fill="${
                step === 4 ? "#f1eae0" : "#161310"
              }" font-family="Figtree, sans-serif">III. Heron &amp; Pine</text>
            </g>
          `
              : ""
          }

          ${
            showThread
              ? `
            <path d="M 55 140 C 125 105, 190 132, 240 118 C 300 105, 365 145, 425 136" fill="none" stroke="#c49b4b" stroke-width="6" opacity="0.4" class="red-thread-path" />
            <path d="M 55 140 C 125 105, 190 132, 240 118 C 300 105, 365 145, 425 136" fill="none" stroke="#741d25" stroke-width="3" class="red-thread-path" />
            <circle cx="55" cy="140" r="5" fill="#535e48" stroke="#f1eae0" stroke-width="1.5" />
            <circle cx="425" cy="136" r="5" fill="#741d25" stroke="#f1eae0" stroke-width="1.5" />
          `
              : ""
          }
        </svg>
      `;
    })();

    const stepBody = (() => {
      if (step === 1) {
        return `
          <div class="demo-step-card">
            <div class="mono" style="font-size:0.72rem;color:var(--gold);">STEP 1 OF 3 · EXPLORE YOUR HALF</div>
            <h4 style="font-size:1.12rem;color:var(--ivory);margin:6px 0;">You only see the West half of the map.</h4>
            <p style="font-size:0.9rem;color:var(--ivory-muted);margin-bottom:12px;">
              Click the pulsing <strong>Ochre Lighthouse</strong> marker on the map to uncover your first clue.
            </p>
            <button type="button" id="demo-discover-fallback" class="btn btn-sm btn-gold">
              Click Ochre Lighthouse (or click here)
            </button>
          </div>
        `;
      }
      if (step === 2) {
        return `
          <div class="demo-step-card">
            <div class="mono" style="font-size:0.72rem;color:var(--gold);">STEP 2 OF 3 · COMBINE CLUES</div>
            <h4 style="font-size:1.12rem;color:var(--ivory);margin:6px 0;">Clue Found: "Bell III"</h4>
            <p style="font-size:0.9rem;color:var(--ivory-muted);margin-bottom:10px;">
              In a real game, your partner chats their clue (e.g. <strong>"Tide Gate IV"</strong>). Click <strong>Use Clue: Bell III</strong> to pair them together!
            </p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <span class="pill pill-olive">Partner Sent: Tide IV</span>
              <button type="button" id="demo-pair-btn" class="btn btn-sm btn-burgundy">
                Use Clue: Bell III
              </button>
            </div>
          </div>
        `;
      }
      if (step === 3) {
        return `
          <div class="demo-step-card">
            <div class="mono" style="font-size:0.72rem;color:var(--gold);">STEP 3 OF 3 · PIN THE MEETING POINT</div>
            <h4 style="font-size:1.12rem;color:var(--ivory);margin:6px 0;">Deduction: Odd Numeral III + Heron Crest</h4>
            <p style="font-size:0.9rem;color:var(--ivory-muted);margin-bottom:10px;">
              Click <strong>III. Heron &amp; Pine</strong> on the center seam of the map to tie the connecting thread!
            </p>
            <button type="button" id="demo-pin-fallback" class="btn btn-sm btn-burgundy">
              Pin III. Heron &amp; Pine
            </button>
          </div>
        `;
      }
      return `
        <div class="demo-step-card" style="border-color:var(--olive-bright);">
          <div class="mono" style="font-size:0.72rem;color:var(--olive-soft);">DEMO COMPLETE</div>
          <h4 style="font-size:1.15rem;color:var(--gold-bright);margin:6px 0;">The two halves unite!</h4>
          <p style="font-size:0.9rem;color:var(--ivory-muted);margin-bottom:12px;">
            That's the entire loop: <strong>Explore → Combine Clues → Pin the Meeting Point</strong>. Ready to play with a real partner?
          </p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="demo-go-play" class="btn btn-sm btn-burgundy">
              Start Real Game
            </button>
            <button type="button" id="demo-restart" class="btn btn-sm">
              Replay Demo
            </button>
          </div>
        </div>
      `;
    })();

    root.innerHTML = `
      <div id="demo-backdrop" class="tm-overlay active" role="dialog" aria-modal="true" aria-label="Interactive Walkthrough">
        <div class="demo-dialog">
          <div class="demo-header">
            <div>
              <span class="pill pill-gold">Practice Walkthrough · 60s</span>
              <h3 style="font-size:1.25rem;color:var(--ivory);margin-top:6px;">How to Play</h3>
            </div>
            <button type="button" id="demo-close-btn" class="btn btn-sm">Close</button>
          </div>
          <div class="demo-map-wrap">${miniSvg}</div>
          ${
            feedback
              ? `<div class="status-banner error" style="margin-bottom:10px;"><span>${feedback}</span></div>`
              : ""
          }
          ${stepBody}
        </div>
      </div>
    `;

    document.getElementById("demo-close-btn")?.addEventListener("click", close);
    document.getElementById("demo-backdrop")?.addEventListener("click", (e) => {
      if (e.target?.id === "demo-backdrop") close();
    });

    const advanceStep1 = () => {
      if (step === 1) {
        feedback = "";
        step = 2;
        renderDemo();
      }
    };
    document.getElementById("demo-landmark-btn")?.addEventListener("click", advanceStep1);
    document.getElementById("demo-discover-fallback")?.addEventListener("click", advanceStep1);

    document.getElementById("demo-pair-btn")?.addEventListener("click", () => {
      feedback = "";
      step = 3;
      renderDemo();
    });

    const solveStep3 = () => {
      feedback = "";
      step = 4;
      renderDemo();
    };
    document.getElementById("demo-pin-fallback")?.addEventListener("click", solveStep3);
    document.querySelectorAll("[data-demo-pin]").forEach((el) => {
      el.addEventListener("click", () => {
        if (el.dataset.demoPin === "right") {
          solveStep3();
        } else {
          feedback = "Not I. North Rocks — try III. Heron & Pine!";
          renderDemo();
        }
      });
    });

    document.getElementById("demo-restart")?.addEventListener("click", () => {
      step = 1;
      feedback = "";
      renderDemo();
    });
    document.getElementById("demo-go-play")?.addEventListener("click", () => {
      close();
      onStartRealMatch?.();
    });
  };

  renderDemo();
}
