#!/usr/bin/env node
// Faz 0 · Test 2 (part 1): build the 5 photo/render pairs for the Agent 6 visual-critic benchmark. $0.
//
//   node tools/faz0/test2_capture.mjs                       # V1–V5: rotated photo + clean render + defect render
//   node tools/faz0/test2_capture.mjs --patches gemini-2.5-pro   # re-render each defect with that model's patches applied
//
// Uses the real studio (Vite :5180 + API :8791, both bound to 127.0.0.1; started automatically
// if not running) in its matched-camera compare mode: the same ARKit pose + UPRIGHT_ROT as the
// photo, 768×1024 portrait, ?ao=0. The photo is the raw 1920×1440 landscape frame turned +90° CW.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";
import { ROOT, OUT, ensureDir, readJson, writeJson, parseArgs } from "./lib.mjs";

const DIR = path.join(OUT, "test2");
const args = parseArgs(process.argv.slice(2));
const BASE = args.url || "http://localhost:5180"; // Vite binds localhost only (may be ::1)
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// 04_faz0_model_kiyas_protokolu.md §5.2 — 4 injected defects + 1 clean control.
// Deviation from the protocol table: D1 and D4 frames are swapped. f038 shows almost no solid wall
// (glass facade + oak column, both outside the wall-finish set), so a wall tint there is invisible;
// f189 frames the big oak back wall. f038's roll-up banner carries the scale defect instead.
export const PAIRS = [
  { id: "V1", frame: 189, defect: "D1", category: "wall_color", expectOp: "wallTint", note: "Solid interior walls tinted cold blue-grey #6b8294 (protocol: f038; moved to f189, see note)" },
  { id: "V2", frame: 135, defect: "D2", category: "furniture_yaw", expectOp: "objectTransformPatch", note: "One visible audience chair turned 180°" },
  { id: "V3", frame: 176, defect: "D3", category: "lighting_exposure", expectOp: "exposure", note: "toneMappingExposure lowered to 0.50" },
  { id: "V4", frame: 38, defect: "D4", category: "furniture_scale", expectOp: "objectTransformPatch", note: "One visible existing object scaled ×1.45 (protocol: f189; moved to f038, see note)" },
  { id: "V5", frame: 220, defect: null, category: null, expectOp: null, note: "Clean control (no defect)" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function reachable(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return r.ok;
  } catch {
    return false;
  }
}

async function ensureStudio() {
  if (await reachable(BASE)) return null;
  console.log("Starting the local studio on 127.0.0.1 (:8791 API, :5180 Vite)…");
  const child = spawn(process.execPath, [path.join(ROOT, "scripts", "dev.mjs")], {
    cwd: ROOT,
    env: { ...process.env, HOST: "127.0.0.1", PORT: "8791", INSCRIBI_PORT: "5180", FAL_KEY: "", INSCRIBI_NO_KEYCHAIN: "1" },
    stdio: "ignore",
  });
  for (let i = 0; i < 60; i++) {
    if (await reachable(BASE)) return child;
    await sleep(1000);
  }
  child.kill("SIGTERM");
  throw new Error("Studio did not come up on " + BASE + " (is :5180 or :8791 busy?)");
}

// ---- In-page helpers (serialized into the page) -------------------------------------------
function pageSetup() {
  const api = window.__inscribi;
  const st = api.state;
  const vis = (a) => a.group && a.group.visible !== false && !a.hidden;
  window.__faz0 = {
    inventory() {
      const cam = api.perspCam;
      cam.updateMatrixWorld(true);
      const out = [];
      for (const a of st.sceneAssets) {
        if (!vis(a)) continue;
        const p = a.group.getWorldPosition(a.group.position.clone());
        p.y += (a.h || 0.5) * 0.5;
        const dist = p.distanceTo(cam.getWorldPosition(p.clone()));
        const ndc = p.clone().project(cam);
        if (ndc.z < -1 || ndc.z > 1 || Math.abs(ndc.x) > 0.95 || Math.abs(ndc.y) > 0.95) continue;
        out.push({
          id: a.id,
          label: a.label,
          category: a.category,
          kind: a.kind,
          dimsM: { w: +a.w.toFixed(2), d: +a.d.toFixed(2), h: +a.h.toFixed(2) },
          screen: { x: +((ndc.x + 1) * 50).toFixed(1), y: +((1 - ndc.y) * 50).toFixed(1) }, // % of frame
          distM: +dist.toFixed(2),
        });
      }
      out.sort((a, b) => a.distM - b.distM);
      return out;
    },
    wallMeshes() {
      // Same solid-panel set as Room & Light wall finishes (no glass, logo, speakers or props).
      return api.surfaces?.getWallMeshes?.("all") || [];
    },
    floorMesh() {
      return api.scene.getObjectByName("shell_floor_porcelain") || null;
    },
    tint(meshes, hex) {
      const recolor = (mat) => {
        const c = mat.clone();
        c.color?.set(hex);
        return c;
      };
      for (const m of meshes) m.material = Array.isArray(m.material) ? m.material.map(recolor) : recolor(m.material);
      return meshes.length;
    },
    asset(id) {
      return st.sceneAssets.find((a) => a.id === id);
    },
    inject(defect, inv) {
      if (defect === "D1") return { targetId: "all", count: this.tint(this.wallMeshes(), "#6b8294") };
      if (defect === "D3") {
        api.renderer.toneMappingExposure = 0.5;
        return { targetId: "lighting" };
      }
      if (defect === "D2") {
        const t = inv.find((a) => /chair|seat/i.test(`${a.category} ${a.label} ${a.id}`));
        if (!t) return { error: "no visible chair" };
        this.asset(t.id).group.rotation.y += Math.PI;
        return { targetId: t.id, label: t.label };
      }
      if (defect === "D4") {
        const t = inv.find((a) => a.distM < 8) || inv[0];
        if (!t) return { error: "no visible object" };
        this.asset(t.id).group.scale.multiplyScalar(1.45);
        return { targetId: t.id, label: t.label };
      }
      return { targetId: null };
    },
    // Bounded patch applier: only the 5 whitelisted ops, clamped to agent6PatchSecurityBounds.
    applyPatches(patches) {
      const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v)));
      const log = [];
      for (const p of patches || []) {
        try {
          if (p.op === "wallTint" && /^#[0-9a-f]{6}$/i.test(p.albedoHex || "")) {
            log.push({ op: p.op, applied: this.tint(this.wallMeshes(), p.albedoHex) > 0 });
          } else if (p.op === "floorTint" && /^#[0-9a-f]{6}$/i.test(p.albedoHex || "")) {
            const f = this.floorMesh();
            log.push({ op: p.op, applied: f ? this.tint([f], p.albedoHex) > 0 : false });
          } else if (p.op === "exposure") {
            if (p.toneMappingExposure !== undefined) api.renderer.toneMappingExposure = clamp(p.toneMappingExposure, 0.6, 1.4);
            log.push({ op: p.op, applied: p.toneMappingExposure !== undefined });
          } else if (p.op === "objectTransformPatch") {
            const a = this.asset(p.targetId);
            if (!a) {
              log.push({ op: p.op, applied: false, reason: "unknown targetId" });
              continue;
            }
            if ([-180, -90, 0, 90, 180].includes(p.yawDeltaDeg)) a.group.rotation.y += (p.yawDeltaDeg * Math.PI) / 180;
            if (p.scaleMultiplier !== undefined) a.group.scale.multiplyScalar(clamp(p.scaleMultiplier, 0.75, 1.25));
            if (p.offsetX !== undefined) a.group.position.x += clamp(p.offsetX, -0.35, 0.35);
            if (p.offsetZ !== undefined) a.group.position.z += clamp(p.offsetZ, -0.35, 0.35);
            if (p.hide === true) a.group.visible = false;
            log.push({ op: p.op, targetId: p.targetId, applied: true });
          } else {
            log.push({ op: p.op, applied: false, reason: p.op === "openingPatch" ? "openingPatch not supported in the Faz 0 harness" : "rejected" });
          }
        } catch (e) {
          log.push({ op: p.op, applied: false, reason: String(e.message || e) });
        }
      }
      return log;
    },
    async frames(n = 3) {
      for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    },
    render() {
      return api.renderer.domElement.toDataURL("image/png");
    },
    photo() {
      return document.getElementById("comparePhoto").toDataURL("image/jpeg", 0.92);
    },
  };
}

