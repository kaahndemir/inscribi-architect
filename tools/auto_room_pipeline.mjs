#!/usr/bin/env node
/**
 * Inscribi Architect — 5-Agent Automatic 1:1 3D Room Generator POC
 *
 * Orchestrates 5 modular specialist agents with structured JSON handoffs and
 * timing telemetry to convert ANY RoomScan LiDAR capture (`room.json` + `meta.json`
 * + `frames/*.jpg`) into a validated pure-Three.js 1:1 architectural twin bundle:
 *
 *   1. shell-agent               Metric walls, floor polygon, ceiling height -> zone_shell.js
 *   2. openings-agent            Doors, windows & architectural portals      -> zone_openings.js
 *   3. photo-projector-agent     Camera-pose dot-product wall frame matching -> wall_surfaces.json
 *   4. furniture-extractor-agent Object archetype clustering + fal.ai plan   -> zone_furniture.js + fal_extraction_plan.json
 *   5. collision-validator-agent Floor polygon containment + 2D SAT OBB QA   -> pipeline_report.json + index.js
 *
 * Usage:
 *   node tools/auto_room_pipeline.mjs --scan scan_20261128T184103Z --dry-run
 *   node tools/auto_room_pipeline.mjs --scan scan_20261128T184103Z --out /tmp/custom_out
 *   FAL_KEY=... node tools/auto_room_pipeline.mjs --scan scan_20261128T184103Z --live-fal --max-archetypes 2
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { DATA_DIR, LEDGER_PATH, ROOT_DIR } from "../server/paths.mjs";

// ── CLI Parsing ────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const out = { dryRun: true, liveFal: false, maxArchetypes: 3, wallMarginM: 0.04, obbGapM: 0.02 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") { out.help = true; continue; }
    if (a === "--dry-run") { out.dryRun = true; out.liveFal = false; continue; }
    if (a === "--live-fal") { out.liveFal = true; out.dryRun = false; continue; }
    if (a === "--scan") { out.scan = argv[++i]; continue; }
    if (a === "--out") { out.out = argv[++i]; continue; }
    if (a === "--max-archetypes") { out.maxArchetypes = Math.max(1, Number(argv[++i]) || 3); continue; }
  }
  return out;
}

function printUsage() {
  console.log(`Inscribi Architect — 5-Agent Automatic 1:1 3D Room Generator POC

Usage:
  node tools/auto_room_pipeline.mjs --scan <scan_id|path> [--dry-run | --live-fal] [--out <dir>]

Options:
  --scan <id|path>      Scan ID under data/scans/ (e.g. scan_20261128T184103Z) or directory path
  --dry-run             Default ($0.00). Emits metric procedural zone_furniture.js + fal.ai extraction plan
  --live-fal            Calls fal.ai (flux-3/edit-image + speridlabs/idol/max) & canonicalizes GLB archetypes
  --max-archetypes <N>  Safety cap on live fal.ai archetype calls in --live-fal mode (default: 3)
  --out <dir>           Output bundle directory (default: /tmp/inscribi_poc_<scan_id>)
  --help                Show this help
`);
}

// ── Pure Math & RoomPlan Geometry Helpers ──────────────────────────────────────

const enumKey = (v) => (v && typeof v === "object" ? Object.keys(v)[0] : v == null ? "" : String(v));
const round3 = (n) => Number((Number(n) || 0).toFixed(3));
const round4 = (n) => Number((Number(n) || 0).toFixed(4));

function flatMat4(t) {
  const arr = (Array.isArray(t?.[0]) ? t.flat() : t || []).map(Number);
  if (arr.length === 16 && arr.every(Number.isFinite)) return arr;
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function transformPoint(m, x, y, z) {
  return {
    x: m[0] * x + m[4] * y + m[8] * z + m[12],
    y: m[1] * x + m[5] * y + m[9] * z + m[13],
    z: m[2] * x + m[6] * y + m[10] * z + m[14],
  };
}

function vecNorm(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len, len };
}

function vecDot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function signedAreaXZ(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a * 0.5;
}

function pointInPolygonXZ(x, z, poly) {
  if (!poly || poly.length < 3) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, zi = poly[i].z;
    const xj = poly[j].x, zj = poly[j].z;
    const intersect = ((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / ((zj - zi) || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function buildFloorPolyEdges(rawPts) {
  const pts = signedAreaXZ(rawPts) < 0 ? [...rawPts].reverse() : [...rawPts];
  const edges = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x);
    minZ = Math.min(minZ, a.z); maxZ = Math.max(maxZ, a.z);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    edges.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, dx, dz, len, nx: -dz / len, nz: dx / len });
  }
  return {
    pts,
    edges,
    areaM2: Math.abs(signedAreaXZ(pts)),
    bounds: { minX, maxX, minZ, maxZ, spanX: maxX - minX, spanZ: maxZ - minZ },
    center: { x: (minX + maxX) * 0.5, z: (minZ + maxZ) * 0.5 },
  };
}

function minDistToPolygonEdges(px, pz, edges) {
  let best = Infinity;
  for (const e of edges) {
    const t = Math.max(0, Math.min(1, ((px - e.ax) * e.dx + (pz - e.az) * e.dz) / (e.len * e.len)));
    const d = Math.hypot(px - (e.ax + t * e.dx), pz - (e.az + t * e.dz));
    if (d < best) best = d;
  }
  return best;
}

function getObbCorners(obb) {
  const c = Math.cos(obb.yaw || 0);
  const s = Math.sin(obb.yaw || 0);
  const axX = c, axZ = -s;
  const azX = s, azZ = c;
  const hw = obb.hw, hd = obb.hd;
  return {
    axX, axZ, azX, azZ,
    corners: [
      { x: obb.cx - axX * hw - azX * hd, z: obb.cz - axZ * hw - azZ * hd },
      { x: obb.cx + axX * hw - azX * hd, z: obb.cz + axZ * hw - azZ * hd },
      { x: obb.cx + axX * hw + azX * hd, z: obb.cz + axZ * hw + azZ * hd },
      { x: obb.cx - axX * hw + azX * hd, z: obb.cz - axZ * hw + azZ * hd },
    ],
  };
}

function satObbOverlap(a, b, gap = 0.02) {
  const rA = Math.hypot(a.hw, a.hd) + gap;
  const rB = Math.hypot(b.hw, b.hd);
  const dcx = a.cx - b.cx;
  const dcz = a.cz - b.cz;
  if (dcx * dcx + dcz * dcz > (rA + rB) * (rA + rB)) return null;

  const A = getObbCorners({ ...a, hw: a.hw + gap * 0.5, hd: a.hd + gap * 0.5 });
  const B = getObbCorners({ ...b, hw: b.hw + gap * 0.5, hd: b.hd + gap * 0.5 });
  const axes = [[A.axX, A.axZ], [A.azX, A.azZ], [B.axX, B.axZ], [B.azX, B.azZ]];

  let minOverlap = Infinity;
  let bestX = 0, bestZ = 0;
  for (const [ux, uz] of axes) {
    let minA = Infinity, maxA = -Infinity;
    for (const p of A.corners) {
      const pr = p.x * ux + p.z * uz;
      if (pr < minA) minA = pr;
      if (pr > maxA) maxA = pr;
    }
    let minB = Infinity, maxB = -Infinity;
    for (const p of B.corners) {
      const pr = p.x * ux + p.z * uz;
      if (pr < minB) minB = pr;
      if (pr > maxB) maxB = pr;
    }
    const ov = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (ov <= 1e-5) return null;
    if (ov < minOverlap) {
      minOverlap = ov;
      const sign = (dcx * ux + dcz * uz) < 0 ? -1 : 1;
      bestX = ux * sign;
      bestZ = uz * sign;
    }
  }
  return { dx: round4(bestX * minOverlap), dz: round4(bestZ * minOverlap), overlapM: round4(minOverlap) };
}

function sampleFrameAlbedos(scanDir, frameFiles) {
  const unique = [...new Set(frameFiles.filter(Boolean))];
  if (!unique.length) return {};
  const existing = unique
    .map((f) => ({ rel: f, abs: path.join(scanDir, f) }))
    .filter((x) => fs.existsSync(x.abs));
  if (!existing.length) return {};

  try {
    const py = `
import json, sys
from PIL import Image
items = json.loads(sys.argv[1])
out = {}
for it in items:
    try:
        im = Image.open(it["abs"]).convert("RGB")
        w, h = im.size
        crop = im.crop((int(w*0.25), int(h*0.25), int(w*0.75), int(h*0.75))).resize((24, 24))
        px = list(crop.getdata())
        rs = sorted(p[0] for p in px); gs = sorted(p[1] for p in px); bs = sorted(p[2] for p in px)
        mid = len(px) // 2
        r, g, b = rs[mid], gs[mid], bs[mid]
        lum = round((0.2126*r + 0.7152*g + 0.0722*b) / 255.0, 3)
        out[it["rel"]] = {"hex": f"#{r:02x}{g:02x}{b:02x}", "rgb": [r, g, b], "luminance": lum}
    except Exception:
        pass
print(json.dumps(out))
`;
    const raw = execFileSync("python3", ["-c", py, JSON.stringify(existing)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 20000,
    });
    return JSON.parse(raw.trim() || "{}");
  } catch {
    return {};
  }
}

// ── AGENT 1: shell-agent ───────────────────────────────────────────────────────

function runShellAgent(ctx) {
  const t0 = performance.now();
  const { room, scanId, outDir } = ctx;
  const rawWalls = room.walls || [];
  const fl = room.floors?.[0] || null;

  let floorY = 0;
  let floorRawPts = [];
  if (fl?.polygonCorners?.length >= 3) {
    const Mf = flatMat4(fl.transform);
    floorY = Mf[13];
    floorRawPts = fl.polygonCorners.map(([px, py]) => {
      const p = transformPoint(Mf, Number(px), Number(py), 0);
      return { x: p.x, z: p.z };
    });
  } else {
    // Fallback bounding rectangle from walls
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity;
    for (const w of rawWalls) {
      const M = flatMat4(w.transform);
      const [W, H] = (w.dimensions || [0, 0, 0]).map(Number);
      for (const sx of [-W * 0.5, W * 0.5]) {
        const p = transformPoint(M, sx, -H * 0.5, 0);
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
        minY = Math.min(minY, p.y);
      }
    }
    floorY = Number.isFinite(minY) ? minY : 0;
    floorRawPts = [
      { x: minX, z: minZ }, { x: maxX, z: minZ }, { x: maxX, z: maxZ }, { x: minX, z: maxZ },
    ];
  }

  const floorPoly = buildFloorPolyEdges(floorRawPts);
  const walls = [];
  const heights = [];

  for (let i = 0; i < rawWalls.length; i++) {
    const w = rawWalls[i];
    const [W, H] = (w.dimensions || [0, 0, 0]).map(Number);
    if (!(W > 0.05 && H > 0.05)) continue;
    const M = flatMat4(w.transform);
    const n = vecNorm(M[8], M[9], M[10]);
    const yaw = Math.atan2(M[8], M[10]);
    heights.push(H);
    walls.push({
      index: i,
      identifier: w.identifier || `wall_${i}`,
      width: round3(W),
      height: round3(H),
      center: { x: round4(M[12]), y: round4(M[13]), z: round4(M[14]) },
      normal: { x: round4(n.x), y: round4(n.y), z: round4(n.z) },
      yaw: round4(yaw),
      confidence: enumKey(w.confidence) || "unknown",
      transform: M.map(round4),
    });
  }

  heights.sort((a, b) => a - b);
  const medianCeilH = heights.length ? heights[Math.floor(heights.length / 2)] : 2.8;
  const maxCeilH = heights.length ? heights[heights.length - 1] : 2.8;
  const minCeilH = heights.length ? heights[0] : 2.8;

  const shellMeta = {
    scanId,
    floorY: round4(floorY),
    ceilingHeightM: { min: round3(minCeilH), median: round3(medianCeilH), max: round3(maxCeilH) },
    floorAreaM2: round3(floorPoly.areaM2),
    floorSpanM: { x: round3(floorPoly.bounds.spanX), z: round3(floorPoly.bounds.spanZ) },
    floorPolygonVertices: floorPoly.pts.length,
    wallCount: walls.length,
  };

  const floorPolyCompact = floorPoly.pts.map((p) => [round4(p.x), round4(p.z)]);
  const wallsCompact = walls.map((w) => ({
    id: w.identifier,
    i: w.index,
    w: w.width,
    h: w.height,
    m: w.transform,
  }));

  const shellJs = `// Auto-generated by Inscribi Architect 5-Agent Pipeline (shell-agent)
// Scan: ${scanId} | Area: ${shellMeta.floorAreaM2} m² | Walls: ${walls.length} | Ceiling median: ${shellMeta.ceilingHeightM.median} m

export const ZONE_META = ${JSON.stringify(shellMeta, null, 2)};

const FLOOR_POLY_XZ = ${JSON.stringify(floorPolyCompact)};
const WALL_SPECS = ${JSON.stringify(wallsCompact)};

export async function buildZone(THREE, ctx = {}) {
  const group = new THREE.Group();
  group.name = "auto_zone_shell_${scanId}";

  const wallSurfaces = ctx.wallSurfaces || {};
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xd8d2c7,
    roughness: 0.78,
    metalness: 0.04,
  });
  const ceilMat = new THREE.MeshStandardMaterial({
    color: 0xf4f1eb,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // 1. Exact Metric Floor Slab (${floorPoly.pts.length}-vertex LiDAR polygon)
  if (FLOOR_POLY_XZ.length >= 3) {
    const shape = new THREE.Shape(FLOOR_POLY_XZ.map(([x, z]) => new THREE.Vector2(x, -z)));
    const floorGeo = new THREE.ShapeGeometry(shape, 1);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.name = "auto_floor";
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = ZONE_META.floorY;
    floorMesh.receiveShadow = true;
    group.add(floorMesh);

    const ceilMesh = new THREE.Mesh(floorGeo.clone(), ceilMat);
    ceilMesh.name = "auto_ceiling";
    ceilMesh.rotation.x = -Math.PI / 2;
    ceilMesh.position.y = ZONE_META.floorY + ZONE_META.ceilingHeightM.median;
    group.add(ceilMesh);
  }

  // 2. Metric Perimeter & Partition Walls (${walls.length} walls)
  const wallThickness = 0.12;
  const matCache = new Map();
  const getWallMat = (hex) => {
    const key = hex || "#ebe6dd";
    if (!matCache.has(key)) {
      matCache.set(key, new THREE.MeshStandardMaterial({ color: key, roughness: 0.86, metalness: 0.02 }));
    }
    return matCache.get(key);
  };

  for (const spec of WALL_SPECS) {
    const geo = new THREE.BoxGeometry(spec.w, spec.h, wallThickness);
    const hex = wallSurfaces[spec.id]?.albedoHex || "#ebe6dd";
    const mesh = new THREE.Mesh(geo, getWallMat(hex));
    mesh.name = "wall_" + spec.i;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.fromArray(spec.m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return { group, meta: ZONE_META };
}

export function configureLighting(THREE, scene, _renderer, _ctx = {}) {
  scene.background = new THREE.Color(0xd5dce4);
  const lightGroup = new THREE.Group();
  lightGroup.name = "auto_shell_lights_${scanId}";

  const hemi = new THREE.HemisphereLight(0xf6f8fc, 0x9b8264, 0.58);
  lightGroup.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff4e4, 1.45);
  const cx = ${round3(floorPoly.center.x)};
  const cz = ${round3(floorPoly.center.z)};
  sun.position.set(cx + 4.5, ZONE_META.floorY + ZONE_META.ceilingHeightM.max + 6.0, cz + 4.5);
  sun.target.position.set(cx, ZONE_META.floorY, cz);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  lightGroup.add(sun);
  lightGroup.add(sun.target);

  scene.add(lightGroup);
  return { lightGroup, hemi, sun };
}
`;

  const outPath = path.join(outDir, "zone_shell.js");
  fs.writeFileSync(outPath, shellJs, "utf8");
  const durationMs = round3(performance.now() - t0);

  return {
    agent: "shell-agent",
    status: "ok",
    durationMs,
    metrics: shellMeta,
    artifacts: [outPath],
    handoff: { meta: shellMeta, floorPoly, walls },
  };
}

// ── AGENT 2: openings-agent ────────────────────────────────────────────────────

function runOpeningsAgent(ctx, shellHandoff) {
  const t0 = performance.now();
  const { room, scanId, outDir } = ctx;
  const wallById = new Map(shellHandoff.walls.map((w) => [w.identifier, w]));

  const rawEntries = [
    ...(room.doors || []).map((s) => ({ kind: "door", s })),
    ...(room.windows || []).map((s) => ({ kind: "window", s })),
    ...(room.openings || []).map((s) => ({ kind: "opening", s })),
  ];

  const openings = [];
  for (let i = 0; i < rawEntries.length; i++) {
    const { kind, s } = rawEntries[i];
    const [W, H] = (s.dimensions || [0, 0, 0]).map(Number);
    if (!(W > 0.05 && H > 0.05)) continue;
    const M = flatMat4(s.transform);
    const parentWall = s.parentIdentifier ? wallById.get(s.parentIdentifier) : null;
    const isOpen = kind === "door" ? Boolean(s.category?.door?.isOpen) : true;
    openings.push({
      index: i,
      identifier: s.identifier || `${kind}_${i}`,
      kind,
      width: round3(W),
      height: round3(H),
      isOpen,
      parentWallIndex: parentWall ? parentWall.index : null,
      center: { x: round4(M[12]), y: round4(M[13]), z: round4(M[14]) },
      transform: M.map(round4),
    });
  }

  const counts = {
    doors: openings.filter((o) => o.kind === "door").length,
    windows: openings.filter((o) => o.kind === "window").length,
    openings: openings.filter((o) => o.kind === "opening").length,
    total: openings.length,
  };

  const openingsJs = `// Auto-generated by Inscribi Architect 5-Agent Pipeline (openings-agent)
// Scan: ${scanId} | Doors: ${counts.doors} | Windows: ${counts.windows} | Openings: ${counts.openings}

export const OPENINGS_META = ${JSON.stringify({ scanId, counts }, null, 2)};

const OPENING_SPECS = ${JSON.stringify(openings.map((o) => ({
  id: o.identifier,
  kind: o.kind,
  w: o.width,
  h: o.height,
  isOpen: o.isOpen,
  m: o.transform,
})))};

export async function buildZone(THREE, _ctx = {}) {
  const group = new THREE.Group();
  group.name = "auto_zone_openings_${scanId}";

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a352f, roughness: 0.62, metalness: 0.15 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xdfd8cc, roughness: 0.74, metalness: 0.02 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xc2dce8,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.28,
  });

  const frameThick = 0.055;
  const frameDepth = 0.15;

  for (let i = 0; i < OPENING_SPECS.length; i++) {
    const o = OPENING_SPECS[i];
    const portal = new THREE.Group();
    portal.name = o.kind + "_" + i;
    portal.matrixAutoUpdate = false;
    portal.matrix.fromArray(o.m);

    // Left & right jambs + top header lintel
    const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(frameThick, o.h, frameDepth), frameMat);
    leftJamb.position.set(-o.w * 0.5 + frameThick * 0.5, 0, 0);
    const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(frameThick, o.h, frameDepth), frameMat);
    rightJamb.position.set(o.w * 0.5 - frameThick * 0.5, 0, 0);
    const header = new THREE.Mesh(new THREE.BoxGeometry(o.w, frameThick, frameDepth), frameMat);
    header.position.set(0, o.h * 0.5 - frameThick * 0.5, 0);
    portal.add(leftJamb, rightJamb, header);

    if (o.kind === "window") {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(o.w, frameThick, frameDepth + 0.03), frameMat);
      sill.position.set(0, -o.h * 0.5 + frameThick * 0.5, 0);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.05, o.w - frameThick * 2), Math.max(0.05, o.h - frameThick * 2), 0.018), glassMat);
      portal.add(sill, pane);
    } else if (o.kind === "door" && !o.isOpen) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.05, o.w - frameThick * 2), Math.max(0.05, o.h - frameThick), 0.042), leafMat);
      leaf.position.set(0, -frameThick * 0.5, 0);
      portal.add(leaf);
    }

    group.add(portal);
  }

  return { group, meta: OPENINGS_META };
}
`;

  const outPath = path.join(outDir, "zone_openings.js");
  fs.writeFileSync(outPath, openingsJs, "utf8");
  const durationMs = round3(performance.now() - t0);

  return {
    agent: "openings-agent",
    status: "ok",
    durationMs,
    metrics: counts,
    artifacts: [outPath],
    handoff: { counts, openings },
  };
}

// ── AGENT 3: photo-projector-agent ─────────────────────────────────────────────

function runPhotoProjectorAgent(ctx, shellHandoff) {
  const t0 = performance.now();
  const { meta, scanDir, scanId, outDir } = ctx;
  const rawFrames = meta?.frames || [];

  const posedFrames = rawFrames.map((f, idx) => {
    const M = flatMat4(f.transform);
    const pos = { x: M[12], y: M[13], z: M[14] };
    // ARKit camera looks along local -Z
    const fwd = vecNorm(-M[8], -M[9], -M[10]);
    const file = f.file || `frames/f${String(idx).padStart(3, "0")}.jpg`;
    const exists = fs.existsSync(path.join(scanDir, file));
    return { idx, file, exists, pos, fwd, width: f.width || 1920, height: f.height || 1440 };
  });

  const validFrames = posedFrames.filter((f) => f.exists);
  const wallMatches = [];
  const matchedFiles = [];

  for (const wall of shellHandoff.walls) {
    let best = null;
    for (const fr of validFrames) {
      const dx = wall.center.x - fr.pos.x;
      const dy = wall.center.y - fr.pos.y;
      const dz = wall.center.z - fr.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.45 || dist > 16.0) continue;
      const ray = { x: dx / dist, y: dy / dist, z: dz / dist };
      const viewDot = vecDot(fr.fwd, ray);
      if (viewDot < 0.28) continue;
      const normAlign = Math.abs(vecDot(fr.fwd, wall.normal));
      const score = viewDot * 0.65 + normAlign * 0.35 - 0.025 * Math.max(0, dist - 4.0);
      if (!best || score > best.score) {
        best = {
          frame: fr.file,
          frameIdx: fr.idx,
          score: round4(score),
          viewDot: round4(viewDot),
          normalAlign: round4(normAlign),
          distanceM: round3(dist),
        };
      }
    }
    if (best) matchedFiles.push(best.frame);
    wallMatches.push({
      wallIndex: wall.index,
      wallId: wall.identifier,
      widthM: wall.width,
      heightM: wall.height,
      matched: Boolean(best),
      bestMatch: best,
    });
  }

  const albedoMap = sampleFrameAlbedos(scanDir, matchedFiles);
  const wallSurfaceMap = {};
  let matchedCount = 0;
  let lumSum = 0;
  let lumN = 0;

  for (const wm of wallMatches) {
    if (wm.matched) {
      matchedCount++;
      const sample = albedoMap[wm.bestMatch.frame] || null;
      wm.albedoHex = sample?.hex || "#e6e0d5";
      wm.luminance = sample?.luminance ?? null;
      if (sample?.luminance != null) { lumSum += sample.luminance; lumN++; }
      wallSurfaceMap[wm.wallId] = {
        frame: wm.bestMatch.frame,
        score: wm.bestMatch.score,
        viewDot: wm.bestMatch.viewDot,
        normalAlign: wm.bestMatch.normalAlign,
        distanceM: wm.bestMatch.distanceM,
        albedoHex: wm.albedoHex,
        luminance: wm.luminance,
      };
    }
  }

  const surfacePayload = {
    scanId,
    totalFramesInMeta: rawFrames.length,
    verifiedFramesOnDisk: validFrames.length,
    wallsTotal: shellHandoff.walls.length,
    wallsMatched: matchedCount,
    coveragePct: shellHandoff.walls.length ? round3((matchedCount / shellHandoff.walls.length) * 100) : 0,
    meanSampledLuminance: lumN ? round3(lumSum / lumN) : null,
    walls: wallSurfaceMap,
  };

  const outPath = path.join(outDir, "wall_surfaces.json");
  fs.writeFileSync(outPath, JSON.stringify(surfacePayload, null, 2), "utf8");
  const durationMs = round3(performance.now() - t0);

  return {
    agent: "photo-projector-agent",
    status: "ok",
    durationMs,
    metrics: {
      totalFrames: rawFrames.length,
      verifiedFramesOnDisk: validFrames.length,
      wallsMatched: matchedCount,
      wallsTotal: shellHandoff.walls.length,
      coveragePct: surfacePayload.coveragePct,
      albedoSampledFrames: Object.keys(albedoMap).length,
    },
    artifacts: [outPath],
    handoff: { posedFrames: validFrames, surfacePayload },
  };
}

// ── AGENT 4: furniture-extractor-agent ─────────────────────────────────────────

const WALL_MOUNTABLE_CATEGORIES = new Set(["storage", "oven", "microwave", "television", "fireplace"]);
const WALL_MOUNT_LIFT_THRESHOLD_M = 0.40;

async function runFurnitureExtractorAgent(ctx, shellHandoff, photoHandoff) {
  const t0 = performance.now();
  const { room, scanDir, scanId, outDir, liveFal, maxArchetypes } = ctx;
  const floorY = shellHandoff.meta.floorY;
  const rawObjects = room.objects || [];
  const validFrames = photoHandoff.posedFrames || [];

  const instances = [];
  const archetypeMap = new Map();
  let floorSnappedCount = 0;
  let wallMountedPreservedCount = 0;
  let maxPreservedWallLiftM = 0;

  for (let i = 0; i < rawObjects.length; i++) {
    const o = rawObjects[i];
    const category = enumKey(o.category) || "other";
    // Apple RoomPlan CapturedRoom.Object dimensions are [width(X), height(Y), depth(Z)]
    const [w, h, d] = (o.dimensions || [0, 0, 0]).map(Number);
    if (!(w > 0.05 && h > 0.05 && d > 0.05)) continue;
    const M = flatMat4(o.transform);
    const yaw = Math.atan2(M[8], M[10]);

    // Elevation-aware grounding (Exp 2 durability fix):
    // Wall-mounted storage/cabinets & built-in appliances with rawFloorLift > 0.40 m preserve their wall height;
    // floor-standing seating, tables, and floor cabinets snap flush to floorY (0 cm hover/sink).
    const rawCy = M[13];
    const rawFloorLiftM = rawCy - h * 0.5 - floorY;
    const isWallMounted = WALL_MOUNTABLE_CATEGORIES.has(category) && rawFloorLiftM > WALL_MOUNT_LIFT_THRESHOLD_M;
    const groundedCy = isWallMounted ? rawCy : floorY + h * 0.5;
    const groundedM = [...M];
    groundedM[13] = groundedCy;
    if (isWallMounted) {
      wallMountedPreservedCount++;
      if (rawFloorLiftM > maxPreservedWallLiftM) maxPreservedWallLiftM = rawFloorLiftM;
    } else {
      floorSnappedCount++;
    }

    // Bucket dimensions into 25 cm equivalence classes to deduplicate repeated furniture archetypes
    const bw = Math.max(1, Math.round(w / 0.25));
    const bd = Math.max(1, Math.round(d / 0.25));
    const bh = Math.max(1, Math.round(h / 0.25));
    const archKey = `${category}_${bw}x${bd}x${bh}`;

    if (!archetypeMap.has(archKey)) {
      archetypeMap.set(archKey, {
        archetypeId: `${category}_arch_${archetypeMap.size + 1}`,
        archKey,
        category,
        instanceIndices: [],
        wSum: 0, dSum: 0, hSum: 0,
        bestFrame: null,
        glbPath: null,
        falStatus: "planned_dry_run",
        requestIds: {},
        costUsd: 0,
      });
    }
    const arch = archetypeMap.get(archKey);
    arch.instanceIndices.push(i);
    arch.wSum += w; arch.dSum += d; arch.hSum += h;

    // Match best posed camera frame viewing this object instance
    for (const fr of validFrames) {
      const dx = M[12] - fr.pos.x;
      const dy = rawCy - fr.pos.y;
      const dz = M[14] - fr.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.7 || dist > 9.0) continue;
      const viewDot = vecDot(fr.fwd, { x: dx / dist, y: dy / dist, z: dz / dist });
      if (viewDot < 0.55) continue;
      const score = viewDot - 0.04 * Math.abs(dist - 2.4);
      if (!arch.bestFrame || score > arch.bestFrame.score) {
        arch.bestFrame = { file: fr.file, score: round4(score), distanceM: round3(dist), objectIndex: i };
      }
    }

    instances.push({
      index: i,
      identifier: o.identifier || `obj_${i}`,
      category,
      archetypeId: arch.archetypeId,
      w: round3(w),
      h: round3(h),
      d: round3(d),
      cx: round4(groundedM[12]),
      cy: round4(groundedCy),
      cz: round4(groundedM[14]),
      rawFloorLiftM: round4(rawFloorLiftM),
      isWallMounted,
      groundingMode: isWallMounted ? "preserved_wall_mount" : "snapped_to_floor",
      yaw: round4(yaw),
      confidence: enumKey(o.confidence) || "unknown",
      transform: groundedM.map(round4),
    });
  }

  // Rank archetypes by instance count descending so live extraction prioritizes the highest-reuse pieces
  const archetypes = [...archetypeMap.values()]
    .map((a) => {
      const n = a.instanceIndices.length;
      return {
        archetypeId: a.archetypeId,
        category: a.category,
        instanceCount: n,
        instanceIndices: a.instanceIndices,
        canonicalDimsM: { w: round3(a.wSum / n), d: round3(a.dSum / n), h: round3(a.hSum / n) },
        bestFrame: a.bestFrame,
        plannedFalPipeline: ["blackforestlabs/flux-3/edit-image ($0.048)", "speridlabs/idol/max ($0.300)"],
        plannedCostUsd: 0.348,
        falStatus: a.falStatus,
        glbPath: null,
        requestIds: {},
        actualCostUsd: 0,
      };
    })
    .sort((a, b) => b.instanceCount - a.instanceCount);

  let liveSpendUsd = 0;
  const submittedRequestsPath = path.join(outDir, "submitted_requests.jsonl");
  const persistSubmittedRequest = (entry) => {
    fs.appendFileSync(
      submittedRequestsPath,
      JSON.stringify({ ts: new Date().toISOString(), scanId, ...entry }) + "\n",
      "utf8",
    );
  };

  if (liveFal) {
    const { upload: falUpload, runQueue: falRunQueue, download: falDownload } = await import("../server/fal.mjs");
    const glbDir = path.join(outDir, "models");
    fs.mkdirSync(glbDir, { recursive: true });
    const canonicalizer = path.join(ROOT_DIR, "tools", "hall_canonicalize_glb.py");

    const targets = archetypes.filter((a) => a.bestFrame?.file).slice(0, maxArchetypes);
    for (const arch of targets) {
      const srcImg = path.join(scanDir, arch.bestFrame.file);
      if (!fs.existsSync(srcImg)) continue;
      console.log(`  [furniture-extractor-agent] --live-fal extracting ${arch.archetypeId} (${arch.category}, ${arch.instanceCount}x) from ${arch.bestFrame.file}...`);
      const uploadedUrl = await falUpload(srcImg, "image/jpeg");
      const iso = await falRunQueue(
        "blackforestlabs/flux-3/edit-image",
        {
          image_urls: [uploadedUrl],
          prompt: `Isolate ONLY the main ${arch.category} onto a pure #FFFFFF white studio background, full uncropped 3/4 view showing legs/base and real colors, soft contact shadow, remove all background walls and other objects.`,
          aspect_ratio: "1:1",
          enable_prompt_expansion: false,
          output_format: "png",
        },
        {
          // Persist requestId immediately before awaiting GPU completion so crashes recover at $0
          onSubmit: (requestId) =>
            persistSubmittedRequest({
              archetypeId: arch.archetypeId,
              category: arch.category,
              stage: "isolate",
              endpoint: "blackforestlabs/flux-3/edit-image",
              requestId,
            }),
        },
      );
      const isoUrl = iso.data?.images?.[0]?.url || iso.data?.image?.url;
      if (!isoUrl) throw new Error(`Isolation failed for ${arch.archetypeId}`);
      const isoUsd = iso.billableUnits != null ? Number((iso.billableUnits * 0.048).toFixed(6)) : 0.048;

      const mesh = await falRunQueue(
        "speridlabs/idol/max",
        {
          image_url: isoUrl,
          image_type: "real",
          mesh_resolution: 1024,
          enable_pbr: true,
        },
        {
          timeoutMs: 420000,
          onSubmit: (requestId) =>
            persistSubmittedRequest({
              archetypeId: arch.archetypeId,
              category: arch.category,
              stage: "image_to_3d",
              endpoint: "speridlabs/idol/max",
              requestId,
            }),
        },
      );
      const meshUrl = mesh.data?.game_glb?.url || mesh.data?.model_glb?.url || mesh.data?.model_mesh?.url;
      if (!meshUrl) throw new Error(`IDOL Max returned no GLB for ${arch.archetypeId}`);
      const meshUsd = mesh.billableUnits != null ? Number((mesh.billableUnits * 0.20).toFixed(6)) : 0.30;

      const rawGlb = path.join(glbDir, `${arch.archetypeId}_raw.glb`);
      const finalGlb = path.join(glbDir, `${arch.archetypeId}.glb`);
      await falDownload(meshUrl, rawGlb);
      execFileSync("python3", [
        canonicalizer,
        "--in", rawGlb,
        "--out", finalGlb,
        "--yaw-deg", "-90",
        "--target-w", String(arch.canonicalDimsM.w),
        "--target-d", String(arch.canonicalDimsM.d),
        "--target-h", String(arch.canonicalDimsM.h),
        "--fit-exact",
      ], { stdio: "pipe" });
      fs.rmSync(rawGlb, { force: true });

      arch.falStatus = "generated_live";
      arch.glbPath = finalGlb;
      arch.requestIds = { isolate: iso.requestId, idolMax: mesh.requestId };
      arch.actualCostUsd = round4(isoUsd + meshUsd);
      liveSpendUsd = round4(liveSpendUsd + arch.actualCostUsd);

      fs.appendFileSync(
        LEDGER_PATH,
        JSON.stringify({
          at: new Date().toISOString(),
          step: "auto_room_archetype",
          scanId,
          archetypeId: arch.archetypeId,
          isolateRequestId: iso.requestId,
          meshRequestId: mesh.requestId,
          usd: arch.actualCostUsd,
        }) + "\n",
      );
    }
  }

  const elevationGrounding = {
    wallMountLiftThresholdM: WALL_MOUNT_LIFT_THRESHOLD_M,
    floorSnappedCount,
    wallMountedPreservedCount,
    maxPreservedWallLiftCm: round3(maxPreservedWallLiftM * 100),
  };

  const plannedTotalUsd = round3(archetypes.length * 0.348);
  const naiveNoClusterUsd = round3(instances.length * 0.348);
  const falPlan = {
    scanId,
    mode: liveFal ? "live-fal" : "dry-run",
    workflowRef: "workflows/inscribi-sku-to-3d.fal.json",
    submittedRequestsLog: submittedRequestsPath,
    elevationGrounding,
    totalObjectInstances: instances.length,
    clusteredArchetypes: archetypes.length,
    dedupSavingsPct: instances.length ? round3((1 - archetypes.length / instances.length) * 100) : 0,
    plannedFalCostUsd: plannedTotalUsd,
    naiveUnclusteredCostUsd: naiveNoClusterUsd,
    actualSpendUsd: liveSpendUsd,
    archetypes,
  };

  const planPath = path.join(outDir, "fal_extraction_plan.json");
  fs.writeFileSync(planPath, JSON.stringify(falPlan, null, 2), "utf8");

  const furnitureJs = `// Auto-generated by Inscribi Architect 5-Agent Pipeline (furniture-extractor-agent)
// Scan: ${scanId} | Instances: ${instances.length} | Archetypes: ${archetypes.length} | Mode: ${liveFal ? "live-fal" : "dry-run ($0.00)"}

export const COVERED_SLOTS = ${JSON.stringify(instances.map((x) => x.index))};
export const ELEVATION_GROUNDING = ${JSON.stringify(elevationGrounding, null, 2)};
export const ARCHETYPES = ${JSON.stringify(archetypes.map((a) => ({
  archetypeId: a.archetypeId,
  category: a.category,
  instanceCount: a.instanceCount,
  canonicalDimsM: a.canonicalDimsM,
  falStatus: a.falStatus,
  glbPath: a.glbPath,
})), null, 2)};

const INSTANCES = ${JSON.stringify(instances.map((x) => ({
  i: x.index,
  cat: x.category,
  arch: x.archetypeId,
  w: x.w,
  h: x.h,
  d: x.d,
  wallMounted: x.isWallMounted,
  rawFloorLiftM: x.rawFloorLiftM,
  m: x.transform,
})))};

const CAT_COLORS = {
  sofa: 0xc9b8a3,
  chair: 0x3b3834,
  table: 0x9b7248,
  storage: 0xd9d2c5,
  refrigerator: 0x8e99a4,
  oven: 0x2a2c30,
  toilet: 0xf4f2ee,
  other: 0x9c968d,
};

function makeProceduralPart(THREE, cat, w, h, d, mat) {
  const g = new THREE.Group();
  const bottom = -h * 0.5;
  if (cat === "table") {
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), mat);
    top.position.y = h * 0.5 - 0.025;
    g.add(top);
    const legH = Math.max(0.05, h - 0.05);
    const legGeo = new THREE.BoxGeometry(0.05, legH, 0.05);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, mat);
        leg.position.set(sx * Math.max(0.05, w * 0.5 - 0.05), bottom + legH * 0.5, sz * Math.max(0.05, d * 0.5 - 0.05));
        g.add(leg);
      }
    }
  } else if (cat === "chair" || cat === "sofa") {
    const seatH = Math.min(h * 0.48, 0.46);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(w, seatH, d), mat);
    seat.position.y = bottom + seatH * 0.5;
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(0.1, h - seatH), Math.min(0.18, d * 0.25)), mat);
    back.position.set(0, bottom + seatH + (h - seatH) * 0.5, -d * 0.5 + Math.min(0.09, d * 0.125));
    g.add(seat, back);
  } else {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
  }
  g.traverse((n) => {
    if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; }
  });
  return g;
}

export async function buildZone(THREE, _ctx = {}) {
  const group = new THREE.Group();
  group.name = "auto_zone_furniture_${scanId}";
  const matCache = new Map();
  const getMat = (cat) => {
    const hex = CAT_COLORS[cat] ?? CAT_COLORS.other;
    if (!matCache.has(cat)) {
      matCache.set(cat, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.78, metalness: 0.05 }));
    }
    return matCache.get(cat);
  };

  for (const inst of INSTANCES) {
    const node = makeProceduralPart(THREE, inst.cat, inst.w, inst.h, inst.d, getMat(inst.cat));
    node.name = "auto_obj_" + inst.i + "_" + inst.cat;
    node.userData = {
      slotIndex: inst.i,
      category: inst.cat,
      archetypeId: inst.arch,
      w: inst.w,
      h: inst.h,
      d: inst.d,
      isWallMounted: Boolean(inst.wallMounted),
      rawFloorLiftM: inst.rawFloorLiftM,
    };
    node.matrixAutoUpdate = false;
    node.matrix.fromArray(inst.m);
    group.add(node);
  }

  return { group, archetypes: ARCHETYPES, coveredSlots: COVERED_SLOTS, elevationGrounding: ELEVATION_GROUNDING };
}
`;

  const furniturePath = path.join(outDir, "zone_furniture.js");
  fs.writeFileSync(furniturePath, furnitureJs, "utf8");
  const durationMs = round3(performance.now() - t0);

  return {
    agent: "furniture-extractor-agent",
    status: "ok",
    durationMs,
    metrics: {
      instances: instances.length,
      archetypes: archetypes.length,
      dedupSavingsPct: falPlan.dedupSavingsPct,
      plannedFalCostUsd: plannedTotalUsd,
      actualSpendUsd: liveSpendUsd,
      floorSnappedCount,
      wallMountedPreservedCount,
      maxPreservedWallLiftCm: elevationGrounding.maxPreservedWallLiftCm,
    },
    artifacts: [furniturePath, planPath],
    handoff: { instances, archetypes, actualSpendUsd: liveSpendUsd, elevationGrounding },
  };
}

// ── AGENT 5: collision-validator-agent ─────────────────────────────────────────

function runCollisionValidatorAgent(ctx, shellHandoff, furnitureHandoff, priorAgents) {
  const t0 = performance.now();
  const { scanId, outDir, wallMarginM, obbGapM, liveFal } = ctx;
  const { floorPoly } = shellHandoff;
  const { instances } = furnitureHandoff;

  const obbs = instances.map((inst) => ({
    index: inst.index,
    category: inst.category,
    cx: inst.cx,
    cz: inst.cz,
    minY: inst.cy - inst.h * 0.5,
    maxY: inst.cy + inst.h * 0.5,
    isWallMounted: Boolean(inst.isWallMounted),
    hw: inst.w * 0.5,
    hd: inst.d * 0.5,
    yaw: inst.yaw,
  }));

  let insideCenterCount = 0;
  let allCornersInsideCount = 0;
  let minWallClearanceM = Infinity;
  const wallPenetrations = [];

  for (const obb of obbs) {
    const centerIn = pointInPolygonXZ(obb.cx, obb.cz, floorPoly.pts);
    if (centerIn) insideCenterCount++;

    const { corners } = getObbCorners(obb);
    let outsideCorners = 0;
    let objMinWallM = Infinity;
    for (const c of corners) {
      const cIn = pointInPolygonXZ(c.x, c.z, floorPoly.pts);
      const distEdge = minDistToPolygonEdges(c.x, c.z, floorPoly.edges);
      const signed = cIn ? distEdge : -distEdge;
      if (signed < objMinWallM) objMinWallM = signed;
      if (!cIn) outsideCorners++;
    }
    if (outsideCorners === 0) allCornersInsideCount++;
    if (objMinWallM < minWallClearanceM) minWallClearanceM = objMinWallM;

    if (outsideCorners > 0 || objMinWallM < wallMarginM) {
      wallPenetrations.push({
        objectIndex: obb.index,
        category: obb.category,
        centerInsideFloor: centerIn,
        outsideCornerCount: outsideCorners,
        minWallClearanceCm: round3(objMinWallM * 100),
      });
    }
  }

  let pairwiseChecks = 0;
  let verticallySeparatedPairsCleared = 0;
  const overlappingPairs = [];
  for (let i = 0; i < obbs.length; i++) {
    for (let j = i + 1; j < obbs.length; j++) {
      pairwiseChecks++;
      // Elevation-aware vertical separation: wall-mounted cabinets above floor furniture do not collide
      if (obbs[i].maxY <= obbs[j].minY + 0.02 || obbs[j].maxY <= obbs[i].minY + 0.02) {
        if (satObbOverlap(obbs[i], obbs[j], obbGapM)) verticallySeparatedPairsCleared++;
        continue;
      }
      const hit = satObbOverlap(obbs[i], obbs[j], obbGapM);
      if (hit) {
        overlappingPairs.push({
          aIndex: obbs[i].index,
          aCategory: obbs[i].category,
          bIndex: obbs[j].index,
          bCategory: obbs[j].category,
          overlapCm: round3(hit.overlapM * 100),
          suggestedPushM: { dx: hit.dx, dz: hit.dz },
        });
      }
    }
  }

  const indexJs = `// Unified ES module entry point generated by Inscribi Architect 5-Agent Pipeline
// Scan: ${scanId}

export { ZONE_META, buildZone as buildZoneShell, configureLighting } from "./zone_shell.js";
export { OPENINGS_META, buildZone as buildZoneOpenings } from "./zone_openings.js";
export { COVERED_SLOTS, ARCHETYPES, buildZone as buildZoneFurniture } from "./zone_furniture.js";
`;
  const indexPath = path.join(outDir, "index.js");
  fs.writeFileSync(indexPath, indexJs, "utf8");

  const validation = {
    floorPolygonVertices: floorPoly.pts.length,
    floorAreaM2: round3(floorPoly.areaM2),
    objectsChecked: obbs.length,
    elevationGrounding: furnitureHandoff.elevationGrounding,
    centersInsideFloorCount: insideCenterCount,
    allCornersStrictlyInsideCount: allCornersInsideCount,
    wallPenetrationOrMarginFlags: wallPenetrations.length,
    minWallClearanceCm: Number.isFinite(minWallClearanceM) ? round3(minWallClearanceM * 100) : null,
    pairwiseObbChecks: pairwiseChecks,
    verticallySeparatedPairsCleared,
    collisionFreePairs: pairwiseChecks - overlappingPairs.length,
    overlappingPairsCount: overlappingPairs.length,
    sampleWallFlags: wallPenetrations.slice(0, 10),
    sampleOverlappingPairs: overlappingPairs.slice(0, 10),
    status: "validated",
  };

  const durationMs = round3(performance.now() - t0);
  const validatorSummary = {
    agent: "collision-validator-agent",
    status: "ok",
    durationMs,
    metrics: {
      objectsChecked: validation.objectsChecked,
      centersInsideFloorCount: validation.centersInsideFloorCount,
      wallPenetrationOrMarginFlags: validation.wallPenetrationOrMarginFlags,
      pairwiseObbChecks: validation.pairwiseObbChecks,
      overlappingPairsCount: validation.overlappingPairsCount,
    },
    artifacts: [indexPath],
  };

  const allAgents = [
    ...priorAgents.map(({ handoff: _h, ...rest }) => rest),
    validatorSummary,
  ];
  const reportPath = path.join(outDir, "pipeline_report.json");
  validatorSummary.artifacts.push(reportPath);

  const report = {
    pipeline: "inscribi-5-agent-auto-room-poc",
    version: "1.0.0",
    scanId,
    mode: liveFal ? "live-fal" : "dry-run",
    generatedAt: new Date().toISOString(),
    totalDurationMs: round3(allAgents.reduce((acc, a) => acc + a.durationMs, 0)),
    totalFalSpendUsd: furnitureHandoff.actualSpendUsd || 0,
    roomMetrics: shellHandoff.meta,
    validation,
    agents: allAgents,
    generatedFiles: allAgents.flatMap((a) => a.artifacts),
  };

  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
  return { ...validatorSummary, handoff: { report } };
}

// ── Pipeline Orchestrator ──────────────────────────────────────────────────────

async function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.scan) {
    printUsage();
    process.exit(args.help ? 0 : 1);
  }

  const candidateDirect = path.resolve(args.scan);
  const candidateData = path.join(DATA_DIR, "scans", args.scan);
  const scanDir = fs.existsSync(path.join(candidateDirect, "room.json"))
    ? candidateDirect
    : candidateData;

  const roomPath = path.join(scanDir, "room.json");
  const metaPath = path.join(scanDir, "meta.json");
  if (!fs.existsSync(roomPath)) {
    console.error(`[auto-room] ERROR: room.json not found in ${scanDir}`);
    process.exit(1);
  }

  const scanId = path.basename(scanDir);
  const outDir = path.resolve(args.out || path.join("/tmp", `inscribi_poc_${scanId}`));
  fs.mkdirSync(outDir, { recursive: true });

  const room = JSON.parse(fs.readFileSync(roomPath, "utf8"));
  const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : { frames: [] };
  const ctx = {
    scanId,
    scanDir,
    outDir,
    room,
    meta,
    liveFal: args.liveFal,
    maxArchetypes: args.maxArchetypes,
    wallMarginM: args.wallMarginM,
    obbGapM: args.obbGapM,
  };

  console.log(`[auto-room] Starting 5-Agent Pipeline on ${scanId} (mode: ${args.liveFal ? "live-fal" : "dry-run $0.00"})`);
  console.log(`[auto-room] Output directory: ${outDir}`);

  const a1 = runShellAgent(ctx);
  console.log(`  [1/5] ${a1.agent}: ${a1.metrics.wallCount} walls, ${a1.metrics.floorAreaM2} m², ${a1.metrics.floorPolygonVertices}-vertex floor (${a1.durationMs} ms)`);

  const a2 = runOpeningsAgent(ctx, a1.handoff);
  console.log(`  [2/5] ${a2.agent}: ${a2.metrics.doors} doors, ${a2.metrics.windows} windows, ${a2.metrics.openings} openings (${a2.durationMs} ms)`);

  const a3 = runPhotoProjectorAgent(ctx, a1.handoff);
  console.log(`  [3/5] ${a3.agent}: ${a3.metrics.wallsMatched}/${a3.metrics.wallsTotal} walls matched (${a3.metrics.coveragePct}%) across ${a3.metrics.verifiedFramesOnDisk} frames (${a3.durationMs} ms)`);

  const a4 = await runFurnitureExtractorAgent(ctx, a1.handoff, a3.handoff);
  console.log(`  [4/5] ${a4.agent}: ${a4.metrics.instances} objects -> ${a4.metrics.archetypes} archetypes (${a4.metrics.dedupSavingsPct}% dedup, planned $${a4.metrics.plannedFalCostUsd}, actual $${a4.metrics.actualSpendUsd}) (${a4.durationMs} ms)`);

  const a5 = runCollisionValidatorAgent(ctx, a1.handoff, a4.handoff, [a1, a2, a3, a4]);
  const v = a5.handoff.report.validation;
  console.log(`  [5/5] ${a5.agent}: ${v.objectsChecked} OBBs checked (${v.centersInsideFloorCount} centers in floor, ${v.pairwiseObbChecks} pairs tested, ${v.overlappingPairsCount} overlaps) (${a5.durationMs} ms)`);

  console.log(`[auto-room] COMPLETE in ${a5.handoff.report.totalDurationMs} ms | fal spend: $${a5.handoff.report.totalFalSpendUsd} | report: ${path.join(outDir, "pipeline_report.json")}`);
}

main().catch((err) => {
  console.error("[auto-room] FATAL:", err?.message || err);
  process.exit(1);
});
