// Faz 0 shared helpers: paths, spend ledger, budget guard, GLB stats and Draco-safe processing.
// Local benchmark tooling only. Never imported by client/ or server/ runtime code.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const OUT = path.join(ROOT, "output", "faz0_benchmark");
export const LEDGER = path.join(ROOT, "data", "faz0_ledger.jsonl");

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function readJson(p, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(p, data) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

/** Append one line to the crash-safe spend ledger (data/faz0_ledger.jsonl). */
export function ledger(entry) {
  ensureDir(path.dirname(LEDGER));
  fs.appendFileSync(LEDGER, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + "\n");
}

export function readLedger() {
  if (!fs.existsSync(LEDGER)) return [];
  return fs
    .readFileSync(LEDGER, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/**
 * Committed spend for one test, in USD. Every submitted request counts at its estimate
 * until a completed entry with a measured cost replaces it, so a crash mid-run never
 * lets the budget guard under-count.
 */
export function spentUsd(test) {
  const byReq = new Map();
  for (const e of readLedger()) {
    if (e.test !== test || !e.requestId) continue;
    const prev = byReq.get(e.requestId) || {};
    byReq.set(e.requestId, { ...prev, ...e });
  }
  let sum = 0;
  for (const e of byReq.values()) {
    if (e.status === "failed_before_billing") continue;
    sum += Number.isFinite(e.costUsd) ? e.costUsd : Number(e.estUsd) || 0;
  }
  return Number(sum.toFixed(4));
}

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      out._.push(a);
      continue;
    }
    const [k, inline] = a.slice(2).split("=");
    if (inline !== undefined) out[k] = inline;
    else if (argv[i + 1] && !argv[i + 1].startsWith("--")) out[k] = argv[++i];
    else out[k] = true;
  }
  return out;
}

export const csv = (v) => (typeof v === "string" && v ? v.split(",").map((s) => s.trim()).filter(Boolean) : null);

/** Read the GLB JSON chunk only (cheap; no geometry decode). */
export function glbJson(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString("ascii", 0, 4) !== "glTF") throw new Error(`Not a GLB: ${path.basename(file)}`);
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.toString("utf8", 20, 20 + len));
}

export function isDraco(file) {
  const j = glbJson(file);
  return (j.extensionsUsed || []).includes("KHR_draco_mesh_compression");
}

/** Triangle count from accessor metadata (works for Draco and plain GLBs). */
export function triangleCount(file) {
  const j = glbJson(file);
  let tris = 0;
  for (const m of j.meshes || []) {
    for (const p of m.primitives || []) {
      if (p.mode !== undefined && p.mode !== 4) continue;
      const idx = p.indices !== undefined ? j.accessors[p.indices] : null;
      const pos = j.accessors[p.attributes?.POSITION];
      tris += idx ? idx.count / 3 : (pos?.count || 0) / 3;
    }
  }
  return Math.round(tris);
}

export const mb = (file) => Number((fs.statSync(file).size / 1048576).toFixed(2));

async function gltfIO() {
  const { NodeIO } = await import("@gltf-transform/core");
  const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
  const draco3d = (await import("draco3dgltf")).default;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "draco3d.encoder": await draco3d.createEncoderModule(),
  });
}

/** Step 1 of the Draco-safe order: write an uncompressed copy (canonicalizer cannot read Draco). */
export async function decompressGlb(inp, out) {
  const io = await gltfIO();
  const doc = await io.read(inp);
  for (const ext of doc.getRoot().listExtensionsUsed()) {
    if (ext.extensionName === "KHR_draco_mesh_compression" || ext.extensionName === "EXT_meshopt_compression") ext.dispose();
  }
  await io.write(out, doc);
}

/** Step 3: optional simplify to a triangle budget, then Draco-compress for web delivery size. */
export async function optimizeGlb(inp, out, { maxTris = 60000 } = {}) {
  const io = await gltfIO();
  const { weld, simplify, draco } = await import("@gltf-transform/functions");
  const { MeshoptSimplifier } = await import("meshoptimizer");
  const doc = await io.read(inp);
  const tris = triangleCount(inp);
  const ops = [weld()];
  if (tris > maxTris) ops.push(simplify({ simplifier: MeshoptSimplifier, ratio: maxTris / tris, error: 0.001 }));
  ops.push(draco());
  await doc.transform(...ops);
  await io.write(out, doc);
}

/** Step 2: canonicalize (+Y up, floor-grounded, +Z front, exact factory size) with the repo tool. */
export function canonicalize({ inp, out, yawDeg, dims, preview, title }) {
  const args = [
    path.join(ROOT, "tools", "hall_canonicalize_glb.py"),
    "--in", inp,
    "--out", out,
    "--yaw-deg", String(yawDeg),
    "--target-w", String(dims.w),
    "--target-d", String(dims.d),
    "--target-h", String(dims.h),
    "--fit-exact",
  ];
  if (preview) args.push("--preview", preview);
  if (title) args.push("--title", title);
  return execFileSync("python3", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 180000 });
}
