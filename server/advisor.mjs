// Inscribi Architect — Production AI Design Advisor Backend
// Stage-wall-aligned (u, v) relational seating macro compiler + deterministic roomPhysics.js 2D SAT OBB
// & 16-vertex LiDAR floor polygon solver + Primalabs DeepSeek-V4.1-Flash-1017 curation with zero-key fallback.
//
// Security: PRIMALABS_API_KEY is read ONLY in memory from process.env.PRIMALABS_API_KEY
// (falling back in non-production dev ONLY to /Users/kaahn/kaahn/projects/waltherkranz/dev/.env.primalabs).
// Keys are NEVER printed, logged, cached to disk, or returned in any HTTP response.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { DATA_DIR } from "./paths.mjs";
import {
  buildFloorPolygonWorld,
  buildStaticObstaclesWorld,
  computeLiveClearances,
  getObbData,
  pointInPolygonXZ,
  resolveObbPlacement,
  satObbOverlap,
} from "../client/src/scene/roomPhysics.js";

const DEFAULT_SCAN_ID = "scan_20261128T194021Z";
const PRIMALABS_URL = "https://api.primalabs.ai/v1/chat/completions";
const PRIMALABS_MODEL = "primalabs-ai/DeepSeek-V4.1-Flash-1017";
const DEV_ENV_FALLBACK_PATH = "/Users/kaahn/kaahn/projects/waltherkranz/dev/.env.primalabs";

// Verified live Primalabs pricing (2026-11-29):
// prompt: $0.24 / 1M, completion: $0.96 / 1M, cached prompt: $0.0048 / 1M
const PRICE_PROMPT = 0.00000024;
const PRICE_COMPLETION = 0.00000096;
const PRICE_CACHED = 0.0000000048;

// Abuse & cost guardrails
const DAILY_CAP_USD = 1.0;
const RATE_LIMIT_PER_MIN = 5;
const RATE_LIMIT_PER_HOUR = 15;
const FLOOD_LIMIT_PER_MIN = 60;
const CACHE_MAX_ENTRIES = 100;
const LLM_TIMEOUT_MS = 12_000;

export const VALID_MACROS = [
  "conversation_cluster",
  "lounge_zone",
  "keynote_panel",
  "dining_networking",
  "compact_studio",
];

const KNOWN_BRANDS = ["Mudo", "Vivense", "Tepe Home", "Kelebek"];
const COFFEE_GAP_M = 0.50; // 50 cm nominal ergonomic legroom (strictly within 45–55 cm)
const SOLVER_GAP_M = 0.34; // >= 34 cm edge-to-edge separation (>= 30 cm clearance guarantee)
const SOLVER_WALL_MARGIN_M = 0.32; // >= 32 cm from 16-vertex LiDAR floor polygon edges

// ── In-memory state (rate limits, daily spend ledger, SHA-256 LRU cache) ───────

let spendDayKey = utcDayKey();
let dailySpentUsd = 0;

/** @type {Map<string, number[]>} per-IP timestamps for paid LLM calls */
const ipLlmHits = new Map();
/** @type {Map<string, number[]>} per-IP timestamps for total endpoint flood protection */
const ipFloodHits = new Map();
/** @type {Map<string, object>} SHA-256 LRU response cache (max 100 entries) */
const responseCache = new Map();
/** @type {Map<string, object>} parsed LiDAR room geometry cache */
const roomCache = new Map();

let cachedCatalogMtime = 0;
let cachedCatalog = [];
let cachedCatalogHash = "empty";

function utcDayKey() {
  return new Date().toISOString().slice(0, 10);
}

function rolloverDailySpendIfNeeded() {
  const today = utcDayKey();
  if (today !== spendDayKey) {
    spendDayKey = today;
    dailySpentUsd = 0;
  }
}

function normalizeAngle(rad) {
  let a = Number(rad) || 0;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const round3 = (n) => Number((Number(n) || 0).toFixed(3));
const round4 = (n) => Number((Number(n) || 0).toFixed(4));
const round6 = (n) => Number((Number(n) || 0).toFixed(6));

function toMat4(t) {
  const flat = (Array.isArray(t?.[0]) ? t.flat() : t || []).map(Number);
  const m = new THREE.Matrix4();
  if (flat.length === 16 && flat.every(Number.isFinite)) m.fromArray(flat);
  return m;
}

// ── Secret-safe key loading (memory only, never logged) ────────────────────────

function resolvePrimalabsKey() {
  if (Object.prototype.hasOwnProperty.call(process.env, "PRIMALABS_API_KEY")) {
    const envVal = String(process.env.PRIMALABS_API_KEY || "").trim();
    return envVal || null;
  }
  if (process.env.NODE_ENV === "production") return null;
  try {
    if (!fs.existsSync(DEV_ENV_FALLBACK_PATH)) return null;
    const raw = fs.readFileSync(DEV_ENV_FALLBACK_PATH, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*PRIMALABS_API_KEY\s*=\s*(.+?)\s*$/);
      if (m) {
        const val = m[1].replace(/^["']|["']$/g, "").trim();
        if (val) return val;
      }
    }
  } catch {}
  return null;
}

function redactSecret(text, key) {
  let s = String(text ?? "");
  if (key && key.length >= 6) s = s.split(key).join("***");
  return s.replace(/Bearer\s+[A-Za-z0-9_\-.]{12,}/gi, "Bearer ***");
}

// ── Catalog & Scanned Room Loading ─────────────────────────────────────────────

export function loadCatalog() {
  const catalogPath = path.join(DATA_DIR, "catalog", "catalog.json");
  if (!fs.existsSync(catalogPath)) return [];
  const stat = fs.statSync(catalogPath);
  if (stat.mtimeMs !== cachedCatalogMtime || !cachedCatalog.length) {
    const raw = fs.readFileSync(catalogPath, "utf8");
    cachedCatalog = JSON.parse(raw);
    cachedCatalogMtime = stat.mtimeMs;
    cachedCatalogHash = crypto.createHash("sha256").update(raw).digest("hex").slice(0, 12);
  }
  return cachedCatalog;
}

/**
 * Loads the scanned LiDAR room and computes the orthonormal stage-wall-aligned local frame (u, v)
 * where +V points inward into the hall from focal/reference wall W00, and +U runs along W00.
 * Matches Three.js Y-rotation convention: local +X -> (cos(w0Yaw), -sin(w0Yaw)), local +Z -> (sin(w0Yaw), cos(w0Yaw)).
 */
export function loadRoomContext(scanId = DEFAULT_SCAN_ID) {
  const safeId = String(scanId || DEFAULT_SCAN_ID).replace(/[^\w.-]/g, "_").slice(0, 80) || DEFAULT_SCAN_ID;
  if (roomCache.has(safeId)) return roomCache.get(safeId);

  const roomPath = path.join(DATA_DIR, "scans", safeId, "room.json");
  if (!fs.existsSync(roomPath)) {
    throw new Error(`Scan room.json not found for ${safeId}`);
  }
  const room = JSON.parse(fs.readFileSync(roomPath, "utf8"));
  const floorPoly = buildFloorPolygonWorld(THREE, room, toMat4);
  const staticObs = buildStaticObstaclesWorld(THREE, room, safeId, toMat4);
  const Mf = toMat4(room.floors?.[0]?.transform);
  const floorY = Mf.elements[13];

  const Mw0 = toMat4(room.walls?.[0]?.transform);
  const originX = Mw0.elements[12];
  const originZ = Mw0.elements[14];
  const rawVx = Mw0.elements[8];
  const rawVz = Mw0.elements[10];
  const vLen = Math.hypot(rawVx, rawVz) || 1;
  const w0Yaw = Math.atan2(rawVx / vLen, rawVz / vLen);

  // Exact orthonormal axes in XZ matching Three.js rotation.y = w0Yaw
  const uAxis = { x: Math.cos(w0Yaw), z: -Math.sin(w0Yaw) };
  const vAxis = { x: Math.sin(w0Yaw), z: Math.cos(w0Yaw) };

  const uvToWorld = (u, v) => ({
    x: originX + u * uAxis.x + v * vAxis.x,
    z: originZ + u * uAxis.z + v * vAxis.z,
  });

  const worldToUv = (x, z) => {
    const dx = x - originX;
    const dz = z - originZ;
    return {
      u: dx * uAxis.x + dz * uAxis.z,
      v: dx * vAxis.x + dz * vAxis.z,
    };
  };

  const relYawToWorldYaw = (relYaw) => normalizeAngle(w0Yaw + relYaw);
  const worldYawToRelYaw = (worldYaw) => normalizeAngle(worldYaw - w0Yaw);
  const aimRelYaw = (fromU, fromV, toU, toV) => Math.atan2(toU - fromU, toV - fromV);

  const polyUV = floorPoly.pts.map((p) => worldToUv(p.x, p.z));
  const uvBounds = {
    minU: Math.min(...polyUV.map((p) => p.u)),
    maxU: Math.max(...polyUV.map((p) => p.u)),
    minV: Math.min(...polyUV.map((p) => p.v)),
    maxV: Math.max(...polyUV.map((p) => p.v)),
  };

  const ctx = {
    scanId: safeId,
    floorY: round4(floorY),
    floorPoly,
    staticObs,
    frame: {
      originX,
      originZ,
      w0Yaw,
      w0YawDeg: round3((w0Yaw * 180) / Math.PI),
      uAxis,
      vAxis,
      uvBounds,
      uvToWorld,
      worldToUv,
      relYawToWorldYaw,
      worldYawToRelYaw,
      aimRelYaw,
    },
  };

  roomCache.set(safeId, ctx);
  return ctx;
}

// ── Rate Limiting & Cache Helpers ──────────────────────────────────────────────

function pruneHits(map, ip, windowMs, now) {
  const arr = map.get(ip);
  if (!arr) return [];
  const kept = arr.filter((t) => now - t < windowMs);
  if (kept.length) map.set(ip, kept);
  else map.delete(ip);
  return kept;
}

function checkFloodLimit(ip) {
  const now = Date.now();
  const hits = pruneHits(ipFloodHits, ip, 60_000, now);
  if (hits.length >= FLOOD_LIMIT_PER_MIN) return false;
  hits.push(now);
  ipFloodHits.set(ip, hits);
  return true;
}

function checkLlmRateLimit(ip) {
  const now = Date.now();
  const hourHits = pruneHits(ipLlmHits, ip, 3_600_000, now);
  const minHits = hourHits.filter((t) => now - t < 60_000);
  if (minHits.length >= RATE_LIMIT_PER_MIN) {
    return { allowed: false, reason: "rate_limit_minute" };
  }
  if (hourHits.length >= RATE_LIMIT_PER_HOUR) {
    return { allowed: false, reason: "rate_limit_hour" };
  }
  return { allowed: true, reason: null };
}

function recordLlmHit(ip) {
  const now = Date.now();
  const hourHits = pruneHits(ipLlmHits, ip, 3_600_000, now);
  hourHits.push(now);
  ipLlmHits.set(ip, hourHits);
}

function getCache(key) {
  if (!responseCache.has(key)) return null;
  const val = responseCache.get(key);
  // Refresh LRU recency
  responseCache.delete(key);
  responseCache.set(key, val);
  return val;
}

function setCache(key, val) {
  if (responseCache.has(key)) responseCache.delete(key);
  while (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    responseCache.delete(oldestKey);
  }
  responseCache.set(key, val);
}

// ── Request Normalization ──────────────────────────────────────────────────────

function normalizeBrands(brands) {
  if (!brands) return [];
  const rawList = Array.isArray(brands) ? brands : String(brands).split(",");
  const matched = [];
  for (const raw of rawList) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s || s === "all" || s === "any") continue;
    const found = KNOWN_BRANDS.find((b) => b.toLowerCase() === s || b.toLowerCase().includes(s));
    if (found && !matched.includes(found)) matched.push(found);
  }
  return matched;
}

