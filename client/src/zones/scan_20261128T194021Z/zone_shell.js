// Zone Shell — Pure-Three.js 1:1 Architectural Shell, Multi-Level Ceiling & Calibrated Lighting
// for Bilişim Vadisi Main Stage Amphitheater (scan_20261128T194021Z).
// Zero Blender dependencies · <12k triangles · 60 FPS with GTAOPass · Exact ARKit RoomPlan alignment.

import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const DEFAULT_SCAN_BASE = "/scans/scan_20261128T194021Z";

// World-metric tile repeat sizes matching our seamless 1024px / 512px PBR textures
const FLOOR_TILE_METERS = 2.40; // 2x2 tiles of 120 x 120 cm warm-gray matte porcelain
const OAK_TILE_W = 2.40;        // 2 panels x 1.20 m wide perforated honey-oak acoustic panels
const OAK_TILE_H = 2.00;        // 2 panels x 1.00 m tall
const PLASTER_TILE_METERS = 2.40;

// Measured architectural height planes relative to floorY (-1.589 m)
const SOFFIT_H = 4.191;         // Lower white gypsum ceiling soffit over front glass & lobby (W02,W04,W05,W07..W11)
const HIGH_CEIL_H = 4.920;      // Higher exposed white concrete amphitheater ceiling (W00,W01,W06,W12)

// Measured floor-local split coordinates for the L-shaped lower white ceiling soffit (f176, f192, f204, w00_ortho_grid)
const SIDE_SOFFIT_X = -6.91;    // Side white soffit band along W03 (fl_x <= -6.91)
const FRONT_SOFFIT_Y = 1.75;    // Front lobby & glass curtain wall soffit (fl_y >= +1.75)

function toMat4(THREE, t) {
  const flat = (Array.isArray(t?.[0]) ? t.flat() : t || []).map(Number);
  const m = new THREE.Matrix4();
  if (flat.length === 16) m.fromArray(flat);
  return m;
}

function dims3(d) {
  return Array.isArray(d) ? d.map(Number) : [0, 0, 0];
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function signedArea2D(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a * 0.5;
}

function makeSolidFallbackTexture(THREE, cssColor, isColor = true) {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 16;
  const g = cv.getContext("2d");
  g.fillStyle = cssColor;
  g.fillRect(0, 0, 16, 16);
  const tex = new THREE.CanvasTexture(cv);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function loadTexture(THREE, loader, url, {
  isColor = true,
  anisotropy = 12,
  repeat = true,
  fallbackCss = "#d8d6d0",
} = {}) {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.anisotropy = anisotropy;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => {
        resolve(makeSolidFallbackTexture(THREE, fallbackCss, isColor));
      },
    );
  });
}

function buildInstanced(THREE, name, geo, mat, matrices, { castShadow = false, receiveShadow = false } = {}) {
  if (!matrices || !matrices.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, matrices.length);
  im.name = name;
  im.castShadow = castShadow;
  im.receiveShadow = receiveShadow;
  for (let i = 0; i < matrices.length; i++) {
    im.setMatrixAt(i, matrices[i]);
  }
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

function mkMat(THREE, x, y, z, sx, sy, sz, rotEuler = null) {
  const q = rotEuler ? new THREE.Quaternion().setFromEuler(rotEuler) : new THREE.Quaternion();
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    q,
    new THREE.Vector3(sx, sy, sz),
  );
}

// World-metric UV-mapped 16-corner porcelain floor geometry with subtle perimeter grounding AO
function makePorcelainFloorGeometry(THREE, polyPts, tileMeters, bounds) {
  const clean = signedArea2D(polyPts) < 0 ? [...polyPts].reverse() : polyPts;
  const shape = new THREE.Shape(clean.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ShapeGeometry(shape, 1);

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const { minX, maxX, minY, maxY } = bounds;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, x / tileMeters, y / tileMeters);

    const dEdge = Math.min(x - minX, maxX - x, y - minY, maxY - y);
    const edgeAo = 0.90 + 0.10 * smoothstep(0.0, 0.55, dEdge);
    colors[i * 3] = edgeAo;
    colors[i * 3 + 1] = edgeAo * 0.998;
    colors[i * 3 + 2] = edgeAo * 0.994;
  }
  uv.needsUpdate = true;
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// Subdivided architectural wall box with continuous world-metric UVs & smooth corner/floor/ceiling AO.
// Positioned so interior face lies flush at z = frontZ (default 0.000m = exact ARKit plane!).
function makeWallBox(THREE, width, height, thickness, {
  tileW = PLASTER_TILE_METERS,
  tileH = PLASTER_TILE_METERS,
  uOffset = 0,
  vOffset = 0,
  warmFloorBounce = false,
} = {}) {
  const segX = Math.max(2, Math.min(12, Math.ceil(width / 0.85)));
  const segY = Math.max(4, Math.min(8, Math.ceil(height / 0.65)));
  const geo = new THREE.BoxGeometry(width, height, thickness, segX, segY, 1);

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);

  const halfW = width * 0.5;
  const halfH = height * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const lz = pos.getZ(i);
    const nx = norm.getX(i);
    const nz = norm.getZ(i);

    if (Math.abs(nz) > 0.5) {
      uv.setXY(i, (lx + halfW + uOffset) / tileW, (ly + halfH + vOffset) / tileH);
    } else if (Math.abs(nx) > 0.5) {
      uv.setXY(i, (lz + thickness * 0.5) / tileW, (ly + halfH + vOffset) / tileH);
    } else {
      uv.setXY(i, (lx + halfW + uOffset) / tileW, (lz + thickness * 0.5) / tileH);
    }

    const distFloor = ly + halfH;
    const distCeil = halfH - ly;
    const distSide = Math.min(lx + halfW, halfW - lx);

    const floorAo = 0.84 + 0.16 * smoothstep(0.0, 0.36, distFloor);
    const ceilAo = 0.86 + 0.14 * smoothstep(0.0, 0.34, distCeil);
    const sideAo = 0.88 + 0.12 * smoothstep(0.0, 0.45, distSide);
    const ao = Math.max(0.76, floorAo * ceilAo * sideAo);

    const bounce = warmFloorBounce ? (1.0 - smoothstep(0.0, 0.45, distFloor)) * 0.016 : 0.0;
    colors[i * 3] = clamp01(ao * (1.0 + bounce));
    colors[i * 3 + 1] = clamp01(ao * (1.0 + bounce * 0.35));
    colors[i * 3 + 2] = clamp01(ao * (1.0 - bounce * 0.8));
  }

  uv.needsUpdate = true;
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

// Detailed lightweight wall-mounted matte-black PA speaker on steel wall bracket (f176, f189, f192, f013)
function buildWallSpeaker(THREE, mats, name) {
  const spk = new THREE.Group();
  spk.name = name;

  // Steel wall mounting plate + horizontal arm + pivot yoke
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.22, 0.018), mats.darkMetal);
  plate.name = `${name}_plate`;
  plate.position.set(0, -0.22, 0.009);
  spk.add(plate);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.16), mats.darkMetal);
  arm.name = `${name}_arm`;
  arm.position.set(0, -0.25, 0.09);
  spk.add(arm);

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 10), mats.darkMetal);
  post.name = `${name}_post`;
  post.position.set(0, -0.20, 0.155);
  spk.add(post);

  // Speaker cabinet (angled slightly down toward seating)
  const cabGrp = new THREE.Group();
  cabGrp.name = `${name}_cabinet_grp`;
  cabGrp.position.set(0, 0.06, 0.19);
  cabGrp.rotation.x = 0.16;
  spk.add(cabGrp);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.58, 0.31), mats.speakerBlack);
  body.name = `${name}_body`;
  body.castShadow = true;
  body.receiveShadow = true;
  cabGrp.add(body);

  // Slightly proud acoustic mesh grille on front (+Z)
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.315, 0.535, 0.016), mats.speakerGrille);
  grille.name = `${name}_grille`;
  grille.position.set(0, 0, 0.158);
  cabGrp.add(grille);

  // Subtle silver manufacturer emblem near bottom front of grille (visible in f013/f189)
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.018, 0.006), mats.brushedAlu);
  badge.name = `${name}_badge`;
  badge.position.set(0, -0.215, 0.168);
  cabGrp.add(badge);

  return spk;
}

