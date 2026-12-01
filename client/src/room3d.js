// Room3D V4.1 — 100% Real-Time 60 FPS Pure-Three.js 1:1 Bilişim Vadisi Main Stage Digital Twin
// Modular zones (zone_shell, zone_bleachers, zone_stage_props) + 43 movable venue assets + multi-brand catalog + 3D rotation gizmo + Live QR.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { toMat4, enumKey } from "./scene/roomplan.js";
import {
  buildFloorPolygonWorld,
  buildStaticObstaclesWorld,
  clampPointToFloorPolygon,
  pointInPolygonXZ,
  satObbOverlap,
  resolveObbPlacement,
  computeLiveClearances,
} from "./scene/roomPhysics.js";
import {
  detectInitialLang,
  saveLang,
  createTranslator,
  translateCategory,
  translateStyle,
  localizeVenueLabel,
} from "./i18n.js";
import { SURFACE_PRESETS, createSurfacesController } from "./scene/surfaces.js";
import { createDaylightController } from "./scene/daylight.js";
import { evaluateDoorwayFit } from "./scene/doorwayFit.js";
import { createShopHome } from "./shopHome.js";

// Dynamic Vite glob for scan-scoped pure-Three.js architectural zone modules (zero cross-room bleed)
const ZONE_MODULES = import.meta.glob("./zones/*/*.js");

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const rawScanParam = params.get("scan") || "";
const SCAN_ID = (rawScanParam && rawScanParam !== "1" && rawScanParam !== "modal")
  ? rawScanParam
  : "scan_20261128T194021Z";
const SCAN_BASE = `/scans/${SCAN_ID}`;
const ASSETS_BASE = `${SCAN_BASE}/room3d_assets`;

// Built-in architectural slots for the active Bilişim Vadisi Main Stage scan
const BUILTIN_ARCHITECTURAL_SLOTS = SCAN_ID === "scan_20261128T194021Z"
  ? new Set([2, 22, 28, 33])
  : new Set();

// ---- Renderer, Scene, PMREM Room Environment
const canvas = $("viewport");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.90;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfd5dc);
scene.environmentIntensity = 0.50;

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
pmrem.dispose();

// ---- Cameras: Perspective (Walk + Orbit + Compare) & Orthographic (Top-Down Plan)
const perspCam = new THREE.PerspectiveCamera(56, 16 / 10, 0.05, 120);
const orthoCam = new THREE.OrthographicCamera(-6, 6, 4, -4, 0.1, 60);
let activeCamera = perspCam;

const orbitControls = new OrbitControls(perspCam, canvas);
orbitControls.enableDamping = true;
orbitControls.dampingFactor = 0.08;
orbitControls.maxPolarAngle = Math.PI * 0.495;
orbitControls.minDistance = 0.9;
orbitControls.maxDistance = 13.5;

// ---- Post-Processing Composer (Real-Time 60 FPS GTAO + ACES OutputPass)
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, perspCam);
composer.addPass(renderPass);

const gtaoPass = new GTAOPass(scene, perspCam, 1024, 640);
gtaoPass.output = GTAOPass.OUTPUT.Default;
gtaoPass.blendIntensity = 0.56;
gtaoPass.updateGtaoMaterial({
  radius: 0.44,
  distanceExponent: 1.5,
  thickness: 0.85,
  scale: 1.0,
  samples: 12,
  distanceFallOff: 1.0,
});
gtaoPass.updatePdMaterial({
  lumaPhi: 10,
  depthPhi: 2,
  normalPhi: 3,
  radius: 6,
  radiusExponent: 2,
  rings: 2,
  samples: 12,
});
composer.addPass(gtaoPass);
composer.addPass(new OutputPass());

const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const glbCache = new Map();

// ---- Global App State
const state = {
  room: null,
  meta: null,
  manifest: null,
  extractedManifest: null,
  palette: null,
  floorY: -1.386,
  ceilY: 0.988,
  roomBounds: new THREE.Box3(),
  roomCenter: new THREE.Vector3(),

  camMode: "walk",        // "walk" | "orbit" | "plan" | "compare"
  surfaceMode: "twin",    // "twin" | "pbr" | "photo"
  aoEnabled: true,
  roomCleared: false,
  lang: detectInitialLang(location.search),
  presetsVisible: params.get("presets") === "1",
  qrVisible: params.get("qr") === "1",
  catalogCategory: "all",
  catalogStyle: "all",
  catalogBrand: "all",
  catalogSort: "featured",
  catalogPinned: false,
  roomDisplayName: SCAN_ID === "scan_20261128T133901Z" ? "Bilişim Vadisi Hall" : "Bilişim Vadisi Main Stage",
  roomSummaryLabel: "",
  selectedVariantBySku: new Map(),
  coveredSlots: new Set(BUILTIN_ARCHITECTURAL_SLOTS),
  loadedZones: [],
  hasZoneShell: false,
  hasZoneLighting: false,

  // Walk camera state
  walkYaw: 0,
  walkPitch: -0.14,
  walkPos: new THREE.Vector3(),
  walkKeys: new Set(),
  isLooking: false,
  pointerDownPos: { x: 0, y: 0 },
  didDrag: false,

  // Plan pan/zoom state
  planCenter: new THREE.Vector3(),
  planHalfH: 6.35,
  isPanningPlan: false,

  // Matched-Camera Compare state (zero-person verified hero poses on Bilişim Vadisi Main Stage)
  compareFrames: [
    { idx: 176, labelKey: "compareFrame176", label: "f176 Amphitheater" },
    { idx: 38,  labelKey: "compareFrame38",  label: "f038 Hackathon Banner" },
    { idx: 135, labelKey: "compareFrame135", label: "f135 Audience Rows" },
    { idx: 189, labelKey: "compareFrame189", label: "f189 Bleachers" },
    { idx: 220, labelKey: "compareFrame220", label: "f220 Glass Lobby" },
  ],
  compareFrameIdx: 176,
  compareSplitPct: 50,
  compareImgCache: new Map(),
  draggingCompare: false,

  // Scene groups
  roomGroup: new THREE.Group(),
  defaultLightsGroup: new THREE.Group(),
  twinLightsGroup: new THREE.Group(),
  shellGroup: new THREE.Group(),       // Clean PBR / Photo-Projected fallback shell
  twinZonesGroup: new THREE.Group(),   // Pure-Three.js 1:1 Real Twin modules (zone_shell + zone_bleachers + zone_stage_props)
  twinCeilingMeshes: [],
  slotsGroup: new THREE.Group(),       // Sleek dashed floor footprints for freestanding slots ONLY
  extractedGroup: new THREE.Group(),   // Real hall freestanding objects (all movable!)
  extraPropsGroup: new THREE.Group(),  // Real hall indoor planters (all movable!)
  movablePropsGroup: new THREE.Group(),// Movable stage props (banners, lectern, mixer, reception, sculptures)
  placedGroup: new THREE.Group(),      // User-placed multi-brand catalog furniture
  selectionGroup: new THREE.Group(),
  rotateHandleGroup: new THREE.Group(),// Visible IKEA-style 3D curved rotation handle around selected piece
  hoverGroup: new THREE.Group(),
  rulersGroup: new THREE.Group(),      // Live Studio 3D cm dimension & wall-clearance lines

  wallEntries: [],
  floorMesh: null,
  floorPbrMat: null,
  floorPhotoMat: null,
  ceilingGroup: null,
  planWallCaps: null,
  floorPoly: null,                     // Exact 16-corner world-XZ room polygon for strict boundary clamping
  staticObstacles: [],                 // Static architectural OBBs (bleachers + oak column #02)
  showRulers: true,
  showPriceTags: true,
  shopHome: null,
  lastShopOpen: false,
  activePresetId: "default",
  presetRunId: 0,

  objectEntries: [],   // RoomPlan slot entries
  hoveredObjectIdx: null,
  sceneAssets: [],     // Unified registry of ALL movable existing room assets (chairs, plants, stage props)
  activeAssetId: null, // Selected existing room asset id (mutually exclusive with activePlacedUid)

  // Catalog & placements
  catalog: [],
  selectedCatalogId: null,
  selectedObjectIdx: null,
  placedItems: [],
  activePlacedUid: null,

  // Floor dragging, 3D rotation handle dragging & touch long-press lift-and-drag state
  draggingPlaced: null,
  draggingEntity: null, // { type: "placed" | "asset", ref }
  rotatingEntity: null, // { type, key, label, ref, startPointerAngle, startYaw, handleSide }
  rotateHover: false,
  blockedFlashTimer: null,
  dragOffset: new THREE.Vector3(),
  dragPlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.386),
  lastPointerPos: { x: 0, y: 0 },
  longPressTimer: null,
  longPressTarget: null,
  longPressPointerId: null,
  lastBlockedToastAt: 0,

  // Live FPS tracking
  fpsFrames: 0,
  fpsLast: performance.now(),
  fps: 60,

  // Room & Light (Surfaces + Simulated Istanbul Daylight) & AI Designer state
  surfacesCtrl: null,
  daylightCtrl: null,
  roomLightTab: "surfaces",
  aiState: {
    purpose: "lounge_zone",
    style: "any",
    budgetTry: 150000,
    brands: new Set(),
    notes: "",
    loading: false,
    result: null,
  },
  // Mobile Minecraft-style virtual walk joystick & first-visit clarity banner
  joystick: { active: false, pointerId: null, x: 0, y: 0 },
  welcomeDismissed: false,
};

scene.add(state.roomGroup);
state.roomGroup.add(state.defaultLightsGroup);
state.roomGroup.add(state.twinLightsGroup);
state.roomGroup.add(state.shellGroup);
state.roomGroup.add(state.twinZonesGroup);
state.roomGroup.add(state.slotsGroup);
state.roomGroup.add(state.extractedGroup);
state.roomGroup.add(state.extraPropsGroup);
state.roomGroup.add(state.movablePropsGroup);
state.roomGroup.add(state.placedGroup);
scene.add(state.hoverGroup);
scene.add(state.selectionGroup);
scene.add(state.rotateHandleGroup);
scene.add(state.rulersGroup);

// ---- Locale-Aware Translator, Brand Logos, Custom Dropdowns, Welcome Banner & Mobile Joystick Helpers
const t = createTranslator(() => state.lang);

const BRAND_LOGO_MAP = {
  Mudo: { src: "/logos/mudo.svg", cls: "lg-mudo" },
  Vivense: { src: "/logos/vivense.svg", cls: "lg-vivense" },
  "Tepe Home": { src: "/logos/tepehome.svg", cls: "lg-tepe" },
  Kelebek: { src: "/logos/kelebek.png", cls: "lg-kelebek" },
};

function brandLogoHtml(brand, extraCls = "") {
  const info = BRAND_LOGO_MAP[brand];
  if (!info) return `<span class="mc-brand">${brand || ""}</span>`;
  return `<img class="brand-lg ${info.cls}${extraCls ? ` ${extraCls}` : ""}" src="${info.src}" alt="${brand}" decoding="async">`;
}

function getItemName(item) {
  if (!item) return "";
  return (state.lang === "tr" && item.nameTr) ? item.nameTr : (item.name || item.id || "");
}

function getItemMaterial(item) {
  if (!item) return "";
  return (state.lang === "tr" && item.materialTr) ? item.materialTr : (item.material || "");
}

function getVenueLabel(raw) {
  return localizeVenueLabel(raw, state.lang);
}

// ---- Unified Custom Dropdown Engine (Replaces native OS <select> everywhere with zero clipping)
const customSelectRegistry = new Map();

function closeAllCustomSelects(exceptSelect = null) {
  for (const [sel, rec] of customSelectRegistry.entries()) {
    if (sel === exceptSelect) continue;
    rec.wrap.classList.remove("open");
    rec.menu.classList.remove("open");
    rec.trigger.setAttribute("aria-expanded", "false");
  }
}

function positionCustomSelectMenu(rec) {
  const r = rec.trigger.getBoundingClientRect();
  const menu = rec.menu;
  const estH = Math.min(260, Math.max(88, (rec.select.options.length || 3) * 34 + 10));
  const spaceBelow = window.innerHeight - r.bottom - 12;
  const openUp = spaceBelow < estH && r.top > estH + 12;
  const minW = Math.max(Math.round(r.width), rec.minWidth || 168);
  const left = Math.max(10, Math.min(r.left, window.innerWidth - minW - 10));
  menu.style.minWidth = `${minW}px`;
  menu.style.left = `${Math.round(left)}px`;
  if (openUp) {
    menu.style.top = "auto";
    menu.style.bottom = `${Math.round(window.innerHeight - r.top + 6)}px`;
  } else {
    menu.style.bottom = "auto";
    menu.style.top = `${Math.round(r.bottom + 6)}px`;
  }
}

function syncCustomSelect(selectEl) {
  const rec = customSelectRegistry.get(selectEl);
  if (!rec) return;
  if (selectEl.title) rec.trigger.title = selectEl.title;
  const opts = [...selectEl.options];
  const activeOpt = opts.find((o) => o.value === selectEl.value) || opts[0];
  const lblHtml = activeOpt
    ? (rec.brandLogos && BRAND_LOGO_MAP[activeOpt.value]
      ? `${brandLogoHtml(activeOpt.value)}<span>${activeOpt.textContent}</span>`
      : `<span>${activeOpt.textContent}</span>`)
    : "";
  rec.labelSpan.innerHTML = lblHtml;

  rec.menu.innerHTML = "";
  for (const o of opts) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "csel-opt" + (o.value === selectEl.value ? " selected" : "");
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(o.value === selectEl.value));
    const logoPrefix = rec.brandLogos && BRAND_LOGO_MAP[o.value] ? brandLogoHtml(o.value) : "";
    btn.innerHTML = `
      <span class="csel-opt-main">${logoPrefix}<span>${o.textContent}</span></span>
      <svg class="csel-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>
    `;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (selectEl.value !== o.value) {
        selectEl.value = o.value;
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
      }
      syncCustomSelect(selectEl);
      closeAllCustomSelects();
      rec.trigger.focus();
    });
    rec.menu.appendChild(btn);
  }
}

function syncAllCustomSelects() {
  for (const sel of customSelectRegistry.keys()) syncCustomSelect(sel);
}

function enhanceCustomSelect(selectEl, { presetStyle = false, brandLogos = false, minWidth = 172 } = {}) {
  if (!selectEl || customSelectRegistry.has(selectEl)) return;
  const wrap = document.createElement("div");
  wrap.className = "csel" + (presetStyle ? " csel-preset" : "");
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "csel-trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  if (selectEl.getAttribute("aria-label")) trigger.setAttribute("aria-label", selectEl.getAttribute("aria-label"));
  if (selectEl.title) trigger.title = selectEl.title;
  const labelSpan = document.createElement("span");
  labelSpan.className = "csel-trigger-lbl";
  const chev = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chev.setAttribute("class", "csel-chev");
  chev.setAttribute("viewBox", "0 0 24 24");
  chev.innerHTML = `<path d="m6 9 6 6 6-6"/>`;
  trigger.append(labelSpan, chev);

  const menu = document.createElement("div");
  menu.className = "csel-menu";
  menu.setAttribute("role", "listbox");
  if (selectEl.id) menu.dataset.forSelect = selectEl.id;
  document.body.appendChild(menu);

  selectEl.classList.add("csel-native");
  selectEl.tabIndex = -1;
  selectEl.parentNode.insertBefore(wrap, selectEl);
  wrap.appendChild(trigger);
  wrap.appendChild(selectEl);

  const rec = { select: selectEl, wrap, trigger, labelSpan, menu, brandLogos, minWidth };
  customSelectRegistry.set(selectEl, rec);

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !wrap.classList.contains("open");
    closeAllCustomSelects(willOpen ? selectEl : null);
    if (willOpen) {
      syncCustomSelect(selectEl);
      positionCustomSelectMenu(rec);
      wrap.classList.add("open");
      menu.classList.add("open");
      trigger.setAttribute("aria-expanded", "true");
    } else {
      closeAllCustomSelects();
    }
  });
  trigger.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!wrap.classList.contains("open")) trigger.click();
      const first = menu.querySelector(".csel-opt.selected") || menu.querySelector(".csel-opt");
      first?.focus();
    } else if (e.key === "Escape") {
      closeAllCustomSelects();
    }
  });
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll(".csel-opt")];
    const idx = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeAllCustomSelects();
      trigger.focus();
    }
  });

  syncCustomSelect(selectEl);
}

// ---- Storefront / Overlay State & Mobile Joystick Visibility
function dismissWelcomeBanner() {
  state.welcomeDismissed = true;
}

function isAnyOverlayOpen() {
  return Boolean(
    state.shopHome?.isOpen()
    || $("scanOwnRoomModal")?.classList.contains("open")
    || $("catalogPopover")?.classList.contains("open")
    || $("inRoomPopover")?.classList.contains("open")
    || $("roomLightPopover")?.classList.contains("open")
    || $("aiDesignerPopover")?.classList.contains("open")
    || $("summaryModal")?.classList.contains("open")
    || $("pipelineDrawer")?.classList.contains("open")
    || $("qrModal")?.classList.contains("open")
  );
}

function updateMobileJoystickVisibility() {
  const isMobileEnv = window.matchMedia("(max-width: 820px)").matches
    || window.matchMedia("(pointer: coarse)").matches
    || params.get("joy") === "1";
  const show = isMobileEnv && state.camMode === "walk" && !isAnyOverlayOpen();
  document.body.classList.toggle("mobile-joy-visible", show);
  const floatOpen = Boolean($("floatingItemBar")?.classList.contains("show"));
  document.body.classList.toggle("mobile-float-open", floatOpen);
  if (!show && state.joystick.active) {
    state.joystick.active = false;
    state.joystick.pointerId = null;
    state.joystick.x = 0;
    state.joystick.y = 0;
    $("joyRing")?.classList.remove("active");
    if ($("joyKnob")) $("joyKnob").style.transform = "translate3d(0, 0, 0)";
  }
}

function syncPresetsVisibility() {
  const sel = $("presetSelect");
  const rec = sel ? customSelectRegistry.get(sel) : null;
  const roomSel = $("roomSwitcherSelect");
  const roomRec = roomSel ? customSelectRegistry.get(roomSel) : null;
  if (rec) rec.wrap.style.display = state.presetsVisible ? "inline-flex" : "none";
  else if (sel) sel.style.display = state.presetsVisible ? "inline-block" : "none";
  if (roomRec) roomRec.wrap.style.display = state.presetsVisible ? "none" : "inline-flex";
  else if (roomSel) roomSel.style.display = state.presetsVisible ? "none" : "inline-block";
}

function setPresetsVisible(show) {
  state.presetsVisible = !!show;
  syncPresetsVisibility();
}

function syncQrVisibility() {
  const btn = $("btnLiveQr");
  if (btn) btn.style.display = state.qrVisible ? "inline-flex" : "none";
}

function setQrVisible(show) {
  state.qrVisible = !!show;
  syncQrVisibility();
}

function applyLanguage(lang, persist = false) {
  state.lang = lang === "tr" ? "tr" : "en";
  if (persist) saveLang(state.lang);
  document.documentElement.lang = state.lang;
  document.title = t("pageTitle");

  state.roomDisplayName = SCAN_ID === "scan_20261128T133901Z" ? t("roomHall") : t("roomMainStage");

  for (const el of document.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of document.querySelectorAll("[data-i18n-html]")) {
    el.innerHTML = t(el.dataset.i18nHtml);
  }
  for (const el of document.querySelectorAll("[data-i18n-title]")) {
    el.title = t(el.dataset.i18nTitle);
  }
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  }
  for (const b of document.querySelectorAll("#langSwitch .lang-btn")) {
    const active = b.dataset.lang === state.lang;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  }
  const pinBtn = $("btnPinCatalog");
  if (pinBtn) pinBtn.textContent = t(state.catalogPinned ? "btnPinned" : "btnPin");
  const bay99 = state.objectEntries.find((o) => o.index === 99);
  if (bay99) bay99.label = t("stageCenterBay");
  if ($("fpsPill")) $("fpsPill").textContent = t("fpsScale", { fps: state.fps });

  renderCompareFrameButtons();
  updateCompareRightTag();
  if (state.camMode === "compare") {
    const f = state.meta?.frames?.[state.compareFrameIdx];
    if (f) {
      const isMobile = window.matchMedia("(max-width: 820px)").matches;
      const fName = f.file.split("/").pop().replace(/\.jpg$/i, "");
      if ($("compareLeftTag")) $("compareLeftTag").textContent = t(isMobile ? "compareLeftShort" : "compareLeftFull", { frame: fName });
    }
  }
  renderCatalogFilterControls();
  renderCatalogList();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
  updateCoverageBadge();
  updateQrStatusText();
  renderRoomLightSurfaceChips();
  updateDaylightReadout();
  syncAiDesignerLang();
  syncAllCustomSelects();
  state.shopHome?.refresh();
}

function setLanguage(lang) {
  applyLanguage(lang, true);
}

// ---- Utility helpers
let toastTimer = null;
function showToast(msg, ms = 2600) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  if (ms > 0) toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

function liftRgb(rgb, factor = 1.04, add = 4) {
  return rgb.map((c) => Math.min(248, Math.max(20, Math.round(c * factor + add))));
}
function rgbCss(rgb, a = 1) {
  return a < 1 ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})` : `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}
function capFirst(s) { return s ? s[0].toUpperCase() + s.slice(1) : "Object"; }
function formatTry(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return "";
  return `₺${Math.round(n).toLocaleString(state.lang === "tr" ? "tr-TR" : "en-US")}`;
}
function getExactDimsCm(plOrItem, fallbackW = 0, fallbackD = 0, fallbackH = 0) {
  const it = plOrItem?.item || plOrItem;
  const dm = it?.dimensions_m;
  if (dm && Number(dm.w) > 0 && Number(dm.d) > 0) {
    return {
      w: Math.round(Number(dm.w) * 100),
      d: Math.round(Number(dm.d) * 100),
      h: Math.round(Number(dm.h || fallbackH || 0) * 100),
    };
  }
  return {
    w: Math.round(Number(fallbackW) * 100),
    d: Math.round(Number(fallbackD) * 100),
    h: Math.round(Number(fallbackH) * 100),
  };
}
function getRoomTotalTry() {
  return state.placedItems.reduce((sum, pl) => sum + (Number(pl.item?.priceTry) || 0), 0);
}
function maybeDetachSlotIfMoved(pl) {
  if (!pl || pl.replacedIdx == null) return false;
  const slot = state.objectEntries.find((o) => o.index === pl.replacedIdx);
  if (!slot) { pl.replacedIdx = null; return true; }
  const dist = Math.hypot(pl.pos.x - slot.pos.x, pl.pos.z - slot.pos.z);
  if (dist > 0.35) {
    if (slot.replacedByUid === pl.uid) slot.replacedByUid = null;
    pl.replacedIdx = null;
    refreshSlotVisibility();
    return true;
  }
  return false;
}

function loadGlbCloned(url) {
  if (!glbCache.has(url)) {
    glbCache.set(url, gltfLoader.loadAsync(url).then((g) => g.scene));
  }
  return glbCache.get(url).then((src) => src.clone(true));
}

