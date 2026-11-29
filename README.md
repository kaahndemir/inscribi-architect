# Inscribi Architect

**Real room. Real size. Real time.**

Inscribi Architect turns a LiDAR smartphone scan into a 1:1 walkable, 60 FPS 3D digital twin where shoppers clear or rearrange existing furniture with zero background voids, stage factory-dimension 3D products from **multiple furniture brands** side-by-side with live centimeter fit verification (`Fits / Tight fit / Too wide`) and zero-overlap collision physics, flip pre-computed `fal.ai` fabric finishes across all 4 flagship brands instantaneously at 60 FPS, test real-time Room & Light surfaces (floors, walls, 1:1 rugs, pleated glass-facade curtains, and simulated daylight), generate budget-locked zero-overlap multi-brand layouts with our **AI Design Advisor**, verify **80 cm doorway delivery fit**, compare live retailer prices across stores, and purchase directly from each brand's store.

Built for the **e2vc × fal.ai × Terminal Istanbul Generative Media Hackathon**, held at **Bilişim Vadisi** (**Dev Track**).

---

## Live Demo

- **3D Studio (English):** [`https://studio.inscribi.com/?lang=en`](https://studio.inscribi.com/?lang=en)
- **3D Studio with Event Layouts (`?presets=1`):** [`https://studio.inscribi.com/?lang=en&presets=1`](https://studio.inscribi.com/?lang=en&presets=1)
- **3D Studio with Optional Stage QR Remote (`?qr=1`):** [`https://studio.inscribi.com/?lang=en&qr=1`](https://studio.inscribi.com/?lang=en&qr=1)
- **Product Promo Site (English):** [`https://architect.inscribi.com/?lang=en`](https://architect.inscribi.com/?lang=en)
- **5-Minute Demo Video (YouTube Unlisted):** *Final cut link will be inserted here prior to Tally submission.*

---

## Why Inscribi Architect Exists (White-Glove Multi-Brand B2B Economics)

Furniture retailers spend `$50–$200` per SKU and wait weeks for manual 3D catalog production—leaving online shoppers guessing from flat studio photos and driving costly "it didn't fit" returns.

Inscribi Architect uses **white-glove per-SKU onboarding** powered by **`fal.ai`** (`blackforestlabs/flux-3/edit-image` + `speridlabs/idol/max`) paired with zero-cost real-time WebGL2 staging:

| Stage | Technology | Measured Cost | Latency |
|---|---|---:|---:|
| Brand SKU 2D photo → 1:1 3D PBR `.glb` | `speridlabs/idol/max` (`enable_pbr: true`, 30K tris) | **`$0.30` / SKU** | `62–292 s` (one-time) |
| Studio isolation or fabric/color variant | `blackforestlabs/flux-3/edit-image` + `speridlabs/idol/max` | **`$0.348` / variant** | One-time (60 FPS runtime) |
| Room capture (13 walls, 35 objects, 250 posed photos) | Custom `RoomScan 0.2` LiDAR smartphone app (`>=0.40 m / >=16°` keyframes) | **`$0.00`** | `225 s` (~3.7 min walk) |
| Venue seating & planters 3D extraction | `blackforestlabs/flux-3/edit-image` + `speridlabs/idol/max` | **`$0.696`** (31 chairs + 5 planters) | One-time per venue |
| 1:1 Architectural twin, unlimited swaps, surfaces & daylight | Pure Three.js + WebGL2 GTAO (zero Blender) | **`$0.00` / swap** | **`60 FPS`** |
| AI Design Advisor curation + SAT OBB placement | `DeepSeek-V4.1-Flash` (with zero-key deterministic fallback) | **`<$0.001` / request** | Cached `<10 ms` / live `~2 s` |

Onboarding a **1,000-SKU retail catalog costs `$300` once** (`$0.30 × 1,000`). Selling **one single extra sofa** or preventing **one fit return** pays back onboarding hundreds of products.

---

## Quick Start

Requires **Node.js 20+**. **No API keys are required** to run the included **Bilişim Vadisi Main Stage** 1:1 twin, 35-SKU multi-brand catalog, 4-brand 60 FPS fabric swatches, Room & Light studio, Doorway Fit checker, and AI Design Advisor (automatically runs our zero-key deterministic fallback when `PRIMALABS_API_KEY` is unset; `FAL_KEY` is only needed when onboarding new SKUs or running live `fal.ai` extraction via CLI).

```bash
git clone https://github.com/kaahndemir/inscribi-architect.git
cd inscribi-architect
npm install
npm run dev
```

Open **`http://localhost:5180/?lang=en`** (or `http://localhost:5180/` for automatic TR/EN device locale detection) in Chrome, Safari, or Edge.

### Production Build (Single-Server Mode)

```bash
npm run build
npm start
# Serves built client + scan/catalog/surface assets + AI Advisor + SSE on http://localhost:8791
```

---

## V4.2 Studio Features

- **Bilişim Vadisi Main Stage 1:1 Twin (`21.1 × 15.6 m · 187.3 m²`):** Modular pure-Three.js architectural zones (`zone_shell.js`, `zone_bleachers.js`, `zone_stage_props.js`) recreating the 5-tier illuminated wooden amphitheater bleachers (`62` cushions), `go BİLİŞİM VADİSİ` acoustic backdrop, glass curtain facade, hackathon roll-up banners, `31` movable audience chairs, and `5` planters at **60 FPS** with real-time WebGL2 GTAO ambient occlusion.
- **Multi-Brand 1:1 Catalog & 4-Brand `60 FPS` Fabric Swatches (`35` Verified SKUs across `4` Retailers):** Browse **35 real products** across **Mudo (9)**, **Vivense (9)**, **Tepe Home (9)**, and **Kelebek (8)** spanning **7 categories** (`Sofa`, `Armchair`, `Table`, `Coffee Table`, `Chair`, `Storage`, `Lighting`) and **4 interior styles** (`Modern`, `Minimal`, `Lounge`, `Warm Wood`)—every SKU normalized to exact factory centimeters (`0.00 cm` scale error), 3/4 PBR visually audited (`35/35` pass), and linked to live HTTP 200 store pages (`₺2,399 – ₺229,990`). Flagship pieces from **all 4 brands** include 3-swatch pre-computed `fal.ai` 3D PBR fabric variants that swap instantaneously in-place at `60 FPS` with full `Ctrl/Cmd+Z` Undo support:
  - **Mudo March Velvet Sofa:** `Terracotta Velvet`, `Forest Green Velvet`, `Warm Linen Beige`
  - **Kelebek Tune Lounge Armchair:** `Burnt Orange Weave`, `Sage Olive Boucle`, `Warm Cognac Velvet`
  - **Vivense Masse L-Shaped Corner Sofa:** `Cream Woven`, `Warm Camel Linen`, `Deep Forest Velvet`
  - **Tepe Home Edmond 3-Seater Sofa:** `Ivory Linen`, `Terracotta Boucle`, `Slate Charcoal Linen`
- **Room & Light (`surfaces.js` + `daylight.js`):** One compact top-right popover (`Room & Light`) with two tabs while keeping the default room 100% faithful to real scan photos on initial load:
  - **Surfaces:** Instant `<1 ms` PBR swaps for **floors** (`Original`, `Oak Herringbone`, `Travertine`, `Ceramic Tile`, `Micro Cement`), **interior walls** (`Original`, `Wood Slat`, `Limestone Tile`, `Terracotta Mineral`, `Warm Plaster`), a **1:1 metric beveled rug** (`Off`, `Warm Wool`, `Terracotta Kilim`, `Charcoal Weave` with zero z-fighting), and **pleated glass-facade curtains** on `W04`/`W05` (`Off`, `Sheer Linen`, `Terracotta Velvet`, `Oatmeal Acoustic`) with a real-time `0–100%` closure slider and one-click Reset.
  - **Simulated Daylight (OFF by default):** Physical Istanbul (`41.01° N`) solar elevation and azimuth calculator across seasons (`Summer`, `Equinox`, `Winter`) and hours (`06:00–20:00`), driving directional sunlight, Kelvin color temperature (`2400K–5700K`), soft shadows, sunlit floor patch, and a real-time stage-wall (`W00`) glare indicator (`low | medium | high`) with an explicit simulated-compass disclaimer.
- **AI Design Advisor (`server/advisor.mjs` + `#btnAiDesigner`):** Step-by-step warm-paper popover (`Use`, `Style`, `Budget ₺30k–₺350k`, `Brands`, optional note) calling `POST /api/advisor/recommend`. Powered by **`DeepSeek-V4.1-Flash-1017`** (strictly server-side `PRIMALABS_API_KEY`, per-IP rate limits, `$1.00/day` spend cap, SHA-256 response cache, 12 s timeout) with an automatic **zero-key deterministic fallback** so anonymous clones work seamlessly. Uses a stage-wall-aligned `(u, v)` local coordinate frame + relational seating macros (`conversation_cluster`, `lounge_zone`, `keynote_panel`, `dining_networking`, `compact_studio`) + deterministic `roomPhysics.js` 2D SAT OBB solving so every recommended room has **0 hallucinated SKUs**, **100% budget compliance**, **0 furniture overlaps**, **0 backwards-facing chairs**, and full `Ctrl/Cmd+Z` Undo rollback.
- **Passive Doorway Delivery Fit Check (`doorwayFit.js` inside `Your Room Summary`):** Zero extra toolbar buttons—automatically evaluates every placed piece's narrowest passing horizontal dimension against both the **real LiDAR-scanned venue doors** (`room.doors`) AND **standard Turkish home/apartment doors (`80 cm` interior / `87 cm` entrance)**, flagging pieces like a 90–100 cm deep sofa that fit inside the room yet won't clear an 80 cm interior apartment door without disassembly.
- **43 Movable Venue Assets, 2D SAT OBB Physics & Visible 3D Rotation Ring (`roomPhysics.js`):** Every placed product and all `43` scanned venue objects obey exact 2D SAT OBB collision and 16-vertex floor polygon containment on drag and rotation (with collision-safe rollback), live centimeter clearance guides, and a visible IKEA-style 3D curved floor-plane rotation ring (`Shift+Drag` and `-15° / +15° / +90°` also supported).
- **Akakçe-Style `Your Room Summary`:** Aggregates **`Est. Room Total`**, **`Compare by Store`** retailer subtotals, room clearance + **Doorway Delivery Fit** badges, one-click **`Save Plan (PNG)`** architectural export, **`Copy Shopping & Fit List`**, and direct **`Buy at <Brand> ↗`** store links.
- **Walk / Orbit / 1:1 Plan / Matched-Camera Compare Wipe & Undo:** Seamless `Orbit -> Walk` continuity with `WASD` + smooth scroll/trackpad movement, item-focused `Orbit`, orthographic `1:1 PLAN` (with metric scale bar and two-finger mobile pinch-zoom), 30-step **`Ctrl/Cmd+Z` Undo**, and pixel-accurate **Matched-Camera Split Wipe** against real posed smartphone photos (`f176`, `f038`, `f135`, `f189`, `f220`).
- **Locale-Aware TR / EN Interface, Redesigned Event Layouts & Optional Stage QR Remote:** Automatic device locale detection (`?lang=en` / `?lang=tr` override + compact `TR | EN` switcher). Consumer mode keeps a clean static room label (`Bilişim Vadisi Main Stage`); append `?presets=1` (or press `Shift+P`) to switch 5 distinct 1:1 layouts (`Scanned`, `VIP Lounge`, `Keynote Panel`, a redesigned cocktail/bistro **`Networking`** layout with dedicated camera framing, and `Empty Hall`). The Express SSE **Live Audience QR 2D → 3D Stage Remote** (`/remote.html`, `/api/live/*`, `?host=1` host-only reset guard) stays cleanly tucked behind **`?qr=1`** (or `Shift+Q`) so the default studio topbar stays uncluttered.
- **Collapsible `Models & Render Pipeline` Drawer:** Closed by default for 10-second consumer clarity; opens on demand to inspect the 7-model race, `fal Workflow`, unit economics, and 3DGS elimination evidence.

---

## Generative Media Engineering (Criterion #3 Proof)

Before committing to our architecture, we audited **1,415 live `fal.ai` endpoints** and ran controlled head-to-head benchmarks on real furniture product photography and real LiDAR room captures.

### 1. 7-Model Image-to-3D Furniture Race (Identical Mudo March Sofa Photo)

| Model (`fal.ai`) | Measured Cost | Latency | Geometry & PBR Quality | Verdict |
|---|---:|---:|---|---|
| **`speridlabs/idol/max`** (`image_type: "real"`, `enable_pbr: true`) | **`$0.30`** | **`92.2 s`** | `6.06 MB` / `30,000` tris, exact velvet hue & leg geometry | **SELECTED** |
| `tripo3d/h3.1` | `$0.60` | `123.9 s` | `8.99 MB` / `73K` tris, `2×` cost, ~45° baked yaw offset | Eliminated |
| `fal-ai/hunyuan-3d/v3.1/pro` | `$0.525` | `182.5 s` | `45.08 MB` / `499K` tris, too heavy for web browsers | Eliminated |
| `hunyuan-3d/v3.6` | `$1.40` | `402.7 s` | `15.71 MB` / `78K` tris, `4.7×` cost & `4.4×` slower | Eliminated |
| `fal-ai/hyper3d/rodin/v2.5` | `$0.40` | `133.1 s` | `7.64 MB` / `50K` tris, pastel salmon color washout | Eliminated |
| `meshy/t2.5` | `$0.60` | `310.2 s` | `5.50 MB` / `31K` tris, `5+ min` & dark cushion collapse | Eliminated |
| `fal-ai/trellis-2` | `$0.30` | `79.3 s` | `3.16 MB` / `75K` tris, muddy burgundy color shift | Eliminated |

### 2. Declarative `fal Workflow` (`workflows/inscribi-sku-to-3d.fal.json`)

Our production SKU & 4-brand fabric-variant pipeline is defined declaratively in [`workflows/inscribi-sku-to-3d.fal.json`](workflows/inscribi-sku-to-3d.fal.json):

```text
2D Product Photo + Prompt
        │
        ▼
[Node 1] blackforestlabs/flux-3/edit-image  ($0.048 · studio isolation or fabric recolor)
        │
        ▼
[Node 2] speridlabs/idol/max                ($0.300 · 30K-triangle PBR GLB mesh)
        │
        ▼
Pure-Python GLB Canonicalizer               ($0.000 · floor-grounded, +Z-forward, 0.00 cm metric fit)
        │
        ▼
Total: $0.348 / variant (one-time)  →  $0.00 / shopper swap at 60 FPS
```

### 3. Why We Eliminated `Brush 3DGS`, World Labs `Marble`, `vggt-1b`, and `Photoreal Preview`

- **Local Gaussian Splatting (`Brush v0.3.0`):** `0/1,415` cloud endpoints on `fal.ai`, `7m 57s` local Apple Silicon training, leaves a **`2.3 × 0.8 m` black void** whenever existing room furniture is cropped out, and degrades into `1.7 m` needle floaters off the capture path.
- **World Labs `Marble` / `vggt-1b`:** Hallucinates walls and proportions or introduces `0.27–0.44 m` metric depth drift, breaking 1:1 centimeter fit guarantees.
- **`Photoreal Preview` (`70–85 s` cloud render wait):** Removed completely so shoppers experience **100% real-time `60 FPS`** staging with zero dead waiting screens.

---

## White-Glove SKU Onboarding CLI

Convert any 2D product photo plus factory dimensions (`W×D×H` cm) into a floor-grounded, `+Z`-forward, `0.00 cm`-accurate `.glb` and register it in `data/catalog/catalog.json` (zero Blender required):

```bash
export FAL_KEY="your-fal-key"
npm run onboard-sku -- \
  --id tepehome_carmen_table \
  --name "Carmen Stone-Top Dining Table (180×108)" \
  --brand "Tepe Home" \
  --category table \
  --dims 180x108x75 \
  --price 33100 \
  --style "Modern" \
  --style-tags "Modern,Minimal" \
  --image ./product_photo.jpg \
  --url "https://www.tepehome.com.tr/carmen-sabit-yemek-masasi-p-1009324" \
  --isolate
```

Verified production CLI run example: **Tepe Home Carmen Table** completed in **`62.7 s`** for **`$0.30`** (`speridlabs/idol/max`, `requestId: 01a223a8-f1e9-7f42-ad67-4cc2e6a60a5e`).

**Secret Hygiene:** `FAL_KEY` and `PRIMALABS_API_KEY` are read strictly server/CLI-side from environment variables (or macOS Keychain for local CLI runs) and are never bundled into `client/` or any `VITE_*` variable.

---

## 5-Agent Automatic 1:1 3D Room Generator POC (`npm run build-room`)

To demonstrate scalability beyond a single venue, [`tools/auto_room_pipeline.mjs`](tools/auto_room_pipeline.mjs) orchestrates **5 modular specialist agents** with structured JSON handoffs, elevation-aware grounding, and crash-safe request logging to turn **any** raw `RoomScan` LiDAR capture (`room.json` + `meta.json` + `frames/*.jpg`) into a complete Three.js zone bundle:

1. **`shell-agent`** — Extracts metric walls, floor polygon, and ceiling height from `room.json` and emits procedural Three.js `zone_shell.js`.
2. **`openings-agent`** — Parses detected doors, windows, and architectural openings into framed portal meshes (`zone_openings.js`).
3. **`photo-projector-agent`** — Matches posed `frames/*.jpg` to walls via 3D camera-pose dot products and computes wall-reference surface telemetry.
4. **`furniture-extractor-agent`** — Clusters detected RoomPlan objects by category and metric dimensions into canonical archetypes (`zone_furniture.js`) with **elevation-aware grounding** (wall-mounted storage/cabinets with `rawFloorLift > 0.40 m` preserve their elevated height while floor-standing seating/tables snap flush to `floorY`). In `--dry-run` mode (`$0.00`) emits exact metric placeholders + a planned `fal.ai` cost manifest; in `--live-fal` mode calls `server/fal.mjs` (`game_glb?.url || model_glb?.url || model_mesh?.url` extraction), immediately persists every `requestId` to `submitted_requests.jsonl` via `onSubmit` for `$0` crash recovery, and canonicalizes via `tools/hall_canonicalize_glb.py`.
5. **`collision-validator-agent`** — Validates floor polygon containment, zero wall penetration, and 2D SAT OBB object clearances, emitting `pipeline_report.json`.

### Run the POC at `$0.00` on the Included Second LiDAR Scan

```bash
node tools/auto_room_pipeline.mjs --scan scan_20261128T184103Z --dry-run
# Or via npm script:
npm run build-room -- --scan scan_20261128T184103Z --dry-run
```

Outputs validated ES modules (`zone_shell.js`, `zone_openings.js`, `zone_furniture.js`) and `pipeline_report.json` under `/tmp/inscribi_poc_scan_20261128T184103Z` by default (customizable via `--out <dir>`) without modifying `client/`.

---

## Repository Structure

```text
inscribi-architect/
├── client/                  # Vite + Three.js 60 FPS studio UI & optional ?qr=1 2D remote
│   ├── index.html           # Warm Architectural Paper UI, Room & Light, AI Designer, Summary + Doorway Fit
│   ├── remote.html          # Optional (?qr=1) smartphone 2D floor-plan remote (SSE drag, rotate, fabrics)
│   ├── public/
│   │   ├── evidence/        # 7-model race & 3DGS elimination visual proof
│   │   └── surfaces/        # Web-optimized PBR floor, wall, rug & curtain textures
│   └── src/
│       ├── room3d.js        # WebGL2 + GTAO engine, 3D rotation handle, Compare Wipe, 60 FPS swatches
│       ├── i18n.js          # Full TR/EN bilingual translation tables
│       ├── scene/           # RoomPlan loader, roomPhysics.js (2D SAT OBB), surfaces.js, daylight.js, doorwayFit.js
│       └── zones/           # Pure-Three.js architectural zones (shell, bleachers, stage props)
├── server/                  # Express server (AI Design Advisor advisor.mjs, LiDAR receiver, SSE hub, fal.mjs)
├── site/                    # Product landing page (TR/EN, Warm Architectural Paper, 4-brand 3D catalog)
├── tools/                   # White-glove onboard_sku.mjs, 5-agent auto_room_pipeline.mjs, GLB canonicalizer
├── workflows/               # Declarative fal.ai workflow graph (inscribi-sku-to-3d.fal.json)
├── ios/RoomScan/            # Native SwiftUI LiDAR smartphone capture app (motion-angle keyframe sampler)
└── data/                    # Verified Bilişim Vadisi Main Stage 1:1 scan, second POC scan & 35-SKU catalog
```

---

## Disclaimer & Team

- The included **35-SKU** multi-brand demo catalog uses publicly available **Mudo (9)**, **Vivense (9)**, **Tepe Home (9)**, and **Kelebek (8)** product dimensions, photos, and live verified store prices strictly to prove 1:1 multi-retailer metric accuracy and price comparison; Inscribi Architect is not affiliated with any of these brands.
- **Team Inscribi Architect:** Kaan Demir & Yakup Gündüz · **License:** MIT.