// Floor-to-ceiling dark charcoal aluminum-mullion glass curtain wall bay builder (wall local X: [x0..x1], Y: [-H/2..+H/2])
function buildGlassCurtainSection(THREE, parentGrp, {
  namePrefix,
  x0,
  x1,
  wallH,
  glassH = SOFFIT_H,
  mullionStep = 1.38,
  transomY = 2.55,
  includeTransom = true,
  includeBackdrop = true,
  backdropZ = -0.105,
  backdropUOffset = 0.0,
  mats,
}) {
  const span = x1 - x0;
  if (span < 0.1) return;

  const yBot = -wallH * 0.5;
  const yTop = yBot + Math.min(glassH, wallH);
  const h = yTop - yBot;
  const midX = (x0 + x1) * 0.5;
  const midY = (yBot + yTop) * 0.5;

  const mulW = 0.082;
  const mulD = 0.155;
  const mulZ = -0.02;

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const frameMats = [];

  // Bottom sill rail (y = 0..0.12 m) & top head rail
  const sillH = 0.12;
  const headH = 0.085;
  frameMats.push(
    mkMat(THREE, midX, yBot + sillH * 0.5, mulZ, span + 0.02, sillH, mulD),
    mkMat(THREE, midX, yTop - headH * 0.5, mulZ, span + 0.02, headH, mulD),
  );

  // Horizontal transom at y_fl = transomY
  if (includeTransom && transomY > 0.5 && transomY < h - 0.35) {
    frameMats.push(mkMat(THREE, midX, yBot + transomY, mulZ, span, 0.068, mulD * 0.88));
  }

  // Extruded vertical structural mullions spaced evenly every ~mullionStep
  const bays = Math.max(1, Math.round(span / mullionStep));
  for (let b = 0; b <= bays; b++) {
    const mx = x0 + (b / bays) * span;
    frameMats.push(mkMat(THREE, mx, midY, mulZ, mulW, h, mulD));
  }

  const instFrame = buildInstanced(THREE, `${namePrefix}_mullions`, unitBox, mats.mullionDark, frameMats, {
    castShadow: false,
    receiveShadow: true,
  });
  if (instFrame) parentGrp.add(instFrame);

  // Continuous clean architectural tinted night glass sheet behind mullion faces
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(span - 0.04, h - sillH - headH),
    mats.curtainGlass,
  );
  glass.name = `${namePrefix}_glass`;
  glass.position.set(midX, midY + (sillH - headH) * 0.5, mulZ - 0.01);
  parentGrp.add(glass);

  // Flush scanned Vadistanbul night plaza exterior glued directly behind the glass frame (zero floating plane!)
  if (includeBackdrop && mats.plazaBackdropTex) {
    const bdW = Math.max(0.1, span - 0.02);
    const bdH = Math.max(0.2, h - sillH - headH + 0.04);
    const bdGeo = new THREE.PlaneGeometry(bdW, bdH);
    // World-continuous horizontal UVs across glass walls (1 panorama cycle = 11.5 m)
    const uv = bdGeo.attributes.uv;
    const u0 = backdropUOffset / 11.5;
    const u1 = (backdropUOffset + bdW) / 11.5;
    uv.setXY(0, u0, 1);
    uv.setXY(1, u1, 1);
    uv.setXY(2, u0, 0);
    uv.setXY(3, u1, 0);
    uv.needsUpdate = true;

    const bdMesh = new THREE.Mesh(bdGeo, mats.plazaBackdrop);
    bdMesh.name = `${namePrefix}_plaza_backdrop`;
    bdMesh.position.set(midX, midY + (sillH - headH) * 0.5, backdropZ);
    parentGrp.add(bdMesh);

    // Clean opaque dark-charcoal architectural exterior shell backing so Orbit never sees a floating billboard
    const backShell = new THREE.Mesh(new THREE.PlaneGeometry(bdW + 0.02, h), mats.mullionDark);
    backShell.name = `${namePrefix}_ext_backing`;
    backShell.rotation.y = Math.PI;
    backShell.position.set(midX, midY, backdropZ - 0.015);
    parentGrp.add(backShell);
  }
}

// Curved Glass Revolving Entrance Door ("döner kapı") on W05 (f217, f220, f224)
function buildRevolvingDoor(THREE, parentGrp, { cx, wallH, radius = 1.15, height = 2.46, mats }) {
  const rd = new THREE.Group();
  rd.name = "shell_w05_revolving_door";
  const yBot = -wallH * 0.5;
  rd.position.set(cx, yBot, 0.02);
  parentGrp.add(rd);

  const canopyH = 0.22;
  const glassH = height - canopyH;
  const segs = 24;

  // 1. Top cylindrical dark-aluminum drum canopy + ceiling soffit disc inside drum
  const canopyOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.035, radius + 0.035, canopyH, segs, 1, true),
    mats.mullionDark,
  );
  canopyOuter.name = "shell_revdoor_canopy_outer";
  canopyOuter.position.y = glassH + canopyH * 0.5;
  rd.add(canopyOuter);

  const canopyCap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.035, radius + 0.035, 0.03, segs),
    mats.mullionDark,
  );
  canopyCap.name = "shell_revdoor_canopy_cap";
  canopyCap.position.y = height;
  rd.add(canopyCap);

  const canopyUnderside = new THREE.Mesh(
    new THREE.CircleGeometry(radius + 0.01, segs),
    mats.darkMetal,
  );
  canopyUnderside.name = "shell_revdoor_canopy_underside";
  canopyUnderside.rotation.x = Math.PI / 2;
  canopyUnderside.position.y = glassH + 0.005;
  rd.add(canopyUnderside);

  // Iconic warm-white curved recessed LED halo light inside drum canopy (visible in f220 & f224!)
  const ledRing = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.56, 24),
    mats.emissiveWarm,
  );
  ledRing.name = "shell_revdoor_canopy_halo";
  ledRing.rotation.x = Math.PI / 2;
  ledRing.position.y = glassH - 0.004;
  rd.add(ledRing);

  // 2. Two curved glass side drum walls (left & right 96° arcs, open entry portal along +Z and -Z!)
  const arcSpan = (96 * Math.PI) / 180;
  // In CylinderGeometry, theta=0 is +Z, theta=PI/2 is +X, theta=PI is -Z, theta=3PI/2 is -X
  const sideStarts = [Math.PI * 0.5 - arcSpan * 0.5, Math.PI * 1.5 - arcSpan * 0.5];
  sideStarts.forEach((thetaStart, idx) => {
    const arcGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, glassH - 0.14, 14, 1, true, thetaStart, arcSpan),
      mats.curtainGlass,
    );
    arcGlass.name = `shell_revdoor_arc_glass_${idx}`;
    arcGlass.position.y = 0.07 + (glassH - 0.14) * 0.5;
    rd.add(arcGlass);

    // Bottom curved aluminum plinth ring & top rail
    const botArc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.018, radius + 0.018, 0.09, 14, 1, true, thetaStart, arcSpan),
      mats.mullionDark,
    );
    botArc.name = `shell_revdoor_arc_sill_${idx}`;
    botArc.position.y = 0.045;
    rd.add(botArc);

    const topArc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.018, radius + 0.018, 0.065, 14, 1, true, thetaStart, arcSpan),
      mats.mullionDark,
    );
    topArc.name = `shell_revdoor_arc_head_${idx}`;
    topArc.position.y = glassH - 0.032;
    rd.add(topArc);

    // Vertical dark aluminum corner jamb posts framing the entry portals
    for (const ang of [thetaStart, thetaStart + arcSpan]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.075, height, 0.095), mats.mullionDark);
      post.name = `shell_revdoor_post_${idx}`;
      post.position.set(Math.sin(ang) * radius, height * 0.5, Math.cos(ang) * radius);
      post.rotation.y = ang;
      rd.add(post);
    }
  });

  // 3. Central brushed-metal rotor column + 4 radial dark-framed glass wings (angled 32° like f224)
  const rotor = new THREE.Group();
  rotor.name = "shell_revdoor_rotor";
  rotor.rotation.y = 0.56;
  rd.add(rotor);

  const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, glassH, 12), mats.mullionDark);
  spindle.name = "shell_revdoor_spindle";
  spindle.position.y = glassH * 0.5;
  rotor.add(spindle);

  const wingLen = radius - 0.075;
  const wingH = glassH - 0.04;
  for (let w = 0; w < 4; w++) {
    const wg = new THREE.Group();
    wg.name = `shell_revdoor_wing_${w}`;
    wg.rotation.y = (w * Math.PI) / 2;
    rotor.add(wg);

    // Top, bottom, outer vertical dark frame rails
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(wingLen, 0.09, 0.045), mats.mullionDark);
    botBar.position.set(wingLen * 0.5 + 0.04, 0.055, 0);
    wg.add(botBar);

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(wingLen, 0.065, 0.045), mats.mullionDark);
    topBar.position.set(wingLen * 0.5 + 0.04, wingH - 0.035, 0);
    wg.add(topBar);

    const endStile = new THREE.Mesh(new THREE.BoxGeometry(0.052, wingH, 0.045), mats.mullionDark);
    endStile.position.set(wingLen + 0.03, wingH * 0.5, 0);
    wg.add(endStile);

    // Wing glass pane
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(wingLen - 0.05, wingH - 0.16), mats.curtainGlass);
    pane.position.set(wingLen * 0.5 + 0.02, wingH * 0.5 + 0.01, 0);
    wg.add(pane);

    // Horizontal brushed-stainless push bar at 1.02 m
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, wingLen * 0.72, 8), mats.brushedAlu);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(wingLen * 0.52 + 0.03, 1.02, 0.04);
    wg.add(bar);
  }

  // 4. Dark ribbed architectural floor entrance mat flush inside drum (f220, f224)
  const matDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius - 0.01, radius - 0.01, 0.006, segs),
    mats.entranceMat,
  );
  matDisc.name = "shell_revdoor_floor_mat";
  matDisc.position.y = 0.003;
  matDisc.receiveShadow = true;
  rd.add(matDisc);

  // 5. Upper clerestory glass + header framing from canopy top (height=2.46) up to soffit (SOFFIT_H=4.191)
  const clereH = Math.max(0.2, SOFFIT_H - height);
  const clereW = radius * 2.0 + 0.06;
  const headerBeam = new THREE.Mesh(new THREE.BoxGeometry(clereW, 0.085, 0.15), mats.mullionDark);
  headerBeam.name = "shell_revdoor_transom_rail";
  headerBeam.position.set(0, height + 0.04, -0.02);
  rd.add(headerBeam);

  const topHead = new THREE.Mesh(new THREE.BoxGeometry(clereW, 0.08, 0.15), mats.mullionDark);
  topHead.name = "shell_revdoor_top_rail";
  topHead.position.set(0, SOFFIT_H - 0.04, -0.02);
  rd.add(topHead);

  const clereGlass = new THREE.Mesh(new THREE.PlaneGeometry(clereW - 0.06, clereH - 0.14), mats.curtainGlass);
  clereGlass.name = "shell_revdoor_clerestory_glass";
  clereGlass.position.set(0, height + clereH * 0.5, -0.03);
  rd.add(clereGlass);
}

