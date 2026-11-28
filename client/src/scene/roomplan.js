// Builds a 3D room from an Apple RoomPlan CapturedRoom JSON (walls, doors, windows, openings, objects).
// Geometry comes from the LiDAR scan as-is: no guessing, same metres, same world frame as the ARKit camera poses.
import * as THREE from "three";

const C = {
  wall: 0xd9dcdf, floor: 0x9c9fa3, ceiling: 0xe4e4e1, frame: 0x24272b, glass: 0xbfe0f2, door: 0xeceeef,
  sofa: 0xd9d2c3, bed: 0xf4f4f1, table: 0x9b6f43, chair: 0x2b2d31, storage: 0xeceeef, refrigerator: 0x8e9aa7,
  stove: 0x1d1f22, oven: 0x1d1f22, sink: 0xdfe2e5, dishwasher: 0x8e9aa7, washerDryer: 0xeceeef, toilet: 0xfafafa,
  bathtub: 0xfafafa, fireplace: 0x5b5148, television: 0x1d1f22, stairs: 0x9b6f43, other: 0xa7a9ad,
};
const matCache = new Map();
const mat = (color, opts = {}) => {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...opts }));
  return matCache.get(k);
};

/** simd_float4x4 → THREE.Matrix4. Accepts a flat 16 array or 4 column arrays (both column-major). */
export function toMat4(t) {
  const a = (Array.isArray(t?.[0]) ? t.flat() : t || []).map(Number);
  const m = new THREE.Matrix4();
  if (a.length === 16) m.fromArray(a);
  return m;
}
/** Swift enums with associated values encode as {"name":{...}}. */
export const enumKey = (v) => (v && typeof v === "object" ? Object.keys(v)[0] : v == null ? "" : String(v));
const num = (v) => (typeof v === "string" ? NaN : Number(v));
const dims = (d) => (Array.isArray(d) ? d.map(num) : [0, 0, 0]);

function placed(group, geo, material, M, local) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(M).multiply(local);
  group.add(mesh);
  return mesh;
}
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

export function buildRoomPlan(room) {
  const group = new THREE.Group();
  const report = { walls: [], holes: [], objects: [], warnings: [] };
  const walls = room.walls || [];
  const holes = [
    ...(room.doors || []).map((s) => ({ s, kind: "door" })),
    ...(room.windows || []).map((s) => ({ s, kind: "window" })),
    ...(room.openings || []).map((s) => ({ s, kind: "opening" })),
  ];

  // Walls with real cut-outs for doors, windows and openings.
  const wallMs = walls.map((w) => toMat4(w.transform));
  const corners = [];
  walls.forEach((w, i) => {
    const M = wallMs[i];
    const [W, H] = dims(w.dimensions);
    if (!(W > 0 && H > 0)) { report.warnings.push(`wall ${i} has no size`); return; }
    const inv = M.clone().invert();
    const mine = [];
    for (const h of holes) {
      const hm = toMat4(h.s.transform);
      const c = new THREE.Vector3().setFromMatrixPosition(hm).applyMatrix4(inv);
      const [hw, hh] = dims(h.s.dimensions);
      const parentOk = h.s.parentIdentifier ? h.s.parentIdentifier === w.identifier : Math.abs(c.z) < 0.3 && Math.abs(c.x) <= W / 2 + 0.1;
      if (!parentOk) continue;
      mine.push({ kind: h.kind, x0: Math.max(-W / 2, c.x - hw / 2), x1: Math.min(W / 2, c.x + hw / 2), y0: Math.max(-H / 2, c.y - hh / 2), y1: Math.min(H / 2, c.y + hh / 2), hm, hw, hh, isOpen: enumKey(h.s.category) === "door" ? h.s.category.door?.isOpen : undefined });
      h.used = true;
    }
    mine.sort((a, b) => a.x0 - b.x0);
    const t = 0.1;
    let x = -W / 2;
    const piece = (x0, x1, y0, y1) => {
      if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
      placed(group, new THREE.BoxGeometry(x1 - x0, y1 - y0, t), mat(C.wall), M, T((x0 + x1) / 2, (y0 + y1) / 2, 0));
    };
    for (const o of mine) {
      piece(x, o.x0, -H / 2, H / 2);
      piece(o.x0, o.x1, o.y1, H / 2);
      piece(o.x0, o.x1, -H / 2, o.y0);
      x = Math.max(x, o.x1);
      if (o.kind === "window") {
        placed(group, new THREE.BoxGeometry(o.x1 - o.x0, o.y1 - o.y0, 0.02), mat(C.glass, { transparent: true, opacity: 0.22, roughness: 0.05 }), M, T((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, 0));
        for (const yy of [o.y0, o.y1]) placed(group, new THREE.BoxGeometry(o.x1 - o.x0, 0.05, 0.07), mat(C.frame), M, T((o.x0 + o.x1) / 2, yy, 0));
        for (const xx of [o.x0, o.x1]) placed(group, new THREE.BoxGeometry(0.05, o.y1 - o.y0, 0.07), mat(C.frame), M, T(xx, (o.y0 + o.y1) / 2, 0));
      } else if (o.kind === "door") {
        for (const xx of [o.x0 + 0.03, o.x1 - 0.03]) placed(group, new THREE.BoxGeometry(0.06, o.y1 - o.y0, t + 0.04), mat(C.door), M, T(xx, (o.y0 + o.y1) / 2, 0));
      }
      report.holes.push({ kind: o.kind, wall: i, width: +(o.x1 - o.x0).toFixed(3), height: +(o.y1 - o.y0).toFixed(3) });
    }
    piece(x, W / 2, -H / 2, H / 2);
    for (const sx of [-W / 2, W / 2]) for (const sy of [-H / 2, H / 2]) corners.push(new THREE.Vector3(sx, sy, 0).applyMatrix4(M));
    report.walls.push({ i, width: +W.toFixed(3), height: +H.toFixed(3), confidence: enumKey(w.confidence) });
  });
  const orphan = holes.filter((h) => !h.used).length;
  if (orphan) report.warnings.push(`${orphan} door/window/opening not matched to a wall`);

  // Floor + ceiling from the wall footprint.
  const box3 = new THREE.Box3().setFromPoints(corners.length ? corners : [new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2.6, 2)]);
  const floorY = box3.min.y, ceilY = box3.max.y;
  const footprint = hull2d(corners.map((p) => [p.x, p.z]));
  const shape = new THREE.Shape(footprint.map(([px, pz]) => new THREE.Vector2(px, -pz)));
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat(C.floor, { roughness: 0.7 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = floorY + 0.002; group.add(floor);
  const ceil = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: C.ceiling, side: THREE.BackSide }));
  ceil.rotation.x = -Math.PI / 2; ceil.position.y = ceilY; group.add(ceil);

  // Objects exactly where the scan put them.
  const objectGroups = [];
  for (const [oi, o] of (room.objects || []).entries()) {
    const cat = enumKey(o.category) || "other";
    const [w, h, d] = dims(o.dimensions);
    if (!(w > 0 && h > 0 && d > 0)) continue;
    const M = toMat4(o.transform);
    const og = new THREE.Group(); og.name = `obj_${oi}`; og.userData = { index: oi, category: cat, w, h, d, matrix: M.clone() };
    group.add(og); objectGroups[oi] = og;
    addObject(og, cat, w, h, d, M);
    const p = new THREE.Vector3().setFromMatrixPosition(M);
    report.objects.push({ category: cat, w: +w.toFixed(3), h: +h.toFixed(3), d: +d.toFixed(3), x: +p.x.toFixed(2), z: +p.z.toFixed(2), confidence: enumKey(o.confidence) });
  }

  const center = box3.getCenter(new THREE.Vector3());
  const light = new THREE.PointLight(0xfff4e6, 3.2, 14, 1.4);
  light.position.set(center.x, ceilY - 0.6, center.z); group.add(light);

  const size = box3.getSize(new THREE.Vector3());
  report.footprint = { x: +size.x.toFixed(2), z: +size.z.toFixed(2), height: +size.y.toFixed(2), areaM2: +polyArea(footprint).toFixed(1) };
  report.sections = (room.sections || []).map((s) => enumKey(s.label));
  return { group, bounds: box3, floorY, ceilY, report, objectGroups };
}

