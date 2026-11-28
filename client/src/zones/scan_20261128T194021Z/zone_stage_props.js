// Zone: Bilişim Vadisi Main Stage Signature Props & Hackathon Branding (Pure Three.js, 60 FPS)
// Builds:
//   1. Architectural oak stage column (#02 / W12) + brushed-steel floor charging bollard (f035/f038)
//   2. BOTH `e2vc × fal × Terminal Istanbul — generative media hackathon` roll-up banners (f010/f035/f038/f208/f211)
//   3. Red 3D sculptural `turcorn` floor letters on white plinth beside revolving entrance (f010/f217)
//   4. White sculptural 3D `#` hashtag floor cutout next to W01/W06 corner pillar (f157/f160/f182)
//   5. White curved sculptural lectern / podium (#33) with blue `go` logo & wireless mic (f048/f070)
//   6. Audio mixing console flight-case desk (#22) with Yamaha MG16X mixer & monitor lid (f111/f118)
//   7. White curved reception desk (#28) with warm bottom LED toe-kick glow & dark-blue `go` mark (f230..f249)

export const COVERED_SLOTS = [2, 22, 28, 33];

function toMat4(THREE, t) {
  const flat = (Array.isArray(t?.[0]) ? t.flat() : t || []).map(Number);
  const m = new THREE.Matrix4();
  if (flat.length === 16) m.fromArray(flat);
  return m;
}

function makeCanvas(w, h) {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  return cv;
}

function loadTextureAsync(THREE, url, { srgb = true, anisotropy = 12 } = {}) {
  return new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = anisotropy;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => resolve(null)
    );
  });
}

// ============================================================================
// PROCEDURAL PBR TEXTURES
// ============================================================================

/**
 * Fallback crisp canvas graphic for the Hackathon Roll-Up Banner if static JPEG is unavailable.
 */
function makeFallbackBannerTexture(THREE) {
  const W = 600, H = 1400;
  const cv = makeCanvas(W, H);
  if (!cv) return null;
  const ctx = cv.getContext("2d");

  ctx.fillStyle = "#3a3132";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#a35ae6";
  ctx.fillRect(28, 0, 86, 44);
  ctx.fillRect(W - 88, 28, 80, 68);
  ctx.fillRect(0, H - 340, 72, 120);
  ctx.fillStyle = "#e8e83c";
  ctx.fillRect(0, H - 150, 92, 150);
  ctx.fillRect(W - 180, H - 250, 180, 75);

  ctx.fillStyle = "#f5f5f5";
  ctx.font = "700 44px -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif";
  ctx.fillText("e2vc   fal   terminal", 44, 290);

  ctx.font = "800 84px -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif";
  ctx.fillText("generative", 44, 660);
  ctx.fillText("media", 44, 742);
  ctx.fillStyle = "#ebea3d";
  ctx.fillText("hackathon", 44, 824);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 12;
  return tex;
}

/**
 * Warm perforated acoustic oak panel texture for stage structural column #02 (matching f035/f048/f070).
 */
