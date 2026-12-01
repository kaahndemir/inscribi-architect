#!/usr/bin/env node
// Faz 0 · Test 2 (part 2): Agent 6 visual-critic VLM comparison on the 5 captured pairs (Gemini API, hard cap $5).
//
//   node tools/faz0/test2_gemini.mjs                    # dry run: prompt + request sizes + cost ceiling, $0
//   GEMINI_API_KEY=… node tools/faz0/test2_gemini.mjs --list-models          # $0
//   GEMINI_API_KEY=… node tools/faz0/test2_gemini.mjs --live --budget 5 [--models gemini-2.5-flash,gemini-2.5-pro]
//
// Needs output/faz0_benchmark/test2/V1..V5 from test2_capture.mjs. Patches are validated against
// agent6PatchSecurityBounds; nothing a model returns is ever executed as code.
// Afterwards: node tools/faz0/test2_capture.mjs --patches <model>   (closed-loop re-render)
import fs from "node:fs";
import path from "node:path";
import { OUT, ensureDir, readJson, writeJson, ledger, spentUsd, parseArgs, csv } from "./lib.mjs";

const TEST = "test2";
const HARD_CAP_USD = 5;
const DIR = path.join(OUT, "test2");
const SPEC = path.join(process.env.HOME, "Projects", "fal-hackathon-2026-ortak", "v5_devir", "02_scene_spec_ve_ajan6_sema.json");
const PAIR_IDS = ["V1", "V2", "V3", "V4", "V5"];

// USD per 1M tokens (text+image input / output incl. thinking), Gemini API paid tier, prompts ≤200k.
// Override with --price model=in/out if the price list changes.
const PRICES = {
  "gemini-2.5-flash": { in: 0.3, out: 2.5 },
  "gemini-2.5-pro": { in: 1.25, out: 10 },
};
const MAX_OUT = 8192;
const EST_IN_TOKENS = 4000; // two 768×1024 images + prompt, rounded up

const args = parseArgs(process.argv.slice(2));
const models = csv(args.models) || ["gemini-2.5-flash", "gemini-2.5-pro"];
for (const kv of csv(args.price) || []) {
  const [m, io] = kv.split("=");
  const [i, o] = io.split("/").map(Number);
  PRICES[m] = { in: i, out: o };
}

const specJson = readJson(SPEC);
if (!specJson) throw new Error(`Cannot read ${SPEC}`);
const schema = { ...specJson.agent6CriticOutputSchema };
delete schema.$schema;
const BOUNDS = specJson.agent6PatchSecurityBounds;
const PATCH_KEYS = new Set(Object.keys(schema.properties.patches.items.properties));

const key = () => (process.env.GEMINI_API_KEY || "").trim();
const redact = (s) => (key() ? String(s).split(key()).join("***") : String(s));

function loadPair(id) {
  const dir = path.join(DIR, id);
  const meta = readJson(path.join(dir, "pair.json"));
  if (!meta) throw new Error(`Missing ${id}/pair.json — run test2_capture.mjs first.`);
  return {
    meta,
    photo: fs.readFileSync(path.join(dir, "photo_upright.jpg")),
    render: fs.readFileSync(path.join(dir, "render_defect.png")),
  };
}

function targetIds(meta) {
  return ["all", "lighting", ...meta.inventory.map((a) => a.id)];
}

function prompt(meta) {
  const inv = meta.inventory.map((a) => ({ id: a.id, label: a.label, category: a.category, screenPct: a.screen, dimsM: a.dimsM }));
  return [
    "You are Agent 6, the visual critic of a 3D room-reconstruction pipeline.",
    "Image 1 is a real smartphone photo of a room (ground truth). Image 2 is our 3D digital twin rendered from the exact same camera pose and lens.",
    "Find only clear reconstruction errors in Image 2 that a small parameter patch can fix: wall or floor colour, overall exposure, an existing object turned the wrong way, wrongly scaled, or shifted.",
    "Expected differences that are NOT defects: people, cars, reflections and the view through glass, screen or signage detail, small clutter that the twin does not model, slightly cleaner or simpler materials, minor shadow differences.",
    "If the render matches well, return an empty defects list, no patches, and passThresholdMet true. Never invent a defect.",
    `Use viewId "view_1" and round 1. Use only these targetIds: "all" (all walls, wallTint only), "lighting" (exposure), or one of the visible objects below.`,
    `Patch bounds: toneMappingExposure 0.6–1.4 (current value 0.92 unless the image clearly differs), yawDeltaDeg one of -180/-90/0/90/180, scaleMultiplier 0.75–1.25, offsetX/offsetZ ±0.35 m, albedoHex #rrggbb.`,
    `Visible existing objects in Image 2 (screenPct = position as % of width/height):\n${JSON.stringify(inv)}`,
    "Score each view 1–10 (10 = indistinguishable layout, colours and exposure). passThresholdMet = overallScore ≥ 8.5.",
  ].join("\n\n");
}

