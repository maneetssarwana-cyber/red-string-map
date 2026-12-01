import * as THREE from "/static/vendor/three.module.min.js";

/**
 * Signature Cinematic Sequence: Sculpted 3D Chiaroscuro Hands + Lit Silk Thread Connection.
 * Uses Three.js to render two extruded/beveled sculptural hand silhouettes entering from opposite
 * wings, connected by a dynamic burgundy-gold 3D TubeGeometry silk filament that illuminates on contact,
 * then descends smoothly to highlight the matching locations on the map.
 */

let activeCleanup = null;

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildSculptedHandShape() {
  const s = new THREE.Shape();
  // Refined anatomical reaching hand silhouette (wrist on left, fingers pointing right)
  s.moveTo(-1.35, -0.34);
  s.lineTo(-0.55, -0.32);
  // Heel of palm -> pinky -> ring -> middle -> index
  s.bezierCurveTo(-0.25, -0.36, 0.08, -0.34, 0.35, -0.26);
  s.bezierCurveTo(0.62, -0.28, 0.82, -0.26, 0.84, -0.19);
  s.bezierCurveTo(0.85, -0.13, 0.62, -0.12, 0.44, -0.12);
  // Ring finger
  s.bezierCurveTo(0.75, -0.12, 1.02, -0.1, 1.04, -0.02);
  s.bezierCurveTo(1.05, 0.04, 0.74, 0.05, 0.48, 0.04);
  // Middle finger (longest reach)
  s.bezierCurveTo(0.85, 0.05, 1.15, 0.07, 1.17, 0.14);
  s.bezierCurveTo(1.18, 0.21, 0.84, 0.21, 0.46, 0.2);
  // Index finger
  s.bezierCurveTo(0.78, 0.22, 1.02, 0.25, 1.03, 0.32);
  s.bezierCurveTo(1.04, 0.38, 0.72, 0.39, 0.32, 0.35);
  // Thumb arching softly upward
  s.bezierCurveTo(0.18, 0.46, 0.36, 0.62, 0.46, 0.68);
  s.bezierCurveTo(0.51, 0.73, 0.42, 0.79, 0.3, 0.74);
  s.bezierCurveTo(0.06, 0.64, -0.18, 0.45, -0.52, 0.35);
  s.lineTo(-1.35, 0.3);
  s.closePath();
  return s;
}