function makePerforatedOakColumnTexture(THREE) {
  const W = 512, H = 1024;
  const cv = makeCanvas(W, H);
  if (!cv) return null;
  const ctx = cv.getContext("2d");

  ctx.fillStyle = "#c88d4e";
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical wood grain
  for (let x = 0; x < W; x += 3) {
    const d = Math.sin(x * 0.11) * 7 + Math.cos(x * 0.27) * 4;
    ctx.fillStyle = `rgba(${Math.round(196 + d)},${Math.round(138 + d * 0.85)},${Math.round(76 + d * 0.65)},0.35)`;
    ctx.fillRect(x, 0, 3, H);
  }

  // Architectural horizontal panel seam lines (every ~0.85 m)
  ctx.fillStyle = "rgba(72,44,18,0.48)";
  for (const frac of [0.22, 0.48, 0.74]) {
    ctx.fillRect(0, Math.round(H * frac), W, 3);
  }

  // Fine acoustic perforation pinhole matrix
  ctx.fillStyle = "rgba(68,40,16,0.42)";
  for (let y = 18; y < H; y += 22) {
    for (let x = 18; x < W; x += 22) {
      ctx.beginPath();
      ctx.arc(x, y, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Crisp dark-blue `go` (Bilişim Vadisi Girişim Ofisi) logo decal texture for Reception Desk & Lectern top.
 */
function makeGoLogoTexture(THREE, { transparent = true, bgColor = "#f7f6f2" } = {}) {
  const W = 512, H = 320;
  const cv = makeCanvas(W, H);
  if (!cv) return null;
  const ctx = cv.getContext("2d");

  if (transparent) {
    ctx.clearRect(0, 0, W, H);
  } else {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, W, H);
  }

  // Stylized `go` emblem matching f246 & f048 (cobalt/navy blue #134fa0)
  ctx.strokeStyle = "#144ea0";
  ctx.lineWidth = 34;
  ctx.lineCap = "round";

  // Left 'g' upper loop
  ctx.beginPath();
  ctx.arc(178, 128, 62, 0, Math.PI * 2);
  ctx.stroke();

  // Left 'g' descender hook
  ctx.beginPath();
  ctx.arc(178, 224, 52, -Math.PI * 0.15, Math.PI * 0.92);
  ctx.stroke();

  // Right 'o' ring slightly lower/tilted
  ctx.beginPath();
  ctx.arc(328, 166, 62, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * High-detail top control deck texture for the Yamaha MG16X audio mixing console (f111/f118).
 */
function makeAudioMixerTexture(THREE) {
  const W = 1024, H = 768;
  const cv = makeCanvas(W, H);
  if (!cv) return null;
  const ctx = cv.getContext("2d");

  // Brushed charcoal-gunmetal Yamaha chassis
  ctx.fillStyle = "#1e2228";
  ctx.fillRect(0, 0, W, H);

  // Subtle channel strip panel divider lines (16 channels)
  const chCount = 14;
  const marginX = 54;
  const masterW = 190;
  const chAreaW = W - marginX * 2 - masterW;
  const chW = chAreaW / chCount;

  // Upper XLR / TRS jack patchbay header (matches f111/f118!)
  ctx.fillStyle = "#2b3038";
  ctx.fillRect(marginX - 10, 26, W - marginX * 2 + 20, 124);
  for (let c = 0; c < chCount; c++) {
    const cx = marginX + (c + 0.5) * chW;
    // XLR circular socket
    ctx.beginPath();
    ctx.arc(cx, 66, 15, 0, Math.PI * 2);
    ctx.fillStyle = "#0e1014";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#8a929c";
    ctx.stroke();
    // TRS jack below
    ctx.beginPath();
    ctx.arc(cx, 118, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#111318";
    ctx.fill();
    ctx.strokeStyle = "#9aa2ac";
    ctx.stroke();
  }

  // Color-coded rotary EQ / Gain / Aux / Pan knob rows (exact Yamaha MG16X color coding seen in f111/f118!)
  const knobRows = [
    { y: 196, cap: "#e2e6ea", ring: "#101216" }, // white gain
    { y: 248, cap: "#e8ca38", ring: "#101216" }, // yellow compressor
    { y: 300, cap: "#34a66a", ring: "#101216" }, // green EQ high
    { y: 350, cap: "#34a66a", ring: "#101216" }, // green EQ mid
    { y: 400, cap: "#34a66a", ring: "#101216" }, // green EQ low
    { y: 452, cap: "#2b82c8", ring: "#101216" }, // blue AUX/FX
    { y: 504, cap: "#2b82c8", ring: "#101216" }, // blue AUX2
    { y: 554, cap: "#d6dade", ring: "#101216" }, // white/grey PAN
  ];

  for (let c = 0; c < chCount; c++) {
    const cx = marginX + (c + 0.5) * chW;
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(marginX + c * chW, 165);
    ctx.lineTo(marginX + c * chW, H - 30);
    ctx.stroke();

    for (const kr of knobRows) {
      ctx.beginPath();
      ctx.arc(cx, kr.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = kr.ring;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, kr.y, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = kr.cap;
      ctx.fill();
      // Knob indicator notch
      ctx.strokeStyle = "#14161a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, kr.y);
      ctx.lineTo(cx, kr.y - 8);
      ctx.stroke();
    }

    // Channel fader slot & white fader cap at bottom
    ctx.fillStyle = "#0a0c0e";
    ctx.fillRect(cx - 3, 598, 6, 128);
    // Tick marks
    ctx.fillStyle = "#8a929a";
    for (let ty = 606; ty <= 718; ty += 16) {
      ctx.fillRect(cx - 11, ty, 5, 1.5);
      ctx.fillRect(cx + 6, ty, 5, 1.5);
    }
    const faderY = 632 + ((c * 17) % 52);
    ctx.fillStyle = "#e6e9ec";
    ctx.fillRect(cx - 12, faderY, 24, 24);
    ctx.fillStyle = "#22262c";
    ctx.fillRect(cx - 11, faderY + 11, 22, 2.5);
  }

  // Right Master section: Stereo LED VU meters + red master fader + YAMAHA badge
  const mx0 = W - marginX - masterW + 16;
  ctx.fillStyle = "#14171c";
  ctx.fillRect(mx0, 175, masterW - 24, 556);

  // Dual green/yellow/red LED VU bargraph
  for (let ch = 0; ch < 2; ch++) {
    const vx = mx0 + 28 + ch * 26;
    for (let seg = 0; seg < 12; seg++) {
      const sy = 440 - seg * 16;
      const col = seg >= 10 ? "#e63c32" : seg >= 8 ? "#eab828" : "#2ed066";
      ctx.fillStyle = seg < 8 ? col : "rgba(180,180,180,0.22)";
      ctx.fillRect(vx, sy, 14, 9);
    }
  }

  // Master red fader
  ctx.fillStyle = "#0a0c0e";
  ctx.fillRect(mx0 + masterW - 72, 596, 7, 128);
  ctx.fillStyle = "#d93434";
  ctx.fillRect(mx0 + masterW - 83, 636, 28, 28);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(mx0 + masterW - 81, 649, 24, 2.5);

  ctx.fillStyle = "#cfd6dc";
  ctx.font = "700 22px -apple-system, Helvetica, Arial, sans-serif";
  ctx.fillText("YAMAHA", mx0 + 24, 214);
  ctx.font = "500 15px monospace";
  ctx.fillStyle = "#8fa0b2";
  ctx.fillText("MG16X", mx0 + 24, 238);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Soft radial/linear white floor LED light-wash glow texture beneath the curved reception desk.
 */
function makeLedFloorGlowTexture(THREE) {
  const W = 256, H = 256;
  const cv = makeCanvas(W, H);
  if (!cv) return null;
  const ctx = cv.getContext("2d");

  const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, 10, W * 0.5, H * 0.5, W * 0.5);
  grad.addColorStop(0.0, "rgba(255, 252, 244, 0.85)");
  grad.addColorStop(0.45, "rgba(255, 250, 240, 0.32)");
  grad.addColorStop(1.0, "rgba(255, 250, 240, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// SIGNATURE PROP BUILDERS
// ============================================================================

/**
 * Retractable aluminum Roll-Up Banner stand (0.85 m × 1.96 m) with brushed cartridge,
 * twist-out stabilizing feet, rear telescoping pole, top snap rail & rectified graphic mesh.
 */
function buildRollUpBanner(THREE, { x, yFloor, z, yawRad, bannerTex, mats }) {
  const g = new THREE.Group();
  g.position.set(x, yFloor, z);
  g.rotation.y = yawRad;

  const W = 0.85;
  const baseH = 0.072;
  const baseD = 0.092;
  const graphicH = 1.86;
  const topBarH = 0.026;

  // 1. Brushed aluminum base cartridge + matte-black end caps
  const body = new THREE.Mesh(new THREE.BoxGeometry(W + 0.014, baseH, baseD), mats.brushedAlum);
  body.position.set(0, baseH * 0.5 + 0.012, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  for (const sx of [-(W + 0.022) * 0.5, (W + 0.022) * 0.5]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.018, baseH + 0.008, baseD + 0.008), mats.matteBlack);
    cap.position.set(sx, baseH * 0.5 + 0.012, 0);
    g.add(cap);
  }

  // 2. Two swiveled stabilizing feet with dark end pads (matching f010/f035/f038!)
  for (const fx of [-0.26, 0.26]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.34), mats.brushedAlum);
    foot.position.set(fx, 0.006, 0.02);
    foot.castShadow = true;
    g.add(foot);
    for (const fz of [-0.145, 0.185]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.014, 0.026), mats.matteBlack);
      pad.position.set(fx, 0.007, fz);
      g.add(pad);
    }
  }

  // 3. Rear vertical telescoping aluminum support pole
  const poleH = graphicH + 0.02;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.009, poleH, 10), mats.brushedAlum);
  pole.position.set(0, baseH + poleH * 0.5, -0.026);
  pole.castShadow = true;
  g.add(pole);

  // Top snap-rail clamp bar
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(W + 0.018, topBarH, 0.022), mats.brushedAlum);
  topBar.position.set(0, baseH + 0.012 + graphicH + topBarH * 0.5, 0);
  topBar.castShadow = true;
  g.add(topBar);

  // 4. Crisp vinyl banner graphic (front = real rectified photo, back = dark matte vinyl backing)
  const frontMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: bannerTex,
    roughness: 0.58,
    metalness: 0.02,
    envMapIntensity: 0.42,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x2a292b,
    roughness: 0.80,
    metalness: 0.02,
    envMapIntensity: 0.20,
  });

  const yGraphicMid = baseH + 0.012 + graphicH * 0.5;
  const frontPlane = new THREE.Mesh(new THREE.PlaneGeometry(W, graphicH), frontMat);
  frontPlane.position.set(0, yGraphicMid, 0.003);
  frontPlane.castShadow = true;
  frontPlane.receiveShadow = true;
  g.add(frontPlane);

  const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(W, graphicH), backMat);
  backPlane.rotation.y = Math.PI;
  backPlane.position.set(0, yGraphicMid, 0.001);
  g.add(backPlane);

  return g;
}