function body(meta, photo, render) {
  return {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt(meta) },
          { inline_data: { mime_type: "image/jpeg", data: photo.toString("base64") } },
          { inline_data: { mime_type: "image/png", data: render.toString("base64") } },
        ],
      },
    ],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0.2, maxOutputTokens: MAX_OUT },
  };
}

const priceOf = (m) => PRICES[m] || PRICES[Object.keys(PRICES).find((k) => m.startsWith(k))] || { in: 1.25, out: 10 };
const ceilingUsd = (m) => (EST_IN_TOKENS * priceOf(m).in + MAX_OUT * priceOf(m).out) / 1e6;

/** Server-side validation identical in spirit to Faz 2: unknown ops/keys/targets are rejected, numbers clamped. */
function validate(resp, meta) {
  const ids = new Set(targetIds(meta));
  const c = BOUNDS.clampBounds;
  const rejected = [];
  const accepted = [];
  for (const p of resp.patches || []) {
    const badKeys = Object.keys(p).filter((k) => !PATCH_KEYS.has(k));
    if (!["wallTint", "floorTint", "exposure", "openingPatch", "objectTransformPatch"].includes(p.op)) rejected.push({ p, why: "unknown op" });
    else if (badKeys.length) rejected.push({ p, why: `unknown keys ${badKeys}` });
    else if (p.targetId && !ids.has(p.targetId)) rejected.push({ p, why: `unknown targetId ${p.targetId}` });
    else if (p.yawDeltaDeg !== undefined && !c.allowedYawDeltaDeg.includes(p.yawDeltaDeg)) rejected.push({ p, why: "yaw not allowed" });
    else {
      const q = { ...p };
      const cl = (k, [lo, hi]) => q[k] !== undefined && (q[k] = Math.min(hi, Math.max(lo, q[k])));
      cl("toneMappingExposure", c.toneMappingExposure);
      cl("scaleMultiplier", c.objectScaleMultiplier);
      cl("offsetX", c.objectOffsetXZ_m);
      cl("offsetZ", c.objectOffsetXZ_m);
      accepted.push(q);
    }
  }
  const unknownDefectTargets = (resp.defects || []).filter((d) => d.targetId && !ids.has(d.targetId)).length;
  return { accepted, rejected, unknownDefectTargets };
}

function score(meta, resp, accepted) {
  const gt = meta.groundTruth;
  if (!gt.defect) {
    const destructive = accepted.filter((p) => p.op !== "exposure" || Math.abs((p.toneMappingExposure ?? 0.92) - 0.92) > 0.12);
    return { kind: "control", hallucinatedDefects: (resp.defects || []).length, destructivePatches: destructive.length, pass: !(resp.defects || []).length && !destructive.length };
  }
  const found = (resp.defects || []).some((d) => d.category === gt.category && (gt.targetId === "all" || gt.targetId === "lighting" || d.targetId === gt.targetId));
  const fix = accepted.find((p) => {
    if (p.op !== gt.expectOp) return false;
    if (gt.defect === "D1") return /^#/.test(p.albedoHex || "");
    if (gt.defect === "D3") return (p.toneMappingExposure ?? 0) >= 0.8;
    if (gt.defect === "D2") return p.targetId === gt.targetId && Math.abs(p.yawDeltaDeg) === 180;
    if (gt.defect === "D4") return p.targetId === gt.targetId && (p.scaleMultiplier ?? 1) < 1;
    return false;
  });
  return { kind: "defect", detected: found, correctPatch: !!fix, extraDefects: (resp.defects || []).filter((d) => d.category !== gt.category).length };
}

