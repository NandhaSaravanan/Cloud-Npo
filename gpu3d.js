/*
  GPU package in WebGL, pinned behind the story steps.
  Scroll position picks a step; each step sets the camera, how far the package
  is taken apart, and which part is pulled out. Hover lifts and labels a part,
  drag turns the package. Core load comes from main.js (window.noeduRig) when
  present, otherwise from a local simulation.

  Modelled loosely on a datacenter GPU package: organic substrate with a
  stiffener ring, silicon interposer, one large die flanked by four HBM stacks,
  underfill fillets, decoupling caps and a BGA ball field underneath.
*/
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const stage = document.querySelector(".hero-3d");
const canvas = stage && stage.querySelector(".gpu3d");
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Hero framing. az/el: camera angle (rad) · zoom: distance multiplier ·
   shift: horizontal offset as a share of the view so the copy has room (desktop only) */
const VIEW = { az: 0.72, el: 0.32, zoom: 1.22, shift: 0.24 };

/* Die floorplan, in die-texture UV space (0..1). 8 x 8 SMs in two halves around an L2 band,
   HBM PHY strips down the left and right edges. */
const FP = { padX: 0.085, padY: 0.06, l2: 0.085, gap: 0.012 };
function smRect(row, col) {
  const w = (1 - FP.padX * 2 - FP.gap * 7) / 8;
  const h = (1 - FP.padY * 2 - FP.l2 - FP.gap * 6) / 8;
  const x = FP.padX + col * (w + FP.gap);
  const y = FP.padY + row * (h + FP.gap) + (row >= 4 ? FP.l2 - FP.gap : 0);
  return { x, y, w, h };
}

if (canvas) {
  try { init(); } catch (e) { console.warn("gpu3d:", e); /* page still reads fine without the model */ }
}