// Multi-Level Bilişim Vadisi Amphitheater Ceiling + HVAC Ducts + Diffusers + Stage Lighting Tracks + PAR Cans + Projector
// ALL meshes/groups strictly named with "ceil_" so room3d.js hides 100% of them cleanly in Top-Down Plan & Orbit!
function buildStageCeiling(THREE, bounds, mats) {
  const ceilGroup = new THREE.Group();
  ceilGroup.name = "ceil_group";

  const { minX, maxX, minY, maxY } = bounds;
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  // 1. High Exposed White Concrete Ceiling over Amphitheater (z = HIGH_CEIL_H = 4.92 m)
  // Covers fl_x in [SIDE_SOFFIT_X, +1.25], fl_y in [minY, FRONT_SOFFIT_Y]
  const highX0 = SIDE_SOFFIT_X - 0.04;
  const highX1 = 1.25;
  const highY0 = minY - 0.06;
  const highY1 = FRONT_SOFFIT_Y + 0.06;
  const highSlab = new THREE.Mesh(
    new THREE.BoxGeometry(highX1 - highX0, highY1 - highY0, 0.06),
    mats.ceilConcrete,
  );
  highSlab.name = "ceil_high_concrete_slab";
  highSlab.position.set((highX0 + highX1) * 0.5, (highY0 + highY1) * 0.5, HIGH_CEIL_H + 0.03);
  ceilGroup.add(highSlab);

  // Subtle architectural concrete structural rib beams across the high ceiling (f176)
  const ribMats = [];
  for (let ry = highY0 + 1.4; ry <= highY1 - 0.6; ry += 2.35) {
    ribMats.push(mkMat(THREE, (highX0 + highX1) * 0.5, ry, HIGH_CEIL_H - 0.05, highX1 - highX0, 0.14, 0.10));
  }
  const instRibs = buildInstanced(THREE, "ceil_concrete_ribs", unitBox, mats.ceilConcrete, ribMats);
  if (instRibs) ceilGroup.add(instRibs);

  // 2. Lower White Architectural Gypsum Soffit (z = SOFFIT_H = 4.191 m)
  // 2A. Front Glass Facade & Reception Lobby Soffit: fl_x in [minX..maxX], fl_y in [FRONT_SOFFIT_Y..maxY]
  const frontW = maxX - minX + 0.14;
  const frontL = maxY - FRONT_SOFFIT_Y + 0.10;
  const frontSoffit = new THREE.Mesh(new THREE.BoxGeometry(frontW, frontL, 0.06), mats.ceilSoffit);
  frontSoffit.name = "ceil_soffit_front_lobby";
  frontSoffit.position.set((minX + maxX) * 0.5, (FRONT_SOFFIT_Y + maxY) * 0.5 + 0.02, SOFFIT_H + 0.03);
  ceilGroup.add(frontSoffit);

  // 2B. Side Soffit Return along W03 (right edge of amphitheater, f176/f192/f204): fl_x in [minX..SIDE_SOFFIT_X], fl_y in [minY..FRONT_SOFFIT_Y]
  const sideW = SIDE_SOFFIT_X - minX + 0.08;
  const sideL = FRONT_SOFFIT_Y - minY + 0.08;
  const sideSoffit = new THREE.Mesh(new THREE.BoxGeometry(sideW, sideL, 0.06), mats.ceilSoffit);
  sideSoffit.name = "ceil_soffit_side_w03";
  sideSoffit.position.set((minX + SIDE_SOFFIT_X) * 0.5 - 0.02, (minY + FRONT_SOFFIT_Y) * 0.5, SOFFIT_H + 0.03);
  ceilGroup.add(sideSoffit);

  // 2C. East Mezzanine-side soffit extension over fl_x in [+1.0..maxX], fl_y in [-2.40..FRONT_SOFFIT_Y]
  const eastW = maxX - 0.95 + 0.08;
  const eastL = FRONT_SOFFIT_Y - (-2.42);
  const eastSoffit = new THREE.Mesh(new THREE.BoxGeometry(eastW, eastL, 0.06), mats.ceilSoffit);
  eastSoffit.name = "ceil_soffit_east_lobby";
  eastSoffit.position.set((0.95 + maxX) * 0.5 + 0.02, (-2.42 + FRONT_SOFFIT_Y) * 0.5, SOFFIT_H + 0.03);
  ceilGroup.add(eastSoffit);

  // 2D. Crisp Vertical White Gypsum Drop Fascia Bulkheads closing the 0.73 m height step!
  const stepH = HIGH_CEIL_H - SOFFIT_H;
  const stepMidZ = SOFFIT_H + stepH * 0.5;

  // Side step bulkhead along fl_x = SIDE_SOFFIT_X (-6.91), fl_y in [minY..FRONT_SOFFIT_Y]
  const sideFascia = new THREE.Mesh(new THREE.BoxGeometry(0.06, sideL, stepH), mats.ceilSoffit);
  sideFascia.name = "ceil_soffit_fascia_side";
  sideFascia.position.set(SIDE_SOFFIT_X, (minY + FRONT_SOFFIT_Y) * 0.5, stepMidZ);
  ceilGroup.add(sideFascia);

  // Front step bulkhead along fl_y = FRONT_SOFFIT_Y (+1.75), fl_x in [SIDE_SOFFIT_X..+1.05]
  const frontFascia = new THREE.Mesh(new THREE.BoxGeometry(1.05 - SIDE_SOFFIT_X, 0.06, stepH), mats.ceilSoffit);
  frontFascia.name = "ceil_soffit_fascia_front";
  frontFascia.position.set((SIDE_SOFFIT_X + 1.05) * 0.5, FRONT_SOFFIT_Y, stepMidZ);
  ceilGroup.add(frontFascia);

  // 3. Recessed Linear HVAC Slot Diffusers & Round LED Downlights in the Lower White Soffit (f092, f192, f204, f013)
  const slotDarkMats = [];
  const slotFrameMats = [];
  // Side soffit slots parallel to W03 (f192, f204)
  for (const sy of [-5.2, -2.5, 0.2]) {
    slotFrameMats.push(mkMat(THREE, -7.75, sy, SOFFIT_H - 0.003, 0.14, 1.55, 0.008));
    slotDarkMats.push(mkMat(THREE, -7.75, sy, SOFFIT_H - 0.005, 0.09, 1.48, 0.008));
  }
  // Front glass soffit linear diffusers parallel to W04 & W05 (f092, f016)
  for (const sx of [-6.8, -4.1, -1.6, 2.2, 5.1]) {
    const sy = sx < 0 ? 5.65 : 4.45;
    slotFrameMats.push(mkMat(THREE, sx, sy, SOFFIT_H - 0.003, 1.65, 0.13, 0.008));
    slotDarkMats.push(mkMat(THREE, sx, sy, SOFFIT_H - 0.005, 1.58, 0.085, 0.008));
  }
  ceilGroup.add(buildInstanced(THREE, "ceil_soffit_slot_frames", unitBox, mats.hvacWhite, slotFrameMats));
  ceilGroup.add(buildInstanced(THREE, "ceil_soffit_slot_louvers", unitBox, mats.darkMetal, slotDarkMats));

  // Round recessed warm-white LED downlights across front lobby & side soffit
  const dlCoords = [
    [-7.95, -4.2], [-7.95, -1.2], [-7.95, 2.2], [-7.95, 4.6],
    [-5.4, 3.6], [-2.8, 3.6], [-0.4, 3.6], [2.4, 3.3], [5.2, 3.3], [7.6, 3.3],
    [2.4, 0.2], [5.2, 0.2], [7.6, 0.2], [7.6, -1.5],
  ];
  const dlRimGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.012, 16);
  dlRimGeo.rotateX(Math.PI / 2);
  const dlLensGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.015, 16);
  dlLensGeo.rotateX(Math.PI / 2);
  const dlMats = dlCoords.map(([dx, dy]) => new THREE.Matrix4().makeTranslation(dx, dy, SOFFIT_H - 0.005));
  ceilGroup.add(buildInstanced(THREE, "ceil_downlight_rims", dlRimGeo, mats.hvacWhite, dlMats));
  ceilGroup.add(buildInstanced(THREE, "ceil_downlight_lenses", dlLensGeo, mats.emissiveWarm, dlMats));

  // 4. Exposed White Round HVAC Ducts (radius 0.24 m) over the Amphitheater (f176, f179, f189, f192)
  const ductSpanX = 0.06 - SIDE_SOFFIT_X; // ~7.0 m across amphitheater
  const ductMidX = (SIDE_SOFFIT_X + 0.06) * 0.5;
  const ductRadius = 0.24;

  // Back twin exposed white ducts along W00 top (f189, f192)
  const backDuct1 = new THREE.Mesh(new THREE.CylinderGeometry(ductRadius, ductRadius, ductSpanX, 18), mats.hvacWhite);
  backDuct1.name = "ceil_hvac_duct_back_1";
  backDuct1.rotation.z = Math.PI / 2;
  backDuct1.position.set(ductMidX, -6.38, HIGH_CEIL_H - 0.30);
  ceilGroup.add(backDuct1);

  const backDuct2 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, ductSpanX, 16), mats.hvacWhite);
  backDuct2.name = "ceil_hvac_duct_back_2";
  backDuct2.rotation.z = Math.PI / 2;
  backDuct2.position.set(ductMidX, -5.92, HIGH_CEIL_H - 0.24);
  ceilGroup.add(backDuct2);

  // Soffit-transition exposed white round HVAC duct running parallel to W00 at fl_y = +1.25 m (f176)
  const frontDuct = new THREE.Mesh(new THREE.CylinderGeometry(ductRadius, ductRadius, ductSpanX, 18), mats.hvacWhite);
  frontDuct.name = "ceil_hvac_duct_transition";
  frontDuct.rotation.z = Math.PI / 2;
  frontDuct.position.set(ductMidX, 1.28, HIGH_CEIL_H - 0.30);
  ceilGroup.add(frontDuct);

  // Left main longitudinal exposed white HVAC trunk along W01 (fl_x = -0.25 m, f176 left & f179)
  const leftTrunkLen = FRONT_SOFFIT_Y - minY - 0.2;
  const leftTrunk = new THREE.Mesh(new THREE.CylinderGeometry(ductRadius, ductRadius, leftTrunkLen, 18), mats.hvacWhite);
  leftTrunk.name = "ceil_hvac_duct_left_trunk";
  leftTrunk.position.set(-0.24, (minY + FRONT_SOFFIT_Y) * 0.5, HIGH_CEIL_H - 0.30);
  ceilGroup.add(leftTrunk);

  // Lower slim supply plenum box beneath left duct with slatted grilles (f176 left)
  const leftPlenum = new THREE.Mesh(new THREE.BoxGeometry(0.32, leftTrunkLen * 0.85, 0.24), mats.hvacWhite);
  leftPlenum.name = "ceil_hvac_left_plenum";
  leftPlenum.position.set(-0.24, (minY + FRONT_SOFFIT_Y) * 0.5 - 0.1, HIGH_CEIL_H - 0.60);
  ceilGroup.add(leftPlenum);

  // 5. Three White Circular Swirling Ceiling Air Diffusers (f176, f179, f204)
  // Coordinates in floor-local XY: two main diffusers above seating + one near left W01/aisle
  const diffuserCoords = [
    [-3.75, -2.65], // Center-left above seating (f176 center)
    [-6.10, -2.65], // Right near soffit step (f176 right & f204)
    [-0.95, -0.45], // Left near W01 trunk (f176 far top-left & f179)
  ];
  const diffCollarGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.34, 18);
  diffCollarGeo.rotateX(Math.PI / 2);
  const diffRimGeo = new THREE.CylinderGeometry(0.30, 0.23, 0.075, 20);
  diffRimGeo.rotateX(Math.PI / 2);
  const diffCoreGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.014, 18);
  diffCoreGeo.rotateX(Math.PI / 2);

  const collarMats = [];
  const rimMats = [];
  const coreMats = [];
  const diffZ = HIGH_CEIL_H - 0.44;
  for (const [dx, dy] of diffuserCoords) {
    collarMats.push(new THREE.Matrix4().makeTranslation(dx, dy, HIGH_CEIL_H - 0.22));
    rimMats.push(new THREE.Matrix4().makeTranslation(dx, dy, diffZ));
    coreMats.push(new THREE.Matrix4().makeTranslation(dx, dy, diffZ - 0.035));
  }
  ceilGroup.add(buildInstanced(THREE, "ceil_diffuser_collars", diffCollarGeo, mats.hvacWhite, collarMats));
  ceilGroup.add(buildInstanced(THREE, "ceil_diffuser_rims", diffRimGeo, mats.hvacWhite, rimMats));
  ceilGroup.add(buildInstanced(THREE, "ceil_diffuser_cores", diffCoreGeo, mats.darkMetal, coreMats));

  // 6. White Perforated Steel Cable Tray Truss parallel to W00 (f176, f179, f204)
  // W00 local z = 5.85 m -> fl_y = -6.72 + 5.85 = -0.87 m
  const trayY = -0.87;
  const trayZ = HIGH_CEIL_H - 0.42; // y_fl = 4.50 m
  const trayBeam = new THREE.Mesh(new THREE.BoxGeometry(ductSpanX, 0.22, 0.055), mats.hvacWhite);
  trayBeam.name = "ceil_cable_tray_main";
  trayBeam.position.set(ductMidX, trayY, trayZ);
  ceilGroup.add(trayBeam);

  // Suspension threaded hanger rods from high concrete slab down to cable tray & lighting tracks
  const rodGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.62, 6);
  rodGeo.rotateX(Math.PI / 2);
  const rodMats = [];
  for (let rx = SIDE_SOFFIT_X + 0.55; rx <= -0.35; rx += 1.55) {
    rodMats.push(new THREE.Matrix4().makeTranslation(rx, trayY, HIGH_CEIL_H - 0.31));
    rodMats.push(new THREE.Matrix4().makeTranslation(rx, -3.32, HIGH_CEIL_H - 0.31));
  }
  ceilGroup.add(buildInstanced(THREE, "ceil_hanger_rods", rodGeo, mats.brushedAlu, rodMats));

  // 7. Two Black Linear Steel Stage Lighting Tracks parallel to W00 (W00 z ≈ 3.4 m & 6.2 m, y_fl = 4.28 m)
  // W00 lies at fl_y = -6.72, inward (+Z of W00) is +floorY:
  //   Track 1 (back):  W00 z = 3.4 m -> fl_y = -3.32 m
  //   Track 2 (front): W00 z = 6.2 m -> fl_y = -0.52 m
  const trackYs = [-3.32, -0.52];
  const trackZ = 4.28;
  const trackSpan = 6.75;
  const trackMidX = -3.48;

  const trackRailMats = trackYs.map((ty) => mkMat(THREE, trackMidX, ty, trackZ, trackSpan, 0.038, 0.042));
  ceilGroup.add(buildInstanced(THREE, "ceil_lighting_tracks", unitBox, mats.darkMetal, trackRailMats));

  // Slim black cylindrical track spotlights + glowing warm-white lenses along both tracks (f176, f189, f192)
  const spotGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.115, 10);
  const spotLensGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.012, 10);
  const spotMats = [];
  const spotLensMats = [];

  const qSpot = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI * 0.5 + 0.25, 0, 0));
  const spotXsByTrack = [
    [-6.35, -4.95, -3.55, -2.15, -0.75],              // 5 spots on back track
    [-6.55, -5.55, -4.55, -3.55, -2.55, -1.55, -0.55], // 7 spots on front track
  ];
  trackYs.forEach((ty, ti) => {
    for (const sx of spotXsByTrack[ti]) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(sx, ty, trackZ - 0.085),
        qSpot,
        new THREE.Vector3(1, 1, 1),
      );
      spotMats.push(m);
      spotLensMats.push(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.056, 0)));
    }
  });
  ceilGroup.add(buildInstanced(THREE, "ceil_track_spot_cans", spotGeo, mats.darkMetal, spotMats));
  ceilGroup.add(buildInstanced(THREE, "ceil_track_spot_lenses", spotLensGeo, mats.emissiveWarm, spotLensMats));

  // 8. Four Black Round LED Stage PAR Cans mounted along front truss/track (f176, f179, f204)
  const parXs = [-1.15, -2.95, -5.05, -6.55];
  const parY = -0.76;
  const parZ = 4.40;
  const parBodyGeo = new THREE.CylinderGeometry(0.115, 0.11, 0.145, 18);
  const parFaceGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.012, 18);
  const parYokeGeo = new THREE.BoxGeometry(0.26, 0.025, 0.16);
  const parBodyMats = [];
  const parFaceMats = [];
  const parYokeMats = [];
  // Aim PAR cans forward/down toward bleachers & seating (along -floorY and -floorZ)
  const qPar = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, 0, 0));
  for (const px of parXs) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(px, parY, parZ),
      qPar,
      new THREE.Vector3(1, 1, 1),
    );
    parBodyMats.push(m);
    parFaceMats.push(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.072, 0)));
    parYokeMats.push(mkMat(THREE, px, parY, parZ + 0.09, 1, 1, 1));
  }
  ceilGroup.add(buildInstanced(THREE, "ceil_stage_par_bodies", parBodyGeo, mats.speakerBlack, parBodyMats));
  ceilGroup.add(buildInstanced(THREE, "ceil_stage_par_faces", parFaceGeo, mats.parLedFace, parFaceMats));
  ceilGroup.add(buildInstanced(THREE, "ceil_stage_par_yokes", parYokeGeo, mats.darkMetal, parYokeMats));

  // 9. Black Ceiling-Mounted Projector on White Slotted Strut Bracket (f176 top-center!)
  // W00 local x ≈ -0.60 m, z ≈ 6.20 m -> fl_x = -4.46 - (-0.60) = -3.86 m, fl_y = -6.72 + 6.20 = -0.52 m, z = 4.30 m
  const projGrp = new THREE.Group();
  projGrp.name = "ceil_projector_group";
  projGrp.position.set(-3.86, -0.52, 4.30);
  projGrp.rotation.z = Math.PI; // Lens faces +floorY toward the stage presentation side (corrected 180° per venue check)
  ceilGroup.add(projGrp);

  // White steel ceiling mounting strut + flange plate
  const strutH = HIGH_CEIL_H - 4.30;
  const projStrut = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, strutH), mats.hvacWhite);
  projStrut.name = "ceil_projector_strut";
  projStrut.position.set(0, 0, strutH * 0.5 + 0.04);
  projGrp.add(projStrut);

  const projFlange = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.025), mats.hvacWhite);
  projFlange.name = "ceil_projector_flange";
  projFlange.position.set(0, 0, strutH - 0.01);
  projGrp.add(projFlange);

  // Matte black high-lumen venue projector body facing -floorY (toward W00)
  const projBody = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.175), mats.speakerBlack);
  projBody.name = "ceil_projector_body";
  projBody.castShadow = true;
  projGrp.add(projBody);

  // Optical lens barrel + glossy dark glass lens protruding toward -floorY
  const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.065, 16), mats.darkMetal);
  lensBarrel.name = "ceil_projector_lens_barrel";
  lensBarrel.position.set(0, -0.225, -0.01);
  projGrp.add(lensBarrel);

  const lensGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.012, 16), mats.projectorLens);
  lensGlass.name = "ceil_projector_lens_glass";
  lensGlass.position.set(0, -0.256, -0.01);
  projGrp.add(lensGlass);

  return ceilGroup;
}

