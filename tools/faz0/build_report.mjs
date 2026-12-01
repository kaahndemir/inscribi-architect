#!/usr/bin/env node
// Builds output/faz0_benchmark/index.html (Kaan's eye-approval page) from Test 1 + Test 2 results. $0.
//   node tools/faz0/build_report.mjs && node tools/faz0/serve.mjs
// Optional: output/faz0_benchmark/decision.json { FAL_3D_MODEL, FAL_3D_CANONICAL_YAW_DEG, GEMINI_CRITIC_MODEL, note }
import fs from "node:fs";
import path from "node:path";
import { OUT, readJson, readLedger, spentUsd } from "./lib.mjs";

const T1 = readJson(path.join(OUT, "test1", "results.json"), {});
const PAIR_IDS = ["V1", "V2", "V3", "V4", "V5"];
const pairs = PAIR_IDS.map((id) => ({ id, ...(readJson(path.join(OUT, "test2", id, "pair.json"), {}) || {}) })).filter((p) => p.frame);
const geminiDir = path.join(OUT, "test2", "gemini");
const gemini = fs.existsSync(geminiDir)
  ? fs.readdirSync(geminiDir).filter((f) => f.endsWith(".json")).map((f) => readJson(path.join(geminiDir, f)))
  : [];
const decision = readJson(path.join(OUT, "decision.json"), null);
const ledgerRows = readLedger().length;

const data = {
  built: new Date().toISOString(),
  objects: {
    A: { label: "Obj-A · Mudo March", sub: "yumuşak kadife koltuk", photo: "mudo_march_sofa" },
    B: { label: "Obj-B · Tepe Home Carmen", sub: "taş tablalı masa", photo: "tepehome_carmen_table" },
    C: { label: "Obj-C · Kelebek Tune", sub: "ince metal ayaklı berjer", photo: "kelebek_tune_armchair" },
  },
  models: [
    ["idol_ref", "idol/max (ref)"],
    ["hunyuan36", "hunyuan-3d v3.6"],
    ["tripo_h31", "tripo3d h3.1"],
    ["meshy_t25", "meshy t2.5"],
    ["rodin25", "rodin v2.5"],
  ],
  t1: T1,
  pairs: pairs.map((p) => ({ id: p.id, frame: p.frame, defect: p.groundTruth?.defect, note: p.note, target: p.groundTruth?.targetId, targetLabel: p.groundTruth?.label })),
  gemini: gemini.map((g) => ({
    model: g.model,
    summary: g.summary || null,
    pairs: Object.fromEntries(Object.entries(g.pairs || {}).map(([k, v]) => [k, {
      score: v.score, latencyS: v.latencyS, costUsd: v.costUsd, patchedRender: v.patchedRender, error: v.error,
      overall: v.response?.overallScore, defects: v.response?.defects, patches: v.response?.patches, rejected: v.validation?.rejected?.length || 0,
    }])),
  })),
  spend: { fal: spentUsd("test1"), gemini: spentUsd("test2"), ledgerRows },
  decision,
};

// Catalog photos are copied next to the page so it stays self-contained.
const photoDir = path.join(OUT, "photos");
fs.mkdirSync(photoDir, { recursive: true });
for (const o of Object.values(data.objects)) {
  const src = path.join(OUT, "..", "..", "data", "catalog", "images", `${o.photo}.jpg`);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(photoDir, `${o.photo}.jpg`));
}