// ---- Procedural High-Craft PBR Texture Generators (Clean PBR & Photo-Projected Fallback Shell)
function makePlasterTextures(baseRgb) {
  const size = 512;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const ctx = c.getContext("2d");
  const b = document.createElement("canvas"); b.width = b.height = size;
  const bctx = b.getContext("2d");

  ctx.fillStyle = rgbCss(baseRgb); ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = "#808080"; bctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const bimg = bctx.getImageData(0, 0, size, size);
  const d = img.data, bd = bimg.data;

  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const wave = Math.sin(x * 0.024) * Math.cos(y * 0.024) * 3.0 + Math.sin((x + y) * 0.05) * 1.6;
      const n = (rand() - 0.5) * 7.5 + wave;
      d[i] = Math.min(255, Math.max(0, baseRgb[0] + n));
      d[i + 1] = Math.min(255, Math.max(0, baseRgb[1] + n));
      d[i + 2] = Math.min(255, Math.max(0, baseRgb[2] + n));
      const bv = Math.min(255, Math.max(0, 128 + n * 4.5));
      bd[i] = bd[i + 1] = bd[i + 2] = bv;
      bd[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = 4;

  return { map, bump };
}

function makeDualZoneFloorTextures(boundsLocal, palette) {
  const [minX, maxX, minY, maxY] = boundsLocal;
  const fW = maxX - minX, fH = maxY - minY;
  const W = 1024, H = 2048;

  const colCv = document.createElement("canvas"); colCv.width = W; colCv.height = H;
  const ctx = colCv.getContext("2d");
  const roughCv = document.createElement("canvas"); roughCv.width = W; roughCv.height = H;
  const rctx = roughCv.getContext("2d");
  const bumpCv = document.createElement("canvas"); bumpCv.width = W; bumpCv.height = H;
  const bctx = bumpCv.getContext("2d");

  const stoneRgb = liftRgb(palette.floorStoneRgb || [175, 175, 169], 0.96, 0);
  const oakRgb = liftRgb(palette.floorOakRgb || [213, 197, 176], 0.93, 0);
  const pxPerMeterX = W / fW, pxPerMeterY = H / fH;
  const splitX = palette.floorZoneSplitX ?? -2.418;
  const splitPx = Math.round(((splitX - minX) / fW) * W);
  const oakOnPos = (palette.floorOakSide || "positive") === "positive";

  let seed = 4201;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  ctx.fillStyle = rgbCss(stoneRgb); ctx.fillRect(0, 0, W, H);
  rctx.fillStyle = "#b8b8b8"; rctx.fillRect(0, 0, W, H);
  bctx.fillStyle = "#868686"; bctx.fillRect(0, 0, W, H);

  const tileM = 0.90;
  const tileW = tileM * pxPerMeterX, tileH = tileM * pxPerMeterY;
  const nxTiles = Math.ceil(W / tileW) + 1, nyTiles = Math.ceil(H / tileH) + 1;

  for (let ty = 0; ty < nyTiles; ty++) {
    for (let tx = 0; tx < nxTiles; tx++) {
      const x0 = tx * tileW, y0 = ty * tileH;
      const tone = (rand() - 0.5) * 11;
      const tr = stoneRgb.map((c) => Math.min(245, Math.max(120, Math.round(c + tone))));
      ctx.fillStyle = rgbCss(tr);
      ctx.fillRect(x0, y0, tileW, tileH);

      for (let k = 0; k < 5; k++) {
        const cx = x0 + rand() * tileW, cy = y0 + rand() * tileH;
        const rad = (0.18 + rand() * 0.42) * tileW;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
        const delta = rand() > 0.5 ? 8 : -8;
        g.addColorStop(0, `rgba(${tr[0] + delta},${tr[1] + delta},${tr[2] + delta},0.22)`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, tileW, tileH);
      }
      const rv = Math.round(170 + (rand() - 0.5) * 26);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x0, y0, tileW, tileH);
    }
  }
  ctx.strokeStyle = "rgba(96,94,89,0.78)"; ctx.lineWidth = 2.4;
  bctx.strokeStyle = "#3c3c3c"; bctx.lineWidth = 2.4;
  for (let tx = 0; tx <= nxTiles; tx++) {
    const x = Math.round(tx * tileW) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    bctx.beginPath(); bctx.moveTo(x, 0); bctx.lineTo(x, H); bctx.stroke();
  }
  for (let ty = 0; ty <= nyTiles; ty++) {
    const y = Math.round(ty * tileH) + 0.5;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    bctx.beginPath(); bctx.moveTo(0, y); bctx.lineTo(W, y); bctx.stroke();
  }

  const oakX0 = oakOnPos ? splitPx : 0;
  const oakW = oakOnPos ? (W - splitPx) : splitPx;
  ctx.save(); ctx.beginPath(); ctx.rect(oakX0, 0, oakW, H); ctx.clip();
  rctx.save(); rctx.beginPath(); rctx.rect(oakX0, 0, oakW, H); rctx.clip();
  bctx.save(); bctx.beginPath(); bctx.rect(oakX0, 0, oakW, H); bctx.clip();

  const plankW = 0.21 * pxPerMeterX, plankL = 1.35 * pxPerMeterY;
  const cols = Math.ceil(oakW / plankW) + 1;
  for (let c = 0; c < cols; c++) {
    const x0 = oakX0 + c * plankW;
    const yOff = ((c * 0.37) % 1) * plankL - plankL;
    for (let y0 = yOff; y0 < H + plankL; y0 += plankL) {
      const vary = (rand() - 0.5) * 18, warm = (rand() - 0.5) * 6;
      const pr = [
        Math.min(246, Math.max(145, Math.round(oakRgb[0] + vary + warm))),
        Math.min(240, Math.max(132, Math.round(oakRgb[1] + vary))),
        Math.min(230, Math.max(115, Math.round(oakRgb[2] + vary - warm))),
      ];
      ctx.fillStyle = rgbCss(pr);
      ctx.fillRect(x0, y0, plankW + 0.6, plankL + 0.6);

      for (let g = 0; g < 11; g++) {
        const gx = x0 + (g + 0.25 + rand() * 0.5) * (plankW / 11);
        ctx.strokeStyle = rand() > 0.45
          ? `rgba(${Math.max(70, pr[0] - 32)},${Math.max(60, pr[1] - 28)},${Math.max(48, pr[2] - 24)},0.30)`
          : `rgba(${Math.min(248, pr[0] + 16)},${Math.min(242, pr[1] + 14)},${Math.min(232, pr[2] + 10)},0.20)`;
        ctx.lineWidth = 0.9 + rand() * 1.2;
        ctx.beginPath();
        ctx.moveTo(gx, y0);
        ctx.bezierCurveTo(
          gx + (rand() - 0.5) * 4, y0 + plankL * 0.33,
          gx + (rand() - 0.5) * 4, y0 + plankL * 0.66,
          gx + (rand() - 0.5) * 3, y0 + plankL
        );
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(104,84,64,0.48)"; ctx.lineWidth = 1.5;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, plankW, plankL);

      const rv = Math.round(136 + (rand() - 0.5) * 24);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`; rctx.fillRect(x0, y0, plankW, plankL);
      bctx.fillStyle = "#888888"; bctx.fillRect(x0, y0, plankW, plankL);
      bctx.strokeStyle = "#4d4d4d"; bctx.lineWidth = 1.4;
      bctx.strokeRect(x0 + 0.5, y0 + 0.5, plankW, plankL);
    }
  }
  ctx.restore(); rctx.restore(); bctx.restore();

  ctx.fillStyle = "#c8ccd0"; ctx.fillRect(splitPx - 3, 0, 6, H);
  ctx.fillStyle = "rgba(70,74,80,0.45)";
  ctx.fillRect(splitPx - 4, 0, 1, H); ctx.fillRect(splitPx + 3, 0, 1, H);
  rctx.fillStyle = "#454545"; rctx.fillRect(splitPx - 3, 0, 6, H);

  const map = new THREE.CanvasTexture(colCv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 12;
  const roughnessMap = new THREE.CanvasTexture(roughCv); roughnessMap.anisotropy = 8;
  const bumpMap = new THREE.CanvasTexture(bumpCv); bumpMap.anisotropy = 8;
  return { map, roughnessMap, bumpMap };
}

function makePrivacyGlassTexture() {
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 512;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "rgba(205, 224, 236, 0.20)"; ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  for (let y = 136; y < 376; y += 16) for (let x = 8; x < 256; x += 16) ctx.fillRect(x, y, 6, 6);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeContactShadowTexture() {
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 256;
  const ctx = cv.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  g.addColorStop(0.0, "rgba(10, 8, 6, 0.50)");
  g.addColorStop(0.42, "rgba(10, 8, 6, 0.30)");
  g.addColorStop(0.76, "rgba(10, 8, 6, 0.09)");
  g.addColorStop(1.0, "rgba(10, 8, 6, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const contactShadowTex = makeContactShadowTexture();

function makeWallPieceGeo(x0, x1, y0, y1, thickness, wallW, wallH) {
  const pw = x1 - x0, ph = y1 - y0, cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5;
  const geo = new THREE.BoxGeometry(pw, ph, thickness);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (cx + pos.getX(i) + wallW * 0.5) / wallW, (cy + pos.getY(i) + wallH * 0.5) / wallH);
  }
  uv.needsUpdate = true;
  return { geo, cx, cy };
}

function placeMatrixMesh(parent, geo, mat, M, localMat) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(M).multiply(localMat);
  parent.add(mesh);
  return mesh;
}
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

function polyArea2d(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return s * 0.5;
}

// ---- Build Clean PBR / Photo-Projected Shell + Default Lighting + Freestanding Floor Footprints
function buildRoom(room, manifest) {
  state.shellGroup.clear();
  state.defaultLightsGroup.clear();
  state.slotsGroup.clear();
  state.wallEntries = [];
  state.objectEntries = [];

  const pal = manifest?.palette || {
    wallPlasterRgb: [204, 204, 197],
    wallAccentTeal: "#849e9a",
    cabinetOak: "#c2af97",
    floorStoneRgb: [175, 175, 169],
    floorOakRgb: [213, 197, 176],
    floorZoneSplitX: -2.418,
    floorOakSide: "positive",
  };
  state.palette = pal;

  const wallBaseRgb = liftRgb(pal.wallPlasterRgb || [204, 204, 197], 1.04, 4);
  const plasterTex = makePlasterTextures(wallBaseRgb);
  const accentTex = makePlasterTextures([90, 128, 121]);

  const planWallCaps = new THREE.Group();
  planWallCaps.visible = false;
  const planCapMat = new THREE.MeshBasicMaterial({ color: 0x262a31 });

  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.55, metalness: 0.02 });
  const frameMetalMat = new THREE.MeshStandardMaterial({ color: 0xd5d9dd, roughness: 0.32, metalness: 0.55 });
  const doorLeafMat = new THREE.MeshStandardMaterial({ color: 0xf0efeb, roughness: 0.58, metalness: 0.04 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xbac0c6, roughness: 0.25, metalness: 0.8 });
  const glassTex = makePrivacyGlassTexture();
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdaf0fa, map: glassTex, transparent: true, opacity: 0.52,
    roughness: 0.12, metalness: 0.05, transmission: 0.18, depthWrite: false,
  });
  const sunlitGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff8eb });

  const walls = room.walls || [];
  const holes = [
    ...(room.doors || []).map((s) => ({ s, kind: "door" })),
    ...(room.windows || []).map((s) => ({ s, kind: "window" })),
    ...(room.openings || []).map((s) => ({ s, kind: "opening" })),
  ];

  const corners = [];
  let mainWindowWorldPos = null;
  let mainWindowNormal = null;

  walls.forEach((w, wi) => {
    const M = toMat4(w.transform);
    const [W, H] = w.dimensions.map(Number);
    if (!(W > 0 && H > 0)) return;

    const inv = M.clone().invert();
    const mine = [];
    for (const h of holes) {
      const hm = toMat4(h.s.transform);
      const c = new THREE.Vector3().setFromMatrixPosition(hm).applyMatrix4(inv);
      const [hw, hh] = h.s.dimensions.map(Number);
      const parentOk = h.s.parentIdentifier ? h.s.parentIdentifier === w.identifier : Math.abs(c.z) < 0.3 && Math.abs(c.x) <= W / 2 + 0.1;
      if (!parentOk) continue;
      mine.push({
        kind: h.kind,
        x0: Math.max(-W / 2, c.x - hw / 2), x1: Math.min(W / 2, c.x + hw / 2),
        y0: Math.max(-H / 2, c.y - hh / 2), y1: Math.min(H / 2, c.y + hh / 2),
      });
      if (h.kind === "window" && !mainWindowWorldPos) {
        mainWindowWorldPos = new THREE.Vector3().setFromMatrixPosition(hm);
        mainWindowNormal = new THREE.Vector3(M.elements[8], M.elements[9], M.elements[10]).normalize();
      }
    }
    mine.sort((a, b) => a.x0 - b.x0);

    const pbrMap = plasterTex.map.clone(); pbrMap.needsUpdate = true;
    pbrMap.repeat.set(Math.max(1, W / 2.2), Math.max(1, H / 2.2));
    const pbrBump = plasterTex.bump.clone(); pbrBump.needsUpdate = true;
    pbrBump.repeat.set(Math.max(1, W / 2.2), Math.max(1, H / 2.2));

    const pbrMat = new THREE.MeshStandardMaterial({
      map: pbrMap, bumpMap: pbrBump, bumpScale: 0.004, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.55,
    });

    const wInfo = manifest?.walls?.find((x) => x.index === wi);
    let photoMat = pbrMat;
    if (wInfo?.file) {
      const pTex = texLoader.load(`${ASSETS_BASE}/${wInfo.file}`);
      pTex.colorSpace = THREE.SRGBColorSpace;
      pTex.anisotropy = 8;
      photoMat = new THREE.MeshStandardMaterial({
        map: pTex, color: 0xe2e2e2, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.16,
      });
    }

    const wallMeshes = [];
    const accentMeshes = [];
    const t = 0.11;

    const addPiece = (x0, x1, y0, y1) => {
      if (x1 - x0 < 0.015 || y1 - y0 < 0.015) return;
      const { geo, cx, cy } = makeWallPieceGeo(x0, x1, y0, y1, t, W, H);
      const m = placeMatrixMesh(state.shellGroup, geo, pbrMat, M, T(cx, cy, 0));
      m.castShadow = true; m.receiveShadow = true;
      wallMeshes.push(m);
    };
    const addBaseboard = (x0, x1) => {
      if (x1 - x0 < 0.05) return;
      const bbH = 0.105;
      const m = placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(x1 - x0, bbH, t + 0.024), baseboardMat, M, T((x0 + x1) * 0.5, -H / 2 + bbH / 2, 0));
      m.receiveShadow = true;
    };

    let x = -W / 2;
    for (const o of mine) {
      addPiece(x, o.x0, -H / 2, H / 2);
      addBaseboard(x, o.x0);
      addPiece(o.x0, o.x1, o.y1, H / 2);
      addPiece(o.x0, o.x1, -H / 2, o.y0);
      if (o.y0 > -H / 2 + 0.14) addBaseboard(o.x0, o.x1);
      x = Math.max(x, o.x1);

      const ow = o.x1 - o.x0, oh = o.y1 - o.y0;
      const ox = (o.x0 + o.x1) * 0.5, oy = (o.y0 + o.y1) * 0.5;
      if (o.kind === "window") {
        placeMatrixMesh(state.shellGroup, new THREE.PlaneGeometry(ow + 0.12, oh + 0.12), sunlitGlowMat, M, T(ox, oy, -0.14));
        const gl = placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(ow - 0.06, oh - 0.06, 0.016), glassMat, M, T(ox, oy, 0));
        gl.renderOrder = 2;
        for (const yy of [o.y0 + 0.025, o.y1 - 0.025]) placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(ow, 0.05, t + 0.03), frameMetalMat, M, T(ox, yy, 0));
        for (const xx of [o.x0 + 0.025, ox, o.x1 - 0.025]) placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(0.05, oh, t + 0.03), frameMetalMat, M, T(xx, oy, 0));
      } else if (o.kind === "door") {
        const isGlassPartition = ow > 1.3;
        for (const xx of [o.x0 + 0.03, o.x1 - 0.03]) placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(0.06, oh, t + 0.035), isGlassPartition ? frameMetalMat : baseboardMat, M, T(xx, oy, 0));
        placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(ow, 0.06, t + 0.035), isGlassPartition ? frameMetalMat : baseboardMat, M, T(ox, o.y1 - 0.03, 0));
        if (isGlassPartition) {
          const gl = placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(ow - 0.10, oh - 0.08, 0.016), glassMat, M, T(ox, oy, 0));
          gl.renderOrder = 2;
          placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(0.045, oh - 0.06, t + 0.01), frameMetalMat, M, T(ox, oy, 0));
        } else {
          const leaf = placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(ow - 0.12, oh - 0.08, 0.045), doorLeafMat, M, T(ox, oy, -0.02));
          leaf.receiveShadow = true;
          placeMatrixMesh(state.shellGroup, new THREE.BoxGeometry(ow * 0.62, 0.035, 0.06), handleMat, M, T(ox, -H / 2 + 1.02, 0.03));
        }
      }
    }
    addPiece(x, W / 2, -H / 2, H / 2);
    addBaseboard(x, W / 2);

    placeMatrixMesh(planWallCaps, new THREE.BoxGeometry(W, 0.04, t + 0.05), planCapMat, M, T(0, H / 2 + 0.025, 0));

    if (wi === 6) {
      const aMat = new THREE.MeshStandardMaterial({
        map: accentTex.map, bumpMap: accentTex.bump, bumpScale: 0.003, roughness: 0.85, metalness: 0.0,
      });
      const band = placeMatrixMesh(state.shellGroup, new THREE.PlaneGeometry(Math.min(4.6, W * 0.62), 1.25), aMat, M, T(0.65, 0.08, t * 0.5 + 0.004));
      band.receiveShadow = true;
      accentMeshes.push(band);
    }

    for (const sx of [-W / 2, W / 2]) for (const sy of [-H / 2, H / 2]) corners.push(new THREE.Vector3(sx, sy, 0).applyMatrix4(M));
    state.wallEntries.push({ index: wi, meshes: wallMeshes, pbrMat, photoMat, accentMeshes, width: W, height: H });
  });

  state.roomGroup.add(planWallCaps);
  state.planWallCaps = planWallCaps;

  const box3 = new THREE.Box3().setFromPoints(corners);
  state.roomBounds.copy(box3);
  state.floorY = box3.min.y;
  state.ceilY = box3.max.y;
  box3.getCenter(state.roomCenter);
  state.dragPlane.constant = -state.floorY;
  state.floorPoly = buildFloorPolygonWorld(THREE, room, toMat4);
  state.staticObstacles = buildStaticObstaclesWorld(THREE, room, SCAN_ID, toMat4);

  // Add Top-Down Plan wall caps for closed corridor edges E11+E12 on Bilişim Vadisi Main Stage
  if (SCAN_ID === "scan_20261128T194021Z" && room.floors?.[0]?.transform) {
    const MfCap = toMat4(room.floors[0].transform);
    const addPlanCapSeg = (x0, y0, x1, y1) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const capM = new THREE.Mesh(new THREE.BoxGeometry(len + 0.14, 0.18, 0.05), planCapMat);
      capM.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, 4.21);
      capM.rotation.z = ang;
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      g.matrix.copy(MfCap);
      g.add(capM);
      planWallCaps.add(g);
    };
    addPlanCapSeg(8.99, 0.75, 8.98, -2.39);
    addPlanCapSeg(8.98, -2.37, 0.88, -2.35);
  }

  const fl = room.floors?.[0];
  if (fl && fl.polygonCorners?.length >= 3) {
    const Mf = toMat4(fl.transform);
    const pts = fl.polygonCorners.map(([px, py]) => new THREE.Vector2(Number(px), Number(py)));
    const floorGeo = new THREE.ShapeGeometry(new THREE.Shape(pts));

    const bLocal = manifest?.floor?.boundsLocal || [
      Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)),
      Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y)),
    ];
    const [minX, maxX, minY, maxY] = bLocal;
    const fPos = floorGeo.attributes.position, fUv = floorGeo.attributes.uv;
    for (let i = 0; i < fPos.count; i++) {
      fUv.setXY(i, (fPos.getX(i) - minX) / (maxX - minX), (fPos.getY(i) - minY) / (maxY - minY));
    }
    fUv.needsUpdate = true;

    const pbrFloorTex = makeDualZoneFloorTextures(bLocal, pal);
    state.floorPbrMat = new THREE.MeshStandardMaterial({
      map: pbrFloorTex.map, roughnessMap: pbrFloorTex.roughnessMap, bumpMap: pbrFloorTex.bumpMap,
      bumpScale: 0.006, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.46, side: THREE.DoubleSide,
    });

    if (manifest?.floor?.file) {
      const fPhotoTex = texLoader.load(`${ASSETS_BASE}/${manifest.floor.file}`);
      fPhotoTex.colorSpace = THREE.SRGBColorSpace;
      fPhotoTex.anisotropy = 12;
      state.floorPhotoMat = new THREE.MeshStandardMaterial({
        map: fPhotoTex, color: 0xe2e2e2, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.16, side: THREE.DoubleSide,
      });
    } else {
      state.floorPhotoMat = state.floorPbrMat;
    }

    const floorMesh = new THREE.Mesh(floorGeo, state.floorPbrMat);
    floorMesh.matrixAutoUpdate = false;
    floorMesh.matrix.copy(Mf);
    floorMesh.receiveShadow = true;
    state.shellGroup.add(floorMesh);
    state.floorMesh = floorMesh;

    const ceilGroup = new THREE.Group();
    const ceilMesh = new THREE.Mesh(floorGeo.clone(), new THREE.MeshStandardMaterial({
      color: 0xf3f2ee, roughness: 0.92, metalness: 0.0, side: THREE.BackSide,
    }));
    ceilMesh.matrixAutoUpdate = false;
    ceilMesh.matrix.copy(Mf).multiply(T(0, 0, state.ceilY - state.floorY));
    ceilGroup.add(ceilMesh);

    const ledMat = new THREE.MeshBasicMaterial({ color: 0xfffcf5, side: THREE.BackSide });
    for (const lx of [-1.8, 0.8]) {
      for (let ly = minY + 1.8; ly < maxY - 1.5; ly += 3.2) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 1.9), ledMat);
        strip.matrixAutoUpdate = false;
        strip.matrix.copy(Mf).multiply(T(lx, ly, state.ceilY - state.floorY - 0.01));
        ceilGroup.add(strip);
      }
    }
    state.shellGroup.add(ceilGroup);
    state.ceilingGroup = ceilGroup;
  }

  // ---- Default Calibrated Lighting (swapped cleanly if zone_shell exports configureLighting)
  const hemi = new THREE.HemisphereLight(0xf2f6ff, 0x7c7062, 0.44);
  state.defaultLightsGroup.add(hemi);

  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(state.roomCenter.x + 1.4, state.floorY, state.roomCenter.z - 0.8);
  state.defaultLightsGroup.add(sunTarget);

  const sun = new THREE.DirectionalLight(0xfff1dc, 1.55);
  if (mainWindowWorldPos && mainWindowNormal) {
    sun.position.copy(mainWindowWorldPos).addScaledVector(mainWindowNormal, -6.2).add(new THREE.Vector3(0, 4.4, 0));
  } else {
    sun.position.set(-10, 5.5, 4);
  }
  sun.target = sunTarget;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 32;
  sun.shadow.camera.left = -11;
  sun.shadow.camera.right = 11;
  sun.shadow.camera.top = 11;
  sun.shadow.camera.bottom = -11;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.022;
  sun.shadow.radius = 2.6;
  state.defaultLightsGroup.add(sun);

  const fill = new THREE.DirectionalLight(0xf6f0e6, 0.24);
  fill.position.set(state.roomCenter.x + 5, state.ceilY + 4, state.roomCenter.z - 5);
  state.defaultLightsGroup.add(fill);

  const loungeLight = new THREE.PointLight(0xfff4e4, 1.15, 13, 1.6);
  loungeLight.position.set(-2.2, state.ceilY - 0.35, 1.2);
  state.defaultLightsGroup.add(loungeLight);

  buildRoomSlots(room);

  const size = box3.getSize(new THREE.Vector3());
  const area = fl?.polygonCorners ? Math.abs(polyArea2d(fl.polygonCorners)).toFixed(1) : (size.x * size.z).toFixed(1);
  const swappableCount = state.objectEntries.filter((o) => !state.coveredSlots.has(o.index)).length;
  state.roomSummaryLabel = `${size.x.toFixed(1)} × ${size.z.toFixed(1)} m · ${area} m²`;
  $("roomMeta").textContent = `${state.roomSummaryLabel} · 1:1 LiDAR`;
  if ($("objectsTitle")) $("objectsTitle").textContent = `Scanned Furniture Slots (${swappableCount})`;
  updateCoverageBadge();
}

/**
 * ZERO ghost boxes: builds ONLY sleek architectural floor footprint outlines
 * (subtle dashed hairline perimeter + crisp L-shaped corner ticks at Y = floorY + 0.004m).
 */
function buildRoomSlots(room) {
  const dashMat = new THREE.LineDashedMaterial({
    color: 0x7b7167, dashSize: 0.14, gapSize: 0.08, transparent: true, opacity: 0.50,
  });
  const tickMat = new THREE.LineBasicMaterial({ color: 0x5c534a, transparent: true, opacity: 0.72 });
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });

  for (const [oi, o] of (room.objects || []).entries()) {
    const cat = enumKey(o.category) || "other";
    const [w, h, d] = o.dimensions.map(Number);
    if (!(w > 0 && h > 0 && d > 0)) continue;
    const M = toMat4(o.transform);
    const pos = new THREE.Vector3().setFromMatrixPosition(M);
    const zdir = new THREE.Vector3(M.elements[8], 0, M.elements[10]).normalize();
    const yaw = Math.atan2(zdir.x, zdir.z);
    const bottomY = pos.y - h / 2;
    const isWallMounted = bottomY > state.floorY + 0.45;

    const fpGroup = new THREE.Group();
    fpGroup.name = `slot_fp_${oi}`;
    fpGroup.position.set(pos.x, state.floorY + 0.004, pos.z);
    fpGroup.rotation.y = yaw;

    const hw = w * 0.5, hd = d * 0.5;
    const perimGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-hw, 0, -hd), new THREE.Vector3(hw, 0, -hd),
      new THREE.Vector3(hw, 0, hd), new THREE.Vector3(-hw, 0, hd), new THREE.Vector3(-hw, 0, -hd),
    ]);
    const perimLine = new THREE.Line(perimGeo, dashMat);
    perimLine.computeLineDistances();
    fpGroup.add(perimLine);

    const tick = Math.min(0.11, w * 0.22, d * 0.22);
    const tickPts = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        tickPts.push(
          new THREE.Vector3(sx * hw, 0.001, sz * hd), new THREE.Vector3(sx * (hw - tick), 0.001, sz * hd),
          new THREE.Vector3(sx * hw, 0.001, sz * hd), new THREE.Vector3(sx * hw, 0.001, sz * (hd - tick)),
        );
      }
    }
    fpGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tickPts), tickMat));

    const hitPlane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), hitMat);
    hitPlane.rotation.x = -Math.PI / 2;
    hitPlane.position.y = 0.002;
    hitPlane.userData.roomObjIndex = oi;
    hitPlane.userData.isSlotFootprint = true;
    fpGroup.add(hitPlane);

    state.slotsGroup.add(fpGroup);
    state.objectEntries.push({
      index: oi, category: cat, label: `${capFirst(cat)} #${oi}`,
      w, h, d, isWallMounted, matrix: M.clone(), pos, yaw,
      footprintGroup: fpGroup, hitMesh: hitPlane,
      extractedRec: null, extractedHidden: false, replacedByUid: null,
    });
  }

  // Add a measured 1:1 Front-Stage Fireside Bay (2.30 x 1.05 m) on Bilişim Vadisi Main Stage
  // so 3-seater sofas verify Fits (+15 cm) and 285 cm corner sofas trigger Too wide (+55 cm).
  const w0 = room.walls?.[0];
  if (SCAN_ID === "scan_20261128T194021Z" && w0) {
    const Mw0 = toMat4(w0.transform);
    const bayW = 2.30, bayD = 1.05, bayH = 0.90;
    const bayWorld = new THREE.Vector3(-1.10, 0, 7.20).applyMatrix4(Mw0);
    bayWorld.y = state.floorY + bayH * 0.5;
    const zdir = new THREE.Vector3(Mw0.elements[8], 0, Mw0.elements[10]).normalize();
    const bayYaw = Math.atan2(zdir.x, zdir.z);
    const bayIdx = 99;

    const fpGroup = new THREE.Group();
    fpGroup.name = `slot_fp_${bayIdx}`;
    fpGroup.position.set(bayWorld.x, state.floorY + 0.005, bayWorld.z);
    fpGroup.rotation.y = bayYaw;
    const hw = bayW * 0.5, hd = bayD * 0.5;
    const perimGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-hw, 0, -hd), new THREE.Vector3(hw, 0, -hd),
      new THREE.Vector3(hw, 0, hd), new THREE.Vector3(-hw, 0, hd), new THREE.Vector3(-hw, 0, -hd),
    ]);
    const perimLine = new THREE.Line(perimGeo, dashMat);
    perimLine.computeLineDistances();
    fpGroup.add(perimLine);
    const hitPlane = new THREE.Mesh(new THREE.PlaneGeometry(bayW, bayD), hitMat);
    hitPlane.rotation.x = -Math.PI / 2;
    hitPlane.position.y = 0.002;
    hitPlane.userData.roomObjIndex = bayIdx;
    hitPlane.userData.isSlotFootprint = true;
    fpGroup.add(hitPlane);
    state.slotsGroup.add(fpGroup);

    const bayMat = new THREE.Matrix4().compose(
      bayWorld,
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bayYaw),
      new THREE.Vector3(1, 1, 1)
    );
    state.objectEntries.push({
      index: bayIdx, category: "sofa", label: t("stageCenterBay"),
      w: bayW, h: bayH, d: bayD, isWallMounted: false, matrix: bayMat, pos: bayWorld, yaw: bayYaw,
      footprintGroup: fpGroup, hitMesh: hitPlane,
      extractedRec: null, extractedHidden: false, replacedByUid: null,
    });
  }
}

// ---- Reparent Movable Stage Props (banners, lectern, mixer, reception, sculptures) into World-Space Movable Assets
function registerMovableStageProps(zoneGroup) {
  if (!zoneGroup) return;
  zoneGroup.updateMatrixWorld(true);
  const targets = [];
  zoneGroup.traverse((child) => {
    if (child.userData?.movableProp) targets.push(child);
  });

  // Remove any stale prop records from earlier reloads
  state.sceneAssets = state.sceneAssets.filter((a) => a.kind !== "prop");
  state.movablePropsGroup.clear();

  for (const propObj of targets) {
    const meta = propObj.userData.movableProp;
    const wb = new THREE.Box3().setFromObject(propObj);
    if (wb.isEmpty()) continue;
    const size = wb.getSize(new THREE.Vector3());
    const center = wb.getCenter(new THREE.Vector3());

    const holder = new THREE.Group();
    holder.name = `movable_${meta.id}`;
    holder.position.set(center.x, state.floorY, center.z);
    holder.rotation.y = 0;

    const liftGroup = new THREE.Group();
    liftGroup.name = `lift_${meta.id}`;
    holder.add(liftGroup);
    state.movablePropsGroup.add(holder);
    holder.updateMatrixWorld(true);

    // THREE.Object3D.attach preserves the exact world-space matrix to floating-point precision!
    liftGroup.attach(propObj);
    holder.traverse((c) => {
      c.userData.sceneAssetId = meta.id;
      c.userData.isSceneAsset = true;
    });

    const w = Math.max(0.32, size.x);
    const d = Math.max(0.32, size.z);
    const h = Math.max(0.30, size.y);
    state.sceneAssets.push({
      id: meta.id,
      kind: "prop",
      label: meta.label || propObj.name,
      category: meta.category || "stage_prop",
      group: holder,
      liftTarget: liftGroup,
      shadowMesh: null,
      pos: holder.position.clone(),
      yaw: 0,
      w, d, h,
      origPos: holder.position.clone(),
      origYaw: 0,
      hidden: false,
      slotIndex: null,
    });
  }
}

// ---- Dynamic Pure-Three.js Zone Modules Loader (zone_shell, zone_bleachers, zone_stage_props)
async function loadTwinZones() {
  state.twinZonesGroup.clear();
  state.movablePropsGroup.clear();
  state.twinLightsGroup.clear();
  state.twinCeilingMeshes = [];
  state.loadedZones = [];
  state.hasZoneShell = false;
  state.hasZoneLighting = false;

  const zoneOrder = ["zone_shell", "zone_bleachers", "zone_stage_props", "zone_lockers", "zone_kitchen"];
  const ctx = {
    room: state.room,
    meta: state.meta,
    floorY: state.floorY,
    ceilingY: state.ceilY,
    ceilY: state.ceilY,
    scanBaseUrl: SCAN_BASE,
    coveredSlots: state.coveredSlots,
    palette: state.palette,
    bounds: state.roomBounds,
  };

  for (const name of zoneOrder) {
    const key = `./zones/${SCAN_ID}/${name}.js`;
    const loader = ZONE_MODULES[key];
    if (!loader) continue;
    try {
      const mod = await loader();
      if (Array.isArray(mod.COVERED_SLOTS)) {
        for (const s of mod.COVERED_SLOTS) state.coveredSlots.add(Number(s));
      }
      if (typeof mod.buildZone === "function") {
        const grp = await mod.buildZone(THREE, ctx);
        if (grp && grp.isObject3D) {
          state.twinZonesGroup.add(grp);
          state.loadedZones.push(name);
          if (name === "zone_stage_props") {
            registerMovableStageProps(grp);
          }
          if (name === "zone_shell") {
            state.hasZoneShell = true;
            // Register ceiling meshes/groups in zone_shell for instant hiding in Top-Down Plan
            grp.traverse((child) => {
              if (!child.isMesh) return;
              const isNamedCeil = /ceil|roof|baffle|beam|led|light|plenum|soffit|diffuser|hvac|grid/i.test(child.name || "")
                || /ceil|roof|baffle|beam|led|plenum|soffit/i.test(child.parent?.name || "");
              if (isNamedCeil) {
                state.twinCeilingMeshes.push(child);
                return;
              }
              child.geometry?.computeBoundingBox();
              if (child.geometry?.boundingBox) {
                child.updateWorldMatrix(true, false);
                const wb = child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld);
                if (wb.min.y > state.ceilY - 0.32) state.twinCeilingMeshes.push(child);
              }
            });
          }
        }
      }
      if (name === "zone_shell" && typeof mod.configureLighting === "function") {
        const before = new Set(scene.children);
        mod.configureLighting(THREE, scene, renderer, ctx);
        // Move any lights/targets added directly to scene into twinLightsGroup so mode switching stays clean!
        const added = scene.children.filter((c) => !before.has(c));
        for (const c of added) state.twinLightsGroup.add(c);
        if (added.length > 0) state.hasZoneLighting = true;
      }
    } catch (err) {
      console.error(`[room3d] Zone module ${name} failed:`, err);
    }
  }

  const swappableCount = state.objectEntries.filter((o) => !state.coveredSlots.has(o.index)).length;
  if ($("objectsTitle")) $("objectsTitle").textContent = `Freestanding Furniture Slots (${swappableCount})`;
  setSurfaceMode(state.loadedZones.length > 0 ? "twin" : "pbr");
  return state.loadedZones;
}

// ---- Dynamic Real Hall Freestanding Objects + Extra Props Loader (`extracted_objects/manifest.json`)
async function loadExtractedObjects() {
  try {
    const r = await fetch(`${SCAN_BASE}/extracted_objects/manifest.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return 0;
    const data = await r.json();
    const items = Array.isArray(data?.items) ? data.items : (Array.isArray(data) ? data : []);
    const extraProps = Array.isArray(data?.extraProps) ? data.extraProps : [];
    if (!items.length && !extraProps.length) return 0;
    state.extractedManifest = data;

    state.extractedGroup.clear();
    state.extraPropsGroup.clear();
    state.sceneAssets = state.sceneAssets.filter((a) => a.kind === "prop");
    for (const o of state.objectEntries) { o.extractedRec = null; o.extractedHidden = false; }

    let loaded = 0;
    await Promise.all(items.map(async (item) => {
      const idx = Number(item.slotIndex);
      if (state.coveredSlots.has(idx)) return; // never double-render architectural built-ins!
      const slot = state.objectEntries.find((o) => o.index === idx);
      if (!slot || !item.glbUrl) return;
      try {
        const raw = await loadGlbCloned(item.glbUrl);
        const itemW = Number(item.dimensions_m?.w) || slot.w;
        const itemD = Number(item.dimensions_m?.d) || slot.d;
        const norm = normalizeAndScaleModel(raw, itemW, itemD, itemW, itemD);
        const targetH = Number(item.targetH || 0);
        if (targetH > 0.1 && norm.finalH > 1e-4) {
          norm.fit.scale.y *= targetH / norm.finalH;
          norm.finalH = targetH;
        }

        const assetId = `chair_${idx}`;
        const holder = new THREE.Group();
        holder.name = `extracted_${idx}`;
        holder.add(norm.fit);

        const shadowMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(norm.finalW * 1.18, norm.finalD * 1.24),
          new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.78, depthWrite: false })
        );
        shadowMesh.rotation.x = -Math.PI / 2;
        shadowMesh.position.y = 0.003;
        holder.add(shadowMesh);

        holder.position.set(slot.pos.x, state.floorY, slot.pos.z);
        holder.rotation.y = slot.yaw + Number(item.yawOffsetRad || 0);
        holder.traverse((c) => {
          c.userData.roomObjIndex = idx;
          c.userData.isExtractedObj = true;
          c.userData.sceneAssetId = assetId;
          c.userData.isSceneAsset = true;
        });

        state.extractedGroup.add(holder);
        const assetRec = {
          id: assetId,
          kind: "chair",
          label: item.label || slot.label || `Audience Chair #${idx}`,
          category: slot.category || "chair",
          group: holder,
          liftTarget: norm.fit,
          shadowMesh,
          pos: holder.position.clone(),
          yaw: holder.rotation.y,
          w: norm.finalW,
          d: norm.finalD,
          h: norm.finalH,
          origPos: holder.position.clone(),
          origYaw: holder.rotation.y,
          hidden: false,
          slotIndex: idx,
        };
        state.sceneAssets.push(assetRec);
        slot.extractedRec = { item, group: holder, shadowMesh, assetRec };
        if (item.label) slot.label = item.label;
        loaded++;
      } catch (err) {
        console.warn(`[room3d] Extracted slot #${idx} load error:`, err);
      }
    }));

    // Load optional real hall props (e.g., potted palm plants — ALL registered as movable assets!)
    await Promise.all(extraProps.map(async (prop, pi) => {
      if (!prop?.glbUrl) return;
      try {
        const raw = await loadGlbCloned(prop.glbUrl);
        const w = Number(prop.w ?? prop.dimensions_m?.w ?? 0.55);
        const d = Number(prop.d ?? prop.dimensions_m?.d ?? 0.55);
        const norm = normalizeAndScaleModel(raw, w, d, w, d);
        const assetId = `plant_${prop.id || pi}`;
        const holder = new THREE.Group();
        holder.name = `extra_prop_${prop.id || pi}`;
        holder.add(norm.fit);

        const shadowMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(norm.finalW * 1.2, norm.finalD * 1.2),
          new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.72, depthWrite: false })
        );
        shadowMesh.rotation.x = -Math.PI / 2;
        shadowMesh.position.y = 0.003;
        holder.add(shadowMesh);

        const px = Number(prop.x ?? prop.position?.[0] ?? 0);
        const py = prop.y !== undefined ? Number(prop.y) : (prop.position?.[1] !== undefined ? Number(prop.position[1]) : state.floorY);
        const pz = Number(prop.z ?? prop.position?.[2] ?? 0);
        holder.position.set(px, Math.max(state.floorY, py), pz);
        holder.rotation.y = Number(prop.yawRad ?? prop.yaw ?? 0);
        holder.traverse((c) => {
          c.userData.sceneAssetId = assetId;
          c.userData.isSceneAsset = true;
        });
        state.extraPropsGroup.add(holder);

        state.sceneAssets.push({
          id: assetId,
          kind: "plant",
          label: prop.label || `Potted Palm Planter #${pi + 1}`,
          category: "plant",
          group: holder,
          liftTarget: norm.fit,
          shadowMesh,
          pos: holder.position.clone(),
          yaw: holder.rotation.y,
          w: norm.finalW,
          d: norm.finalD,
          h: norm.finalH,
          origPos: holder.position.clone(),
          origYaw: holder.rotation.y,
          hidden: false,
          slotIndex: null,
        });
      } catch (err) {
        console.warn(`[room3d] Extra prop #${pi} load error:`, err);
      }
    }));

    refreshSlotVisibility();
    renderObjectsList();
    renderSlotPanel();
    return loaded;
  } catch {
    return 0;
  }
}

// ---- Visibility Rules: Zero Ghost Boxes + Clean Empty Hall + Sync All 43 Movable Room Assets
function refreshSlotVisibility() {
  const isEmptyHall = state.activePresetId === "empty" || state.roomCleared;
  for (const o of state.objectEntries) {
    const isBuiltIn = state.coveredSlots.has(o.index);
    const hasSwap = !!o.replacedByUid;
    const chairAsset = o.extractedRec?.assetRec;
    const assetHidden = chairAsset ? !!chairAsset.hidden : false;
    const showExtracted = !state.roomCleared && !isBuiltIn && !hasSwap && !!o.extractedRec && !o.extractedHidden && !assetHidden;

    if (o.extractedRec) o.extractedRec.group.visible = showExtracted;
    // Never leave 31 dashed empty chair outlines cluttering the porcelain floor in Empty Hall or Event Presets!
    const hideChairFp = (state.activePresetId && state.activePresetId !== "default" && o.index !== 99)
      || (isEmptyHall && o.index !== 99)
      || (state.activePresetId === "empty");
    o.footprintGroup.visible = !isBuiltIn && !o.isWallMounted && !hasSwap && !showExtracted && !hideChairFp;
  }
  state.extraPropsGroup.visible = !state.roomCleared;
  for (const a of state.sceneAssets) {
    if (a.kind === "plant") a.group.visible = !state.roomCleared && !a.hidden;
    else if (a.kind === "prop") a.group.visible = !a.hidden;
  }
  const clrBtn = $("btnClearRoom");
  if (clrBtn) {
    clrBtn.classList.toggle("btn-accent", state.roomCleared);
    clrBtn.innerHTML = state.roomCleared
      ? 'Restore<span class="hide-sm"> Objects</span>'
      : 'Empty<span class="hide-sm"> Room</span>';
  }
}

function clearRoomAll() {
  state.presetRunId++;
  state.roomCleared = true;
  state.activePresetId = "empty";
  state.activeAssetId = null;
  state.selectedObjectIdx = null;
  if ($("presetSelect")) { $("presetSelect").value = "empty"; syncCustomSelect($("presetSelect")); }
  for (const pl of [...state.placedItems]) removePlacedItem(pl.uid, true, false);
  // Tuck any moved stage props (like the keynote lectern) cleanly back to their architectural perimeter poses
  for (const a of state.sceneAssets) {
    if (a.kind === "prop") {
      a.hidden = false;
      a.pos.copy(a.origPos);
      a.yaw = a.origYaw;
      a.group.position.copy(a.origPos);
      a.group.rotation.y = a.origYaw;
    }
  }
  refreshSlotVisibility();
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
  updateCoverageBadge();
  showToast(t("toastEmptyHall"));
}

