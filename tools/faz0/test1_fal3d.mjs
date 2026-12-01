#!/usr/bin/env node
// Faz 0 · Test 1: image-to-3D model comparison on 3 object types (fal.ai, hard cap $15).
//
//   node tools/faz0/test1_fal3d.mjs                 # dry run: plan + cost estimate, $0
//   node tools/faz0/test1_fal3d.mjs --check         # verify endpoints + input fields via public OpenAPI, $0
//   node tools/faz0/test1_fal3d.mjs --live --budget 15 [--models hunyuan36,rodin25] [--objects A,B]
//   node tools/faz0/test1_fal3d.mjs --reprocess [--yaw tripo_h31=-45,meshy_t25=180]   # re-canonicalize, $0
//
// Every request id is written to data/faz0_ledger.jsonl the moment it is submitted.
// Outputs (heavy GLB/PNG) go to output/faz0_benchmark/test1/ and are git-ignored.
import fs from "node:fs";
import path from "node:path";
import { runQueue, upload, download, redact, resolveKey } from "../../server/fal.mjs";
import {
  ROOT, OUT, ensureDir, readJson, writeJson, ledger, spentUsd, parseArgs, csv,
  isDraco, triangleCount, mb, decompressGlb, optimizeGlb, canonicalize,
} from "./lib.mjs";

const TEST = "test1";
const HARD_CAP_USD = 15;
const DIR = path.join(OUT, "test1");

// Slots from 04_faz0_model_kiyas_protokolu.md §4.1 (Obj-D needs a flux isolation step; not in this run).
const OBJECTS = {
  A: { sku: "mudo_march_sofa", label: "Obj-A · Mudo March (yumuşak kadife koltuk)" },
  B: { sku: "tepehome_carmen_table", label: "Obj-B · Tepe Home Carmen (taş tablalı masa)" },
  C: { sku: "kelebek_tune_armchair", label: "Obj-C · Kelebek Tune (ince metal ayaklı berjer)" },
};

// Endpoint ids and input fields verified against fal's public OpenAPI on 2026-12-01.
// estUsd is a conservative per-call estimate used by the budget guard before each submit.
// yawDeg is the canonical front-facing correction; null = not measured yet (use --yaw after a look).
const MODELS = {
  idol_ref: {
    label: "speridlabs/idol/max (referans)",
    endpoint: null, // existing catalog GLB, already canonical; $0
    estUsd: 0,
    yawDeg: -90,
  },
  hunyuan36: {
    label: "hunyuan-3d/v3.6",
    endpoint: "hunyuan-3d/v3.6/image-to-3d", // no fal-ai/ prefix (404 with it)
    estUsd: 1.4,
    yawDeg: null,
    payload: (url) => ({ image_url: url, face_count: 80000, enable_pbr: true, bake_lighting: false, texture_resolution: "2k" }),
    glb: (d) => d.model_glb?.url,
  },
  tripo_h31: {
    label: "tripo3d/h3.1",
    endpoint: "tripo3d/h3.1/image-to-3d", // tripo3d/p2 does not exist on fal (404)
    estUsd: 1.3,
    yawDeg: null,
    payload: (url) => ({ image_url: url, pbr: true, texture: true, texture_quality: "detailed", geometry_quality: "detailed", face_limit: 80000 }),
    glb: (d) => d.model_mesh?.url || d.model_urls?.pbr_model?.url || d.model_urls?.base_model?.url,
  },
  meshy_t25: {
    label: "meshy/t2.5",
    endpoint: "meshy/t2.5/image-to-3d", // meshy/v7.1 does not exist on fal (404)
    estUsd: 1.2,
    yawDeg: null,
    payload: (url) => ({ image_url: url, enable_pbr: true, should_texture: true, target_polycount: 60000 }),
    glb: (d) => d.model_glb?.url || d.model_urls?.glb?.url,
  },
  rodin25: {
    label: "hyper3d/rodin/v2.5",
    endpoint: "fal-ai/hyper3d/rodin/v2.5",
    estUsd: 0.4,
    yawDeg: null,
    payload: (url) => ({ image_urls: [url], material: "PBR", texture_delight: true, geometry_file_format: "glb", quality_mesh_option: "50K Triangle" }),
    glb: (d) => d.model_mesh?.url,
  },
};

const args = parseArgs(process.argv.slice(2));
const pickModels = csv(args.models) || Object.keys(MODELS);
const pickObjects = csv(args.objects) || Object.keys(OBJECTS);
for (const m of pickModels) if (!MODELS[m]) throw new Error(`Unknown model "${m}". Known: ${Object.keys(MODELS).join(", ")}`);
for (const o of pickObjects) if (!OBJECTS[o]) throw new Error(`Unknown object "${o}". Known: ${Object.keys(OBJECTS).join(", ")}`);