/**
 * Red 3D sculptural `turcorn` floor letters + red chevron wing standing on a crisp white floor plinth (f010/f217).
 * Built with clean 3D ExtrudeGeometry shapes facing local +Z (group rotated PI in W00 so it faces -Z into the hall!).
 */
function buildTurcornSign(THREE, { xCenter, yFloor, zCenter, mats }) {
  const g = new THREE.Group();
  g.name = "turcorn_3d_floor_sign";
  g.position.set(xCenter, yFloor, zCenter);
  g.rotation.y = Math.PI; // local +Z faces W00 -Z (toward hall), local +X runs left->right when viewed from hall!

  const plinthW = 1.62;
  const plinthH = 0.115;
  const plinthD = 0.25;

  // Crisp matte-white rectangular floor plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(plinthW, plinthH, plinthD), mats.matteWhite);
  plinth.position.set(0, plinthH * 0.5, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  const extrudeOpts = {
    depth: 0.125,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 18,
  };

  const addShape = (shape, lx, ly = plinthH) => {
    const geo = new THREE.ExtrudeGeometry(shape, extrudeOpts);
    const mesh = new THREE.Mesh(geo, mats.turcornRed);
    mesh.position.set(lx, ly, -extrudeOpts.depth * 0.5);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  };

  // Helper: rounded ring/arc letter (for c, o)
  const makeArcShape = (rOut, rIn, aStart, aEnd, cx = rOut, cy = rOut) => {
    const s = new THREE.Shape();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const a = aStart + (aEnd - aStart) * (i / steps);
      const px = cx + Math.cos(a) * rOut;
      const py = cy + Math.sin(a) * rOut;
      if (i === 0) s.moveTo(px, py);
      else s.lineTo(px, py);
    }
    for (let i = steps; i >= 0; i--) {
      const a = aStart + (aEnd - aStart) * (i / steps);
      s.lineTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
    }
    s.closePath();
    return s;
  };

  // 0. Signature red right-angled triangle wing chevron on left end (f010/f217)
  const wing = new THREE.Shape();
  wing.moveTo(0.0, 0.0);
  wing.lineTo(0.0, 0.265);
  wing.lineTo(0.245, 0.265);
  wing.closePath();
  addShape(wing, -0.785);

  const lh = 0.205; // lowercase x-height (~20.5 cm)
  const sw = 0.056; // chunky geometric stroke width

  // 1. 't' (tall stem + crossbar + curved foot)
  const tShape = new THREE.Shape();
  tShape.moveTo(0.045, 0.0);
  tShape.lineTo(0.135, 0.0);
  tShape.lineTo(0.135, 0.048);
  tShape.lineTo(0.100, 0.048);
  tShape.lineTo(0.100, 0.160);
  tShape.lineTo(0.145, 0.160);
  tShape.lineTo(0.145, 0.208);
  tShape.lineTo(0.100, 0.208);
  tShape.lineTo(0.100, 0.262);
  tShape.lineTo(0.045, 0.262);
  tShape.lineTo(0.045, 0.208);
  tShape.lineTo(0.000, 0.208);
  tShape.lineTo(0.000, 0.160);
  tShape.lineTo(0.045, 0.160);
  tShape.closePath();
  addShape(tShape, -0.525);

  // 2. 'u' (chunky U-arch)
  const uShape = new THREE.Shape();
  uShape.moveTo(0.0, lh);
  uShape.lineTo(sw, lh);
  uShape.lineTo(sw, 0.068);
  uShape.absarc(0.095, 0.068, 0.039, Math.PI, 0, false);
  uShape.lineTo(0.134, lh);
  uShape.lineTo(0.190, lh);
  uShape.lineTo(0.190, 0.0);
  uShape.lineTo(0.134, 0.0);
  uShape.lineTo(0.134, 0.025);
  uShape.quadraticCurveTo(0.095, -0.006, 0.042, 0.008);
  uShape.quadraticCurveTo(0.0, 0.025, 0.0, 0.075);
  uShape.closePath();
  addShape(uShape, -0.355);

  // 3. 'r' (chunky lowercase r)
  const rShape = new THREE.Shape();
  rShape.moveTo(0.0, 0.0);
  rShape.lineTo(sw, 0.0);
  rShape.lineTo(sw, 0.138);
  rShape.quadraticCurveTo(0.078, 0.158, 0.138, 0.155);
  rShape.lineTo(0.138, lh);
  rShape.quadraticCurveTo(0.075, lh + 0.005, sw, 0.180);
  rShape.lineTo(sw, lh);
  rShape.lineTo(0.0, lh);
  rShape.closePath();
  addShape(rShape, -0.145);

  // 4. 'c' (open bold circular arc)
  addShape(makeArcShape(0.104, 0.048, 0.56, Math.PI * 2 - 0.56, 0.104, 0.104), 0.012);

  // 5. 'o' (bold full circular ring)
  const oShape = new THREE.Shape();
  oShape.absarc(0.104, 0.104, 0.104, 0, Math.PI * 2, false);
  const oHole = new THREE.Path();
  oHole.absarc(0.104, 0.104, 0.048, 0, Math.PI * 2, true);
  oShape.holes.push(oHole);
  addShape(oShape, 0.220);

  // 6. 'r' (second r)
  addShape(rShape, 0.445);

  // 7. 'n' (chunky inverted U arch)
  const nShape = new THREE.Shape();
  nShape.moveTo(0.0, 0.0);
  nShape.lineTo(sw, 0.0);
  nShape.lineTo(sw, 0.132);
  nShape.absarc(0.095, 0.132, 0.039, Math.PI, 0, true);
  nShape.lineTo(0.134, 0.0);
  nShape.lineTo(0.190, 0.0);
  nShape.lineTo(0.190, 0.135);
  nShape.quadraticCurveTo(0.190, lh + 0.006, 0.115, lh + 0.006);
  nShape.quadraticCurveTo(0.072, lh + 0.006, sw, 0.178);
  nShape.lineTo(sw, lh);
  nShape.lineTo(0.0, lh);
  nShape.closePath();
  addShape(nShape, 0.592);

  return g;
}