function restoreRealObjectsAll() {
  state.presetRunId++;
  state.roomCleared = false;
  state.activePresetId = "default";
  state.activeAssetId = null;
  if ($("presetSelect")) { $("presetSelect").value = "default"; syncCustomSelect($("presetSelect")); }
  for (const pl of [...state.placedItems]) removePlacedItem(pl.uid, true, false);
  for (const o of state.objectEntries) o.extractedHidden = false;
  for (const a of state.sceneAssets) {
    a.hidden = false;
    a.pos.copy(a.origPos);
    a.yaw = a.origYaw;
    a.group.position.copy(a.origPos);
    a.group.rotation.y = a.origYaw;
  }
  refreshSlotVisibility();
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
  updateCoverageBadge();
  const n = state.sceneAssets.filter((a) => a.group.visible).length;
  showToast(n ? t("toastRestoredObjects", { count: n }) : t("toastRestoredSlots"));
}

// ---- Appearance Mode Switching (1:1 Real Twin / Clean PBR / Photo-Projected)
function setSurfaceMode(mode) {
  state.surfaceMode = mode;
  $("modeTwin")?.classList.toggle("active", mode === "twin");
  $("modePbr")?.classList.toggle("active", mode === "pbr");
  $("modePhoto")?.classList.toggle("active", mode === "photo");

  const useTwin = (mode === "twin");
  state.twinZonesGroup.visible = useTwin;
  // Keep procedural shell hidden ONLY when in twin mode AND zone_shell has loaded its own floor/walls/ceiling!
  state.shellGroup.visible = !(useTwin && state.hasZoneShell);

  // Use zone_shell lighting when in twin mode and configured; otherwise fallback calibrated lights
  state.twinLightsGroup.visible = useTwin && state.hasZoneLighting;
  state.defaultLightsGroup.visible = !(useTwin && state.hasZoneLighting);

  if (!useTwin || !state.hasZoneShell) {
    const usePhoto = (mode === "photo");
    for (const w of state.wallEntries) {
      const mat = usePhoto ? w.photoMat : w.pbrMat;
      for (const m of w.meshes) m.material = mat;
      for (const am of w.accentMeshes) am.visible = !usePhoto;
    }
    if (state.floorMesh) {
      state.floorMesh.material = usePhoto ? state.floorPhotoMat : state.floorPbrMat;
    }
  }
  refreshSlotVisibility();
  updateCoverageBadge();
  updateCompareRightTag();
}

function updateCoverageBadge() {
  const realCount = state.sceneAssets.filter((a) => a.group.visible).length;
  const brandCount = state.placedItems.length;
  if ($("inRoomBrandCount")) $("inRoomBrandCount").textContent = String(brandCount);
  if ($("inRoomVenueCount")) $("inRoomVenueCount").textContent = String(realCount);
  if ($("tabInRoomCount")) $("tabInRoomCount").textContent = String(brandCount + realCount);
  if ($("surfaceText")) {
    $("surfaceText").textContent = `Inscribi Architect 1:1 Twin · ${state.roomDisplayName}`;
  }
  if ($("coverageText")) {
    $("coverageText").textContent = brandCount
      ? `${brandCount} brand · ${realCount} venue objects`
      : (realCount ? `${realCount} movable 1:1 objects` : "Empty Hall · 1:1 ready");
  }
}

function updateCompareRightTag() {
  const isMobile = window.matchMedia("(max-width: 820px)").matches;
  const labels = isMobile
    ? { twin: t("compareRightTwinShort"), pbr: t("compareRightPbrShort"), photo: t("compareRightPhotoShort") }
    : { twin: t("compareRightTwinFull"), pbr: t("compareRightPbrFull"), photo: t("compareRightPhotoFull") };
  if ($("compareRightTag")) $("compareRightTag").textContent = labels[state.surfaceMode] || labels.twin;
}

// ---- Visible IKEA-Style 3D Curved Rotation Handle Gizmo (Works on BOTH Placed Catalog & 43 Movable Venue Assets)
const rotateIconTexCache = new Map();
function makeRotateIconTexture(bgHex = "#b5532c") {
  if (rotateIconTexCache.has(bgHex)) return rotateIconTexCache.get(bgHex);
  const size = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d");

  g.clearRect(0, 0, size, size);
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.48, 0, Math.PI * 2);
  g.fillStyle = bgHex;
  g.fill();

  g.lineWidth = 10;
  g.strokeStyle = "#fffdf9";
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.43, 0, Math.PI * 2);
  g.stroke();

  // Crisp opposing curved rotation arrows inside puck
  const drawArcArrow = (startAng, endAng) => {
    const cx = size / 2, cy = size / 2, r = size * 0.255;
    g.strokeStyle = "#fffdf9";
    g.lineWidth = 16;
    g.lineCap = "round";
    g.beginPath();
    g.arc(cx, cy, r, startAng, endAng);
    g.stroke();

    // Arrowhead at endAng pointing clockwise
    const tx = cx + Math.cos(endAng) * r;
    const ty = cy + Math.sin(endAng) * r;
    const ang = endAng + Math.PI * 0.5;
    g.fillStyle = "#fffdf9";
    g.beginPath();
    g.moveTo(tx + Math.cos(ang) * 20, ty + Math.sin(ang) * 20);
    g.lineTo(tx + Math.cos(ang - 2.35) * 22, ty + Math.sin(ang - 2.35) * 22);
    g.lineTo(tx + Math.cos(ang + 2.35) * 22, ty + Math.sin(ang + 2.35) * 22);
    g.closePath();
    g.fill();
  };
  drawArcArrow(-Math.PI * 0.78, -Math.PI * 0.14);
  drawArcArrow(Math.PI * 0.22, Math.PI * 0.86);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  rotateIconTexCache.set(bgHex, tex);
  return tex;
}

function getRotateHandleSlotWorldPos(ent, sideAngle = 0) {
  if (!ent) return null;
  // sideAngle: 0 (+Z front), PI/2 (+X right), -PI/2 (-X left), PI (-Z back)
  const isSideX = Math.abs(Math.sin(sideAngle)) > 0.5;
  const dist = (isSideX ? ent.w * 0.5 + 0.38 : ent.d * 0.5 + 0.30);
  const localX = Math.sin(sideAngle) * dist;
  const localZ = Math.cos(sideAngle) * dist;
  const c = Math.cos(ent.yaw), s = Math.sin(ent.yaw);
  return new THREE.Vector3(
    ent.pos.x + localX * c + localZ * s,
    state.floorY + 0.038,
    ent.pos.z - localX * s + localZ * c,
  );
}

function getRotateHandleWorldPos(ent = getActiveEntity()) {
  if (!ent) return null;
  if (state.primaryRotateHandleAngle != null) {
    return getRotateHandleSlotWorldPos(ent, state.primaryRotateHandleAngle);
  }
  return getRotateHandleSlotWorldPos(ent, 0);
}

function buildRotateHandleGizmo(ent, { hovered = false, active = false, blocked = false } = {}) {
  const root = new THREE.Group();
  root.name = "rotate_handle_gizmo";
  root.position.set(ent.pos.x, state.floorY + 0.036, ent.pos.z);
  root.rotation.y = ent.yaw;

  const mainHex = blocked ? 0xcf3e34 : ((hovered || active) ? 0xd9612f : 0xb5532c);
  const bgCss = blocked ? "#b23b2a" : ((hovered || active) ? "#cf5c2c" : "#b5532c");
  const arrowMat = new THREE.MeshBasicMaterial({ color: mainHex });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x1d1b18, transparent: true, opacity: 0.24, depthWrite: false });
  const rimMat = new THREE.MeshBasicMaterial({ color: 0xfffdf9 });
  const iconMat = new THREE.MeshBasicMaterial({ map: makeRotateIconTexture(bgCss), transparent: true });
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false });

  const puckScale = (hovered || active) ? 1.15 : 1.0;
  const obstacles = getAllObstacleObbs(ent.key);

  // Evaluate all 4 cardinal sides (+Z front, +X right, -X left, -Z back) for obstacle & wall clearance
  // so the IKEA-style curved handle is NEVER buried under a coffee table or pushed into a wall!
  const candidateAngles = [0, Math.PI * 0.5, -Math.PI * 0.5, Math.PI];
  const clearAngles = [];
  const inRoomAngles = [];
  for (const ang of candidateAngles) {
    const wp = getRotateHandleSlotWorldPos(ent, ang);
    const inRoom = !state.floorPoly?.pts?.length || pointInPolygonXZ(wp.x, wp.z, state.floorPoly.pts);
    if (!inRoom) continue;
    inRoomAngles.push(ang);
    const testObb = { cx: wp.x, cz: wp.z, hw: 0.20, hd: 0.20, yaw: ent.yaw + ang };
    const blockedByObs = obstacles.some((o) => satObbOverlap(testObb, o, 0.14));
    if (!blockedByObs) clearAngles.push(ang);
  }

  // Pick up to 2 crisp unobstructed handles (prefer front+back if both clear, else clearest side + opposite/orthogonal clear side)
  let chosenAngles = [];
  if (clearAngles.includes(0) && clearAngles.includes(Math.PI)) {
    chosenAngles = [0, Math.PI];
  } else if (clearAngles.length >= 2) {
    chosenAngles = clearAngles.slice(0, 2);
  } else if (clearAngles.length === 1) {
    chosenAngles = [clearAngles[0]];
  } else if (inRoomAngles.length) {
    chosenAngles = [inRoomAngles[0]];
  } else {
    chosenAngles = [0];
  }
  state.primaryRotateHandleAngle = chosenAngles[0];

  const upVec = new THREE.Vector3(0, 1, 0);
  for (const sideAngle of chosenAngles) {
    const isSideX = Math.abs(Math.sin(sideAngle)) > 0.5;
    const handleDist = isSideX ? ent.w * 0.5 + 0.38 : ent.d * 0.5 + 0.30;
    const spanAcross = isSideX ? ent.d : ent.w;
    const arcR = Math.max(0.44, Math.min(0.76, Math.max(spanAcross * 0.36, handleDist * 0.72)));

    // Build handle in canonical +Z orientation, then rotate sideGroup by sideAngle around Y!
    const sideGroup = new THREE.Group();
    sideGroup.rotation.y = sideAngle;
    const zCenter = handleDist - arcR;

    const makeWingPts = (aStart, aEnd, yOff) => {
      const pts = [];
      const segs = 10;
      for (let i = 0; i <= segs; i++) {
        const a = aStart + (aEnd - aStart) * (i / segs);
        pts.push(new THREE.Vector3(Math.sin(a) * arcR, yOff, zCenter + Math.cos(a) * arcR));
      }
      return pts;
    };

    const innerGap = Math.max(0.17, 0.155 / arcR);
    const outerAng = Math.min(0.56, Math.max(0.40, innerGap + 0.28));
    const wingRanges = [
      { a0: -outerAng, a1: -innerGap, tipAng: -outerAng, dirSign: -1 },
      { a0: innerGap,  a1: outerAng,  tipAng: outerAng,  dirSign: 1 },
    ];

    for (const wr of wingRanges) {
      const curve = new THREE.CatmullRomCurve3(makeWingPts(wr.a0, wr.a1, 0.005));
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.017, 8, false), arrowMat);
      sideGroup.add(tube);

      const shCurve = new THREE.CatmullRomCurve3(makeWingPts(wr.a0, wr.a1, -0.026));
      const shTube = new THREE.Mesh(new THREE.TubeGeometry(shCurve, 10, 0.019, 6, false), shadowMat);
      sideGroup.add(shTube);

      // 3D Arrowhead cone aligned tangentially to the curved arc
      const a = wr.tipAng;
      const tipPos = new THREE.Vector3(Math.sin(a) * arcR, 0.005, zCenter + Math.cos(a) * arcR);
      const tangent = new THREE.Vector3(Math.cos(a) * wr.dirSign, 0, -Math.sin(a) * wr.dirSign).normalize();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.125, 12), arrowMat);
      cone.position.copy(tipPos).addScaledVector(tangent, 0.034);
      cone.quaternion.setFromUnitVectors(upVec, tangent);
      sideGroup.add(cone);
    }

    // Central tactile 3D grab puck with ivory collar + crisp rotate emblem
    const puck = new THREE.Group();
    puck.position.set(0, 0, handleDist);
    puck.scale.setScalar(puckScale);

    const puckSh = new THREE.Mesh(new THREE.CircleGeometry(0.145, 24), shadowMat);
    puckSh.rotation.x = -Math.PI / 2;
    puckSh.position.y = -0.028;
    puck.add(puckSh);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.128, 0.022, 28), rimMat);
    rim.position.y = 0.002;
    puck.add(rim);

    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.114, 28), iconMat);
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = 0.015;
    puck.add(cap);
    sideGroup.add(puck);

    // Generous invisible raycast hit box covering puck + both curved arrows
    const hitW = Math.max(0.72, Math.sin(outerAng) * arcR * 2.25);
    const hitBox = new THREE.Mesh(new THREE.BoxGeometry(hitW, 0.26, 0.36), hitMat);
    hitBox.position.set(0, 0.05, handleDist);
    sideGroup.add(hitBox);

    sideGroup.traverse((c) => {
      c.userData.isRotateHandle = true;
      c.userData.handleAngle = sideAngle;
    });
    root.add(sideGroup);
  }

  // While actively rotating, render a crisp dashed circular sweep ring around the furniture
  if (active) {
    const ringR = Math.hypot(ent.w * 0.5, ent.d * 0.5) + 0.16;
    const ringPts = [];
    const segs = 64;
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.sin(th) * ringR, -0.014, Math.cos(th) * ringR));
    }
    const ringLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineDashedMaterial({
        color: mainHex,
        dashSize: 0.14,
        gapSize: 0.08,
        transparent: true,
        opacity: 0.82,
      }),
    );
    ringLine.computeLineDistances();
    root.add(ringLine);
  }

  return root;
}

// ---- Selection & Hover Footprints
function buildHighlightOutline(obj, colorHex, fillOpacity, includeChevron = false) {
  const g = new THREE.Group();
  g.position.set(obj.pos.x, state.floorY + 0.009, obj.pos.z);
  g.rotation.y = obj.yaw;

  const padW = obj.w + 0.05, padD = obj.d + 0.05;
  if (fillOpacity > 0) {
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(padW, padD),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: fillOpacity, depthWrite: false, side: THREE.DoubleSide })
    );
    fill.rotation.x = -Math.PI / 2;
    g.add(fill);
  }
  const outline = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-padW / 2, 0.003, -padD / 2), new THREE.Vector3(padW / 2, 0.003, -padD / 2),
      new THREE.Vector3(padW / 2, 0.003, padD / 2), new THREE.Vector3(-padW / 2, 0.003, padD / 2),
      new THREE.Vector3(-padW / 2, 0.003, -padD / 2),
    ]),
    new THREE.LineBasicMaterial({ color: colorHex })
  );
  g.add(outline);

  if (includeChevron) {
    const chev = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.15, 0.004, padD / 2 + 0.04),
        new THREE.Vector3(0, 0.004, padD / 2 + 0.18),
        new THREE.Vector3(0.15, 0.004, padD / 2 + 0.04),
      ]),
      new THREE.LineBasicMaterial({ color: colorHex })
    );
    g.add(chev);
  }
  return g;
}

// ---- Unified Movable Entity Helpers, Collision Obstacles & Live Studio Rulers
function getActiveEntity() {
  if (state.activePlacedUid) {
    const pl = state.placedItems.find((p) => p.uid === state.activePlacedUid);
    if (pl) {
      return {
        type: "placed",
        key: `pl:${pl.uid}`,
        id: pl.uid,
        label: getItemName(pl.item),
        brand: pl.item.brand,
        group: pl.group,
        liftTarget: pl.fitGroup,
        shadowMesh: pl.shadowMesh,
        pos: pl.pos,
        yaw: pl.yaw,
        w: pl.finalW,
        d: pl.finalD,
        h: pl.finalH,
        ref: pl,
      };
    }
  }
  if (state.activeAssetId) {
    const a = state.sceneAssets.find((x) => x.id === state.activeAssetId);
    if (a && a.group.visible) {
      return {
        type: "asset",
        key: `as:${a.id}`,
        id: a.id,
        label: getVenueLabel(a.label),
        brand: t("venueBrand"),
        group: a.group,
        liftTarget: a.liftTarget,
        shadowMesh: a.shadowMesh,
        pos: a.pos,
        yaw: a.yaw,
        w: a.w,
        d: a.d,
        h: a.h,
        ref: a,
      };
    }
  }
  return null;
}

function getAllObstacleObbs(excludeKey = null) {
  const obs = [...state.staticObstacles];
  for (const pl of state.placedItems) {
    const k = `pl:${pl.uid}`;
    if (k === excludeKey) continue;
    obs.push({
      id: k,
      label: getItemName(pl.item),
      cx: pl.pos.x,
      cz: pl.pos.z,
      hw: pl.finalW * 0.5,
      hd: pl.finalD * 0.5,
      yaw: pl.yaw,
    });
  }
  for (const a of state.sceneAssets) {
    if (!a.group.visible) continue;
    const k = `as:${a.id}`;
    if (k === excludeKey) continue;
    obs.push({
      id: k,
      label: getVenueLabel(a.label),
      cx: a.pos.x,
      cz: a.pos.z,
      hw: a.w * 0.5,
      hd: a.d * 0.5,
      yaw: a.yaw,
    });
  }
  return obs;
}

state.rulerAnchors = [];
state.measureOpts = { itemDims: true, spacing: true, roomWalls: false };
state.drawerTab = "catalog";
state.catalogQuery = "";

function setMeasureOpt(key, val) {
  state.measureOpts[key] = !!val;
  state.showRulers = !!(state.measureOpts.itemDims || state.measureOpts.spacing || state.measureOpts.roomWalls);
  $("btnRuler")?.classList.toggle("ruler-on", state.showRulers);
  updateSelectionAndRulers();
}

function updateSelectionAndRulers(blockedHighlight = false) {
  state.selectionGroup.clear();
  state.rotateHandleGroup.clear();
  state.rulersGroup.clear();
  state.rulerAnchors = [];

  // Optional room perimeter wall lengths (Studio "Room dimensions" switch)
  if (state.measureOpts.roomWalls && state.floorPoly?.edges && state.camMode !== "compare") {
    const yWall = state.floorY + 0.025;
    for (const e of state.floorPoly.edges) {
      if (e.len < 1.25) continue;
      const mx = (e.ax + e.bx) * 0.5 + e.nx * 0.28;
      const mz = (e.az + e.bz) * 0.5 + e.nz * 0.28;
      state.rulerAnchors.push({
        worldPos: new THREE.Vector3(mx, yWall, mz),
        text: `${e.len.toFixed(2)} m`,
        kind: "wall",
      });
    }
  }

  const ent = getActiveEntity();
  if (ent) {
    const outlineCol = blockedHighlight ? 0xcf5249 : 0xd97348;
    state.selectionGroup.add(buildHighlightOutline(
      { pos: ent.pos, yaw: ent.yaw, w: ent.w, d: ent.d },
      outlineCol,
      blockedHighlight ? 0.22 : 0.10,
      false,
    ));

    if (state.camMode !== "compare") {
      const isRotActive = !!state.rotatingEntity;
      state.rotateHandleGroup.add(buildRotateHandleGizmo(ent, {
        hovered: state.rotateHover,
        active: isRotActive,
        blocked: blockedHighlight,
      }));
      if (isRotActive || blockedHighlight) {
        const handleAng = state.rotatingEntity?.handleAngle ?? state.primaryRotateHandleAngle ?? 0;
        const hp = getRotateHandleSlotWorldPos(ent, handleAng);
        if (hp) {
          const deg = ((Math.round(THREE.MathUtils.radToDeg(ent.yaw)) % 360) + 360) % 360;
          state.rulerAnchors.push({
            worldPos: new THREE.Vector3(hp.x, hp.y + 0.22, hp.z),
            text: blockedHighlight ? t("rotBlockedShort") : `${deg}°`,
            kind: blockedHighlight ? "blocked" : "angle",
          });
        }
      }
    }

    if (state.camMode !== "compare" && (state.measureOpts.itemDims || state.measureOpts.spacing)) {
      const yR = state.floorY + 0.018;
      const c = Math.cos(ent.yaw), s = Math.sin(ent.yaw);
      const axX = c, axZ = -s;
      const azX = s, azZ = c;
      const hw = ent.w * 0.5, hd = ent.d * 0.5;
      const dimMat = new THREE.LineBasicMaterial({ color: 0xf4ece4, transparent: true, opacity: 0.92 });
      const clrMat = new THREE.LineBasicMaterial({ color: 0x7ce0b2, transparent: true, opacity: 0.85 });
      const tightMat = new THREE.LineBasicMaterial({ color: 0xf0c378, transparent: true, opacity: 0.92 });

      const addRulerSeg = (x1, z1, x2, z2, mat, tickDirX, tickDirZ) => {
        const pts = [new THREE.Vector3(x1, yR, z1), new THREE.Vector3(x2, yR, z2)];
        state.rulersGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
        const tk = 0.055;
        const tickPts = [
          new THREE.Vector3(x1 - tickDirX * tk, yR, z1 - tickDirZ * tk),
          new THREE.Vector3(x1 + tickDirX * tk, yR, z1 + tickDirZ * tk),
          new THREE.Vector3(x2 - tickDirX * tk, yR, z2 - tickDirZ * tk),
          new THREE.Vector3(x2 + tickDirX * tk, yR, z2 + tickDirZ * tk),
        ];
        state.rulersGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tickPts), mat));
      };

      if (state.measureOpts.itemDims) {
        // Width dimension ruler along front edge (+offset 0.14 m)
        const wOff = hd + 0.14;
        const wx1 = ent.pos.x - axX * hw + azX * wOff, wz1 = ent.pos.z - axZ * hw + azZ * wOff;
        const wx2 = ent.pos.x + axX * hw + azX * wOff, wz2 = ent.pos.z + axZ * hw + azZ * wOff;
        addRulerSeg(wx1, wz1, wx2, wz2, dimMat, azX, azZ);
        state.rulerAnchors.push({
          worldPos: new THREE.Vector3((wx1 + wx2) * 0.5, yR + 0.04, (wz1 + wz2) * 0.5),
          text: `${Math.round(ent.w * 100)} cm`,
          kind: "dim",
        });

        // Depth dimension ruler along right edge (+offset 0.14 m)
        const dOff = hw + 0.14;
        const dx1 = ent.pos.x + axX * dOff - azX * hd, dz1 = ent.pos.z + axZ * dOff - azZ * hd;
        const dx2 = ent.pos.x + axX * dOff + azX * hd, dz2 = ent.pos.z + axZ * dOff + azZ * hd;
        addRulerSeg(dx1, dz1, dx2, dz2, dimMat, axX, axZ);
        state.rulerAnchors.push({
          worldPos: new THREE.Vector3((dx1 + dx2) * 0.5, yR + 0.04, (dz1 + dz2) * 0.5),
          text: `${Math.round(ent.d * 100)} cm`,
          kind: "dim",
        });
      }

      if (state.measureOpts.spacing) {
        const clearances = computeLiveClearances(
          { cx: ent.pos.x, cz: ent.pos.z, hw, hd, yaw: ent.yaw },
          state.floorPoly,
          getAllObstacleObbs(ent.key),
          4.5,
        );
        for (const cl of clearances) {
          if (cl.distCm < 4) continue;
          const isTight = cl.distCm < 45;
          const mat = isTight ? tightMat : clrMat;
          const perpX = cl.key === "left" || cl.key === "right" ? azX : axX;
          const perpZ = cl.key === "left" || cl.key === "right" ? azZ : axZ;
          addRulerSeg(cl.from.x, cl.from.z, cl.to.x, cl.to.z, mat, perpX, perpZ);
          state.rulerAnchors.push({
            worldPos: new THREE.Vector3((cl.from.x + cl.to.x) * 0.5, yR + 0.03, (cl.from.z + cl.to.z) * 0.5),
            text: `${cl.distCm} cm`,
            kind: isTight ? "tight" : "clear",
          });
        }
      }
    }
    return;
  }

  // Fallback: selected empty floor slot outline
  const obj = state.objectEntries.find((o) => o.index === state.selectedObjectIdx) || null;
  if (obj && !state.coveredSlots.has(obj.index)) {
    state.selectionGroup.add(buildHighlightOutline(obj, 0xd97348, 0.12, true));
  }
}

function selectObject(idx, focusCamera = false) {
  if (idx !== null && state.coveredSlots.has(idx)) return;
  state.selectedObjectIdx = idx;
  state.activeAssetId = null;

  const obj = state.objectEntries.find((o) => o.index === idx) || null;
  if (obj) {
    state.activePlacedUid = obj.replacedByUid || null;
    if (!state.activePlacedUid && obj.extractedRec?.assetRec && obj.extractedRec.group.visible) {
      state.activeAssetId = obj.extractedRec.assetRec.id;
    }
    if (focusCamera) focusOnPoint(obj.pos, obj.yaw);
  }
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
}

function selectAsset(assetId, focusCamera = false) {
  const a = state.sceneAssets.find((x) => x.id === assetId);
  if (!a || !a.group.visible) return;
  state.activePlacedUid = null;
  state.activeAssetId = assetId;
  state.selectedObjectIdx = a.slotIndex ?? null;
  if (focusCamera) focusOnPoint(a.pos, a.yaw);
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
}

function selectPlaced(uid) {
  state.activePlacedUid = uid;
  state.activeAssetId = null;
  const pl = state.placedItems.find((p) => p.uid === uid);
  if (pl && pl.replacedIdx != null) {
    state.selectedObjectIdx = pl.replacedIdx;
  } else {
    state.selectedObjectIdx = null;
  }
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
}

function setHoverObject(idx, clientX, clientY) {
  const tip = $("hoverTip");
  if (idx === null || idx === state.selectedObjectIdx || state.coveredSlots.has(idx)) {
    if (state.hoveredObjectIdx !== null) {
      state.hoveredObjectIdx = null;
      state.hoverGroup.clear();
    }
    canvas.classList.remove("hover-slot");
    tip.classList.remove("show");
    return;
  }

  const obj = state.objectEntries.find((o) => o.index === idx);
  if (!obj) return;
  if (state.hoveredObjectIdx !== idx) {
    state.hoveredObjectIdx = idx;
    state.hoverGroup.clear();
    state.hoverGroup.add(buildHighlightOutline(obj, 0xc96a42, 0.06, false));
  }
  canvas.classList.add("hover-slot");
  const rect = canvas.getBoundingClientRect();
  tip.textContent = t("tipClickSelect", { label: getVenueLabel(obj.label), w: obj.w.toFixed(2), d: obj.d.toFixed(2) });
  tip.style.left = `${Math.min(rect.width - 220, Math.max(8, clientX - rect.left))}px`;
  tip.style.top = `${Math.max(36, clientY - rect.top)}px`;
  tip.classList.add("show");
}

function focusLoungeHero() {
  if (state.camMode === "compare") setCamMode("walk");
  const w0 = state.room?.walls?.[0];
  if (SCAN_ID === "scan_20261128T194021Z" && w0) {
    const Mw0 = toMat4(w0.transform);
    const camPt = new THREE.Vector3(-1.18, 0, 11.80).applyMatrix4(Mw0);
    camPt.y = state.floorY + 1.72;
    const tgtPt = new THREE.Vector3(-1.18, 0, 2.20).applyMatrix4(Mw0);
    tgtPt.y = state.floorY + 1.15;
    state.walkPos.copy(clampToRoom(camPt));
    const dir = tgtPt.clone().sub(state.walkPos).normalize();
    state.walkYaw = Math.atan2(-dir.x, -dir.z);
    state.walkPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.8, 0.8));
    if (state.camMode === "walk") {
      applyWalkCamera();
    } else if (state.camMode === "orbit") {
      const orbPt = new THREE.Vector3(-1.1, 0, 12.2).applyMatrix4(Mw0);
      orbPt.y = state.floorY + 4.3;
      const orbTgt = new THREE.Vector3(-1.1, 0, 5.4).applyMatrix4(Mw0);
      orbTgt.y = state.floorY + 0.7;
      perspCam.position.copy(orbPt);
      orbitControls.target.copy(orbTgt);
      orbitControls.update();
    }
    return;
  }
  state.walkPos.copy(clampToRoom(new THREE.Vector3(-4.95, state.floorY + 1.54, -0.42)));
  const dir = new THREE.Vector3(-0.95, state.floorY + 0.44, 1.32).sub(state.walkPos).normalize();
  state.walkYaw = Math.atan2(-dir.x, -dir.z);
  state.walkPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.8, 0.8));
  if (state.camMode === "walk") {
    applyWalkCamera();
  } else if (state.camMode === "orbit") {
    perspCam.position.set(-4.6, state.floorY + 3.4, -1.6);
    orbitControls.target.set(-1.1, state.floorY + 0.45, 1.35);
    orbitControls.update();
  }
}

function focusKeynoteAudienceView() {
  if (state.camMode === "compare") setCamMode("walk");
  const w0 = state.room?.walls?.[0];
  if (SCAN_ID === "scan_20261128T194021Z" && w0) {
    const Mw0 = toMat4(w0.transform);
    // Stand in front of the bleachers looking straight at the Keynote Stage, speakers, lectern & hackathon banners!
    const camPt = new THREE.Vector3(-2.35, 0, 4.55).applyMatrix4(Mw0);
    camPt.y = state.floorY + 1.82;
    const tgtPt = new THREE.Vector3(-0.95, 0, 9.75).applyMatrix4(Mw0);
    tgtPt.y = state.floorY + 0.92;
    state.walkPos.copy(clampToRoom(camPt));
    const dir = tgtPt.clone().sub(state.walkPos).normalize();
    state.walkYaw = Math.atan2(-dir.x, -dir.z);
    state.walkPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.8, 0.8));
    if (state.camMode === "walk") {
      applyWalkCamera();
    } else if (state.camMode === "orbit") {
      const orbPt = new THREE.Vector3(-2.6, 0, 4.6).applyMatrix4(Mw0);
      orbPt.y = state.floorY + 3.4;
      const orbTgt = new THREE.Vector3(-0.9, 0, 9.2).applyMatrix4(Mw0);
      orbTgt.y = state.floorY + 0.7;
      perspCam.position.copy(orbPt);
      orbitControls.target.copy(orbTgt);
      orbitControls.update();
    }
    return;
  }
  focusLoungeHero();
}

function focusNetworkingView() {
  if (state.camMode === "compare") setCamMode("walk");
  const w0 = state.room?.walls?.[0];
  if (SCAN_ID === "scan_20261128T194021Z" && w0) {
    const Mw0 = toMat4(w0.transform);
    // Distinct architectural 3/4 hospitality sweep across the oak bar station, cocktail seating circle, and bistro dining table
    const camPt = new THREE.Vector3(4.15, 0, 11.85).applyMatrix4(Mw0);
    camPt.y = state.floorY + 1.95;
    const tgtPt = new THREE.Vector3(-0.65, 0, 7.40).applyMatrix4(Mw0);
    tgtPt.y = state.floorY + 0.72;
    state.walkPos.copy(clampToRoom(camPt));
    const dir = tgtPt.clone().sub(state.walkPos).normalize();
    state.walkYaw = Math.atan2(-dir.x, -dir.z);
    state.walkPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.8, 0.8));
    if (state.camMode === "walk") {
      applyWalkCamera();
    } else if (state.camMode === "orbit") {
      const orbPt = new THREE.Vector3(4.0, 0, 11.5).applyMatrix4(Mw0);
      orbPt.y = state.floorY + 3.9;
      const orbTgt = new THREE.Vector3(-0.6, 0, 7.5).applyMatrix4(Mw0);
      orbTgt.y = state.floorY + 0.65;
      perspCam.position.copy(orbPt);
      orbitControls.target.copy(orbTgt);
      orbitControls.update();
    }
    return;
  }
  focusLoungeHero();
}

function focusOnPoint(worldPos, yaw = -1.89) {
  if (state.camMode === "compare") setCamMode("walk");
  if (state.camMode === "walk") {
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const camPos = worldPos.clone().addScaledVector(fwd, 3.05).addScaledVector(right, -1.55);
    camPos.y = state.floorY + 1.52;
    state.walkPos.copy(clampToRoom(camPos));
    const dir = new THREE.Vector3(worldPos.x, state.floorY + 0.56, worldPos.z).sub(state.walkPos).normalize();
    state.walkYaw = Math.atan2(-dir.x, -dir.z);
    state.walkPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.8, 0.8));
    applyWalkCamera();
  } else if (state.camMode === "orbit") {
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    perspCam.position.copy(worldPos).addScaledVector(fwd, 3.0).addScaledVector(right, -1.8).add(new THREE.Vector3(0, 2.1, 0));
    orbitControls.target.set(worldPos.x, state.floorY + 0.45, worldPos.z);
    orbitControls.update();
  } else if (state.camMode === "plan") {
    state.planCenter.set(worldPos.x, state.floorY, worldPos.z);
    applyPlanCamera();
  }
}

