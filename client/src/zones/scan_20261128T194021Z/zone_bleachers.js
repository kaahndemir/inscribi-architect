// Zone: Bilişim Vadisi Main Stage 5-Tier Wooden Amphitheater Bleachers (Pure Three.js, 60 FPS)
// Built in Wall 0's exact ARKit rigid coordinate frame (`ctx.room.walls[0].transform`), grounded at `ctx.floorY`.
// Calibrated pixel-for-pixel against ARKit posed frames f176, f189, f195, f204, f160, f114.

export const COVERED_SLOTS = [];

// ---- Calibrated Wall 0 Local-Frame Dimensions (metres, verified across f176/f189/f195/f204/f160/f114) ----
const BLEACHERS = {
  xMin: -4.46,       // Flush to Wall 1 oak acoustic panel reveal (left side)
  xMax: 3.34,        // Stops cleanly before right audio-desk service corridor (W03 at +4.544)
  zBack: 0.04,       // Clears W00 acoustic oak paneling with zero z-fighting
  topDepth: 0.52,    // Tier 5 (topmost against W00): cushion-only depth (z = 0.04 .. 0.56)
  stepDepth: 0.74,   // Tiers 1–4 walkable seating tiers (zFronts = 3.52, 2.78, 2.04, 1.30, 0.56)
  stepRise: 0.360,   // Uniform 36 cm architectural tier rise (hTops = 0.36, 0.72, 1.08, 1.44, 1.80 m)
  treadThick: 0.032, // Honey-oak top tread deck thickness
  trimH: 0.024,      // White powder-coated front edge trim nosing height
  trimD: 0.018,      // Front trim nosing projection
  recessH: 0.040,    // Shadow & LED under-lip recess height below overhang
  recessD: 0.034,    // Riser setback beneath tread lip
  stairX0: -1.01,    // Central stepped aisle left bound (centered at -0.57 m)
  stairX1: -0.13,    // Central stepped aisle right bound (0.88 m wide)
  stairDepth: 0.30,  // Half-rise intermediate stair box projection depth
  cushionW: 0.485,   // Square tufted cushion width
  cushionH: 0.126,   // Tufted cushion height
  cushionD: 0.425,   // Tufted cushion depth
};

function toMat4(THREE, t) {
  const flat = (Array.isArray(t?.[0]) ? t.flat() : t || []).map(Number);
  const m = new THREE.Matrix4();
  if (flat.length === 16) m.fromArray(flat);
  return m;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w, h) {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  return cv;
}

/**
 * Procedural satin honey-oak wood plank PBR texture set (#c78f4f warm amber oak matching f176/f195/f114).
 */
function makeHoneyOakTextures(THREE) {
  const W = 1024;
  const H = 512;
  const colCv = makeCanvas(W, H);
  if (!colCv) return { map: null, bumpMap: null, roughnessMap: null };
  const bumpCv = makeCanvas(W, H);
  const roughCv = makeCanvas(W, H);

  const ctx = colCv.getContext("2d");
  const bctx = bumpCv.getContext("2d");
  const rctx = roughCv.getContext("2d");
  const rand = seededRand(20261128);

  // Warm honey-oak base (#c78f4f)
  const br = 199, bg = 143, bb = 79;
  ctx.fillStyle = `rgb(${br},${bg},${bb})`;
  ctx.fillRect(0, 0, W, H);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, W, H);
  rctx.fillStyle = "#626262"; // ~0.38 satin varnished honey-oak gloss matching f195/f114
  rctx.fillRect(0, 0, W, H);

  // 6 horizontal oak plank strips with subtle tonal variance & fine board seams
  const plankCount = 6;
  const plankH = H / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const toneShift = (rand() - 0.5) * 16;
    ctx.fillStyle = `rgba(${Math.round(br + toneShift)},${Math.round(bg + toneShift * 0.85)},${Math.round(bb + toneShift * 0.68)},0.48)`;
    ctx.fillRect(0, y0, W, plankH);

    // Subtle board seam groove
    ctx.fillStyle = "rgba(86,52,22,0.32)";
    ctx.fillRect(0, y0, W, 1.5);
    bctx.fillStyle = "#484848";
    bctx.fillRect(0, y0, W, 2);
    rctx.fillStyle = "#a8a8a8";
    rctx.fillRect(0, y0, W, 2);
  }

  // Flowing oak cathedral wood grain fibers
  for (let i = 0; i < 460; i++) {
    const y0 = rand() * H;
    const dark = rand() > 0.30;
    const delta = dark ? -(14 + rand() * 24) : (10 + rand() * 16);
    const alpha = dark ? (0.14 + rand() * 0.22) : (0.10 + rand() * 0.14);
    ctx.strokeStyle = `rgba(${Math.max(45, Math.min(245, Math.round(br + delta)))},${Math.max(30, Math.min(210, Math.round(bg + delta * 0.82)))},${Math.max(18, Math.min(165, Math.round(bb + delta * 0.65)))},${alpha.toFixed(3)})`;
    ctx.lineWidth = 0.8 + rand() * 2.1;
    const amp = 1.6 + rand() * 4.8;
    const freq = 0.004 + rand() * 0.008;
    const phase = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    for (let x = 0; x <= W; x += 64) {
      ctx.lineTo(x, y0 + Math.sin(x * freq + phase) * amp);
    }
    ctx.stroke();

    if (dark && i % 2 === 0) {
      bctx.strokeStyle = `rgba(98,98,98,${(alpha * 0.8).toFixed(3)})`;
      bctx.lineWidth = 1.0;
      bctx.beginPath();
      bctx.moveTo(0, y0);
      for (let x = 0; x <= W; x += 128) {
        bctx.lineTo(x, y0 + Math.sin(x * freq + phase) * amp);
      }
      bctx.stroke();

      rctx.strokeStyle = `rgba(128,128,128,${(alpha * 0.55).toFixed(3)})`;
      rctx.lineWidth = 1.2;
      rctx.beginPath();
      rctx.moveTo(0, y0);
      rctx.lineTo(W, y0);
      rctx.stroke();
    }
  }

  // Fine oak vessel pores
  for (let i = 0; i < 820; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = `rgba(${br - 46},${bg - 38},${bb - 28},0.16)`;
    ctx.fillRect(x, y, 7 + rand() * 22, 1.1);
  }

  const wrap = (cv, srgb) => {
    const tex = new THREE.CanvasTexture(cv);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 12;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: wrap(colCv, true),
    bumpMap: wrap(bumpCv, false),
    roughnessMap: wrap(roughCv, false),
  };
}