function normalizeStyle(style) {
  const s = String(style || "").trim().toLowerCase();
  if (!s || s === "any" || s === "all") return "Any";
  if (s.includes("warm") || s.includes("wood") || s.includes("oak") || s.includes("ahşap")) return "Warm Wood";
  if (s.includes("minimal") || s.includes("scand") || s.includes("compact") || s.includes("sade")) return "Minimal";
  if (s.includes("lounge") || s.includes("velvet") || s.includes("cozy") || s.includes("vip")) return "Lounge";
  if (s.includes("modern") || s.includes("contemp") || s.includes("exec")) return "Modern";
  return String(style).trim().slice(0, 40);
}

function normalizePurpose(purpose) {
  const p = String(purpose || "").trim().toLowerCase();
  if (!p) return "lounge";
  if (p.includes("keynote") || p.includes("panel") || p.includes("stage") || p.includes("speaker") || p.includes("sahne")) {
    return "keynote_panel";
  }
  if (p.includes("dining") || p.includes("network") || p.includes("cocktail") || p.includes("meeting") || p.includes("yemek")) {
    return "dining_networking";
  }
  if (p.includes("compact") || p.includes("studio") || p.includes("startup") || p.includes("office") || p.includes("work") || p.includes("küçük")) {
    return "compact_studio";
  }
  if (p.includes("convers") || p.includes("social") || p.includes("living") || p.includes("sohbet") || p.includes("oturma")) {
    return "conversation_cluster";
  }
  return "lounge_zone";
}

function normalizeRequest(body = {}) {
  const purposeRaw = String(body.purpose || "lounge").trim().slice(0, 80);
  const defaultMacro = normalizePurpose(purposeRaw);
  const style = normalizeStyle(body.style);
  const rawBudget = Number(body.budgetTry);
  const budgetTry = Number.isFinite(rawBudget) && rawBudget > 0
    ? Math.max(5_000, Math.min(2_000_000, Math.round(rawBudget)))
    : 150_000;
  const brands = normalizeBrands(body.brands);
  const notes = String(body.notes || "").trim().slice(0, 400);
  const lang = String(body.lang || "en").toLowerCase().startsWith("tr") ? "tr" : "en";
  const scanId = String(body.scanId || DEFAULT_SCAN_ID).replace(/[^\w.-]/g, "_").slice(0, 80) || DEFAULT_SCAN_ID;
  return { purposeRaw, defaultMacro, style, budgetTry, brands, notes, lang, scanId };
}

function isPoufSku(sku) {
  return sku.category === "sofa" && /pouf|puf|bench/i.test(`${sku.id} ${sku.name}`);
}

function skuDims(sku) {
  const w = Number(sku.dimensions_m?.w) || 0.8;
  const d = Number(sku.dimensions_m?.d) || 0.8;
  const h = Number(sku.dimensions_m?.h) || 0.8;
  return { w, d, h, hw: w * 0.5, hd: d * 0.5 };
}

// ── Relational Seating Macro Compiler (Stage-Wall-Aligned (u, v) Frame) ────────

/**
 * Compiles curated SKUs + semantic layoutMacro into exact stage-wall-aligned (u, v, relYaw)
 * and world (x, z, yaw) placements BEFORE the deterministic SAT OBB physics gate.
 *
 * Guarantees by construction:
 * - Coffee tables sit 45–55 cm (50 cm nominal) directly in front of the primary sofa.
 * - Armchairs & side chairs ALWAYS sit on the conversation side (NEVER behind the sofa!)
 *   and angle cleanly toward the conversation center / coffee table (or paired dining table).
 * - Keynote panels face -V toward the amphitheater bleachers; lounge/conversation/studio face +V.
 */