// =========================================================================
// EXPORT 1: buildZone(THREE, ctx) -> Promise<THREE.Group('zone_shell')>
// =========================================================================
export async function buildZone(THREE, ctx = {}) {
  const room = ctx.room;
  if (!room) throw new Error("zone_shell.buildZone requires ctx.room");

  const scanBase = ctx.scanBaseUrl || DEFAULT_SCAN_BASE;
  const texBase = `${scanBase}/twin_textures`;
  const loader = new THREE.TextureLoader();

  // Preload all <=1024px textures in parallel (zero first-frame pop-in)
  const [
    oakMap, oakRough, oakBump,
    floorMap, floorRough, floorBump,
    plasterMap, plasterBump,
    wallLogoTex,
    plazaBackdropTex,
  ] = await Promise.all([
    loadTexture(THREE, loader, `${texBase}/oak_acoustic_albedo.jpg`, { isColor: true, anisotropy: 12, fallbackCss: "#b68249" }),
    loadTexture(THREE, loader, `${texBase}/oak_acoustic_roughness.jpg`, { isColor: false, anisotropy: 8, fallbackCss: "#969696" }),
    loadTexture(THREE, loader, `${texBase}/oak_acoustic_bump.jpg`, { isColor: false, anisotropy: 8, fallbackCss: "#888888" }),
    loadTexture(THREE, loader, `${texBase}/porcelain_floor_albedo.jpg`, { isColor: true, anisotropy: 16, fallbackCss: "#dad8d3" }),
    loadTexture(THREE, loader, `${texBase}/porcelain_floor_roughness.jpg`, { isColor: false, anisotropy: 12, fallbackCss: "#6b6b6b" }),
    loadTexture(THREE, loader, `${texBase}/porcelain_floor_bump.jpg`, { isColor: false, anisotropy: 12, fallbackCss: "#888888" }),
    loadTexture(THREE, loader, `${texBase}/plaster_white_albedo.jpg`, { isColor: true, anisotropy: 8, fallbackCss: "#eae8e4" }),
    loadTexture(THREE, loader, `${texBase}/plaster_white_bump.jpg`, { isColor: false, anisotropy: 8, fallbackCss: "#808080" }),
    loadTexture(THREE, loader, `${texBase}/bilisim_vadisi_wall_logo.png`, { isColor: true, anisotropy: 12, repeat: false, fallbackCss: "#00000000" }),
    loadTexture(THREE, loader, `${texBase}/plaza_night_backdrop.jpg`, { isColor: true, anisotropy: 8, repeat: true, fallbackCss: "#24221e" }),
  ]);

  if (plazaBackdropTex) {
    plazaBackdropTex.wrapS = THREE.RepeatWrapping;
    plazaBackdropTex.wrapT = THREE.ClampToEdgeWrapping;
  }

  const group = new THREE.Group();
  group.name = "zone_shell";

  // Shared calibrated architectural PBR materials
  const mats = {
    oakAcoustic: new THREE.MeshStandardMaterial({
      color: 0xf4e4d0, // Calibrated warm honey-oak (#b68249 in albedo map) under ACESFilmic + warm lights
      map: oakMap,
      roughnessMap: oakRough,
      bumpMap: oakBump,
      bumpScale: 0.0045,
      roughness: 1.0, // Driven by oak_acoustic_roughness.jpg (~0.56–0.78)
      metalness: 0.03,
      envMapIntensity: 0.44,
      vertexColors: true,
    }),
    porcelainFloor: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorMap,
      roughnessMap: floorRough,
      bumpMap: floorBump,
      bumpScale: 0.0022,
      roughness: 1.0, // Driven by porcelain_floor_roughness.jpg (~0.42 matte-satin porcelain)
      metalness: 0.04,
      envMapIntensity: 0.56,
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
    plasterWhite: new THREE.MeshStandardMaterial({
      color: 0xf2f0ec,
      map: plasterMap,
      bumpMap: plasterBump,
      bumpScale: 0.0018,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.42,
      vertexColors: true,
    }),
    recessedGray: new THREE.MeshStandardMaterial({
      color: 0x62676f, // Matte cool-gray acoustic alcove right beside bleachers on W03 back (f192, f204)
      map: plasterMap,
      roughness: 0.89,
      metalness: 0.02,
      envMapIntensity: 0.36,
      vertexColors: true,
    }),
    mullionDark: new THREE.MeshStandardMaterial({
      color: 0x26282c, // Dark charcoal extruded aluminum curtain-wall mullions
      roughness: 0.38,
      metalness: 0.62,
      envMapIntensity: 0.85,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x1d2025,
      roughness: 0.44,
      metalness: 0.55,
      envMapIntensity: 0.75,
    }),
    speakerBlack: new THREE.MeshStandardMaterial({
      color: 0x17191d,
      roughness: 0.58,
      metalness: 0.18,
      envMapIntensity: 0.55,
    }),
    speakerGrille: new THREE.MeshStandardMaterial({
      color: 0x23262c,
      roughness: 0.72,
      metalness: 0.35,
      envMapIntensity: 0.62,
    }),
    brushedAlu: new THREE.MeshStandardMaterial({
      color: 0xd0d4da,
      roughness: 0.28,
      metalness: 0.85,
      envMapIntensity: 1.0,
    }),
    curtainGlass: new THREE.MeshStandardMaterial({
      color: 0x1d242d,
      roughness: 0.08,
      metalness: 0.22,
      transparent: true,
      opacity: 0.23,
      envMapIntensity: 1.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    frostedGlass: new THREE.MeshStandardMaterial({
      color: 0xb7c6c0,
      roughness: 0.24,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 0.7,
    }),
    plazaBackdropTex,
    plazaBackdrop: new THREE.MeshBasicMaterial({
      map: plazaBackdropTex,
      color: 0xdcd6cc, // Subtle night exposure balance so warm amber exterior glows realistically through tinted glass
      side: THREE.FrontSide,
    }),
    wallLogo: new THREE.MeshStandardMaterial({
      map: wallLogoTex,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.44,
      metalness: 0.14,
      envMapIntensity: 0.4,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    ceilConcrete: new THREE.MeshStandardMaterial({
      color: 0xeae8e3,
      map: plasterMap,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.36,
    }),
    ceilSoffit: new THREE.MeshStandardMaterial({
      color: 0xf2f0ec,
      map: plasterMap,
      roughness: 0.87,
      metalness: 0.0,
      envMapIntensity: 0.40,
    }),
    hvacWhite: new THREE.MeshStandardMaterial({
      color: 0xf4f3ef,
      roughness: 0.46,
      metalness: 0.14,
      envMapIntensity: 0.50,
    }),
    emissiveWarm: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xfff4df),
      emissiveIntensity: 1.9,
      roughness: 0.22,
      metalness: 0.0,
    }),
    parLedFace: new THREE.MeshStandardMaterial({
      color: 0x262930,
      emissive: new THREE.Color(0xffe9c2),
      emissiveIntensity: 0.55,
      roughness: 0.32,
      metalness: 0.4,
    }),
    projectorLens: new THREE.MeshStandardMaterial({
      color: 0x0e1828,
      emissive: new THREE.Color(0x284a78),
      emissiveIntensity: 0.35,
      roughness: 0.08,
      metalness: 0.8,
    }),
    entranceMat: new THREE.MeshStandardMaterial({
      color: 0x36383c,
      roughness: 0.92,
      metalness: 0.08,
      envMapIntensity: 0.25,
    }),
    woodSlat: new THREE.MeshStandardMaterial({
      color: 0xedeae4,
      map: plasterMap,
      roughness: 0.62,
      metalness: 0.04,
      envMapIntensity: 0.42,
    }),
    oakSlat: new THREE.MeshStandardMaterial({
      color: 0xc9965d,
      map: oakMap,
      roughness: 0.60,
      metalness: 0.02,
      envMapIntensity: 0.40,
    }),
    lobbyBackDark: new THREE.MeshStandardMaterial({
      color: 0x1e2228,
      roughness: 0.40,
      metalness: 0.25,
      envMapIntensity: 0.55,
    }),
  };

  // ---- 1. ARCHITECTURAL WALLS W00..W12 (EXACT room.json TRANSFORMS & DIMENSIONS) ----
  const wallsGroup = new THREE.Group();
  wallsGroup.name = "shell_walls";
  group.add(wallsGroup);

  const walls = room.walls || [];
  const wallT = 0.12;

  walls.forEach((w, wi) => {
    const M = toMat4(THREE, w.transform);
    const [W, H] = dims3(w.dimensions);
    if (!(W > 0 && H > 0)) return;

    const wg = new THREE.Group();
    wg.name = `shell_wall_${wi}`;
    M.decompose(wg.position, wg.quaternion, wg.scale);
    wallsGroup.add(wg);

    const addSolidSegment = (segName, x0, x1, hSeg, mat, {
      thickness = wallT,
      frontZ = 0.0,
      tileW = OAK_TILE_W,
      tileH = OAK_TILE_H,
      uOffset = 0,
      warmBounce = false,
      baseboardColor = null,
    } = {}) => {
      const sw = x1 - x0;
      if (sw < 0.02 || hSeg < 0.02) return null;
      const geo = makeWallBox(THREE, sw, hSeg, thickness, {
        tileW,
        tileH,
        uOffset: uOffset + (x0 + W * 0.5),
        warmFloorBounce: warmBounce,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = segName;
      mesh.position.set((x0 + x1) * 0.5, -H * 0.5 + hSeg * 0.5, frontZ - thickness * 0.5);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      wg.add(mesh);

      if (baseboardColor) {
        const bbMat = baseboardColor === "dark" ? mats.mullionDark : mats.hvacWhite;
        const bb = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.085, 0.016), bbMat);
        bb.name = `${segName}_skirting`;
        bb.position.set((x0 + x1) * 0.5, -H * 0.5 + 0.0425, frontZ + 0.008);
        bb.receiveShadow = true;
        wg.add(bb);
      }
      return mesh;
    };

    // --- W00: Amphitheater Back Wall (9.09 x 4.92 m) — Honey-oak + Bilişim Vadisi Wall Logo + 2 PA Speakers ---
    if (wi === 0) {
      addSolidSegment("shell_w00_oak_back", -W * 0.5, W * 0.5, H, mats.oakAcoustic, {
        tileW: OAK_TILE_W,
        tileH: OAK_TILE_H,
        warmBounce: true,
      });

      // Exact camera-rectified "go BİLİŞİM VADİSİ İSTANBUL Girişim Ofisi | BİLİŞİM VADİSİ İSTANBUL" wall graphic
      // Measured directly on w00_ortho_grid: lx in [-3.05, +1.35] (w=4.40m, cx=-0.85m), y_fl in [3.42, 4.32] (h=0.90m, cy=3.87m)
      const logoPlane = new THREE.Mesh(new THREE.PlaneGeometry(4.40, 0.90), mats.wallLogo);
      logoPlane.name = "shell_w00_bilisim_vadisi_logo";
      logoPlane.position.set(-0.85, -H * 0.5 + 3.87, 0.005);
      wg.add(logoPlane);

      // 2 Black Rectangular Wall-Mounted PA Speakers (f176, f189, f192, w00_ortho_grid)
      const spkL = buildWallSpeaker(THREE, mats, "shell_w00_speaker_left");
      spkL.position.set(-4.05, -H * 0.5 + 3.25, 0.002);
      spkL.rotation.y = 0.22;
      wg.add(spkL);

      const spkR = buildWallSpeaker(THREE, mats, "shell_w00_speaker_right");
      spkR.position.set(3.85, -H * 0.5 + 3.30, 0.002);
      spkR.rotation.y = -0.22;
      wg.add(spkR);
      return;
    }

    // --- W01 (4.39 x 4.92 m) & W06 (0.83 x 4.92 m): Amphitheater Left Honey-Oak Wall & Corner Pillar ---
    if (wi === 1 || wi === 6) {
      addSolidSegment(`shell_w0${wi}_oak`, -W * 0.5, W * 0.5, H, mats.oakAcoustic, {
        tileW: OAK_TILE_W,
        tileH: OAK_TILE_H,
        warmBounce: true,
      });
      // For W06, close the +floorX side return cleanly so Orbit view sees a solid architectural column corner (f179)
      if (wi === 6) {
        const returnDepth = 0.85;
        const retGeo = makeWallBox(THREE, returnDepth, H, 0.12, { tileW: OAK_TILE_W, tileH: OAK_TILE_H });
        const retMesh = new THREE.Mesh(retGeo, mats.oakAcoustic);
        retMesh.name = "shell_w06_oak_return";
        retMesh.rotation.y = Math.PI / 2;
        retMesh.position.set(-W * 0.5 + 0.06, 0, -returnDepth * 0.5);
        retMesh.castShadow = true;
        retMesh.receiveShadow = true;
        wg.add(retMesh);
      }
      return;
    }

    // --- W12 (0.89 x 4.92 m): Structural oak stage column #02 is owned by zone_stage_props.js (avoids duplicate pillar overlapping Banner B) ---
    if (wi === 12) {
      return;
    }

    // --- W07, W09 (Honey-Oak Pillar between W04 & W05 + 3rd PA Speaker, f010/f013/f217) & W10 (White Return, f013) ---
    if (wi === 7 || wi === 9) {
      addSolidSegment(`shell_w0${wi}_oak_pillar`, -W * 0.5, W * 0.5, H, mats.oakAcoustic, {
        tileW: OAK_TILE_W,
        tileH: OAK_TILE_H,
        warmBounce: true,
      });
      // Mount the 3rd high black PA speaker on W07 facing into the hall (f013, f217, f224!)
      if (wi === 7) {
        const spkFront = buildWallSpeaker(THREE, mats, "shell_w07_speaker_front");
        spkFront.position.set(0.02, -H * 0.5 + 3.22, 0.002);
        spkFront.rotation.y = -0.18;
        wg.add(spkFront);
      }
      return;
    }

    if (wi === 10) {
      addSolidSegment("shell_w10_white_return", -W * 0.5, W * 0.5, H, mats.plasterWhite, {
        tileW: PLASTER_TILE_METERS,
        tileH: PLASTER_TILE_METERS,
        baseboardColor: "white",
      });
      return;
    }

    // --- W03 (13.19 x 4.60 m): Back Recessed Gray Alcove + Honey-Oak Pier + Front Glass Curtain Wall (f192,f204,f135,f148,f089,f092) ---
    if (wi === 3) {
      const xMin = -W * 0.5;   // -6.595 (at W00 back corner)
      const xGrayEnd = -4.65;  // 1.95 m dark-gray acoustic bay right next to bleachers (f192/f204)
      const xOakEnd = -2.15;   // 2.50 m warm perforated honey-oak pier behind palm plant (f135/f148/f204)
      const xMax = W * 0.5;    // +6.595 (at W04 front corner)

      addSolidSegment("shell_w03_back_alcove", xMin, xGrayEnd, SOFFIT_H, mats.recessedGray, {
        frontZ: -0.04,
        tileW: PLASTER_TILE_METERS,
        tileH: PLASTER_TILE_METERS,
      });
      // Vertical dark edge reveal framing the acoustic alcove (f192, f204)
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.055, SOFFIT_H, 0.08), mats.mullionDark);
      trim.name = "shell_w03_alcove_trim";
      trim.position.set(xGrayEnd, -H * 0.5 + SOFFIT_H * 0.5, -0.02);
      wg.add(trim);

      addSolidSegment("shell_w03_oak_pier", xGrayEnd, xOakEnd, SOFFIT_H, mats.oakAcoustic, {
        tileW: OAK_TILE_W,
        tileH: OAK_TILE_H,
        warmBounce: true,
      });

      buildGlassCurtainSection(THREE, wg, {
        namePrefix: "shell_w03_curtain",
        x0: xOakEnd,
        x1: xMax,
        wallH: H,
        glassH: SOFFIT_H,
        mullionStep: 1.45,
        transomY: 2.55,
        includeTransom: false, // Clean full-height panes along W03 matching f089/f092
        includeBackdrop: true,
        backdropZ: -0.105,
        backdropUOffset: 0.0,
        mats,
      });
      return;
    }

    // --- W04 (8.48 x 4.19 m): Main Front Glass Curtain Wall (f016, f025, f028, f039) ---
    if (wi === 4) {
      buildGlassCurtainSection(THREE, wg, {
        namePrefix: "shell_w04_curtain",
        x0: -W * 0.5,
        x1: W * 0.5,
        wallH: H,
        glassH: H,
        mullionStep: 1.40,
        transomY: 2.65,
        includeTransom: false,
        includeBackdrop: true,
        backdropZ: -0.105,
        backdropUOffset: 3.5,
        mats,
      });
      return;
    }

    // --- W05 (6.39 x 4.19 m): Entrance Glass Facade + Curved Revolving Door ("döner kapı", f010/f217/f220/f224) ---
    if (wi === 5) {
      const revCx = -0.50;
      const revR = 1.15;
      const revX0 = revCx - revR; // -1.65 m
      const revX1 = revCx + revR; // +0.65 m

      // Left glass bay behind red "turcorn" sign (f010, f217) — flush exterior photo right behind glass!
      buildGlassCurtainSection(THREE, wg, {
        namePrefix: "shell_w05_left_glass",
        x0: -W * 0.5,
        x1: revX0,
        wallH: H,
        glassH: H,
        mullionStep: 1.55,
        transomY: 2.48,
        includeTransom: true,
        includeBackdrop: true,
        backdropZ: -0.105,
        backdropUOffset: 1.2,
        mats,
      });

      // Curved glass revolving entrance door (radius 1.15 m, height 2.46 m, 4 wings + top drum canopy)
      buildRevolvingDoor(THREE, wg, { cx: revCx, wallH: H, radius: revR, height: 2.46, mats });

      // Right swing entrance door + glass bay (f224, f230) — flush exterior photo right behind glass!
      buildGlassCurtainSection(THREE, wg, {
        namePrefix: "shell_w05_right_glass",
        x0: revX1,
        x1: W * 0.5,
        wallH: H,
        glassH: H,
        mullionStep: 1.25,
        transomY: 2.48,
        includeTransom: true,
        includeBackdrop: true,
        backdropZ: -0.105,
        backdropUOffset: 5.1,
        mats,
      });

      // Horizontal stainless push bar on the right swing entrance door (visible right edge of f224)
      const pushBar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.92, 8), mats.brushedAlu);
      pushBar.name = "shell_w05_swingdoor_pushbar";
      pushBar.rotation.z = Math.PI / 2;
      pushBar.position.set(revX1 + 0.62, -H * 0.5 + 1.02, 0.055);
      wg.add(pushBar);

      // Flush exterior plaza photo wrapped tightly around the outer back of the revolving door drum + clerestory (zero floating billboard!)
      if (mats.plazaBackdropTex) {
        const yBot = -H * 0.5;
        const doorH = 2.46;
        // 1. Curved exterior photo skin glued 3 cm outside the -Z outer arc of the revolving door
        const arcGeo = new THREE.CylinderGeometry(revR + 0.03, revR + 0.03, doorH - 0.04, 24, 1, true, Math.PI * 0.5, Math.PI);
        // Flip normals inward so interior sees the scanned Vadistanbul night plaza flush through the door glass
        arcGeo.scale(-1, 1, 1);
        const revBd = new THREE.Mesh(arcGeo, mats.plazaBackdrop);
        revBd.name = "shell_w05_revdoor_plaza_backdrop";
        revBd.position.set(revCx, yBot + doorH * 0.5, 0.02);
        wg.add(revBd);

        // Clean dark architectural exterior drum shell behind the revolving door photo
        const revShell = new THREE.Mesh(
          new THREE.CylinderGeometry(revR + 0.05, revR + 0.05, doorH, 24, 1, true, Math.PI * 0.5, Math.PI),
          mats.mullionDark,
        );
        revShell.name = "shell_w05_revdoor_ext_shell";
        revShell.position.set(revCx, yBot + doorH * 0.5, 0.02);
        wg.add(revShell);

        // 2. Upper clerestory flush plaza photo right behind revolving door top glass (y = doorH..SOFFIT_H)
        const clereH = Math.max(0.2, H - doorH);
        const clereW = revR * 2.0 + 0.04;
        const clereBd = new THREE.Mesh(new THREE.PlaneGeometry(clereW, clereH), mats.plazaBackdrop);
        clereBd.name = "shell_w05_revdoor_clerestory_backdrop";
        clereBd.position.set(revCx, yBot + doorH + clereH * 0.5, -0.105);
        wg.add(clereBd);

        const clereBack = new THREE.Mesh(new THREE.PlaneGeometry(clereW + 0.02, clereH), mats.mullionDark);
        clereBack.name = "shell_w05_revdoor_clerestory_ext_backing";
        clereBack.rotation.y = Math.PI;
        clereBack.position.set(revCx, yBot + doorH + clereH * 0.5, -0.12);
        wg.add(clereBack);
      }
      return;
    }

    // --- W02 (0.99 m), W08 (0.74 m), W11 (4.42 m): Far-Right Reception Lobby White Drywall & Vertical Slats (f230..f246) ---
    if (wi === 2 || wi === 8 || wi === 11) {
      if (wi === 11) {
        // Crisp white wall behind reception + vertical architectural slat screen feature (f230, f246)
        addSolidSegment("shell_w11_white_left", -W * 0.5, -W * 0.5 + 0.85, H, mats.plasterWhite, {
          tileW: PLASTER_TILE_METERS,
          tileH: PLASTER_TILE_METERS,
          baseboardColor: "dark",
        });

        // Dark architectural recessed backing behind vertical slat screen (lx in [-1.35..+2.20])
        const slatX0 = -W * 0.5 + 0.85;
        const slatX1 = W * 0.5;
        const slatSpan = slatX1 - slatX0;
        const backPanel = new THREE.Mesh(new THREE.BoxGeometry(slatSpan, H, 0.08), mats.lobbyBackDark);
        backPanel.name = "shell_w11_slat_backing";
        backPanel.position.set((slatX0 + slatX1) * 0.5, 0, -0.14);
        backPanel.receiveShadow = true;
        wg.add(backPanel);

        // Tall vertical architectural slats (alternating crisp white-lacquered & warm wood accent tones, f230/f246)
        const slatGeo = new THREE.BoxGeometry(0.068, H - 0.04, 0.13);
        const whiteSlatMats = [];
        const oakSlatMats = [];
        const numSlats = 13;
        for (let s = 0; s < numSlats; s++) {
          const sx = slatX0 + ((s + 0.5) / numSlats) * slatSpan;
          const m = new THREE.Matrix4().makeTranslation(sx, 0, -0.045);
          if (s % 4 === 3) oakSlatMats.push(m);
          else whiteSlatMats.push(m);
        }
        wg.add(buildInstanced(THREE, "shell_w11_white_slats", slatGeo, mats.woodSlat, whiteSlatMats, {
          castShadow: true,
          receiveShadow: true,
        }));
        wg.add(buildInstanced(THREE, "shell_w11_oak_slats", slatGeo, mats.oakSlat, oakSlatMats, {
          castShadow: true,
          receiveShadow: true,
        }));
      } else {
        addSolidSegment(`shell_w0${wi}_white_drywall`, -W * 0.5, W * 0.5, H, mats.plasterWhite, {
          tileW: PLASTER_TILE_METERS,
          tileH: PLASTER_TILE_METERS,
          baseboardColor: wi === 8 ? "white" : "dark",
        });

        // Subtle architectural frosted glass panel & thermostat/switch strip on W08 (f236, f237)
        if (wi === 8) {
          const board = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.05, 0.015), mats.frostedGlass);
          board.name = "shell_w08_frosted_panel";
          board.position.set(-0.04, -H * 0.5 + 1.38, 0.012);
          wg.add(board);
        }
        if (wi === 2) {
          const swPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.085, 0.018), mats.hvacWhite);
          swPlate.name = "shell_w02_switch_bank";
          swPlate.position.set(-0.18, -H * 0.5 + 1.65, 0.012);
          wg.add(swPlate);
        }
      }
      return;
    }

    // Fallback for any unexpected wall index
    addSolidSegment(`shell_w${wi}_fallback`, -W * 0.5, W * 0.5, H, mats.plasterWhite, {
      tileW: PLASTER_TILE_METERS,
      tileH: PLASTER_TILE_METERS,
      baseboardColor: "dark",
    });
  });

  // ---- 2. FLOOR-LOCAL COORDINATE ROOT (EXACT ARKit floor[0] 16-CORNER POLYGON + CEILING) ----
  const fl = room.floors?.[0];
  if (fl && fl.polygonCorners?.length >= 3) {
    const Mf = toMat4(THREE, fl.transform);
    const floorRoot = new THREE.Group();
    floorRoot.name = "shell_floor_space";
    Mf.decompose(floorRoot.position, floorRoot.quaternion, floorRoot.scale);
    group.add(floorRoot);

    const rawPts = fl.polygonCorners.map(([px, py]) => [Number(px), Number(py)]);
    const xs = rawPts.map((p) => p[0]);
    const ys = rawPts.map((p) => p[1]);
    const bounds = {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };

    // 2A. 120 x 120 cm Pale Warm-Gray Matte Porcelain Floor
    const floorGeo = makePorcelainFloorGeometry(THREE, rawPts, FLOOR_TILE_METERS, bounds);
    const floorMesh = new THREE.Mesh(floorGeo, mats.porcelainFloor);
    floorMesh.name = "shell_floor_porcelain";
    floorMesh.receiveShadow = true;
    floorRoot.add(floorMesh);

    // 2B. Close recessed glass alcove between W05 east edge (C06/C07: fl_x=+6.55) and W08 (C08: fl_x=+8.01) at fl_y=+5.88 (f230, f236, f237)
    const alcoveGrp = new THREE.Group();
    alcoveGrp.name = "shell_lobby_glass_alcove";
    // Position in floor-local space (+Z = up), convert to wall-like local (X = along bay, Y = up, Z = inward -floorY)
    alcoveGrp.position.set(7.28, 5.88, SOFFIT_H * 0.5);
    alcoveGrp.rotation.x = Math.PI / 2;
    floorRoot.add(alcoveGrp);
    buildGlassCurtainSection(THREE, alcoveGrp, {
      namePrefix: "shell_lobby_alcove",
      x0: -0.73,
      x1: 0.73,
      wallH: SOFFIT_H,
      glassH: SOFFIT_H,
      mullionStep: 1.46,
      includeTransom: false,
      includeBackdrop: true,
      backdropZ: -0.105,
      backdropUOffset: 7.4,
      mats,
    });

    // Side glass return between C06 (+6.56, +5.19) and C07 (+6.55, +5.87)
    const sideRet = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.70, SOFFIT_H), mats.mullionDark);
    sideRet.name = "shell_lobby_alcove_jamb";
    sideRet.position.set(6.555, 5.53, SOFFIT_H * 0.5);
    floorRoot.add(sideRet);

    // 2B-2. Close the 11.15 m open corridor perimeter (E11: 3.10 m + E12: 8.05 m) so ZERO white void is visible anywhere in the hall!
    // Wall helper in floor-local space (+Z = up, X/Y = floor plane)
    const addFloorPerimeterWall = (name, x0, y0, x1, y1, wallH, mat, { skirting = true, panelSeamStep = 0 } = {}) => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 0.05) return;
      const ang = Math.atan2(dy, dx);
      const wg = new THREE.Group();
      wg.name = name;
      // Place at segment midpoint, Z = wallH/2, rotated so local X runs along segment and local Y points UP (+floorZ)
      wg.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, wallH * 0.5);
      wg.rotation.order = "ZYX";
      wg.rotation.z = ang;
      wg.rotation.x = Math.PI / 2;

      const geo = makeWallBox(THREE, len + 0.14, wallH, wallT, {
        tileW: PLASTER_TILE_METERS,
        tileH: PLASTER_TILE_METERS,
        warmFloorBounce: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `${name}_body`;
      mesh.position.set(0, 0, -wallT * 0.5);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      wg.add(mesh);

      if (skirting) {
        const bb = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.09, 0.018), mats.mullionDark);
        bb.name = `${name}_skirting`;
        bb.position.set(0, -wallH * 0.5 + 0.045, 0.009);
        bb.receiveShadow = true;
        wg.add(bb);
      }

      // Subtle architectural vertical reveal grooves so long 8 m partition looks crafted, not flat drywall
      if (panelSeamStep > 0) {
        const seamMats = [];
        for (let sx = -len * 0.5 + panelSeamStep; sx < len * 0.5 - 0.4; sx += panelSeamStep) {
          seamMats.push(mkMat(THREE, sx, 0, 0.004, 0.012, wallH - 0.12, 0.008));
        }
        const seams = buildInstanced(THREE, `${name}_reveals`, new THREE.BoxGeometry(1, 1, 1), mats.mullionDark, seamMats);
        if (seams) wg.add(seams);
      }
      floorRoot.add(wg);
    };

    // E11 (+8.99, +0.73) -> (+8.98, -2.37): 3.10 m east lobby continuation wall (warm architectural plaster continuing W11)
    addFloorPerimeterWall("shell_e11_corridor_closure_east", 8.99, 0.75, 8.98, -2.39, SOFFIT_H, mats.plasterWhite, {
      skirting: true,
      panelSeamStep: 1.55,
    });

    // E12 (+8.98, -2.37) -> (+0.93, -2.35): 8.05 m south corridor partition closing the Bilişim Vadisi hallway void seamlessly into W06!
    // Warm architectural acoustic taupe-gray tone matching W03 recessed bay & honey-oak palette
    const corridorPartitionMat = new THREE.MeshStandardMaterial({
      color: 0xd8d3ca, // Refined warm architectural stone-plaster matching porcelain floor & honey oak
      map: plasterMap,
      bumpMap: plasterBump,
      bumpScale: 0.0022,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.40,
      vertexColors: true,
    });
    addFloorPerimeterWall("shell_e12_corridor_closure_south", 8.98, -2.37, 0.88, -2.35, SOFFIT_H, corridorPartitionMat, {
      skirting: true,
      panelSeamStep: 1.60,
    });

    // Also close the 0.73 m soffit-to-high-ceiling vertical step above E12/W06 junction (fl_x = +0.98, fl_y = -2.36..+1.75)
    const eastStepFascia = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, FRONT_SOFFIT_Y - (-2.38), HIGH_CEIL_H - SOFFIT_H),
      mats.ceilSoffit,
    );
    eastStepFascia.name = "ceil_soffit_fascia_east";
    eastStepFascia.position.set(1.00, (-2.38 + FRONT_SOFFIT_Y) * 0.5, SOFFIT_H + (HIGH_CEIL_H - SOFFIT_H) * 0.5);
    floorRoot.add(eastStepFascia);

    // 2C. Multi-Level Stage & Lobby Architectural Ceiling (ALL named "ceil_*" for instant Top-Down Plan hiding!)
    const ceilGroup = buildStageCeiling(THREE, bounds, mats);
    floorRoot.add(ceilGroup);
  }

  return group;
}

