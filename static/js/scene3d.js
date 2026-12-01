let THREE = null;

async function loadThree() {
  if (THREE) return THREE;
  THREE = await import("https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.min.js");
  return THREE;
}

/**
 * Persistent Three.js WebGL stage for the Dark Academia x Vintage Cartography landing experience.
 * Provides bump-mapped 3D torn parchment reliefs, brass astrolabe rings, candlelight tracking,
 * GSAP ScrollTrigger camera choreography, and live matchmaking state animations.
 */
class CartographyStage {
  constructor() {
    this.canvas = document.getElementById("webgl-stage");
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    this.mode = "lobby"; // "lobby" | "room"
    this.matchState = "idle"; // "idle" | "searching" | "matched"
    this.pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    this.scrollProgress = 0;
    this.rafId = null;
    this.ready = false;
    this.scrollTriggers = [];

    if (!this.canvas) return;
    this._boot();
  }

  async _boot() {
    try {
      await loadThree();
      this._initThree();
      this.ready = true;
      this.setMode(this.mode);
      if (this.mode === "lobby") {
        this.setupLandingScroll();
      }
    } catch {
      this.ready = false;
    }
  }

  _initThree() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0f0e0d, 0.085);

    this.camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      60
    );
    this.camera.position.set(0, 0.05, 6.2);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    // Chiaroscuro Lighting
    const ambient = new THREE.AmbientLight(0xdfd0b2, 0.52);
    this.scene.add(ambient);

    this.candleLight = new THREE.PointLight(0xffbd6f, 3.4, 22, 1.5);
    this.candleLight.position.set(0.5, 0.9, 3.6);
    this.scene.add(this.candleLight);

    const rimLight = new THREE.DirectionalLight(0x8899a6, 0.45);
    rimLight.position.set(-4, 3, 2);
    this.scene.add(rimLight);

    const burgundyAccent = new THREE.PointLight(0x9e2b36, 1.1, 14, 1.8);
    burgundyAccent.position.set(0, -1.8, 2.2);
    this.scene.add(burgundyAccent);

    // Master diorama group
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    const loader = new THREE.TextureLoader();

    const makeCurvedPlane = (w, h, curveSign) => {
      const geo = new THREE.PlaneGeometry(w, h, 24, 24);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const ripple = Math.sin(x * 1.4) * 0.055 * curveSign + Math.cos(y * 1.1) * 0.03;
        pos.setZ(i, ripple);
      }
      geo.computeVertexNormals();
      return geo;
    };

    const westTex = loader.load("/static/assets/map_west_parchment.webp");
    westTex.colorSpace = THREE.SRGBColorSpace;
    this.westMat = new THREE.MeshStandardMaterial({
      map: westTex,
      bumpMap: westTex,
      bumpScale: 0.038,
      roughness: 0.86,
      metalness: 0.06,
      transparent: true,
      opacity: 0.94,
    });
    this.westMesh = new THREE.Mesh(makeCurvedPlane(2.45, 2.86, 1), this.westMat);
    this.westMesh.position.set(-1.62, 0.08, 0.1);
    this.westMesh.rotation.set(0.06, 0.22, 0.03);
    this.worldGroup.add(this.westMesh);

    const eastTex = loader.load("/static/assets/map_east_parchment.webp");
    eastTex.colorSpace = THREE.SRGBColorSpace;
    this.eastMat = new THREE.MeshStandardMaterial({
      map: eastTex,
      bumpMap: eastTex,
      bumpScale: 0.038,
      roughness: 0.86,
      metalness: 0.06,
      transparent: true,
      opacity: 0.94,
    });
    this.eastMesh = new THREE.Mesh(makeCurvedPlane(2.35, 2.86, -1), this.eastMat);
    this.eastMesh.position.set(1.62, -0.06, -0.05);
    this.eastMesh.rotation.set(-0.04, -0.22, -0.025);
    this.worldGroup.add(this.eastMesh);

    // Brass Astrolabe Rings behind the seam
    this.astrolabeGroup = new THREE.Group();
    this.astrolabeGroup.position.set(0, 0, -0.9);
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc49b4b,
      metalness: 0.82,
      roughness: 0.28,
      transparent: true,
      opacity: 0.72,
    });
    this.outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.015, 12, 96), brassMat);
    this.innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.011, 12, 80), brassMat);
    this.innerRing.rotation.x = 0.55;
    this.astrolabeGroup.add(this.outerRing, this.innerRing);
    this.worldGroup.add(this.astrolabeGroup);

    // Burgundy Silk Thread spanning across the seam
    const threadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.35, -0.18, 0.32),
      new THREE.Vector3(-0.45, 0.14, 0.56),
      new THREE.Vector3(0.0, 0.02, 0.65),
      new THREE.Vector3(0.45, -0.1, 0.54),
      new THREE.Vector3(1.35, 0.12, 0.24),
    ]);
    this.threadMat = new THREE.MeshStandardMaterial({
      color: 0x7e1e27,
      emissive: 0x3b0b10,
      emissiveIntensity: 0.9,
      roughness: 0.35,
      metalness: 0.22,
    });
    this.threadMesh = new THREE.Mesh(
      new THREE.TubeGeometry(threadCurve, 64, 0.016, 10, false),
      this.threadMat
    );
    this.worldGroup.add(this.threadMesh);

    // Atmospheric candlelit dust particles
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 9.5;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 6.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 3.5;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xe0bb71,
      size: 0.028,
      transparent: true,
      opacity: 0.45,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);

    window.addEventListener("resize", () => this._onResize());
    window.addEventListener(
      "pointermove",
      (ev) => {
        this.pointer.targetX = (ev.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        this.pointer.targetY = -(ev.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      },
      { passive: true }
    );

    this.clock = new THREE.Clock();
    this._animate();
  }

  _onResize() {
    if (!this.ready) return;
    this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  setMode(mode) {
    this.mode = mode;
    if (!this.ready) return;
    if (this.canvas) {
      this.canvas.style.opacity = mode === "room" ? "0.22" : "1";
    }
  }

  setMatchState(nextState) {
    this.matchState = nextState;
  }

  setupLandingScroll() {
    this.clearScrollTriggers();
    if (!this.ready || this.reducedMotion) return;
    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    if (!gsap || !ScrollTrigger) return;

    gsap.registerPlugin(ScrollTrigger);

    // Subtle progressive chapter reveals
    document.querySelectorAll(".chapter-folio").forEach((el) => {
      const tween = gsap.fromTo(
        el,
        { opacity: 0.25, y: 28 },
        {
          opacity: 1,
          y: 0,
          duration: 0.7,
          ease: "power2.out",
          scrollTrigger: {
            trigger: el,
            start: "top 82%",
            end: "top 45%",
            scrub: 0.8,
          },
        }
      );
      if (tween.scrollTrigger) this.scrollTriggers.push(tween.scrollTrigger);
    });

    // Camera choreography tied to page scroll
    const camTl = gsap.timeline({
      scrollTrigger: {
        trigger: "#landing-story",
        start: "top top",
        end: "bottom bottom",
        scrub: 1.2,
      },
    });

    camTl
      .to(this.camera.position, { x: -0.95, y: 0.15, z: 4.5, ease: "power1.inOut" })
      .to(this.westMesh.rotation, { y: 0.08, x: 0.02, ease: "power1.inOut" }, "<")
      .to(this.camera.position, { x: 0.95, y: -0.05, z: 4.45, ease: "power1.inOut" })
      .to(this.eastMesh.rotation, { y: -0.08, x: -0.02, ease: "power1.inOut" }, "<")
      .to(this.camera.position, { x: 0, y: 0, z: 5.8, ease: "power1.inOut" })
      .to(this.westMesh.position, { x: -1.18, ease: "power1.inOut" }, "<")
      .to(this.eastMesh.position, { x: 1.18, ease: "power1.inOut" }, "<");

    if (camTl.scrollTrigger) this.scrollTriggers.push(camTl.scrollTrigger);
  }

  clearScrollTriggers() {
    this.scrollTriggers.forEach((st) => st.kill());
    this.scrollTriggers = [];
  }

  _animate() {
    this.rafId = requestAnimationFrame(() => this._animate());
    if (!this.ready || document.hidden) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    if (!this.reducedMotion) {
      this.pointer.x += (this.pointer.targetX - this.pointer.x) * 0.06;
      this.pointer.y += (this.pointer.targetY - this.pointer.y) * 0.06;

      this.candleLight.position.x = this.pointer.x * 2.4 + Math.sin(elapsed * 0.8) * 0.2;
      this.candleLight.position.y = this.pointer.y * 1.4 + 0.6;

      this.worldGroup.rotation.y = this.pointer.x * 0.075;
      this.worldGroup.rotation.x = -this.pointer.y * 0.045;

      const spinSpeed = this.matchState === "searching" ? 0.85 : 0.12;
      this.outerRing.rotation.z += dt * spinSpeed;
      this.innerRing.rotation.y -= dt * spinSpeed * 1.35;

      if (this.matchState === "searching") {
        this.threadMat.emissiveIntensity = 1.2 + Math.sin(elapsed * 4.5) * 0.55;
      } else {
        this.threadMat.emissiveIntensity = 0.75 + Math.sin(elapsed * 1.4) * 0.18;
      }

      this.dustPoints.rotation.y = elapsed * 0.02;
    }

    this.renderer.render(this.scene, this.camera);
  }
}

export const cartographyStage = new CartographyStage();