const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Faz 0 Model Kıyası</title>
<style>
:root { --paper:#f6f3ee; --ink:#1d1b18; --accent:#b5532c; --soft:#6f675d; --line:#e3ddd3; --card:#fffdf9; --ok:#2f6b3f; --bad:#a3352a; }
* { box-sizing:border-box; }
body { margin:0; background:var(--paper); color:var(--ink); font:15px/1.45 -apple-system, "Segoe UI", Inter, sans-serif; }
main { max-width:1500px; margin:0 auto; padding:28px 16px 64px; }
h1 { font-size:28px; margin:0 0 4px; letter-spacing:-0.01em; }
h2 { font-size:20px; margin:40px 0 6px; }
p.lead { color:var(--soft); margin:0 0 20px; max-width:900px; }
.small { font-size:12.5px; color:var(--soft); }
.kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:10px; margin:18px 0; }
.kpi { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px 14px; }
.kpi b { display:block; font-size:12px; color:var(--soft); font-weight:600; text-transform:uppercase; letter-spacing:.04em; }
.kpi span { font-size:17px; font-weight:650; font-family: ui-monospace, Menlo, monospace; }
.kpi.pending span { color:var(--accent); font-family:inherit; font-size:15px; }
.scroll { overflow-x:auto; }
table.grid { border-collapse:separate; border-spacing:8px; min-width:1180px; }
table.grid th { text-align:left; font-size:13px; padding:0 4px; vertical-align:bottom; }
table.grid td { vertical-align:top; background:var(--card); border:1px solid var(--line); border-radius:10px; padding:8px; width:220px; }
td.rowhead { background:transparent !important; border:none !important; width:140px !important; font-weight:650; }
.views { display:grid; grid-template-columns:1fr 1fr; gap:4px; }
.views canvas, .photo img { width:100%; aspect-ratio:1; display:block; border-radius:6px; background:#ece7df; }
.photo img { object-fit:contain; background:#fff; }
.stats { font: 12px/1.4 ui-monospace, Menlo, monospace; margin-top:6px; color:var(--ink); }
.stats .warn { color:var(--accent); }
.empty { aspect-ratio:1; display:grid; place-items:center; color:var(--soft); font-size:13px; text-align:center; border:1px dashed var(--line); border-radius:6px; padding:10px; }
button.spin { margin-top:6px; width:100%; border:1px solid var(--line); background:#fff; border-radius:7px; padding:5px; font:inherit; font-size:12.5px; cursor:pointer; color:var(--ink); }
button.spin:hover { border-color:var(--accent); color:var(--accent); }
.strip { display:grid; grid-template-columns:150px repeat(auto-fill,minmax(170px,230px)); gap:10px; align-items:start; background:var(--card); border:1px solid var(--line); border-radius:12px; padding:12px; margin:10px 0; }
.strip img { width:100%; border-radius:6px; display:block; }
.strip figure { margin:0; }
.strip figcaption { font-size:12px; color:var(--soft); margin-top:3px; }
.tag { display:inline-block; font-size:11.5px; font-weight:650; padding:2px 7px; border-radius:99px; background:#efe7dc; margin:2px 4px 2px 0; }
.tag.ok { background:#e1efe4; color:var(--ok); } .tag.bad { background:#f6e2de; color:var(--bad); }
pre { white-space:pre-wrap; font-size:11.5px; background:#f3efe8; padding:8px; border-radius:6px; margin:6px 0 0; max-height:180px; overflow:auto; }
dialog { border:none; border-radius:14px; padding:0; width:min(900px,94vw); background:var(--card); }
dialog::backdrop { background:rgba(29,27,24,.55); }
dialog header { display:flex; justify-content:space-between; align-items:center; padding:10px 14px; font-weight:650; }
dialog canvas { width:100%; height:min(70vh,620px); display:block; }
dialog button { border:none; background:none; font-size:22px; cursor:pointer; color:var(--ink); }
@media (max-width:700px){ .strip { grid-template-columns:1fr 1fr; } }
</style>
</head>
<body>
<main>
<h1>Faz 0 · Model Kıyası</h1>
<p class="lead">Kaan'ın göz onayı için. Bölüm 1: aynı katalog fotoğrafından üretilen 3B modeller, hepsi aynı RoomEnvironment HDRI + ACES + yönlü güneş ışığında, 4 açıdan. Bölüm 2: Ajan 6 adayları, gerçek telefon karesi ile ona eşlenmiş 3B render arasındaki enjekte kusurları ne kadar buluyor ve düzeltiyor.</p>
<div class="kpis" id="kpis"></div>

<h2>Bölüm 1 · 3B model ızgarası</h2>
<p class="small">Hücre başına: ön · ¾ ön-sol · sağ · arka. Altında süre, maliyet, ham MB → web (Draco, ≤60K üçgen) MB, üçgen sayısı ve kanonik yaw. "yaw ölçülmedi" yazan hücrelerde ön yüz yönü göz kontrolüyle düzeltilip <code>--reprocess --yaw</code> ile yeniden işlenmeli.</p>
<div class="scroll"><table class="grid" id="t1"></table></div>

<h2>Bölüm 2 · Ajan 6 görsel denetçi şeridi</h2>
<p class="small">Her çift: dik çevrilmiş gerçek kare · kusurlu render · (varsa) her modelin yamasından sonraki render. Protokolden tek sapma: D1 (duvar tonu) f038 yerine f189'da, D4 (ölçek) f189 yerine f038'de; f038 karesinde duvar paneli görünmüyor (cam cephe + ahşap kolon).</p>
<div id="t2"></div>
<p class="small" id="built"></p>
</main>

<dialog id="dlg"><header><span id="dlgTitle"></span><button id="dlgClose" aria-label="Kapat">×</button></header><canvas id="dlgCanvas"></canvas></dialog>

<script type="importmap">{ "imports": { "three": "/vendor/three/build/three.module.js", "three/addons/": "/vendor/three/examples/jsm/" } }</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const D = ${JSON.stringify(data)};
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, html = "") => Object.assign(document.createElement(tag), attrs, html ? { innerHTML: html } : {});
const usd = (v) => (v === null || v === undefined ? "–" : "$" + Number(v).toFixed(2));

// ---- KPIs
const dec = D.decision || {};
const kpi = (label, value, pending) => \`<div class="kpi \${pending ? "pending" : ""}"><b>\${label}</b><span>\${value}</span></div>\`;
$("#kpis").innerHTML = [
  kpi("FAL_3D_MODEL", dec.FAL_3D_MODEL || "Kaan onayı bekleniyor", !dec.FAL_3D_MODEL),
  kpi("FAL_3D_CANONICAL_YAW_DEG", dec.FAL_3D_CANONICAL_YAW_DEG ?? "Kaan onayı bekleniyor", dec.FAL_3D_CANONICAL_YAW_DEG === undefined),
  kpi("GEMINI_CRITIC_MODEL", dec.GEMINI_CRITIC_MODEL || "Kaan onayı bekleniyor", !dec.GEMINI_CRITIC_MODEL),
  kpi("Harcama · fal (tavan $15)", usd(D.spend.fal)),
  kpi("Harcama · Gemini (tavan $5)", usd(D.spend.gemini)),
].join("");

// ---- Shared offscreen renderer: same HDRI + ACES + sun for every model
const R = 512;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(R, R, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

function makeStage() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#ece7df");
  scene.environment = envTex;
  const sun = new THREE.DirectionalLight("#fff4e6", 1.6);
  sun.position.set(2.5, 4, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -3;
  sun.shadow.camera.right = sun.shadow.camera.top = 3;
  scene.add(sun, sun.target);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshStandardMaterial({ color: "#d9d2c7", roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  return scene;
}

const draco = new DRACOLoader().setDecoderPath("/vendor/three/examples/jsm/libs/draco/gltf/");
const loader = new GLTFLoader().setDRACOLoader(draco);
const cache = new Map();
const load = (url) => {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url).then((g) => g.scene));
  return cache.get(url);
};

function frameFor(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  return { center: sphere.center, r: sphere.radius };
}

// Canonical frame: +Y up, +Z front. Angles: front, 3/4 front-left, right (+X), back.
const ANGLES = [[0, "ön"], [-45, "¾ ön-sol"], [90, "sağ"], [180, "arka"]];
async function renderViews(url, canvases) {
  const model = (await load(url)).clone(true);
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const scene = makeStage();
  scene.add(model);
  const { center, r } = frameFor(model);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
  const dist = r / Math.sin(THREE.MathUtils.degToRad(16)) * 1.02;
  ANGLES.forEach(([deg], i) => {
    const a = THREE.MathUtils.degToRad(deg);
    cam.position.set(center.x + Math.sin(a) * dist * 0.94, center.y + dist * 0.34, center.z + Math.cos(a) * dist * 0.94);
    cam.lookAt(center);
    renderer.render(scene, cam);
    const g = canvases[i].getContext("2d");
    canvases[i].width = canvases[i].height = R;
    g.drawImage(renderer.domElement, 0, 0);
  });
}

// ---- Section 1 grid
const t1 = $("#t1");
const head = el("tr");
head.append(el("th"), el("th", {}, "Gerçek fotoğraf"));
for (const [, label] of D.models) head.append(el("th", {}, label));
t1.append(head);
const jobs = [];
for (const [ok, obj] of Object.entries(D.objects)) {
  const tr = el("tr");
  tr.append(el("td", { className: "rowhead" }, \`\${obj.label}<div class="small">\${obj.sub}</div>\`));
  tr.append(el("td", { className: "photo" }, \`<img src="photos/\${obj.photo}.jpg" alt="\${obj.label} katalog fotoğrafı">\`));
  for (const [mk, mlabel] of D.models) {
    const r = D.t1?.[ok]?.[mk];
    const td = el("td");
    if (!r || !r.canon) {
      const why = !r ? "henüz koşulmadı" : r.status === "failed" ? "hata: " + (r.error || "").slice(0, 120) : r.status === "skipped_budget" ? "bütçe tavanı nedeniyle atlandı" : r.status;
      td.append(el("div", { className: "empty" }, why));
    } else {
      const views = el("div", { className: "views" });
      const cvs = ANGLES.map(([, n]) => el("canvas", { title: n }));
      views.append(...cvs);
      td.append(views);
      const yaw = r.yawMeasured ? \`yaw \${r.yawDeg}°\` : \`<span class="warn">yaw \${r.yawDeg}° · ölçülmedi</span>\`;
      td.append(el("div", { className: "stats" }, [
        \`\${r.seconds ? r.seconds + " sn" : "–"} · \${r.costUsd !== undefined ? usd(r.costUsd) + (r.costIsEstimate ? "*" : "") : "–"}\`,
        \`\${r.rawMb} MB → \${r.webMb} MB (Draco)\`,
        \`\${(r.rawTris || 0).toLocaleString("tr-TR")} → \${(r.webTris || 0).toLocaleString("tr-TR")} üçgen\`,
        yaw,
      ].join("<br>")));
      const b = el("button", { className: "spin", textContent: "360° İncele" });
      b.onclick = () => openSpin(r.canon, \`\${obj.label} · \${mlabel}\`);
      td.append(b);
      jobs.push(() => renderViews(r.canon, cvs).catch((e) => { views.replaceWith(el("div", { className: "empty" }, "yüklenemedi: " + e.message)); }));
    }
    tr.append(td);
  }
  t1.append(tr);
}
(async () => { for (const j of jobs) await j(); })();

// ---- 360° viewer (one shared renderer in the dialog)
let spin = null;
function openSpin(url, title) {
  $("#dlgTitle").textContent = title;
  $("#dlg").showModal();
  const canvas = $("#dlgCanvas");
  if (!spin) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.94;
    r.shadowMap.enabled = true;
    const p = new THREE.PMREMGenerator(r);
    const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    const ctl = new OrbitControls(cam, canvas);
    ctl.enableDamping = true;
    ctl.autoRotate = true;
    spin = { r, cam, ctl, env: p.fromScene(new RoomEnvironment(), 0.04).texture, scene: null };
    const loop = () => {
      requestAnimationFrame(loop);
      if (!$("#dlg").open || !spin.scene) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== w || canvas.height !== h) { spin.r.setSize(w, h, false); spin.cam.aspect = w / h; spin.cam.updateProjectionMatrix(); }
      spin.ctl.update();
      spin.r.render(spin.scene, spin.cam);
    };
    loop();
  }
  spin.scene = null;
  load(url).then((m) => {
    const scene = makeStage();
    scene.environment = spin.env;
    const model = m.clone(true);
    model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(model);
    const { center, r } = frameFor(model);
    spin.ctl.target.copy(center);
    spin.cam.position.set(center.x + r * 1.6, center.y + r * 0.9, center.z + r * 2.4);
    spin.scene = scene;
  });
}
$("#dlgClose").onclick = () => $("#dlg").close();

// ---- Section 2 strips
const t2 = $("#t2");
if (!D.pairs.length) t2.append(el("p", { className: "small" }, "Çiftler henüz üretilmedi: node tools/faz0/test2_capture.mjs"));
for (const p of D.pairs) {
  const s = el("div", { className: "strip" });
  const what = p.defect ? \`<b>\${p.id} · f\${String(p.frame).padStart(3, "0")} · \${p.defect}</b><div class="small">\${p.note}\${p.targetLabel ? "<br>hedef: " + p.targetLabel + " (" + p.target + ")" : ""}</div>\` : \`<b>\${p.id} · f\${String(p.frame).padStart(3, "0")} · kontrol</b><div class="small">\${p.note}</div>\`;
  s.append(el("div", {}, what));
  s.append(el("figure", {}, \`<img src="test2/\${p.id}/photo_upright.jpg" alt="Gerçek kare"><figcaption>Gerçek kare (+90° dik)</figcaption>\`));
  s.append(el("figure", {}, \`<img src="test2/\${p.id}/render_defect.png" alt="Kusurlu render"><figcaption>\${p.defect ? "Kusurlu render" : "Render (kusursuz)"}</figcaption>\`));
  for (const g of D.gemini) {
    const r = g.pairs?.[p.id];
    if (!r) continue;
    const fig = el("figure");
    if (r.error) fig.append(el("div", { className: "empty" }, g.model + ": " + r.error));
    else {
      if (r.patchedRender) fig.append(el("img", { src: r.patchedRender, alt: g.model + " sonrası" }));
      const sc = r.score || {};
      const tags = sc.kind === "control"
        ? \`<span class="tag \${sc.pass ? "ok" : "bad"}">\${sc.pass ? "uydurma yok" : "uydurma: " + sc.hallucinatedDefects}</span>\`
        : \`<span class="tag \${sc.detected ? "ok" : "bad"}">\${sc.detected ? "buldu" : "kaçırdı"}</span><span class="tag \${sc.correctPatch ? "ok" : "bad"}">\${sc.correctPatch ? "doğru yama" : "yama yok/yanlış"}</span>\`;
      fig.append(el("figcaption", {}, \`<b>\${g.model}</b> · skor \${r.overall ?? "–"} · \${r.latencyS} sn · $\${(r.costUsd ?? 0).toFixed(4)}<br>\${tags}\${r.rejected ? '<span class="tag bad">reddedilen yama ' + r.rejected + "</span>" : ""}\`));
      fig.append(el("pre", { textContent: JSON.stringify(r.patches || [], null, 1) }));
    }
    s.append(fig);
  }
  t2.append(s);
}
if (D.gemini.length) {
  const tbl = D.gemini.map((g) => g.summary ? \`<span class="tag">\${g.model}: bulma \${g.summary.recall} · doğru yama \${g.summary.correctPatches} · kontrol \${g.summary.controlPass ? "temiz" : "uydurdu"} · ort. \${g.summary.avgLatencyS} sn · $\${g.summary.costUsd}</span>\` : "").join(" ");
  t2.prepend(el("p", {}, tbl));
} else {
  t2.prepend(el("p", { className: "small" }, "Gemini koşusu henüz yapılmadı (GEMINI_API_KEY gerekli). Aşağıda yalnız gerçek kare ve kusurlu render var."));
}
$("#built").textContent = "Oluşturuldu: " + new Date(D.built).toLocaleString("tr-TR") + " · defter satırı: " + D.spend.ledgerRows + " · * maliyet fal liste fiyatı tahmini; faturalanan birim defterde.";
</script>
</body>
</html>
`;

fs.writeFileSync(path.join(OUT, "index.html"), html);
console.log(`Wrote ${path.relative(process.cwd(), path.join(OUT, "index.html"))} · test1 cells ${Object.values(T1).reduce((s, o) => s + Object.keys(o).length, 0)} · pairs ${pairs.length} · gemini runs ${gemini.length}`);