function clampToRoom(pos, margin = 0.42) {
  if (state.floorPoly) {
    const c = clampPointToFloorPolygon(pos.x, pos.z, state.floorPoly, margin);
    const y = pos.y > state.floorY + 0.1
      ? THREE.MathUtils.clamp(pos.y, state.floorY + 0.65, state.ceilY - 0.35)
      : state.floorY;
    return new THREE.Vector3(c.x, y, c.z);
  }
  const b = state.roomBounds, pad = 0.32;
  return new THREE.Vector3(
    THREE.MathUtils.clamp(pos.x, b.min.x + pad, b.max.x - pad),
    pos.y,
    THREE.MathUtils.clamp(pos.z, b.min.z + pad, b.max.z - pad)
  );
}

// ---- Camera Modes: Walk / Orbit / Top-Down Plan / Matched-Camera Compare
function setCamMode(mode) {
  const prevMode = state.camMode;
  state.camMode = mode;
  $("camWalk").classList.toggle("active", mode === "walk");
  $("camOrbit").classList.toggle("active", mode === "orbit");
  $("camPlan").classList.toggle("active", mode === "plan");
  $("camCompare").classList.toggle("active", mode === "compare");

  const isCompare = (mode === "compare");
  $("compareLayer").classList.toggle("active", isCompare);
  $("compareBar").classList.toggle("active", isCompare);
  const bottomDock = $("bottomDock");
  if (bottomDock) bottomDock.style.display = isCompare ? "none" : "flex";
  if ($("brandIsland")) $("brandIsland").style.display = isCompare ? "none" : "inline-flex";
  document.querySelector(".island-tr")?.style && (document.querySelector(".island-tr").style.display = isCompare ? "none" : "flex");
  document.querySelector(".island-bl")?.style && (document.querySelector(".island-bl").style.display = isCompare ? "none" : "");
  document.querySelector(".island-br")?.style && (document.querySelector(".island-br").style.display = isCompare ? "none" : "");
  if (isCompare) { dismissWelcomeBanner(false); closeCatalogPopover(); closeInRoomPopover(); closeRoomLightPopover(); closeAiDesignerPopover(); }
  const rulerOverlay = $("rulerOverlay");
  if (rulerOverlay) rulerOverlay.style.display = isCompare ? "none" : "block";
  const floatBar = $("floatingItemBar");
  if (floatBar && isCompare) floatBar.classList.remove("show");
  $("planLegend").classList.toggle("show", mode === "plan");
  updateMobileJoystickVisibility();

  orbitControls.enabled = (mode === "orbit");

  if (!isCompare) {
    perspCam.matrixAutoUpdate = true;
    if (perspCam.fov !== 56) {
      perspCam.fov = 56;
      perspCam.updateProjectionMatrix();
    }
  }

  // Hide ceiling in Top-Down Plan (and also when Orbiting from above if twin ceiling is solid)
  const showCeil = (mode !== "plan");
  if (state.ceilingGroup) state.ceilingGroup.visible = showCeil;
  for (const m of state.twinCeilingMeshes) m.visible = (mode === "walk" || mode === "compare");
  if (state.planWallCaps) state.planWallCaps.visible = (mode === "plan");

  if (mode === "walk") {
    activeCamera = perspCam;
    if (prevMode === "orbit") {
      // Seamlessly continue Walk from current Orbit position & look direction at natural eye height
      const lookDir = new THREE.Vector3();
      perspCam.getWorldDirection(lookDir);
      const clampedPos = clampToRoom(
        new THREE.Vector3(perspCam.position.x, state.floorY + 1.65, perspCam.position.z),
        0.42,
      );
      clampedPos.y = state.floorY + 1.65;
      state.walkPos.copy(clampedPos);
      state.walkYaw = Math.atan2(-lookDir.x, -lookDir.z);
      state.walkPitch = THREE.MathUtils.clamp(
        Math.asin(THREE.MathUtils.clamp(lookDir.y, -0.85, 0.85)),
        -0.95,
        0.95,
      );
    }
    applyWalkCamera();
  } else if (mode === "orbit") {
    activeCamera = perspCam;
    const focus = getCurrentFocusPoint();
    const ent = getActiveEntity();
    const tgtY = state.floorY + Math.min(0.85, Math.max(0.35, (ent?.h || 0.9) * 0.5));
    const tgt = clampToRoom(new THREE.Vector3(focus.x, tgtY, focus.z), 0.35);
    tgt.y = tgtY;
    if (perspCam.position.distanceTo(tgt) < 1.2 || perspCam.position.y < state.floorY + 1.8 || prevMode === "plan") {
      const yaw = ent?.yaw ?? 0;
      const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const desired = tgt.clone().addScaledVector(fwd, 3.1).addScaledVector(right, -1.6);
      const p0 = clampToRoom(new THREE.Vector3(desired.x, state.floorY + 2.8, desired.z), 0.35);
      perspCam.position.set(p0.x, state.floorY + 2.8, p0.z);
    }
    orbitControls.target.copy(tgt);
    orbitControls.update();
  } else if (mode === "plan") {
    activeCamera = orthoCam;
    state.planCenter.set(state.roomCenter.x, state.floorY, state.roomCenter.z);
    state.planHalfH = SCAN_ID === "scan_20261128T194021Z" ? 8.6 : 6.35;
    applyPlanCamera();
  } else if (mode === "compare") {
    activeCamera = perspCam;
    applyCompareFrame(state.compareFrameIdx);
  }

  updateSelectionAndRulers();
  renderPass.camera = activeCamera;
  gtaoPass.camera = activeCamera;
  gtaoPass.enabled = state.aoEnabled && (mode !== "plan");
}

function getCurrentFocusPoint() {
  const ent = getActiveEntity();
  if (ent?.pos) return ent.pos.clone();
  const obj = state.objectEntries.find((o) => o.index === state.selectedObjectIdx);
  return obj ? obj.pos.clone() : state.roomCenter.clone();
}

function applyWalkCamera() {
  perspCam.position.copy(state.walkPos);
  perspCam.quaternion.setFromEuler(new THREE.Euler(state.walkPitch, state.walkYaw, 0, "YXZ"));
}

function applyPlanCamera() {
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const h = state.planHalfH, w = h * aspect;
  orthoCam.left = -w; orthoCam.right = w; orthoCam.top = h; orthoCam.bottom = -h;
  orthoCam.position.set(state.planCenter.x, state.ceilY + 14, state.planCenter.z);
  if (SCAN_ID === "scan_20261128T194021Z" && state.room?.walls?.[0]) {
    const Mw0 = toMat4(state.room.walls[0].transform);
    // Point blueprint "up" toward W00 amphitheater back wall so the hall sits completely square
    orthoCam.up.set(-Mw0.elements[8], 0, -Mw0.elements[10]).normalize();
  } else {
    orthoCam.up.set(0.948, 0, 0.318).normalize();
  }
  orthoCam.lookAt(state.planCenter.x, state.floorY, state.planCenter.z);
  orthoCam.updateProjectionMatrix();

  const metersPerPx = (2 * h) / Math.max(1, canvas.clientHeight);
  $("planScaleText").textContent = `${(64 * metersPerPx).toFixed(2)} m`;
}

// ---- Matched-Camera Compare (Exact ARKit 4x4 Pose + Upright 90° CW Photo Split Wipe)
const UPRIGHT_ROT = new THREE.Matrix4().makeRotationZ(Math.PI / 2);

function renderCompareFrameButtons() {
  const wrap = $("compareFrames");
  if (!wrap) return;
  wrap.innerHTML = "";
  for (const cf of state.compareFrames) {
    const b = document.createElement("button");
    b.textContent = cf.labelKey ? t(cf.labelKey) : cf.label;
    b.classList.toggle("active", cf.idx === state.compareFrameIdx);
    b.addEventListener("click", () => applyCompareFrame(cf.idx));
    wrap.appendChild(b);
  }
}

function setCompareSplit(pct) {
  state.compareSplitPct = THREE.MathUtils.clamp(pct, 2, 98);
  $("compareLayer").style.setProperty("--split", `${state.compareSplitPct.toFixed(1)}%`);
}

async function applyCompareFrame(frameIdx) {
  const frames = state.meta?.frames;
  if (!frames?.length) return;
  const idx = THREE.MathUtils.clamp(frameIdx, 0, frames.length - 1);
  state.compareFrameIdx = idx;
  renderCompareFrameButtons();

  const f = frames[idx];
  const cw = Math.max(1, canvas.clientWidth);
  const ch = Math.max(1, canvas.clientHeight);

  const upW = Number(f.height) || 1440;
  const upH = Number(f.width) || 1920;
  const fxSensor = Number(f.intrinsics?.[0]) || 1332.8;
  const scale = Math.max(cw / upW, ch / upH);
  const visibleUpH = ch / scale;

  const M = toMat4(f.transform).multiply(UPRIGHT_ROT);
  perspCam.matrixAutoUpdate = false;
  perspCam.matrix.copy(M);
  perspCam.matrixWorld.copy(M);
  perspCam.matrixWorldInverse.copy(M).invert();
  perspCam.aspect = cw / ch;
  perspCam.fov = THREE.MathUtils.radToDeg(2 * Math.atan((visibleUpH * 0.5) / fxSensor));
  perspCam.updateProjectionMatrix();

  const isMobile = window.matchMedia("(max-width: 820px)").matches;
  const fName = f.file.split("/").pop().replace(/\.jpg$/i, "");
  $("compareLeftTag").textContent = t(isMobile ? "compareLeftShort" : "compareLeftFull", { frame: fName });
  updateCompareRightTag();

  const src = `${SCAN_BASE}/${f.file}`;
  let img = state.compareImgCache.get(src);
  if (!img) {
    img = await new Promise((ok, bad) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = bad;
      im.src = src;
    });
    state.compareImgCache.set(src, img);
  }
  drawComparePhoto(img, cw, ch);
}

function drawComparePhoto(img, cw, ch) {
  const cv = $("comparePhoto");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(cw * dpr);
  cv.height = Math.round(ch * dpr);
  const g = cv.getContext("2d");
  g.save();
  g.scale(dpr, dpr);
  g.fillStyle = "#111214";
  g.fillRect(0, 0, cw, ch);
  const upW = img.height, upH = img.width;
  const scale = Math.max(cw / upW, ch / upH);
  g.translate(cw * 0.5, ch * 0.5);
  g.rotate(Math.PI / 2);
  g.scale(scale, scale);
  g.drawImage(img, -img.width * 0.5, -img.height * 0.5);
  g.restore();
}

// ---- Dynamic Catalog Loader (Clean Onboarded SKUs from /catalog/catalog.json)
async function loadCatalog(silent = false) {
  let remote = [];
  try {
    const r = await fetch(`/catalog/catalog.json?t=${Date.now()}`, { cache: "no-store" });
    if (r.ok) {
      const data = await r.json();
      const arr = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
      remote = arr.filter((x) => x && x.glbUrl).map((x) => ({
        id: x.id || x.name,
        name: x.name || x.id,
        nameTr: x.nameTr || null,
        brand: x.brand || "Demo",
        category: x.category || "furniture",
        style: x.style || "Modern",
        styleTags: Array.isArray(x.styleTags) && x.styleTags.length ? x.styleTags : [x.style || "Modern"],
        priceTry: Number(x.priceTry) || null,
        listPriceTry: Number(x.listPriceTry) || null,
        currency: x.currency || "TRY",
        material: x.material || "",
        materialTr: x.materialTr || null,
        dimensions_m: x.dimensions_m || { w: 1.8, d: 0.9, h: 0.8 },
        thumbnailUrl: x.thumbnailUrl || null,
        glbUrl: x.glbUrl,
        cdnGlbUrl: x.cdnGlbUrl || "",
        sourceUrl: x.sourceUrl || "",
        generatorModel: x.generatorModel || "speridlabs/idol/max",
        requestId: x.requestId || "",
        generationSec: x.generationSec ?? null,
        costUsd: x.costUsd ?? 0.3,
        variants: Array.isArray(x.variants) ? x.variants.map((v) => ({
          ...v,
          id: v.id || "default",
          label: v.label || v.id || "Default",
          labelTr: v.labelTr || null,
          hex: v.hex || v.swatch || "#888888",
          glbUrl: v.glbUrl || v.glb || x.glbUrl,
          cdnGlbUrl: v.cdnGlbUrl || v.falUrl || "",
          thumbnailUrl: v.thumbnailUrl || v.thumbUrl || x.thumbnailUrl || null,
        })) : [],
      }));
    }
  } catch {}

  state.catalog = remote;
  for (const item of remote) {
    if (item.variants?.length && !state.selectedVariantBySku.has(item.id)) {
      const def = item.variants.find((v) => v.default) || item.variants[0];
      state.selectedVariantBySku.set(item.id, def.id);
    }
  }
  if (!state.selectedCatalogId && state.catalog.length) state.selectedCatalogId = state.catalog[0].id;
  const brandCount = new Set(remote.map((x) => x.brand).filter(Boolean)).size;
  if ($("catalogTitle")) $("catalogTitle").textContent = t("catalogTitleFull", { count: remote.length, brands: brandCount || 4 });
  if ($("tabCatalogCount")) $("tabCatalogCount").textContent = String(remote.length);

  renderCatalogFilterControls();
  renderCatalogList();
  renderSlotPanel();
  state.shopHome?.refresh();
  // Quietly prefetch fabric variant GLBs in background for instant 60 FPS material switches
  setTimeout(() => preloadCatalogVariants(), 1200);
  if (!silent && remote.length) showToast(t("toastLoadedCatalog", { count: remote.length, brands: brandCount }));
}

function getVariantLabel(v) {
  if (!v) return "";
  return (state.lang === "tr" && v.labelTr) ? v.labelTr : (v.label || v.id || "");
}

function getPlacedVariantLabel(pl) {
  if (!pl?.activeVariantId) return pl?.activeVariantLabel || "";
  const v = pl.item?.variants?.find((x) => x.id === pl.activeVariantId);
  return v ? getVariantLabel(v) : (pl.activeVariantLabel || "");
}

function getActiveVariant(item) {
  if (!item?.variants?.length) return null;
  const wanted = state.selectedVariantBySku.get(item.id);
  return item.variants.find((v) => v.id === wanted) || item.variants.find((v) => v.default) || item.variants[0];
}

function preloadCatalogVariants() {
  const urls = [];
  for (const item of state.catalog) {
    if (!item.variants || item.variants.length < 2) continue;
    for (const v of item.variants) {
      if (v.glbUrl && !glbCache.has(v.glbUrl) && !urls.includes(v.glbUrl)) {
        urls.push(v.glbUrl);
      }
    }
  }
  urls.forEach((url, idx) => {
    setTimeout(() => { loadGlbCloned(url).catch(() => {}); }, idx * 140);
  });
}

function brandSlug(brand) {
  return String(brand || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

async function switchPlacedVariant(uid, variantId) {
  const pl = state.placedItems.find((p) => p.uid === uid);
  if (!pl || !pl.item?.variants?.length) return;
  const variant = pl.item.variants.find((v) => v.id === variantId);
  if (!variant || !variant.glbUrl || pl.activeVariantId === variant.id) return;

  pushUndoSnapshot("variant");
  state.selectedVariantBySku.set(pl.item.id, variant.id);
  let rawScene;
  try {
    rawScene = await loadGlbCloned(variant.glbUrl);
  } catch (err) {
    showToast(t("toastFinishFailed", { err: err.message }), 3000);
    return;
  }

  const slot = pl.replacedIdx != null ? state.objectEntries.find((o) => o.index === pl.replacedIdx) : null;
  const itemW = Number(pl.item.dimensions_m?.w) || pl.finalW;
  const itemD = Number(pl.item.dimensions_m?.d) || pl.finalD;
  const targetW = (pl.fitToSlot && slot) ? slot.w : itemW;
  const norm = normalizeAndScaleModel(rawScene, targetW, itemD, itemW, itemD);

  pl.group.remove(pl.fitGroup);
  pl.group.add(norm.fit);
  pl.fitGroup = norm.fit;
  pl.rawAlignedW = norm.rawAlignedW;
  pl.finalW = norm.finalW;
  pl.finalD = norm.finalD;
  pl.finalH = norm.finalH;
  pl.activeVariantId = variant.id;
  pl.activeVariantLabel = variant.label;
  pl.activeThumbUrl = variant.thumbnailUrl || pl.item.thumbnailUrl;
  pl.activeGlbUrl = variant.glbUrl;
  pl.group.traverse((c) => { c.userData.placedUid = pl.uid; });

  renderSlotPanel();
  renderCatalogList();
  updatePlacedHud();
  showToast(t("toastFinishSwitched", { brand: pl.item.brand, label: getVariantLabel(variant) }), 2000);
}

function getSelectedCatalogItem() {
  return state.catalog.find((c) => c.id === state.selectedCatalogId) || state.catalog[0] || null;
}

// ---- Furniture Normalization, Grounding, Contact Shadows & Replacement
function normalizeAndScaleModel(rawScene, targetW, targetD, itemW, itemD) {
  rawScene.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if ("envMapIntensity" in m) m.envMapIntensity = 0.85;
        }
      }
    }
  });

  const b0 = new THREE.Box3().setFromObject(rawScene);
  const size = b0.getSize(new THREE.Vector3());
  const center = b0.getCenter(new THREE.Vector3());

  const fit = new THREE.Group();
  rawScene.position.set(-center.x, -b0.min.y, -center.z);
  fit.add(rawScene);

  const wantWideX = (itemW || targetW) >= (itemD || targetD);
  const rawWideX = size.x >= size.z;
  if (wantWideX !== rawWideX) fit.rotation.y = Math.PI / 2;

  const alignedW = wantWideX ? Math.max(size.x, size.z) : Math.min(size.x, size.z);
  const alignedD = wantWideX ? Math.min(size.x, size.z) : Math.max(size.x, size.z);
  const k = alignedW > 1e-4 ? (targetW / alignedW) : 1;
  fit.scale.setScalar(k);

  return { fit, scale: k, finalW: alignedW * k, finalD: alignedD * k, finalH: size.y * k, rawAlignedW: alignedW };
}

