// 1:1 Delivery Doorway Fit Evaluator
// Compares each placed item's narrowest horizontal passing dimension (Math.min(wCm, dCm))
// against BOTH real scanned venue doors (room.doors) AND standard Turkish apartment doorways
// (80 cm interior room door / 87 cm apartment entrance door). Zero external dependencies.

export const STANDARD_TR_HOME_DOOR_CM = 80;
export const STANDARD_TR_ENTRANCE_DOOR_CM = 87;
export const DEFAULT_TIGHT_MARGIN_CM = 5;

function classifyDoorMargin(marginCm, tightMarginCm = DEFAULT_TIGHT_MARGIN_CM) {
  if (!Number.isFinite(marginCm)) return "unknown";
  if (marginCm < 0) return "blocked";
  if (marginCm < tightMarginCm) return "tight";
  return "pass";
}

function classifyDoorKind(widthCm) {
  if (widthCm >= 300) return "glass_portal";
  if (widthCm >= 135) return "double_door";
  return "single_door";
}

/**
 * Extracts real metric door openings (widthCm, heightCm, kind, wallIndex) from an Apple RoomPlan room.json.
 */
export function extractVenueDoors(room) {
  const doors = Array.isArray(room?.doors) ? room.doors : [];
  const walls = Array.isArray(room?.walls) ? room.walls : [];
  const wallIndexById = new Map();
  walls.forEach((w, idx) => {
    if (w?.identifier) wallIndexById.set(w.identifier, idx);
  });

  const out = [];
  doors.forEach((d, idx) => {
    const dims = Array.isArray(d?.dimensions) ? d.dimensions.map(Number) : [];
    const widthM = dims[0];
    const heightM = dims[1];
    if (!Number.isFinite(widthM) || widthM <= 0.2) return;

    const widthCm = Math.round(widthM * 100);
    const heightCm = Number.isFinite(heightM) && heightM > 0 ? Math.round(heightM * 100) : 210;
    const isOpen = Boolean(d?.category?.door?.isOpen);
    const wallIndex = d?.parentIdentifier && wallIndexById.has(d.parentIdentifier)
      ? wallIndexById.get(d.parentIdentifier)
      : null;

    out.push({
      index: idx,
      id: d?.identifier || `door_${idx}`,
      widthCm,
      heightCm,
      kind: classifyDoorKind(widthCm),
      isOpen,
      wallIndex,
    });
  });

  return out;
}

function resolveItemDimsCm(pl) {
  const it = pl?.item || pl || {};
  const dm = it?.dimensions_m;

  let wM = Number(dm?.w);
  let dM = Number(dm?.d);
  let hM = Number(dm?.h);

  if (!(wM > 0 && dM > 0)) {
    wM = Number(pl?.finalW ?? pl?.w ?? 0);
    dM = Number(pl?.finalD ?? pl?.d ?? 0);
    hM = Number(pl?.finalH ?? pl?.h ?? hM ?? 0);
  }

  const wCm = Number.isFinite(wM) && wM > 0 ? Math.round(wM * 100) : 0;
  const dCm = Number.isFinite(dM) && dM > 0 ? Math.round(dM * 100) : 0;
  const hCm = Number.isFinite(hM) && hM > 0 ? Math.round(hM * 100) : 0;
  const narrowestCm = wCm > 0 && dCm > 0 ? Math.min(wCm, dCm) : Math.max(wCm, dCm);

  return { wCm, dCm, hCm, narrowestCm };
}

/**
 * Evaluates delivery doorway clearance for every placed furniture piece.
 *
 * @param {Array} placedItems - room3d.js state.placedItems records (or catalog items)
 * @param {Object|null} room - Apple RoomPlan room.json object containing room.doors
 * @param {Object} [options]
 * @param {number} [options.standardHomeDoorCm=80] - Standard interior Turkish room door width (cm)
 * @param {number} [options.standardEntranceDoorCm=87] - Standard apartment entrance door width (cm)
 * @param {number} [options.tightMarginCm=5] - Margins in [0, tightMarginCm) classify as "tight"
 */