export function playThreadMatchSequence({ title, subtitle, onRevealMap }) {
  const root = document.getElementById("thread-match-root");
  if (!root) return;

  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

  root.innerHTML = `
    <div id="tm-overlay" class="tm-overlay" role="dialog" aria-modal="true" aria-label="Thread Match Sequence">
      <div class="tm-stage">
        <div id="tm-canvas-wrap" class="tm-canvas-wrap"></div>
        <div class="tm-caption">
          <h3 class="tm-title">${escapeHtml(title)}</h3>
          <p class="tm-sub">${escapeHtml(subtitle)}</p>
          <button type="button" id="tm-continue-btn" class="btn btn-parchment btn-sm">
            Continue to Chart
          </button>
        </div>
      </div>
    </div>
  `;

  const overlay = document.getElementById("tm-overlay");
  const wrap = document.getElementById("tm-canvas-wrap");

  let finished = false;
  let rafId = null;
  let renderer = null;
  let autoTimer = null;
  const disposables = [];

  const cleanupThree = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    disposables.forEach((d) => d.dispose?.());
    if (renderer) {
      renderer.dispose();
      renderer = null;
    }
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    if (autoTimer) clearTimeout(autoTimer);
    overlay?.classList.remove("active");
    setTimeout(() => {
      cleanupThree();
      root.innerHTML = "";
      onRevealMap?.();
    }, 340);
  };

  activeCleanup = () => {
    if (autoTimer) clearTimeout(autoTimer);
    cleanupThree();
    root.innerHTML = "";
  };

  document.getElementById("tm-continue-btn")?.addEventListener("click", finish);
  overlay?.addEventListener("click", (ev) => {
    if (ev.target === overlay) finish();
  });

  requestAnimationFrame(() => overlay?.classList.add("active"));

  // Build Three.js 3D Hands & Silk Thread scene inside wrap
  if (wrap && !reducedMotion) {
    try {
      const width = wrap.clientWidth || 840;
      const height = wrap.clientHeight || 340;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, width / Math.max(1, height), 0.1, 40);
      camera.position.set(0, 0.1, 6.2);

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      wrap.appendChild(renderer.domElement);

      // Chiaroscuro Lighting
      const ambient = new THREE.AmbientLight(0xd9c7a4, 0.45);
      const centerCandle = new THREE.PointLight(0xffbe6b, 4.5, 16, 1.4);
      centerCandle.position.set(0, 0.15, 2.2);
      const rimTop = new THREE.DirectionalLight(0xe0bb71, 1.4);
      rimTop.position.set(0, 3.5, -2.0);
      scene.add(ambient, centerCandle, rimTop);

      // Sculpted beveled 3D Hand geometry
      const handShape = buildSculptedHandShape();
      const handGeo = new THREE.ExtrudeGeometry(handShape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelSegments: 4,
        steps: 1,
        bevelSize: 0.045,
        bevelThickness: 0.045,
      });
      handGeo.center();

      const handMat = new THREE.MeshStandardMaterial({
        color: 0xc9a97d,
        roughness: 0.62,
        metalness: 0.18,
      });
      const cuffGeo = new THREE.BoxGeometry(0.95, 0.82, 0.28);
      const cuffMat = new THREE.MeshStandardMaterial({
        color: 0x1b1612,
        roughness: 0.78,
        metalness: 0.12,
      });
      const buttonGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.3, 18);
      const buttonMat = new THREE.MeshStandardMaterial({
        color: 0xc49b4b,
        metalness: 0.85,
        roughness: 0.25,
      });

      const leftHandGroup = new THREE.Group();
      const leftHandMesh = new THREE.Mesh(handGeo, handMat);
      const leftCuff = new THREE.Mesh(cuffGeo, cuffMat);
      leftCuff.position.set(-1.35, -0.03, 0);
      const leftBtn = new THREE.Mesh(buttonGeo, buttonMat);
      leftBtn.rotation.x = Math.PI / 2;
      leftBtn.position.set(-1.12, -0.22, 0);
      leftHandGroup.add(leftHandMesh, leftCuff, leftBtn);
      leftHandGroup.position.set(-3.4, -0.05, 0);
      leftHandGroup.rotation.set(0.08, 0.22, -0.05);

      const rightHandGroup = new THREE.Group();
      const rightHandMesh = new THREE.Mesh(handGeo, handMat);
      const rightCuff = new THREE.Mesh(cuffGeo, cuffMat);
      rightCuff.position.set(-1.35, -0.03, 0);
      const rightBtn = new THREE.Mesh(buttonGeo, buttonMat);
      rightBtn.rotation.x = Math.PI / 2;
      rightBtn.position.set(-1.12, -0.22, 0);
      rightHandGroup.add(rightHandMesh, rightCuff, rightBtn);
      rightHandGroup.scale.x = -1;
      rightHandGroup.position.set(3.4, 0.05, 0.08);
      rightHandGroup.rotation.set(-0.06, -0.22, 0.05);

      scene.add(leftHandGroup, rightHandGroup);

      // 3D Burgundy Silk Thread (dynamic TubeGeometry rebuilt smoothly per approach frame)
      const threadMat = new THREE.MeshStandardMaterial({
        color: 0x8a1f29,
        emissive: 0x4f0e14,
        emissiveIntensity: 0.9,
        roughness: 0.32,
        metalness: 0.28,
      });
      let threadGeo = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-2.4, -0.1, 0.14),
          new THREE.Vector3(0, -0.35, 0.2),
          new THREE.Vector3(2.4, 0.1, 0.16),
        ]),
        48,
        0.022,
        10,
        false
      );
      const threadMesh = new THREE.Mesh(threadGeo, threadMat);
      scene.add(threadMesh);

      // Golden convergence halo at center
      const haloGeo = new THREE.RingGeometry(0.16, 0.22, 48);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xe0bb71,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.position.set(0, 0.05, 0.26);
      scene.add(haloMesh);

      // Fine candle motes
      const moteCount = 65;
      const motePos = new Float32Array(moteCount * 3);
      for (let i = 0; i < moteCount; i++) {
        motePos[i * 3] = (Math.random() - 0.5) * 6;
        motePos[i * 3 + 1] = (Math.random() - 0.5) * 3;
        motePos[i * 3 + 2] = (Math.random() - 0.5) * 1.5;
      }
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
      const moteMat = new THREE.PointsMaterial({
        color: 0xe0bb71,
        size: 0.032,
        transparent: true,
        opacity: 0.55,
      });
      const motes = new THREE.Points(moteGeo, moteMat);
      scene.add(motes);

      disposables.push(
        handGeo,
        handMat,
        cuffGeo,
        cuffMat,
        buttonGeo,
        buttonMat,
        threadMat,
        haloGeo,
        haloMat,
        moteGeo,
        moteMat
      );

      // Choreograph with GSAP timeline
      const animState = { progress: 0, glow: 0 };
      const gsap = window.gsap;
      if (gsap) {
        const tl = gsap.timeline();
        tl.to(animState, { progress: 1, duration: 1.55, ease: "power3.out" })
          .to(animState, { glow: 1, duration: 0.65, ease: "power2.out" }, "-=0.35");
      } else {
        animState.progress = 1;
        animState.glow = 1;
      }

      const clock = new THREE.Clock();
      const tick = () => {
        if (finished || !renderer) return;
        rafId = requestAnimationFrame(tick);
        const t = clock.elapsedTime;
        const p = animState.progress;
        const g = animState.glow;

        // Hands approach from ±3.4 to ±0.88 (graceful overlapping finger clasp)
        const lx = -3.4 + p * 2.52;
        const rx = 3.4 - p * 2.52;
        leftHandGroup.position.x = lx;
        rightHandGroup.position.x = rx;
        leftHandGroup.rotation.y = 0.28 - p * 0.18;
        rightHandGroup.rotation.y = -0.28 + p * 0.18;

        // Rebuild dynamic catenary thread between finger anchors
        const slack = (1 - p) * 0.42;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(lx - 0.5, -0.05, 0.14),
          new THREE.Vector3(lx + 0.55, 0.06, 0.18),
          new THREE.Vector3(0, 0.03 - slack, 0.22),
          new THREE.Vector3(rx - 0.55, 0.06, 0.18),
          new THREE.Vector3(rx + 0.5, 0.04, 0.14),
        ]);
        const nextGeo = new THREE.TubeGeometry(curve, 44, 0.02 + g * 0.009, 10, false);
        threadGeo.dispose();
        threadGeo = nextGeo;
        threadMesh.geometry = threadGeo;

        threadMat.emissive.setHex(g > 0.2 ? 0xc49b4b : 0x4f0e14);
        threadMat.emissiveIntensity = 0.8 + g * 1.4;
        centerCandle.intensity = 4.0 + g * 3.8 + Math.sin(t * 5) * 0.35;

        haloMat.opacity = g * 0.78;
        const haloScale = 0.7 + g * 1.15;
        haloMesh.scale.set(haloScale, haloScale, 1);

        motes.rotation.z = t * 0.06;
        camera.position.z = 6.2 - p * 0.55;

        renderer.render(scene, camera);
      };
      tick();
    } catch {
      // Fall back cleanly to caption-only overlay if WebGL fails
    }
  }

  autoTimer = setTimeout(finish, reducedMotion ? 1600 : 3200);
}