const yawOverrides = Object.fromEntries((csv(args.yaw) || []).map((kv) => {
  const [k, v] = kv.split("=");
  return [k, Number(v)];
}));
const yawFor = (m) => (Number.isFinite(yawOverrides[m]) ? yawOverrides[m] : MODELS[m].yawDeg ?? 0);

const catalog = readJson(path.join(ROOT, "data", "catalog", "catalog.json"));
const items = Array.isArray(catalog) ? catalog : catalog.items || catalog.products || catalog.catalog || [];
const dimsOf = (sku) => {
  const it = items.find((x) => x.id === sku);
  if (!it?.dimensions_m) throw new Error(`No dimensions_m for ${sku} in catalog.json`);
  return it.dimensions_m;
};

const RESULTS = path.join(DIR, "results.json");
const results = readJson(RESULTS, {});
const saveResult = (o, m, patch) => {
  results[o] ??= {};
  results[o][m] = { ...(results[o][m] || {}), ...patch };
  writeJson(RESULTS, results);
};

const cellDir = (o, m) => ensureDir(path.join(DIR, o, m));
const paidCells = () => pickObjects.flatMap((o) => pickModels.filter((m) => MODELS[m].endpoint).map((m) => ({ o, m })));

async function processGlb(o, m, rawPath) {
  const dir = cellDir(o, m);
  const dims = dimsOf(OBJECTS[o].sku);
  let src = rawPath;
  const draco = isDraco(rawPath);
  if (draco) {
    src = path.join(dir, "raw_uncomp.glb");
    await decompressGlb(rawPath, src);
  }
  const canon = path.join(dir, "canon.glb");
  const yawDeg = yawFor(m);
  canonicalize({ inp: src, out: canon, yawDeg, dims, preview: path.join(dir, "preview4.png"), title: `${MODELS[m].label} · ${o}` });
  const opt = path.join(dir, "web_draco.glb");
  await optimizeGlb(canon, opt, { maxTris: 60000 });
  saveResult(o, m, {
    rawDraco: draco,
    rawMb: mb(rawPath),
    rawTris: triangleCount(rawPath),
    canonMb: mb(canon),
    webMb: mb(opt),
    webTris: triangleCount(opt),
    yawDeg,
    yawMeasured: Number.isFinite(yawOverrides[m]) || MODELS[m].yawDeg !== null,
    canon: path.relative(OUT, canon),
    web: path.relative(OUT, opt),
    preview: path.relative(OUT, path.join(dir, "preview4.png")),
  });
}

async function addReference(o) {
  const sku = OBJECTS[o].sku;
  const dir = cellDir(o, "idol_ref");
  const src = path.join(ROOT, "data", "catalog", "models", `${sku}.glb`);
  const canon = path.join(dir, "canon.glb");
  fs.copyFileSync(src, canon); // catalog GLBs are already canonical (+Z front, exact size)
  const opt = path.join(dir, "web_draco.glb");
  await optimizeGlb(canon, opt, { maxTris: 60000 });
  saveResult(o, "idol_ref", {
    status: "reference",
    costUsd: 0,
    seconds: null,
    rawMb: mb(canon),
    rawTris: triangleCount(canon),
    canonMb: mb(canon),
    webMb: mb(opt),
    webTris: triangleCount(opt),
    yawDeg: -90,
    yawMeasured: true,
    canon: path.relative(OUT, canon),
    web: path.relative(OUT, opt),
    note: "Hackathon catalog GLB (speridlabs/idol/max, $0.30 already paid); not regenerated.",
  });
}

async function uploadOnce(o) {
  const cache = path.join(DIR, "uploads.json");
  const map = readJson(cache, {});
  if (map[o]) return map[o];
  const img = path.join(ROOT, "data", "catalog", "images", `${OBJECTS[o].sku}.jpg`);
  map[o] = await upload(img, "image/jpeg"); // fal storage upload is free
  writeJson(cache, map);
  return map[o];
}

