// Architectural Surfaces, 1:1 Metric Beveled Rug & Pleated Glass Facade Curtains Controller
// Pure Three.js ES module · <1 ms zero-rebuild material swaps · 60 FPS curtain fold dynamics.

export const SURFACE_PRESETS = {
  floors: [
    { id: "original", labelEn: "Original Porcelain", labelTr: "Orijinal Porselen", swatchHex: "#d8d5cf" },
    { id: "oak_herringbone", labelEn: "Oak Herringbone", labelTr: "Meşe Balıksırtı", swatchHex: "#b58a5d" },
    { id: "travertine", labelEn: "Travertine Stone", labelTr: "Traverten Taş", swatchHex: "#d0c3b0" },
    { id: "ceramic_tile", labelEn: "Ceramic Terrazzo", labelTr: "Seramik Terrazzo", swatchHex: "#c8c3bc" },
    { id: "micro_cement", labelEn: "Micro-Cement", labelTr: "Mikro Beton", swatchHex: "#b8b4ab" },
  ],
  walls: [
    { id: "original", labelEn: "Original Oak", labelTr: "Orijinal Meşe", swatchHex: "#c9965d" },
    { id: "wood_slat", labelEn: "Walnut Wood Slats", labelTr: "Ceviz Ahşap Çıta", swatchHex: "#7b5a3e" },
    { id: "limestone_tile", labelEn: "Limestone Tile", labelTr: "Kireçtaşı Panel", swatchHex: "#dbd4c9" },
    { id: "terracotta_mineral", labelEn: "Terracotta Mineral", labelTr: "Terrakota Mineral", swatchHex: "#b96549" },
    { id: "warm_plaster", labelEn: "Warm Plaster", labelTr: "Sıcak Sıva", swatchHex: "#eee9e0" },
  ],
  rugs: [
    { id: "off", labelEn: "No Rug", labelTr: "Halı Yok", swatchHex: "#e6e1d8" },
    { id: "warm_wool", labelEn: "Warm Wool Berber", labelTr: "Sıcak Yün Berber", swatchHex: "#dbd4ca" },
    { id: "terracotta_kilim", labelEn: "Terracotta Kilim", labelTr: "Terrakota Kilim", swatchHex: "#b5532c" },
    { id: "charcoal_weave", labelEn: "Charcoal Weave", labelTr: "Antrasit Dokuma", swatchHex: "#3e4146" },
  ],
  rugSizes: [
    { id: "240x170", labelEn: "240 × 170 cm", labelTr: "240 × 170 cm", w: 2.4, d: 1.7 },
    { id: "300x200", labelEn: "300 × 200 cm", labelTr: "300 × 200 cm", w: 3.0, d: 2.0 },
  ],
  curtains: [
    { id: "off", labelEn: "No Curtains", labelTr: "Perde Yok", swatchHex: "#e6e1d8" },
    { id: "sheer_linen", labelEn: "Sheer Linen", labelTr: "Tül Keten", swatchHex: "#f4efe6" },
    { id: "terracotta_velvet", labelEn: "Terracotta Velvet", labelTr: "Terrakota Kadife", swatchHex: "#a64f33" },
    { id: "oatmeal_acoustic", labelEn: "Oatmeal Acoustic", labelTr: "Yulaf Akustik", swatchHex: "#d9cebe" },
  ],
};

const FLOOR_TEXTURE_SPECS = {
  oak_herringbone: { prefix: "floor_oak_herringbone", repeat: 1.0, normalScale: 0.9, roughness: 0.95, metalness: 0.02 },
  travertine: { prefix: "floor_travertine", repeat: 1.0, normalScale: 0.72, roughness: 0.92, metalness: 0.03 },
  ceramic_tile: { prefix: "floor_ceramic_tile", repeat: 1.15, normalScale: 0.8, roughness: 0.9, metalness: 0.04 },
  micro_cement: { prefix: "floor_micro_cement", repeat: 0.85, normalScale: 0.45, roughness: 0.95, metalness: 0.02 },
};

