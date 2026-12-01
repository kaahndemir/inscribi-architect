#!/usr/bin/env node
// Serves the Faz 0 comparison page on http://127.0.0.1:5199 (loopback only).
//   node tools/faz0/serve.mjs [--port 5199]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { ROOT, OUT, parseArgs } from "./lib.mjs";

const args = parseArgs(process.argv.slice(2));
const PORT = Number(args.port) || 5199;
const THREE_DIR = path.join(ROOT, "node_modules", "three");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".glb": "model/gltf-binary", ".wasm": "application/wasm" };

function resolve(urlPath) {
  const p = decodeURIComponent(urlPath.split("?")[0]);
  const [base, rel] = p.startsWith("/vendor/three/") ? [THREE_DIR, p.slice("/vendor/three/".length)] : [OUT, p.slice(1) || "index.html"];
  const full = path.resolve(base, rel);
  return full.startsWith(base + path.sep) || full === base ? full : null;
}

http
  .createServer((req, res) => {
    const file = resolve(req.url || "/");
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, "127.0.0.1", () => console.log(`Faz 0 report: http://127.0.0.1:${PORT}/`));