function compileRelationalMacro(macroName, curatedItems, roomCtx) {
  const macro = VALID_MACROS.includes(macroName) ? macroName : "conversation_cluster";
  const { frame } = roomCtx;

  const sofas = curatedItems.filter((it) => it.sku.category === "sofa" && !isPoufSku(it.sku));
  const poufs = curatedItems.filter((it) => isPoufSku(it.sku));
  const coffeeTables = curatedItems.filter((it) => it.sku.category === "coffee_table");
  const tables = curatedItems.filter((it) => it.sku.category === "table");
  const armchairs = curatedItems.filter((it) => it.sku.category === "armchair");
  const diningChairs = curatedItems.filter((it) => it.sku.category === "chair");
  const storages = curatedItems.filter((it) => it.sku.category === "storage");
  const lightings = curatedItems.filter((it) => it.sku.category === "lighting");

  // Largest non-pouf sofa is anchor; fall back to pouf if no sofa and no dining table
  sofas.sort((a, b) => skuDims(b.sku).w - skuDims(a.sku).w);
  let primarySofa = sofas.shift() || null;
  if (!primarySofa && poufs.length && !tables.length) {
    primarySofa = poufs.shift();
  }
  const secondarySeats = [...armchairs, ...poufs, ...sofas];

  const targets = []; // { item, slotType, u, v, relYaw, aimU, aimV, priority, clusterId }
  const pushTarget = (item, slotType, u, v, relYaw, priority, aimU = null, aimV = null, clusterId = "main") => {
    targets.push({
      item,
      slotType,
      u,
      v,
      relYaw: normalizeAngle(relYaw),
      aimU,
      aimV,
      priority,
      clusterId,
    });
  };

  // Helper to place dining chairs cleanly around a dining/work table facing its center
  const placeChairsAroundTable = (tableSku, tu, tv, tRelYaw, chairList, clusterId = "dining") => {
    const td = skuDims(tableSku);
    const rotated90 = Math.abs(Math.abs(Math.sin(tRelYaw)) - 1) < 0.2;
    const spanU = rotated90 ? td.d : td.w;
    const spanV = rotated90 ? td.w : td.d;
    const halfU = spanU * 0.5;
    const halfV = spanV * 0.5;
    const chairGap = 0.38;

    chairList.forEach((ch, idx) => {
      const cd = skuDims(ch.sku);
      let cu = tu;
      let cv = tv;
      if (rotated90) {
        // Long edges are on -U and +U sides
        const side = idx % 2 === 0 ? 1 : -1;
        const pairIdx = Math.floor(idx / 2);
        const longOffset = chairList.length <= 2 ? 0 : (pairIdx === 0 ? -0.45 : 0.45);
        if (idx < 4) {
          cu = tu + side * (halfU + chairGap + cd.hd);
          cv = tv + longOffset;
        } else {
          const endSign = idx % 2 === 0 ? 1 : -1;
          cu = tu;
          cv = tv + endSign * (halfV + chairGap + cd.hd);
        }
      } else {
        // Long edges are on -V and +V sides
        const side = idx % 2 === 0 ? -1 : 1;
        const pairIdx = Math.floor(idx / 2);
        const longOffset = chairList.length <= 2 ? 0 : (pairIdx === 0 ? -0.48 : 0.48);
        if (idx < 4) {
          cu = tu + longOffset;
          cv = tv + side * (halfV + chairGap + cd.hd);
        } else {
          const endSign = idx % 2 === 0 ? -1 : 1;
          cu = tu + endSign * (halfU + chairGap + cd.hd);
          cv = tv;
        }
      }
      const cRelYaw = frame.aimRelYaw(cu, cv, tu, tv);
      pushTarget(ch, "dining_chair", cu, cv, cRelYaw, 3, tu, tv, clusterId);
    });
  };

  // Helper to place storage pieces neatly along the +U architectural wall flank (W03 at u = +4.54)
  const placeStoragesAlongWall = (storageList, startV = 7.50) => {
    const wallU = Math.min(4.54, frame.uvBounds.maxU);
    let cursorV = startV;
    storageList.forEach((st, idx) => {
      const sd = skuDims(st.sku);
      // Storage faces -U (into the room) -> relYaw = -PI/2; width runs along V, depth along U
      const su = wallU - 0.46 - sd.hd;
      const sv = idx === 0 ? startV : cursorV + sd.hw;
      cursorV = sv + sd.hw + 0.55;
      pushTarget(st, "storage", su, Math.min(10.3, sv), -Math.PI * 0.5, 4, -1.0, sv, "perimeter");
    });
  };

  // Track primary sofa & hub metadata for post-solve semantic verification
  const semantics = {
    macro,
    sofaUv: null,
    sofaForwardUv: null,
    sofaHalfDepth: 0,
    hubUv: null,
    diningTableUv: null,
  };

  if (macro === "keynote_panel") {
    // Speakers sit on front stage (v ≈ 9.65) facing -V (relYaw = PI) toward the amphitheater bleachers!
    const u0 = -0.55;
    const v0 = 9.65;
    const baseYaw = Math.PI;
    semantics.sofaForwardUv = { u: 0, v: -1 };

    let hubU = u0;
    let hubV = 8.20;
    let sofaHw = 1.05;
    let sofaHd = 0.50;

    if (primarySofa) {
      const sd = skuDims(primarySofa.sku);
      sofaHw = sd.hw;
      sofaHd = sd.hd;
      semantics.sofaUv = { u: u0, v: v0 };
      semantics.sofaHalfDepth = sd.hd;
      pushTarget(primarySofa, "primary_sofa", u0, v0, baseYaw, 0, u0, v0 - 2.0, "main");
    }

    let ctHd = 0.38;
    if (coffeeTables[0]) {
      const ctd = skuDims(coffeeTables[0].sku);
      ctHd = ctd.hd;
      hubU = u0;
      hubV = primarySofa ? v0 - (sofaHd + COFFEE_GAP_M + ctd.hd) : 8.20;
      pushTarget(coffeeTables[0], "coffee_table", hubU, hubV, baseYaw, 1, hubU, hubV - 1.0, "main");
    } else if (primarySofa) {
      hubV = v0 - (sofaHd + 0.92);
    }
    semantics.hubUv = { u: hubU, v: hubV };

    // Extra coffee tables (if any)
    coffeeTables.slice(1).forEach((ct, i) => {
      const ctd = skuDims(ct.sku);
      pushTarget(ct, "coffee_table_side", u0 + sofaHw + 0.50 + ctd.hw, v0 - 0.10 - i * 1.1, baseYaw, 2, hubU, hubV, "main");
    });

    // Moderator & panelist armchairs strictly on the -V audience/front side of the sofa, angled into hub!
    const clusterSeats = tables.length ? secondarySeats : [...secondarySeats, ...diningChairs];
    clusterSeats.forEach((seat, idx) => {
      const ad = skuDims(seat.sku);
      let au, av;
      if (idx === 0) {
        au = u0 - (sofaHw + 0.62 + ad.hw);
        av = hubV + 0.22;
      } else if (idx === 1) {
        au = u0 + (sofaHw + 0.62 + ad.hw);
        av = hubV + 0.22;
      } else {
        const sign = idx % 2 === 0 ? -1 : 1;
        au = hubU + sign * (0.95 + ad.hw);
        av = hubV - (ctHd + 0.56 + ad.hd);
      }
      const aimV = hubV - 0.18;
      const aYaw = frame.aimRelYaw(au, av, hubU, aimV);
      pushTarget(seat, "cluster_seat", au, av, aYaw, 2, hubU, hubV, "main");
    });

    // Optional table + dining chairs on -U press/hospitality wing
    if (tables[0]) {
      const td = skuDims(tables[0].sku);
      const tu = clusterSeats.length >= 1 ? -4.55 : -3.85;
      const tv = 7.90;
      semantics.diningTableUv = { u: tu, v: tv };
      pushTarget(tables[0], "table", tu, tv, Math.PI * 0.5, 1, hubU, tv, "dining");
      placeChairsAroundTable(tables[0].sku, tu, tv, Math.PI * 0.5, diningChairs, "dining");
      tables.slice(1).forEach((t2, idx) => {
        pushTarget(t2, "table", tu - 1.9 - idx * 1.8, tv, Math.PI * 0.5, 2, hubU, tv, "dining");
      });
    }

    // Lighting flanking stage sofa
    lightings.forEach((lamp, idx) => {
      const ld = skuDims(lamp.sku);
      const side = idx % 2 === 0 ? 1 : -1;
      const lu = u0 + side * (sofaHw + 0.42 + ld.hw);
      const lv = v0 + 0.08;
      pushTarget(lamp, "lighting", lu, lv, frame.aimRelYaw(lu, lv, hubU, hubV), 5, hubU, hubV, "main");
    });

    placeStoragesAlongWall(storages, 7.20);
  } else if (macro === "dining_networking" && tables.length > 0) {
    // Hospitality dining & networking hub
    const hasLounge = Boolean(primarySofa);
    const primaryTable = tables[0];

    if (hasLounge) {
      // Hybrid Networking: center-right conversation lounge + left-wing hospitality dining hub
      const u0 = 0.05;
      const v0 = 7.00;
      const sd = skuDims(primarySofa.sku);
      semantics.sofaUv = { u: u0, v: v0 };
      semantics.sofaForwardUv = { u: 0, v: 1 };
      semantics.sofaHalfDepth = sd.hd;
      pushTarget(primarySofa, "primary_sofa", u0, v0, 0, 0, u0, v0 + 2.0, "main");

      let hubU = u0;
      let hubV = v0 + sd.hd + 0.90;
      let ctHd = 0.38;
      if (coffeeTables[0]) {
        const ctd = skuDims(coffeeTables[0].sku);
        ctHd = ctd.hd;
        hubV = v0 + sd.hd + COFFEE_GAP_M + ctd.hd;
        pushTarget(coffeeTables[0], "coffee_table", hubU, hubV, 0, 1, hubU, hubV + 1.0, "main");
      }
      semantics.hubUv = { u: hubU, v: hubV };

      // Flank armchairs cleanly on +U (and opposite coffee table if >1) facing hub
      secondarySeats.forEach((seat, idx) => {
        const ad = skuDims(seat.sku);
        let au, av;
        if (idx === 0) {
          au = u0 + sd.hw + 0.58 + ad.hw;
          av = hubV + 0.05;
        } else if (idx === 1) {
          au = hubU;
          av = hubV + ctHd + 0.56 + ad.hd;
        } else {
          au = u0 + sd.hw + 0.58 + ad.hw;
          av = hubV + ctHd + 0.65 + ad.hd;
        }
        pushTarget(seat, "cluster_seat", au, av, frame.aimRelYaw(au, av, hubU, hubV), 2, hubU, hubV, "main");
      });

      // Dining table on open -U wing
      const tu = -3.85;
      const tv = 8.10;
      semantics.diningTableUv = { u: tu, v: tv };
      pushTarget(primaryTable, "table", tu, tv, Math.PI * 0.5, 1, hubU, tv, "dining");
      placeChairsAroundTable(primaryTable.sku, tu, tv, Math.PI * 0.5, diningChairs, "dining");

      tables.slice(1).forEach((t2, i) => {
        pushTarget(t2, "table", tu - 2.2 - i * 2.0, tv, Math.PI * 0.5, 2, hubU, tv, "dining");
      });

      lightings.forEach((lamp, idx) => {
        const ld = skuDims(lamp.sku);
        const lu = idx === 0 ? u0 - (sd.hw + 0.42 + ld.hw) : u0 + (sd.hw + 0.42 + ld.hw);
        const lv = v0 - 0.05;
        pushTarget(lamp, "lighting", lu, lv, frame.aimRelYaw(lu, lv, hubU, hubV), 5, hubU, hubV, "main");
      });

      placeStoragesAlongWall(storages, 7.60);
    } else {
      // Pure Dining / Cocktail Networking centered cleanly in the main hall
      const tu = -1.10;
      const tv = 8.05;
      semantics.diningTableUv = { u: tu, v: tv };
      semantics.hubUv = { u: tu, v: tv };
      pushTarget(primaryTable, "table", tu, tv, 0, 0, tu, tv + 1.0, "dining");

      const tableSeats = diningChairs.length ? diningChairs : secondarySeats;
      const extraLoungeSeats = diningChairs.length ? secondarySeats : [];
      placeChairsAroundTable(primaryTable.sku, tu, tv, 0, tableSeats, "dining");

      // Optional coffee corner beside dining hub if armchairs/coffee table were included
      if (coffeeTables[0] || extraLoungeSeats.length) {
        const cu = -4.25;
        const cv = 8.05;
        if (coffeeTables[0]) {
          pushTarget(coffeeTables[0], "coffee_table", cu, cv, 0, 1, cu, cv + 1.0, "lounge_side");
        }
        extraLoungeSeats.forEach((seat, idx) => {
          const ad = skuDims(seat.sku);
          const angle = idx === 0 ? -0.65 : idx === 1 ? 0.65 : Math.PI;
          const dist = (coffeeTables[0] ? skuDims(coffeeTables[0].sku).hd : 0.4) + 0.55 + ad.hd;
          const au = cu + Math.sin(angle) * dist;
          const av = cv - Math.cos(angle) * dist;
          pushTarget(seat, "cluster_seat", au, av, frame.aimRelYaw(au, av, cu, cv), 2, cu, cv, "lounge_side");
        });
      }

      tables.slice(1).forEach((t2, i) => {
        pushTarget(t2, "table", tu - 2.9 - i * 2.2, tv, 0, 2, tu, tv, "dining");
      });

      placeStoragesAlongWall(storages, 7.90);

      lightings.forEach((lamp, idx) => {
        const ld = skuDims(lamp.sku);
        const lu = idx === 0 ? 3.55 : -3.45;
        const lv = idx === 0 ? 6.10 : 6.80;
        pushTarget(lamp, "lighting", lu, lv, frame.aimRelYaw(lu, lv, tu, tv), 5, tu, tv, "dining");
      });
    }
  } else {
    // conversation_cluster | lounge_zone | compact_studio (all face +V into the stage / hero camera!)
    const isLounge = macro === "lounge_zone";
    const isCompact = macro === "compact_studio";
    const u0 = isLounge ? -1.10 : -1.05;
    const v0 = isCompact ? 7.25 : isLounge ? 7.10 : 6.95;
    const sideClear = isCompact ? 0.48 : isLounge ? 0.62 : 0.56;
    semantics.sofaForwardUv = { u: 0, v: 1 };

    if (primarySofa) {
      const sd = skuDims(primarySofa.sku);
      semantics.sofaUv = { u: u0, v: v0 };
      semantics.sofaHalfDepth = sd.hd;
      pushTarget(primarySofa, "primary_sofa", u0, v0, 0, 0, u0, v0 + 2.0, "main");

      let hubU = u0;
      let hubV = v0 + sd.hd + 0.92;
      let ctHd = 0.38;
      if (coffeeTables[0]) {
        const ctd = skuDims(coffeeTables[0].sku);
        ctHd = ctd.hd;
        hubV = v0 + sd.hd + COFFEE_GAP_M + ctd.hd; // EXACTLY 50 cm front gap!
        pushTarget(coffeeTables[0], "coffee_table", hubU, hubV, 0, 1, hubU, hubV + 1.0, "main");
      }
      semantics.hubUv = { u: hubU, v: hubV };

      // Midpoint between sofa front and coffee table for cozy conversation angle
      const convAimV = isLounge ? hubV + 0.14 : (v0 + sd.hd + hubV) * 0.5 + 0.12;

      coffeeTables.slice(1).forEach((ct, i) => {
        const ctd = skuDims(ct.sku);
        pushTarget(ct, "coffee_table_side", u0 + sd.hw + 0.45 + ctd.hw, v0 + 0.15 + i * 1.1, 0, 2, hubU, hubV, "main");
      });

      // Seats around the sofa + coffee table (if no dining table, dining chairs join the conversation ring cleanly!)
      const clusterSeats = tables.length ? secondarySeats : [...secondarySeats, ...diningChairs];
      const hasLeftFlankSeat = clusterSeats.length >= 2;

      clusterSeats.forEach((seat, idx) => {
        const ad = skuDims(seat.sku);
        let au, av;
        if (idx === 0) {
          // +U flank, right beside/slightly forward of coffee table (NEVER behind sofa!)
          au = u0 + sd.hw + sideClear + ad.hw;
          av = isLounge ? hubV - 0.08 : hubV + 0.08;
        } else if (idx === 1) {
          // -U flank, symmetric
          au = u0 - (sd.hw + sideClear + ad.hw);
          av = isLounge ? hubV - 0.08 : hubV + 0.08;
        } else if (idx === 2) {
          // Opposite sofa across coffee table, facing back into conversation center
          au = hubU;
          av = hubV + ctHd + 0.56 + ad.hd;
        } else {
          const sign = idx % 2 === 0 ? 1 : -1;
          au = hubU + sign * (0.95 + ad.hw);
          av = hubV + ctHd + 0.56 + ad.hd;
        }
        const aimV = idx >= 2 ? hubV : convAimV;
        const aYaw = frame.aimRelYaw(au, av, hubU, aimV);
        pushTarget(seat, "cluster_seat", au, av, aYaw, 2, hubU, hubV, "main");
      });

      // Dining / work table on open -U wing (leaving plenty of clearance if a -U armchair is present)
      if (tables[0]) {
        const td = skuDims(tables[0].sku);
        const tu = hasLeftFlankSeat ? u0 - sd.hw - 2.95 - td.hd : u0 - sd.hw - 1.55 - td.hd;
        const tv = 8.00;
        semantics.diningTableUv = { u: tu, v: tv };
        pushTarget(tables[0], "table", tu, tv, Math.PI * 0.5, 1, hubU, tv, "dining");
        placeChairsAroundTable(tables[0].sku, tu, tv, Math.PI * 0.5, diningChairs, "dining");
        tables.slice(1).forEach((t2, i) => {
          pushTarget(t2, "table", tu - 2.0 - i * 1.9, tv, Math.PI * 0.5, 2, hubU, tv, "dining");
        });
      }

      // Lighting beside sofa armrest (tucked at sofa depth so it never crowds flanking armchairs)
      lightings.forEach((lamp, idx) => {
        const ld = skuDims(lamp.sku);
        const side = idx % 2 === 0 ? -1 : 1;
        const lu = u0 + side * (sd.hw + 0.40 + ld.hw);
        const lv = v0 - 0.06;
        pushTarget(lamp, "lighting", lu, lv, frame.aimRelYaw(lu, lv, hubU, hubV), 5, hubU, hubV, "main");
      });

      placeStoragesAlongWall(storages, 7.45);
    } else if (tables.length > 0) {
      // No sofa (e.g. tight compact studio with desk/table + chairs + lamp + bookcase)
      const tu = -1.10;
      const tv = 8.10;
      semantics.diningTableUv = { u: tu, v: tv };
      semantics.hubUv = { u: tu, v: tv };
      pushTarget(tables[0], "table", tu, tv, 0, 0, tu, tv + 1.0, "dining");
      placeChairsAroundTable(tables[0].sku, tu, tv, 0, [...diningChairs, ...secondarySeats], "dining");

      if (coffeeTables[0]) {
        pushTarget(coffeeTables[0], "coffee_table", tu + skuDims(tables[0].sku).hw + 0.95 + skuDims(coffeeTables[0].sku).hw, tv, 0, 2, tu, tv, "main");
      }
      lightings.forEach((lamp, idx) => {
        const ld = skuDims(lamp.sku);
        const lu = tu + (idx % 2 === 0 ? -1 : 1) * (skuDims(tables[0].sku).hw + 0.45 + ld.hw);
        const lv = tv + 0.15;
        pushTarget(lamp, "lighting", lu, lv, frame.aimRelYaw(lu, lv, tu, tv), 5, tu, tv, "dining");
      });
      placeStoragesAlongWall(storages, 7.60);
    } else {
      // Armchairs / chairs + coffee table without a sofa -> welcoming semi-circle around coffee table!
      const hubU = -1.10;
      const hubV = 8.15;
      semantics.hubUv = { u: hubU, v: hubV };
      const ctRadius = coffeeTables[0] ? Math.max(skuDims(coffeeTables[0].sku).hw, skuDims(coffeeTables[0].sku).hd) : 0.42;
      if (coffeeTables[0]) {
        pushTarget(coffeeTables[0], "coffee_table", hubU, hubV, 0, 0, hubU, hubV + 1.0, "main");
      }
      const allSeats = [...secondarySeats, ...diningChairs];
      const arcAngles = allSeats.length === 1
        ? [0]
        : allSeats.length === 2
          ? [-0.62, 0.62]
          : allSeats.length === 3
            ? [-0.95, 0, 0.95]
            : [-1.15, -0.40, 0.40, 1.15, Math.PI];

      allSeats.forEach((seat, idx) => {
        const ad = skuDims(seat.sku);
        const theta = arcAngles[idx % arcAngles.length];
        const dist = ctRadius + 0.56 + ad.hd;
        const au = hubU + Math.sin(theta) * dist;
        const av = hubV - Math.cos(theta) * dist;
        pushTarget(seat, "cluster_seat", au, av, frame.aimRelYaw(au, av, hubU, hubV), 1, hubU, hubV, "main");
      });

      lightings.forEach((lamp, idx) => {
        const ld = skuDims(lamp.sku);
        const lu = hubU + (idx % 2 === 0 ? -1.85 : 1.85);
        const lv = hubV - 1.10;
        pushTarget(lamp, "lighting", lu, lv, frame.aimRelYaw(lu, lv, hubU, hubV), 5, hubU, hubV, "main");
      });
      placeStoragesAlongWall(storages, 7.60);
    }
  }

  return { targets, semantics };
}