/**
 * White sculptural 3D `#` hashtag cutout floor prop standing flush in front of W06 oak corner (f157/f160/f182).
 */
function buildHashtagProp(THREE, { xCenter, yFloor, zCenter, mats }) {
  const g = new THREE.Group();
  g.name = "white_sculptural_hashtag_prop";
  g.position.set(xCenter, yFloor, zCenter);

  const depth = 0.20;
  const barW = 0.145;
  const totalH = 0.78;
  const totalW = 0.76;
  const tilt = 0.155; // ~9° signature hashtag italic slant (matches f160/f182!)

  // Two parallel slanted vertical bars (clean flat top & bottom ground contact!)
  const makeSlantedBar = (xBot) => {
    const dx = Math.tan(tilt) * totalH;
    const s = new THREE.Shape();
    s.moveTo(xBot - barW * 0.5, 0);
    s.lineTo(xBot + barW * 0.5, 0);
    s.lineTo(xBot + dx + barW * 0.5, totalH);
    s.lineTo(xBot + dx - barW * 0.5, totalH);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
    });
    const m = new THREE.Mesh(geo, mats.matteFoamWhite);
    m.position.z = -depth * 0.5;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  g.add(makeSlantedBar(-0.185));
  g.add(makeSlantedBar(0.065));

  // Two horizontal crossbars interlocking cleanly through the slanted stems
  for (const [cy, xShift] of [[0.255, -0.025], [0.495, 0.025]]) {
    const hBar = new THREE.Mesh(
      new THREE.BoxGeometry(totalW, barW, depth + 0.012),
      mats.matteFoamWhite
    );
    hBar.position.set(xShift, cy, 0);
    hBar.castShadow = true;
    hBar.receiveShadow = true;
    g.add(hBar);
  }

  return g;
}

/**
 * White curved sculptural lectern / podium (#33, f048/f070) tucked cleanly between pillar #02 and glass wall W04.
 */