async function runCell(o, m, budget, reserved) {
  const model = MODELS[m];
  const committed = spentUsd(TEST) + reserved.usd;
  if (committed + model.estUsd > budget) {
    console.log(`  ✋ ${o}/${m}: skipped, would exceed $${budget} (committed $${committed.toFixed(2)} + est $${model.estUsd})`);
    saveResult(o, m, { status: "skipped_budget" });
    return;
  }
  reserved.usd += model.estUsd;
  const url = await uploadOnce(o);
  const t0 = Date.now();
  let requestId = null;
  try {
    const res = await runQueue(model.endpoint, model.payload(url), {
      timeoutMs: 900000,
      onSubmit: (id) => {
        requestId = id;
        ledger({ test: TEST, obj: o, model: m, endpoint: model.endpoint, requestId: id, estUsd: model.estUsd, status: "submitted" });
        reserved.usd -= model.estUsd; // now counted by the ledger instead

        console.log(`  → ${o}/${m} submitted (${id})`);
      },
    });
    const glbUrl = model.glb(res.data);
    if (!glbUrl) throw new Error(`No GLB url in output keys: ${Object.keys(res.data).join(", ")}`);
    const raw = path.join(cellDir(o, m), "raw.glb");
    await download(glbUrl, raw);
    ledger({ test: TEST, obj: o, model: m, requestId: res.requestId, status: "completed", seconds: res.seconds, billableUnits: res.billableUnits, estUsd: model.estUsd });
    saveResult(o, m, { status: "ok", requestId: res.requestId, seconds: res.seconds, billableUnits: res.billableUnits, costUsd: model.estUsd, costIsEstimate: true, glbUrl });
    await processGlb(o, m, raw);
    console.log(`  ✓ ${o}/${m} ${res.seconds}s`);
  } catch (err) {
    const msg = redact(err.message);
    ledger({ test: TEST, obj: o, model: m, requestId: requestId || `nosubmit_${Date.now()}`, status: requestId ? "failed" : "failed_before_billing", estUsd: model.estUsd, error: msg.slice(0, 300) });
    saveResult(o, m, { status: "failed", requestId, error: msg.slice(0, 300), seconds: Number(((Date.now() - t0) / 1000).toFixed(1)) });
    if (!requestId) reserved.usd -= model.estUsd;
    console.log(`  ✗ ${o}/${m}: ${msg.slice(0, 160)}`);
  }
}

async function check() {
  console.log("Endpoint check via public OpenAPI ($0):");
  for (const [m, model] of Object.entries(MODELS)) {
    if (!model.endpoint) continue;
    const r = await fetch(`https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=${encodeURIComponent(model.endpoint)}`);
    if (!r.ok) {
      console.log(`  ✗ ${m}: ${model.endpoint} → HTTP ${r.status}`);
      continue;
    }
    const spec = await r.json();
    const input = Object.entries(spec.components?.schemas || {}).find(([k]) => k.endsWith("Input"))?.[1];
    const known = new Set(Object.keys(input?.properties || {}));
    const sent = Object.keys(model.payload("https://example.invalid/x.jpg"));
    const unknown = sent.filter((k) => !known.has(k));
    console.log(`  ${unknown.length ? "⚠" : "✓"} ${m}: ${model.endpoint}${unknown.length ? ` · unknown fields: ${unknown.join(", ")}` : " · all input fields valid"}`);
  }
}

function plan(budget) {
  const cells = paidCells();
  const est = cells.reduce((s, c) => s + MODELS[c.m].estUsd, 0);
  const spent = spentUsd(TEST);
  console.log(`Test 1 plan · objects ${pickObjects.join(",")} · models ${pickModels.join(",")}`);
  for (const o of pickObjects) {
    console.log(`  ${OBJECTS[o].label} (${OBJECTS[o].sku}, ${JSON.stringify(dimsOf(OBJECTS[o].sku))})`);
    for (const m of pickModels) console.log(`    ${MODELS[m].endpoint ? "$" + MODELS[m].estUsd.toFixed(2) : "$0.00"}  ${MODELS[m].label}`);
  }
  console.log(`Paid calls: ${cells.length} · estimate $${est.toFixed(2)} · already spent (ledger) $${spent.toFixed(2)} · budget $${budget}`);
  return { cells, est, spent };
}

async function main() {
  const budget = Math.min(Number(args.budget) || HARD_CAP_USD, HARD_CAP_USD);
  if (args.check) return check();

  if (args.reprocess) {
    for (const o of pickObjects) {
      if (pickModels.includes("idol_ref")) await addReference(o);
      for (const m of pickModels) {
        const raw = path.join(DIR, o, m, "raw.glb");
        if (MODELS[m].endpoint && fs.existsSync(raw)) {
          await processGlb(o, m, raw);
          console.log(`  ↻ ${o}/${m} yaw ${yawFor(m)}°`);
        }
      }
    }
    return;
  }

  const { cells, est, spent } = plan(budget);
  if (!args.live) {
    console.log("\nDry run only. Add --live --budget <usd> to spend (hard cap $15).");
    return;
  }
  if (!resolveKey()) throw new Error("FAL_KEY not found (env or macOS Keychain service 'fal').");
  if (spent + est > budget) throw new Error(`Plan $${est.toFixed(2)} + spent $${spent.toFixed(2)} exceeds budget $${budget}. Narrow --models/--objects.`);

  ensureDir(DIR);
  for (const o of pickObjects) if (pickModels.includes("idol_ref")) await addReference(o);

  const reserved = { usd: 0 };
  const queue = [...cells];
  const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
    while (queue.length) {
      const { o, m } = queue.shift();
      await runCell(o, m, budget, reserved);
    }
  });
  await Promise.all(workers);
  console.log(`Done. Test 1 committed spend (ledger): $${spentUsd(TEST).toFixed(2)} / $${budget}`);
}

main().catch((e) => {
  console.error(redact(e.message));
  process.exit(1);
});