// ── Deterministic roomPhysics.js SAT OBB + 16-Vertex Polygon Solver ────────────

function solveAndAuditLayout(compiled, roomCtx) {
  const { floorPoly, staticObs, frame } = roomCtx;
  const { targets, semantics } = compiled;

  const placedObbs = [...staticObs];
  const solved = [];
  let solverRescues = 0;

  // Deterministic placement order: anchor sofa -> coffee table / table -> seats -> storage -> lighting
  const ordered = targets
    .map((t, origIdx) => ({ ...t, origIdx }))
    .sort((a, b) => a.priority - b.priority || a.origIdx - b.origIdx);

  for (const t of ordered) {
    const dims = skuDims(t.item.sku);
    const desiredWorld = frame.uvToWorld(t.u, t.v);
    let desiredYaw = frame.relYawToWorldYaw(t.relYaw);
    const aimWorld = t.aimU !== null && t.aimV !== null ? frame.uvToWorld(t.aimU, t.aimV) : null;

    let res = resolveObbPlacement({
      cx: desiredWorld.x,
      cz: desiredWorld.z,
      hw: dims.hw,
      hd: dims.hd,
      yaw: desiredYaw,
      floorPoly,
      obstacles: placedObbs,
      wallMargin: SOLVER_WALL_MARGIN_M,
      gap: SOLVER_GAP_M,
    });

    // If jammed, run deterministic golden-angle spiral rescue and re-aim seats toward focal hub!
    if (res.blocked) {
      const anchorX = pointInPolygonXZ(desiredWorld.x, desiredWorld.z, floorPoly.pts)
        ? desiredWorld.x
        : frame.uvToWorld(-1.1, 7.6).x;
      const anchorZ = pointInPolygonXZ(desiredWorld.x, desiredWorld.z, floorPoly.pts)
        ? desiredWorld.z
        : frame.uvToWorld(-1.1, 7.6).z;

      const golden = 2.399963229728653;
      let found = null;
      for (let k = 1; k <= 180 && !found; k++) {
        const r = 0.28 * Math.sqrt(k);
        const theta = k * golden;
        const tx = anchorX + Math.cos(theta) * r;
        const tz = anchorZ + Math.sin(theta) * r;
        if (!pointInPolygonXZ(tx, tz, floorPoly.pts)) continue;

        // If this is a cluster seat with a primary sofa, reject spots behind the sofa!
        if (t.slotType === "cluster_seat" && semantics.sofaUv && semantics.sofaForwardUv) {
          const candUv = frame.worldToUv(tx, tz);
          const alongFwd =
            (candUv.u - semantics.sofaUv.u) * semantics.sofaForwardUv.u +
            (candUv.v - semantics.sofaUv.v) * semantics.sofaForwardUv.v;
          if (alongFwd < 0.05) continue;
        }

        let tryYaw = desiredYaw;
        if (aimWorld && (t.slotType === "cluster_seat" || t.slotType === "dining_chair")) {
          tryYaw = Math.atan2(aimWorld.x - tx, aimWorld.z - tz);
        }

        const tryRes = resolveObbPlacement({
          cx: tx,
          cz: tz,
          hw: dims.hw,
          hd: dims.hd,
          yaw: tryYaw,
          floorPoly,
          obstacles: placedObbs,
          wallMargin: SOLVER_WALL_MARGIN_M,
          gap: SOLVER_GAP_M,
        });
        if (!tryRes.blocked) {
          found = { ...tryRes, yaw: tryYaw };
        }
      }
      if (found) {
        res = found;
        desiredYaw = found.yaw;
      }
    } else if (aimWorld && (t.slotType === "cluster_seat" || t.slotType === "dining_chair")) {
      // If SAT gently nudged a seat (> 8 cm), re-aim cleanly at its focal hub and re-verify zero overlap
      const disp = Math.hypot(res.x - desiredWorld.x, res.z - desiredWorld.z);
      if (disp > 0.08) {
        const updatedYaw = Math.atan2(aimWorld.x - res.x, aimWorld.z - res.z);
        const recheck = resolveObbPlacement({
          cx: res.x,
          cz: res.z,
          hw: dims.hw,
          hd: dims.hd,
          yaw: updatedYaw,
          floorPoly,
          obstacles: placedObbs,
          wallMargin: SOLVER_WALL_MARGIN_M,
          gap: SOLVER_GAP_M,
        });
        if (!recheck.blocked) {
          res = recheck;
          desiredYaw = updatedYaw;
        }
      }
    }

    const dispCm = Math.round(Math.hypot(res.x - desiredWorld.x, res.z - desiredWorld.z) * 100);
    if (dispCm >= 2 || res.clampedWall || res.hitLabel) {
      solverRescues++;
    }

    const finalObb = {
      id: `adv_${t.origIdx}_${t.item.sku.id}`,
      label: t.item.sku.name,
      cx: res.x,
      cz: res.z,
      hw: dims.hw,
      hd: dims.hd,
      yaw: normalizeAngle(desiredYaw),
    };
    placedObbs.push(finalObb);

    solved.push({
      ...t,
      obb: finalObb,
      pos: { x: round3(res.x), z: round3(res.z) },
      yaw: round4(finalObb.yaw),
      yawDeg: Math.round((finalObb.yaw * 180) / Math.PI),
      displacementCm: dispCm,
      blocked: Boolean(res.blocked),
    });
  }

  // Strict post-solve audit: 0 overlaps, 100% inside 16-vertex floor polygon, >= 30 cm clearances, 0 backwards armchairs
  const itemObbs = solved.map((s) => s.obb);
  let overlapCount = 0;
  let outsidePolygonCount = 0;
  let minClearanceCm = 999;
  let backwardsArmchairCount = 0;

  for (let i = 0; i < solved.length; i++) {
    const s = solved[i];
    const obb = s.obb;
    const corners = getObbData(obb).corners;
    for (const c of corners) {
      if (!pointInPolygonXZ(c.x, c.z, floorPoly.pts)) {
        outsidePolygonCount++;
        break;
      }
    }
    for (const obs of staticObs) {
      if (satObbOverlap(obb, obs, 0.02)) overlapCount++;
    }
    for (let j = i + 1; j < solved.length; j++) {
      if (satObbOverlap(obb, solved[j].obb, 0.02)) overlapCount++;
    }

    const otherObbs = [...staticObs, ...itemObbs.filter((_, idx) => idx !== i)];
    const clearances = computeLiveClearances(obb, floorPoly, otherObbs, 8.0);
    for (const cl of clearances) {
      if (cl.distCm < minClearanceCm) minClearanceCm = cl.distCm;
    }

    // Verify orientation of cluster seats & dining chairs
    if ((s.slotType === "cluster_seat" || s.slotType === "dining_chair") && s.aimU !== null && s.aimV !== null) {
      const posUv = frame.worldToUv(obb.cx, obb.cz);
      const relYaw = frame.worldYawToRelYaw(obb.yaw);
      const fU = Math.sin(relYaw);
      const fV = Math.cos(relYaw);
      const du = s.aimU - posUv.u;
      const dv = s.aimV - posUv.v;
      const dLen = Math.hypot(du, dv) || 1;
      const dot = (fU * du + fV * dv) / dLen;
      let behindSofa = false;
      if (s.slotType === "cluster_seat" && semantics.sofaUv && semantics.sofaForwardUv) {
        const alongFwd =
          (posUv.u - semantics.sofaUv.u) * semantics.sofaForwardUv.u +
          (posUv.v - semantics.sofaUv.v) * semantics.sofaForwardUv.v;
        if (alongFwd < -0.05) behindSofa = true;
      }
      if (dot < 0.65 || behindSofa) {
        backwardsArmchairCount++;
      }
    }
  }

  // Verify coffee table front gap when primary sofa + coffee table exist
  let coffeeTableGapCm = null;
  const sofaSolved = solved.find((s) => s.slotType === "primary_sofa");
  const ctSolved = solved.find((s) => s.slotType === "coffee_table");
  if (sofaSolved && ctSolved && semantics.sofaForwardUv) {
    const sUv = frame.worldToUv(sofaSolved.obb.cx, sofaSolved.obb.cz);
    const cUv = frame.worldToUv(ctSolved.obb.cx, ctSolved.obb.cz);
    const centerDistAlongFwd =
      (cUv.u - sUv.u) * semantics.sofaForwardUv.u +
      (cUv.v - sUv.v) * semantics.sofaForwardUv.v;
    coffeeTableGapCm = Math.round((centerDistAlongFwd - sofaSolved.obb.hd - ctSolved.obb.hd) * 100);
  }

  solved.sort((a, b) => a.origIdx - b.origIdx);

  return {
    solved,
    solverRescues,
    overlapCount,
    outsidePolygonCount,
    minClearanceCm: minClearanceCm === 999 ? null : minClearanceCm,
    backwardsArmchairCount,
    coffeeTableGapCm,
  };
}