export function evaluateDoorwayFit(placedItems = [], room = null, options = {}) {
  const standardHomeDoorCm = Number(options.standardHomeDoorCm) > 0
    ? Math.round(Number(options.standardHomeDoorCm))
    : STANDARD_TR_HOME_DOOR_CM;
  const standardEntranceDoorCm = Number(options.standardEntranceDoorCm) > 0
    ? Math.round(Number(options.standardEntranceDoorCm))
    : STANDARD_TR_ENTRANCE_DOOR_CM;
  const tightMarginCm = Number.isFinite(Number(options.tightMarginCm))
    ? Math.max(0, Number(options.tightMarginCm))
    : DEFAULT_TIGHT_MARGIN_CM;

  const venueDoors = extractVenueDoors(room);
  const minVenueDoorCm = venueDoors.length
    ? Math.min(...venueDoors.map((d) => d.widthCm))
    : null;
  const maxVenueDoorCm = venueDoors.length
    ? Math.max(...venueDoors.map((d) => d.widthCm))
    : null;

  const items = Array.isArray(placedItems) ? placedItems : [];
  const byUid = {};

  let passCount = 0;
  let tightCount = 0;
  let blockedCount = 0;
  let entrancePassCount = 0;
  let entranceTightCount = 0;
  let entranceBlockedCount = 0;
  let venuePassCount = 0;
  let venueTightCount = 0;
  let venueBlockedCount = 0;

  items.forEach((pl, idx) => {
    const uid = String(pl?.uid ?? pl?.id ?? `item_${idx}`);
    const itemMeta = pl?.item || pl || {};
    const { wCm, dCm, hCm, narrowestCm } = resolveItemDimsCm(pl);

    const homeMarginCm = standardHomeDoorCm - narrowestCm;
    const homeStatus = classifyDoorMargin(homeMarginCm, tightMarginCm);

    const entranceMarginCm = standardEntranceDoorCm - narrowestCm;
    const entranceStatus = classifyDoorMargin(entranceMarginCm, tightMarginCm);

    const venueMarginCm = minVenueDoorCm !== null ? minVenueDoorCm - narrowestCm : null;
    const bestVenueMarginCm = maxVenueDoorCm !== null ? maxVenueDoorCm - narrowestCm : null;
    const venueStatus = venueMarginCm !== null
      ? classifyDoorMargin(venueMarginCm, tightMarginCm)
      : "unknown";

    if (homeStatus === "pass") passCount++;
    else if (homeStatus === "tight") tightCount++;
    else if (homeStatus === "blocked") blockedCount++;

    if (entranceStatus === "pass") entrancePassCount++;
    else if (entranceStatus === "tight") entranceTightCount++;
    else if (entranceStatus === "blocked") entranceBlockedCount++;

    if (venueStatus === "pass") venuePassCount++;
    else if (venueStatus === "tight") venueTightCount++;
    else if (venueStatus === "blocked") venueBlockedCount++;

    byUid[uid] = {
      uid,
      name: itemMeta.name || pl?.label || uid,
      brand: itemMeta.brand || "",
      wCm,
      dCm,
      hCm,
      narrowestCm,
      venueStatus,
      venueMarginCm,
      minVenueDoorCm,
      maxVenueDoorCm,
      bestVenueMarginCm,
      homeStatus,
      homeMarginCm,
      entranceStatus,
      entranceMarginCm,
    };
  });

  return {
    venueDoors,
    standardHomeDoorCm,
    standardEntranceDoorCm,
    minVenueDoorCm,
    maxVenueDoorCm,
    summary: {
      totalCount: items.length,
      passCount,
      tightCount,
      blockedCount,
      entrancePassCount,
      entranceTightCount,
      entranceBlockedCount,
      venuePassCount,
      venueTightCount,
      venueBlockedCount,
    },
    byUid,
  };
}