/**
 * Woven velvet/fabric micro-texture for the padded amphitheater cushions.
 */
function makeCushionFabricBump(THREE) {
  const S = 256;
  const cv = makeCanvas(S, S);
  if (!cv) return null;
  const ctx = cv.getContext("2d");
  const rand = seededRand(5150);

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) {
    for (let x = 0; x < S; x += 2) {
      const v = 114 + Math.round(rand() * 28 + (((x + y) & 2) ? 6 : -6));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Circular-hole staggered perforated white steel sheet texture (alpha-tested, matching f114/f118 guardrails!).
 */
function makePerforatedMeshTexture(THREE) {
  const W = 512;
  const H = 512;
  const cv = makeCanvas(W, H);
  if (!cv) return null;
  const ctx = cv.getContext("2d");

  // Clean powder-coated white sheet with crisp dark-edged circular staggered perforations
  ctx.fillStyle = "#f2f3f1";
  ctx.fillRect(0, 0, W, H);

  const pitchX = 24;
  const pitchY = 20.8; // hexagonal packing ~sqrt(3)/2
  const holeR = 7.4;

  // Draw crisp inner rim AO rings first, then punch transparent holes
  ctx.globalCompositeOperation = "source-over";
  let row = 0;
  for (let y = pitchY * 0.5; y < H + pitchY; y += pitchY, row++) {
    const xOff = (row % 2) * (pitchX * 0.5);
    for (let x = xOff; x < W + pitchX; x += pitchX) {
      ctx.beginPath();
      ctx.arc(x, y, holeR + 1.4, 0, Math.PI * 2);
      ctx.fillStyle = "#cfd2d0";
      ctx.fill();
    }
  }

  ctx.globalCompositeOperation = "destination-out";
  row = 0;
  for (let y = pitchY * 0.5; y < H + pitchY; y += pitchY, row++) {
    const xOff = (row % 2) * (pitchX * 0.5);
    for (let x = xOff; x < W + pitchX; x += pitchX) {
      ctx.beginPath();
      ctx.arc(x, y, holeR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = "source-over";

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Merges BoxGeometry descriptors into 1 BufferGeometry with per-box wood UV variation & subtle vertex AO.
 */
function buildMergedWoodBoxes(THREE, boxes) {
  const rand = seededRand(8842);
  const posArr = [];
  const normArr = [];
  const uvArr = [];
  const colArr = [];
  const idxArr = [];
  let vo = 0;

  for (const b of boxes) {
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const idx = geo.index;

    const uOff = b.uOff ?? rand();
    const vOff = b.vOff ?? rand();
    const tone = b.tone ?? (0.97 + rand() * 0.05);
    const edgeAo = b.edgeAo ?? 0.94;

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const lz = pos.getZ(i);
      const nx = norm.getX(i);
      const ny = norm.getY(i);

      posArr.push(lx + b.x, ly + b.y, lz + b.z);
      normArr.push(nx, ny, norm.getZ(i));

      if (Math.abs(ny) > 0.5) {
        uvArr.push(uOff + uv.getX(i) * (b.w / 1.4), vOff + uv.getY(i) * (b.d / 0.8));
      } else if (Math.abs(nx) > 0.5) {
        uvArr.push(uOff + uv.getX(i) * (b.d / 1.2), vOff + uv.getY(i) * (b.h / 0.7));
      } else {
        uvArr.push(uOff + uv.getX(i) * (b.w / 1.4), vOff + uv.getY(i) * (b.h / 0.7));
      }

      let ao = 1.0;
      if (ly < 0) ao *= edgeAo;
      if (lz < 0 && Math.abs(ny) > 0.5) ao *= 0.96;
      const c = Math.min(1.0, tone * ao);
      colArr.push(c, c * 0.995, c * 0.985);
    }

    for (let i = 0; i < idx.count; i++) idxArr.push(idx.getX(i) + vo);
    vo += pos.count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(posArr, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normArr, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvArr, 2));
  merged.setAttribute("color", new THREE.Float32BufferAttribute(colArr, 3));
  merged.setIndex(idxArr);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Smooth plush bevelled square cushion BufferGeometry with domed top crown & gentle upholstery piping contour.
 * Origin sits on bottom face (y = 0 .. h).
 */
function buildPillowCushionGeometry(THREE, w, h, d) {
  const segX = 10;
  const segY = 6;
  const segZ = 10;
  const geo = new THREE.BoxGeometry(w, h, d, segX, segY, segZ);
  const pos = geo.attributes.position;
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hd = d * 0.5;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / hw; // -1..1
    const ny = y / hh; // -1..1
    const nz = z / hd; // -1..1

    // Soft superellipsoid corner rounding in XZ
    const r2 = nx * nx + nz * nz;
    const cornerPinch = 1.0 - 0.045 * Math.pow(Math.max(0, r2 - 0.85), 1.4);
    x *= cornerPinch;
    z *= cornerPinch;

    // Gentle mid-height belly bulge & soft top/bottom edge tuck (matches plush cushions in f189/f195!)
    const belly = 1.0 + 0.032 * (1.0 - ny * ny);
    const edgeTuck = 1.0 - 0.055 * Math.pow(Math.abs(ny), 3.0);
    x *= belly * edgeTuck;
    z *= belly * edgeTuck;

    // Slight plush pillow crown dome on top face, flat seated base on bottom face
    const domeFactor = Math.max(0, 1.0 - 0.42 * (nx * nx + nz * nz));
    if (ny > 0) {
      y = y * (0.86 + 0.14 * domeFactor) + 0.011 * domeFactor * Math.pow(ny, 1.5);
    } else {
      // Softly round bottom perimeter while keeping flat contact center
      const botLift = 0.010 * Math.pow(Math.min(1, Math.max(Math.abs(nx), Math.abs(nz))), 4.0);
      y = Math.max(-hh, y + botLift * Math.abs(ny));
    }

    // Shift origin so bottom rests at y = 0
    pos.setXYZ(i, x, y + hh, z);
  }

  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds one rounded-arch white powder-coated tubular steel guardrail with perforated mesh infill panel
 * and side carriage skirt beam (matches f114, f118, f176, f182, f189, f204!).
 */
function buildSideGuardrail(THREE, { xPos, yTread, zBack, zFront, railHeight, isRightSide, mats }) {
  const g = new THREE.Group();
  const depth = Math.max(0.32, zFront - zBack);
  const zMid = (zBack + zFront) * 0.5;
  const rCorner = Math.min(0.11, depth * 0.24);
  const tubeR = 0.017;

  // 1. Continuous inverted-U rounded-arch white tubular frame in YZ plane at x = xPos
  const z0 = zBack + 0.025;
  const z1 = zFront - 0.025;
  const yBot = yTread - 0.085;
  const yTop = yTread + railHeight;

  const curvePath = new THREE.CurvePath();
  // Rear vertical leg up
  curvePath.add(new THREE.LineCurve3(
    new THREE.Vector3(0, yBot, z0),
    new THREE.Vector3(0, yTop - rCorner, z0)
  ));
  // Rear-top rounded elbow
  curvePath.add(new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, yTop - rCorner, z0),
    new THREE.Vector3(0, yTop, z0),
    new THREE.Vector3(0, yTop, z0 + rCorner)
  ));
  // Horizontal top rail
  curvePath.add(new THREE.LineCurve3(
    new THREE.Vector3(0, yTop, z0 + rCorner),
    new THREE.Vector3(0, yTop, z1 - rCorner)
  ));
  // Front-top rounded elbow
  curvePath.add(new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, yTop, z1 - rCorner),
    new THREE.Vector3(0, yTop, z1),
    new THREE.Vector3(0, yTop - rCorner, z1)
  ));
  // Front vertical leg down
  curvePath.add(new THREE.LineCurve3(
    new THREE.Vector3(0, yTop - rCorner, z1),
    new THREE.Vector3(0, yBot, z1)
  ));

  const tubeMesh = new THREE.Mesh(new THREE.TubeGeometry(curvePath, 42, tubeR, 10, false), mats.whiteSteel);
  tubeMesh.position.x = xPos;
  tubeMesh.castShadow = true;
  tubeMesh.receiveShadow = true;
  g.add(tubeMesh);

  // 2. Horizontal mid-top divider crossbar below arch curve (signature feature in f114!)
  const yBar = yTop - 0.145;
  const barLen = (z1 - z0) - tubeR * 1.4;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.026, barLen), mats.whiteSteel);
  topBar.position.set(xPos, yBar, zMid);
  topBar.castShadow = true;
  g.add(topBar);

  // Bottom horizontal frame channel resting at tread level
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, barLen), mats.whiteSteel);
  botBar.position.set(xPos, yTread + 0.032, zMid);
  g.add(botBar);

  // 3. Perforated white steel mesh infill panel spanning between botBar and topBar
  const meshH = Math.max(0.18, (yBar - 0.015) - (yTread + 0.044));
  const meshW = Math.max(0.18, barLen - 0.02);
  const perfGeo = new THREE.PlaneGeometry(meshW, meshH);
  // Tile circular perforations cleanly in physical scale (~22 holes/m)
  const uv = perfGeo.attributes.uv;
  const repU = meshW / 0.34;
  const repV = meshH / 0.34;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * repU, uv.getY(i) * repV);
  }
  uv.needsUpdate = true;
  const perfMesh = new THREE.Mesh(perfGeo, mats.perforatedMesh);
  perfMesh.rotation.y = Math.PI / 2;
  perfMesh.position.set(xPos, (yBar - 0.015 + yTread + 0.044) * 0.5, zMid);
  perfMesh.castShadow = false;
  perfMesh.receiveShadow = true;
  g.add(perfMesh);

  // 4. White steel telescopic side carriage skirt beam & locking thumb knobs (prominent in f114!)
  const skirtH = 0.145;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.036, skirtH, depth + 0.01), mats.whiteSteel);
  skirt.position.set(xPos, yTread - skirtH * 0.45, zMid);
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  g.add(skirt);

  const knobSide = isRightSide ? 1 : -1;
  for (const kz of [z0 + 0.01, z1 - 0.01]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 10), mats.darkMetal);
    knob.rotation.z = Math.PI / 2;
    knob.position.set(xPos + knobSide * 0.026, yTread - 0.055, kz);
    g.add(knob);
  }

  return g;
}