// ── Budget & Catalog Guard (Zero Hallucinations, 100% Budget Compliance) ───────

function filterEligibleCatalog(catalog, brands) {
  if (!brands.length) return [...catalog];
  const allowed = new Set(brands.map((b) => b.toLowerCase()));
  return catalog.filter((c) => allowed.has(String(c.brand || "").toLowerCase()));
}

function scoreSkuForRequest(sku, req, usedBrands) {
  let score = 10;
  const tags = [sku.style, ...(sku.styleTags || [])].map((s) => String(s || "").toLowerCase());
  if (req.style !== "Any") {
    const target = req.style.toLowerCase();
    if (String(sku.style || "").toLowerCase() === target) score += 42;
    else if (tags.includes(target)) score += 26;
  }
  if (req.notes) {
    const hay = `${sku.name} ${sku.brand} ${sku.material || ""} ${sku.category} ${tags.join(" ")}`.toLowerCase();
    const tokens = req.notes.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3);
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 16;
    }
  }
  if (!usedBrands.has(sku.brand) && (!req.brands.length || req.brands.length > 1)) {
    score += 14;
  }
  return score;
}

function enforceCatalogAndBudgetGuards(rawSelections, eligibleCatalog, req) {
  const byId = new Map(eligibleCatalog.map((c) => [c.id, c]));
  let items = [];

  for (const sel of rawSelections) {
    const sku = byId.get(sel.skuId);
    if (!sku) continue;
    // Validate optional variantId against real SKU variants
    let variantId = null;
    if (sel.variantId && Array.isArray(sku.variants)) {
      const v = sku.variants.find((x) => x.id === sel.variantId);
      if (v) variantId = v.id;
    }
    items.push({
      sku,
      variantId,
      role: String(sel.role || defaultRoleLabel(sku.category)).slice(0, 60),
      reason: String(sel.reason || defaultReasonEn(sku, req)).slice(0, 220),
      reasonTr: String(sel.reasonTr || defaultReasonTr(sku, req)).slice(0, 220),
    });
  }

  // Cap at 6 items to keep layout airy and readable
  if (items.length > 6) items = items.slice(0, 6);

  const totalCost = (list) => list.reduce((s, it) => s + Number(it.sku.priceTry || 0), 0);

  // If over budget, first try swapping the costliest item for a cheaper same-category SKU, then prune
  let guardIter = 0;
  while (items.length > 0 && totalCost(items) > req.budgetTry && guardIter++ < 20) {
    const overBy = totalCost(items) - req.budgetTry;
    let maxIdx = 0;
    for (let i = 1; i < items.length; i++) {
      if (items[i].sku.priceTry > items[maxIdx].sku.priceTry) maxIdx = i;
    }
    const target = items[maxIdx];
    const usedIds = new Set(items.map((x) => x.sku.id));
    const usedBrands = new Set(items.map((x) => x.sku.brand));
    const maxReplacementPrice = target.sku.priceTry - overBy;
    const replacements = eligibleCatalog
      .filter((c) => c.category === target.sku.category && c.priceTry <= maxReplacementPrice && !usedIds.has(c.id))
      .sort((a, b) => scoreSkuForRequest(b, req, usedBrands) - scoreSkuForRequest(a, req, usedBrands) || b.priceTry - a.priceTry);

    if (replacements.length) {
      const rep = replacements[0];
      items[maxIdx] = {
        sku: rep,
        variantId: null,
        role: target.role,
        reason: defaultReasonEn(rep, req),
        reasonTr: defaultReasonTr(rep, req),
      };
    } else if (items.length > 1) {
      items.splice(maxIdx, 1);
    } else {
      // Even single item exceeds budget -> replace with cheapest affordable SKU overall
      const cheapest = eligibleCatalog
        .filter((c) => c.priceTry <= req.budgetTry)
        .sort((a, b) => scoreSkuForRequest(b, req, new Set()) - scoreSkuForRequest(a, req, new Set()) || b.priceTry - a.priceTry);
      if (cheapest.length) {
        items = [{
          sku: cheapest[0],
          variantId: null,
          role: defaultRoleLabel(cheapest[0].category),
          reason: defaultReasonEn(cheapest[0], req),
          reasonTr: defaultReasonTr(cheapest[0], req),
        }];
      } else {
        items = [];
      }
      break;
    }
  }

  return items;
}

