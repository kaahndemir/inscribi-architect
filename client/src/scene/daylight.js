// Physical Istanbul (41.01° N) Solar Study & Stage Wall Glare Controller
// Pure Three.js ES module · OFF by default (zero side effects until enabled) · Smooth 2400K–5700K shift.

export const DAYLIGHT_SEASONS = [
  { id: "summer", labelEn: "Summer", labelTr: "Yaz", dateEn: "Jun 21", dateTr: "21 Haz", declDeg: 23.44 },
  { id: "equinox", labelEn: "Equinox", labelTr: "Ekinoks", dateEn: "Mar 21", dateTr: "21 Mar", declDeg: 0.0 },
  { id: "winter", labelEn: "Winter", labelTr: "Kış", dateEn: "Dec 21", dateTr: "21 Ara", declDeg: -23.44 },
];

const ISTANBUL_LAT_DEG = 41.01;
const ISTANBUL_LAT_RAD = (ISTANBUL_LAT_DEG * Math.PI) / 180;
const SOLAR_NOON_TRT = 12.5; // Istanbul solar noon ~12:30 TRT

const DECL_BY_SEASON = {
  summer: 23.44,
  equinox: 0.0,
  winter: -23.44,
};

const NIGHT_BACKDROP_RE = /plaza_backdrop|clerestory_backdrop|ext_backing|ext_shell/i;
const GLASS_PANE_RE = /_glass$/i;