// =========================================================================
// EXPORT 2: configureLighting(THREE, scene, renderer, ctx)
// Clean bright warm-oak & white-tile night architectural lighting for 60 FPS PBR.
// =========================================================================
export function configureLighting(THREE, scene, renderer, ctx = {}) {
  const room = ctx.room;

  if (renderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      const envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.50;
      envScene.dispose();
      pmrem.dispose();
    } catch {
      scene.environmentIntensity = 0.50;
    }
  }

  // Clean architectural studio neutral backdrop for Orbit / Plan (Walk interior looks onto plaza_night_backdrop!)
  scene.background = new THREE.Color(0xd5dce4);

  const lightGroup = new THREE.Group();
  lightGroup.name = "zone_shell_lights";

  const floorY = Number.isFinite(ctx.floorY) ? ctx.floorY : -1.589;
  const fl = room?.floors?.[0];
  const Mf = fl ? toMat4(THREE, fl.transform) : new THREE.Matrix4().makeTranslation(0, floorY, 0);
  const flToWorld = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(Mf);

  // 1. Bright Gallery Sky-to-Warm-Oak HemisphereLight
  const hemi = new THREE.HemisphereLight(0xf6f8fc, 0x9b8264, 0.54);
  hemi.name = "zone_shell_hemi";
  lightGroup.add(hemi);

  // 2. Primary Warm Overhead Architectural Directional Light (crisp soft PCF shadows across bleachers & furniture)
  const sunTarget = new THREE.Object3D();
  sunTarget.name = "zone_shell_sun_target";
  sunTarget.position.copy(flToWorld(-1.2, -0.6, 0.0));
  lightGroup.add(sunTarget);

  const sun = new THREE.DirectionalLight(0xfff4e4, 1.52);
  sun.name = "zone_shell_sun";
  sun.position.copy(flToWorld(3.5, 5.8, 12.2));
  sun.target = sunTarget;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2.0;
  sun.shadow.camera.far = 32.0;
  sun.shadow.camera.left = -13.5;
  sun.shadow.camera.right = 13.5;
  sun.shadow.camera.top = 13.5;
  sun.shadow.camera.bottom = -13.5;
  sun.shadow.bias = -0.00036;
  sun.shadow.normalBias = 0.022;
  sun.shadow.radius = 2.6;
  lightGroup.add(sun);

  // 3. Soft Architectural Cross-Fill DirectionalLight (zero shadow cost, reveals wood grain & furniture contours)
  const crossTarget = new THREE.Object3D();
  crossTarget.name = "zone_shell_cross_fill_target";
  crossTarget.position.copy(flToWorld(-3.8, -3.5, 1.2));
  lightGroup.add(crossTarget);

  const crossFill = new THREE.DirectionalLight(0xedf2ff, 0.34);
  crossFill.name = "zone_shell_cross_fill";
  crossFill.position.copy(flToWorld(-10.5, 4.5, 4.2));
  crossFill.target = crossTarget;
  lightGroup.add(crossFill);

  // 4. Two Subtle Warm Architectural Point Fills over Amphitheater & Glass Reception Lobby (zero shadow cost!)
  const stageFill = new THREE.PointLight(0xfff1da, 2.8, 18.0, 1.75);
  stageFill.name = "zone_shell_stage_fill";
  stageFill.position.copy(flToWorld(-4.1, -1.9, 4.05));
  lightGroup.add(stageFill);

  const lobbyFill = new THREE.PointLight(0xf6f7fc, 2.3, 17.5, 1.75);
  lobbyFill.name = "zone_shell_lobby_fill";
  lobbyFill.position.copy(flToWorld(3.8, 2.6, 3.80));
  lightGroup.add(lobbyFill);

  scene.add(lightGroup);
  return { lightGroup, hemi, sun, crossFill, stageFill, lobbyFill };
}