function buildCurvedLectern(THREE, { xCenter, yFloor, zCenter, goLogoTex, mats }) {
  const g = new THREE.Group();
  g.name = "white_curved_lectern_slot33";
  g.position.set(xCenter, yFloor, zCenter);

  const bodyW = 0.44;  // along Z (fits cleanly between pillar #02 z=12.69 and glass W04 z=13.19)
  const bodyD = 0.50;  // along X (x = 3.55 .. 4.05)
  const topH = 1.03;

  // Smooth sculptural S-curved front/side shell (profile in XY extruded along Z!)
  // Matches the iconic S-curve belly visible in both f048 & f070!
  const shellShape = new THREE.Shape();
  // Outer S-curve facing -X (toward stage)
  shellShape.moveTo(-0.16, 0.0);
  shellShape.bezierCurveTo(-0.16, 0.24, -0.25, 0.34, -0.25, 0.58);
  shellShape.bezierCurveTo(-0.25, 0.80, -0.18, 0.94, -0.14, topH);
  // Flat top reading deck
  shellShape.lineTo(0.24, topH);
  // Inner lip down under top deck
  shellShape.lineTo(0.24, topH - 0.032);
  shellShape.lineTo(-0.11, topH - 0.032);
  // Inner concave back cavity (visible in f070!)
  shellShape.bezierCurveTo(-0.15, 0.90, -0.215, 0.78, -0.215, 0.58);
  shellShape.bezierCurveTo(-0.215, 0.36, -0.125, 0.26, -0.125, 0.0);
  shellShape.closePath();

  const shellGeo = new THREE.ExtrudeGeometry(shellShape, {
    depth: bodyW,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 24,
  });
  const shellMesh = new THREE.Mesh(shellGeo, mats.glossWhite);
  shellMesh.position.z = -bodyW * 0.5;
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  g.add(shellMesh);

  // Back side panel (on pillar/+Z side) + internal storage shelf (visible in f070!)
  const sideBack = new THREE.Mesh(new THREE.BoxGeometry(0.38, topH, 0.026), mats.glossWhite);
  sideBack.position.set(0.05, topH * 0.5, bodyW * 0.5 - 0.013);
  sideBack.castShadow = true;
  g.add(sideBack);

  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.024, bodyW - 0.03), mats.glossWhite);
  shelf.position.set(0.04, 0.62, 0);
  shelf.receiveShadow = true;
  g.add(shelf);

  // Curved semicircular privacy lip rising on top edge (seen in f048 & f070)
  const lipShape = new THREE.Shape();
  lipShape.moveTo(-0.21, 0);
  lipShape.absarc(0, 0, 0.21, Math.PI, 0, true);
  lipShape.lineTo(0.21, 0);
  lipShape.closePath();
  const lipGeo = new THREE.ExtrudeGeometry(lipShape, { depth: 0.016, bevelEnabled: false, curveSegments: 20 });
  const lipMesh = new THREE.Mesh(lipGeo, mats.glossWhite);
  lipMesh.position.set(0.03, topH - 0.02, bodyW * 0.5 - 0.018);
  lipMesh.scale.set(1.0, 0.55, 1.0);
  lipMesh.castShadow = true;
  g.add(lipMesh);

  // Dark-blue `go` decal on top desk surface (seen in f048!)
  if (goLogoTex) {
    const logoPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.115),
      new THREE.MeshStandardMaterial({ map: goLogoTex, transparent: true, roughness: 0.4, depthWrite: false })
    );
    logoPlane.rotation.x = -Math.PI / 2;
    logoPlane.rotation.z = -Math.PI / 2;
    logoPlane.position.set(0.04, topH + 0.005, -0.02);
    g.add(logoPlane);
  }

  // Matte-black wireless handheld microphone resting on top of the lectern (f048/f070!)
  const mic = new THREE.Group();
  mic.position.set(0.06, topH + 0.022, 0.05);
  mic.rotation.z = Math.PI / 2;
  mic.rotation.y = 0.22;
  const micHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.014, 0.175, 14), mats.matteBlack);
  mic.add(micHandle);
  const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 12), mats.darkMetal);
  micHead.position.y = 0.095;
  mic.add(micHead);
  g.add(mic);

  return g;
}

/**
 * Audio Mixing Console Flight-Case Desk (#22, f111/f118) with Yamaha MG16X mixer & corner monitor case.
 */
function buildAudioMixingDesk(THREE, { xCenter, yFloor, zCenter, mixerTex, mats }) {
  const g = new THREE.Group();
  g.name = "audio_mixing_desk_slot22";

  const W = 0.64;
  const H = 0.84;
  const D = 0.64;
  const caseGroup = new THREE.Group();
  caseGroup.position.set(xCenter, yFloor, zCenter);
  g.add(caseGroup);

  // 4 heavy-duty caster wheels underneath flight case
  const wheelH = 0.068;
  for (const sx of [-W * 0.38, W * 0.38]) {
    for (const sz of [-D * 0.38, D * 0.38]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.026, 12), mats.darkMetal);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx, 0.032, sz);
      caseGroup.add(w);
    }
  }

  // Main black laminated touring flight-case body
  const bodyH = H - wheelH - 0.07;
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, bodyH, D), mats.flightCaseBlack);
  body.position.set(0, wheelH + bodyH * 0.5, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  caseGroup.add(body);

  // Crisp brushed-aluminum L-angle edge extrusions around all 12 box edges (signature flight-case look in f108/f118!)
  const eT = 0.024;
  const yBot = wheelH;
  const yTop = wheelH + bodyH;
  // 4 vertical corner extrusions
  for (const sx of [-W * 0.5, W * 0.5]) {
    for (const sz of [-D * 0.5, D * 0.5]) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(eT, bodyH + 0.01, eT), mats.brushedAlum);
      v.position.set(sx, yBot + bodyH * 0.5, sz);
      caseGroup.add(v);
    }
  }
  // Top & bottom perimeter extrusions
  for (const py of [yBot + eT * 0.5, yTop - eT * 0.5]) {
    for (const sz of [-D * 0.5, D * 0.5]) {
      const hX = new THREE.Mesh(new THREE.BoxGeometry(W + eT, eT, eT), mats.brushedAlum);
      hX.position.set(0, py, sz);
      caseGroup.add(hX);
    }
    for (const sx of [-W * 0.5, W * 0.5]) {
      const hZ = new THREE.Mesh(new THREE.BoxGeometry(eT, eT, D + eT), mats.brushedAlum);
      hZ.position.set(sx, py, 0);
      caseGroup.add(hZ);
    }
  }

  // Angled Yamaha MG16X analog audio mixing console seated on top bay
  const mixerW = W - 0.07;
  const mixerD = D - 0.09;
  const mixerBase = new THREE.Mesh(new THREE.BoxGeometry(mixerW, 0.085, mixerD), mats.darkMetal);
  mixerBase.position.set(0, yTop + 0.042, 0);
  mixerBase.rotation.x = -0.10; // angled slightly up toward operator standing on -Z / +Z side
  mixerBase.castShadow = true;
  caseGroup.add(mixerBase);

  const mixerFaceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: mixerTex || null,
    roughness: 0.42,
    metalness: 0.25,
    envMapIntensity: 0.65,
  });
  const mixerDeck = new THREE.Mesh(new THREE.PlaneGeometry(mixerW - 0.02, mixerD - 0.02), mixerFaceMat);
  mixerDeck.rotation.x = -Math.PI / 2 - 0.10;
  mixerDeck.position.set(0, yTop + 0.087, 0);
  caseGroup.add(mixerDeck);

  // Molded dark side bumper cheeks of Yamaha MG16X (visible in f111/f118!)
  for (const sx of [-(mixerW * 0.5 + 0.014), mixerW * 0.5 + 0.014]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.105, mixerD + 0.02), mats.matteBlack);
    cheek.position.set(sx, yTop + 0.052, 0);
    cheek.rotation.x = -0.10;
    caseGroup.add(cheek);
  }

  // Compact black aluminum-edged flight-case cover / floor monitor box leaning against W00 in rear corner (f111/f118!)
  const cornerBox = new THREE.Group();
  cornerBox.position.set(4.20, yFloor, 0.14);
  cornerBox.rotation.x = -0.07;
  const cbW = 0.50, cbH = 0.52, cbD = 0.11;
  const cbBody = new THREE.Mesh(new THREE.BoxGeometry(cbW, cbH, cbD), mats.flightCaseBlack);
  cbBody.position.y = cbH * 0.5;
  cbBody.castShadow = true;
  cornerBox.add(cbBody);
  for (const sx of [-cbW * 0.5, cbW * 0.5]) {
    const trimV = new THREE.Mesh(new THREE.BoxGeometry(0.020, cbH + 0.01, cbD + 0.008), mats.brushedAlum);
    trimV.position.set(sx, cbH * 0.5, 0);
    cornerBox.add(trimV);
  }
  for (const py of [0.01, cbH - 0.01]) {
    const trimH = new THREE.Mesh(new THREE.BoxGeometry(cbW + 0.01, 0.020, cbD + 0.008), mats.brushedAlum);
    trimH.position.set(0, py, 0);
    cornerBox.add(trimH);
  }
  g.add(cornerBox);

  return g;
}

