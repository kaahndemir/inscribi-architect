// Minimal fal.ai REST client for Inscribi Architect CLI pipelines: key resolution, storage upload, queue runner.
// Server/CLI only — NEVER imported in client/ bundles.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

let cachedKey = null;

/** Resolve the fal API key: FAL_KEY env first, then macOS Keychain (service: "fal"). */
export function resolveKey() {
  if (cachedKey) return cachedKey;
  let k = (process.env.FAL_KEY || "").trim();
  if (!k && process.env.INSCRIBI_NO_KEYCHAIN !== "1" && process.platform === "darwin") {
    try {
      k = execFileSync("security", ["find-generic-password", "-s", "fal", "-w"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 10000,
      }).trim();
    } catch {
      k = "";
    }
  }
  if (k) cachedKey = k;
  return k || null;
}

export class MissingKeyError extends Error {
  constructor() {
    super("FAL_KEY not found. Set FAL_KEY in your environment (or macOS Keychain service 'fal').");
    this.name = "MissingKeyError";
  }
}

export function requireKey() {
  const k = resolveKey();
  if (!k) throw new MissingKeyError();
  return k;
}

/** Redact secrets from error/log strings. */
export function redact(text) {
  let s = String(text ?? "");
  const k = cachedKey || (process.env.FAL_KEY || "").trim();
  if (k) s = s.split(k).join("***");
  return s.replace(/Key\s+[A-Za-z0-9_\-:]{16,}/g, "Key ***");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = () => ({ Authorization: `Key ${requireKey()}`, "Content-Type": "application/json", Accept: "application/json" });

export async function upload(localPath, contentType) {
  const h = headers();
  const init = await fetch("https://rest.alpha.fal.ai/storage/upload/initiate", {
    method: "POST",
    headers: h,
    body: JSON.stringify({ file_name: path.basename(localPath), content_type: contentType }),
    signal: AbortSignal.timeout(30000),
  });
  const text = await init.text();
  if (!init.ok) throw new Error(`fal upload init failed (${init.status}): ${redact(text.slice(0, 300))}`);
  const info = JSON.parse(text);
  const put = await fetch(info.upload_url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: await fs.promises.readFile(localPath),
    signal: AbortSignal.timeout(180000),
  });
  if (!put.ok) throw new Error(`fal upload PUT failed (${put.status})`);
  return info.file_url;
}

export async function download(url, dest) {
  const r = await fetch(url, { signal: AbortSignal.timeout(240000) });
  if (!r.ok) throw new Error(`Download failed (${r.status}) for ${new URL(url).host}`);
  await fs.promises.writeFile(dest, Buffer.from(await r.arrayBuffer()));
  return (await fs.promises.stat(dest)).size;
}

/** Submit to the fal queue, poll until done, return result data plus billable units. */
export async function runQueue(endpoint, payload, { timeoutMs = 420000, onSubmit } = {}) {
  const h = headers();
  const t0 = Date.now();
  const sub = await fetch(`https://queue.fal.run/${endpoint}`, {
    method: "POST",
    headers: h,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  });
  const subText = await sub.text();
  if (!sub.ok) throw new Error(`fal submit failed (${sub.status}): ${redact(subText.slice(0, 600))}`);
  const s = JSON.parse(subText);
  onSubmit?.(s.request_id);
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`fal request timed out after ${Math.round(timeoutMs / 1000)}s (request_id=${s.request_id})`);
    const st = await fetch(s.status_url, { headers: h, signal: AbortSignal.timeout(30000) });
    if (st.status === 429) { await sleep(3000); continue; }
    const j = JSON.parse(await st.text());
    const status = String(j.status || "").toUpperCase();
    if (["COMPLETED", "OK", "DONE", "SUCCESS"].includes(status)) break;
    if (["FAILED", "ERROR", "CANCELLED"].includes(status)) throw new Error(`fal request failed: ${redact(JSON.stringify(j).slice(0, 600))}`);
    await sleep(2000);
  }
  const fin = await fetch(s.response_url, { headers: h, signal: AbortSignal.timeout(60000) });
  const finText = await fin.text();
  if (!fin.ok) throw new Error(`fal result fetch failed (${fin.status}): ${redact(finText.slice(0, 600))}`);
  const units = fin.headers.get("x-fal-billable-units");
  const n = units === null || units === "" ? null : Number(units);
  return {
    requestId: s.request_id,
    seconds: Number(((Date.now() - t0) / 1000).toFixed(1)),
    billableUnits: Number.isFinite(n) ? n : null,
    data: JSON.parse(finText),
  };
}