function addObject(group, cat, w, h, d, M) {
  const c = C[cat] ?? C.other;
  const part = (pw, ph, pd, x, y, z, color = c, opts) =>
    placed(group, new THREE.BoxGeometry(pw, ph, pd), mat(color, opts), M, T(x, y, z));
  const bottom = -h / 2;
  switch (cat) {
    case "table":
      part(w, 0.05, d, 0, h / 2 - 0.025, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(0.05, h - 0.05, 0.05, sx * (w / 2 - 0.05), bottom + (h - 0.05) / 2, sz * (d / 2 - 0.05));
      break;
    case "chair":
      part(w, 0.06, d, 0, bottom + 0.45, 0);
      part(w, h - 0.48, 0.05, 0, bottom + 0.48 + (h - 0.48) / 2, -d / 2 + 0.03);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(0.04, 0.42, 0.04, sx * (w / 2 - 0.04), bottom + 0.21, sz * (d / 2 - 0.04));
      break;
    case "television":
      part(w, h, Math.min(d, 0.05), 0, 0, 0, C.television, { roughness: 0.3 });
      break;
    default:
      part(w, h, d, 0, 0, 0);
  }
}

function hull2d(pts) {
  if (pts.length < 3) return [[-2, -2], [2, -2], [2, 2], [-2, 2]];
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const polyArea = (pts) => Math.abs(pts.reduce((s, [x, z], i) => { const [x2, z2] = pts[(i + 1) % pts.length]; return s + x * z2 - x2 * z; }, 0)) / 2;

/** Put a THREE camera exactly where the phone camera was for a scan photo (ARKit pose + intrinsics). */
export function applyArkitPose(camera, frame) {
  const M = toMat4(frame.transform);
  camera.matrixAutoUpdate = false;
  camera.matrix.copy(M);
  camera.matrixWorld.copy(M);
  camera.matrixWorldInverse.copy(M).invert();
  const fy = Number(frame.intrinsics?.[4]) || 1400;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(frame.height / 2 / fy));
  camera.aspect = frame.width / frame.height;
  camera.updateProjectionMatrix();
}