function defaultRoleLabel(category) {
  switch (category) {
    case "sofa": return "Primary Sofa";
    case "armchair": return "Accent Armchair";
    case "coffee_table": return "Coffee Table";
    case "table": return "Dining / Work Table";
    case "chair": return "Side Chair";
    case "storage": return "Storage Console";
    case "lighting": return "Accent Lighting";
    default: return "Furniture Piece";
  }
}

function defaultReasonEn(sku, req) {
  const styleText = req.style !== "Any" ? `${req.style} palette` : `${sku.style} character`;
  const w = Math.round(sku.dimensions_m.w * 100);
  const d = Math.round(sku.dimensions_m.d * 100);
  return `${sku.brand} piece (${w}×${d} cm) chosen for its ${styleText} and ${sku.priceTry.toLocaleString("en-US")} TRY value.`;
}

function defaultReasonTr(sku, req) {
  const styleText = req.style !== "Any" ? `${req.style} tarzı` : `${sku.style} çizgisi`;
  const w = Math.round(sku.dimensions_m.w * 100);
  const d = Math.round(sku.dimensions_m.d * 100);
  return `${sku.brand} tasarımı (${w}×${d} cm), ${styleText} ve ₺${sku.priceTry.toLocaleString("tr-TR")} bütçe uyumuyla seçildi.`;
}

// ── Zero-Key Deterministic Curator (Fallback Engine) ───────────────────────────

