// Single-command dev launcher: starts Inscribi Architect API/asset server (:8791) and Vite frontend (:5180).
import { spawn } from "node:child_process";

const children = [];

function start(name, cmd, args) {
  const child = spawn(cmd, args, { stdio: "inherit", env: process.env });
  child.on("exit", (code, sig) => {
    if (sig || code === 0) return;
    console.error(`[dev] ${name} exited with code ${code}`);
    shutdown(code || 1);
  });
  children.push(child);
  return child;
}

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const c of children) {
    try { c.kill("SIGTERM"); } catch {}
  }
  setTimeout(() => process.exit(code), 150);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

start("server", process.execPath, ["server/index.mjs"]);
start("vite", process.platform === "win32" ? "npx.cmd" : "npx", ["vite", "--config", "client/vite.config.js"]);
