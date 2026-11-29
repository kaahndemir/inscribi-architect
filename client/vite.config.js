import { defineConfig } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const API = process.env.INSCRIBI_API || "http://127.0.0.1:8791";

export default defineConfig({
  root: here,
  publicDir: path.join(here, "public"),
  build: {
    outDir: path.join(here, "../dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.join(here, "index.html"),
        remote: path.join(here, "remote.html"),
        apartment: path.join(here, "apartment.html"),
      },
    },
  },
  server: {
    port: Number(process.env.INSCRIBI_PORT) || 5180,
    strictPort: true,
    proxy: {
      "/api": API,
      "/scans": API,
      "/catalog": API,
      "/rs-api": { target: API, rewrite: (p) => p.replace(/^\/rs-api/, "/api") },
    },
  },
  plugins: [
    {
      name: "inscribi-legacy-redirect",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && req.url.startsWith("/room3d.html")) {
            const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
            res.statusCode = 302;
            res.setHeader("Location", `/${qs}`);
            res.end();
            return;
          }
          next();
        });
      },
    },
  ],
});