/**
 * Sleek White Curved Reception Desk (#28, f230..f249) with smooth rounded ends,
 * warm recessed bottom LED toe-kick glow strip, dark-blue `go` front fascia mark,
 * desktop monitor, tabletop mini flags & adjacent sleek white entry turnstile.
 */
function buildReceptionDesk(THREE, { xFront, xBack, zMin, zMax, yFloor, goLogoTex, glowTex, mats }) {
  const g = new THREE.Group();
  g.name = "white_curved_reception_desk_slot28";

  const depth = Math.abs(xFront - xBack); // ~0.92 m
  const length = zMax - zMin;             // ~3.80 m
  const cx = (xFront + xBack) * 0.5;
  const cz = (zMin + zMax) * 0.5;
  const totalH = 1.05;
  const toeH = 0.058;
  const radius = Math.min(0.46, depth * 0.49);

  // Build smooth U-rounded counter outer perimeter in XZ (rounded on front +X corners, clean back return!)
  const makeRoundedPlan = (wX, lZ, r) => {
    const hx = wX * 0.5;
    const hz = lZ * 0.5;
    const rr = Math.min(r, hx - 0.01, hz - 0.01);
    const s = new THREE.Shape();
    // Shape X -> local X, Shape Y -> local -Z (after rotateX(-PI/2))
    s.moveTo(-hx, -hz);
    s.lineTo(hx - rr, -hz);
    s.absarc(hx - rr, -hz + rr, rr, -Math.PI / 2, 0, false);
    s.lineTo(hx, hz - rr);
    s.absarc(hx - rr, hz - rr, rr, 0, Math.PI / 2, false);
    s.lineTo(-hx, hz);
    s.closePath();
    return s;
  };

  // 1. Main curved white lacquer fascia counter body (floating cleanly 5.8 cm above floor on recessed toe-kick!)
  const bodyH = totalH - toeH;
  const outerShape = makeRoundedPlan(depth, length, radius);
  const bodyGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: bodyH,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 24,
  });
  bodyGeo.rotateX(-Math.PI / 2); // extrudes upwards along +Y
  const bodyMesh = new THREE.Mesh(bodyGeo, mats.glossWhite);
  bodyMesh.position.set(cx, yFloor + toeH, cz);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  g.add(bodyMesh);

  // 2. Recessed matte-dark toe-kick plinth underneath
  const plinthShape = makeRoundedPlan(depth - 0.14, length - 0.14, Math.max(0.10, radius - 0.08));
  const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, { depth: toeH + 0.01, bevelEnabled: false, curveSegments: 20 });
  plinthGeo.rotateX(-Math.PI / 2);
  const plinthMesh = new THREE.Mesh(plinthGeo, mats.darkMetal);
  plinthMesh.position.set(cx - 0.03, yFloor, cz);
  g.add(plinthMesh);

  // 3. Continuous warm-white recessed LED toe-kick glow strip curving around the entire counter base!
  const ledShape = makeRoundedPlan(depth - 0.055, length - 0.055, Math.max(0.14, radius - 0.035));
  const ledGeo = new THREE.ExtrudeGeometry(ledShape, { depth: 0.026, bevelEnabled: false, curveSegments: 24 });
  ledGeo.rotateX(-Math.PI / 2);
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff6e6),
    emissiveIntensity: 3.1,
    roughness: 0.15,
    metalness: 0.0,
  });
  const ledMesh = new THREE.Mesh(ledGeo, ledMat);
  ledMesh.position.set(cx - 0.008, yFloor + 0.016, cz);
  g.add(ledMesh);

  // Soft warm floor light-wash halo decal cast onto the pale tile floor along the front & curves (f230/f243/f246!)
  if (glowTex) {
    const haloMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0xfff8ec,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloPlane = new THREE.Mesh(new THREE.PlaneGeometry(depth + 0.72, length + 0.78), haloMat);
    haloPlane.rotation.x = -Math.PI / 2;
    haloPlane.position.set(cx + 0.14, yFloor + 0.005, cz);
    g.add(haloPlane);
  }

  // 4. Crisp dark-blue `go` mark near bottom-right of the front fascia (exact position seen in f246!)
  if (goLogoTex) {
    const goMat = new THREE.MeshStandardMaterial({
      map: goLogoTex,
      transparent: true,
      alphaTest: 0.05,
      roughness: 0.35,
      depthWrite: false,
    });
    const goMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), goMat);
    goMesh.rotation.y = Math.PI / 2; // faces +X toward lobby visitors
    goMesh.position.set(xFront + 0.009, yFloor + 0.27, zMin + 0.88);
    g.add(goMesh);
  }

  // 5. Matte-black receptionist monitor behind top rim + twin tabletop mini flags on chrome base (f230/f249!)
  const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.31, 0.54), mats.matteBlack);
  monitor.position.set(xBack + 0.24, yFloor + totalH + 0.10, cz - 0.25);
  monitor.castShadow = true;
  g.add(monitor);

  for (const fz of [zMax - 0.32, zMin + 0.30]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.012, 16), mats.brushedAlum);
    base.position.set(xFront - 0.24, yFloor + totalH + 0.006, fz);
    g.add(base);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.30, 8), mats.brushedAlum);
    mast.position.set(xFront - 0.24, yFloor + totalH + 0.155, fz);
    g.add(mast);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, 0.10),
      new THREE.MeshStandardMaterial({ color: 0xf4f5f6, roughness: 0.72, side: THREE.DoubleSide })
    );
    flag.position.set(xFront - 0.24, yFloor + totalH + 0.24, fz + 0.068);
    flag.rotation.y = Math.PI / 2 + 0.25;
    g.add(flag);
  }

  // 6. Sleek white architectural entry turnstile gate sitting at slot #28 (visible in f249!)
  const gateGroup = new THREE.Group();
  gateGroup.name = "lobby_entry_turnstile_slot28";
  gateGroup.position.set(-12.56, yFloor, 7.20);
  const gateBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.96, 1.24), mats.glossWhite);
  gateBody.position.y = 0.48;
  gateBody.castShadow = true;
  gateBody.receiveShadow = true;
  gateGroup.add(gateBody);
  const gateTop = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.018, 1.25), mats.matteBlack);
  gateTop.position.y = 0.968;
  gateGroup.add(gateTop);
  g.add(gateGroup);

  return g;
}