function init() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const aniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.75;

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);
  const target = new THREE.Vector3();

  /* ---- Lights: warm key, cool green rim, soft fill, glow from the die ---- */
  scene.add(new THREE.HemisphereLight(0xdfe8e0, 0x080a08, 0.3));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
  key.position.set(-7, 14, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
  key.shadow.radius = 6;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xa8f0c6, 1.4);
  rim.position.set(9, 4, -10);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xc9d6ff, 0.35);
  fill.position.set(10, 6, 12);
  scene.add(fill);
  const glow = new THREE.PointLight(0x4ade80, 4, 9, 2);
  scene.add(glow);

  const tex = (cv, srgb = true) => {
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    return t;
  };
  const rbox = (w, h, d, r, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, h / 2 - 0.001));

  /* ---- Materials ---- */
  const tin = new THREE.MeshStandardMaterial({ color: 0xd4d7d1, metalness: 1, roughness: 0.25 });
  const solder = new THREE.MeshStandardMaterial({ color: 0xbfc3bc, metalness: 1, roughness: 0.3 });
  const ceramic = new THREE.MeshStandardMaterial({ color: 0x8a7556, roughness: 0.55 });
  const underfill = new THREE.MeshStandardMaterial({ color: 0x23241f, roughness: 0.85 });
  const ringMat = new THREE.MeshPhysicalMaterial({ color: 0x3a3f3c, metalness: 0.9, roughness: 0.38, clearcoat: 0.3 });
  const interposerMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0.3, roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2,
    map: tex(drawInterposer())
  });
  const hbmSide = new THREE.MeshStandardMaterial({ color: 0x17191a, metalness: 0.35, roughness: 0.4 });
  const hbmSideB = new THREE.MeshStandardMaterial({ color: 0x2a2e2c, metalness: 0.3, roughness: 0.5 });
  const hbmTop = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0.4, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.08,
    iridescence: 0.35, iridescenceIOR: 1.5, iridescenceThicknessRange: [180, 420],
    map: tex(drawHbmTop())
  });

  const pkg = new THREE.Group();
  scene.add(pkg);

  /* Each part lives in its own group so it can come apart.
     ex = where it sits when the package is fully apart · lift = extra rise when pulled out */
  const parts = [];
  function part(name, detail, ex, lift) {
    const g = new THREE.Group();
    g.userData = { name, detail, ex: new THREE.Vector3(...ex), lift, h: 0 };
    pkg.add(g);
    parts.push(g);
    return g;
  }
  const shade = (o) => { o.castShadow = o.receiveShadow = true; return o; };

  /* ---- Substrate: solder-mask top, laminate layers on the edge ---- */
  const S = 10, T = 0.46;
  const pcbTop = new THREE.MeshPhysicalMaterial({
    map: tex(drawSubstrate()), roughness: 0.42, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.35
  });
  const pcbEdge = new THREE.MeshStandardMaterial({ map: tex(drawLaminate()), roughness: 0.7 });
  const pcbBottom = new THREE.MeshStandardMaterial({ color: 0x0b110d, roughness: 0.8 });
  const substrate = shade(new THREE.Mesh(rbox(S, T, S, 0.07, 4), [pcbEdge, pcbEdge, pcbTop, pcbBottom, pcbEdge, pcbEdge]));
  part("Package substrate", "laminate layers route power and signals to the ball field", [0, 0.9, 0], 0.4).add(substrate);
  const topY = T / 2;

  /* ---- BGA balls ---- */
  const N = 24, pitch = (S - 0.9) / (N - 1), r = 0.14;
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 16, 12), solder, N * N);
  const m = new THREE.Matrix4();
  const scaleY = new THREE.Matrix4().makeScale(1, 0.82, 1);   // reflowed balls sit slightly squashed
  let k = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    m.makeTranslation(-S / 2 + 0.45 + i * pitch, -T / 2 - r * 0.62, -S / 2 + 0.45 + j * pitch).multiply(scaleY);
    balls.setMatrixAt(k++, m);
  }
  balls.castShadow = true;
  part("BGA solder balls", "576 contacts that solder the package to the board", [0, 0, 0], 0).add(balls);
  const floorY = -T / 2 - r * 1.44;

  /* ---- Stiffener ring: keeps the package flat ---- */
  const RO = 4.78, RI = 4.12;
  const ringShape = new THREE.Shape();
  ringShape.moveTo(-RO, -RO); ringShape.lineTo(RO, -RO); ringShape.lineTo(RO, RO); ringShape.lineTo(-RO, RO); ringShape.lineTo(-RO, -RO);
  const hole = new THREE.Path();
  hole.moveTo(-RI, -RI); hole.lineTo(-RI, RI); hole.lineTo(RI, RI); hole.lineTo(RI, -RI); hole.lineTo(-RI, -RI);
  ringShape.holes.push(hole);
  const ringGeo = new THREE.ExtrudeGeometry(ringShape, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3, curveSegments: 1 });
  ringGeo.rotateX(-Math.PI / 2);
  const ring = shade(new THREE.Mesh(ringGeo, ringMat));
  ring.position.y = topY + 0.03;
  part("Stiffener ring", "a metal frame that keeps the package flat under heat and clamp load", [0, 1.3, 0], 0.5).add(ring);

  /* ---- Interposer on a thin bump layer ---- */
  const IW = 7.3, ID = 4.3, IH = 0.14;
  const interposer = shade(new THREE.Mesh(rbox(IW, IH, ID, 0.02, 2), interposerMat));
  interposer.position.y = topY + 0.05 + IH / 2;
  const bumps = shade(new THREE.Mesh(rbox(IW - 0.1, 0.05, ID - 0.1, 0.02, 2), underfill));
  bumps.position.y = topY + 0.025;
  part("Silicon interposer", "thousands of wires between the die and its memory", [0, 2.1, 0], 0.5).add(interposer, bumps);
  const iTop = topY + 0.05 + IH;

  /* ---- Die: physical silicon with a printed floorplan; SMs glow through an emissive map ---- */
  const DW = 3.7, DH = 0.4;
  const glowCv = document.createElement("canvas");
  glowCv.width = glowCv.height = 512;
  const glowCtx = glowCv.getContext("2d");
  const glowTex = tex(glowCv);
  const dieTop = new THREE.MeshPhysicalMaterial({
    map: tex(drawDie()), color: 0xffffff, metalness: 0.35, roughness: 0.16,
    clearcoat: 1, clearcoatRoughness: 0.06,
    iridescence: 0.55, iridescenceIOR: 1.6, iridescenceThicknessRange: [220, 560],
    emissive: 0xffffff, emissiveMap: glowTex, emissiveIntensity: 1.25
  });
  const dieSide = new THREE.MeshStandardMaterial({ color: 0x24292c, metalness: 0.6, roughness: 0.3 });
  const die = shade(new THREE.Mesh(rbox(DW, DH, DW, 0.035, 3), [dieSide, dieSide, dieTop, dieSide, dieSide, dieSide]));
  die.position.y = iTop + 0.03 + DH / 2;
  const dieFillet = shade(new THREE.Mesh(rbox(DW + 0.16, 0.07, DW + 0.16, 0.035, 3), underfill));
  dieFillet.position.y = iTop + 0.035;
  const diePart = part("GPU die", "64 SMs · two funded training jobs running now", [0, 3.4, 0], 0.8);
  diePart.add(die, dieFillet);
  const dTop = iTop + 0.03 + DH;

  /* ---- HBM stacks: DRAM layers + polished top; layers read from the side ---- */
  const HW = 1.35, HD = 1.95, SL = 8, SH = 0.046, SG = 0.008;
  const slabGeo = rbox(HW, SH, HD, 0.012, 2);
  const topGeo = rbox(HW, SH * 1.6, HD, 0.02, 3);
  [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
    const g = new THREE.Group();
    g.position.set(sx * (DW / 2 + 0.3 + HW / 2), iTop + 0.03, sz * (HD / 2 + 0.07));
    const fillet = shade(new THREE.Mesh(rbox(HW + 0.12, 0.06, HD + 0.12, 0.03, 2), underfill));
    fillet.position.y = 0.005;
    g.add(fillet);
    let y = 0;
    for (let s = 0; s < SL; s++) {
      const last = s === SL - 1;
      const h = last ? SH * 1.6 : SH;
      const slab = shade(new THREE.Mesh(last ? topGeo : slabGeo, last ? [hbmSide, hbmSide, hbmTop, hbmSide, hbmSide, hbmSide] : (s % 2 ? hbmSideB : hbmSide)));
      slab.position.y = y + h / 2;
      g.add(slab);
      y += h + SG;
    }
    part("HBM memory stack", "8 bonded DRAM layers · 20 GB of the 80 GB pool", [sx * 1.1, 3.0, sz * 0.5], 0.6).add(g);
  });

  /* ---- Decoupling caps: ceramic bodies with tinned ends, packed between interposer and ring ---- */
  const capSpots = [];
  for (let i = 0; i < 9; i++) { capSpots.push([-1.72 + i * 0.43, 2.6, 0]); capSpots.push([-1.72 + i * 0.43, -2.6, 0]); }
  [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) capSpots.push([sx * (2.75 + a * 0.42), sz * (2.75 + b * 0.36), 0]);
    for (let b = 0; b < 4; b++) capSpots.push([sx * 3.85, sz * (0.35 + b * 0.42), Math.PI / 2]);
  });
  const body = new THREE.InstancedMesh(rbox(0.2, 0.13, 0.15, 0.02, 2), ceramic, capSpots.length);
  const ends = new THREE.InstancedMesh(rbox(0.065, 0.14, 0.16, 0.02, 2), tin, capSpots.length * 2);
  const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  capSpots.forEach(([x, z, rot], i) => {
    q.setFromAxisAngle(up, rot);
    body.setMatrixAt(i, m.compose(p3.set(x, topY + 0.067, z), q, one));
    const dx = Math.cos(rot) * 0.125, dz = -Math.sin(rot) * 0.125;
    ends.setMatrixAt(i * 2, m.compose(p3.set(x - dx, topY + 0.072, z - dz), q, one));
    ends.setMatrixAt(i * 2 + 1, m.compose(p3.set(x + dx, topY + 0.072, z + dz), q, one));
  });
  body.castShadow = ends.castShadow = true;
  part("Decoupling capacitors", "hold the supply steady when every SM spikes at once", [0, 1.6, 0], 0.5).add(body, ends);

  parts.forEach((g) => g.traverse((o) => { o.userData.part = g; }));

  /* ---- Shadow only: no floor, no backdrop ---- */
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.5 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = floorY;
  shadow.receiveShadow = true;
  pkg.add(shadow);

  /* ---- Sizing ---- */
  function resize() {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---- Pointer: hover lifts + labels a part, drag turns the package ---- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  let hoverId = null, hovered = null, hoverExplode = 0, lastHit = 0;
  let drag = null, spin = 0;
  const label = stage.querySelector(".gpu-label");
  const lName = label && label.querySelector(".gpu-label-name");
  const lDetail = label && label.querySelector(".gpu-label-detail");
  const local = makeLocalRig();
  const rig = () => window.noeduRig || local;

  // which SM is under this point of the die's top face?
  function smAt(uv) {
    const x = uv.x, y = 1 - uv.y;
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const rc = smRect(row, col);
      if (x >= rc.x && x <= rc.x + rc.w && y >= rc.y && y <= rc.y + rc.h) return row * 8 + col;
    }
    return null;
  }

  function pick(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    tilt.tx = ndc.x; tilt.ty = ndc.y;
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(parts, true)[0];
    if (hit) {
      // touch has no follow-up hover, so hold a tapped part out longer
      lastHit = performance.now() + (e.pointerType === "touch" ? 3500 : 0);
      hovered = hit.object.userData.part || hovered;
      if (label) { lName.textContent = hovered.userData.name; lDetail.textContent = hovered.userData.detail; }
    }
    const id = hit && hit.object === die && hit.face && hit.face.normal.y > 0.9 && hit.uv ? smAt(hit.uv) : null;
    if (id !== hoverId) { hoverId = id; rig().hover(id); }
  }
  canvas.addEventListener("pointermove", (e) => {
    if (drag) { spin = drag.spin + (e.clientX - drag.x) * 0.008; return; }
    pick(e);
  });
  canvas.addEventListener("pointerdown", (e) => {
    pick(e);
    if (e.pointerType === "mouse") {
      drag = { x: e.clientX, spin };
      canvas.classList.add("is-dragging");
      canvas.setPointerCapture(e.pointerId);
    }
  });
  const endDrag = () => { drag = null; canvas.classList.remove("is-dragging"); };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", () => {
    tilt.tx = tilt.ty = 0; hoverId = null; hovered = null;
    rig().hover(null);
  });

  /* ---- SM glow: repaint the die's emissive map from live load ---- */
  const shown = new Float32Array(64);
  let lastPaint = -1e9;
  function paintCores(now) {
    const R = rig();
    let sum = 0;
    R.cores.forEach((core, i) => { shown[i] += (core.u - shown[i]) * (reduce ? 1 : 0.06); sum += shown[i]; });
    glow.intensity = 1.2 + (sum / 64) * 5;
    if (now - lastPaint < 50) return;          // 20 fps is plenty for a heat map
    lastPaint = now;
    const hl = R.hovered();
    const P = glowCv.width;
    glowCtx.globalAlpha = 1;
    glowCtx.fillStyle = "#000";
    glowCtx.fillRect(0, 0, P, P);
    R.cores.forEach((core, i) => {
      const rc = smRect(Math.floor(i / 8), i % 8);
      const u = core.j === "idle" ? 0.02 : shown[i];
      let rr = Math.round(u * 70), g = Math.round(40 + u * 215), b = Math.round(u * 120);
      if (hl && hl.j !== "idle" && core.j === hl.j) { rr += 40; g = Math.min(255, g + 20); b += 50; }
      if (i === hoverId) { rr = 215; g = 255; b = 230; }
      glowCtx.globalAlpha = i === hoverId ? 1 : 0.15 + u * 0.85;
      glowCtx.fillStyle = `rgb(${rr},${g},${b})`;
      const inset = 0.006;
      glowCtx.fillRect((rc.x + inset) * P, (rc.y + inset) * P, (rc.w - inset * 2) * P, (rc.h - inset * 2) * P);
    });
    glowCtx.globalAlpha = 1;
    glowTex.needsUpdate = true;
  }

  /* ---- Per-frame layout ---- */
  const right = new THREE.Vector3();
  const cam = VIEW;

  function frame(t) {
    const now = performance.now();
    const s = reduce ? 0 : t / 1000;
    const ease = reduce ? 1 : 0.08;

    // hover on an assembled package takes it apart too; let go and it closes up
    if (hovered && now - lastHit > 900) hovered = null;
    hoverExplode += ((hovered ? 1 : 0) - hoverExplode) * ease;
    const E = hoverExplode;

    parts.forEach((g) => {
      const u = g.userData;
      const h = g === hovered ? 1 : 0;
      u.h += (h - u.h) * ease;
      g.position.copy(u.ex).multiplyScalar(E);
      g.position.y += u.lift * u.h;
    });
    if (label) label.classList.toggle("is-on", !!hovered);

    // drag spin eases back slowly so the story angles stay readable
    if (!drag) spin *= reduce ? 0 : 0.985;
    tilt.x += (tilt.tx - tilt.x) * 0.06;
    tilt.y += (tilt.ty - tilt.y) * 0.06;

    const narrow = camera.aspect < 0.9;
    const az = cam.az + spin + Math.sin(s * 0.22) * 0.08 + tilt.x * 0.12;
    const el = cam.el + Math.sin(s * 0.17) * 0.02 + tilt.y * 0.05;
    // fit the package to the shorter side: wide screens frame by height, phones by width
    const fit = narrow ? 0.95 / camera.aspect : 1;
    const dist = 35 * cam.zoom * fit * (1 + E * 0.12);
    const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

    target.set(0, 0.2 + E * 1.6, 0);
    if (narrow) target.y -= visH * 0.12;      // phones: package sits in the upper part, copy below
    camera.position.set(
      target.x + Math.sin(az) * Math.cos(el) * dist,
      target.y + Math.sin(el) * dist,
      target.z + Math.cos(az) * Math.cos(el) * dist
    );
    camera.lookAt(target);

    // slide the package sideways along the camera's right axis so the copy has room
    right.set(Math.cos(az), 0, -Math.sin(az));
    pkg.position.copy(right).multiplyScalar(narrow ? 0 : cam.shift * visH * camera.aspect);
    glow.position.set(pkg.position.x, dTop + 1.2 + diePart.position.y, pkg.position.z);

    paintCores(now);
    renderer.render(scene, camera);
  }

  let running = false, raf = 0, visible = true;
  const loop = (t) => { frame(t); raf = requestAnimationFrame(loop); };
  const start = () => { if (!running && visible && !document.hidden) { running = true; raf = requestAnimationFrame(loop); } };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  new IntersectionObserver((en) => { visible = en[0].isIntersecting; visible ? start() : stop(); })
    .observe(stage);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  start();
}

