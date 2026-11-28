#!/usr/bin/env node
/**
 * Inscribi Architect White-Glove Catalog Onboarding CLI (`npm run onboard-sku`)
 *
 * Converts a single 2D furniture product photo + factory dimensions (W x D x H cm)
 * into a canonical, floor-grounded, 1:1 metric 3D PBR model via fal.ai `speridlabs/idol/max`
 * ($0.30/SKU) and registers it into `data/catalog/catalog.json`.
 *
 * Usage:
 *   FAL_KEY=... node tools/onboard_sku.mjs \
 *     --id brand_sofa_01 \
 *     --name "March Velvet 3-Seater Sofa" \
 *     --brand "Mudo" \
 *     --category sofa \
 *     --dims 215x100x90 \
 *     --image ./path/to/photo.jpg \
 *     --url "https://brand.example/product" \
 *     [--isolate]
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DATA_DIR, LEDGER_PATH, ROOT_DIR } from "../server/paths.mjs";
import { upload as falUpload, runQueue as falRunQueue, download as falDownload, redact } from "../server/fal.mjs";

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    if (k === "isolate" || k === "help") { out[k] = true; continue; }
    out[k] = argv[++i];
  }
  return out;
}

const args = parseArgs(process.argv);
if (args.help || !args.id || !args.name || !args.dims || !args.image) {
  console.log(`Inscribi Architect SKU Onboarding CLI ($0.30/SKU via fal.ai speridlabs/idol/max)

Required flags:
  --id <slug>           Unique SKU identifier (e.g. mudo_march_sofa)
  --name "<Title>"      Display product name
  --dims <W>x<D>x<H>    Factory dimensions in cm (e.g. 215x100x90)
  --image <path|url>    Local image file or HTTPS URL

Optional flags:
  --brand "<Brand>"     Brand name (default: "Demo Brand")
  --category <cat>      sofa | armchair | coffee_table | table | chair | storage | lighting
  --material "<Text>"   Material summary
  --price <try>         Verified retail price in TRY (e.g. 27899)
  --style "<Style>"     Primary interior style (e.g. Modern, Minimal, Lounge, Warm Wood)
  --style-tags "A,B"    Comma-separated style tags (e.g. "Modern,Minimal")
  --url "<https://...>" Product store URL for shopper checkout redirect
  --yaw-deg <deg>       Canonical front yaw rotation in degrees (default: -90)
  --isolate             Run blackforestlabs/flux-3/edit-image ($0.048) studio isolation pre-pass first
  --isolate-prompt ".." Custom isolation prompt override
`);
  process.exit(args.help ? 0 : 1);
}

const mDims = String(args.dims).match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i);
if (!mDims) {
  console.error("Invalid --dims format. Expected WxDxH in centimetres, e.g. 215x100x90");
  process.exit(1);
}
const dimsM = {
  w: Number((Number(mDims[1]) / 100).toFixed(3)),
  d: Number((Number(mDims[2]) / 100).toFixed(3)),
  h: Number((Number(mDims[3]) / 100).toFixed(3)),
};

const safeId = args.id.replace(/[^\w-]/g, "_");
const catDir = path.join(DATA_DIR, "catalog");
const imgDir = path.join(catDir, "images");
const modDir = path.join(catDir, "models");
fs.mkdirSync(imgDir, { recursive: true });
fs.mkdirSync(modDir, { recursive: true });

const thumbFile = `${safeId}.jpg`;
const thumbDest = path.join(imgDir, thumbFile);
const rawGlb = path.join(modDir, `${safeId}_raw.glb`);
const finalGlb = path.join(modDir, `${safeId}.glb`);

async function main() {
  let imageUrl = args.image;
  if (/^https?:\/\//i.test(args.image)) {
    await falDownload(args.image, thumbDest);
  } else {
    const src = path.resolve(args.image);
    if (!fs.existsSync(src)) throw new Error(`Image file not found: ${src}`);
    fs.copyFileSync(src, thumbDest);
    const mime = src.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    console.log(`[onboard] uploading ${path.basename(src)} to fal storage...`);
    imageUrl = await falUpload(src, mime);
  }

  let totalUsd = 0;
  let isolateRequestId = null;
  if (args.isolate) {
    console.log(`[onboard] running studio isolation (blackforestlabs/flux-3/edit-image)...`);
    const isoPrompt = args["isolate-prompt"] || `Isolate ONLY the ${args.name} onto a clean pure #FFFFFF white studio background, full uncropped three-quarter front view showing all legs/base and original upholstery colors and material textures accurately, soft studio contact shadow, remove all other furniture, rugs, decor and room background.`;
    const iso = await falRunQueue("blackforestlabs/flux-3/edit-image", {
      image_urls: [imageUrl],
      prompt: isoPrompt,
      aspect_ratio: "1:1",
      enable_prompt_expansion: false,
      output_format: "png",
    });
    const isoUrl = iso.data?.images?.[0]?.url;
    if (!isoUrl) throw new Error("Studio isolation returned no image URL");
    imageUrl = isoUrl;
    isolateRequestId = iso.requestId;
    const usd = iso.billableUnits != null ? Number((iso.billableUnits * 0.048).toFixed(6)) : 0.048;
    totalUsd += usd;
    fs.appendFileSync(LEDGER_PATH, JSON.stringify({ at: new Date().toISOString(), step: "sku_isolate", sku: safeId, endpoint: "blackforestlabs/flux-3/edit-image", requestId: iso.requestId, seconds: iso.seconds, billableUnits: iso.billableUnits, usd, outputUrl: isoUrl }) + "\n");
    console.log(`[onboard] isolated in ${iso.seconds}s ($${usd}), saving clean studio thumbnail...`);
    const tmpIsoPng = path.join(imgDir, `${safeId}_iso_tmp.png`);
    await falDownload(isoUrl, tmpIsoPng);
    execFileSync("python3", ["-c", "import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert('RGB'); im.save(sys.argv[2], 'JPEG', quality=92)", tmpIsoPng, thumbDest]);
    fs.rmSync(tmpIsoPng, { force: true });
  }

  console.log(`[onboard] generating 3D PBR mesh via speridlabs/idol/max...`);
  const res = await falRunQueue("speridlabs/idol/max", {
    image_url: imageUrl,
    image_type: "real",
    mesh_resolution: 1024,
    enable_pbr: true,
  });

  const glbUrl = res.data?.game_glb?.url || res.data?.model_mesh?.url || res.data?.glb?.url;
  if (!glbUrl) throw new Error(`No GLB URL in speridlabs/idol/max output: ${JSON.stringify(res.data).slice(0, 300)}`);
  // speridlabs/idol/max bills 1.5 units x $0.20/unit = $0.30/SKU
  const idolUsd = res.billableUnits != null ? Number((res.billableUnits * 0.20).toFixed(6)) : 0.30;
  totalUsd += idolUsd;

  fs.appendFileSync(LEDGER_PATH, JSON.stringify({ at: new Date().toISOString(), step: "sku_3d", sku: safeId, endpoint: "speridlabs/idol/max", requestId: res.requestId, seconds: res.seconds, billableUnits: res.billableUnits, usd: idolUsd, outputUrl: glbUrl }) + "\n");
  console.log(`[onboard] idol/max finished in ${res.seconds}s ($${idolUsd}), downloading GLB...`);
  await falDownload(glbUrl, rawGlb);

  const yawDeg = args["yaw-deg"] != null ? String(args["yaw-deg"]) : "-90";
  console.log(`[onboard] canonicalizing GLB (pure-Python, +Z front yaw=${yawDeg}, Y=0 floor, ${dimsM.w}x${dimsM.d}x${dimsM.h} m)...`);
  const canonPy = path.join(ROOT_DIR, "tools", "hall_canonicalize_glb.py");
  const canonOut = execFileSync("python3", [
    canonPy,
    "--in", rawGlb,
    "--out", finalGlb,
    "--yaw-deg", yawDeg,
    "--target-w", String(dimsM.w),
    "--target-d", String(dimsM.d),
    "--target-h", String(dimsM.h),
    "--fit-exact",
  ], { encoding: "utf8" });
  console.log(canonOut.trim());
  let triangles = 30000;
  const mCanon = canonOut.match(/CANONICAL_GLB\s+(\{.*\})/);
  if (mCanon) {
    try {
      const meta = JSON.parse(mCanon[1]);
      if (meta.triangles) triangles = meta.triangles;
    } catch {}
  }
  fs.rmSync(rawGlb, { force: true });

  const catalogPath = path.join(catDir, "catalog.json");
  const catalog = fs.existsSync(catalogPath) ? JSON.parse(fs.readFileSync(catalogPath, "utf8")) : [];
  const parsedPrice = args.price != null && args.price !== "" ? Number(args.price) : null;
  const parsedStyleTags = args["style-tags"]
    ? String(args["style-tags"]).split(",").map((s) => s.trim()).filter(Boolean)
    : (args.style ? [String(args.style).trim()] : null);
  const parsedStyle = args.style ? String(args.style).trim() : (parsedStyleTags?.[0] || null);
  const entry = {
    id: safeId,
    name: args.name,
    brand: args.brand || "Demo Brand",
    category: args.category || "sofa",
    ...(parsedStyle ? { style: parsedStyle } : {}),
    ...(parsedStyleTags?.length ? { styleTags: parsedStyleTags } : {}),
    ...(Number.isFinite(parsedPrice) && parsedPrice > 0 ? {
      priceTry: Math.round(parsedPrice),
      currency: "TRY",
      priceVerifiedAt: new Date().toISOString().slice(0, 10),
    } : {}),
    material: args.material || "",
    dimensions_m: dimsM,
    thumbnailUrl: `/catalog/images/${thumbFile}`,
    glbUrl: `/catalog/models/${safeId}.glb`,
    cdnGlbUrl: glbUrl,
    sourceUrl: args.url || "",
    generatorModel: "speridlabs/idol/max",
    requestId: res.requestId,
    ...(isolateRequestId ? { isolateRequestId } : {}),
    generationSec: res.seconds,
    triangles,
    costUsd: Number(totalUsd.toFixed(4)),
  };

  const idx = catalog.findIndex((c) => c.id === safeId);
  if (idx >= 0) catalog[idx] = entry;
  else catalog.push(entry);
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + "\n");
  console.log(`[onboard] SUCCESS — registered ${safeId} in data/catalog/catalog.json (total $${totalUsd.toFixed(3)})`);
}

main().catch((err) => {
  console.error(`[onboard] ERROR: ${redact(err?.message || String(err))}`);
  process.exit(1);
});
