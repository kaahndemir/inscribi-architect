// Inscribi Architect Server — serves 1:1 LiDAR scans, 3D furniture catalog, and LiDAR smartphone RoomScan Wi-Fi receiver.
// In production (`npm start`), also serves the built client bundle from dist/.
import express from "express";
import multer from "multer";
import QRCode from "qrcode";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, DIST_DIR } from "./paths.mjs";
import { registerAdvisorRoutes } from "./advisor.mjs";

const SCANS_DIR = path.join(DATA_DIR, "scans");
const CATALOG_DIR = path.join(DATA_DIR, "catalog");
fs.mkdirSync(SCANS_DIR, { recursive: true });
fs.mkdirSync(CATALOG_DIR, { recursive: true });

const safeId = (s) => String(s || "").replace(/[^\w.-]/g, "_").slice(0, 80) || `scan_${Date.now()}`;
const safeRel = (s) =>
  String(s || "")
    .split("/")
    .filter((p) => p && p !== "." && p !== "..")
    .map((p) => p.replace(/[^\w.-]/g, "_"))
    .join("/");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));

// ---- Live QR 2D->3D Audience Sync Hub (SSE + REST, zero WebSocket proxy issues on Coolify)
const liveRooms = new Map();
function getLiveRoom(roomId) {
  const id = safeId(roomId).slice(0, 32) || "stage";
  if (!liveRooms.has(id)) {
    liveRooms.set(id, { id, snapshot: null, clients: new Set(), updatedAt: Date.now() });
  }
  return liveRooms.get(id);
}
function sseWrite(res, event, payload) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  } catch {}
}
function broadcastPeers(room) {
  let hosts = 0, remotes = 0;
  for (const c of room.clients) {
    if (c.role === "host") hosts++;
    else remotes++;
  }
  const info = { roomId: room.id, hosts, remotes };
  for (const c of room.clients) sseWrite(c.res, "peers", info);
}

app.get("/api/live/qr.svg", async (req, res) => {
  const targetUrl = String(req.query.url || "").slice(0, 500);
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
    return res.status(400).send("Invalid URL");
  }
  try {
    const svg = await QRCode.toString(targetUrl, {
      type: "svg",
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#111214", light: "#ffffff" },
    });
    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.send(svg);
  } catch (err) {
    return res.status(500).send(err.message);
  }
});

app.get("/api/live/:roomId/stream", (req, res) => {
  const room = getLiveRoom(req.params.roomId);
  const role = req.query.role === "host" ? "host" : "remote";
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const client = { res, role };
  room.clients.add(client);
  if (room.snapshot) sseWrite(res, "snapshot", room.snapshot);
  broadcastPeers(room);

  const ping = setInterval(() => {
    try { res.write(": keepalive\n\n"); } catch {}
  }, 15000);

  req.on("close", () => {
    clearInterval(ping);
    room.clients.delete(client);
    broadcastPeers(room);
    if (room.clients.size === 0 && Date.now() - room.updatedAt > 3600_000) {
      liveRooms.delete(room.id);
    }
  });
});

app.post("/api/live/:roomId/snapshot", (req, res) => {
  const room = getLiveRoom(req.params.roomId);
  room.snapshot = { ...req.body, roomId: room.id, at: Date.now() };
  room.updatedAt = Date.now();
  for (const c of room.clients) {
    if (c.role === "remote") sseWrite(c.res, "snapshot", room.snapshot);
  }
  res.json({ ok: true, remotes: [...room.clients].filter((c) => c.role === "remote").length });
});

app.post("/api/live/:roomId/cmd", (req, res) => {
  const room = getLiveRoom(req.params.roomId);
  const cmd = { ...req.body, at: Date.now() };
  room.updatedAt = Date.now();
  for (const c of room.clients) {
    if (c.role === "host") sseWrite(c.res, "cmd", cmd);
  }
  res.json({ ok: true, delivered: [...room.clients].filter((c) => c.role === "host").length });
});

app.get("/api/ping", (req, res) => {
  res.json({ ok: true, app: "Inscribi Architect", at: new Date().toISOString() });
});

registerAdvisorRoutes(app);

app.get("/api/scans", (_req, res) => {
  const list = fs
    .readdirSync(SCANS_DIR)
    .filter((d) => fs.existsSync(path.join(SCANS_DIR, d, "room.json")))
    .sort()
    .reverse();
  res.json(list);
});

app.get("/scans/_list.json", (_req, res) => {
  const list = fs
    .readdirSync(SCANS_DIR)
    .filter((d) => fs.existsSync(path.join(SCANS_DIR, d, "room.json")))
    .sort()
    .reverse();
  res.json(list);
});

app.get("/scans/:id/extracted_objects/manifest.json", (req, res) => {
  const file = path.join(SCANS_DIR, safeId(req.params.id), "extracted_objects", "manifest.json");
  if (fs.existsSync(file)) return res.sendFile(file);
  return res.json({ available: false, items: [] });
});

app.use("/scans", express.static(SCANS_DIR));

app.get("/catalog/catalog.json", (_req, res) => {
  const file = path.join(CATALOG_DIR, "catalog.json");
  if (fs.existsSync(file)) return res.sendFile(file);
  return res.json([]);
});

app.use("/catalog", express.static(CATALOG_DIR));

// Receive RoomScan uploads from the LiDAR smartphone app over local Wi-Fi.
const upload = multer({
  storage: multer.memoryStorage(),
  preservePath: true,
  limits: { fileSize: 100 * 1024 * 1024, files: 400 },
}).any();

app.post("/api/scan", upload, (req, res) => {
  const started = Date.now();
  const id = safeId(req.body.scanId);
  const dir = path.join(SCANS_DIR, id);
  let bytes = 0;
  for (const f of req.files || []) {
    const rel = safeRel(f.originalname);
    if (!rel) continue;
    const out = path.join(dir, rel);
    if (!out.startsWith(dir + path.sep)) continue;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, f.buffer);
    bytes += f.buffer.length;
  }
  console.log(`[inscribi-architect] scan ${id} from ${req.ip}: ${(req.files || []).length} files, ${(bytes / 1e6).toFixed(1)} MB, ${Date.now() - started} ms`);
  res.json({ ok: true, id, files: (req.files || []).length, bytes });
});

// Preserve legacy /room3d.html bookmark URLs
app.get("/room3d.html", (req, res) => {
  const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
  res.redirect(302, `/${qs}`);
});

if (process.env.NODE_ENV === "production" && fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get("/", (_req, res) => res.sendFile(path.join(DIST_DIR, "index.html")));
  app.get("/remote", (req, res) => {
    const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
    res.redirect(302, `/remote.html${qs}`);
  });
}

const port = Number(process.env.PORT || process.env.SCAN_PORT) || 8791;
const host = process.env.HOST || "0.0.0.0";
app.listen(port, host, () => {
  console.log(`[inscribi-architect] server listening on http://${host}:${port} (data -> ${DATA_DIR})`);
});