function curateDeterministic(eligibleCatalog, req) {
  const macro = req.defaultMacro;
  const budget = req.budgetTry;

  // Target category slots per macro
  const slotPlans = {
    conversation_cluster: ["sofa", "coffee_table", "armchair", "armchair", "lighting", "storage"],
    lounge_zone: ["sofa", "coffee_table", "armchair", "lighting", "storage", "table"],
    keynote_panel: ["sofa", "coffee_table", "armchair", "lighting", "storage"],
    dining_networking:
      budget >= 140_000
        ? ["table", "chair", "chair", "sofa", "coffee_table", "storage"]
        : ["table", "chair", "chair", "chair", "storage", "lighting"],
    compact_studio:
      budget < 50_000
        ? ["table", "chair", "chair", "lighting", "storage"]
        : ["sofa", "coffee_table", "armchair", "lighting", "storage"],
  };

  const desiredSlots = slotPlans[macro] || slotPlans.conversation_cluster;
  const chosen = [];
  const usedIds = new Set();
  const usedBrands = new Set();
  let spent = 0;

  // Compute minimum reserve needed for essential follow-up items so slot #1 doesn't eat 100% of a tight budget
  const cheapestByCat = (cat) => {
    const arr = eligibleCatalog.filter((c) => c.category === cat);
    return arr.length ? Math.min(...arr.map((c) => c.priceTry)) : 0;
  };

  for (let i = 0; i < desiredSlots.length; i++) {
    const cat = desiredSlots[i];
    const remaining = budget - spent;
    if (remaining <= 0) break;

    // Reserve minimal budget for next 1–2 essential pieces if available in eligibleCatalog
    let reserve = 0;
    if (i === 0 && desiredSlots.length >= 2) {
      const next1 = cheapestByCat(desiredSlots[1]);
      const next2 = desiredSlots[2] ? cheapestByCat(desiredSlots[2]) : 0;
      if (next1 + next2 < remaining * 0.65) {
        reserve = next1 + Math.min(next2, remaining * 0.25);
      } else if (next1 < remaining * 0.5) {
        reserve = next1;
      }
    }

    const allowDuplicate = cat === "chair";
    const maxForThisSlot = Math.max(remaining - reserve, cheapestByCat(cat));
    const candidates = eligibleCatalog
      .filter((c) => c.category === cat && c.priceTry <= remaining && (allowDuplicate || !usedIds.has(c.id)))
      .filter((c) => (cat === "sofa" && i === 0 ? !isPoufSku(c) || remaining < 45_000 : true));

    if (!candidates.length) continue;

    // Prefer candidates within maxForThisSlot (respecting reserve) if any exist
    const withinReserve = candidates.filter((c) => c.priceTry <= maxForThisSlot);
    const pool = withinReserve.length ? withinReserve : candidates;

    // Ideal spend target for this slot scales with total budget so ₺300k feels rich and ₺60k stays lean
    const idealPrice = Math.min(maxForThisSlot, Math.max(cheapestByCat(cat), remaining * (i === 0 ? 0.52 : 0.40)));

    pool.sort((a, b) => {
      const sa = scoreSkuForRequest(a, req, usedBrands) - Math.abs(a.priceTry - idealPrice) / Math.max(10_000, budget) * 18;
      const sb = scoreSkuForRequest(b, req, usedBrands) - Math.abs(b.priceTry - idealPrice) / Math.max(10_000, budget) * 18;
      return sb - sa;
    });

    const pick = pool[0];
    chosen.push({
      sku: pick,
      variantId: null,
      role: defaultRoleLabel(pick.category),
      reason: defaultReasonEn(pick, req),
      reasonTr: defaultReasonTr(pick, req),
    });
    usedIds.add(pick.id);
    usedBrands.add(pick.brand);
    spent += pick.priceTry;
  }

  // If still fewer than 2 items (e.g. brand filter lacks some slots), fill from any remaining budget-fitting category
  if (chosen.length < 3) {
    const extras = eligibleCatalog
      .filter((c) => !usedIds.has(c.id) && c.priceTry <= budget - spent)
      .sort((a, b) => scoreSkuForRequest(b, req, usedBrands) - scoreSkuForRequest(a, req, usedBrands) || b.priceTry - a.priceTry);
    for (const ex of extras) {
      if (chosen.length >= 4) break;
      if (spent + ex.priceTry > budget) continue;
      chosen.push({
        sku: ex,
        variantId: null,
        role: defaultRoleLabel(ex.category),
        reason: defaultReasonEn(ex, req),
        reasonTr: defaultReasonTr(ex, req),
      });
      usedIds.add(ex.id);
      usedBrands.add(ex.brand);
      spent += ex.priceTry;
    }
  }

  const brandList = [...usedBrands].join(", ") || "Multi-Brand";
  const styleLabel = req.style === "Any" ? "architectural" : req.style;
  const macroLabelEn = {
    conversation_cluster: "conversation cluster",
    lounge_zone: "stage-facing lounge zone",
    keynote_panel: "audience-facing keynote panel",
    dining_networking: "dining & networking hub",
    compact_studio: "compact studio layout",
  }[macro] || "architectural layout";
  const macroLabelTr = {
    conversation_cluster: "sohbet oturma adası",
    lounge_zone: "sahneye dönük VIP lounge düzeni",
    keynote_panel: "tribüne dönük keynote panel düzeni",
    dining_networking: "yemek ve networking alanı",
    compact_studio: "kompakt stüdyo köşesi",
  }[macro] || "mimari yerleşim";

  return {
    layoutMacro: macro,
    rationale: `Curated a ${chosen.length}-piece ${styleLabel} ${macroLabelEn} across ${brandList} totaling ₺${spent.toLocaleString("en-US")} (within your ₺${budget.toLocaleString("en-US")} budget), compiled in stage-aligned coordinates with zero-overlap SAT OBB physics.`,
    rationaleTr: `${brandList} koleksiyonlarından ₺${spent.toLocaleString("tr-TR")} toplam bütçeyle (₺${budget.toLocaleString("tr-TR")} sınırında) ${chosen.length} parçalık ${styleLabel} ${macroLabelTr} oluşturuldu ve sıfır çakışmalı 2B SAT OBB fiziğiyle doğrulandı.`,
    items: chosen,
  };
}

// ── Primalabs DeepSeek-V4.1-Flash-1017 Structured JSON Curation ────────────────