async function placeCatalogItem(item, { replaceSelected = false, yawOffsetDeg = 0, fitToSlot = false, slotIndex = null, overridePos = null, overrideYaw = null, silent = false, overrideUid = null, overrideVariantId = null, recordUndo = true, expectedPresetRunId = null } = {}) {
  if (!item) return null;
  if (expectedPresetRunId !== null && state.presetRunId !== expectedPresetRunId) return null;
  if (recordUndo && !silent && !state.isRestoringUndo) pushUndoSnapshot("place");
  const activeVar = (overrideVariantId && item.variants?.find((v) => v.id === overrideVariantId)) || getActiveVariant(item);
  const targetGlbUrl = activeVar?.glbUrl || item.glbUrl;
  const itemName = getItemName(item);
  if (!silent) showToast(t("toastLoadingItem", { name: itemName }), 0);

  let rawScene;
  try {
    rawScene = await loadGlbCloned(targetGlbUrl);
  } catch (err) {
    showToast(t("toastLoadFailed", { name: itemName, err: err.message }), 4000);
    return null;
  }
  if (expectedPresetRunId !== null && state.presetRunId !== expectedPresetRunId) return null;

  const targetSlotIdx = slotIndex !== null ? slotIndex : (replaceSelected ? state.selectedObjectIdx : null);
  const slot = targetSlotIdx !== null ? state.objectEntries.find((o) => o.index === targetSlotIdx) : null;
  const itemW = Number(item.dimensions_m?.w) || (slot ? slot.w : 1.8);
  const itemD = Number(item.dimensions_m?.d) || (slot ? slot.d : 0.9);
  // Pure 1:1 true real-world cm scale (never stretch retail SKU dimensions!)
  const targetW = itemW;

  const norm = normalizeAndScaleModel(rawScene, targetW, itemD, itemW, itemD);
  if (slot && slot.replacedByUid) removePlacedItem(slot.replacedByUid, false, false);

  const uid = overrideUid || `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const holder = new THREE.Group();
  holder.name = uid;
  holder.userData.placedUid = uid;
  holder.add(norm.fit);

  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(norm.finalW * 1.22, norm.finalD * 1.28),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.84, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.004;
  holder.add(shadowMesh);

  let pos, yaw;
  if (overridePos) {
    pos = new THREE.Vector3(overridePos.x, state.floorY, overridePos.z);
    yaw = (overrideYaw !== null ? overrideYaw : (slot ? slot.yaw : 0)) + THREE.MathUtils.degToRad(yawOffsetDeg);
    if (slot) slot.replacedByUid = uid;
  } else if (slot) {
    pos = new THREE.Vector3(slot.pos.x, state.floorY, slot.pos.z);
    yaw = slot.yaw + THREE.MathUtils.degToRad(yawOffsetDeg);
    slot.replacedByUid = uid;
  } else {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(activeCamera.quaternion);
    dir.y = 0;
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
    dir.normalize();
    const basePt = state.camMode === "plan" ? state.planCenter.clone() : activeCamera.position.clone().addScaledVector(dir, 2.4);
    yaw = Math.atan2(-dir.x, -dir.z) + THREE.MathUtils.degToRad(yawOffsetDeg);
    const solved = resolveObbPlacement({
      cx: basePt.x,
      cz: basePt.z,
      hw: norm.finalW * 0.5,
      hd: norm.finalD * 0.5,
      yaw,
      floorPoly: state.floorPoly,
      obstacles: getAllObstacleObbs(),
    });
    pos = new THREE.Vector3(solved.x, state.floorY, solved.z);
  }

  holder.position.copy(pos);
  holder.rotation.y = yaw;
  holder.traverse((c) => { c.userData.placedUid = uid; });
  state.placedGroup.add(holder);

  const rec = {
    uid, item, group: holder, fitGroup: norm.fit, shadowMesh,
    replacedIdx: slot ? slot.index : null,
    pos: pos.clone(), yaw, fitToSlot: false,
    rawAlignedW: norm.rawAlignedW,
    finalW: norm.finalW, finalD: norm.finalD, finalH: norm.finalH,
    activeVariantId: activeVar?.id || null,
    activeVariantLabel: activeVar?.label || null,
    activeThumbUrl: activeVar?.thumbnailUrl || item.thumbnailUrl,
    activeGlbUrl: targetGlbUrl,
  };
  state.placedItems.push(rec);
  state.activePlacedUid = uid;
  state.activeAssetId = null;

  refreshSlotVisibility();
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
  updateCoverageBadge();
  if (!silent) showToast(slot ? t("toastReplacedSlot", { slot: getVenueLabel(slot.label), name: itemName }) : t("toastPlacedFree", { name: itemName }));
  return rec;
}

async function loadMudoLoungeSet({ focusCam = true, presetRunId = null } = {}) {
  const runId = presetRunId ?? ++state.presetRunId;
  if (!state.catalog.some((c) => c.id === "mudo_march_sofa")) await loadCatalog(true);
  if (state.presetRunId !== runId) return [];
  const byId = (id) => state.catalog.find((c) => c.id === id);
  const sofa = byId("mudo_march_sofa");
  const armchair = byId("kelebek_tune_armchair");
  const table = byId("mudo_rachel_table");
  const lamp = byId("vivense_vesta_lamp");
  const diningTable = byId("tepehome_carmen_table");
  const consoleItem = byId("mudo_wabi_console");
  if (!sofa || !armchair || !table) {
    showToast(t("toastCatalogMissing"), 4000);
    return [];
  }

  pushUndoSnapshot("preset_vip");
  showToast(t("toastLoadingSet"), 0);
  for (const pl of [...state.placedItems]) removePlacedItem(pl.uid, true, false);

  const w0 = state.room?.walls?.[0];
  if (SCAN_ID === "scan_20261128T194021Z" && w0) {
    state.roomCleared = true;
    state.activePresetId = "vip_lounge";
    // Restore default stage props cleanly
    for (const a of state.sceneAssets) {
      if (a.kind === "prop") {
        a.hidden = false;
        a.pos.copy(a.origPos);
        a.yaw = a.origYaw;
        a.group.position.copy(a.origPos);
        a.group.rotation.y = a.origYaw;
      }
    }
    refreshSlotVisibility();
    const Mw0 = toMat4(w0.transform);
    const zdir = new THREE.Vector3(Mw0.elements[8], 0, Mw0.elements[10]).normalize();
    const faceStageYaw = Math.atan2(zdir.x, zdir.z); // +Z toward presentation screen & banners (same as bleachers & 31 chairs)
    const w0Pt = (lx, lz) => {
      const v = new THREE.Vector3(lx, 0, lz).applyMatrix4(Mw0);
      v.y = state.floorY;
      return v;
    };

    const placed = [];
    // 1. Mudo March Velvet Sofa in measured 2.30×1.05 m Stage Center Bay (#99 -> Fits +15 cm; faces presentation stage +Z)
    placed.push(await placeCatalogItem(sofa, { slotIndex: 99, silent: true, recordUndo: false, expectedPresetRunId: runId }));
    if (state.presetRunId !== runId) return [];
    // 2. Mudo Rachel Ceramic Coffee Table centered cleanly in front of sofa (45 cm legroom gap)
    placed.push(await placeCatalogItem(table, { slotIndex: null, overridePos: w0Pt(-1.10, 8.55), overrideYaw: faceStageYaw, silent: true, recordUndo: false, expectedPresetRunId: runId }));
    if (state.presetRunId !== runId) return [];
    // 3. Kelebek Tune Lounge Armchair angled warmly toward coffee table & stage
    placed.push(await placeCatalogItem(armchair, { slotIndex: null, overridePos: w0Pt(0.98, 8.15), overrideYaw: faceStageYaw - 0.56, silent: true, recordUndo: false, expectedPresetRunId: runId }));
    if (state.presetRunId !== runId) return [];
    // 4. Vivense Vesta Arched Floor Lamp beside left sofa armrest with generous 32 cm clearance
    if (lamp) {
      placed.push(await placeCatalogItem(lamp, { slotIndex: null, overridePos: w0Pt(-2.62, 7.15), overrideYaw: faceStageYaw + 0.48, silent: true, recordUndo: false, expectedPresetRunId: runId }));
      if (state.presetRunId !== runId) return [];
    }
    // 5. Tepe Home Carmen Stone-Top Hospitality Table on left VIP wing (generous 85 cm walkway)
    if (diningTable) {
      placed.push(await placeCatalogItem(diningTable, { slotIndex: null, overridePos: w0Pt(-3.88, 7.90), overrideYaw: faceStageYaw + Math.PI * 0.5, silent: true, recordUndo: false, expectedPresetRunId: runId }));
      if (state.presetRunId !== runId) return [];
    }

    state.selectedCatalogId = sofa.id;
    selectObject(99, false);
    if (placed[0]) selectPlaced(placed[0].uid);
    renderCatalogList();
    if (focusCam) focusLoungeHero();
    const brandSet = new Set(placed.filter(Boolean).map((p) => p.item.brand));
    showToast(t("toastVipLoaded", { count: placed.filter(Boolean).length, brands: brandSet.size }), 2600);
    return placed;
  }
  let consolePos = new THREE.Vector3(0.08, state.floorY, 3.40);
  const sofa8Slot = state.objectEntries.find((o) => o.index === 8);
  const consoleYaw = sofa8Slot ? sofa8Slot.yaw : -1.896;
  if (w0) {
    const Mw0 = toMat4(w0.transform);
    const zClear = state.loadedZones.includes("zone_lockers") ? 0.84 : 0.28;
    consolePos = new THREE.Vector3(-2.25, 0, zClear).applyMatrix4(Mw0);
    consolePos.y = state.floorY;
  }

  // Place Vesta Floor Lamp cleanly beside sofa #8 right armrest
  let lampPos = null;
  if (sofa8Slot) {
    const rightVec = new THREE.Vector3(Math.cos(sofa8Slot.yaw), 0, -Math.sin(sofa8Slot.yaw));
    const fwdVec = new THREE.Vector3(Math.sin(sofa8Slot.yaw), 0, Math.cos(sofa8Slot.yaw));
    lampPos = sofa8Slot.pos.clone().addScaledVector(rightVec, 1.38).addScaledVector(fwdVec, -0.15);
    lampPos.y = state.floorY;
  }

  const placed = [];
  placed.push(await placeCatalogItem(sofa, { slotIndex: 8, silent: true }));
  placed.push(await placeCatalogItem(armchair, { slotIndex: 15, silent: true }));
  placed.push(await placeCatalogItem(table, { slotIndex: 6, silent: true }));
  if (lamp && lampPos) {
    placed.push(await placeCatalogItem(lamp, { slotIndex: null, overridePos: lampPos, overrideYaw: consoleYaw, silent: true }));
  }
  const slot14 = state.objectEntries.find((o) => o.index === 14);
  if (diningTable && slot14) {
    placed.push(await placeCatalogItem(diningTable, { slotIndex: 14, silent: true }));
  } else if (consoleItem) {
    placed.push(await placeCatalogItem(consoleItem, { slotIndex: null, overridePos: consolePos, overrideYaw: consoleYaw, silent: true }));
  }

  state.selectedCatalogId = sofa.id;
  selectObject(8, false);
  if (placed[0]) selectPlaced(placed[0].uid);
  renderCatalogList();

  if (focusCam) focusLoungeHero();
  const brandSet = new Set(placed.filter(Boolean).map((p) => p.item.brand));
  showToast(t("toastSetLoaded", { count: placed.filter(Boolean).length, brands: brandSet.size }), 2600);
  return placed;
}

// ---- Undo Stack (Ctrl+Z / Cmd+Z, up to 30 snapshots: place, move, rotate, finish, remove)
state.undoStack = [];
state.isRestoringUndo = false;

function captureUndoSnapshot(kind = "") {
  return {
    kind,
    roomCleared: state.roomCleared,
    activePresetId: state.activePresetId,
    activePlacedUid: state.activePlacedUid,
    activeAssetId: state.activeAssetId,
    selectedObjectIdx: state.selectedObjectIdx,
    placed: state.placedItems.map((pl) => ({
      uid: pl.uid,
      skuId: pl.item.id,
      x: pl.pos.x,
      z: pl.pos.z,
      yaw: pl.yaw,
      replacedIdx: pl.replacedIdx,
      variantId: pl.activeVariantId,
    })),
    assets: state.sceneAssets.map((a) => ({
      id: a.id,
      x: a.pos.x,
      z: a.pos.z,
      yaw: a.yaw,
      hidden: !!a.hidden,
    })),
    extractedHidden: state.objectEntries.filter((o) => o.extractedHidden).map((o) => o.index),
  };
}

function pushUndoSnapshot(kind = "", preCaptured = null) {
  if (state.isRestoringUndo) return;
  const snap = preCaptured || captureUndoSnapshot(kind);
  state.undoStack.push(snap);
  if (state.undoStack.length > 30) state.undoStack.shift();
}

async function undoLastAction() {
  if (!state.undoStack.length) {
    showToast(t("toastNothingUndo"), 1600);
    return false;
  }
  const snap = state.undoStack.pop();
  state.isRestoringUndo = true;
  try {
    state.roomCleared = !!snap.roomCleared;
    state.activePresetId = snap.activePresetId || "default";
    if ($("presetSelect")) { $("presetSelect").value = state.activePresetId; syncCustomSelect($("presetSelect")); }

    // Clear current placed items silently
    for (const pl of [...state.placedItems]) removePlacedItem(pl.uid, true, false);

    // Restore scene assets
    const hiddenSet = new Set(snap.extractedHidden || []);
    for (const o of state.objectEntries) o.extractedHidden = hiddenSet.has(o.index);
    const assetById = new Map(state.sceneAssets.map((a) => [a.id, a]));
    for (const rec of snap.assets || []) {
      const a = assetById.get(rec.id);
      if (!a) continue;
      a.hidden = !!rec.hidden;
      a.pos.set(rec.x, state.floorY, rec.z);
      a.yaw = rec.yaw;
      a.group.position.copy(a.pos);
      a.group.rotation.y = a.yaw;
    }

    // Recreate placed items from snapshot (cached GLBs -> instant)
    for (const p of snap.placed || []) {
      const item = state.catalog.find((c) => c.id === p.skuId);
      if (!item) continue;
      if (p.variantId) state.selectedVariantBySku.set(item.id, p.variantId);
      await placeCatalogItem(item, {
        slotIndex: p.replacedIdx ?? null,
        overridePos: new THREE.Vector3(p.x, state.floorY, p.z),
        overrideYaw: p.yaw,
        overrideUid: p.uid,
        overrideVariantId: p.variantId,
        silent: true,
        recordUndo: false,
      });
    }

    state.activePlacedUid = snap.activePlacedUid && state.placedItems.some((x) => x.uid === snap.activePlacedUid)
      ? snap.activePlacedUid : null;
    state.activeAssetId = !state.activePlacedUid && snap.activeAssetId && state.sceneAssets.some((x) => x.id === snap.activeAssetId)
      ? snap.activeAssetId : null;
    state.selectedObjectIdx = snap.selectedObjectIdx ?? null;

    refreshSlotVisibility();
    updateSelectionAndRulers(false);
    renderCatalogList();
    renderSlotPanel();
    renderObjectsList();
    updatePlacedHud();
    updateCoverageBadge();
    pushLiveSnapshotSoon(true);
    showToast(t("toastUndone"), 1800);
    return true;
  } finally {
    state.isRestoringUndo = false;
  }
}

function removePlacedItem(uid, restoreSlot = true, recordUndo = true) {
  const idx = state.placedItems.findIndex((p) => p.uid === uid);
  if (idx < 0) return;
  if (recordUndo && !state.isRestoringUndo) pushUndoSnapshot("remove");
  const pl = state.placedItems[idx];
  state.placedGroup.remove(pl.group);
  if (restoreSlot && pl.replacedIdx != null) {
    const slot = state.objectEntries.find((o) => o.index === pl.replacedIdx);
    if (slot) slot.replacedByUid = null;
  }
  state.placedItems.splice(idx, 1);
  if (state.activePlacedUid === uid) {
    state.activePlacedUid = state.placedItems[state.placedItems.length - 1]?.uid || null;
  }
  refreshSlotVisibility();
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
  updateCoverageBadge();
}

function wrapAngleDelta(a) {
  let d = (a + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

// ---- Unified Collision-Safe Rotation Engine (3D Handle + Shift+Drag + Buttons + Keyboard + Live Remote)
// NEVER applies nextYaw when collision solver reports blocked — reverts cleanly to prevYaw with visual & toast feedback!
function tryApplyEntityRotation(ent, nextYaw, { allowStepFallback = false, showBlockedToast = true, flashBlocked = false } = {}) {
  if (!ent?.ref) return { applied: false, blocked: false };
  const ref = ent.ref;
  const prevYaw = ref.yaw;
  const prevPos = ref.pos.clone();
  const hw = (ent.type === "placed" ? ref.finalW : ref.w) * 0.5;
  const hd = (ent.type === "placed" ? ref.finalD : ref.d) * 0.5;
  const obstacles = getAllObstacleObbs(ent.key);

  const testYaw = (candidateYaw) => resolveObbPlacement({
    cx: prevPos.x,
    cz: prevPos.z,
    hw,
    hd,
    yaw: candidateYaw,
    floorPoly: state.floorPoly,
    obstacles,
    prevPos,
  });

  let solved = testYaw(nextYaw);
  let appliedYaw = nextYaw;
  let wasBlocked = solved.blocked;

  // During continuous 3D handle drag, allow stepping halfway up to the contact edge instead of freezing far away
  if (wasBlocked && allowStepFallback) {
    const delta = wrapAngleDelta(nextYaw - prevYaw);
    for (const frac of [0.5, 0.25]) {
      if (Math.abs(delta * frac) < 0.004) break;
      const cand = prevYaw + delta * frac;
      const sub = testYaw(cand);
      if (!sub.blocked) {
        solved = sub;
        appliedYaw = cand;
        break;
      }
    }
  }

  if (solved.blocked) {
    // Strictly revert to previous collision-free yaw & position (ZERO clipping into walls or chairs!)
    ref.yaw = prevYaw;
    ref.group.rotation.y = prevYaw;
    ref.pos.copy(prevPos);
    ref.group.position.copy(prevPos);
    updateSelectionAndRulers(true);
    renderSlotPanel();
    if (flashBlocked) {
      clearTimeout(state.blockedFlashTimer);
      state.blockedFlashTimer = setTimeout(() => {
        if (!state.rotatingEntity && !state.draggingEntity) updateSelectionAndRulers(false);
      }, 750);
    }
    if (showBlockedToast && performance.now() - state.lastBlockedToastAt > 1100) {
      state.lastBlockedToastAt = performance.now();
      showToast(t("toastRotBlocked", { target: solved.hitLabel || t("nearbyObstacle") }), 1500);
    }
    return { applied: false, blocked: true, hitLabel: solved.hitLabel };
  }

  clearTimeout(state.blockedFlashTimer);
  ref.yaw = appliedYaw;
  ref.group.rotation.y = appliedYaw;
  ref.pos.set(solved.x, state.floorY, solved.z);
  ref.group.position.copy(ref.pos);
  if (ent.type === "placed") maybeDetachSlotIfMoved(ref);
  updateSelectionAndRulers(wasBlocked);
  renderSlotPanel();
  updatePlacedHud();
  if (wasBlocked && showBlockedToast && performance.now() - state.lastBlockedToastAt > 1100) {
    state.lastBlockedToastAt = performance.now();
    showToast(t("toastRotBlocked", { target: solved.hitLabel || t("nearbyObstacle") }), 1500);
  }
  return { applied: true, blocked: wasBlocked, hitLabel: solved.hitLabel };
}

function rotateActiveEntity(deg) {
  const ent = getActiveEntity();
  if (!ent) return { applied: false, blocked: false };
  const snap = captureUndoSnapshot("rotate");
  const nextYaw = ent.yaw + THREE.MathUtils.degToRad(deg);
  const res = tryApplyEntityRotation(ent, nextYaw, {
    allowStepFallback: false,
    showBlockedToast: true,
    flashBlocked: true,
  });
  if (res.applied) pushUndoSnapshot("rotate", snap);
  return res;
}

const rotateActivePlaced = rotateActiveEntity;

async function duplicateActiveEntity() {
  const ent = getActiveEntity();
  if (!ent || ent.type !== "placed") return null;
  const pl = ent.ref;
  const offset = new THREE.Vector3(Math.cos(pl.yaw) * (pl.finalW + 0.28), 0, -Math.sin(pl.yaw) * (pl.finalW + 0.28));
  const target = pl.pos.clone().add(offset);
  const solved = resolveObbPlacement({
    cx: target.x,
    cz: target.z,
    hw: pl.finalW * 0.5,
    hd: pl.finalD * 0.5,
    yaw: pl.yaw,
    floorPoly: state.floorPoly,
    obstacles: getAllObstacleObbs(),
  });
  return placeCatalogItem(pl.item, {
    slotIndex: null,
    overridePos: new THREE.Vector3(solved.x, state.floorY, solved.z),
    overrideYaw: pl.yaw,
    silent: false,
  });
}

function removeActiveEntity() {
  const ent = getActiveEntity();
  if (!ent) return;
  if (ent.type === "placed") {
    removePlacedItem(ent.ref.uid, true, true);
    return;
  }
  pushUndoSnapshot("remove_asset");
  const a = ent.ref;
  a.hidden = true;
  if (a.slotIndex != null) {
    const slot = state.objectEntries.find((o) => o.index === a.slotIndex);
    if (slot) slot.extractedHidden = true;
  }
  state.activeAssetId = null;
  refreshSlotVisibility();
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
  updateCoverageBadge();
  showToast(t("toastRemovedAsset", { label: getVenueLabel(a.label) }), 2200);
}

function resetActiveAssetPose() {
  const ent = getActiveEntity();
  if (!ent || ent.type !== "asset") return;
  pushUndoSnapshot("reset_asset");
  const a = ent.ref;
  a.pos.copy(a.origPos);
  a.yaw = a.origYaw;
  a.group.position.copy(a.origPos);
  a.group.rotation.y = a.origYaw;
  updateSelectionAndRulers();
  renderSlotPanel();
  showToast(t("toastResetAsset", { label: getVenueLabel(a.label) }), 1800);
}

function deselectAll() {
  state.activePlacedUid = null;
  state.activeAssetId = null;
  state.selectedObjectIdx = null;
  updateSelectionAndRulers();
  renderSlotPanel();
  renderObjectsList();
  updatePlacedHud();
}

// ---- 1-Click Event Layout Presets (Hackathon Venue Transformation on Bilişim Vadisi Main Stage!)
async function applyEventPreset(presetId, { focusCam = true } = {}) {
  state.activePresetId = presetId;
  for (const b of document.querySelectorAll("[data-preset]")) {
    b.classList.toggle("active", b.dataset.preset === presetId);
  }
  const presetSel = $("presetSelect");
  if (presetSel) { presetSel.value = presetId; syncCustomSelect(presetSel); }

  if (presetId === "default") {
    pushUndoSnapshot("preset_default");
    restoreRealObjectsAll();
    if (focusCam) focusLoungeHero();
    return;
  }
  if (presetId === "empty") {
    pushUndoSnapshot("preset_empty");
    clearRoomAll();
    if (focusCam) focusLoungeHero();
    return;
  }
  if (presetId === "vip_lounge") {
    const runId = ++state.presetRunId;
    const placed = await loadMudoLoungeSet({ focusCam, presetRunId: runId });
    if (state.presetRunId !== runId) return;
    if (placed?.length) {
      state.activePresetId = "vip_lounge";
      if (presetSel) presetSel.value = "vip_lounge";
    }
    return;
  }

  const runId = ++state.presetRunId;
  if (!state.catalog.some((c) => c.id === "mudo_march_sofa")) await loadCatalog(true);
  if (state.presetRunId !== runId) return;
  const byId = (id) => state.catalog.find((c) => c.id === id);
  const w0 = state.room?.walls?.[0];
  if (!w0) return;

  pushUndoSnapshot(`preset_${presetId}`);
  const Mw0 = toMat4(w0.transform);
  const zdir = new THREE.Vector3(Mw0.elements[8], 0, Mw0.elements[10]).normalize();
  const faceCamYaw = Math.atan2(zdir.x, zdir.z);
  const w0Pt = (lx, lz) => {
    const v = new THREE.Vector3(lx, 0, lz).applyMatrix4(Mw0);
    v.y = state.floorY;
    return v;
  };

  for (const pl of [...state.placedItems]) removePlacedItem(pl.uid, true, false);
  // Reset stage props before arranging
  for (const a of state.sceneAssets) {
    if (a.kind === "prop") {
      a.hidden = false;
      a.pos.copy(a.origPos);
      a.yaw = a.origYaw;
      a.group.position.copy(a.origPos);
      a.group.rotation.y = a.origYaw;
    }
  }

  if (presetId === "keynote_panel") {
    showToast(t("toastKeynoteLoading"), 0);
    state.roomCleared = true;
    for (const a of state.sceneAssets) {
      if (a.kind === "plant") a.hidden = false;
    }
    refreshSlotVisibility();
    state.extraPropsGroup.visible = true;
    for (const a of state.sceneAssets) {
      if (a.kind === "plant") a.group.visible = true;
    }

    // Speakers & lectern sit on the Presentation Stage (z ≈ 9.2–9.8 m) facing -Z TOWARD the bleachers audience!
    const faceAudienceYaw = faceCamYaw + Math.PI;

    // Roll white curved `go` Speaker Lectern out onto stage-right facing -Z (smooth curved front toward bleachers audience!)
    const lectern = state.sceneAssets.find((a) => a.id === "prop_lectern_podium");
    if (lectern) {
      const lp = w0Pt(-3.15, 9.20);
      lectern.pos.copy(lp);
      lectern.group.position.copy(lp);
      lectern.yaw = -Math.PI * 0.5;
      lectern.group.rotation.y = lectern.yaw;
    }

    const placed = [];
    const sofa = byId("mudo_march_sofa");
    const kChair = byId("kelebek_tune_armchair");
    const cTable = byId("mudo_rachel_table");
    const lamp = byId("vivense_vesta_lamp");
    // Fireside panel: 2-guest Mudo March sofa + moderator Kelebek Tune armchair + Rachel table + Vesta lamp facing bleachers!
    if (sofa) placed.push(await placeCatalogItem(sofa, { slotIndex: null, overridePos: w0Pt(0.05, 9.55), overrideYaw: faceAudienceYaw - 0.16, silent: true, recordUndo: false, expectedPresetRunId: runId }));
    if (state.presetRunId !== runId) return;
    if (kChair) placed.push(await placeCatalogItem(kChair, { slotIndex: null, overridePos: w0Pt(-2.05, 9.15), overrideYaw: faceAudienceYaw + 0.46, silent: true, recordUndo: false, expectedPresetRunId: runId }));
    if (state.presetRunId !== runId) return;
    if (cTable) placed.push(await placeCatalogItem(cTable, { slotIndex: null, overridePos: w0Pt(-0.62, 8.10), overrideYaw: faceAudienceYaw, silent: true, recordUndo: false, expectedPresetRunId: runId }));
    if (state.presetRunId !== runId) return;
    if (lamp) placed.push(await placeCatalogItem(lamp, { slotIndex: null, overridePos: w0Pt(1.55, 9.55), overrideYaw: faceAudienceYaw - 0.55, silent: true, recordUndo: false, expectedPresetRunId: runId }));
    if (state.presetRunId !== runId) return;

    if (placed[0]) selectPlaced(placed[0].uid);
    if (focusCam) focusKeynoteAudienceView();
    showToast(t("toastKeynoteLoaded"), 2600);
    return;
  }

  if (presetId === "networking") {
    showToast(t("toastNetworkingLoading"), 0);
    state.roomCleared = true;
    refreshSlotVisibility();
    state.extraPropsGroup.visible = true;
    for (const a of state.sceneAssets) {
      if (a.kind === "plant") { a.hidden = false; a.group.visible = true; }
    }

    // Distinct 3-zone Cocktail & Bistro Networking layout using our 35-SKU multi-brand catalog:
    // Zone 1 (left): Vivense Madera Dining Table + 2 Tepe Home Stafford leather chairs + 2 Vivense Calen terracotta chairs
    // Zone 2 (center-right): Vivense Side Round Fluted Oak Cocktail Table + 3-way lounge conversation corner (Tepe Home Oregon + Kelebek Lisa + Kelebek Poggie)
    // Zone 3 (right wing): Mudo Wabi Solid Oak Bar Station + Vivense Vesta Arched Floor Lamp
    const plan = [
      { id: "vivense_madera_dining_table", lx: -2.95, lz: 7.55, yaw: faceCamYaw + Math.PI * 0.5 },
      { id: "tepehome_stafford_chair",     lx: -3.88, lz: 7.05, yaw: faceCamYaw + Math.PI * 0.5 },
      { id: "tepehome_stafford_chair",     lx: -3.88, lz: 8.05, yaw: faceCamYaw + Math.PI * 0.5 },
      { id: "vivense_calen_chair",         lx: -1.98, lz: 7.05, yaw: faceCamYaw - Math.PI * 0.5 },
      { id: "vivense_calen_chair",         lx: -1.98, lz: 8.05, yaw: faceCamYaw - Math.PI * 0.5 },
      { id: "vivense_side_coffee_table",   lx:  0.55, lz: 7.55, yaw: faceCamYaw },
      { id: "tepehome_oregon_armchair",    lx: -0.35, lz: 6.45, yaw: faceCamYaw + 0.65 },
      { id: "kelebek_lisa_armchair",       lx:  1.55, lz: 6.60, yaw: faceCamYaw - 0.72 },
      { id: "kelebek_poggie_armchair",     lx:  0.70, lz: 8.85, yaw: faceCamYaw + Math.PI - 0.14 },
      { id: "mudo_wabi_console",           lx:  3.15, lz: 7.55, yaw: faceCamYaw - Math.PI * 0.5 },
      { id: "vivense_vesta_lamp",          lx:  3.15, lz: 6.08, yaw: faceCamYaw - 0.85 },
    ];

    const placed = [];
    for (const step of plan) {
      const sku = byId(step.id);
      if (!sku) continue;
      const p = await placeCatalogItem(sku, {
        slotIndex: null,
        overridePos: w0Pt(step.lx, step.lz),
        overrideYaw: step.yaw,
        silent: true,
        recordUndo: false,
        expectedPresetRunId: runId,
      });
      if (state.presetRunId !== runId) return;
      if (p) placed.push(p);
    }

    if (placed[0]) selectPlaced(placed[0].uid);
    if (focusCam) focusNetworkingView();
    const brandSet = new Set(placed.map((p) => p.item.brand));
    showToast(t("toastNetworkingLoaded", { count: placed.length, brands: brandSet.size }), 2600);
  }
}

function computePlacedFit(pl) {
  const slot = pl.replacedIdx != null ? state.objectEntries.find((o) => o.index === pl.replacedIdx) : null;
  const dims = getExactDimsCm(pl, pl.finalW, pl.finalD, pl.finalH);
  if (!slot) {
    return { status: "ok", isSlotFit: false, label: t("freePlacement"), detail: `${dims.w} × ${dims.d} cm` };
  }
  const dw = slot.w - (Number(pl.item?.dimensions_m?.w) || pl.finalW);
  const dd = slot.d - (Number(pl.item?.dimensions_m?.d) || pl.finalD);
  const bayDetail = t("bayDetail", { idx: slot.index, w: Math.round(slot.w * 100), d: Math.round(slot.d * 100) });
  if (dw < -0.05 || dd < -0.18) {
    return {
      status: "bad",
      isSlotFit: true,
      label: dw < -0.05 ? t("fitTooWide", { cm: Math.round(-dw * 100) }) : t("fitTooDeep", { cm: Math.round(-dd * 100) }),
      detail: bayDetail,
    };
  }
  if (dw < 0.08 || dd < 0.0) {
    return {
      status: "warn",
      isSlotFit: true,
      label: t("fitTight"),
      detail: bayDetail,
    };
  }
  return {
    status: "ok",
    isSlotFit: true,
    label: t("fitFits", { cm: Math.round(dw * 100) }),
    detail: bayDetail,
  };
}

function updatePlacedHud() {
  const count = state.placedItems.length;
  const totalTry = getRoomTotalTry();
  if ($("placedCount")) $("placedCount").textContent = `${count} placed`;
  if ($("summaryBadge")) $("summaryBadge").textContent = String(count);
  const totalPill = $("summaryTotalPill");
  if (totalPill) {
    if (count > 0 && totalTry > 0) {
      totalPill.textContent = `· ${formatTry(totalTry)}`;
      totalPill.style.display = "inline";
    } else {
      totalPill.textContent = "";
      totalPill.style.display = "none";
    }
  }

  updateCoverageBadge();
  renderFloatingItemBar();
  pushLiveSnapshotSoon(false);
  state.shopHome?.refresh();
  if ($("summaryModal")?.classList.contains("open")) renderSummaryModal();
}

function renderFloatingItemBar() {
  const bar = $("floatingItemBar");
  if (!bar) return;
  const ent = getActiveEntity();
  if (!ent || state.camMode === "compare") {
    bar.classList.remove("show");
    updateMobileJoystickVisibility();
    return;
  }

  dismissWelcomeBanner(false);
  bar.classList.add("show");
  const dims = ent.type === "placed"
    ? getExactDimsCm(ent.ref, ent.w, ent.d, ent.h)
    : { w: Math.round(ent.w * 100), d: Math.round(ent.d * 100), h: Math.round(ent.h * 100) };
  const priceTxt = ent.type === "placed" && ent.ref.item?.priceTry ? ` · ${formatTry(ent.ref.item.priceTry)}` : "";
  if ($("floatBrandLogo")) {
    $("floatBrandLogo").innerHTML = ent.type === "placed" ? brandLogoHtml(ent.brand) : "";
  }
  $("floatItemName").textContent = ent.label;
  $("floatItemMeta").textContent = `${ent.brand}${priceTxt} · ${dims.w}×${dims.d}×H${dims.h} cm`;

  const buyLink = $("floatBuyLink");
  if (buyLink) {
    const srcUrl = ent.type === "placed" ? ent.ref.item?.sourceUrl : "";
    if (srcUrl) {
      buyLink.href = srcUrl;
      buyLink.title = t("cardShopTitle", { brand: ent.brand });
      buyLink.classList.add("show");
    } else {
      buyLink.classList.remove("show");
    }
  }

  const fitChip = $("floatFitChip");
  if (fitChip) {
    if (ent.type === "placed") {
      const fit = computePlacedFit(ent.ref);
      fitChip.style.display = "inline-flex";
      fitChip.className = `float-fit ${fit.status}`;
      fitChip.textContent = fit.label;
    } else {
      fitChip.style.display = "inline-flex";
      fitChip.className = "float-fit ok";
      fitChip.textContent = t("movable1to1");
    }
  }

  const dupBtn = $("floatDuplicate");
  const resetBtn = $("floatResetPose");
  if (dupBtn) dupBtn.style.display = ent.type === "placed" ? "inline-flex" : "none";
  if (resetBtn) resetBtn.style.display = ent.type === "asset" ? "inline-flex" : "none";

  const swWrap = $("floatSwatchWrap");
  const swRow = $("floatSwatchRow");
  if (swWrap && swRow) {
    if (ent.type === "placed" && ent.ref.item?.variants?.length > 1) {
      swWrap.style.display = "flex";
      $("floatSwatchLabel").textContent = getPlacedVariantLabel(ent.ref) || getVariantLabel(ent.ref.item.variants[0]);
      swRow.innerHTML = "";
      for (const v of ent.ref.item.variants) {
        const vLbl = getVariantLabel(v);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch-dot" + (v.id === ent.ref.activeVariantId ? " active" : "");
        b.style.background = v.hex || v.swatch || "#888";
        b.title = `${vLbl} (60 FPS)`;
        b.setAttribute("aria-label", vLbl);
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          switchPlacedVariant(ent.ref.uid, v.id);
        });
        swRow.appendChild(b);
      }
    } else {
      swWrap.style.display = "none";
    }
  }
  updateMobileJoystickVisibility();
}

const _projVec = new THREE.Vector3();
const priceTagDomMap = new Map();

function getVisibleIslandRects(wrapRect) {
  const selectors = ["#brandIsland", ".island-tr", "#bottomDock", "#floatingItemBar", ".island-bl", ".island-br", "#planLegend", "#mobileJoystick"];
  const rects = [];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    rects.push({
      l: r.left - wrapRect.left - 8,
      r: r.right - wrapRect.left + 8,
      t: r.top - wrapRect.top - 8,
      b: r.bottom - wrapRect.top + 8,
    });
  }
  return rects;
}

function updatePriceTagOverlay(wrapRect, existingIslandRects = null) {
  const tagOverlay = $("priceTagOverlay");
  if (!tagOverlay) return;

  const activeUids = new Set(state.placedItems.map((p) => p.uid));
  for (const [uid, rec] of priceTagDomMap.entries()) {
    if (!activeUids.has(uid)) {
      rec.el.remove();
      priceTagDomMap.delete(uid);
    }
  }

  const hidden = !wrapRect
    || !state.showPriceTags
    || state.camMode === "compare"
    || state.shopHome?.isOpen()
    || isAnyOverlayOpen()
    || !state.placedItems.length;

  if (hidden) {
    if (tagOverlay.style.display !== "none") tagOverlay.style.display = "none";
    return;
  }
  if (tagOverlay.style.display === "none") tagOverlay.style.display = "";

  const cw = wrapRect.width;
  const ch = wrapRect.height;
  const islandRects = (existingIslandRects && existingIslandRects.length)
    ? existingIslandRects
    : getVisibleIslandRects(wrapRect);
  const placedTagRects = [];

  // Project active selected item first so it claims priority screen space
  const ordered = state.placedItems.length > 1 && state.activePlacedUid
    ? [
      ...state.placedItems.filter((p) => p.uid === state.activePlacedUid),
      ...state.placedItems.filter((p) => p.uid !== state.activePlacedUid),
    ]
    : state.placedItems;

  const hitsAnyRect = (l, r, t, b, rects) => {
    for (const ir of rects) {
      if (r > ir.l && l < ir.r && b > ir.t && t < ir.b) {
        return true;
      }
    }
    return false;
  };

  for (const pl of ordered) {
    let rec = priceTagDomMap.get(pl.uid);
    const priceStr = pl.item?.priceTry ? formatTry(pl.item.priceTry) : "";
    const srcUrl = pl.item?.sourceUrl || "";
    const itemLabel = getItemName(pl.item);
    const contentKey = `${pl.item?.brand || ""}|${priceStr}|${srcUrl}|${itemLabel}|${state.lang}`;

    if (!rec) {
      const el = document.createElement("div");
      el.className = "price-tag-pill";
      el.style.top = "0px";
      el.style.left = "0px";
      el.setAttribute("role", "button");
      el.tabIndex = 0;
      el.dataset.uid = pl.uid;
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.addEventListener("click", (e) => {
        if (e.target.closest(".price-tag-buy")) {
          e.stopPropagation();
          return;
        }
        e.stopPropagation();
        selectPlaced(pl.uid);
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          selectPlaced(pl.uid);
        }
      });
      tagOverlay.appendChild(el);
      rec = { el, key: "", halfW: 68, fullH: 34, measured: false };
      priceTagDomMap.set(pl.uid, rec);
    }

    if (rec.key !== contentKey) {
      const buyTitle = t("cardShopTitle", { brand: pl.item?.brand || "" }).replace(/"/g, "&quot;");
      const buyHtml = srcUrl
        ? `<a class="price-tag-buy" href="${srcUrl}" target="_blank" rel="noopener noreferrer" title="${buyTitle}" aria-label="${buyTitle}">↗</a>`
        : "";
      rec.el.dataset.name = itemLabel;
      rec.el.innerHTML = `${brandLogoHtml(pl.item?.brand || "")}<span class="pt-price">${priceStr}</span>${buyHtml}`;
      rec.el.querySelector(".price-tag-buy")?.addEventListener("click", (e) => e.stopPropagation());
      rec.el.querySelector(".price-tag-buy")?.addEventListener("pointerdown", (e) => e.stopPropagation());
      rec.key = contentKey;
      rec.measured = false;
    }

    rec.el.classList.toggle("active", state.activePlacedUid === pl.uid);

    const anchorHeights = [
      state.floorY + (pl.finalH || 0.8) + 0.16,
      state.floorY + Math.min((pl.finalH || 0.8) * 0.55, 0.95),
    ];
    const halfW = rec.halfW;
    const fullH = rec.fullH;
    let placedX = null;
    let placedY = null;

    for (const anchorY of anchorHeights) {
      _projVec.set(pl.pos.x, anchorY, pl.pos.z).project(activeCamera);
      if (_projVec.z > 1 || _projVec.z < -1) continue;
      const sx = (_projVec.x * 0.5 + 0.5) * cw;
      let sy = (-_projVec.y * 0.5 + 0.5) * ch;

      for (const pr of placedTagRects) {
        if (sx + halfW > pr.l && sx - halfW < pr.r && sy + 6 > pr.t && sy - fullH < pr.b) {
          sy = pr.t - 8;
        }
      }

      const l = sx - halfW;
      const r = sx + halfW;
      const top = sy - fullH;
      const bot = sy + 6;

      if (l < 8 || r > cw - 8 || top < 8 || bot > ch - 8) continue;
      if (hitsAnyRect(l, r, top, bot, islandRects)) continue;
      placedX = sx;
      placedY = sy;
      break;
    }

    if (placedX === null) {
      if (rec.el.style.display !== "none") rec.el.style.display = "none";
      continue;
    }

    placedTagRects.push({ l: placedX - halfW, r: placedX + halfW, t: placedY - fullH, b: placedY + 6 });
    if (rec.el.style.display === "none") rec.el.style.display = "";
    rec.el.style.transform = `translate3d(${Math.round(placedX)}px, ${Math.round(placedY)}px, 0) translate(-50%, -100%)`;

    if (!rec.measured && rec.el.offsetWidth > 0) {
      rec.halfW = Math.max(44, rec.el.offsetWidth * 0.5 + 4);
      rec.fullH = Math.max(28, rec.el.offsetHeight + 6);
      rec.measured = true;
    }
  }
}

function updateProjectedOverlays() {
  const wrap = $("viewportWrap");
  const overlay = $("rulerOverlay");
  if (!wrap || state.camMode === "compare") {
    if (overlay) overlay.innerHTML = "";
    updatePriceTagOverlay(null, null);
    return;
  }
  const wrapRect = wrap.getBoundingClientRect();
  const cw = wrapRect.width;
  const ch = wrapRect.height;
  let islandRects = null;

  // Project 3D ruler labels cleanly into #rulerOverlay while avoiding ALL visible floating islands AND pill-to-pill overlap!
  if (overlay) {
    const anchors = state.rulerAnchors || [];
    islandRects = anchors.length ? getVisibleIslandRects(wrapRect) : null;
    const placedPillRects = [];
    while (overlay.children.length > anchors.length) overlay.lastElementChild.remove();
    while (overlay.children.length < anchors.length) {
      const sp = document.createElement("span");
      sp.className = "ruler-pill";
      overlay.appendChild(sp);
    }
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const el = overlay.children[i];
      _projVec.copy(a.worldPos).project(activeCamera);
      if (_projVec.z > 1 || _projVec.z < -1) {
        el.style.display = "none";
        continue;
      }
      const sx = (_projVec.x * 0.5 + 0.5) * cw;
      let sy = (-_projVec.y * 0.5 + 0.5) * ch;
      const halfW = Math.max(28, a.text.length * 3.7 + 10);
      const halfH = 13;

      // De-overlap against previously placed ruler pills cleanly
      for (const pr of placedPillRects) {
        if (sx + halfW > pr.l && sx - halfW < pr.r && sy + halfH > pr.t && sy - halfH < pr.b) {
          sy = pr.b + halfH + 4;
        }
      }

      if (sx - halfW < 6 || sx + halfW > cw - 6 || sy - halfH < 6 || sy + halfH > ch - 6) {
        el.style.display = "none";
        continue;
      }
      let overlapsIsland = false;
      for (const ir of (islandRects || [])) {
        if (sx + halfW > ir.l && sx - halfW < ir.r && sy + halfH > ir.t && sy - halfH < ir.b) {
          overlapsIsland = true;
          break;
        }
      }
      if (overlapsIsland) {
        el.style.display = "none";
        continue;
      }
      placedPillRects.push({ l: sx - halfW, r: sx + halfW, t: sy - halfH, b: sy + halfH });
      el.style.display = "inline-block";
      el.className = `ruler-pill ${a.kind}`;
      if (el.textContent !== a.text) el.textContent = a.text;
      el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
    }
  }

  updatePriceTagOverlay(wrapRect, islandRects);
}

function getDoorwayReport() {
  return evaluateDoorwayFit(state.placedItems, state.room);
}

function renderSummaryModal() {
  const list = $("summaryList");
  const stats = $("summaryStats");
  const doorwayBar = $("summaryDoorwayBar");
  const platBar = $("summaryPlatformBar");
  const goBtn = $("btnGoBrandStore");
  const items = state.placedItems;
  $("summarySubtitle").textContent = t("summarySub", { room: state.roomDisplayName, area: state.roomSummaryLabel || "187.3 m²" });

  const results = items.map((pl) => ({ pl, fit: computePlacedFit(pl) }));
  const doorway = getDoorwayReport();
  const bayFitN = results.filter((r) => r.fit.isSlotFit && r.fit.status === "ok").length;
  const freeN = results.filter((r) => !r.fit.isSlotFit).length;
  const warnN = results.filter((r) => r.fit.status === "warn").length;
  const badN = results.filter((r) => r.fit.status === "bad").length;
  const totalTry = getRoomTotalTry();

  const brandMap = new Map();
  for (const pl of items) {
    const b = pl.item.brand || "Brand";
    if (!brandMap.has(b)) brandMap.set(b, { items: [], totalTry: 0 });
    const rec = brandMap.get(b);
    rec.items.push(pl);
    rec.totalTry += Number(pl.item.priceTry) || 0;
  }
  const brandCount = brandMap.size;

  const fitStatText = badN
    ? (badN === 1 ? t("fitOversizeOne") : t("fitOversizeMany", { n: badN }))
    : (bayFitN && freeN ? t("fitBayAndFree", { bay: bayFitN, free: freeN })
      : (bayFitN ? (warnN ? t("fitBayTight", { bay: bayFitN, warn: warnN }) : t("fitBayOnly", { bay: bayFitN }))
        : (freeN ? t("fitFreeOnly", { free: freeN }) : "0")));
  const fitStatCls = badN ? "bad" : (warnN ? "warn" : "ok");
  const storeWord = brandCount === 1 ? t("storeSingular") : t("storePlural");

  stats.innerHTML = `
    <div class="stat-box"><div class="stat-label">${t("statItemsStores")}</div><div class="stat-val">${items.length}${brandCount ? ` · ${brandCount} ${storeWord}` : ""}</div></div>
    <div class="stat-box"><div class="stat-label">${t("statEstTotal")}</div><div class="stat-val">${totalTry > 0 ? formatTry(totalTry) : "—"}</div></div>
    <div class="stat-box"><div class="stat-label">${t("statFitStatus")}</div><div class="stat-val ${fitStatCls}">${fitStatText}</div></div>
  `;

  list.innerHTML = "";
  if (!items.length) {
    if (doorwayBar) doorwayBar.classList.remove("show");
    if (platBar) platBar.style.display = "none";
    list.innerHTML = `
      <div class="sum-empty">
        <div>${t("summaryEmpty")}</div>
        <button class="btn btn-accent btn-sm" id="btnSummaryLoadSet">${t("summaryLoadSet")}</button>
      </div>
    `;
    $("btnSummaryLoadSet")?.addEventListener("click", async () => {
      await loadMudoLoungeSet({ focusCam: true });
      renderSummaryModal();
    });
    goBtn.style.display = "inline-flex";
    goBtn.href = "https://www.mudo.com.tr/mobilya/";
    goBtn.textContent = t("browseMudo");
    return;
  }

  // Passive Delivery Doorway Check strip (scanned venue doors + 80 cm standard apartment door)
  if (doorwayBar) {
    const ds = doorway.summary;
    const homeCm = doorway.standardHomeDoorCm || 80;
    const venueCm = doorway.minVenueDoorCm || 209;
    let statusCls = "ok";
    let statusTxt = t("doorwayAllPass", { homeCm });
    if (ds.venueBlockedCount > 0) {
      statusCls = "bad";
      statusTxt = t("doorwayVenueBlockedSummary", { blocked: ds.venueBlockedCount, venueCm });
    } else if (ds.blockedCount > 0) {
      statusCls = "bad";
      statusTxt = t("doorwayBlockedSummary", { blocked: ds.blockedCount, homeCm });
    } else if (ds.tightCount > 0) {
      statusCls = "warn";
      statusTxt = t("doorwayTightSummary", { tight: ds.tightCount, homeCm });
    }
    doorwayBar.classList.add("show");
    doorwayBar.innerHTML = `
      <div class="sum-doorway-head">
        <span class="sum-doorway-title">
          <svg class="icon" viewBox="0 0 24 24"><path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/></svg>
          <span>${t("doorwayTitle")}</span>
        </span>
        <span class="sum-doorway-status ${statusCls}">${statusTxt}</span>
      </div>
      <div class="sum-doorway-meta">${t("doorwayVenueMeta", { venueCm, homeCm })}</div>
    `;
  }

  if (platBar) {
    platBar.style.display = "flex";
    platBar.innerHTML = `<span class="sum-platform-label">${t("compareByStore")}</span>`;
    for (const [brand, entry] of brandMap.entries()) {
      const firstUrl = entry.items.find((p) => p.item.sourceUrl)?.item.sourceUrl || "#";
      const subStr = entry.totalTry > 0 ? ` · ${formatTry(entry.totalTry)}` : "";
      const a = document.createElement("a");
      a.className = "sum-platform-chip";
      a.href = firstUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.innerHTML = `${brandLogoHtml(brand)}<span>(${entry.items.length}${subStr}) ↗</span>`;
      platBar.appendChild(a);
    }
  }

  const primaryPl = items.find((p) => p.item.sourceUrl);
  if (brandCount === 1 && primaryPl?.item.sourceUrl) {
    goBtn.style.display = "inline-flex";
    goBtn.href = primaryPl.item.sourceUrl;
    goBtn.textContent = t("buyAtBrand", { brand: primaryPl.item.brand });
  } else {
    // Avoid a misleading single-brand link when 2+ stores are in the room; every row & store chip above opens its exact store!
    goBtn.style.display = "none";
  }

  for (const { pl, fit } of results) {
    const it = pl.item;
    const dims = getExactDimsCm(pl, pl.finalW, pl.finalD, pl.finalH);
    const thumb = pl.activeThumbUrl || it.thumbnailUrl;
    const finishLbl = getPlacedVariantLabel(pl);
    const finishText = finishLbl ? ` · ${finishLbl}` : "";
    const styleText = it.style ? ` · ${translateStyle(it.style, state.lang)}` : "";
    const priceHtml = it.priceTry
      ? `<div class="sum-price-tag">${formatTry(it.priceTry)}${it.listPriceTry && it.listPriceTry > it.priceTry ? ` <span style="font-weight:400;font-size:10.5px;color:var(--dim);text-decoration:line-through">${formatTry(it.listPriceTry)}</span>` : ""}</div>`
      : "";
    const dw = doorway.byUid?.[pl.uid];
    let doorPillHtml = "";
    if (dw) {
      const homeCm = doorway.standardHomeDoorCm || 80;
      const venueCm = dw.minVenueDoorCm || doorway.minVenueDoorCm || 209;
      let dCls = "ok";
      let dTxt = t("doorwayItemPass", { cm: homeCm, margin: dw.homeMarginCm });
      if (dw.venueStatus === "blocked") {
        dCls = "bad";
        dTxt = t("doorwayItemVenueFail", { cm: venueCm, margin: dw.venueMarginCm });
      } else if (dw.homeStatus === "blocked") {
        dCls = "bad";
        dTxt = t("doorwayItemFail", { cm: homeCm, margin: dw.homeMarginCm });
      } else if (dw.homeStatus === "tight") {
        dCls = "warn";
        dTxt = t("doorwayItemTight", { cm: homeCm, margin: dw.homeMarginCm });
      }
      doorPillHtml = `<span class="sum-fit-pill ${dCls}">${dTxt}</span>`;
    }
    const row = document.createElement("div");
    row.className = "sum-row";
    const storeLink = it.sourceUrl
      ? `<a class="btn btn-sm btn-accent" href="${it.sourceUrl}" target="_blank" rel="noopener noreferrer">${t("buyAtBrand", { brand: it.brand })}</a>`
      : `<span class="slot-dims">${t("demoSku")}</span>`;
    const itName = getItemName(it);
    row.innerHTML = `
      <div class="sum-thumb">${thumb ? `<img src="${thumb}" alt="${itName}">` : ""}</div>
      <div style="min-width:0">
        <div class="sum-name">${itName}</div>
        <div class="sum-dims"><span class="sum-brand-inline">${brandLogoHtml(it.brand)}</span>${styleText}${finishText} · ${dims.w} × ${dims.d} × H${dims.h} cm · ${fit.detail}</div>
        ${priceHtml}
        <div class="sum-pills-row">
          <span class="sum-fit-pill ${fit.status}">${fit.label}</span>
          ${doorPillHtml}
        </div>
      </div>
      <div>${storeLink}</div>
    `;
    list.appendChild(row);
  }
}

function openSummaryModal() {
  dismissWelcomeBanner();
  closeAllCustomSelects();
  closePipelineDrawer();
  closeCatalogPopover();
  closeInRoomPopover();
  closeRoomLightPopover();
  closeAiDesignerPopover();
  renderSummaryModal();
  $("summaryModal").classList.add("open");
  updateMobileJoystickVisibility();
}

function closeSummaryModal() {
  $("summaryModal").classList.remove("open");
  updateMobileJoystickVisibility();
}

function openPipelineDrawer() {
  dismissWelcomeBanner();
  closeAllCustomSelects();
  closeSummaryModal();
  closeCatalogPopover();
  closeInRoomPopover();
  closeRoomLightPopover();
  closeAiDesignerPopover();
  $("pipelineDrawer").classList.add("open");
  updateMobileJoystickVisibility();
}

function closePipelineDrawer() {
  $("pipelineDrawer").classList.remove("open");
  updateMobileJoystickVisibility();
}

function saveRoomPlanPng() {
  renderFrame();
  const srcW = canvas.width;
  const srcH = canvas.height;
  const items = state.placedItems;
  const lineH = 26;
  const footerH = Math.max(96, 62 + Math.max(1, items.length) * lineH + 18);

  const out = document.createElement("canvas");
  out.width = srcW;
  out.height = srcH + footerH;
  const g = out.getContext("2d");
  g.fillStyle = "#f6f3ee";
  g.fillRect(0, 0, out.width, out.height);
  g.drawImage(canvas, 0, 0);

  g.fillStyle = "#fffdf9";
  g.fillRect(0, srcH, out.width, footerH);
  g.fillStyle = "#b5532c";
  g.fillRect(0, srcH, out.width, 3);

  const totalTry = getRoomTotalTry();
  g.fillStyle = "#1d1b18";
  g.font = "600 18px Inter, -apple-system, sans-serif";
  const totalSeg = totalTry ? t("pngEstTotal", { price: formatTry(totalTry) }) : "";
  g.fillText(t("pngTitle", { area: state.roomSummaryLabel || "187.3 m²", total: totalSeg }), 24, srcH + 34);

  g.font = "13px ui-monospace, SFMono-Regular, Menlo, monospace";
  if (!items.length) {
    g.fillStyle = "#6c665e";
    g.fillText(t("pngEmpty"), 24, srcH + 66);
  } else {
    items.forEach((pl, i) => {
      const fit = computePlacedFit(pl);
      const dims = getExactDimsCm(pl, pl.finalW, pl.finalD, pl.finalH);
      const y = srcH + 64 + i * lineH;
      const badge = `[${fit.label}]`;
      g.fillStyle = fit.status === "bad" ? "#b23b2a" : (fit.status === "warn" ? "#8c5a10" : "#21663f");
      g.fillText(badge, 24, y);
      const textX = Math.max(240, 24 + Math.ceil(g.measureText(badge).width) + 16);
      g.fillStyle = "#1d1b18";
      const finishLbl = getPlacedVariantLabel(pl);
      const finishStr = finishLbl ? ` [${finishLbl}]` : "";
      const priceStr = pl.item.priceTry ? ` · ${formatTry(pl.item.priceTry)}` : "";
      g.fillText(`${pl.item.brand} · ${getItemName(pl.item)}${finishStr} (${dims.w}×${dims.d}×H${dims.h} cm)${priceStr}`, textX, y);
    });
  }

  const a = document.createElement("a");
  a.href = out.toDataURL("image/png");
  a.download = `inscribi-architect-plan-${Date.now()}.png`;
  a.click();
  showToast(t("toastSavedPng"), 2400);
}

async function copyRoomSummaryText() {
  const totalTry = getRoomTotalTry();
  const totalSeg = totalTry ? t("copyEstTotal", { price: formatTry(totalTry) }) : "";
  const lines = [
    t("copyHeader", { room: state.roomDisplayName, area: state.roomSummaryLabel || "187.3 m²", total: totalSeg }),
    "",
  ];
  if (!state.placedItems.length) {
    lines.push(t("copyEmpty"));
  } else {
    for (const pl of state.placedItems) {
      const fit = computePlacedFit(pl);
      const dims = getExactDimsCm(pl, pl.finalW, pl.finalD, pl.finalH);
      const finishLbl = getPlacedVariantLabel(pl);
      const finishStr = finishLbl ? ` · ${finishLbl}` : "";
      const priceStr = pl.item.priceTry ? ` · ${formatTry(pl.item.priceTry)}` : "";
      lines.push(`- [${pl.item.brand}] ${getItemName(pl.item)}${finishStr} (${dims.w}×${dims.d}×H${dims.h} cm)${priceStr} — ${fit.label}${pl.item.sourceUrl ? `${t("copyBuyPrefix")}${pl.item.sourceUrl}` : ""}`);
    }
  }
  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    showToast(t("toastCopiedSummary"), 2200);
  } catch {
    showToast(t("toastClipboardBlocked"), 2600);
  }
}

// ---- UI Rendering (Layout C + Style 1 Popover Catalog, Room & Light, AI Designer, Style Filters & Price Comparison)
function openCatalogPopover() {
  dismissWelcomeBanner();
  closeAllCustomSelects();
  closeInRoomPopover();
  closeRoomLightPopover();
  closeAiDesignerPopover();
  $("rulerPopover")?.classList.remove("open");
  $("catalogPopover")?.classList.add("open");
  renderCatalogFilterControls();
  renderCatalogList();
  renderSlotPanel();
  updateMobileJoystickVisibility();
}
function closeCatalogPopover() {
  closeAllCustomSelects();
  $("catalogPopover")?.classList.remove("open");
  updateMobileJoystickVisibility();
}
function openInRoomPopover() {
  dismissWelcomeBanner();
  closeAllCustomSelects();
  closeCatalogPopover();
  closeRoomLightPopover();
  closeAiDesignerPopover();
  $("rulerPopover")?.classList.remove("open");
  renderObjectsList();
  $("inRoomPopover")?.classList.add("open");
  updateMobileJoystickVisibility();
}
function closeInRoomPopover() {
  $("inRoomPopover")?.classList.remove("open");
  updateMobileJoystickVisibility();
}

// ---- Room & Light Popover Controller (Surfaces + Simulated Istanbul Daylight)
function presetLabel(p) {
  if (!p) return "";
  return state.lang === "tr" ? (p.labelTr || p.labelEn) : (p.labelEn || p.id);
}

function setRoomLightTab(tab = "surfaces") {
  state.roomLightTab = tab === "daylight" ? "daylight" : "surfaces";
  const isDay = state.roomLightTab === "daylight";
  $("tabRlSurfaces")?.classList.toggle("active", !isDay);
  $("tabRlSurfaces")?.setAttribute("aria-selected", String(!isDay));
  $("tabRlDaylight")?.classList.toggle("active", isDay);
  $("tabRlDaylight")?.setAttribute("aria-selected", String(isDay));
  if ($("rlPanelSurfaces")) $("rlPanelSurfaces").style.display = isDay ? "none" : "flex";
  if ($("rlPanelDaylight")) $("rlPanelDaylight").style.display = isDay ? "flex" : "none";
  if ($("rlFootNote")) $("rlFootNote").textContent = t(isDay ? "rlFootDaylight" : "rlFootSurfaces");
  if ($("btnRlReset")) $("btnRlReset").textContent = t(isDay ? "rlResetDaylightBtn" : "rlResetBtn");
  if (isDay) updateDaylightReadout();
  else renderRoomLightSurfaceChips();
}

function openRoomLightPopover(tab = null) {
  dismissWelcomeBanner();
  closeAllCustomSelects();
  closeCatalogPopover();
  closeInRoomPopover();
  closeAiDesignerPopover();
  closeSummaryModal();
  closePipelineDrawer();
  closeQrModal();
  $("rulerPopover")?.classList.remove("open");
  setRoomLightTab(tab || state.roomLightTab || "surfaces");
  $("roomLightPopover")?.classList.add("open");
  updateMobileJoystickVisibility();
}

function closeRoomLightPopover() {
  $("roomLightPopover")?.classList.remove("open");
  updateMobileJoystickVisibility();
}

function renderRoomLightSurfaceChips() {
  const st = state.surfacesCtrl?.getState() || {
    floor: "original",
    wall: "original",
    rug: "off",
    curtain: "off",
    curtainClosure: 35,
  };

  const renderGroup = (wrapId, list, activeId, activeOutId, onSelect) => {
    const wrap = $(wrapId);
    if (!wrap) return;
    wrap.innerHTML = "";
    const activeItem = list.find((p) => p.id === activeId) || list[0];
    if ($(activeOutId) && activeItem) $(activeOutId).textContent = presetLabel(activeItem);
    for (const p of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "rl-swatch-btn" + (p.id === activeId ? " active" : "");
      b.dataset.presetId = p.id;
      b.innerHTML = `<span class="rl-dot" style="background:${p.swatchHex || "#ddd"}"></span><span>${presetLabel(p)}</span>`;
      b.addEventListener("click", () => {
        onSelect(p.id);
        renderRoomLightSurfaceChips();
      });
      wrap.appendChild(b);
    }
  };

  renderGroup("rlFloorChips", SURFACE_PRESETS.floors, st.floor, "rlFloorActive", (id) => state.surfacesCtrl?.setFloor(id));
  renderGroup("rlWallChips", SURFACE_PRESETS.walls, st.wall, "rlWallActive", (id) => state.surfacesCtrl?.setWall(id));
  renderGroup("rlRugChips", SURFACE_PRESETS.rugs, st.rug, "rlRugActive", (id) => state.surfacesCtrl?.setRug(id));
  renderGroup("rlCurtainChips", SURFACE_PRESETS.curtains, st.curtain, "rlCurtainActive", (id) => state.surfacesCtrl?.setCurtain(id));

  const closure = Math.round(Number(st.curtainClosure ?? 35));
  const slider = $("rlCurtainSlider");
  const pctEl = $("rlCurtainPct");
  const row = $("rlCurtainClosureRow");
  if (slider) slider.value = String(closure);
  if (pctEl) pctEl.textContent = `${closure}%`;
  if (row) {
    const off = st.curtain === "off";
    row.style.opacity = off ? "0.45" : "1";
    row.style.pointerEvents = off ? "none" : "auto";
  }
}