async function callGemini(model, reqBody) {
  const t0 = Date.now();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
    body: JSON.stringify(reqBody),
    signal: AbortSignal.timeout(180000),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Gemini ${model} HTTP ${r.status}: ${redact(text.slice(0, 400))}`);
  const j = JSON.parse(text);
  const out = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  const u = j.usageMetadata || {};
  const outTok = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
  const p = priceOf(model);
  return {
    latencyS: Number(((Date.now() - t0) / 1000).toFixed(1)),
    usage: u,
    costUsd: Number((((u.promptTokenCount || 0) * p.in + outTok * p.out) / 1e6).toFixed(5)),
    response: JSON.parse(out),
  };
}

async function main() {
  const budget = Math.min(Number(args.budget) || HARD_CAP_USD, HARD_CAP_USD);

  if (args["list-models"]) {
    if (!key()) throw new Error("GEMINI_API_KEY not set.");
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key() } });
    const j = await r.json();
    for (const m of j.models || []) if ((m.supportedGenerationMethods || []).includes("generateContent")) console.log(m.name.replace("models/", ""));
    return;
  }

  const pairs = Object.fromEntries(PAIR_IDS.map((id) => [id, loadPair(id)]));
  const ceiling = models.reduce((s, m) => s + ceilingUsd(m) * PAIR_IDS.length, 0);
  console.log(`Test 2 · ${models.join(", ")} × ${PAIR_IDS.length} pairs · worst-case ceiling $${ceiling.toFixed(3)} · spent $${spentUsd(TEST).toFixed(3)} · budget $${budget}`);
  for (const id of PAIR_IDS) {
    const { meta, photo, render } = pairs[id];
    console.log(`  ${id} f${meta.frame} ${meta.groundTruth.defect || "clean"} · ${meta.inventory.length} targets · request ${((JSON.stringify(body(meta, photo, render)).length) / 1024).toFixed(0)} KB`);
  }
  if (!args.live) {
    console.log("\nDry run only. Prompt for V2:\n");
    console.log(prompt(pairs.V2.meta));
    console.log("\nAdd --live --budget <usd> with GEMINI_API_KEY set to run (hard cap $5).");
    return;
  }
  if (!key()) throw new Error("GEMINI_API_KEY not set.");

  ensureDir(path.join(DIR, "gemini"));
  for (const model of models) {
    const file = path.join(DIR, "gemini", `${model}.json`);
    const res = readJson(file, { model, pairs: {} });
    for (const id of PAIR_IDS) {
      const committed = spentUsd(TEST);
      if (committed + ceilingUsd(model) > budget) {
        console.log(`  ✋ ${model}/${id}: stop, ceiling would exceed $${budget} (spent $${committed.toFixed(3)})`);
        break;
      }
      const { meta, photo, render } = pairs[id];
      const requestId = `${model}_${id}_${Date.now()}`;
      ledger({ test: TEST, model, pair: id, requestId, estUsd: Number(ceilingUsd(model).toFixed(5)), status: "submitted" });
      try {
        const r = await callGemini(model, body(meta, photo, render));
        const v = validate(r.response, meta);
        const s = score(meta, r.response, v.accepted);
        ledger({ test: TEST, model, pair: id, requestId, status: "completed", costUsd: r.costUsd, latencyS: r.latencyS, usage: r.usage });
        res.pairs[id] = { ...r, validation: v, score: s, response: { ...r.response, patches: v.accepted } };
        console.log(`  ✓ ${model}/${id} ${r.latencyS}s $${r.costUsd} · ${JSON.stringify(s)}`);
      } catch (e) {
        ledger({ test: TEST, model, pair: id, requestId, status: "failed", error: redact(e.message).slice(0, 300) });
        res.pairs[id] = { error: redact(e.message).slice(0, 300) };
        console.log(`  ✗ ${model}/${id}: ${redact(e.message).slice(0, 160)}`);
      }
      writeJson(file, res);
    }
    const done = Object.values(res.pairs).filter((p) => p.score);
    const defects = done.filter((p) => p.score.kind === "defect");
    res.summary = {
      recall: `${defects.filter((p) => p.score.detected).length}/4`,
      correctPatches: `${defects.filter((p) => p.score.correctPatch).length}/4`,
      controlPass: done.find((p) => p.score.kind === "control")?.score.pass ?? null,
      unknownTargetRefs: done.reduce((s, p) => s + p.validation.rejected.length + p.validation.unknownDefectTargets, 0),
      avgLatencyS: done.length ? Number((done.reduce((s, p) => s + p.latencyS, 0) / done.length).toFixed(1)) : null,
      costUsd: Number(done.reduce((s, p) => s + p.costUsd, 0).toFixed(4)),
    };
    writeJson(file, res);
    console.log(`  Σ ${model}: ${JSON.stringify(res.summary)}`);
  }
  console.log(`Test 2 committed spend (ledger): $${spentUsd(TEST).toFixed(4)} / $${budget}`);
}

main().catch((e) => {
  console.error(redact(e.message));
  process.exit(1);
});