const saveDataUrl = (file, dataUrl) => fs.writeFileSync(file, Buffer.from(dataUrl.split(",")[1], "base64"));

async function openPair(browser, pair) {
  const page = await browser.newPage();
  await page.setViewport({ width: 768, height: 1024, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.log(`  [${pair.id}] pageerror: ${e.message}`));
  await page.goto(`${BASE}/?cam=compare&frame=${pair.frame}&split=2&ao=0&lang=en`, { waitUntil: "networkidle2", timeout: 120000 });
  await page.waitForFunction(() => window.__inscribi?.ready && window.__inscribi.state.sceneAssets.length > 0, { timeout: 120000 });
  await sleep(2500);
  await page.evaluate(pageSetup);
  await page.evaluate(async (f) => {
    await window.__inscribi.applyCompareFrame(f);
    await window.__faz0.frames(4);
  }, pair.frame);
  return page;
}

async function capture(browser, pair) {
  const dir = ensureDir(path.join(DIR, pair.id));
  const page = await openPair(browser, pair);
  const res = await page.evaluate(async (defect) => {
    const f = window.__faz0;
    const inv = f.inventory();
    const photo = f.photo();
    const clean = f.render();
    const exposureBefore = window.__inscribi.renderer.toneMappingExposure;
    const injected = f.inject(defect, inv);
    await f.frames(4);
    return { inv, photo, clean, defectRender: f.render(), injected, exposureBefore, exposureAfter: window.__inscribi.renderer.toneMappingExposure };
  }, pair.defect);
  saveDataUrl(path.join(dir, "photo_upright.jpg"), res.photo);
  saveDataUrl(path.join(dir, "render_clean.png"), res.clean);
  saveDataUrl(path.join(dir, "render_defect.png"), res.defectRender);
  const meta = {
    ...pair,
    frameFile: `frames/f${String(pair.frame).padStart(3, "0")}.jpg`,
    viewport: "768x1024",
    groundTruth: pair.defect ? { defect: pair.defect, category: pair.category, expectOp: pair.expectOp, ...res.injected } : { defect: null },
    exposure: { before: res.exposureBefore, after: res.exposureAfter },
    inventory: res.inv,
  };
  writeJson(path.join(dir, "pair.json"), meta);
  await page.close();
  console.log(`  ✓ ${pair.id} f${pair.frame} ${pair.defect || "clean"} → ${JSON.stringify(res.injected)} · ${res.inv.length} visible assets`);
}

async function renderPatched(browser, pair, model) {
  const dir = path.join(DIR, pair.id);
  const resFile = path.join(DIR, "gemini", `${model}.json`);
  const all = readJson(resFile);
  const out = all?.pairs?.[pair.id]?.response;
  if (!out) {
    console.log(`  – ${pair.id}: no ${model} response`);
    return;
  }
  const meta = readJson(path.join(dir, "pair.json"));
  const page = await openPair(browser, pair);
  const r = await page.evaluate(async (defect, targetId, patches) => {
    const f = window.__faz0;
    const inv = f.inventory();
    // Re-inject the exact same defect on the same target, then apply the model's patches.
    if (defect === "D2" || defect === "D4") {
      const a = f.asset(targetId);
      if (defect === "D2") a.group.rotation.y += Math.PI;
      else a.group.scale.multiplyScalar(1.45);
    } else f.inject(defect, inv);
    const log = f.applyPatches(patches);
    await f.frames(4);
    return { img: f.render(), log };
  }, pair.defect, meta.groundTruth.targetId, out.patches || []);
  const safe = model.replace(/[^a-z0-9.-]/gi, "_");
  saveDataUrl(path.join(dir, `render_patched_${safe}.png`), r.img);
  all.pairs[pair.id].patchLog = r.log;
  all.pairs[pair.id].patchedRender = path.relative(OUT, path.join(dir, `render_patched_${safe}.png`));
  writeJson(resFile, all);
  await page.close();
  console.log(`  ✓ ${pair.id} patched with ${model}: ${r.log.map((l) => `${l.op}${l.applied ? "✓" : "✗"}`).join(" ")}`);
}

async function main() {
  ensureDir(DIR);
  const child = await ensureStudio();
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: "new",
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars"],
  });
  try {
    const only = args.only ? String(args.only).split(",") : null;
    for (const pair of PAIRS) {
      if (only && !only.includes(pair.id)) continue;
      if (args.patches) await renderPatched(browser, pair, String(args.patches));
      else await capture(browser, pair);
    }
  } finally {
    await browser.close();
    child?.kill("SIGTERM");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