function updateDaylightReadout() {
  const m = state.daylightCtrl?.getMetrics() || {
    enabled: false,
    hour: 15.25,
    hourFormatted: "15:15",
    season: "summer",
    elevationDeg: 45,
    azimuthDeg: 248,
    kelvin: 5200,
    penetrationM: 3.4,
    glarePct: 24,
    glareLevel: "low",
  };
  const chk = $("chkDaylightEnabled");
  if (chk) chk.checked = !!m.enabled;
  const ctrl = $("rlDaylightControls");
  if (ctrl) ctrl.classList.toggle("disabled", !m.enabled);
  const slider = $("rlTimeSlider");
  if (slider) slider.value = String(m.hour);
  if ($("rlTimeReadout")) $("rlTimeReadout").textContent = m.hourFormatted || "15:15";

  for (const b of document.querySelectorAll("#rlTimePresets .cat-chip")) {
    const h = Number(b.dataset.hour);
    b.classList.toggle("active", Math.abs(h - Number(m.hour)) < 0.15);
  }
  for (const b of document.querySelectorAll("#rlSeasonChips .cat-chip")) {
    b.classList.toggle("active", b.dataset.season === m.season);
  }

  const glareBadge = $("rlGlareBadge");
  if (glareBadge) {
    const lvl = m.glareLevel === "high" ? "high" : (m.glareLevel === "medium" ? "medium" : "low");
    glareBadge.className = `rl-glare-pill ${lvl}`;
    const key = lvl === "high" ? "rlGlareHigh" : (lvl === "medium" ? "rlGlareMedium" : "rlGlareLow");
    glareBadge.textContent = t(key, { pct: Math.round(Number(m.glarePct || 0)) });
  }
  if ($("rlMetElevVal")) $("rlMetElevVal").textContent = `${Number(m.elevationDeg || 0).toFixed(1)}°`;
  if ($("rlMetKelvinVal")) $("rlMetKelvinVal").textContent = `${Math.round(Number(m.kelvin || 5000))} K`;
  if ($("rlMetDepthVal")) $("rlMetDepthVal").textContent = `${Number(m.penetrationM || 0).toFixed(1)} m`;
  if ($("rlFootNote")) $("rlFootNote").textContent = t(state.roomLightTab === "daylight" ? "rlFootDaylight" : "rlFootSurfaces");
  if ($("btnRlReset")) $("btnRlReset").textContent = t(state.roomLightTab === "daylight" ? "rlResetDaylightBtn" : "rlResetBtn");
}

// ---- AI Design Advisor Popover Controller (POST /api/advisor/recommend + 0-overlap SAT 3D placement + Undo)
function openAiDesignerPopover() {
  dismissWelcomeBanner();
  closeAllCustomSelects();
  closeCatalogPopover();
  closeInRoomPopover();
  closeRoomLightPopover();
  closeSummaryModal();
  closePipelineDrawer();
  closeQrModal();
  $("rulerPopover")?.classList.remove("open");
  $("btnAiDesigner")?.classList.add("active");
  $("aiDesignerPopover")?.classList.add("open");
  syncAiDesignerLang();
  updateMobileJoystickVisibility();
}

function closeAiDesignerPopover() {
  $("aiDesignerPopover")?.classList.remove("open");
  $("btnAiDesigner")?.classList.remove("active");
  updateMobileJoystickVisibility();
}

function syncAiDesignerLang() {
  if ($("aiBudgetReadout")) $("aiBudgetReadout").textContent = formatTry(state.aiState.budgetTry);
  if (state.aiState.result) renderAiResultCard(state.aiState.result);
  else if ($("aiStatusMsg") && !state.aiState.loading) $("aiStatusMsg").textContent = t("aiReadyHint");
}

function renderAiResultCard(res) {
  const card = $("aiResultCard");
  const badges = $("aiResultBadges");
  const rat = $("aiResultRationale");
  const list = $("aiResultItems");
  const applyBtn = $("btnAiApply");
  const genBtn = $("btnAiGenerate");
  if (!card || !res) {
    if (card) card.classList.remove("show");
    if (applyBtn) applyBtn.style.display = "none";
    return;
  }
  const items = Array.isArray(res.items) ? res.items : [];
  card.classList.add("show");
  const modeLbl = res.mode === "primalabs_llm" ? t("aiModeLlm") : t("aiModeFallback");
  const totalTxt = formatTry(res.totalTry || items.reduce((s, x) => s + (Number(x.priceTry) || 0), 0));
  const budgetTxt = formatTry(res.budgetTry || state.aiState.budgetTry);
  const budgetCls = res.withinBudget !== false ? "ok" : "warn";
  const budgetLbl = res.withinBudget !== false
    ? t("aiWithinBudget", { total: totalTxt, budget: budgetTxt })
    : t("aiOverBudget", { total: totalTxt, budget: budgetTxt });
  const overlapCount = Number(res.overlapCount ?? 0);

  if (badges) {
    badges.innerHTML = `
      <span class="ai-badge accent">${modeLbl}</span>
      <span class="ai-badge ${overlapCount === 0 ? "ok" : "warn"}">${overlapCount === 0 ? t("aiOverlapZero") : `${overlapCount} overlaps`}</span>
      <span class="ai-badge ${budgetCls}">${budgetLbl}</span>
      ${res.cached ? `<span class="ai-badge">${t("aiCachedTag")}</span>` : ""}
    `;
  }
  if (rat) {
    rat.textContent = (state.lang === "tr" && res.rationaleTr) ? res.rationaleTr : (res.rationale || "");
  }
  if (list) {
    list.innerHTML = "";
    for (const rec of items) {
      const skuId = rec.skuId || rec.id;
      const sku = state.catalog.find((c) => c.id === skuId);
      const thumb = sku?.thumbnailUrl || "";
      const reason = (state.lang === "tr" && rec.reasonTr) ? rec.reasonTr : (rec.reason || rec.role || "");
      const dims = rec.dimsCm
        ? `${rec.dimsCm.w}×${rec.dimsCm.d} cm`
        : (sku?.dimensions_m ? `${Math.round(sku.dimensions_m.w * 100)}×${Math.round(sku.dimensions_m.d * 100)} cm` : "");
      const dispName = sku ? getItemName(sku) : (rec.name || skuId);
      const row = document.createElement("div");
      row.className = "ai-item-row";
      row.innerHTML = `
        <div class="ai-item-thumb">${thumb ? `<img src="${thumb}" alt="${dispName}">` : ""}</div>
        <div style="min-width:0">
          <div class="ai-item-name">${dispName}</div>
          <div class="ai-item-meta">${rec.brand || sku?.brand || ""}${dims ? ` · ${dims}` : ""}${reason ? ` · ${reason}` : ""}</div>
        </div>
        <div class="ai-item-price">${formatTry(rec.priceTry || sku?.priceTry || 0)}</div>
      `;
      list.appendChild(row);
    }
  }
  if (applyBtn) applyBtn.style.display = items.length ? "inline-flex" : "none";
  if (genBtn && !state.aiState.loading) genBtn.textContent = t("aiBtnRegenerate");
  if ($("aiStatusMsg")) $("aiStatusMsg").textContent = t("aiStatusReady", { count: items.length });
}

async function requestAiRecommendation(customPayload = null) {
  if (state.aiState.loading) return null;
  state.aiState.loading = true;
  const genBtn = $("btnAiGenerate");
  const applyBtn = $("btnAiApply");
  if (genBtn) { genBtn.disabled = true; genBtn.textContent = t("aiBtnGenerating"); }
  if (applyBtn) applyBtn.disabled = true;

  const payload = customPayload || {
    purpose: state.aiState.purpose,
    style: state.aiState.style === "any" ? "Any" : state.aiState.style,
    budgetTry: state.aiState.budgetTry,
    brands: [...state.aiState.brands],
    notes: ($("aiNoteInput")?.value || "").trim(),
    lang: state.lang,
    scanId: SCAN_ID,
  };

  try {
    const resp = await fetch("/api/advisor/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      throw new Error(data?.error || `HTTP ${resp.status}`);
    }
    state.aiState.result = data;
    renderAiResultCard(data);
    return data;
  } catch (err) {
    if ($("aiStatusMsg")) $("aiStatusMsg").textContent = t("aiStatusError", { err: err.message });
    showToast(t("aiStatusError", { err: err.message }), 3200);
    return null;
  } finally {
    state.aiState.loading = false;
    if (genBtn) {
      genBtn.disabled = false;
      genBtn.textContent = t(state.aiState.result ? "aiBtnRegenerate" : "aiBtnGenerate");
    }
    if (applyBtn) applyBtn.disabled = false;
  }
}

async function applyAiRecommendation(planData = null, { focusCam = true, closePopover = true } = {}) {
  const plan = planData || state.aiState.result;
  const recs = Array.isArray(plan?.items) ? plan.items : [];
  if (!recs.length) return [];

  if (!state.catalog.length) await loadCatalog(true);
  const runId = ++state.presetRunId;
  pushUndoSnapshot("ai_advisor");

  const applyBtn = $("btnAiApply");
  if (applyBtn) { applyBtn.disabled = true; applyBtn.textContent = t("aiBtnApplying"); }

  try {
    for (const pl of [...state.placedItems]) removePlacedItem(pl.uid, true, false);
    state.roomCleared = true;
    state.activePresetId = "ai_custom";
    refreshSlotVisibility();
    state.extraPropsGroup.visible = true;
    for (const a of state.sceneAssets) {
      if (a.kind === "plant") { a.hidden = false; a.group.visible = true; }
    }

    const placed = [];
    for (const rec of recs) {
      const skuId = rec.skuId || rec.id;
      const sku = state.catalog.find((c) => c.id === skuId);
      if (!sku) continue;
      const px = Number(rec.pos?.x ?? rec.x);
      const pz = Number(rec.pos?.z ?? rec.z);
      const pyaw = Number(rec.yaw ?? 0);
      const hasCoords = Number.isFinite(px) && Number.isFinite(pz);
      const pl = await placeCatalogItem(sku, {
        slotIndex: null,
        overridePos: hasCoords ? new THREE.Vector3(px, state.floorY, pz) : null,
        overrideYaw: Number.isFinite(pyaw) ? pyaw : 0,
        overrideVariantId: rec.variantId || null,
        silent: true,
        recordUndo: false,
        expectedPresetRunId: runId,
      });
      if (state.presetRunId !== runId) return [];
      if (pl) placed.push(pl);
    }

    if (placed[0]) selectPlaced(placed[0].uid);
    updatePlacedHud();
    renderCatalogList();
    if (focusCam) {
      if (plan.layoutMacro === "keynote_panel") focusKeynoteAudienceView();
      else focusLoungeHero();
    }
    if (closePopover) closeAiDesignerPopover();
    const totalTry = getRoomTotalTry();
    showToast(t("toastAiApplied", { count: placed.length, total: formatTry(totalTry) }), 3200);
    return placed;
  } finally {
    if (applyBtn) { applyBtn.disabled = false; applyBtn.textContent = t("aiBtnApply"); }
  }
}

function renderSlotPanel() {
  const slot = state.objectEntries.find((o) => o.index === state.selectedObjectIdx) || null;
  const ent = getActiveEntity();
  const pl = ent?.type === "placed" ? ent.ref : null;
  const compareItem = getSelectedCatalogItem() || (pl ? pl.item : null);
  const strip = $("fitStrip");

  if (strip) strip.classList.toggle("show", !!slot);
  if ($("slotTitle") && slot) {
    $("slotTitle").textContent = getVenueLabel(slot.label);
    $("slotDims").textContent = `${Math.round(slot.w * 100)} × ${Math.round(slot.d * 100)} cm`;
  }

  const badge = $("fitBadge");
  if (badge) {
    if (slot && compareItem?.dimensions_m) {
      const iw = Number(compareItem.dimensions_m.w);
      const id = Number(compareItem.dimensions_m.d);
      const dw = slot.w - iw, dd = slot.d - id;
      badge.style.display = "inline-flex";
      badge.className = "fit-badge";
      if (dw < -0.05 || dd < -0.18) {
        badge.classList.add("bad");
        $("fitLabel").textContent = dw < -0.05 ? t("fitTooWide", { cm: Math.round(-dw * 100) }) : t("fitTooDeep", { cm: Math.round(-dd * 100) });
        $("fitDelta").textContent = `${Math.round(iw * 100)}×${Math.round(id * 100)} vs ${Math.round(slot.w * 100)}×${Math.round(slot.d * 100)} cm`;
      } else if (dw < 0.08 || dd < 0.0) {
        badge.classList.add("warn");
        $("fitLabel").textContent = t("fitTight");
        $("fitDelta").textContent = `${Math.round(iw * 100)}×${Math.round(id * 100)} cm`;
      } else {
        badge.classList.add("ok");
        $("fitLabel").textContent = t("fitFits", { cm: Math.round(dw * 100) });
        $("fitDelta").textContent = `${Math.round(iw * 100)}×${Math.round(id * 100)} cm`;
      }
    } else {
      badge.style.display = "none";
    }
  }

  renderFloatingItemBar();
}

function renderCatalogFilterControls() {
  const total = state.catalog.length;
  const brandCounts = new Map();
  const catCounts = new Map();
  for (const it of state.catalog) {
    const b = it.brand || "Demo";
    brandCounts.set(b, (brandCounts.get(b) || 0) + 1);
    const c = String(it.category || "furniture").toLowerCase();
    catCounts.set(c, (catCounts.get(c) || 0) + 1);
  }

  const brandNames = [...brandCounts.keys()].sort((a, b) => a.localeCompare(b));
  if ($("catalogTitle")) {
    $("catalogTitle").textContent = t("catalogTitleFull", { count: total, brands: brandNames.length || 4 });
  }
  if ($("catalogSub")) {
    $("catalogSub").textContent = t("catalogSub", { count: total, brands: brandNames.length || 4 });
  }
  if ($("catalogFootNote")) {
    $("catalogFootNote").textContent = t("catalogFootNote", {
      brands: brandNames.length ? brandNames.join(", ") : "Mudo, Vivense, Tepe Home, Kelebek",
    });
  }
  if ($("tabCatalogCount")) $("tabCatalogCount").textContent = String(total);

  // Build clickable 4-Brand Logo Comparison Strip (Akakçe/Epey-style instant brand recognition)
  const brandStrip = $("catalogBrandStrip");
  if (brandStrip) {
    const order = ["Mudo", "Vivense", "Tepe Home", "Kelebek"];
    const orderedBrands = [
      ...order.filter((b) => brandCounts.has(b)),
      ...brandNames.filter((b) => !order.includes(b)),
    ];
    brandStrip.innerHTML = `<span class="cat-brand-lbl">${t("brandStripLabel")}</span>`;
    for (const b of orderedBrands) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "brand-pill-btn" + (state.catalogBrand === b ? " active" : "");
      btn.dataset.brand = b;
      btn.setAttribute("aria-pressed", String(state.catalogBrand === b));
      btn.innerHTML = `${brandLogoHtml(b)}<span class="brand-pill-cnt">${brandCounts.get(b)}</span>`;
      btn.addEventListener("click", () => {
        state.catalogBrand = state.catalogBrand === b ? "all" : b;
        if ($("catalogBrand")) $("catalogBrand").value = state.catalogBrand;
        renderCatalogFilterControls();
        renderCatalogList();
      });
      brandStrip.appendChild(btn);
    }
  }

  // Build dynamic Category chips in clean architectural order
  const catWrap = $("catalogFilters");
  if (catWrap) {
    const catOrder = ["sofa", "armchair", "table", "coffee_table", "chair", "storage", "lighting"];
    const presentCats = [
      ...catOrder.filter((c) => catCounts.has(c)),
      ...[...catCounts.keys()].filter((c) => !catOrder.includes(c)).sort(),
    ];
    if (state.catalogCategory !== "all" && !catCounts.has(state.catalogCategory)) {
      state.catalogCategory = "all";
    }
    catWrap.innerHTML = "";
    const addChip = (catVal, label, count) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cat-chip" + (state.catalogCategory === catVal ? " active" : "");
      b.dataset.cat = catVal;
      b.textContent = `${label} (${count})`;
      catWrap.appendChild(b);
    };
    addChip("all", t("allCategories"), total);
    for (const c of presentCats) {
      addChip(c, translateCategory(c, state.lang), catCounts.get(c));
    }
  }

  // Build dynamic Brand select dropdown
  const brandSel = $("catalogBrand");
  if (brandSel) {
    if (state.catalogBrand !== "all" && !brandCounts.has(state.catalogBrand)) {
      state.catalogBrand = "all";
    }
    brandSel.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = t("allBrands", { count: brandNames.length });
    brandSel.appendChild(allOpt);
    for (const b of brandNames) {
      const opt = document.createElement("option");
      opt.value = b;
      opt.textContent = `${b} (${brandCounts.get(b)})`;
      brandSel.appendChild(opt);
    }
    brandSel.value = state.catalogBrand;
    syncCustomSelect(brandSel);
  }
  if ($("catalogSort")) syncCustomSelect($("catalogSort"));
}