export async function buildZone(THREE, ctx = {}) {
  const root = new THREE.Group();
  root.name = "zone_bleachers";

  const wall0 = ctx?.room?.walls?.[0];
  if (!wall0) return root;

  const M0 = toMat4(THREE, wall0.transform);
  const wallH = Number(wall0.dimensions?.[1]) || 4.92;
  const wallCenterY = M0.elements[13];
  const floorY = ctx.floorY ?? (wallCenterY - wallH * 0.5);
  const localFloorY = floorY - wallCenterY;

  // Build entire amphitheater inside Wall 0's exact ARKit rigid coordinate frame
  const wallFrame = new THREE.Group();
  wallFrame.name = "zone_bleachers_wall0_frame";
  wallFrame.matrixAutoUpdate = false;
  wallFrame.matrix.copy(M0);
  root.add(wallFrame);

  // ---- Calibrated Procedural PBR Textures & Materials ----
  const oakTex = makeHoneyOakTextures(THREE);
  const fabricBump = makeCushionFabricBump(THREE);
  const perfTex = makePerforatedMeshTexture(THREE);

  const honeyOakMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: oakTex.map,
    bumpMap: oakTex.bumpMap,
    bumpScale: 0.0022,
    roughnessMap: oakTex.roughnessMap,
    roughness: oakTex.roughnessMap ? 1.0 : 0.42,
    metalness: 0.02,
    envMapIntensity: 0.62,
    vertexColors: true,
  });

  const whiteTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf4f4f1,
    roughness: 0.36,
    metalness: 0.14,
    envMapIntensity: 0.58,
  });

  const whiteSteelMat = new THREE.MeshStandardMaterial({
    color: 0xf1f2ef,
    roughness: 0.34,
    metalness: 0.24,
    envMapIntensity: 0.66,
  });

  const perforatedMeshMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: perfTex || null,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.42,
    metalness: 0.22,
    envMapIntensity: 0.55,
  });

  const darkRecessMat = new THREE.MeshStandardMaterial({
    color: 0x1a1714,
    roughness: 0.90,
    metalness: 0.12,
    envMapIntensity: 0.16,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x22252a,
    roughness: 0.45,
    metalness: 0.55,
    envMapIntensity: 0.60,
  });

  const redCasterMat = new THREE.MeshStandardMaterial({
    color: 0xa92a24,
    roughness: 0.42,
    metalness: 0.08,
    envMapIntensity: 0.45,
  });

  // Warm LED under-lip emissive strip tucked under each tier overhang
  const ledStripMat = new THREE.MeshStandardMaterial({
    color: 0xfff4d8,
    emissive: new THREE.Color(0xfff0cc),
    emissiveIntensity: 1.85,
    roughness: 0.22,
    metalness: 0.0,
  });

  // Three exact fabric palettes matched across f160, f176, f189, f195:
  // Row 1 & Row 5 deep petrol-blue, Row 3 deep petrol-teal, Row 2 & Row 4 soft off-white
  const petrolBlueMat = new THREE.MeshStandardMaterial({
    color: 0x185271,
    bumpMap: fabricBump,
    bumpScale: 0.0025,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.42,
  });

  const petrolTealMat = new THREE.MeshStandardMaterial({
    color: 0x1d5e6d,
    bumpMap: fabricBump,
    bumpScale: 0.0025,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.42,
  });

  const offWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe8e6df,
    bumpMap: fabricBump,
    bumpScale: 0.0022,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.36,
  });

  const totalW = BLEACHERS.xMax - BLEACHERS.xMin; // 7.80 m
  const xCenter = (BLEACHERS.xMin + BLEACHERS.xMax) * 0.5; // -0.56 m

  const woodBoxes = [];
  const trimGroup = new THREE.Group();
  trimGroup.name = "bleachers_white_trim";
  wallFrame.add(trimGroup);

  const recessGroup = new THREE.Group();
  recessGroup.name = "bleachers_underlip_recess_and_led";
  wallFrame.add(recessGroup);

  // Helper: exact zBack..zFront bounds for tier t = 0 (bottom) .. 4 (top against W00)
  const tierBounds = [];
  for (let t = 0; t < 5; t++) {
    const zFront = BLEACHERS.zBack + BLEACHERS.topDepth + (4 - t) * BLEACHERS.stepDepth;
    const zBack = t === 4 ? BLEACHERS.zBack : (zFront - BLEACHERS.stepDepth);
    const hBot = t * BLEACHERS.stepRise;
    const hTop = (t + 1) * BLEACHERS.stepRise;
    tierBounds.push({ t, zBack, zFront, hBot, hTop, depth: zFront - zBack });
  }

  // ============================================================================
  // 1. FIVE STEPPED HONEY-OAK TIERS + WHITE EDGE TRIM + WARM UNDER-LIP LEDS
  // ============================================================================
  for (const tb of tierBounds) {
    const { t, zBack, zFront, hBot, hTop, depth } = tb;
    const yBot = localFloorY + hBot;
    const yTop = localFloorY + hTop;

    // Top overhanging honey-oak tread slab
    const treadD = depth + (t < 4 ? 0.04 : 0.0); // slight tuck under upper riser
    const treadZMid = (zFront + (zFront - treadD)) * 0.5;
    woodBoxes.push({
      x: xCenter,
      y: yTop - BLEACHERS.treadThick * 0.5,
      z: treadZMid,
      w: totalW - 0.024,
      h: BLEACHERS.treadThick,
      d: treadD,
      tone: 0.99 + (t % 2) * 0.015,
      edgeAo: 0.96,
    });

    // Front riser panel (set back under tread overhang lip with dark shadow channel above it!)
    const riserZFront = zFront - (t === 0 ? 0.008 : BLEACHERS.recessD);
    const riserTopY = t === 0
      ? (yTop - BLEACHERS.trimH)
      : (yTop - BLEACHERS.treadThick - BLEACHERS.recessH);
    const riserH = Math.max(0.08, riserTopY - yBot);
    const riserThick = 0.028;

    woodBoxes.push({
      x: xCenter,
      y: yBot + riserH * 0.5,
      z: riserZFront - riserThick * 0.5,
      w: totalW - 0.024,
      h: riserH,
      d: riserThick,
      tone: 0.945,
      edgeAo: 0.90,
    });

    // Enclosed dark structural under-tier carcass (zero see-through gaps from side/low angles)
    const coreH = Math.max(0.10, (hTop - BLEACHERS.treadThick - 0.01));
    const coreD = Math.max(0.10, (riserZFront - riserThick) - zBack);
    const coreMesh = new THREE.Mesh(
      new THREE.BoxGeometry(totalW - 0.14, coreH, coreD),
      darkRecessMat
    );
    coreMesh.position.set(xCenter, localFloorY + coreH * 0.5, zBack + coreD * 0.5);
    coreMesh.receiveShadow = true;
    recessGroup.add(coreMesh);

    // Recessed dark shadow slot right under the overhanging tread lip (Tiers 2–5, visible in f189/f195!)
    if (t > 0) {
      const slotMesh = new THREE.Mesh(
        new THREE.BoxGeometry(totalW - 0.028, BLEACHERS.recessH + 0.008, BLEACHERS.recessD + 0.02),
        darkRecessMat
      );
      slotMesh.position.set(
        xCenter,
        yTop - BLEACHERS.treadThick - BLEACHERS.recessH * 0.5,
        zFront - (BLEACHERS.recessD + 0.02) * 0.5 - 0.008
      );
      recessGroup.add(slotMesh);

      // Subtle vertical white steel carriage spacer brackets inside shadow slot (seen in f189/f195)
      for (let bx = BLEACHERS.xMin + 0.65; bx < BLEACHERS.xMax - 0.4; bx += 1.45) {
        const brk = new THREE.Mesh(new THREE.BoxGeometry(0.045, BLEACHERS.recessH, 0.024), whiteSteelMat);
        brk.position.set(bx, yTop - BLEACHERS.treadThick - BLEACHERS.recessH * 0.5, zFront - 0.024);
        recessGroup.add(brk);
      }
    }

    // Crisp white powder-coated front nosing edge trim strip across full tier width
    const nosing = new THREE.Mesh(
      new THREE.BoxGeometry(totalW, BLEACHERS.trimH, BLEACHERS.trimD),
      whiteTrimMat
    );
    nosing.position.set(xCenter, yTop - BLEACHERS.trimH * 0.5 + 0.001, zFront - BLEACHERS.trimD * 0.5 + 0.003);
    nosing.castShadow = true;
    nosing.receiveShadow = true;
    trimGroup.add(nosing);

    // Left & right white metal edge trim caps along outer sides of Tier 1..5
    for (const sideX of [BLEACHERS.xMin + 0.010, BLEACHERS.xMax - 0.010]) {
      const sideCap = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, BLEACHERS.trimH, depth),
        whiteTrimMat
      );
      sideCap.position.set(sideX, yTop - BLEACHERS.trimH * 0.5 + 0.001, (zBack + zFront) * 0.5);
      trimGroup.add(sideCap);

      // Vertical front corner white steel angle trim on Tier 1
      if (t === 0) {
        const vCorner = new THREE.Mesh(
          new THREE.BoxGeometry(0.028, BLEACHERS.stepRise, 0.024),
          whiteTrimMat
        );
        vCorner.position.set(sideX, yBot + BLEACHERS.stepRise * 0.5, zFront - 0.008);
        trimGroup.add(vCorner);
      }
    }

    // Warm LED under-lip emissive strip tucked beneath front overhang of every tier
    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(totalW - 0.08, 0.009, 0.011),
      ledStripMat
    );
    ledStrip.position.set(
      xCenter,
      yTop - BLEACHERS.treadThick - 0.005,
      zFront - 0.022
    );
    recessGroup.add(ledStrip);
  }

  // ============================================================================
  // 2. CENTRAL STEPPED AISLE — 4 HALF-RISE INTERMEDIATE STAIR BOXES (f176/f195)
  // ============================================================================
  const stairW = BLEACHERS.stairX1 - BLEACHERS.stairX0; // 0.88 m
  const stairCx = (BLEACHERS.stairX0 + BLEACHERS.stairX1) * 0.5; // -0.57 m
  const stairH = BLEACHERS.stepRise * 0.5; // 0.18 m half-rise
  const stairD = BLEACHERS.stairDepth;     // 0.30 m

  for (let t = 0; t < 4; t++) {
    const zRiser = tierBounds[t].zFront;
    const zStepFront = zRiser + stairD;
    const zStepMid = zRiser + stairD * 0.5;
    const yStepBot = localFloorY + t * BLEACHERS.stepRise;
    const yStepTop = yStepBot + stairH;

    // Honey-oak stair box body (top tread + front riser + side cheeks)
    woodBoxes.push({
      x: stairCx,
      y: yStepBot + stairH * 0.5,
      z: zStepMid,
      w: stairW - 0.026,
      h: stairH - 0.004,
      d: stairD - 0.010,
      tone: 1.01,
      edgeAo: 0.94,
    });

    // Signature crisp white rectangular metal trim frame around top & front edges (matches f195!)
    const fT = 0.022; // 2.2 cm crisp white square-tube frame profile
    // Top front rail
    const topF = new THREE.Mesh(new THREE.BoxGeometry(stairW, fT, fT), whiteTrimMat);
    topF.position.set(stairCx, yStepTop - fT * 0.5 + 0.002, zStepFront - fT * 0.5 + 0.002);
    topF.castShadow = true;
    trimGroup.add(topF);

    // Top left & right return rails + front left & right vertical legs
    for (const sx of [BLEACHERS.stairX0 + fT * 0.5, BLEACHERS.stairX1 - fT * 0.5]) {
      const topSide = new THREE.Mesh(new THREE.BoxGeometry(fT, fT, stairD + 0.004), whiteTrimMat);
      topSide.position.set(sx, yStepTop - fT * 0.5 + 0.002, zStepMid);
      trimGroup.add(topSide);

      const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(fT, stairH, fT), whiteTrimMat);
      frontLeg.position.set(sx, yStepBot + stairH * 0.5, zStepFront - fT * 0.5 + 0.002);
      frontLeg.castShadow = true;
      trimGroup.add(frontLeg);
    }

    // Subtle warm LED accent tucked under front stair step nosing
    const stairLed = new THREE.Mesh(new THREE.BoxGeometry(stairW - 0.07, 0.007, 0.008), ledStripMat);
    stairLed.position.set(stairCx, yStepTop - fT - 0.004, zStepFront - 0.012);
    recessGroup.add(stairLed);
  }

  // Merge all honey-oak wood boxes (tiers + stairs) into ONE high-performance mesh (1 draw call!)
  const woodMesh = new THREE.Mesh(buildMergedWoodBoxes(THREE, woodBoxes), honeyOakMat);
  woodMesh.name = "bleachers_honey_oak_tiers";
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  wallFrame.add(woodMesh);

  // ============================================================================
  // 3. 62 ALTERNATING TUFTED SQUARE CUSHIONS (3 InstancedMeshes -> 60 FPS!)
  //    Row 1: 12 Petrol-Blue | Row 2: 12 Off-White | Row 3: 12 Petrol-Teal
  //    Row 4: 12 Off-White   | Row 5 (top): 14 Continuous Petrol-Blue
  // ============================================================================
  const cushionGeo = buildPillowCushionGeometry(
    THREE,
    BLEACHERS.cushionW,
    BLEACHERS.cushionH,
    BLEACHERS.cushionD
  );

  const blueTransforms = []; // Row 1 (12) + Row 5 (14) = 26
  const tealTransforms = []; // Row 3 (12)
  const whiteTransforms = []; // Row 2 (12) + Row 4 (12) = 24

  const randCush = seededRand(4242);
  const dummy = new THREE.Object3D();

  const pushCushion = (arr, x, y, z) => {
    dummy.position.set(
      x + (randCush() - 0.5) * 0.007,
      y,
      z + (randCush() - 0.5) * 0.008
    );
    dummy.rotation.set(0, (randCush() - 0.5) * 0.022, 0);
    dummy.scale.set(1, 0.98 + randCush() * 0.04, 1);
    dummy.updateMatrix();
    arr.push(dummy.matrix.clone());
  };

  // Left span (6 cushions per row): xMin + 0.14 .. stairX0 - 0.12
  const leftStart = BLEACHERS.xMin + 0.14;
  const leftEnd = BLEACHERS.stairX0 - 0.16;
  const leftCount = 6;
  const leftStep = (leftEnd - leftStart - BLEACHERS.cushionW) / (leftCount - 1);

  // Right span (6 cushions per row): stairX1 + 0.16 .. xMax - 0.14
  const rightStart = BLEACHERS.stairX1 + 0.16;
  const rightEnd = BLEACHERS.xMax - 0.14;
  const rightCount = 6;
  const rightStep = (rightEnd - rightStart - BLEACHERS.cushionW) / (rightCount - 1);

  for (let t = 0; t < 5; t++) {
    const tb = tierBounds[t];
    const yTread = localFloorY + tb.hTop;
    const zCush = tb.zBack + 0.045 + BLEACHERS.cushionD * 0.5;

    if (t === 4) {
      // Top row (Row 5): 14 continuous deep petrol-blue cushions all the way across against W00!
      const topCount = 14;
      const topStart = BLEACHERS.xMin + 0.14;
      const topEnd = BLEACHERS.xMax - 0.14;
      const topStep = (topEnd - topStart - BLEACHERS.cushionW) / (topCount - 1);
      for (let i = 0; i < topCount; i++) {
        pushCushion(blueTransforms, topStart + BLEACHERS.cushionW * 0.5 + i * topStep, yTread, zCush);
      }
    } else {
      const targetArr = t === 0 ? blueTransforms : t === 2 ? tealTransforms : whiteTransforms;
      for (let i = 0; i < leftCount; i++) {
        pushCushion(targetArr, leftStart + BLEACHERS.cushionW * 0.5 + i * leftStep, yTread, zCush);
      }
      for (let i = 0; i < rightCount; i++) {
        pushCushion(targetArr, rightStart + BLEACHERS.cushionW * 0.5 + i * rightStep, yTread, zCush);
      }
    }
  }

  const addCushionInstanced = (name, matrices, mat) => {
    const inst = new THREE.InstancedMesh(cushionGeo, mat, matrices.length);
    inst.name = name;
    inst.castShadow = true;
    inst.receiveShadow = true;
    matrices.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    wallFrame.add(inst);
  };

  addCushionInstanced("bleachers_cushions_petrol_blue", blueTransforms, petrolBlueMat);
  addCushionInstanced("bleachers_cushions_petrol_teal", tealTransforms, petrolTealMat);
  addCushionInstanced("bleachers_cushions_off_white", whiteTransforms, offWhiteMat);

  // ============================================================================
  // 4. WHITE POWDER-COATED SIDE GUARDRAILS WITH PERFORATED MESH PANELS
  //    Stepping up BOTH left (xMin) & right (xMax) ends on Tiers 2, 3, 4, 5!
  //    Plus telescopic white steel leg struts & red caster wheels on exposed right flank (f114/f118).
  // ============================================================================
  const railsGroup = new THREE.Group();
  railsGroup.name = "bleachers_side_guardrails";
  wallFrame.add(railsGroup);

  const railMats = {
    whiteSteel: whiteSteelMat,
    perforatedMesh: perforatedMeshMat,
    darkMetal: darkMetalMat,
  };

  for (let t = 1; t < 5; t++) {
    const tb = tierBounds[t];
    const yTread = localFloorY + tb.hTop;
    const railH = t === 4 ? 0.84 : 0.78;
    const zR0 = tb.zBack + 0.02;
    const zR1 = tb.zFront - 0.02;

    railsGroup.add(buildSideGuardrail(THREE, {
      xPos: BLEACHERS.xMin - 0.015,
      yTread,
      zBack: zR0,
      zFront: zR1,
      railHeight: railH,
      isRightSide: false,
      mats: railMats,
    }));

    railsGroup.add(buildSideGuardrail(THREE, {
      xPos: BLEACHERS.xMax + 0.015,
      yTread,
      zBack: zR0,
      zFront: zR1,
      railHeight: railH,
      isRightSide: true,
      mats: railMats,
    }));

    // Exposed right-flank telescopic white steel support legs, diagonal braces & red casters (seen in f114/f118!)
    const xLeg = BLEACHERS.xMax - 0.03;
    const legTopY = yTread - 0.12;
    const legBotY = localFloorY + 0.085;
    const legH = Math.max(0.10, legTopY - legBotY);

    for (const lz of [tb.zBack + 0.10, tb.zFront - 0.10]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.046, legH, 0.046), whiteSteelMat);
      post.position.set(xLeg, legBotY + legH * 0.5, lz);
      post.castShadow = true;
      railsGroup.add(post);

      // Small red caster wheel underneath each telescopic truck
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.026, 14), redCasterMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(xLeg, localFloorY + 0.036, lz);
      railsGroup.add(wheel);

      // Caster fork bracket
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.042, 0.044), darkMetalMat);
      fork.position.set(xLeg, localFloorY + 0.068, lz);
      railsGroup.add(fork);
    }

    // Horizontal white wheel truck rail connecting front & rear casters
    const truck = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.048, tb.depth - 0.08), whiteSteelMat);
    truck.position.set(xLeg, localFloorY + 0.105, (tb.zBack + tb.zFront) * 0.5);
    railsGroup.add(truck);
  }

  return root;
}