// Smooth continuous Kelvin + sky + intensity stops indexed by solar elevation (degrees)
const COLOR_STOPS = [
  { elev: 0,  kelvin: 2400, sunRgb: [255, 134, 62],  skyRgb: [48, 44, 64],    intensity: 0.25 },
  { elev: 5,  kelvin: 2650, sunRgb: [255, 152, 78],  skyRgb: [194, 140, 122], intensity: 0.95 },
  { elev: 16, kelvin: 3400, sunRgb: [255, 192, 120], skyRgb: [218, 178, 150], intensity: 1.75 },
  { elev: 36, kelvin: 4750, sunRgb: [255, 232, 194], skyRgb: [203, 219, 233], intensity: 2.38 },
  { elev: 58, kelvin: 5700, sunRgb: [255, 249, 239], skyRgb: [191, 216, 239], intensity: 2.75 },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function toMat4(THREE, t) {
  const flat = (Array.isArray(t?.[0]) ? t.flat() : t || []).map(Number);
  const m = new THREE.Matrix4();
  if (flat.length === 16) m.fromArray(flat);
  return m;
}

function formatHour(h) {
  const clamped = clamp(Number(h) || 12, 0, 24);
  const hh = Math.floor(clamped);
  const mm = Math.round((clamped - hh) * 60);
  if (mm === 60) return `${String(hh + 1).padStart(2, "0")}:00`;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function computeIstanbulSolarPosition(hourLocal, season = "equinox") {
  const declDeg = DECL_BY_SEASON[season] ?? 0.0;
  const decl = (declDeg * Math.PI) / 180;
  const hourAngle = ((hourLocal - SOLAR_NOON_TRT) * 15 * Math.PI) / 180;

  const sinEl =
    Math.sin(ISTANBUL_LAT_RAD) * Math.sin(decl)
    + Math.cos(ISTANBUL_LAT_RAD) * Math.cos(decl) * Math.cos(hourAngle);
  const el = Math.asin(clamp(sinEl, -1, 1));

  const denom = Math.cos(ISTANBUL_LAT_RAD) * Math.cos(el);
  const cosAz = Math.abs(denom) < 1e-6
    ? 0
    : (Math.sin(decl) - Math.sin(ISTANBUL_LAT_RAD) * Math.sin(el)) / denom;
  let az = Math.acos(clamp(cosAz, -1, 1));
  if (hourLocal > SOLAR_NOON_TRT) {
    az = 2 * Math.PI - az; // Afternoon sun moves West (180..360 deg)
  }

  return {
    elevationDeg: Number(((el * 180) / Math.PI).toFixed(1)),
    azimuthDeg: Number(((az * 180) / Math.PI).toFixed(1)),
    elRad: el,
    azRad: az,
  };
}

function sampleSolarAtmosphere(elevDeg) {
  if (elevDeg <= COLOR_STOPS[0].elev) {
    const s = COLOR_STOPS[0];
    return { kelvin: s.kelvin, sunRgb: s.sunRgb, skyRgb: s.skyRgb, intensity: s.intensity };
  }
  const last = COLOR_STOPS[COLOR_STOPS.length - 1];
  if (elevDeg >= last.elev) {
    return { kelvin: last.kelvin, sunRgb: last.sunRgb, skyRgb: last.skyRgb, intensity: last.intensity };
  }
  for (let i = 0; i < COLOR_STOPS.length - 1; i++) {
    const a = COLOR_STOPS[i];
    const b = COLOR_STOPS[i + 1];
    if (elevDeg >= a.elev && elevDeg <= b.elev) {
      const t = (elevDeg - a.elev) / Math.max(1e-5, b.elev - a.elev);
      return {
        kelvin: Math.round(lerp(a.kelvin, b.kelvin, t)),
        sunRgb: [
          Math.round(lerp(a.sunRgb[0], b.sunRgb[0], t)),
          Math.round(lerp(a.sunRgb[1], b.sunRgb[1], t)),
          Math.round(lerp(a.sunRgb[2], b.sunRgb[2], t)),
        ],
        skyRgb: [
          Math.round(lerp(a.skyRgb[0], b.skyRgb[0], t)),
          Math.round(lerp(a.skyRgb[1], b.skyRgb[1], t)),
          Math.round(lerp(a.skyRgb[2], b.skyRgb[2], t)),
        ],
        intensity: lerp(a.intensity, b.intensity, t),
      };
    }
  }
  return { kelvin: 4800, sunRgb: [255, 232, 194], skyRgb: [203, 219, 233], intensity: 2.3 };
}

function rgbToHexInt([r, g, b]) {
  return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
}

/**
 * Generates a soft feathered elliptical light-pool texture for the warm sunlit floor patch
 * so daylight floor washes look soft and natural rather than hard-edged rectangles.
 */
function makeSoftSunPatchTexture(THREE) {
  if (typeof document === "undefined") return null;
  const size = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const ctx = cv.getContext("2d");
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.49);
  grad.addColorStop(0.0, "rgba(255, 248, 224, 0.92)");
  grad.addColorStop(0.55, "rgba(255, 234, 185, 0.54)");
  grad.addColorStop(0.82, "rgba(255, 218, 150, 0.16)");
  grad.addColorStop(1.0, "rgba(255, 210, 140, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function collectExistingLightNodes(existingLights, scene, ownGroup) {
  const roots = [];
  if (Array.isArray(existingLights)) {
    for (const item of existingLights) {
      if (item && typeof item.traverse === "function") roots.push(item);
    }
  } else if (existingLights && typeof existingLights.traverse === "function") {
    roots.push(existingLights);
  } else if (existingLights && typeof existingLights === "object") {
    for (const v of Object.values(existingLights)) {
      if (v && typeof v.traverse === "function") roots.push(v);
    }
  }

  if (roots.length === 0 && scene) {
    const named = scene.getObjectByName?.("zone_shell_lights");
    if (named) roots.push(named);
    else roots.push(scene);
  }

  const lights = [];
  const seen = new Set();
  for (const r of roots) {
    r.traverse((o) => {
      if (!o.isLight || seen.has(o)) return;
      // Never capture our own daylight lights
      let p = o;
      while (p) {
        if (p === ownGroup) return;
        p = p.parent;
      }
      seen.add(o);
      lights.push(o);
    });
  }
  return lights;
}

export function createDaylightController({
  THREE,
  scene,
  renderer = null,
  room = null,
  floorY = -1.589,
  existingLights = null,
} = {}) {
  if (!THREE || !scene) {
    throw new Error("createDaylightController requires { THREE, scene }");
  }

  // ---- Derive exact room geometry vectors (glass facade W04/W05, stage wall W00, center anchor)
  const w0 = room?.walls?.[0] || null;
  const w4 = room?.walls?.[4] || null;

  let facadeOutwardXZ = new THREE.Vector2(0.373, -0.928).normalize();
  let facadeCenterXZ = new THREE.Vector2(0.8, -1.5);
  let facadeGlassH = 4.19;
  let stageWallNormalXZ = new THREE.Vector2(0.373, -0.928).normalize();
  let roomCenter = new THREE.Vector3(0.4, floorY, 3.0);

  if (w4) {
    const Mw4 = toMat4(THREE, w4.transform);
    // Wall local +Z points INWARD into the room -> outward normal is -Z
    const out = new THREE.Vector2(-Mw4.elements[8], -Mw4.elements[10]);
    if (out.lengthSq() > 1e-4) facadeOutwardXZ = out.normalize();
    const p4 = new THREE.Vector3().setFromMatrixPosition(Mw4);
    facadeCenterXZ.set(p4.x, p4.z);
    if (Number(w4.dimensions?.[1]) > 1) facadeGlassH = Number(w4.dimensions[1]);
  }
  if (w0) {
    const Mw0 = toMat4(THREE, w0.transform);
    const n0 = new THREE.Vector2(Mw0.elements[8], Mw0.elements[10]);
    if (n0.lengthSq() > 1e-4) stageWallNormalXZ = n0.normalize();
  }
  if (room?.floors?.[0]?.polygonCorners?.length >= 3) {
    const Mf = toMat4(THREE, room.floors[0].transform);
    let sx = 0;
    let sy = 0;
    for (const [px, py] of room.floors[0].polygonCorners) {
      sx += Number(px) || 0;
      sy += Number(py) || 0;
    }
    const n = room.floors[0].polygonCorners.length;
    const c = new THREE.Vector3(sx / n, sy / n, 0).applyMatrix4(Mf);
    roomCenter.set(c.x, floorY, c.z);
  }

  // Simulated compass alignment: map solar South (az = 180 deg) cleanly onto the room's glass facade outward normal
  const facadeCompassYaw = Math.atan2(facadeOutwardXZ.x, -facadeOutwardXZ.y);

  // ---- Daylight Group (hidden & shadow-disabled by default -> 0 cost & 0 side effects while OFF)
  const daylightGroup = new THREE.Group();
  daylightGroup.name = "daylight_solar_rig";
  daylightGroup.visible = false;
  scene.add(daylightGroup);

  const solarHemi = new THREE.HemisphereLight(0xdce8ff, 0x8f7960, 0.5);
  solarHemi.name = "daylight_hemi";
  daylightGroup.add(solarHemi);

  const sunTarget = new THREE.Object3D();
  sunTarget.name = "daylight_sun_target";
  sunTarget.position.copy(roomCenter);
  daylightGroup.add(sunTarget);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
  sunLight.name = "daylight_sun";
  sunLight.target = sunTarget;
  sunLight.castShadow = false; // Enabled strictly when Solar Study is ON
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 60;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 16;
  sunLight.shadow.camera.bottom = -16;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.024;
  sunLight.shadow.radius = 2.6;
  daylightGroup.add(sunLight);

  // Subtle warm sunlit floor patch streaming inward from the W04/W05 glass facade
  const patchTex = makeSoftSunPatchTexture(THREE);
  const patchMat = new THREE.MeshBasicMaterial({
    color: 0xffd27d,
    map: patchTex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const patchGeo = new THREE.PlaneGeometry(9.2, 5.4);
  const sunlitPatch = new THREE.Mesh(patchGeo, patchMat);
  sunlitPatch.name = "daylight_sunlit_floor_patch";
  sunlitPatch.rotation.x = -Math.PI / 2;
  sunlitPatch.position.set(roomCenter.x, floorY + 0.012, roomCenter.z);
  sunlitPatch.renderOrder = 2;
  daylightGroup.add(sunlitPatch);

  // Subtle translucent glare wash overlay on Stage Wall W00 when direct solar shafts reach it
  let glareHolder = null;
  let glareMat = null;
  let glareGeo = null;
  if (w0) {
    const Mw0 = toMat4(THREE, w0.transform);
    const [w0W, w0H] = (w0.dimensions || [9.0, 4.9]).map(Number);
    glareMat = new THREE.MeshBasicMaterial({
      color: 0xff8f44,
      map: patchTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    glareGeo = new THREE.PlaneGeometry(w0W * 0.68, w0H * 0.54);
    const glarePlane = new THREE.Mesh(glareGeo, glareMat);
    glarePlane.name = "daylight_w00_glare_wash";
    glarePlane.position.set(0.0, 0.15, 0.045);

    glareHolder = new THREE.Group();
    glareHolder.name = "daylight_w00_glare_holder";
    glareHolder.matrixAutoUpdate = false;
    glareHolder.matrix.copy(Mw0);
    glareHolder.add(glarePlane);
    daylightGroup.add(glareHolder);
  }

  // ---- Snapshot storage for lossless ON -> OFF restoration
  let snapshot = null; // { background, envIntensity, exposure, lights: Map, backdrops: Map, glassCast: Map }

  function captureAndOverrideStudioState() {
    if (snapshot) return;
    const savedLights = new Map();
    const lightNodes = collectExistingLightNodes(existingLights, scene, daylightGroup);
    for (const l of lightNodes) {
      savedLights.set(l, {
        intensity: l.intensity,
        visible: l.visible,
        castShadow: l.castShadow,
      });
      // Dim existing interior lights to a soft architectural base so physical sunlight & shadows dominate cleanly
      if (l.isDirectionalLight) {
        l.castShadow = false;
        l.intensity = l.intensity * 0.12;
      } else if (l.isHemisphereLight) {
        l.intensity = l.intensity * 0.22;
      } else {
        l.intensity = l.intensity * 0.28;
      }
    }

    const savedBackdrops = new Map();
    const savedGlassCast = new Map();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const name = o.name || "";
      if (NIGHT_BACKDROP_RE.test(name)) {
        savedBackdrops.set(o, o.visible);
        o.visible = false;
      } else if (GLASS_PANE_RE.test(name)) {
        savedGlassCast.set(o, o.castShadow);
        o.castShadow = false;
      }
    });

    snapshot = {
      background: scene.background && typeof scene.background.clone === "function"
        ? scene.background.clone()
        : scene.background,
      environmentIntensity: scene.environmentIntensity,
      exposure: renderer ? renderer.toneMappingExposure : null,
      lights: savedLights,
      backdrops: savedBackdrops,
      glassCast: savedGlassCast,
    };
  }

  function restoreStudioState() {
    if (!snapshot) return;
    scene.background = snapshot.background;
    if (snapshot.environmentIntensity !== undefined) {
      scene.environmentIntensity = snapshot.environmentIntensity;
    }
    if (renderer && snapshot.exposure !== null) {
      renderer.toneMappingExposure = snapshot.exposure;
    }
    for (const [l, prev] of snapshot.lights.entries()) {
      l.intensity = prev.intensity;
      l.visible = prev.visible;
      l.castShadow = prev.castShadow;
    }
    for (const [mesh, prevVis] of snapshot.backdrops.entries()) {
      mesh.visible = prevVis;
    }
    for (const [mesh, prevCast] of snapshot.glassCast.entries()) {
      mesh.castShadow = prevCast;
    }
    snapshot = null;
  }

  // ---- Controller State (OFF by default!)
  let enabled = false;
  let currentHour = 15.5;
  let currentSeason = "equinox";

  let lastMetrics = {
    enabled: false,
    hour: currentHour,
    hourFormatted: formatHour(currentHour),
    season: currentSeason,
    elevationDeg: 0,
    azimuthDeg: 0,
    kelvin: 4600,
    penetrationM: 0,
    glarePct: 0,
    glareLevel: "low",
    sunlitAreaM2: 0,
    simulatedCompass: true,
  };

  function recomputeMetricsAndScene(applyToScene) {
    const sol = computeIstanbulSolarPosition(currentHour, currentSeason);
    const atm = sampleSolarAtmosphere(sol.elevationDeg);
    const clampedElRad = Math.max(3.0, sol.elevationDeg) * (Math.PI / 180);

    // Sun direction vector pointing FROM room center TOWARD sun in room world XZ
    const roomAz = (sol.azRad - Math.PI) + facadeCompassYaw;
    const sx = Math.sin(roomAz) * Math.cos(clampedElRad);
    const sy = Math.sin(clampedElRad);
    const sz = -Math.cos(roomAz) * Math.cos(clampedElRad);

    const dayFactor = sol.elevationDeg > 0 ? clamp(sol.elevationDeg / 14.0, 0.08, 1.0) : 0.06;
    const sunHoriz = new THREE.Vector2(sx, sz);
    if (sunHoriz.lengthSq() > 1e-6) sunHoriz.normalize();

    const facadeTransmission = Math.max(0, sunHoriz.dot(facadeOutwardXZ));
    const directWallIncidence = Math.max(0, sunHoriz.dot(stageWallNormalXZ));
    const rawPenetration = sol.elevationDeg > 1.0 ? Math.min(14.5, facadeGlassH / Math.tan(clampedElRad)) : 0.0;
    const penetrationM = Number(rawPenetration.toFixed(1));
    const reachFactor = sol.elevationDeg > 2.0 ? clamp((penetrationM - 0.8) / 6.2, 0.08, 1.0) : 0.0;

    const glarePct = sol.elevationDeg <= 0
      ? 0
      : Math.round(100 * facadeTransmission * directWallIncidence * reachFactor * dayFactor);
    const glareLevel = glarePct >= 58 ? "high" : glarePct >= 28 ? "medium" : "low";

    const patchDepth = Math.max(0.6, Math.min(10.5, penetrationM * facadeTransmission));
    const sunlitAreaM2 = sol.elevationDeg > 1.0 ? Math.round(patchDepth * 9.5 * facadeTransmission) : 0;

    lastMetrics = {
      enabled,
      hour: currentHour,
      hourFormatted: formatHour(currentHour),
      season: currentSeason,
      elevationDeg: sol.elevationDeg,
      azimuthDeg: sol.azimuthDeg,
      kelvin: atm.kelvin,
      penetrationM,
      glarePct,
      glareLevel,
      sunlitAreaM2,
      simulatedCompass: true,
    };

    if (!applyToScene) return lastMetrics;

    const sunHex = rgbToHexInt(atm.sunRgb);
    const skyHex = rgbToHexInt(atm.skyRgb);

    sunLight.position.set(roomCenter.x + sx * 24, roomCenter.y + sy * 24, roomCenter.z + sz * 24);
    sunLight.target.position.copy(roomCenter);
    sunLight.color.setHex(sunHex);
    sunLight.intensity = atm.intensity * dayFactor;
    sunLight.castShadow = sol.elevationDeg > 1.5;

    solarHemi.color.setHex(skyHex);
    solarHemi.intensity = 0.24 + 0.44 * dayFactor;

    scene.background = new THREE.Color(skyHex);
    scene.environmentIntensity = 0.28 + 0.28 * dayFactor;
    if (renderer) {
      renderer.toneMappingExposure = 0.94 + 0.12 * dayFactor;
    }

    // Position soft warm sunlit floor patch inward from the glass facade along the incoming sun ray (-sx, -sz)
    const inwardX = -facadeOutwardXZ.x;
    const inwardZ = -facadeOutwardXZ.y;
    const patchVisible = sol.elevationDeg > 1.5 && facadeTransmission > 0.10;
    sunlitPatch.visible = patchVisible;
    if (patchVisible) {
      const distIn = Math.min(5.8, 1.4 + patchDepth * 0.42);
      const lateralShift = -sx * Math.min(2.6, patchDepth * 0.22);
      sunlitPatch.position.set(
        facadeCenterXZ.x + inwardX * distIn + lateralShift * 0.45,
        floorY + 0.012,
        facadeCenterXZ.y + inwardZ * distIn + (-sz * 0.15),
      );
      sunlitPatch.scale.set(1.0, Math.max(0.45, Math.min(1.85, patchDepth / 5.4)), 1.0);
      sunlitPatch.rotation.z = facadeCompassYaw;
      patchMat.color.setHex(sunHex);
      patchMat.opacity = 0.12 + 0.15 * dayFactor * facadeTransmission;
    }

    if (glareMat) {
      glareMat.color.setHex(sunHex);
      glareMat.opacity = glarePct >= 28 ? clamp((glarePct / 100) * 0.28, 0.0, 0.28) : 0.0;
    }

    return lastMetrics;
  }

  // Compute initial numeric metrics WITHOUT mutating scene/renderer/lights
  recomputeMetricsAndScene(false);

  function setEnabled(bool) {
    const next = Boolean(bool);
    if (next === enabled) return getMetrics();
    enabled = next;

    if (enabled) {
      captureAndOverrideStudioState();
      daylightGroup.visible = true;
      recomputeMetricsAndScene(true);
    } else {
      daylightGroup.visible = false;
      sunLight.castShadow = false;
      restoreStudioState();
      recomputeMetricsAndScene(false);
    }
    return getMetrics();
  }

  function setHour(h) {
    const parsed = Number(h);
    if (Number.isFinite(parsed)) {
      currentHour = Number(clamp(parsed, 6.0, 20.0).toFixed(2));
    }
    return recomputeMetricsAndScene(enabled);
  }

  function setSeason(s) {
    if (Object.prototype.hasOwnProperty.call(DECL_BY_SEASON, s)) {
      currentSeason = s;
    }
    return recomputeMetricsAndScene(enabled);
  }

  function getMetrics() {
    return { ...lastMetrics };
  }

  function dispose() {
    if (enabled) setEnabled(false);
    scene.remove(daylightGroup);
    patchGeo.dispose();
    patchMat.dispose();
    if (patchTex) patchTex.dispose();
    if (glareGeo) glareGeo.dispose();
    if (glareMat) glareMat.dispose();
    sunLight.dispose();
    solarHemi.dispose();
  }

  return {
    DAYLIGHT_SEASONS,
    setEnabled,
    setHour,
    setSeason,
    getMetrics,
    dispose,
  };
}