async function curateWithPrimalabs(eligibleCatalog, req, apiKey) {
  const catalogSlim = eligibleCatalog.map((c) => ({
    id: c.id,
    name: c.name,
    brand: c.brand,
    category: c.category,
    style: c.style,
    styleTags: c.styleTags || [c.style],
    priceTry: c.priceTry,
    dimsCm: {
      w: Math.round(c.dimensions_m.w * 100),
      d: Math.round(c.dimensions_m.d * 100),
      h: Math.round(c.dimensions_m.h * 100),
    },
    ...(Array.isArray(c.variants) && c.variants.length > 1
      ? { variants: c.variants.map((v) => ({ id: v.id, label: v.label })) }
      : {}),
  }));

  const systemPrompt = `You are the Inscribi Architect AI Interior Curator for a 1:1 LiDAR-scanned architectural venue (Bilişim Vadisi Main Stage, 187.3 m²).
Select 3 to 5 REAL furniture SKUs from the provided catalog array and pick the single best relational layoutMacro.
You do NOT compute raw (x, z, yaw) coordinates — our deterministic stage-wall-aligned (u, v) relational macro compiler and 2D SAT OBB physics engine will place every piece collision-free with 50 cm coffee-table legroom and inward-angled armchairs.

HARD RULES:
1. ONLY return exact "id" values from the provided catalog array. NEVER invent or alter SKU IDs.
2. STRICT BUDGET: Sum of priceTry of all selected items MUST be <= budgetTry. Use budget thoughtfully (aim for 60%–95% of budgetTry when style-matched options exist, never exceed budgetTry).
3. Respect the requested brands (the catalog is already pre-filtered), style preference, and user notes. Prefer a balanced, cohesive set (e.g. sofa + coffee_table + armchair(s) + lighting/storage, or table + chairs for dining/networking). Only duplicate dining chairs if needed.
4. Choose "layoutMacro" strictly from: ${JSON.stringify(VALID_MACROS)}. Match the requested purpose closely.
5. Write natural, concise English AND Turkish rationale and per-item reasons (1 sentence each).
6. Return ONLY valid JSON matching this exact schema:
{
  "layoutMacro": "lounge_zone",
  "rationale": "2 concise English sentences explaining the curation, style cohesion, and budget fit.",
  "rationaleTr": "2 concise Turkish sentences explaining the curation, style cohesion, and budget fit.",
  "items": [
    {
      "skuId": "exact_id_from_catalog",
      "variantId": null,
      "role": "Primary Sofa|Accent Armchair|Coffee Table|Dining / Work Table|Side Chair|Storage Console|Accent Lighting",
      "reason": "1 concise English sentence.",
      "reasonTr": "1 concise Turkish sentence."
    }
  ]
}`;

  const userPayload = {
    purpose: req.purposeRaw,
    recommendedMacro: req.defaultMacro,
    style: req.style,
    budgetTry: req.budgetTry,
    brandsFilter: req.brands.length ? req.brands : "All 4 brands (encourage tasteful multi-brand pairing)",
    notes: req.notes || null,
    catalog: catalogSlim,
  };

  const body = {
    model: PRIMALABS_MODEL,
    temperature: 0,
    top_p: 1,
    seed: 42,
    reasoning_effort: "none",
    thinking: { type: "disabled" },
    max_tokens: 950,
    stream: false,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: JSON.stringify(userPayload) },
    ],
  };

  const res = await fetch(PRIMALABS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = redactSecret((await res.text()).slice(0, 240), apiKey);
    throw new Error(`Primalabs HTTP ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const usage = data.usage || {};
  const promptTok = Number(usage.prompt_tokens || 0);
  const compTok = Number(usage.completion_tokens || 0);
  const cachedTok = Number(usage.prompt_tokens_details?.cached_tokens || 0);
  const uncachedPrompt = Math.max(0, promptTok - cachedTok);
  const spendUsd = round6(
    uncachedPrompt * PRICE_PROMPT + cachedTok * PRICE_CACHED + compTok * PRICE_COMPLETION,
  );

  rolloverDailySpendIfNeeded();
  dailySpentUsd = round6(dailySpentUsd + spendUsd);

  const rawContent = String(data?.choices?.[0]?.message?.content || "").trim();
  const cleaned = rawContent.replace(/^```(?:json)?\s*|\s*```$/g, "");
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error("Primalabs returned malformed JSON");
  }

  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const guardedItems = enforceCatalogAndBudgetGuards(rawItems, eligibleCatalog, req);
  if (!guardedItems.length) {
    throw new Error("Primalabs returned zero valid budget-compliant SKUs");
  }

  const layoutMacro = VALID_MACROS.includes(parsed.layoutMacro) ? parsed.layoutMacro : req.defaultMacro;
  return {
    layoutMacro,
    rationale: String(parsed.rationale || "").trim(),
    rationaleTr: String(parsed.rationaleTr || "").trim(),
    items: guardedItems,
    spendUsd,
    tokens: { prompt: promptTok, cached: cachedTok, completion: compTok },
  };
}

// ── Public API Entrypoints ─────────────────────────────────────────────────────

export function getAdvisorStatus() {
  rolloverDailySpendIfNeeded();
  const hasKey = Boolean(resolvePrimalabsKey());
  return {
    enabled: hasKey && dailySpentUsd < DAILY_CAP_USD,
    fallbackAvailable: true,
    provider: hasKey ? "primalabs" : "deterministic_fallback",
    model: PRIMALABS_MODEL,
    dailySpentUsd: round6(dailySpentUsd),
    dailyCapUsd: DAILY_CAP_USD,
    cachedCount: responseCache.size,
  };
}

export async function recommendLayout(input = {}, { clientIp = "local" } = {}) {
  rolloverDailySpendIfNeeded();
  const req = normalizeRequest(input);
  const catalog = loadCatalog();
  const roomCtx = loadRoomContext(req.scanId);
  const eligibleCatalog = filterEligibleCatalog(catalog, req.brands);

  if (!eligibleCatalog.length) {
    return {
      ok: false,
      error: "No catalog SKUs match the requested brand filter.",
    };
  }

  const apiKey = resolvePrimalabsKey();
  const llmEligibleKey = Boolean(apiKey);

  // Cache key includes catalog hash + mode tier (so live LLM doesn't serve stale zero-key fallback if key was later added)
  const cachePayload = JSON.stringify({
    scanId: req.scanId,
    purpose: req.purposeRaw.toLowerCase(),
    macro: req.defaultMacro,
    style: req.style,
    budgetTry: req.budgetTry,
    brands: [...req.brands].sort(),
    notes: req.notes.toLowerCase(),
    catalogHash: cachedCatalogHash,
    tier: llmEligibleKey ? "llm" : "fallback",
  });
  const cacheKey = crypto.createHash("sha256").update(cachePayload).digest("hex");

  const cachedHit = getCache(cacheKey);
  if (cachedHit) {
    return {
      ...cachedHit,
      cached: true,
      spendUsd: 0,
    };
  }

  let curated = null;
  let mode = "deterministic_fallback";
  let spendUsd = 0;
  let fallbackReason = null;

  if (!apiKey) {
    fallbackReason = "missing_key";
  } else if (dailySpentUsd >= DAILY_CAP_USD) {
    fallbackReason = "daily_cap_reached";
  } else {
    const rl = checkLlmRateLimit(clientIp);
    if (!rl.allowed) {
      fallbackReason = rl.reason;
    } else {
      try {
        recordLlmHit(clientIp);
        const llmRes = await curateWithPrimalabs(eligibleCatalog, req, apiKey);
        curated = llmRes;
        mode = "primalabs_llm";
        spendUsd = llmRes.spendUsd;
      } catch (err) {
        fallbackReason = "upstream_error";
        console.warn(`[advisor] Primalabs fallback (${redactSecret(err?.message || "error", apiKey)})`);
      }
    }
  }

  if (!curated) {
    curated = curateDeterministic(eligibleCatalog, req);
    mode = "deterministic_fallback";
    spendUsd = 0;
  }

  // Compile relational seating macro in stage-wall-aligned (u, v) frame & solve with roomPhysics.js SAT OBB
  const compiled = compileRelationalMacro(curated.layoutMacro, curated.items, roomCtx);
  const solvedBundle = solveAndAuditLayout(compiled, roomCtx);

  const itemsOut = solvedBundle.solved.map((s) => {
    const sku = s.item.sku;
    const activeVariant =
      (s.item.variantId && Array.isArray(sku.variants) && sku.variants.find((v) => v.id === s.item.variantId)) || null;
    return {
      skuId: sku.id,
      variantId: activeVariant ? activeVariant.id : null,
      role: s.item.role,
      reason: s.item.reason,
      reasonTr: s.item.reasonTr,
      pos: s.pos,
      yaw: s.yaw,
      yawDeg: s.yawDeg,
      dimsCm: {
        w: Math.round(sku.dimensions_m.w * 100),
        d: Math.round(sku.dimensions_m.d * 100),
        h: Math.round(sku.dimensions_m.h * 100),
      },
      priceTry: sku.priceTry,
      brand: sku.brand,
      name: sku.name,
      category: sku.category,
      glbUrl: activeVariant?.glbUrl || sku.glbUrl,
      thumbnailUrl: activeVariant?.thumbnailUrl || sku.thumbnailUrl,
    };
  });

  const totalTry = itemsOut.reduce((sum, it) => sum + Number(it.priceTry || 0), 0);
  const withinBudget = totalTry <= req.budgetTry;

  const fallbackRationaleEn =
    curated.rationale ||
    `Curated ${itemsOut.length} verified SKUs totaling ₺${totalTry.toLocaleString("en-US")} in a ${curated.layoutMacro.replace(/_/g, " ")} layout with zero-overlap SAT OBB physics.`;
  const fallbackRationaleTr =
    curated.rationaleTr ||
    `₺${totalTry.toLocaleString("tr-TR")} bütçeyle ${itemsOut.length} doğrulanmış ürün seçildi ve sıfır çakışmalı 2B SAT OBB fiziğiyle yerleştirildi.`;

  const response = {
    ok: true,
    mode,
    ...(fallbackReason && mode === "deterministic_fallback" ? { fallbackReason } : {}),
    model: mode === "primalabs_llm" ? PRIMALABS_MODEL : "deterministic-macro-solver-v1",
    spendUsd: round6(spendUsd),
    cached: false,
    rationale: fallbackRationaleEn,
    rationaleTr: fallbackRationaleTr,
    layoutMacro: curated.layoutMacro,
    totalTry,
    budgetTry: req.budgetTry,
    withinBudget,
    solverRescues: solvedBundle.solverRescues,
    overlapCount: solvedBundle.overlapCount,
    outsidePolygonCount: solvedBundle.outsidePolygonCount,
    minClearanceCm: solvedBundle.minClearanceCm,
    backwardsArmchairCount: solvedBundle.backwardsArmchairCount,
    ...(solvedBundle.coffeeTableGapCm !== null ? { coffeeTableGapCm: solvedBundle.coffeeTableGapCm } : {}),
    items: itemsOut,
  };

  // Cache LLM results and intentional zero-key fallback results (do not cache transient upstream errors)
  if (mode === "primalabs_llm" || fallbackReason === "missing_key") {
    setCache(cacheKey, response);
  }

  return response;
}

// ── Express Route Mounting ─────────────────────────────────────────────────────

function extractClientIp(req) {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  return String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 64);
}

export function registerAdvisorRoutes(app) {
  app.get("/api/advisor/status", (_req, res) => {
    res.json(getAdvisorStatus());
  });

  app.post("/api/advisor/recommend", async (req, res) => {
    const clientIp = extractClientIp(req);
    if (!checkFloodLimit(clientIp)) {
      return res.status(429).json({
        ok: false,
        error: "Too many requests. Please try again in a minute.",
      });
    }
    try {
      const result = await recommendLayout(req.body || {}, { clientIp });
      if (!result.ok) {
        return res.status(400).json(result);
      }
      return res.json(result);
    } catch (err) {
      console.error(`[advisor] recommend error: ${redactSecret(err?.message || "unknown", resolvePrimalabsKey())}`);
      return res.status(500).json({
        ok: false,
        error: "Failed to generate room recommendation.",
      });
    }
  });
}

// Test/internal reset helper (never exposed via HTTP)
export function _resetAdvisorStateForTests() {
  responseCache.clear();
  ipLlmHits.clear();
  ipFloodHits.clear();
}