const WALL_TEXTURE_SPECS = {
  wood_slat: { prefix: "wall_wood_slat", repeat: 1.0, normalScale: 1.15, roughness: 0.92, metalness: 0.03 },
  limestone_tile: { prefix: "wall_limestone_tile", repeat: 1.0, normalScale: 0.85, roughness: 0.95, metalness: 0.02 },
  terracotta_mineral: { prefix: "wall_terracotta_mineral", repeat: 1.0, normalScale: 0.55, roughness: 0.96, metalness: 0.0 },
};

const RUG_TEXTURE_SPECS = {
  warm_wool: { prefix: "rug_berber_cream", normalScale: 0.85, roughness: 1.0, fringeHex: 0xe6dcc8 },
  terracotta_kilim: { prefix: "rug_anatolian_kilim", normalScale: 0.65, roughness: 1.0, fringeHex: 0xe4d7c2 },
  charcoal_weave: { prefix: "rug_charcoal_weave", normalScale: 0.8, roughness: 1.0, fringeHex: 0x3b3d42 },
};

const EXCLUDED_WALL_MESH_RE =
  /glass|backdrop|ext_backing|ext_shell|logo|speaker|mullion|skirting|trim|jamb|revdoor|slat|frosted|switch|pushbar|reveal|ceil|roof|baffle|beam|led|light|plenum|soffit|diffuser|hvac|projector|par_|track|rod|cable|alcove_jamb|mat/i;

function toMat4(THREE, t) {
  const flat = (Array.isArray(t?.[0]) ? t.flat() : t || []).map(Number);
  const m = new THREE.Matrix4();
  if (flat.length === 16) m.fromArray(flat);
  return m;
}

function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

/**
 * Builds a clean 1:1 metric beveled rug BufferGeometry:
 * - Bottom sits at Y = +0.0008 m, beveled top face sits cleanly at Y = +0.006 m (6 mm pile)
 * - Planar edge-to-edge [0..1] UVs so kilim / stitched-border rugs never clip or tile
 * - Zero z-fighting when paired with polygonOffset(-2, -2)
 */
