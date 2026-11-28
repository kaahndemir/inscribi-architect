# Inscribi Architect

**Real room. Real size. Real time.**

Inscribi Architect turns a LiDAR smartphone scan into a 1:1 walkable, 60 FPS 3D digital twin where shoppers clear or rearrange existing furniture with zero background voids, stage factory-dimension 3D products from **multiple furniture brands** side-by-side with live centimeter fit verification (`Fits / Tight fit / Too wide`) and zero-overlap collision physics, flip pre-computed `fal.ai` fabric and finish variants instantaneously at 60 FPS, compare live retailer prices across stores, inspect a 1:1 orthographic floor plan, wipe pixel-for-pixel against real posed room photos, and purchase directly from each brand's store.

Built for the **e2vc × fal.ai × Terminal Istanbul Generative Media Hackathon**, held at **Bilişim Vadisi** (**Dev Track**).

---

## Live Demo

- **3D Studio (English):** [`https://studio.116.203.199.145.sslip.io/?lang=en`](https://studio.116.203.199.145.sslip.io/?lang=en)
- **3D Studio with Event Layouts (`?presets=1`):** [`https://studio.116.203.199.145.sslip.io/?lang=en&presets=1`](https://studio.116.203.199.145.sslip.io/?lang=en&presets=1)
- **Product Promo Site (English):** [`https://architect.116.203.199.145.sslip.io/?lang=en`](https://architect.116.203.199.145.sslip.io/?lang=en)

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
| 1:1 Architectural twin, unlimited swaps & 2D plan | Pure Three.js + WebGL2 GTAO (zero Blender) | **`$0.00` / swap** | **`60 FPS`** |

Onboarding a **1,000-SKU retail catalog costs `$300` once** (`$0.30 × 1,000`). Selling **one single extra sofa** or preventing **one fit return** pays back onboarding hundreds of products.

---

## Quick Start

Requires **Node.js 20+** (no API key required to explore the included **Bilişim Vadisi Main Stage** 1:1 twin and multi-brand demo catalog; `FAL_KEY` is only needed when onboarding new SKUs or running live `fal.ai` room asset extraction via CLI).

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
# Serves built client + scan/catalog data + Live QR SSE on http://localhost:8791
```

---

## V4.1 Studio Features

- **Bilişim Vadisi Main Stage 1:1 Twin (`21.1 × 15.6 m · 187.3 m²`):** Modular pure-Three.js architectural zones (`zone_shell.js`, `zone_bleachers.js`, `zone_stage_props.js`) recreating the 5-tier illuminated wooden amphitheater bleachers (`62` cushions), `go BİLİŞİM VADİSİ` acoustic backdrop, glass curtain facade, hackathon roll-up banners, `31` movable audience chairs, and `5` planters at **60 FPS** with real-time WebGL2 GTAO ambient occlusion.
- **43 Movable Existing Venue Assets + 2D SAT OBB Collision Physics (`roomPhysics.js`):** Every placed brand product and all `43` scanned venue objects obey exact 2D Separating Axis Theorem (SAT) oriented bounding-box collision and 16-vertex floor polygon boundary containment—preventing wall clipping and furniture overlaps on both drag and rotation (`Blocked by … — zero overlap enforced`), with live centimeter dimension and clearance guides.
- **Visible IKEA-Style 3D Rotation Handle:** Selecting any catalog item or movable venue object reveals an intuitive 3D curved floor-plane rotation ring directly around the piece for smooth pointer-angle rotation (with collision-safe rollback if obstructed), alongside `Shift+Drag` and `-15° / +15° / +90°` controls.
- **Multi-Brand 1:1 Catalog & Cross-Brand Price Comparison (`35` Verified SKUs across `4` Retailers):** Browse **35 real products** across **Mudo (9)**, **Vivense (9)**, **Tepe Home (9)**, and **Kelebek (8)** spanning **7 categories** (`Sofa`, `Armchair`, `Table`, `Coffee Table`, `Chair`, `Storage`, `Lighting`) and **4 interior styles** (`Modern`, `Minimal`, `Lounge`, `Warm Wood`)—every SKU normalized to exact factory centimeters (`0.00 cm` scale error), 3/4 PBR visually audited (`35/35` pass), and linked to live HTTP 200 store pages (`₺2,399 – ₺229,990`) with live price sorting (`Price ↑ / Price ↓`) and search. Placing the `285 × 230 cm` **Vivense Masse** corner sofa into the `230 × 105 cm` Stage Center Lounge Bay immediately triggers the red **`Too wide (+55 cm)`** alert.
- **Instant `60 FPS` Pre-Computed Fabric & Finish Swatches:** The flagship **Mudo March Velvet 3-Seater Sofa** includes pre-computed `fal.ai` 3D PBR upholstery variants (`Terracotta Velvet`, `Forest Green Velvet`, `Warm Linen Beige`) that swap instantaneously in-place at `60 FPS` with zero shopper wait.
- **Akakçe-Style `Your Room Summary`:** Aggregates **`Est. Room Total`**, **`Compare by Store`** retailer subtotals, per-item fit verification badges, one-click **`Save Plan (PNG)`** architectural export, **`Copy Shopping & Fit List`**, and direct **`Buy at <Brand> ↗`** links to each retailer's product page.
- **Walk / Orbit / 1:1 Plan / Matched-Camera Compare Wipe & Undo:** Switch seamlessly between eye-level `WASD` + smooth scroll/trackpad `Walk` (continuing seamlessly from `Orbit` position & heading inside the clamped floor polygon), item-focused `Orbit`, orthographic `1:1 PLAN` (with metric scale bar and two-finger mobile pinch-zoom), **`Ctrl/Cmd+Z` Undo** (30-step history for place/move/rotate/fabric/remove), and **Matched-Camera Split Wipe** aligned pixel-for-pixel to real posed smartphone photos (`f176`, `f038`, `f135`, `f189`, `f220`).
- **Locale-Aware TR / EN Interface + Optional Event Layouts:** Automatically detects browser/device locale (`?lang=en` / `?lang=tr` override + compact `TR | EN` switcher in studio and remote). Displays a clean static room label (`Bilişim Vadisi Main Stage`) in consumer mode; append `?presets=1` (or press `Shift+P`) to cycle 5 curated 1:1 stage layouts (`Scanned`, `VIP Lounge`, `Keynote Panel`, `Networking`, `Empty Hall`).
- **Live Audience QR 2D → 3D Stage Control (`/remote.html`):** Built on Express Server-Sent Events (`/api/live/*`). Scanning the **`Live QR`** code opens a lightweight 2D floor-plan remote on any smartphone where guests drag furniture, rotate angles (`-45° / +45°`), and flip fabrics—animating the 3D stage in real time. Host preset-reset controls remain hidden by default (`?host=1` only) so audience members cannot reset each other's edits.
- **Collapsible `Models & Render Pipeline` Drawer:** Closed by default for 10-second consumer clarity; opens on demand to inspect the 7-model race, `fal Workflow`, unit economics, and 3DGS elimination evidence.

---

## Generative Media Engineering (Criterion #3 Proof)

Before committing to our architecture, we audited **1,415 live `fal.ai` endpoints** and ran controlled head-to-head benchmarks on real furniture product photography and real LiDAR room captures.

### 1. 7-Model Image-to-3D Furniture Race (Identical Mudo March Sofa Photo)

| Model (`fal.ai`) | Measured Cost | Latency | Geometry & PBR Quality | Verdict |
|---|---:|---:|---|---|
| **`speridlabs/idol/max`** (`image_type: "real"`, `enable_pbr: true`) | **`$0.30`** | **`92.2 s`** | `30,000` tris, accurate velvet hue & leg geometry | **SELECTED** |
| `hunyuan-3d/v3.6` | `$1.40` | `403.0 s` | Good texture, `4.7×` cost & `4.4×` slower | Eliminated |
| `tripo3d/h3.1` | `$0.60` | `142.0 s` | `2×` cost, flatter fabric shading | Eliminated |
| `fal-ai/hyper3d/rodin/v2.5` | `$0.40` | `118.0 s` | Noticeable pastel color washout | Eliminated |
| `fal-ai/hunyuan-3d/v3.1/pro` | `$0.375` | `164.0 s` | Softer seam and leg geometry | Eliminated |
| `fal-ai/trellis-2` | `$0.30` | `84.0 s` | Muddy terracotta color shift | Eliminated |
| `meshy/t2.5` | `$0.80` | `310.0 s` | Timeout / generation instability | Eliminated |

### 2. Declarative `fal Workflow` (`workflows/inscribi-sku-to-3d.fal.json`)

Our production SKU & fabric-variant pipeline is defined declaratively in [`workflows/inscribi-sku-to-3d.fal.json`](workflows/inscribi-sku-to-3d.fal.json):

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

**Secret Hygiene:** `FAL_KEY` is read strictly server/CLI-side from `process.env.FAL_KEY` (or macOS Keychain service `fal`) and is never bundled into `client/` or any `VITE_*` variable.

---

## 5-Agent Automatic 1:1 3D Room Generator POC (`npm run build-room`)

To demonstrate scalability beyond a single venue, [`tools/auto_room_pipeline.mjs`](tools/auto_room_pipeline.mjs) orchestrates **5 modular specialist agents** with structured JSON handoffs and timing telemetry to turn **any** raw `RoomScan` LiDAR capture (`room.json` + `meta.json` + `frames/*.jpg`) into a complete Three.js zone bundle:

1. **`shell-agent`** — Extracts metric walls, floor polygon, and ceiling height from `room.json` and emits procedural Three.js `zone_shell.js`.
2. **`openings-agent`** — Parses detected doors, windows, and architectural openings into framed portal meshes (`zone_openings.js`).
3. **`photo-projector-agent`** — Matches posed `frames/*.jpg` to walls via 3D camera-pose dot products and computes wall-reference surface telemetry.
4. **`furniture-extractor-agent`** — Clusters detected RoomPlan objects by category and metric dimensions into canonical archetypes (`zone_furniture.js`). In `--dry-run` mode (`$0.00`) emits exact metric placeholders + a planned `fal.ai` (`flux-3/edit-image` + `speridlabs/idol/max`) cost manifest; in `--live-fal` mode calls `server/fal.mjs` + `tools/hall_canonicalize_glb.py`.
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
├── client/                  # Vite + Three.js 60 FPS studio UI & Live QR 2D remote
│   ├── index.html           # Warm Architectural Paper UI, TR/EN i18n, Your Room Summary, Models drawer
│   ├── remote.html          # Smartphone 2D floor-plan remote (SSE drag, rotate, fabric switches)
│   ├── public/evidence/     # 7-model race & 3DGS elimination visual proof
│   └── src/
│       ├── room3d.js        # WebGL2 + GTAO engine, 3D rotation handle, Compare Wipe, 60 FPS swatches
│       ├── scene/           # LiDAR RoomPlan loader & 2D SAT OBB roomPhysics.js engine
│       └── zones/           # Pure-Three.js architectural zones (shell, bleachers, stage props)
├── server/                  # Express server (LiDAR Wi-Fi receiver, Live QR SSE hub, fal.mjs client)
├── site/                    # Product landing page (TR/EN, Warm Architectural Paper)
├── tools/                   # White-glove onboard_sku.mjs, 5-agent auto_room_pipeline.mjs, GLB canonicalizer
├── workflows/               # Declarative fal.ai workflow graph (inscribi-sku-to-3d.fal.json)
├── ios/RoomScan/            # Native SwiftUI LiDAR smartphone capture app (motion-angle keyframe sampler)
└── data/                    # Verified Bilişim Vadisi Main Stage 1:1 scan, second POC scan & multi-brand catalog
```

---

## Disclaimer & Team

- The included **35-SKU** multi-brand demo catalog uses publicly available **Mudo (9)**, **Vivense (9)**, **Tepe Home (9)**, and **Kelebek (8)** product dimensions, photos, and live verified store prices strictly to prove 1:1 multi-retailer metric accuracy and price comparison; Inscribi Architect is not affiliated with any of these brands.
- **Team Inscribi Architect:** Kaan Demir & Yakup Gündüz · **License:** MIT.