// ============================================================================
// MAIN ZONE BUILDER
// ============================================================================

export async function buildZone(THREE, ctx = {}) {
  const root = new THREE.Group();
  root.name = "zone_stage_props";

  const wall0 = ctx?.room?.walls?.[0];
  if (!wall0) return root;

  const M0 = toMat4(THREE, wall0.transform);
  const wallH = Number(wall0.dimensions?.[1]) || 4.92;
  const wallCenterY = M0.elements[13];
  const floorY = ctx.floorY ?? (wallCenterY - wallH * 0.5);
  const ceilY = ctx.ceilingY ?? ctx.ceilY ?? (wallCenterY + wallH * 0.5);
  const localFloorY = floorY - wallCenterY;
  const roomH = ceilY - floorY;

  const wallFrame = new THREE.Group();
  wallFrame.name = "zone_stage_props_wall0_frame";
  wallFrame.matrixAutoUpdate = false;
  wallFrame.matrix.copy(M0);
  root.add(wallFrame);

  // Load homography-rectified hackathon banner texture from twin_textures/hackathon_banner.jpg
  const scanBase = ctx.scanBaseUrl || "/scans/scan_20261128T194021Z";
  const bannerLoaded = await loadTextureAsync(THREE, `${scanBase}/twin_textures/hackathon_banner.jpg`, {
    srgb: true,
    anisotropy: 12,
  });
  const bannerTex = bannerLoaded || makeFallbackBannerTexture(THREE);
  const oakColTex = makePerforatedOakColumnTexture(THREE);
  const goLogoTex = makeGoLogoTexture(THREE, { transparent: true });
  const mixerTex = makeAudioMixerTexture(THREE);
  const glowTex = makeLedFloorGlowTexture(THREE);

  // ---- Shared High-Craft Materials ----
  const mats = {
    brushedAlum: new THREE.MeshStandardMaterial({
      color: 0xc8cdd2,
      roughness: 0.28,
      metalness: 0.82,
      envMapIntensity: 0.95,
    }),
    matteBlack: new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.72,
      metalness: 0.14,
      envMapIntensity: 0.35,
    }),
    flightCaseBlack: new THREE.MeshStandardMaterial({
      color: 0x181a1f,
      roughness: 0.62,
      metalness: 0.12,
      envMapIntensity: 0.40,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x2a2e34,
      roughness: 0.38,
      metalness: 0.65,
      envMapIntensity: 0.72,
    }),
    matteWhite: new THREE.MeshStandardMaterial({
      color: 0xf4f3ee,
      roughness: 0.46,
      metalness: 0.02,
      envMapIntensity: 0.45,
    }),
    matteFoamWhite: new THREE.MeshStandardMaterial({
      color: 0xf2efe8,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.36,
    }),
    glossWhite: new THREE.MeshPhysicalMaterial({
      color: 0xf7f6f2,
      roughness: 0.24,
      metalness: 0.02,
      clearcoat: 0.68,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.68,
    }),
    turcornRed: new THREE.MeshStandardMaterial({
      color: 0xdc2e3d,
      roughness: 0.36,
      metalness: 0.04,
      envMapIntensity: 0.56,
    }),
    oakColumn: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: oakColTex || null,
      roughness: 0.58,
      metalness: 0.02,
      envMapIntensity: 0.48,
    }),
  };

  // ============================================================================
  // 1. STAGE STRUCTURAL OAK COLUMN (#02 / W12) + FLOOR CHARGING BOLLARD (f035/f038)
  // ============================================================================
  const colW = 0.824; // x = 2.930 .. 3.754 (clears W12 at x = 2.923 by 7 mm -> zero z-fighting!)
  const colD = 0.870; // z = 11.818 .. 12.688
  const colMesh = new THREE.Mesh(new THREE.BoxGeometry(colW, roomH, colD), mats.oakColumn);
  colMesh.name = "stage_oak_column_slot02";
  colMesh.position.set(3.342, localFloorY + roomH * 0.5, 12.253);
  colMesh.castShadow = true;
  colMesh.receiveShadow = true;
  wallFrame.add(colMesh);

  // Dark brushed-steel cylindrical charging/mic floor bollard right in front of column #02 (f035/f038)
  const bollard = new THREE.Group();
  bollard.name = "stage_floor_bollard";
  bollard.position.set(3.15, localFloorY, 11.66);
  const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.125, 0.016, 20), mats.brushedAlum);
  bBase.position.y = 0.008;
  bollard.add(bBase);
  const bShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.38, 20), mats.darkMetal);
  bShaft.position.y = 0.205;
  bShaft.castShadow = true;
  bollard.add(bShaft);
  const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.068, 0.055, 20), mats.brushedAlum);
  bCap.position.y = 0.415;
  bollard.add(bCap);
  const bLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, 0.012, 0.026),
    new THREE.MeshStandardMaterial({ color: 0x66ccff, emissive: new THREE.Color(0x2898ff), emissiveIntensity: 2.0 })
  );
  bLed.position.set(0, 0.445, -0.01);
  bollard.add(bLed);
  wallFrame.add(bollard);

  // ============================================================================
  // 2. BOTH `e2vc × fal × Terminal Istanbul — generative media hackathon` BANNERS
  //    - Banner A: beside revolving door & `turcorn` sign (f010, f208, f211, f217)
  //    - Banner B: beside front stage column #02 (f035, f038)
  // ============================================================================
  const bannerA = buildRollUpBanner(THREE, {
    x: -4.40,
    yFloor: localFloorY,
    z: 11.50,
    yawRad: Math.PI - 0.04, // front faces -Z into the hall (toward f010/f211!)
    bannerTex,
    mats,
  });
  bannerA.name = "hackathon_rollup_banner_entrance";
  bannerA.userData.movableProp = { id: "prop_banner_entrance", label: "Hackathon Roll-Up Banner (Entrance)", category: "stage_prop" };
  wallFrame.add(bannerA);

  const bannerB = buildRollUpBanner(THREE, {
    x: 2.36,
    yFloor: localFloorY,
    z: 11.82,
    yawRad: Math.PI + 0.14, // front faces -Z slightly toward hall center (toward f035/f038!)
    bannerTex,
    mats,
  });
  bannerB.name = "hackathon_rollup_banner_stage";
  bannerB.userData.movableProp = { id: "prop_banner_stage", label: "Hackathon Roll-Up Banner (Stage)", category: "stage_prop" };
  wallFrame.add(bannerB);

  // ============================================================================
  // 3. RED 3D SCULPTURAL `turcorn` FLOOR LETTERS ON WHITE PLINTH (f010, f217)
  // ============================================================================
  const turcornProp = buildTurcornSign(THREE, {
    xCenter: -5.54,
    yFloor: localFloorY,
    zCenter: 11.80,
    mats,
  });
  turcornProp.userData.movableProp = { id: "prop_turcorn_sign", label: "Turcorn 3D Floor Sign", category: "stage_prop" };
  wallFrame.add(turcornProp);

  // ============================================================================
  // 4. WHITE SCULPTURAL 3D `#` HASHTAG FLOOR CUTOUT (f157, f160, f182)
  // ============================================================================
  const hashtagProp = buildHashtagProp(THREE, {
    xCenter: -4.97,
    yFloor: localFloorY,
    zCenter: 4.51,
    mats,
  });
  hashtagProp.userData.movableProp = { id: "prop_hashtag_cutout", label: "# Hashtag Floor Sculpture", category: "stage_prop" };
  wallFrame.add(hashtagProp);

  // ============================================================================
  // 5. WHITE CURVED SCULPTURAL LECTERN / PODIUM (#33, f048, f070)
  // ============================================================================
  const lecternProp = buildCurvedLectern(THREE, {
    xCenter: 3.80,
    yFloor: localFloorY,
    zCenter: 12.95,
    goLogoTex,
    mats,
  });
  lecternProp.userData.movableProp = { id: "prop_lectern_podium", label: "Speaker Lectern Podium", category: "stage_prop" };
  wallFrame.add(lecternProp);

  // ============================================================================
  // 6. AUDIO MIXING CONSOLE DESK (#22, f111, f118)
  // ============================================================================
  const audioDeskProp = buildAudioMixingDesk(THREE, {
    xCenter: 3.90,
    yFloor: localFloorY,
    zCenter: 3.06,
    mixerTex,
    mats,
  });
  audioDeskProp.userData.movableProp = { id: "prop_audio_mixer_desk", label: "Yamaha Audio Mixing Desk", category: "stage_prop" };
  wallFrame.add(audioDeskProp);

  // ============================================================================
  // 7. WHITE CURVED RECEPTION DESK (#28, f230, f243, f246, f249)
  // ============================================================================
  const receptionProp = buildReceptionDesk(THREE, {
    xFront: -11.16,
    xBack: -12.08,
    zMin: 7.62,
    zMax: 11.42,
    yFloor: localFloorY,
    goLogoTex,
    glowTex,
    mats,
  });
  receptionProp.userData.movableProp = { id: "prop_reception_desk", label: "Curved Reception Desk", category: "stage_prop" };
  wallFrame.add(receptionProp);

  return root;
}