function makeBeveledRugGeometry(THREE, widthM, depthM, heightM = 0.006, bevelM = 0.016) {
  const hx0 = widthM * 0.5;
  const hz0 = depthM * 0.5;
  const bev = Math.min(bevelM, hx0 * 0.25, hz0 * 0.25);
  const hx1 = hx0 - bev;
  const hz1 = hz0 - bev;
  const y0 = 0.0008;
  const y1 = heightM;

  const positions = [];
  const uvs = [];
  const indices = [];

  const pushVert = (x, y, z) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    uvs.push((x + hx0) / widthM, 1.0 - (z + hz0) / depthM);
    return idx;
  };

  const addQuad = (a, b, c, d) => {
    const i0 = pushVert(...a);
    const i1 = pushVert(...b);
    const i2 = pushVert(...c);
    const i3 = pushVert(...d);
    indices.push(i0, i1, i2, i0, i2, i3);
  };

  // Top face (+Y normal, CCW from above)
  addQuad(
    [-hx1, y1, +hz1],
    [+hx1, y1, +hz1],
    [+hx1, y1, -hz1],
    [-hx1, y1, -hz1],
  );
  // Front bevel (+Z facing)
  addQuad(
    [-hx0, y0, +hz0],
    [+hx0, y0, +hz0],
    [+hx1, y1, +hz1],
    [-hx1, y1, +hz1],
  );
  // Back bevel (-Z facing)
  addQuad(
    [+hx0, y0, -hz0],
    [-hx0, y0, -hz0],
    [-hx1, y1, -hz1],
    [+hx1, y1, -hz1],
  );
  // Right bevel (+X facing)
  addQuad(
    [+hx0, y0, +hz0],
    [+hx0, y0, -hz0],
    [+hx1, y1, -hz1],
    [+hx1, y1, +hz1],
  );
  // Left bevel (-X facing)
  addQuad(
    [-hx0, y0, -hz0],
    [-hx0, y0, +hz0],
    [-hx1, y1, +hz1],
    [-hx1, y1, -hz1],
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Architectural pleated curtain drapery mesh with sinusoidal vertical folds + gentle bottom gravity drape.
 */
function makePleatedCurtainGeometry(THREE, width, height, pleats = 24, depth = 0.068) {
  const segX = Math.max(24, pleats * 5);
  const segY = 10;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = x / width + 0.5;
    const v = y / height + 0.5;
    const wave = Math.sin(u * pleats * Math.PI * 2);
    const sag = 1.0 + (1.0 - v) * 0.22;
    pos.setZ(i, wave * depth * sag);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Computes the default 1:1 lounge rug anchor pose in world coordinates.
 * On Bilişim Vadisi Main Stage (scan_20261128T194021Z), centers cleanly under the
 * Stage Center Bay lounge grouping (sofa #99 + coffee table + angled armchair).
 */
function computeDefaultLoungePose(THREE, room, floorY) {
  const w0 = room?.walls?.[0];
  if (w0 && (room.walls?.length || 0) >= 12) {
    const Mw0 = toMat4(THREE, w0.transform);
    const zdir = new THREE.Vector3(Mw0.elements[8], 0, Mw0.elements[10]).normalize();
    const yaw = Math.atan2(zdir.x, zdir.z);
    // Sofa bay #99 is at w0(-1.10, 7.20), coffee table at (-1.10, 8.55), armchair at (+0.98, 8.15)
    const pt = new THREE.Vector3(-0.78, 0, 8.05).applyMatrix4(Mw0);
    return { x: pt.x, y: floorY, z: pt.z, yaw };
  }

  const fl = room?.floors?.[0];
  if (fl?.polygonCorners?.length >= 3) {
    const Mf = toMat4(THREE, fl.transform);
    let sx = 0;
    let sy = 0;
    for (const [px, py] of fl.polygonCorners) {
      sx += Number(px) || 0;
      sy += Number(py) || 0;
    }
    const n = fl.polygonCorners.length;
    const pt = new THREE.Vector3(sx / n, sy / n, 0).applyMatrix4(Mf);
    return { x: pt.x, y: floorY, z: pt.z, yaw: 0 };
  }

  return { x: 0, y: floorY, z: 0, yaw: 0 };
}

export function createSurfacesController({
  THREE,
  scene,
  room,
  shellGroup = null,
  floorY = -1.589,
  baseUrl = "/surfaces",
} = {}) {
  if (!THREE || !scene) {
    throw new Error("createSurfacesController requires { THREE, scene }");
  }

  const cleanBase = String(baseUrl || "/surfaces").replace(/\/+$/, "");
  const texLoader = new THREE.TextureLoader();
  const createdTextures = [];
  const createdMaterials = [];
  const createdGeometries = [];
  const loadPromises = [];

  function loadMap(relPath, { isColor = false, repeat = 1.0, clamp = false } = {}) {
    const url = `${cleanBase}/${relPath}`;
    let resolveLoad;
    const p = new Promise((r) => { resolveLoad = r; });
    loadPromises.push(p);

    const tex = texLoader.load(
      url,
      (loaded) => {
        loaded.needsUpdate = true;
        resolveLoad(loaded);
      },
      undefined,
      () => {
        resolveLoad(null);
      },
    );
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    if (!clamp) tex.repeat.set(repeat, repeat);
    tex.anisotropy = 8;
    createdTextures.push(tex);
    return tex;
  }

  function createPbrMaterial(spec, { doubleSide = false, clamp = false, polygonOffset = false } = {}) {
    const map = loadMap(`${spec.prefix}_albedo.jpg`, { isColor: true, repeat: spec.repeat ?? 1.0, clamp });
    const normalMap = loadMap(`${spec.prefix}_normal.jpg`, { isColor: false, repeat: spec.repeat ?? 1.0, clamp });
    const roughnessMap = loadMap(`${spec.prefix}_roughness.jpg`, { isColor: false, repeat: spec.repeat ?? 1.0, clamp });

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      normalMap,
      normalScale: new THREE.Vector2(spec.normalScale ?? 0.8, spec.normalScale ?? 0.8),
      roughnessMap,
      roughness: spec.roughness ?? 1.0,
      metalness: spec.metalness ?? 0.02,
      envMapIntensity: 0.52,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (polygonOffset) {
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = -2;
      mat.polygonOffsetUnits = -2;
    }
    createdMaterials.push(mat);
    return mat;
  }

  // ---- Pre-build all floor, wall, rug & curtain PBR materials up-front for <1 ms synchronous swaps
  const floorMaterials = {};
  for (const [id, spec] of Object.entries(FLOOR_TEXTURE_SPECS)) {
    floorMaterials[id] = createPbrMaterial(spec, { doubleSide: true });
  }

  const wallMaterials = {};
  for (const [id, spec] of Object.entries(WALL_TEXTURE_SPECS)) {
    wallMaterials[id] = createPbrMaterial(spec, { doubleSide: false });
  }
  wallMaterials.warm_plaster = new THREE.MeshStandardMaterial({
    color: 0xeee9e0,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });
  createdMaterials.push(wallMaterials.warm_plaster);

  const rugMaterials = {};
  const rugFringeMaterials = {};
  for (const [id, spec] of Object.entries(RUG_TEXTURE_SPECS)) {
    rugMaterials[id] = createPbrMaterial(spec, { clamp: true, polygonOffset: true });
    const frMat = new THREE.MeshStandardMaterial({
      color: spec.fringeHex,
      roughness: 0.94,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    createdMaterials.push(frMat);
    rugFringeMaterials[id] = frMat;
  }

  const curtainMaterials = {
    sheer_linen: new THREE.MeshStandardMaterial({
      color: 0xf4efe6,
      roughness: 0.88,
      metalness: 0.0,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      envMapIntensity: 0.35,
    }),
    terracotta_velvet: new THREE.MeshStandardMaterial({
      color: 0xa64f33,
      roughness: 0.76,
      metalness: 0.04,
      side: THREE.DoubleSide,
      envMapIntensity: 0.38,
    }),
    oatmeal_acoustic: new THREE.MeshStandardMaterial({
      color: 0xd9cebe,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.36,
    }),
  };
  const trackMat = new THREE.MeshStandardMaterial({
    color: 0x3b352e,
    roughness: 0.36,
    metalness: 0.76,
    envMapIntensity: 0.75,
  });
  createdMaterials.push(
    curtainMaterials.sheer_linen,
    curtainMaterials.terracotta_velvet,
    curtainMaterials.oatmeal_acoustic,
    trackMat,
  );

  // ---- Discover floor & interior wall meshes without ever touching glass, logo, speakers, bleachers, or props
  let floorMesh = null;
  let origFloorMat = null;
  const wallMeshesByIndex = new Map(); // key: wall index string ("0", "1", "3", "corridor", ...) -> Mesh[]
  const origWallMats = new Map();      // Mesh -> original Material

  function resolveShellRoot() {
    if (shellGroup) {
      const inner = shellGroup.getObjectByName?.("zone_shell");
      if (inner) return inner;
      if (shellGroup.getObjectByName?.("shell_floor_porcelain") || shellGroup.getObjectByName?.("shell_walls")) {
        return shellGroup;
      }
    }
    const fromScene = scene.getObjectByName?.("zone_shell");
    if (fromScene) return fromScene;
    return shellGroup || scene;
  }

  function registerWallMesh(bucketKey, mesh) {
    if (!origWallMats.has(mesh)) {
      origWallMats.set(mesh, mesh.material);
    }
    if (!wallMeshesByIndex.has(bucketKey)) wallMeshesByIndex.set(bucketKey, []);
    const arr = wallMeshesByIndex.get(bucketKey);
    if (!arr.includes(mesh)) arr.push(mesh);
  }

  function refreshTargets() {
    const root = resolveShellRoot();
    if (!root) return;

    // 1. Floor mesh discovery
    if (!floorMesh) {
      const twinFloor = root.getObjectByName?.("shell_floor_porcelain")
        || scene.getObjectByName?.("shell_floor_porcelain");
      if (twinFloor?.isMesh) {
        floorMesh = twinFloor;
        origFloorMat = twinFloor.material;
      } else if (shellGroup) {
        shellGroup.traverse((o) => {
          if (floorMesh || !o.isMesh || o.isInstancedMesh) return;
          if (/floor/i.test(o.name || "")) {
            floorMesh = o;
            origFloorMat = o.material;
          }
        });
      }
    }

    // 2. Interior solid wall panels inside zone_shell (strictly excludes glass, mullions, logo, speakers, bleachers, props)
    if (wallMeshesByIndex.size === 0) {
      const wallsContainer = root.getObjectByName?.("shell_walls");
      if (wallsContainer) {
        for (const wg of wallsContainer.children) {
          const m = /^shell_wall_(\d+)$/.exec(wg.name || "");
          const wi = m ? m[1] : wg.name;
          // Skip full glass curtain walls W04 and W05 completely
          if (wi === "4" || wi === "5") continue;

          wg.traverse((o) => {
            if (!o.isMesh || o.isInstancedMesh) return;
            if (EXCLUDED_WALL_MESH_RE.test(o.name || "")) return;
            if (EXCLUDED_WALL_MESH_RE.test(o.parent?.name || "")) return;
            const geo = o.geometry;
            if (!geo) return;
            if (!geo.boundingBox) geo.computeBoundingBox();
            const sz = new THREE.Vector3();
            geo.boundingBox.getSize(sz);
            if (Math.max(sz.x, sz.y) >= 1.2) {
              registerWallMesh(String(wi), o);
            }
          });
        }
      }

      // Include closed east/south corridor partition walls in zone_shell so full room harmonizes
      for (const corrName of ["shell_e11_corridor_closure_east_body", "shell_e12_corridor_closure_south_body"]) {
        const corrMesh = root.getObjectByName?.(corrName);
        if (corrMesh?.isMesh) {
          registerWallMesh("corridor", corrMesh);
        }
      }

      // Fallback for non-twin procedural shellGroup if zone_shell is absent
      if (wallMeshesByIndex.size === 0 && shellGroup && root === shellGroup) {
        shellGroup.traverse((o) => {
          if (!o.isMesh || o.isInstancedMesh || o === floorMesh) return;
          if (EXCLUDED_WALL_MESH_RE.test(o.name || "")) return;
          const geo = o.geometry;
          if (!geo) return;
          if (!geo.boundingBox) geo.computeBoundingBox();
          const sz = new THREE.Vector3();
          geo.boundingBox.getSize(sz);
          if (sz.y >= 1.8 && Math.max(sz.x, sz.z) >= 0.6) {
            registerWallMesh("shell", o);
          }
        });
      }
    }
  }

  refreshTargets();

  // ---- Build 1:1 Metric Beveled Rug Group (OFF by default until user enables a rug)
  const rugRoot = new THREE.Group();
  rugRoot.name = "surfaces_metric_rug";
  const defaultPose = computeDefaultLoungePose(THREE, room, floorY);
  rugRoot.position.set(defaultPose.x, floorY, defaultPose.z);
  rugRoot.rotation.y = defaultPose.yaw;
  rugRoot.visible = false;
  scene.add(rugRoot);

  let rugWidthM = 3.0;
  let rugDepthM = 2.0;
  let rugSizeId = "300x200";
  let rugMesh = null;
  let rugFringes = [];

  function rebuildRugGeometry() {
    while (rugRoot.children.length) {
      const ch = rugRoot.children[0];
      rugRoot.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
    }
    rugFringes = [];

    const activeMat = rugMaterials[currentState.rug] || rugMaterials.warm_wool;
    const activeFringeMat = rugFringeMaterials[currentState.rug] || rugFringeMaterials.warm_wool;

    const geo = makeBeveledRugGeometry(THREE, rugWidthM, rugDepthM, 0.006, 0.016);
    rugMesh = new THREE.Mesh(geo, activeMat);
    rugMesh.name = "surfaces_metric_rug_pile";
    rugMesh.receiveShadow = true;
    rugMesh.castShadow = false;
    rugMesh.renderOrder = 1;
    rugRoot.add(rugMesh);

    // Subtle woven cotton fringe on both short ends (±rugWidthM/2)
    const fringeDepth = 0.045;
    const fringeGeo = new THREE.BoxGeometry(fringeDepth, 0.0022, rugDepthM * 0.96);
    for (const sx of [-1, 1]) {
      const fr = new THREE.Mesh(fringeGeo.clone(), activeFringeMat);
      fr.name = sx < 0 ? "surfaces_rug_fringe_l" : "surfaces_rug_fringe_r";
      fr.position.set(sx * (rugWidthM * 0.5 + fringeDepth * 0.5 - 0.004), 0.0018, 0);
      fr.receiveShadow = true;
      fr.castShadow = false;
      rugRoot.add(fr);
      rugFringes.push(fr);
    }
    fringeGeo.dispose();
  }

  // ---- Build Pleated Glass Facade Curtains on Real W04 & W05 (OFF by default)
  const curtainRoot = new THREE.Group();
  curtainRoot.name = "surfaces_facade_curtains";
  curtainRoot.visible = false;
  scene.add(curtainRoot);
  const curtainPanels = []; // { pivot, mesh, basePleatScaleZ }

  function buildFacadeCurtains() {
    const walls = room?.walls || [];
    if (!walls.length) return;

    const addCurtainBay = (wg, { x0, x1, wallH, splitMode = "both", trackZ = 0.22 }) => {
      const span = x1 - x0;
      if (span < 0.45) return;
      const midX = (x0 + x1) * 0.5;
      const panelH = Math.max(1.2, wallH - 0.14);

      const trackGeo = new THREE.BoxGeometry(span, 0.042, 0.042);
      createdGeometries.push(trackGeo);
      const track = new THREE.Mesh(trackGeo, trackMat);
      track.name = "surfaces_curtain_track";
      track.position.set(midX, wallH * 0.5 - 0.04, trackZ);
      wg.add(track);

      if (splitMode === "both") {
        const wingW = span * 0.5;
        for (const side of [-1, 1]) {
          const pivot = new THREE.Group();
          pivot.position.set(side < 0 ? x0 : x1, -0.02, trackZ);
          const geo = makePleatedCurtainGeometry(THREE, wingW, panelH, Math.max(14, Math.round(wingW * 5.5)), 0.064);
          geo.translate(-side * wingW * 0.5, 0, 0);
          createdGeometries.push(geo);
          const mesh = new THREE.Mesh(geo, curtainMaterials.sheer_linen);
          mesh.name = side < 0 ? "surfaces_curtain_wing_l" : "surfaces_curtain_wing_r";
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          pivot.add(mesh);
          wg.add(pivot);
          curtainPanels.push({ pivot, mesh });
        }
      } else {
        // Single-side draw wing (e.g. flanking the W05 revolving door without ever clipping the glass drum)
        const anchorSide = splitMode === "left" ? -1 : 1;
        const pivot = new THREE.Group();
        pivot.position.set(anchorSide < 0 ? x0 : x1, -0.02, trackZ);
        const geo = makePleatedCurtainGeometry(THREE, span, panelH, Math.max(10, Math.round(span * 5.5)), 0.062);
        geo.translate(-anchorSide * span * 0.5, 0, 0);
        createdGeometries.push(geo);
        const mesh = new THREE.Mesh(geo, curtainMaterials.sheer_linen);
        mesh.name = anchorSide < 0 ? "surfaces_curtain_wing_leftbay" : "surfaces_curtain_wing_rightbay";
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        pivot.add(mesh);
        wg.add(pivot);
        curtainPanels.push({ pivot, mesh });
      }
    };

    // Main Stage W04 (full 8.48 m glass curtain wall) & W05 (left + right glass bays flanking curved revolving door)
    const hasMainStageFacade = walls.length >= 6 && walls[4] && walls[5];
    if (hasMainStageFacade) {
      // W04: full floor-to-soffit bilateral pleated curtain pair
      {
        const w4 = walls[4];
        const Mw4 = toMat4(THREE, w4.transform);
        const [W, H] = w4.dimensions.map(Number);
        const wg = new THREE.Group();
        wg.name = "surfaces_curtain_w04";
        wg.matrixAutoUpdate = false;
        wg.matrix.copy(Mw4);
        curtainRoot.add(wg);
        addCurtainBay(wg, { x0: -W * 0.5 + 0.06, x1: W * 0.5 - 0.06, wallH: H, splitMode: "both", trackZ: 0.22 });
      }
      // W05: clean bays flanking the revolving door (revCx = -0.50, revR = 1.15 -> [-1.65..+0.65])
      {
        const w5 = walls[5];
        const Mw5 = toMat4(THREE, w5.transform);
        const [W, H] = w5.dimensions.map(Number);
        const wg = new THREE.Group();
        wg.name = "surfaces_curtain_w05";
        wg.matrixAutoUpdate = false;
        wg.matrix.copy(Mw5);
        curtainRoot.add(wg);
        addCurtainBay(wg, { x0: -W * 0.5 + 0.06, x1: -1.72, wallH: H, splitMode: "left", trackZ: 0.22 });
        addCurtainBay(wg, { x0: 0.72, x1: W * 0.5 - 0.06, wallH: H, splitMode: "right", trackZ: 0.22 });
      }
      return;
    }

    // Generic fallback for any other room scan: hang curtains on walls that own windows or wide portals
    const portalWallIds = new Set([
      ...(room.windows || []).map((x) => x.parentIdentifier),
      ...(room.doors || []).filter((d) => Number(d.dimensions?.[0] || 0) >= 2.2).map((x) => x.parentIdentifier),
    ]);
    walls.forEach((w, wi) => {
      if (!portalWallIds.has(w.identifier)) return;
      const Mw = toMat4(THREE, w.transform);
      const [W, H] = w.dimensions.map(Number);
      const wg = new THREE.Group();
      wg.name = `surfaces_curtain_w${wi}`;
      wg.matrixAutoUpdate = false;
      wg.matrix.copy(Mw);
      curtainRoot.add(wg);
      addCurtainBay(wg, { x0: -W * 0.5 + 0.06, x1: W * 0.5 - 0.06, wallH: H, splitMode: "both", trackZ: 0.22 });
    });
  }

  buildFacadeCurtains();

  // ---- Internal state (starts 100% original / off so initial studio matches real photos)
  const currentState = {
    floor: "original",
    wall: "original",
    wallTarget: "all",
    rug: "off",
    rugSize: rugSizeId,
    curtain: "off",
    curtainClosure: 55,
    lastSwapMs: 0,
    texturesReady: false,
  };

  const ready = Promise.all(loadPromises).then(() => {
    currentState.texturesReady = true;
    return true;
  });

  function applyCurtainFoldTransform() {
    const pct = currentState.curtainClosure;
    // 0% -> neat 10% side-stack at outer jambs with deep bunched pleats; 100% -> full span
    const frac = 0.1 + 0.9 * (pct / 100);
    const foldDepthScale = 1.0 + (1.0 - frac) * 0.85;
    for (const cp of curtainPanels) {
      cp.pivot.scale.set(frac, 1.0, foldDepthScale);
    }
  }

  // ---- Public API
  function setFloor(id = "original") {
    refreshTargets();
    const valid = id === "original" || Boolean(floorMaterials[id]);
    const nextId = valid ? id : "original";
    const t0 = nowMs();
    currentState.floor = nextId;

    let applied = false;
    if (floorMesh) {
      const targetMat = nextId === "original" ? origFloorMat : floorMaterials[nextId];
      if (targetMat) {
        floorMesh.material = targetMat;
        applied = true;
      }
    }
    const swapMs = Number((nowMs() - t0).toFixed(3));
    currentState.lastSwapMs = swapMs;
    return { id: nextId, swapMs, applied };
  }

  function setWall(id = "original", target = "all") {
    refreshTargets();
    const valid = id === "original" || Boolean(wallMaterials[id]);
    const nextId = valid ? id : "original";
    const t0 = nowMs();
    currentState.wall = nextId;
    currentState.wallTarget = String(target);

    const bucketKeys = target === "all" ? [...wallMeshesByIndex.keys()] : [String(target)];
    let count = 0;
    for (const k of bucketKeys) {
      const meshes = wallMeshesByIndex.get(k);
      if (!meshes) continue;
      for (const mesh of meshes) {
        const nextMat = nextId === "original" ? origWallMats.get(mesh) : wallMaterials[nextId];
        if (nextMat) {
          mesh.material = nextMat;
          count++;
        }
      }
    }
    const swapMs = Number((nowMs() - t0).toFixed(3));
    currentState.lastSwapMs = swapMs;
    return { id: nextId, target: currentState.wallTarget, swapMs, count };
  }

  function setRug(id = "off") {
    const valid = id === "off" || Boolean(rugMaterials[id]);
    const nextId = valid ? id : "off";
    currentState.rug = nextId;

    if (nextId === "off") {
      rugRoot.visible = false;
      return { id: "off", size: rugSizeId, visible: false };
    }

    if (!rugMesh) {
      rebuildRugGeometry();
    } else {
      rugMesh.material = rugMaterials[nextId];
      const frMat = rugFringeMaterials[nextId];
      for (const fr of rugFringes) fr.material = frMat;
    }
    rugRoot.visible = true;
    return { id: nextId, size: rugSizeId, visible: true };
  }

  function setRugSize(sizeIdOrDims = "300x200") {
    let w = rugWidthM;
    let d = rugDepthM;
    let id = rugSizeId;

    if (Array.isArray(sizeIdOrDims) && sizeIdOrDims.length >= 2) {
      w = Math.max(0.8, Math.min(6.0, Number(sizeIdOrDims[0]) || 3.0));
      d = Math.max(0.8, Math.min(6.0, Number(sizeIdOrDims[1]) || 2.0));
      id = `${Math.round(w * 100)}x${Math.round(d * 100)}`;
    } else {
      const preset = SURFACE_PRESETS.rugSizes.find((s) => s.id === sizeIdOrDims);
      if (preset) {
        w = preset.w;
        d = preset.d;
        id = preset.id;
      }
    }
    rugWidthM = w;
    rugDepthM = d;
    rugSizeId = id;
    currentState.rugSize = id;

    if (rugMesh || currentState.rug !== "off") {
      rebuildRugGeometry();
    }
    return { size: id, w, d };
  }

  function setRugPosition(x, z, yaw = null) {
    if (Number.isFinite(Number(x))) rugRoot.position.x = Number(x);
    if (Number.isFinite(Number(z))) rugRoot.position.z = Number(z);
    rugRoot.position.y = floorY;
    if (yaw != null && Number.isFinite(Number(yaw))) rugRoot.rotation.y = Number(yaw);
    return { x: rugRoot.position.x, z: rugRoot.position.z, yaw: rugRoot.rotation.y };
  }

  function setCurtain(id = "off") {
    const valid = id === "off" || Boolean(curtainMaterials[id]);
    const nextId = valid ? id : "off";
    currentState.curtain = nextId;

    if (nextId === "off") {
      curtainRoot.visible = false;
      return { id: "off", closurePct: currentState.curtainClosure, visible: false };
    }

    const mat = curtainMaterials[nextId];
    for (const cp of curtainPanels) {
      cp.mesh.material = mat;
    }
    applyCurtainFoldTransform();
    curtainRoot.visible = true;
    return { id: nextId, closurePct: currentState.curtainClosure, visible: true };
  }

  function setCurtainClosure(pct = 55) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    currentState.curtainClosure = clamped;
    applyCurtainFoldTransform();
    return { closurePct: clamped };
  }

  function resetAll() {
    setFloor("original");
    setWall("original", "all");
    setRug("off");
    setCurtain("off");
    setCurtainClosure(55);
    return getState();
  }

  function getState() {
    return {
      floor: currentState.floor,
      wall: currentState.wall,
      wallTarget: currentState.wallTarget,
      rug: currentState.rug,
      rugSize: currentState.rugSize,
      curtain: currentState.curtain,
      curtainClosure: currentState.curtainClosure,
      lastSwapMs: currentState.lastSwapMs,
      ready: currentState.texturesReady,
    };
  }

  function dispose() {
    resetAll();
    scene.remove(rugRoot);
    scene.remove(curtainRoot);
    while (rugRoot.children.length) {
      const ch = rugRoot.children[0];
      rugRoot.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
    }
    for (const g of createdGeometries) g.dispose();
    for (const m of createdMaterials) m.dispose();
    for (const t of createdTextures) t.dispose();
  }

  return {
    SURFACE_PRESETS,
    setFloor,
    setWall,
    setRug,
    setRugSize,
    setRugPosition,
    setCurtain,
    setCurtainClosure,
    resetAll,
    getState,
    /** Solid interior wall panels (same set the Room & Light wall finishes use). target: "all" or a wall index. */
    getWallMeshes: (target = "all") => {
      refreshTargets();
      const keys = target === "all" ? [...wallMeshesByIndex.keys()] : [String(target)];
      return keys.flatMap((k) => wallMeshesByIndex.get(k) || []);
    },
    getRugGroup: () => rugRoot,
    getCurtainGroup: () => curtainRoot,
    refreshTargets,
    ready,
    dispose,
  };
}