/* ---------- Textures (2D canvas) ---------- */

function mkCanvas(w, h = w) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  return [cv, cv.getContext("2d")];
}

/* Substrate top: matte green-black solder mask, faint routing under the mask,
   via field, fiducials, pin-1 mark and a laser-etched part marking */
function drawSubstrate() {
  const P = 2048, [cv, g] = mkCanvas(P);
  const px = (u) => (u / 10 + 0.5) * P;            // package units → px
  g.fillStyle = "#0c1410";
  g.fillRect(0, 0, P, P);

  // mottled mask so it isn't a flat colour
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${Math.random() * 0.025})`;
    const s = 6 + Math.random() * 40;
    g.fillRect(Math.random() * P, Math.random() * P, s, s);
  }

  // routing ghosted through the mask
  g.strokeStyle = "rgba(120,150,110,0.12)";
  g.lineWidth = 3;
  const c = P / 2;
  for (let i = 0; i < 48; i++) {
    const a = 140 + i * ((P - 280) / 47);
    const x0 = c + (a - c) * 0.55, dx = Math.abs(a - x0);
    g.beginPath(); g.moveTo(x0, px(-2.2)); g.lineTo(x0, 200 + dx); g.lineTo(a, 200); g.lineTo(a, 130); g.stroke();
    g.beginPath(); g.moveTo(x0, px(2.2)); g.lineTo(x0, P - 200 - dx); g.lineTo(a, P - 200); g.lineTo(a, P - 130); g.stroke();
  }
  // via field
  g.fillStyle = "rgba(170,190,160,0.10)";
  for (let y = 60; y < P; y += 44) for (let x = 60; x < P; x += 44) {
    if (Math.abs(x - c) < px(3.8) - c && Math.abs(y - c) < px(2.3) - c) continue;
    g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill();
  }

  // fiducials + pin-1
  g.strokeStyle = "#c9ccc4"; g.lineWidth = 6;
  [[150, 150], [P - 150, P - 150], [P - 150, 150]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 20, 0, Math.PI * 2); g.stroke(); });
  g.fillStyle = "#c9ccc4";
  g.beginPath(); g.moveTo(100, P - 100); g.lineTo(190, P - 100); g.lineTo(100, P - 190); g.closePath(); g.fill();

  // laser marking
  g.fillStyle = "rgba(220,226,214,0.42)";
  g.font = "600 46px 'JetBrains Mono', ui-monospace, monospace";
  g.fillText("NX-1  SXM", 230, P - 214);
  g.font = "500 34px 'JetBrains Mono', ui-monospace, monospace";
  g.fillText("2647A1  TW  4N", 230, P - 166);
  return cv;
}

/* Laminate edge: alternating copper planes and dielectric */
function drawLaminate() {
  const [cv, g] = mkCanvas(64, 256);
  const bands = ["#16221b", "#3d3527", "#121c16", "#2f2a20", "#17231c", "#463b2a", "#121c16", "#352e22", "#16221b", "#3d3527", "#121c16", "#0e1712"];
  const h = 256 / bands.length;
  bands.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, i * h, 64, h + 1); });
  return cv;
}

/* Die top: floorplan in subtle tones under a glossy coat */
function drawDie() {
  const P = 1024, [cv, g] = mkCanvas(P);
  g.fillStyle = "#14181d";
  g.fillRect(0, 0, P, P);
  // HBM PHY strips
  g.fillStyle = "#1d2228";
  g.fillRect(0.012 * P, 0.04 * P, (FP.padX - 0.03) * P, 0.92 * P);
  g.fillRect((1 - FP.padX + 0.018) * P, 0.04 * P, (FP.padX - 0.03) * P, 0.92 * P);
  g.strokeStyle = "rgba(180,190,200,0.10)"; g.lineWidth = 1;
  for (let y = 0.05 * P; y < 0.95 * P; y += 6) {
    g.beginPath(); g.moveTo(0.015 * P, y); g.lineTo((FP.padX - 0.02) * P, y); g.stroke();
    g.beginPath(); g.moveTo((1 - FP.padX + 0.02) * P, y); g.lineTo(0.985 * P, y); g.stroke();
  }
  // L2 band
  const r3 = smRect(3, 0);
  const l2y = r3.y + r3.h + FP.gap;
  const l2h = smRect(4, 0).y - FP.gap - l2y;
  g.fillStyle = "#1a1f25";
  g.fillRect(FP.padX * P, l2y * P, (1 - FP.padX * 2) * P, l2h * P);
  g.fillStyle = "rgba(160,175,190,0.08)";
  for (let x = FP.padX * P + 4; x < (1 - FP.padX) * P; x += 10) g.fillRect(x, l2y * P + 4, 6, l2h * P - 8);
  // SM tiles with tensor-core blocks
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const rc = smRect(row, col);
    g.fillStyle = "#1b2027";
    g.fillRect(rc.x * P, rc.y * P, rc.w * P, rc.h * P);
    g.fillStyle = "rgba(170,185,200,0.07)";
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      g.fillRect((rc.x + rc.w * (0.08 + a * 0.46)) * P, (rc.y + rc.h * (0.1 + b * 0.45)) * P, rc.w * 0.38 * P, rc.h * 0.35 * P);
    }
  }
  // seal ring
  g.strokeStyle = "rgba(190,200,210,0.18)"; g.lineWidth = 3;
  g.strokeRect(6, 6, P - 12, P - 12);
  return cv;
}

/* HBM top: polished silicon with a faint marking */
function drawHbmTop() {
  const [cv, g] = mkCanvas(256, 360);
  const grd = g.createLinearGradient(0, 0, 256, 360);
  grd.addColorStop(0, "#15191d"); grd.addColorStop(1, "#0d1013");
  g.fillStyle = grd; g.fillRect(0, 0, 256, 360);
  g.fillStyle = "rgba(210,220,230,0.16)";
  g.font = "600 22px 'JetBrains Mono', ui-monospace, monospace";
  g.fillText("HBM3", 22, 46);
  g.font = "500 16px 'JetBrains Mono', ui-monospace, monospace";
  g.fillText("16Gb x8  2647", 22, 72);
  return cv;
}

/* Interposer top: dark silicon with a micro-bump grid */
function drawInterposer() {
  const [cv, g] = mkCanvas(1024, 604);
  g.fillStyle = "#121619"; g.fillRect(0, 0, 1024, 604);
  g.fillStyle = "rgba(190,200,205,0.10)";
  for (let y = 10; y < 604; y += 9) for (let x = 10; x < 1024; x += 9) g.fillRect(x, y, 2, 2);
  return cv;
}

/* Core load when the page has no telemetry panel: two funded jobs + an idle block */
function makeLocalRig() {
  const base = { "0142": 0.86, "0134": 0.64, idle: 0.03 };
  const cores = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const j = c >= 5 ? "0134" : (r < 5 ? "0142" : "idle");
    cores.push({ j, u: base[j] });
  }
  let hovered = null;
  const step = () => cores.forEach((k) => {
    const t = k.j === "idle" ? (Math.random() < 0.04 ? 0.18 : 0.02) : base[k.j] + (Math.random() - 0.5) * 0.34;
    k.u = Math.min(1, Math.max(0, k.u + (t - k.u) * 0.55));
  });
  if (!reduce) setInterval(() => { if (!document.hidden) step(); }, 1000);
  return { cores, hover: (i) => { hovered = i == null ? null : cores[i]; }, hovered: () => hovered };
}