function renderCatalogList() {
  const wrap = $("catalogList");
  if (!wrap) return;
  wrap.innerHTML = "";
  const catFilter = state.catalogCategory || "all";
  const styleFilter = state.catalogStyle || "all";
  const brandFilter = state.catalogBrand || "all";
  const q = (state.catalogQuery || "").trim().toLowerCase();
  const visible = state.catalog.filter((it) => {
    if (catFilter !== "all" && String(it.category || "furniture").toLowerCase() !== catFilter) return false;
    if (brandFilter !== "all" && (it.brand || "Demo") !== brandFilter) return false;
    if (styleFilter !== "all") {
      const tags = it.styleTags || [it.style];
      if (!tags.includes(styleFilter)) return false;
    }
    if (q) {
      const hay = `${it.name} ${it.nameTr || ""} ${it.brand} ${it.category} ${translateCategory(it.category, "tr")} ${it.style || ""} ${(it.styleTags || []).join(" ")} ${it.material} ${it.materialTr || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.catalogSort === "price_asc") {
    visible.sort((a, b) => (a.priceTry || 9999999) - (b.priceTry || 9999999));
  } else if (state.catalogSort === "price_desc") {
    visible.sort((a, b) => (b.priceTry || 0) - (a.priceTry || 0));
  }

  if ($("tabCatalogCount")) $("tabCatalogCount").textContent = String(state.catalog.length);
  const hasActiveSlot = state.selectedObjectIdx != null && !state.coveredSlots.has(state.selectedObjectIdx);

  if (!visible.length) {
    wrap.innerHTML = `<div style="grid-column:1/-1;padding:24px;text-align:center;color:var(--muted);font-size:12px">${t("catalogEmpty")}</div>`;
    return;
  }

  for (const item of visible) {
    const div = document.createElement("div");
    div.className = "mc-card" + (item.id === state.selectedCatalogId ? " selected" : "");
    const dims = getExactDimsCm(item);
    const activeVar = getActiveVariant(item);
    const thumbSrc = activeVar?.thumbnailUrl || item.thumbnailUrl;
    const priceStr = formatTry(item.priceTry);
    const listPriceStr = item.listPriceTry && item.listPriceTry > item.priceTry ? formatTry(item.listPriceTry) : "";
    const dispName = getItemName(item);
    const dispMat = getItemMaterial(item);

    const thumbHtml = thumbSrc
      ? `<img src="${thumbSrc}" alt="${dispName}" loading="lazy" decoding="async">`
      : `<svg class="icon" style="width:22px;height:22px" viewBox="0 0 24 24"><path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 11h20v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5z"/><path d="M5 18v2M19 18v2"/></svg>`;

    const swatchesHtml = item.variants?.length > 1
      ? `<div class="mc-sw-pill">${item.variants.map((v) => { const vl = getVariantLabel(v); return `<button type="button" class="swatch-dot ${v.id === activeVar?.id ? "active" : ""}" data-vid="${v.id}" style="background:${v.hex || v.swatch || "#888"}" title="${vl} (60 FPS)" aria-label="${vl}"></button>`; }).join("")}</div>`
      : "";

    const shopLinkHtml = item.sourceUrl
      ? `<a class="mc-shop-link" href="${item.sourceUrl}" target="_blank" rel="noopener noreferrer" title="${t("cardShopTitle", { brand: item.brand || "Store" })}">${t("cardShopBtn")}</a>`
      : "";

    div.innerHTML = `
      <div class="mc-img" title="${t("selectCardTitle")}">
        ${thumbHtml}
        <span class="mc-brand-badge" title="${item.brand || ""}">${brandLogoHtml(item.brand)}</span>
        <span class="mc-style-tag">${translateStyle(item.style || "Modern", state.lang)}</span>
        ${swatchesHtml}
      </div>
      <div class="mc-body">
        <div class="mc-top">
          <span class="mc-price-wrap">
            <span class="mc-price">${priceStr || "—"}</span>
            ${listPriceStr ? `<span class="mc-list-price">${listPriceStr}</span>` : ""}
          </span>
          ${shopLinkHtml}
        </div>
        <div class="mc-name" title="${dispName}">${dispName}</div>
        <div class="mc-dim" title="${dispMat}">${dims.w}×${dims.d}×${dims.h} cm${dispMat ? ` · ${dispMat.split(",")[0]}` : ""}</div>
      </div>
      <div class="mc-btns">
        <button class="btn btn-ink act-replace">${hasActiveSlot ? t("btnSwapBay") : t("btnAdd1to1")}</button>
        <button class="btn act-free" title="${t("btnPlaceFreeTitle")}" aria-label="${t("btnPlaceFreeTitle")}">+</button>
      </div>
    `;
    div.addEventListener("click", (e) => {
      if (e.target.closest("button, a")) return;
      state.selectedCatalogId = item.id;
      renderCatalogList();
      renderSlotPanel();
    });
    for (const sw of div.querySelectorAll(".swatch-dot")) {
      sw.addEventListener("click", (e) => {
        e.stopPropagation();
        const vid = sw.dataset.vid;
        state.selectedVariantBySku.set(item.id, vid);
        state.selectedCatalogId = item.id;
        const activePl = state.placedItems.find((p) => p.uid === state.activePlacedUid && p.item.id === item.id)
          || state.placedItems.find((p) => p.item.id === item.id);
        if (activePl) {
          switchPlacedVariant(activePl.uid, vid);
        } else {
          renderCatalogList();
          renderSlotPanel();
        }
      });
    }
    const afterPlace = () => {
      const isMobile = window.matchMedia("(max-width: 820px)").matches;
      if (isMobile || !state.catalogPinned) closeCatalogPopover();
    };
    div.querySelector(".act-replace").addEventListener("click", async () => {
      state.selectedCatalogId = item.id;
      renderCatalogList();
      await placeCatalogItem(item, { replaceSelected: hasActiveSlot });
      afterPlace();
    });
    div.querySelector(".act-free").addEventListener("click", async () => {
      state.selectedCatalogId = item.id;
      renderCatalogList();
      await placeCatalogItem(item, { replaceSelected: false });
      afterPlace();
    });
    wrap.appendChild(div);
  }
}

function renderObjectsList() {
  const list = $("objectsList");
  if (!list) return;
  list.innerHTML = "";

  const visAssets = state.sceneAssets.filter((a) => a.group.visible);
  const tabCount = $("tabInRoomCount");
  if (tabCount) tabCount.textContent = String(state.placedItems.length + visAssets.length);

  // 1. Placed Multi-Brand Catalog Items
  if (state.placedItems.length) {
    const h = document.createElement("div");
    h.className = "room-group-head";
    h.textContent = t("groupPlaced", { count: state.placedItems.length });
    list.appendChild(h);
    for (const pl of state.placedItems) {
      const dims = getExactDimsCm(pl, pl.finalW, pl.finalD, pl.finalH);
      const row = document.createElement("div");
      row.className = "obj-row replaced" + (pl.uid === state.activePlacedUid ? " selected" : "");
      row.innerHTML = `
        <span class="obj-label">
          <span class="obj-tag real">${pl.item.brand}</span>
          <span class="obj-name-txt">${getItemName(pl.item)}</span>
        </span>
        <span class="obj-dim">${pl.item.priceTry ? `${formatTry(pl.item.priceTry)} · ` : ""}${dims.w}×${dims.d} cm</span>
      `;
      row.addEventListener("click", () => {
        selectPlaced(pl.uid);
        focusOnPoint(pl.pos, pl.yaw);
        closeInRoomPopover();
      });
      list.appendChild(row);
    }
  }

  // 2. Movable Stage Props & Potted Palms
  const propsAndPlants = state.sceneAssets.filter((a) => a.kind === "prop" || a.kind === "plant");
  if (propsAndPlants.length) {
    const h = document.createElement("div");
    h.className = "room-group-head";
    h.textContent = t("groupProps", { vis: propsAndPlants.filter((x) => x.group.visible).length, total: propsAndPlants.length });
    list.appendChild(h);
    for (const a of propsAndPlants) {
      const row = document.createElement("div");
      row.className = "obj-row extracted" + (a.id === state.activeAssetId ? " selected" : "");
      if (!a.group.visible) row.style.opacity = "0.45";
      row.innerHTML = `
        <span class="obj-label">
          <span class="obj-tag">${a.kind === "plant" ? t("tagPlant") : t("tagProp")}</span>
          <span class="obj-name-txt">${getVenueLabel(a.label)}</span>
        </span>
        <span class="obj-dim">${Math.round(a.w * 100)}×${Math.round(a.d * 100)} cm</span>
      `;
      row.addEventListener("click", () => {
        if (!a.group.visible) {
          a.hidden = false;
          state.roomCleared = false;
          refreshSlotVisibility();
        }
        selectAsset(a.id, true);
      });
      list.appendChild(row);
    }
  }

  // 3. Scanned Audience Chairs & Measured Stage Bays
  const priority = { sofa: 0, table: 1, chair: 2 };
  const freestanding = state.objectEntries
    .filter((o) => !state.coveredSlots.has(o.index))
    .sort((a, b) => {
      const pa = priority[a.category] ?? 9, pb = priority[b.category] ?? 9;
      return pa !== pb ? pa - pb : a.index - b.index;
    });

  if (freestanding.length) {
    const h = document.createElement("div");
    h.className = "room-group-head";
    h.textContent = t("groupSlots", { count: freestanding.length });
    list.appendChild(h);
    for (const o of freestanding) {
      const row = document.createElement("div");
      const assetId = o.extractedRec?.assetRec?.id;
      row.className = "obj-row"
        + (o.index === state.selectedObjectIdx || (assetId && assetId === state.activeAssetId) ? " selected" : "")
        + (o.replacedByUid ? " replaced" : (o.extractedRec ? " extracted" : ""));
      const tag = o.replacedByUid
        ? `<span class="obj-tag real">${t("tagSwapped")}</span>`
        : (o.extractedRec ? `<span class="obj-tag real">${t("tag3d")}</span>` : `<span class="obj-tag">${t("tagBay")}</span>`);
      row.innerHTML = `
        <span class="obj-label">
          <span class="obj-idx">#${String(o.index).padStart(2, "0")}</span>
          <span class="obj-name-txt">${getVenueLabel(o.label)}</span>
          ${tag}
        </span>
        <span class="obj-dim">${Math.round(o.w * 100)}×${Math.round(o.d * 100)} cm</span>
      `;
      row.addEventListener("click", () => selectObject(o.index, true));
      list.appendChild(row);
    }
  }
}

// ---- Pointer Interactions
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function setNdc(e) {
  const rect = canvas.getBoundingClientRect();
  ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

// ---- 3D Rotation Handle Hit-Test (checked BEFORE furniture body drag)
function hitRotateHandle(e) {
  if (!state.rotateHandleGroup.children.length || state.camMode === "compare") return null;
  setNdc(e);
  raycaster.setFromCamera(ndc, activeCamera);
  const hits = raycaster.intersectObjects(state.rotateHandleGroup.children, true);
  if (!hits.length) return null;
  const ud = hits[0].object.userData;
  if (ud?.isRotateHandle) {
    return { handleAngle: ud.handleAngle ?? 0, point: hits[0].point };
  }
  return null;
}

// ---- Unified Hit-Test Across ALL Placed Catalog Items + ALL 43 Movable Existing Room Assets (Chairs, Plants, Stage Props)
function hitMovableEntity(e) {
  setNdc(e);
  raycaster.setFromCamera(ndc, activeCamera);
  const targets = [];
  for (const p of state.placedItems) targets.push(p.group);
  for (const a of state.sceneAssets) {
    if (a.group.visible) targets.push(a.group);
  }
  if (!targets.length) return null;
  const hits = raycaster.intersectObjects(targets, true);
  if (!hits.length) return null;
  const ud = hits[0].object.userData;
  if (ud.placedUid) {
    const pl = state.placedItems.find((p) => p.uid === ud.placedUid);
    if (pl) return { type: "placed", key: `pl:${pl.uid}`, label: getItemName(pl.item), ref: pl };
  }
  if (ud.sceneAssetId) {
    const a = state.sceneAssets.find((x) => x.id === ud.sceneAssetId);
    if (a && a.group.visible) return { type: "asset", key: `as:${a.id}`, label: getVenueLabel(a.label), ref: a };
  }
  return null;
}

function hitRoomSlotOrExtracted(e) {
  setNdc(e);
  raycaster.setFromCamera(ndc, activeCamera);
  const fpTargets = state.objectEntries
    .filter((o) => !state.coveredSlots.has(o.index) && o.footprintGroup.visible)
    .map((o) => o.hitMesh);
  if (fpTargets.length) {
    const fpHits = raycaster.intersectObjects(fpTargets, false);
    if (fpHits.length) return fpHits[0].object.userData.roomObjIndex ?? null;
  }
  return null;
}

$("compareDivider").addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  state.draggingCompare = true;
  try { $("compareDivider").setPointerCapture(e.pointerId); } catch {}
});
window.addEventListener("pointermove", (e) => {
  if (!state.draggingCompare) return;
  const rect = $("viewportWrap").getBoundingClientRect();
  setCompareSplit(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100);
});
window.addEventListener("pointerup", () => { state.draggingCompare = false; });

function cancelLongPress() {
  if (state.longPressTimer) {
    clearTimeout(state.longPressTimer);
    state.longPressTimer = null;
  }
  state.longPressTarget = null;
  state.longPressPointerId = null;
}

function setEntityLifted(ent, lifted) {
  if (!ent?.ref) return;
  const target = ent.type === "placed" ? ent.ref.fitGroup : ent.ref.liftTarget;
  if (target) target.position.y = lifted ? 0.085 : 0;
  const sh = ent.ref.shadowMesh;
  if (sh?.material) {
    sh.material.opacity = lifted ? 0.42 : 0.80;
    sh.scale.setScalar(lifted ? 1.12 : 1.0);
  }
}

// ---- Multi-Touch Pinch-Zoom State for Mobile Plan View
state.activeTouches = new Map();
state.pinchLastDist = 0;
state.dragUndoSnap = null;
state.dragStartPos = null;
state.dragStartYaw = 0;

function beginDragEntity(hit, clientX, clientY, pointerId, isTouchLift = false) {
  state.dragUndoSnap = captureUndoSnapshot("move");
  state.dragStartPos = hit.ref.pos.clone();
  state.dragStartYaw = hit.ref.yaw;
  state.draggingEntity = hit;
  state.draggingPlaced = hit.type === "placed" ? hit.ref : null;
  if (hit.type === "placed") selectPlaced(hit.ref.uid);
  else selectAsset(hit.ref.id, false);

  setNdc({ clientX, clientY });
  raycaster.setFromCamera(ndc, activeCamera);
  const pt = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(state.dragPlane, pt)) {
    state.dragOffset.copy(hit.ref.pos).sub(pt);
  } else {
    state.dragOffset.set(0, 0, 0);
  }
  orbitControls.enabled = false;
  state.isLooking = false;
  state.isPanningPlan = false;
  canvas.classList.remove("dragging");
  canvas.classList.add("move-item");
  setEntityLifted(hit, true);
  if (isTouchLift) {
    try { navigator.vibrate?.(16); } catch {}
    showToast(t("toastPickedUp", { label: hit.label }), 1800);
  }
  try { canvas.setPointerCapture(pointerId); } catch {}
}

canvas.addEventListener("pointerdown", (e) => {
  if ((e.pointerType === "mouse" && e.button !== 0) || state.camMode === "compare") return;
  dismissWelcomeBanner();
  closeAllCustomSelects();
  $("rulerPopover")?.classList.remove("open");
  if (!state.catalogPinned) closeCatalogPopover();
  closeInRoomPopover();

  if (e.pointerType === "touch") {
    state.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.camMode === "plan" && state.activeTouches.size === 2) {
      cancelLongPress();
      state.isPanningPlan = false;
      const [p1, p2] = [...state.activeTouches.values()];
      state.pinchLastDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      return;
    }
  }

  state.pointerDownPos = { x: e.clientX, y: e.clientY };
  state.lastPointerPos = { x: e.clientX, y: e.clientY };
  state.didDrag = false;
  cancelLongPress();

  // 1. Check IKEA-style 3D curved rotation handle FIRST (mouse AND touch immediate drag!)
  const rotHit = hitRotateHandle(e);
  if (rotHit) {
    const ent = getActiveEntity();
    if (ent) {
      setNdc(e);
      raycaster.setFromCamera(ndc, activeCamera);
      const pt = new THREE.Vector3();
      const hitPlane = raycaster.ray.intersectPlane(state.dragPlane, pt);
      const startPointerAngle = hitPlane
        ? Math.atan2(pt.x - ent.pos.x, pt.z - ent.pos.z)
        : ent.yaw + (rotHit.handleAngle ?? 0);
      state.rotatingEntity = {
        ...ent,
        startPointerAngle,
        startYaw: ent.yaw,
        handleAngle: rotHit.handleAngle ?? 0,
        undoSnap: captureUndoSnapshot("rotate_handle"),
        changed: false,
      };
      orbitControls.enabled = false;
      state.isLooking = false;
      state.isPanningPlan = false;
      canvas.classList.remove("dragging", "hover-rotate", "hover-slot");
      canvas.classList.add("rotating");
      $("hoverTip")?.classList.remove("show");
      updateSelectionAndRulers(false);
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      return;
    }
  }

  // 2. Check movable furniture (placed catalog items + 43 venue assets)
  const hit = hitMovableEntity(e);
  if (hit) {
    if (e.pointerType === "touch" || e.pointerType === "pen") {
      // Mobile / touch UX: hold steady 280 ms for tactile lift-and-drag; quick swipe orbits/looks cleanly
      state.longPressTarget = hit;
      state.longPressPointerId = e.pointerId;
      const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
      state.longPressTimer = setTimeout(() => {
        if (state.longPressTarget === hit && !state.didDrag) {
          state.longPressTimer = null;
          beginDragEntity(hit, sx, sy, pid, true);
        }
      }, 280);
    } else {
      beginDragEntity(hit, e.clientX, e.clientY, e.pointerId, false);
      return;
    }
  }

  if (state.camMode === "walk") {
    state.isLooking = true;
    canvas.classList.add("dragging");
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  } else if (state.camMode === "plan") {
    state.isPanningPlan = true;
    canvas.classList.add("dragging");
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (state.camMode === "compare") return;

  // Mobile Plan two-finger pinch-zoom
  if (e.pointerType === "touch" && state.activeTouches.has(e.pointerId)) {
    state.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.camMode === "plan" && state.activeTouches.size >= 2) {
      const [p1, p2] = [...state.activeTouches.values()];
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (state.pinchLastDist > 10 && dist > 10) {
        const ratio = state.pinchLastDist / dist;
        state.planHalfH = THREE.MathUtils.clamp(state.planHalfH * ratio, 1.4, 15.0);
        applyPlanCamera();
      }
      state.pinchLastDist = dist;
      state.didDrag = true;
      return;
    }
  }

  const dx = e.clientX - state.pointerDownPos.x;
  const dy = e.clientY - state.pointerDownPos.y;
  const stepX = e.clientX - state.lastPointerPos.x;
  const stepY = e.clientY - state.lastPointerPos.y;
  state.lastPointerPos = { x: e.clientX, y: e.clientY };

  if (Math.hypot(dx, dy) > (e.pointerType === "touch" ? 9 : 4)) {
    state.didDrag = true;
    if (state.longPressTimer) cancelLongPress();
  }

  // Smooth 3D rotation handle tracking via atan2 around item center on floor plane
  if (state.rotatingEntity) {
    const rot = state.rotatingEntity;
    const ref = rot.ref;
    setNdc(e);
    raycaster.setFromCamera(ndc, activeCamera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(state.dragPlane, pt)) {
      const curAngle = Math.atan2(pt.x - ref.pos.x, pt.z - ref.pos.z);
      let targetYaw = rot.startYaw + (curAngle - rot.startPointerAngle);
      if (e.shiftKey) {
        const step = Math.PI / 12; // optional 15° snap
        targetYaw = Math.round(targetYaw / step) * step;
      }
      const res = tryApplyEntityRotation(rot, targetYaw, {
        allowStepFallback: true,
        showBlockedToast: true,
        flashBlocked: false,
      });
      if (res.applied) rot.changed = true;
    }
    return;
  }

  if (state.draggingEntity) {
    const ent = state.draggingEntity;
    const ref = ent.ref;
    const hw = (ent.type === "placed" ? ref.finalW : ref.w) * 0.5;
    const hd = (ent.type === "placed" ? ref.finalD : ref.d) * 0.5;

    // Studio Shift+drag shortcut: collision-safe smooth yaw rotation in place!
    if (e.shiftKey) {
      const nextYaw = ref.yaw + stepX * 0.014;
      tryApplyEntityRotation(ent, nextYaw, {
        allowStepFallback: false,
        showBlockedToast: true,
        flashBlocked: false,
      });
      return;
    }

    setNdc(e);
    raycaster.setFromCamera(ndc, activeCamera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(state.dragPlane, pt)) {
      const solved = resolveObbPlacement({
        cx: pt.x + state.dragOffset.x,
        cz: pt.z + state.dragOffset.z,
        hw, hd,
        yaw: ref.yaw,
        floorPoly: state.floorPoly,
        obstacles: getAllObstacleObbs(ent.key),
        prevPos: ref.pos,
      });
      ref.pos.set(solved.x, state.floorY, solved.z);
      ref.group.position.copy(ref.pos);
      if (ent.type === "placed") maybeDetachSlotIfMoved(ref);
      updateSelectionAndRulers(solved.blocked);
      renderSlotPanel();
      if (solved.blocked && performance.now() - state.lastBlockedToastAt > 1400) {
        state.lastBlockedToastAt = performance.now();
        showToast(t("toastMoveBlocked", { target: solved.hitLabel || t("nearbyObstacle") }), 1200);
      }
    }
    return;
  }

  if (state.isLooking && state.camMode === "walk") {
    state.walkYaw -= stepX * 0.0036;
    state.walkPitch = THREE.MathUtils.clamp(state.walkPitch - stepY * 0.0030, -1.15, 1.15);
    applyWalkCamera();
    return;
  }
  if (state.isPanningPlan && state.camMode === "plan") {
    const metersPerPx = (2 * state.planHalfH) / Math.max(1, canvas.clientHeight);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(orthoCam.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(orthoCam.quaternion);
    state.planCenter.addScaledVector(camRight, -stepX * metersPerPx);
    state.planCenter.addScaledVector(camUp, stepY * metersPerPx);
    applyPlanCamera();
    return;
  }

  if (e.pointerType === "mouse") {
    const rotHoverHit = hitRotateHandle(e);
    if (rotHoverHit) {
      if (!state.rotateHover) {
        state.rotateHover = true;
        updateSelectionAndRulers(false);
      }
      canvas.classList.add("hover-rotate");
      canvas.classList.remove("hover-slot");
      const tip = $("hoverTip");
      const rect = canvas.getBoundingClientRect();
      tip.textContent = t("tipRotateHandle");
      tip.style.left = `${Math.min(rect.width - 240, Math.max(8, e.clientX - rect.left))}px`;
      tip.style.top = `${Math.max(36, e.clientY - rect.top)}px`;
      tip.classList.add("show");
      return;
    } else if (state.rotateHover) {
      state.rotateHover = false;
      canvas.classList.remove("hover-rotate");
      updateSelectionAndRulers(false);
    }

    const hoverEnt = hitMovableEntity(e);
    if (hoverEnt) {
      canvas.classList.add("hover-slot");
      const tip = $("hoverTip");
      const rect = canvas.getBoundingClientRect();
      const w = hoverEnt.type === "placed" ? hoverEnt.ref.finalW : hoverEnt.ref.w;
      const d = hoverEnt.type === "placed" ? hoverEnt.ref.finalD : hoverEnt.ref.d;
      tip.textContent = t("tipDragMove", { label: hoverEnt.label, w: Math.round(w * 100), d: Math.round(d * 100) });
      tip.style.left = `${Math.min(rect.width - 240, Math.max(8, e.clientX - rect.left))}px`;
      tip.style.top = `${Math.max(36, e.clientY - rect.top)}px`;
      tip.classList.add("show");
      return;
    }
    const hoverIdx = hitRoomSlotOrExtracted(e);
    setHoverObject(hoverIdx, e.clientX, e.clientY);
  }
});

canvas.addEventListener("pointerleave", () => {
  if (state.rotateHover) {
    state.rotateHover = false;
    canvas.classList.remove("hover-rotate");
    updateSelectionAndRulers(false);
  }
  setHoverObject(null, 0, 0);
});

function handlePointerFinish(e) {
  if (e.pointerType === "touch") {
    state.activeTouches.delete(e.pointerId);
    if (state.activeTouches.size < 2) state.pinchLastDist = 0;
  }

  const tapTarget = !state.didDrag ? state.longPressTarget : null;
  cancelLongPress();

  if (state.rotatingEntity) {
    if (state.rotatingEntity.changed && state.rotatingEntity.undoSnap) {
      pushUndoSnapshot("rotate_handle", state.rotatingEntity.undoSnap);
    }
    state.rotatingEntity = null;
    canvas.classList.remove("rotating");
    orbitControls.enabled = (state.camMode === "orbit");
    updateSelectionAndRulers(false);
    pushLiveSnapshotSoon(true);
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
    return;
  }

  if (state.draggingEntity) {
    const ent = state.draggingEntity;
    const moved = state.dragStartPos && (
      ent.ref.pos.distanceTo(state.dragStartPos) > 0.004 ||
      Math.abs(ent.ref.yaw - state.dragStartYaw) > 0.004
    );
    if (moved && state.dragUndoSnap) pushUndoSnapshot("move", state.dragUndoSnap);
    state.dragUndoSnap = null;
    state.dragStartPos = null;
    setEntityLifted(ent, false);
    state.draggingEntity = null;
    state.draggingPlaced = null;
    canvas.classList.remove("move-item");
    orbitControls.enabled = (state.camMode === "orbit");
    updateSelectionAndRulers(false);
    pushLiveSnapshotSoon(true);
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
    return;
  }
  if (tapTarget) {
    if (tapTarget.type === "placed") selectPlaced(tapTarget.ref.uid);
    else selectAsset(tapTarget.ref.id, false);
    state.isLooking = false;
    state.isPanningPlan = false;
    canvas.classList.remove("dragging");
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
    return;
  }
  if (state.isLooking || state.isPanningPlan) {
    state.isLooking = false;
    state.isPanningPlan = false;
    canvas.classList.remove("dragging");
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }
  if (!state.didDrag && state.camMode !== "compare" && e.type === "pointerup") {
    const objIdx = hitRoomSlotOrExtracted(e);
    if (objIdx !== null) selectObject(objIdx, false);
    else deselectAll();
  }
}
canvas.addEventListener("pointerup", handlePointerFinish);
canvas.addEventListener("pointercancel", handlePointerFinish);

// Fallback native TouchEvent pinch-zoom in Plan view (supports synthetic TouchEvents & iOS Safari)
let nativeTouchPinchDist = 0;
canvas.addEventListener("touchstart", (e) => {
  if (state.camMode === "plan" && e.touches.length === 2) {
    e.preventDefault();
    const dx = e.touches[1].clientX - e.touches[0].clientX;
    const dy = e.touches[1].clientY - e.touches[0].clientY;
    nativeTouchPinchDist = Math.hypot(dx, dy);
  }
}, { passive: false });
canvas.addEventListener("touchmove", (e) => {
  if (state.camMode === "plan" && e.touches.length === 2) {
    e.preventDefault();
    const dx = e.touches[1].clientX - e.touches[0].clientX;
    const dy = e.touches[1].clientY - e.touches[0].clientY;
    const dist = Math.hypot(dx, dy);
    if (nativeTouchPinchDist > 10 && dist > 10 && state.activeTouches.size < 2) {
      const ratio = nativeTouchPinchDist / dist;
      state.planHalfH = THREE.MathUtils.clamp(state.planHalfH * ratio, 1.4, 15.0);
      applyPlanCamera();
    }
    nativeTouchPinchDist = dist;
  }
}, { passive: false });
canvas.addEventListener("touchend", (e) => {
  if (e.touches.length < 2) nativeTouchPinchDist = 0;
});

canvas.addEventListener("wheel", (e) => {
  if (state.camMode === "plan") {
    e.preventDefault();
    state.planHalfH = THREE.MathUtils.clamp(state.planHalfH * (1 + e.deltaY * 0.001), 1.4, 15.0);
    applyPlanCamera();
  } else if (state.camMode === "walk") {
    // Smooth mouse-wheel / trackpad forward-backward movement clamped strictly to room polygon (no page scroll)
    e.preventDefault();
    const normDelta = e.deltaMode === 1 ? e.deltaY * 16 : (e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY);
    const step = THREE.MathUtils.clamp(-normDelta * 0.0045, -0.65, 0.65);
    if (Math.abs(step) > 1e-4) {
      const fwd = new THREE.Vector3(-Math.sin(state.walkYaw), 0, -Math.cos(state.walkYaw));
      state.walkPos.copy(clampToRoom(state.walkPos.clone().addScaledVector(fwd, step)));
      applyWalkCamera();
    }
  }
}, { passive: false });

window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
  if (state.shopHome?.isOpen() || $("scanOwnRoomModal")?.classList.contains("open")) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
    e.preventDefault();
    undoLastAction();
    return;
  }
  if (e.shiftKey && (e.key === "P" || e.key === "p")) {
    e.preventDefault();
    setPresetsVisible(!state.presetsVisible);
    showToast(t(state.presetsVisible ? "toastPresetsShown" : "toastPresetsHidden"), 1800);
    return;
  }
  if (e.shiftKey && (e.key === "Q" || e.key === "q")) {
    e.preventDefault();
    setQrVisible(!state.qrVisible);
    showToast(t(state.qrVisible ? "toastQrShown" : "toastQrHidden"), 1800);
    return;
  }
  state.walkKeys.add(e.code);
  if (e.key === "Escape") {
    closeAllCustomSelects();
    dismissWelcomeBanner();
    closeSummaryModal();
    closePipelineDrawer();
    closeQrModal();
    closeCatalogPopover();
    closeInRoomPopover();
    closeRoomLightPopover();
    closeAiDesignerPopover();
    $("rulerPopover")?.classList.remove("open");
    deselectAll();
  } else if (!e.shiftKey && (e.key === "q" || e.key === "Q") && getActiveEntity()) {
    rotateActiveEntity(-15);
  } else if ((e.key === "e" || e.key === "E") && getActiveEntity()) {
    rotateActiveEntity(15);
  } else if ((e.key === "r" || e.key === "R") && getActiveEntity()) {
    rotateActiveEntity(90);
  } else if ((e.key === "Delete" || e.key === "Backspace") && getActiveEntity()) {
    e.preventDefault();
    removeActiveEntity();
  }
});
window.addEventListener("keyup", (e) => state.walkKeys.delete(e.code));

// ---- Wire Controls (Studio Bottom Dock, Floating Item Bar, Tabbed Drawer & Event Presets)
$("camWalk")?.addEventListener("click", () => setCamMode("walk"));
$("camOrbit")?.addEventListener("click", () => setCamMode("orbit"));
$("camPlan")?.addEventListener("click", () => setCamMode("plan"));
$("camCompare")?.addEventListener("click", () => setCamMode("compare"));
$("btnExitCompare")?.addEventListener("click", () => setCamMode("walk"));

$("btnClearRoom")?.addEventListener("click", () => {
  if (state.roomCleared) restoreRealObjectsAll();
  else clearRoomAll();
});

// Layout C On-Demand Catalog, In-Room, and Measurement Popovers
$("btnAddFurniture")?.addEventListener("click", (e) => {
  e.stopPropagation();
  if ($("catalogPopover")?.classList.contains("open")) closeCatalogPopover();
  else openCatalogPopover();
});
$("btnCloseCatalog")?.addEventListener("click", () => closeCatalogPopover());
$("langSwitch")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".lang-btn");
  if (!btn || !btn.dataset.lang) return;
  setLanguage(btn.dataset.lang);
});

$("btnPinCatalog")?.addEventListener("click", () => {
  state.catalogPinned = !state.catalogPinned;
  const b = $("btnPinCatalog");
  if (b) {
    b.setAttribute("aria-pressed", String(state.catalogPinned));
    b.classList.toggle("btn-ink", state.catalogPinned);
    b.classList.toggle("btn-ghost", !state.catalogPinned);
    b.textContent = t(state.catalogPinned ? "btnPinned" : "btnPin");
  }
});
$("btnInRoomToggle")?.addEventListener("click", (e) => {
  e.stopPropagation();
  if ($("inRoomPopover")?.classList.contains("open")) closeInRoomPopover();
  else openInRoomPopover();
});
$("btnCloseInRoom")?.addEventListener("click", () => closeInRoomPopover());

$("btnFocusSofa")?.addEventListener("click", () => {
  const ent = getActiveEntity();
  if (ent?.pos) {
    focusOnPoint(ent.pos, ent.yaw);
    return;
  }
  if (state.activePresetId === "keynote_panel") focusKeynoteAudienceView();
  else if (state.activePresetId === "networking") focusNetworkingView();
  else focusLoungeHero();
});
$("btnMudoSet")?.addEventListener("click", async () => {
  await applyEventPreset("vip_lounge", { focusCam: true });
  closeCatalogPopover();
});
$("presetSelect")?.addEventListener("change", async (e) => {
  await applyEventPreset(e.target.value, { focusCam: true });
  closeCatalogPopover();
});
$("roomSwitcherSelect")?.addEventListener("change", (e) => {
  const val = e.target.value;
  if (val === "apartment_32") {
    location.href = `/apartment.html?lang=${encodeURIComponent(state.lang)}`;
  } else if (val === "scan_own") {
    e.target.value = "main_stage";
    syncCustomSelect($("roomSwitcherSelect"));
    state.shopHome?.openScanModal();
  }
});
$("btnBackToShop")?.addEventListener("click", (e) => {
  e.stopPropagation();
  closeAllCustomSelects();
  closeSummaryModal();
  closePipelineDrawer();
  closeQrModal();
  closeCatalogPopover();
  closeInRoomPopover();
  closeRoomLightPopover();
  closeAiDesignerPopover();
  $("rulerPopover")?.classList.remove("open");
  state.shopHome?.refresh();
  state.shopHome?.open();
  updateMobileJoystickVisibility();
  updateProjectedOverlays();
});
$("btnPriceTags")?.addEventListener("click", (e) => {
  e.stopPropagation();
  state.showPriceTags = !state.showPriceTags;
  $("btnPriceTags")?.classList.toggle("ruler-on", state.showPriceTags);
  $("btnPriceTags")?.setAttribute("aria-pressed", String(state.showPriceTags));
  showToast(t(state.showPriceTags ? "toastTagsShown" : "toastTagsHidden"), 1800);
  updateProjectedOverlays();
});

$("btnRuler")?.addEventListener("click", (e) => {
  e.stopPropagation();
  closeCatalogPopover();
  closeInRoomPopover();
  closeRoomLightPopover();
  closeAiDesignerPopover();
  $("rulerPopover")?.classList.toggle("open");
});

// Room & Light Popover Controls (Surfaces + Simulated Istanbul Daylight)
$("btnRoomLight")?.addEventListener("click", (e) => {
  e.stopPropagation();
  if ($("roomLightPopover")?.classList.contains("open")) closeRoomLightPopover();
  else openRoomLightPopover();
});
$("btnCloseRoomLight")?.addEventListener("click", () => closeRoomLightPopover());
$("tabRlSurfaces")?.addEventListener("click", () => setRoomLightTab("surfaces"));
$("tabRlDaylight")?.addEventListener("click", () => setRoomLightTab("daylight"));
$("rlCurtainSlider")?.addEventListener("input", (e) => {
  const pct = Number(e.target.value);
  state.surfacesCtrl?.setCurtainClosure(pct);
  if ($("rlCurtainPct")) $("rlCurtainPct").textContent = `${Math.round(pct)}%`;
});
$("chkDaylightEnabled")?.addEventListener("change", (e) => {
  const on = !!e.target.checked;
  state.daylightCtrl?.setEnabled(on);
  updateDaylightReadout();
  const m = state.daylightCtrl?.getMetrics();
  showToast(on ? t("toastDaylightOn", { time: m?.hourFormatted || "15:15" }) : t("toastDaylightOff"), 2400);
});
$("rlTimeSlider")?.addEventListener("input", (e) => {
  state.daylightCtrl?.setHour(Number(e.target.value));
  updateDaylightReadout();
});
$("rlTimePresets")?.addEventListener("click", (e) => {
  const b = e.target.closest(".cat-chip");
  if (!b || b.dataset.hour == null) return;
  if (!state.daylightCtrl?.getMetrics()?.enabled) state.daylightCtrl?.setEnabled(true);
  state.daylightCtrl?.setHour(Number(b.dataset.hour));
  updateDaylightReadout();
});
$("rlSeasonChips")?.addEventListener("click", (e) => {
  const b = e.target.closest(".cat-chip");
  if (!b || !b.dataset.season) return;
  state.daylightCtrl?.setSeason(b.dataset.season);
  updateDaylightReadout();
});
$("btnRlReset")?.addEventListener("click", () => {
  if (state.roomLightTab === "daylight") {
    state.daylightCtrl?.setEnabled(false);
    updateDaylightReadout();
    showToast(t("toastDaylightOff"), 2200);
  } else {
    state.surfacesCtrl?.resetAll();
    renderRoomLightSurfaceChips();
    showToast(t("toastSurfacesReset"), 2200);
  }
});

// AI Design Advisor Popover Controls
$("btnAiDesigner")?.addEventListener("click", (e) => {
  e.stopPropagation();
  if ($("aiDesignerPopover")?.classList.contains("open")) closeAiDesignerPopover();
  else openAiDesignerPopover();
});
$("btnCloseAiDesigner")?.addEventListener("click", () => closeAiDesignerPopover());
$("aiPurposeChips")?.addEventListener("click", (e) => {
  const b = e.target.closest(".ai-chip");
  if (!b || !b.dataset.purpose) return;
  state.aiState.purpose = b.dataset.purpose;
  for (const el of $("aiPurposeChips").querySelectorAll(".ai-chip")) el.classList.toggle("active", el === b);
});
$("aiStyleChips")?.addEventListener("click", (e) => {
  const b = e.target.closest(".ai-chip");
  if (!b || !b.dataset.style) return;
  state.aiState.style = b.dataset.style;
  for (const el of $("aiStyleChips").querySelectorAll(".ai-chip")) el.classList.toggle("active", el === b);
});
$("aiBudgetSlider")?.addEventListener("input", (e) => {
  state.aiState.budgetTry = Number(e.target.value) || 150000;
  if ($("aiBudgetReadout")) $("aiBudgetReadout").textContent = formatTry(state.aiState.budgetTry);
});
$("aiBrandChips")?.addEventListener("click", (e) => {
  const b = e.target.closest(".ai-chip");
  if (!b || !b.dataset.brand) return;
  const brand = b.dataset.brand;
  if (brand === "all") {
    state.aiState.brands.clear();
  } else {
    if (state.aiState.brands.has(brand)) state.aiState.brands.delete(brand);
    else state.aiState.brands.add(brand);
  }
  const allEmpty = state.aiState.brands.size === 0;
  for (const el of $("aiBrandChips").querySelectorAll(".ai-chip")) {
    const br = el.dataset.brand;
    el.classList.toggle("active", br === "all" ? allEmpty : state.aiState.brands.has(br));
  }
});
$("btnAiGenerate")?.addEventListener("click", () => requestAiRecommendation());
$("btnAiApply")?.addEventListener("click", () => applyAiRecommendation());
$("chkMeasItem")?.addEventListener("change", (e) => setMeasureOpt("itemDims", e.target.checked));
$("chkMeasSpace")?.addEventListener("change", (e) => setMeasureOpt("spacing", e.target.checked));
$("chkMeasWalls")?.addEventListener("change", (e) => setMeasureOpt("roomWalls", e.target.checked));
document.addEventListener("click", (e) => {
  const pop = $("rulerPopover");
  if (pop && pop.classList.contains("open") && !pop.contains(e.target) && !e.target.closest("#btnRuler")) {
    pop.classList.remove("open");
  }
  const ir = $("inRoomPopover");
  if (ir && ir.classList.contains("open") && !ir.contains(e.target) && !e.target.closest("#btnInRoomToggle")) {
    closeInRoomPopover();
  }
  if (!e.target.closest(".csel") && !e.target.closest(".csel-menu")) {
    closeAllCustomSelects();
  }
});

// Mobile Minecraft-Style Walk Joystick (Multi-touch safe via pointerId capture; left thumb moves, right thumb looks)
(function wireMobileJoystick() {
  const ring = $("joyRing");
  const knob = $("joyKnob");
  if (!ring || !knob) return;
  const MAX_R = 30;
  const updateFromEvent = (e) => {
    const r = ring.getBoundingClientRect();
    const cx = r.left + r.width * 0.5;
    const cy = r.top + r.height * 0.5;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_R) {
      dx = (dx / dist) * MAX_R;
      dy = (dy / dist) * MAX_R;
    }
    knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    state.joystick.x = dx / MAX_R;
    state.joystick.y = -dy / MAX_R;
  };
  const endJoy = (e) => {
    if (!state.joystick.active) return;
    if (e && state.joystick.pointerId !== null && e.pointerId !== state.joystick.pointerId) return;
    state.joystick.active = false;
    state.joystick.pointerId = null;
    state.joystick.x = 0;
    state.joystick.y = 0;
    ring.classList.remove("active");
    knob.style.transform = "translate3d(0, 0, 0)";
  };
  ring.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    dismissWelcomeBanner();
    state.joystick.active = true;
    state.joystick.pointerId = e.pointerId;
    ring.classList.add("active");
    try { ring.setPointerCapture(e.pointerId); } catch {}
    updateFromEvent(e);
  });
  ring.addEventListener("pointermove", (e) => {
    if (!state.joystick.active || e.pointerId !== state.joystick.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    updateFromEvent(e);
  });
  ring.addEventListener("pointerup", (e) => { e.stopPropagation(); endJoy(e); });
  ring.addEventListener("pointercancel", (e) => { e.stopPropagation(); endJoy(e); });
})();

// Floating Contextual Item Toolbar actions
$("floatRotM90")?.addEventListener("click", () => rotateActiveEntity(-90));
$("floatRotM15")?.addEventListener("click", () => rotateActiveEntity(-15));
$("floatRotP15")?.addEventListener("click", () => rotateActiveEntity(15));
$("floatRotP90")?.addEventListener("click", () => rotateActiveEntity(90));
$("floatDuplicate")?.addEventListener("click", () => duplicateActiveEntity());
$("floatResetPose")?.addEventListener("click", () => resetActiveAssetPose());
$("floatRemove")?.addEventListener("click", () => removeActiveEntity());
$("floatClose")?.addEventListener("click", () => deselectAll());

// Style Filters, Sort & Search inside Catalog Popover
$("styleFilters")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".filter-chip");
  if (!btn) return;
  state.catalogStyle = btn.dataset.style || "all";
  for (const el of $("styleFilters").querySelectorAll(".filter-chip")) {
    el.classList.toggle("active", el === btn);
  }
  renderCatalogList();
});
$("catalogBrand")?.addEventListener("change", (e) => {
  state.catalogBrand = e.target.value || "all";
  renderCatalogFilterControls();
  renderCatalogList();
});
$("catalogSort")?.addEventListener("change", (e) => {
  state.catalogSort = e.target.value || "featured";
  syncCustomSelect($("catalogSort"));
  renderCatalogList();
});
$("catalogSearch")?.addEventListener("input", (e) => {
  state.catalogQuery = e.target.value || "";
  renderCatalogList();
});
$("btnRestoreAllInRoom")?.addEventListener("click", () => {
  restoreRealObjectsAll();
  closeInRoomPopover();
});
$("btnBootRetry")?.addEventListener("click", () => location.reload());

$("btnRoomSummary")?.addEventListener("click", () => openSummaryModal());
$("btnOpenSummaryBar")?.addEventListener("click", () => openSummaryModal());
$("btnCloseSummary")?.addEventListener("click", () => closeSummaryModal());
$("summaryModal")?.addEventListener("click", (e) => {
  if (e.target === $("summaryModal")) closeSummaryModal();
});
$("btnSavePlanPng")?.addEventListener("click", () => saveRoomPlanPng());
$("btnCopySummary")?.addEventListener("click", () => copyRoomSummaryText());

$("btnPipeline")?.addEventListener("click", () => {
  if ($("pipelineDrawer").classList.contains("open")) closePipelineDrawer();
  else openPipelineDrawer();
});
$("btnClosePipeline")?.addEventListener("click", () => closePipelineDrawer());

// ---- Live QR 2D -> 3D Audience Sync Host Bridge (SSE + REST, zero overhead until opened)
const liveSync = {
  roomId: params.get("live") || `stage_${Math.random().toString(36).slice(2, 6)}`,
  es: null,
  active: false,
  remotes: 0,
  snapTimer: null,
};

function buildLiveSnapshot() {
  let planUp = { x: 0, z: -1 };
  if (SCAN_ID === "scan_20261128T194021Z" && state.room?.walls?.[0]) {
    const Mw0 = toMat4(state.room.walls[0].transform);
    const v = new THREE.Vector3(-Mw0.elements[8], 0, -Mw0.elements[10]).normalize();
    planUp = { x: v.x, z: v.z };
  }
  return {
    scanId: SCAN_ID,
    roomDisplayName: state.roomDisplayName,
    activePresetId: state.activePresetId,
    planUp,
    floorPoly: state.floorPoly?.pts || [],
    staticObstacles: state.staticObstacles || [],
    items: state.placedItems.map((pl) => ({
      uid: pl.uid,
      skuId: pl.item.id,
      name: pl.item.name,
      brand: pl.item.brand,
      priceTry: pl.item.priceTry || null,
      x: Number(pl.pos.x.toFixed(3)),
      z: Number(pl.pos.z.toFixed(3)),
      yaw: Number(pl.yaw.toFixed(3)),
      w: Number((Number(pl.item?.dimensions_m?.w) || pl.finalW).toFixed(3)),
      d: Number((Number(pl.item?.dimensions_m?.d) || pl.finalD).toFixed(3)),
      variantId: pl.activeVariantId,
      variantLabel: pl.activeVariantLabel,
      variants: (pl.item.variants || []).map((v) => ({ id: v.id, label: v.label, hex: v.hex })),
    })),
  };
}

function pushLiveSnapshotSoon(immediate = false) {
  if (!liveSync.active) return;
  if (immediate) {
    clearTimeout(liveSync.snapTimer);
    liveSync.snapTimer = null;
    fetch(`/api/live/${encodeURIComponent(liveSync.roomId)}/snapshot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildLiveSnapshot()),
    }).catch(() => {});
    return;
  }
  if (liveSync.snapTimer) return;
  liveSync.snapTimer = setTimeout(() => {
    liveSync.snapTimer = null;
    pushLiveSnapshotSoon(true);
  }, 60);
}

function updateQrStatusText() {
  if ($("qrStatusText")) {
    $("qrStatusText").textContent = t("qrStatusLive", {
      room: liveSync.roomId,
      count: liveSync.remotes,
      phones: liveSync.remotes === 1 ? t("phoneSingular") : t("phonePlural"),
    });
  }
  if ($("qrModal")?.classList.contains("open")) {
    const remoteUrl = `${location.origin}/remote.html?room=${encodeURIComponent(liveSync.roomId)}&lang=${encodeURIComponent(state.lang)}`;
    if ($("qrUrlBox")) $("qrUrlBox").textContent = remoteUrl;
    if ($("btnOpenRemotePreview")) $("btnOpenRemotePreview").href = remoteUrl;
    if ($("qrSvgImg")) $("qrSvgImg").src = `/api/live/qr.svg?url=${encodeURIComponent(remoteUrl)}`;
  }
}

function ensureLiveHostConnected() {
  if (liveSync.es) return;
  liveSync.active = true;
  const es = new EventSource(`/api/live/${encodeURIComponent(liveSync.roomId)}/stream?role=host`);
  liveSync.es = es;
  es.addEventListener("open", () => pushLiveSnapshotSoon(true));
  es.addEventListener("peers", (ev) => {
    try {
      const p = JSON.parse(ev.data);
      liveSync.remotes = p.remotes || 0;
      const badge = $("liveRemoteBadge");
      if (badge) {
        badge.style.display = liveSync.remotes > 0 ? "inline-flex" : "none";
        badge.textContent = String(liveSync.remotes);
      }
      updateQrStatusText();
    } catch {}
  });
  es.addEventListener("cmd", async (ev) => {
    try {
      const cmd = JSON.parse(ev.data);
      if (cmd.type === "move" && cmd.uid) {
        const pl = state.placedItems.find((p) => p.uid === cmd.uid);
        if (!pl) return;
        const solved = resolveObbPlacement({
          cx: Number(cmd.x),
          cz: Number(cmd.z),
          hw: pl.finalW * 0.5,
          hd: pl.finalD * 0.5,
          yaw: pl.yaw,
          floorPoly: state.floorPoly,
          obstacles: getAllObstacleObbs(`pl:${pl.uid}`),
          prevPos: pl.pos,
        });
        pl.pos.set(solved.x, state.floorY, solved.z);
        pl.group.position.copy(pl.pos);
        maybeDetachSlotIfMoved(pl);
        if (state.activePlacedUid !== pl.uid) selectPlaced(pl.uid);
        else { updateSelectionAndRulers(solved.blocked); renderSlotPanel(); }
        if (cmd.final) pushLiveSnapshotSoon(true);
      } else if (cmd.type === "rotate" && cmd.uid) {
        const pl = state.placedItems.find((p) => p.uid === cmd.uid);
        if (pl) {
          selectPlaced(pl.uid);
          rotateActiveEntity(Number(cmd.deg || 45));
          pushLiveSnapshotSoon(true);
        }
      } else if (cmd.type === "variant" && cmd.uid && cmd.variantId) {
        await switchPlacedVariant(cmd.uid, cmd.variantId);
        pushLiveSnapshotSoon(true);
      } else if (cmd.type === "preset" && cmd.presetId) {
        await applyEventPreset(cmd.presetId, { focusCam: false });
        pushLiveSnapshotSoon(true);
      }
    } catch {}
  });
}

async function openQrModal() {
  dismissWelcomeBanner();
  closeAllCustomSelects();
  closeSummaryModal();
  closePipelineDrawer();
  closeRoomLightPopover();
  closeAiDesignerPopover();
  closeCatalogPopover();
  closeInRoomPopover();
  // Ensure there are live multi-brand pieces on stage for audience phones to move immediately!
  if (!state.placedItems.length) {
    await applyEventPreset("vip_lounge", { focusCam: true });
  }
  ensureLiveHostConnected();
  const remoteUrl = `${location.origin}/remote.html?room=${encodeURIComponent(liveSync.roomId)}&lang=${encodeURIComponent(state.lang)}`;
  if ($("qrUrlBox")) $("qrUrlBox").textContent = remoteUrl;
  if ($("btnOpenRemotePreview")) $("btnOpenRemotePreview").href = remoteUrl;
  if ($("qrSvgImg")) $("qrSvgImg").src = `/api/live/qr.svg?url=${encodeURIComponent(remoteUrl)}`;
  $("qrModal")?.classList.add("open");
  updateMobileJoystickVisibility();
  updateQrStatusText();
  pushLiveSnapshotSoon(true);
}

function closeQrModal() {
  $("qrModal")?.classList.remove("open");
  updateMobileJoystickVisibility();
}

$("btnLiveQr")?.addEventListener("click", () => openQrModal());
$("btnCloseQr")?.addEventListener("click", () => closeQrModal());
$("qrModal")?.addEventListener("click", (e) => {
  if (e.target === $("qrModal")) closeQrModal();
});
$("btnCopyQrUrl")?.addEventListener("click", async () => {
  const u = $("qrUrlBox")?.textContent || "";
  try {
    await navigator.clipboard.writeText(u);
    showToast(t("toastCopiedQr"), 2000);
  } catch {
    showToast(u, 3000);
  }
});

$("catalogFilters")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".cat-chip");
  if (!btn) return;
  state.catalogCategory = btn.dataset.cat || "all";
  for (const el of $("catalogFilters").querySelectorAll(".cat-chip")) {
    el.classList.toggle("active", el === btn);
  }
  renderCatalogList();
});

// Mobile bottom-sheet drawer toggle (starts peeked on phones so the 3D stage stays unobstructed)
function setMobileSheetOpen(open) {
  const drawer = $("drawer");
  if (!drawer) return;
  drawer.classList.toggle("mobile-peek", !open);
  drawer.classList.remove("collapsed");
  const tog = $("mobileSheetToggle");
  if (tog) tog.textContent = open ? "Close ▼" : "Open ▲";
}
$("mobileSheetBar")?.addEventListener("click", () => {
  const drawer = $("drawer");
  setMobileSheetOpen(drawer.classList.contains("mobile-peek") || drawer.classList.contains("collapsed"));
});
if (window.matchMedia("(max-width: 820px)").matches) {
  setMobileSheetOpen(false);
}

// ---- Resize & Render Loop
function onResize() {
  const wrap = canvas.parentElement;
  const w = Math.max(1, wrap.clientWidth);
  const h = Math.max(1, wrap.clientHeight);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  gtaoPass.setSize(w, h);
  perspCam.aspect = w / h;
  perspCam.updateProjectionMatrix();
  if (state.camMode === "plan") applyPlanCamera();
  if (state.camMode === "compare") applyCompareFrame(state.compareFrameIdx);
  closeAllCustomSelects();
  updateMobileJoystickVisibility();
}
window.addEventListener("resize", onResize);

function renderFrame() {
  if (state.aoEnabled && state.camMode !== "plan") {
    composer.render();
  } else {
    renderer.render(scene, activeCamera);
  }
}

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  state.fpsFrames++;
  if (now - state.fpsLast >= 500) {
    state.fps = Math.round((state.fpsFrames * 1000) / (now - state.fpsLast));
    state.fpsFrames = 0;
    state.fpsLast = now;
    const fpsEl = $("pipelineFps");
    if (fpsEl) fpsEl.textContent = `${state.fps} FPS`;
    const fpsPill = $("fpsPill");
    if (fpsPill) fpsPill.textContent = t("fpsScale", { fps: state.fps });
  }

  const shopOpenNow = Boolean(state.shopHome?.isOpen());
  if (shopOpenNow !== state.lastShopOpen) {
    state.lastShopOpen = shopOpenNow;
    updateMobileJoystickVisibility();
  }

  const joyMag = Math.hypot(state.joystick.x, state.joystick.y);
  if (!shopOpenNow && state.camMode === "walk" && (state.walkKeys.size || joyMag > 0.08)) {
    const fwd = new THREE.Vector3(-Math.sin(state.walkYaw), 0, -Math.cos(state.walkYaw));
    const right = new THREE.Vector3(Math.cos(state.walkYaw), 0, -Math.sin(state.walkYaw));
    const move = new THREE.Vector3();
    if (state.walkKeys.size) {
      const keyMove = new THREE.Vector3();
      if (state.walkKeys.has("KeyW") || state.walkKeys.has("ArrowUp")) keyMove.add(fwd);
      if (state.walkKeys.has("KeyS") || state.walkKeys.has("ArrowDown")) keyMove.sub(fwd);
      if (state.walkKeys.has("KeyD") || state.walkKeys.has("ArrowRight")) keyMove.add(right);
      if (state.walkKeys.has("KeyA") || state.walkKeys.has("ArrowLeft")) keyMove.sub(right);
      if (keyMove.lengthSq() > 0) {
        const keySpeed = (state.walkKeys.has("ShiftLeft") || state.walkKeys.has("ShiftRight") ? 3.8 : 2.1) * dt;
        move.add(keyMove.normalize().multiplyScalar(keySpeed));
      }
    }
    if (joyMag > 0.08) {
      const clampedMag = Math.min(1, joyMag);
      const jx = (state.joystick.x / joyMag) * clampedMag;
      const jy = (state.joystick.y / joyMag) * clampedMag;
      const joySpeed = 2.35 * dt;
      move.addScaledVector(fwd, jy * joySpeed);
      move.addScaledVector(right, jx * joySpeed);
    }
    if (move.lengthSq() > 0) {
      state.walkPos.copy(clampToRoom(state.walkPos.clone().add(move)));
      applyWalkCamera();
    }
  } else if (state.camMode === "orbit") {
    orbitControls.update();
    // Strictly keep Orbit camera target AND camera position inside the real 16-corner floor polygon!
    if (state.floorPoly) {
      const ct = clampPointToFloorPolygon(orbitControls.target.x, orbitControls.target.z, state.floorPoly, 0.45);
      orbitControls.target.set(
        ct.x,
        THREE.MathUtils.clamp(orbitControls.target.y, state.floorY + 0.25, state.floorY + 2.2),
        ct.z,
      );
      const cp = clampPointToFloorPolygon(perspCam.position.x, perspCam.position.z, state.floorPoly, 0.25);
      perspCam.position.set(
        cp.x,
        THREE.MathUtils.clamp(perspCam.position.y, state.floorY + 0.65, state.ceilY + 2.4),
        cp.z,
      );
    }
  }

  renderFrame();
  updateProjectedOverlays();
}

// ---- Boot & Automation API
async function boot() {
  enhanceCustomSelect($("roomSwitcherSelect"), { presetStyle: true, minWidth: 235 });
  enhanceCustomSelect($("presetSelect"), { presetStyle: true, minWidth: 205 });
  enhanceCustomSelect($("catalogBrand"), { brandLogos: true, minWidth: 185 });
  enhanceCustomSelect($("catalogSort"), { minWidth: 165 });
  onResize();
  syncPresetsVisibility();
  syncQrVisibility();

  let resolveRoomReady;
  const roomReadyPromise = new Promise((r) => { resolveRoomReady = r; });

  state.shopHome = createShopHome({
    rootEl: $("shopHomeRoot"),
    getCatalog: () => state.catalog,
    getLang: () => state.lang,
    setLang: (lang) => setLanguage(lang),
    getCartStats: () => ({
      count: state.placedItems.length,
      totalTry: getRoomTotalTry(),
      brandsCount: new Set(state.placedItems.map((p) => p.item.brand).filter(Boolean)).size,
    }),
    getSelectedVariantId: (skuId) => state.selectedVariantBySku.get(skuId) || null,
    setSelectedVariantId: (skuId, variantId) => {
      if (skuId && variantId) state.selectedVariantBySku.set(skuId, variantId);
    },
    onEnterMainRoom: async ({ staged = true } = {}) => {
      state.shopHome.close();
      updateMobileJoystickVisibility();
      updateProjectedOverlays();
      await roomReadyPromise;
      if (staged && !state.placedItems.length) {
        await loadMudoLoungeSet({ focusCam: true });
        state.shopHome.refresh();
      }
    },
    onTryProductInRoom: async (item, variantId) => {
      state.shopHome.close();
      updateMobileJoystickVisibility();
      updateProjectedOverlays();
      await roomReadyPromise;
      if (variantId) state.selectedVariantBySku.set(item.id, variantId);
      state.selectedCatalogId = item.id;
      const selSlot = state.selectedObjectIdx != null
        ? state.objectEntries.find((o) => o.index === state.selectedObjectIdx)
        : null;
      const canUseSlot = Boolean(selSlot && !state.coveredSlots.has(selSlot.index) && !selSlot.replacedByUid);
      await placeCatalogItem(item, {
        replaceSelected: canUseSlot,
        overrideVariantId: variantId || null,
      });
      state.shopHome.refresh();
    },
    onOpenCart: async () => {
      state.shopHome.close();
      updateMobileJoystickVisibility();
      updateProjectedOverlays();
      await roomReadyPromise;
      openSummaryModal();
    },
    onOpenAiDesigner: async () => {
      state.shopHome.close();
      updateMobileJoystickVisibility();
      updateProjectedOverlays();
      await roomReadyPromise;
      openAiDesignerPopover();
    },
    onOpenApartment: () => {
      location.href = `/apartment.html?lang=${encodeURIComponent(state.lang)}`;
    },
  });

  const hasDirectRoomParam = params.get("room") === "1"
    || params.has("preset")
    || params.has("swap")
    || params.has("item")
    || params.has("cam")
    || params.get("summary") === "1"
    || params.get("pipeline") === "1";

  applyLanguage(state.lang, false);

  if (!hasDirectRoomParam) {
    state.shopHome.open();
    if (params.get("scan") === "1") state.shopHome.openScanModal();
    updateMobileJoystickVisibility();
  }

  // Fetch catalog immediately alongside room scan so #shopHome renders all 35 SKUs with zero delay
  const catalogPromise = loadCatalog(true);
  const [room, meta, manifest] = await Promise.all([
    fetch(`${SCAN_BASE}/room.json`).then((r) => {
      if (!r.ok) throw new Error(`Room scan HTTP ${r.status}`);
      return r.json();
    }),
    fetch(`${SCAN_BASE}/meta.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    SCAN_ID === "scan_20261128T133901Z"
      ? fetch(`${ASSETS_BASE}/bake_manifest.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      : Promise.resolve(null),
  ]);
  state.room = room;
  state.meta = meta;
  state.manifest = manifest;

  buildRoom(room, manifest);
  renderCompareFrameButtons();
  await loadTwinZones();
  const rawSurfaces = createSurfacesController({
    THREE,
    scene,
    room: state.room,
    shellGroup: state.twinZonesGroup,
    floorY: state.floorY,
    baseUrl: "/surfaces",
  });
  state.surfacesCtrl = new Proxy(rawSurfaces, {
    get(target, prop) {
      const val = target[prop];
      if (typeof val === "function" && ["setFloor", "setWall", "setRug", "setRugSize", "setRugPosition", "setCurtain", "resetAll"].includes(prop)) {
        return (...args) => {
          const out = val.apply(target, args);
          renderRoomLightSurfaceChips();
          return out;
        };
      }
      if (prop === "setCurtainClosure" && typeof val === "function") {
        return (...args) => {
          const out = val.apply(target, args);
          const pct = Math.round(Number(target.getState()?.curtainClosure ?? args[0] ?? 35));
          if ($("rlCurtainSlider")) $("rlCurtainSlider").value = String(pct);
          if ($("rlCurtainPct")) $("rlCurtainPct").textContent = `${pct}%`;
          return out;
        };
      }
      return val;
    },
  });
  const rawDaylight = createDaylightController({
    THREE,
    scene,
    renderer,
    room: state.room,
    floorY: state.floorY,
    existingLights: [state.twinLightsGroup, state.defaultLightsGroup],
  });
  state.daylightCtrl = new Proxy(rawDaylight, {
    get(target, prop) {
      const val = target[prop];
      if (typeof val === "function" && ["setEnabled", "setHour", "setSeason"].includes(prop)) {
        return (...args) => {
          const out = val.apply(target, args);
          updateDaylightReadout();
          return out;
        };
      }
      return val;
    },
  });
  await Promise.all([catalogPromise, loadExtractedObjects()]);
  applyLanguage(state.lang, false);
  updateCoverageBadge();

  // Default: frame the stage amphitheater at natural eye height and pre-select the Stage Center Bay
  const defaultIdx = params.has("swap") ? Number(params.get("swap")) : (SCAN_ID === "scan_20261128T194021Z" ? 99 : 8);
  selectObject(defaultIdx, false);
  focusLoungeHero();
  resolveRoomReady();

  if (params.get("ao") === "0") {
    state.aoEnabled = false;
    gtaoPass.enabled = false;
  }
  if (params.get("mode")) setSurfaceMode(params.get("mode"));

  const presetParam = params.get("preset");
  if (presetParam === "mudo_lounge" || presetParam === "vip_lounge") {
    await applyEventPreset("vip_lounge", { focusCam: true });
    if (params.get("mode")) setSurfaceMode(params.get("mode"));
  } else if (presetParam === "keynote_panel" || presetParam === "networking" || presetParam === "empty") {
    await applyEventPreset(presetParam, { focusCam: true });
    if (params.get("mode")) setSurfaceMode(params.get("mode"));
  } else if (params.has("swap") || params.get("item")) {
    const reqId = params.get("item");
    const item = (reqId && state.catalog.find((c) => c.id === reqId)) || state.catalog[0];
    if (item) {
      await placeCatalogItem(item, {
        replaceSelected: true,
        yawOffsetDeg: Number(params.get("rot") || 0),
        fitToSlot: params.get("fit") === "1",
      });
    }
  } else if (params.get("room") === "1") {
    await loadMudoLoungeSet({ focusCam: true });
  }

  if (params.get("split")) setCompareSplit(Number(params.get("split")));
  if (params.get("frame")) state.compareFrameIdx = Number(params.get("frame"));
  if (params.get("cam")) setCamMode(params.get("cam"));
  if (params.get("summary") === "1") openSummaryModal();
  if (params.get("pipeline") === "1") openPipelineDrawer();

  state.shopHome?.refresh();
  updateMobileJoystickVisibility();

  const api = {
    state,
    renderer, // exposed for Faz 0 / Agent 6 render harnesses (exposure + canvas capture)
    scene,
    perspCam,
    orthoCam,
    orbitControls,
    setLanguage,
    getLang: () => state.lang,
    setPresetsVisible,
    setQrVisible,
    openShopHome: () => {
      state.shopHome?.refresh();
      state.shopHome?.open();
      updateMobileJoystickVisibility();
      updateProjectedOverlays();
    },
    closeShopHome: () => {
      state.shopHome?.close();
      updateMobileJoystickVisibility();
      updateProjectedOverlays();
    },
    setPriceTagsVisible: (v) => {
      state.showPriceTags = !!v;
      $("btnPriceTags")?.classList.toggle("ruler-on", state.showPriceTags);
      $("btnPriceTags")?.setAttribute("aria-pressed", String(state.showPriceTags));
      updateProjectedOverlays();
    },
    setSurfaceMode,
    setCamMode,
    setCompareSplit,
    applyCompareFrame,
    selectObject,
    selectAsset,
    selectPlaced,
    deselectAll,
    applyEventPreset,
    setMeasureOpt,
    duplicateActiveEntity,
    removeActiveEntity,
    resetActiveAssetPose,
    loadCatalog,
    loadTwinZones,
    loadExtractedObjects,
    loadMudoLoungeSet,
    clearRoomAll,
    restoreRealObjectsAll,
    placeCatalogItem,
    rotateActivePlaced,
    rotateActiveEntity,
    tryApplyEntityRotation,
    undoLastAction,
    getActiveEntity,
    getCurrentFocusPoint,
    getRotateHandleWorldPos,
    removePlacedItem,
    focusLoungeHero,
    openSummaryModal,
    closeSummaryModal,
    openCatalogPopover,
    closeCatalogPopover,
    openInRoomPopover,
    closeInRoomPopover,
    openPipelineDrawer,
    closePipelineDrawer,
    openQrModal,
    closeQrModal,
    openRoomLightPopover,
    closeRoomLightPopover,
    setRoomLightTab,
    openAiDesignerPopover,
    closeAiDesignerPopover,
    requestAiRecommendation,
    applyAiRecommendation,
    getDoorwayReport,
    surfaces: state.surfacesCtrl,
    daylight: state.daylightCtrl,
    focusKeynoteAudienceView,
    focusNetworkingView,
    switchPlacedVariant,
    liveSync,
    saveRoomPlanPng,
    dismissWelcomeBanner,
    updateMobileJoystickVisibility,
    setJoystickVector: (x, y) => {
      state.joystick.x = THREE.MathUtils.clamp(Number(x) || 0, -1, 1);
      state.joystick.y = THREE.MathUtils.clamp(Number(y) || 0, -1, 1);
    },
    ready: true,
  };
  window.__inscribi = api;
  window.__room3d = api;

  requestAnimationFrame(animate);
}

boot().catch((err) => {
  console.error(err);
  if ($("bootErrorMsg")) $("bootErrorMsg").textContent = err?.message || t("bootErrorDefault");
  $("bootError")?.classList.add("show");
  showToast(t("toastBootError", { err: err.message }), 8000);
});
