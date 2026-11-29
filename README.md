# Inscribi Architect

**Real room. Real size. Real time.**

Inscribi Architect turns a single LiDAR smartphone scan into a 1:1 walkable, 60 FPS 3D digital twin and multi-brand furniture storefront. Shoppers browse 35 factory-dimension 3D products across four furniture retailers, drop them into their real scanned space with live centimeter fit verification (`Fits / Tight fit / Too wide`) and zero-overlap collision physics, flip pre-computed `fal.ai` fabric finishes across all four flagship brands instantaneously at 60 FPS, test real-time floors/walls/rugs/curtains and simulated daylight, generate budget-locked multi-brand layouts with our **AI Design Advisor**, verify **80 cm doorway delivery fit**, inspect clickable 3D showroom price tags, and buy directly from each brand's store with zero commission friction.

Built for the **e2vc × fal.ai × Terminal Istanbul Generative Media Hackathon** — Vadistanbul, Istanbul (Terminal Istanbul / Bilişim Vadisi Main Stage · **Dev Track**).

![Inscribi Architect — 1:1 Bilişim Vadisi Main Stage 3D Studio with Live Centimeter Rulers, 60 FPS Fabric Swatches, and 3D Rotation Handle](site/assets/v4_vip_lounge.jpg)

---

## Live Demo

| Experience | Live URL (English) | What You Can Try Right Now |
|---|---|---|
| **Multi-Brand Storefront & 3D Studio (V4.4)** | [`https://studio.inscribi.com/?lang=en`](https://studio.inscribi.com/?lang=en) | Full-screen 4-brand storefront (`35` live-priced SKUs), `Try in 3D Room`, `Buy at Store ↗`, `My Rooms` switcher & `RoomScan 0.2` modal |
| **187.3 m² Bilişim Vadisi Main Stage (Direct 3D)** | [`https://studio.inscribi.com/?lang=en&room=1`](https://studio.inscribi.com/?lang=en&room=1) | Jump straight into our 1:1 LiDAR-scanned venue twin with 43 movable objects, 3D price tags, `Room & Light`, and `AI Designer` |
| **32 m² Sunny Home Living Room (Direct 3D)** | [`https://studio.inscribi.com/apartment.html?lang=en`](https://studio.inscribi.com/apartment.html?lang=en) | Live residential living room staged with `8` multi-brand SKUs (`₺403,014` live cart), 3D price tags, 60 FPS swatches & `Shop Room` |
| **Product Promo Site & 3D Catalog** | [`https://architect.inscribi.com/?lang=en`](https://architect.inscribi.com/?lang=en) | Brand story, interactive `<model-viewer>` 3D cards with 4-brand fabric swatches, and one-click direct launch into the studio |
| **Event Layouts & Optional Stage Remote** | [`?presets=1`](https://studio.inscribi.com/?lang=en&presets=1) · [`?qr=1`](https://studio.inscribi.com/?lang=en&qr=1) | Switch 5 distinct 1:1 stage layouts or pair phones via Express SSE 2D → 3D live remote |

*The recorded walkthrough presentation has been submitted via the official hackathon Tally portal; every feature shown in the video runs live at the links above with zero login required.*

---

## Business Model, Unit Economics & `fal.ai` Compute Flywheel

### The Problem
Online furniture is still bought from flat studio photographs. Shoppers cannot tell if a `285 cm` corner sofa truly fits their wall, whether a `97 cm`-deep frame clears an `80 cm` apartment doorway, or how pieces from different brands look together in real daylight—driving costly fit returns—while retailers pay **`$50–$200` per SKU** and wait weeks for manual 3D modeling.

### Pure B2B SaaS Revenue Model (`0%` Commission, Zero Attribution Friction)
Shoppers use our multi-brand storefront and 3D room studio for free and click straight through to each retailer's own checkout (`Buy at <Brand> ↗`). Instead of fighting retailers over affiliate attribution or sales commissions, Inscribi Architect monetizes through **pure B2B SaaS + white-glove onboarding**:

| Revenue Stream | Pricing | Why Retailers Buy & Margin Profile |
|---|---|---|
| **White-Glove 3D Catalog Onboarding** | **`$2 / SKU`** (one-time) | Replaces `$50–$200/SKU` manual 3D studios; a `2,000`-SKU catalog generates **`$4,000` upfront** and covers `fal.ai` COGS (**~4×** upfront). |
| **Embedded "Try in Your Room" B2B SaaS** | **`$1,500 / month`** (`$18,000 ARR / brand`) | Embeds the 60 FPS 3D room & swatch studio on the brand's own product pages plus multi-brand discovery placement; **`0%` commission**. |
| **Scale Target (`150` Furniture Brands)** | **`$2.7M ARR`** | **`95%+` gross margin** — every shopper furniture swap, fabric change, and surface preview runs locally in WebGL2 at **`$0.00` marginal cost**. |

### Why This Scales Into a Massive `fal.ai` Compute Flywheel
Because furniture catalogs have multiple upholstery finishes and rotate every season, generative media demand compounds rather than stopping at a one-time catalog upload:

```text
fal.ai Compute Volume = Brands × SKUs × Fabric Variants + 25% Annual Seasonal Refresh
```

| Scale Milestone | 3D Asset & Variant Volume | `fal.ai` Compute Demand |
|---|---|---|
| **1 Retail Brand** (avg. `800` SKUs × `4` finishes/views) | **`3,200+`** `fal.ai` workflow runs | `~$1,020+` initial + seasonal refresh |
| **150 Brands** (`$2.7M ARR` milestone) | **`480,000+` initial** + **`120,000 / year`** recurring | **`$153,000+` initial** + **`$38,000 / yr`** recurring |
| **Global Scale (`1,000+` Retailers)** | **`3.2M+` 3D PBR assets** | **`$1M+` in `fal.ai` generative compute** |

### Measured Pipeline Cost & Latency (Live Telemetry)

| Stage | Technology | Measured Cost | Latency |
|---|---|---:|---:|
| Brand SKU 2D photo → 1:1 3D PBR `.glb` | `speridlabs/idol/max` (`enable_pbr: true`, 30K tris) | **`$0.30` / SKU** | `62–292 s` (one-time) |
| Studio isolation or fabric/color variant | `blackforestlabs/flux-3/edit-image` + `speridlabs/idol/max` | **`$0.348` / variant** | One-time (60 FPS runtime) |
| Room capture (13 walls, 35 objects, 250 posed photos) | Custom `RoomScan 0.2` LiDAR smartphone app (`>=0.40 m / >=16°` keyframes) | **`$0.00`** | `225 s` (~3.7 min walk) |
| Venue seating & planters 3D extraction | `blackforestlabs/flux-3/edit-image` + `speridlabs/idol/max` | **`$0.696`** (31 chairs + 5 planters) | One-time per venue |
| 1:1 Architectural twin, unlimited swaps, surfaces & daylight | Pure Three.js + WebGL2 GTAO (zero Blender) | **`$0.00` / swap** | **`60 FPS`** |
| AI Design Advisor curation + SAT OBB placement | `DeepSeek-V4.1-Flash` (with zero-key deterministic fallback) | **`<$0.001` / request** | Cached `<10 ms` / live `~2 s` |

---

## Quick Start (Zero API Keys Required)

Requires **Node.js 20+**. **No API keys are required** to run the full V4.4 storefront, **Bilişim Vadisi Main Stage** 1:1 twin, **32 m² Sunny Home Living Room**, 35-SKU multi-brand catalog, 4-brand 60 FPS fabric swatches, `Room & Light`, Doorway Delivery Fit checker, and `AI Design Advisor` (automatically runs our zero-key deterministic fallback when `PRIMALABS_API_KEY` is unset; `FAL_KEY` is only needed when onboarding new SKUs or running live `fal.ai` extraction via CLI).

```bash
git clone https://github.com/kaahndemir/inscribi-architect.git
cd inscribi-architect
npm install
npm run dev
```

Open **`http://localhost:5180/?lang=en`** (storefront entry), **`http://localhost:5180/?lang=en&room=1`** (direct 3D stage), or **`http://localhost:5180/apartment.html?lang=en`** (32 m² home living room) in Chrome, Safari, or Edge.

### Production Build (Single-Server Mode)

```bash
npm run build
npm start
# Serves built client + /apartment.html + scan/catalog/surface assets + AI Advisor + SSE on http://localhost:8791
```

---

## V4.4 Product Capabilities (Live & Verified)

- **Multi-Brand Commerce Storefront (`#shopHome`) & `My Rooms` Switcher (`shopHome.js`):** Default entry presents a clean consumer shopping storefront with 3 room cards (`Bilişim Vadisi Main Stage 1:1 LiDAR`, `32 m² Sunny Home Living Room`, and `Scan Your Own Room` iOS LiDAR / `RoomScan 0.2` modal), official brand logos (`Mudo 9 · Vivense 9 · Tepe Home 9 · Kelebek 8`), live TRY prices (`₺2,399 – ₺229,990`), 60 FPS fabric swatches, and dual CTAs (**`Try in 3D Room`** + **`Buy at Store ↗`**). Deep links (`?room=1`, `?preset=`, `?swap=`, `?item=`, `?cam=`) jump straight into 3D.
- **Clickable 3D Showroom Price Tags & `Shop Room` Cart:** Placed furniture floats IKEA-style 3D showroom tags with the brand logo, live TRY price, and direct `↗` store checkout link (toggleable via `Tags` in the bottom dock). **`Shop Room`** aggregates **`Est. Room Total`**, **`Compare by Store`** subtotals, room clearance + **Doorway Delivery Fit** badges, 1-click **`Save Plan (PNG)`**, **`Copy Shopping & Fit List`**, and direct **`Buy at <Brand> ↗`** links (`35/35` live HTTP 200 store pages).
- **Two Live 60 FPS 3D Spaces (`187.3 m²` Main Stage + `32 m²` Home Living Room):**
  - **Bilişim Vadisi Main Stage (`21.1 × 15.6 m`):** Modular pure-Three.js architectural zones (`zone_shell.js`, `zone_bleachers.js`, `zone_stage_props.js`) with 5-tier illuminated bleachers (`62` cushions), glass curtain facade, `43` movable scanned venue objects, and WebGL2 GTAO ambient occlusion.
  - **32 m² Sunny Home Living Room (`/apartment.html`):** Live residential showcase staged with `8` verified multi-brand products (`₺403,014` live cart total), clickable 3D price tags, 60 FPS fabric swaps, `Room & Light`, `My Rooms`, and `Shop Room`.
- **4-Brand `60 FPS` Fabric Swatches (`35` Verified SKUs · `12` Pre-Computed Variants):** Every SKU is normalized to exact factory centimeters (`0.00 cm` scale error) and 3/4 PBR visually audited (`35/35` pass). Flagships from **all 4 brands** swap upholstery in-place at `60 FPS` with full `Ctrl/Cmd+Z` Undo:
  - **Mudo March Velvet Sofa:** `Terracotta Velvet`, `Forest Green Velvet`, `Warm Linen Beige`
  - **Kelebek Tune Lounge Armchair:** `Burnt Orange Weave`, `Sage Olive Boucle`, `Warm Cognac Velvet`
  - **Vivense Masse L-Shaped Corner Sofa:** `Cream Woven`, `Warm Camel Linen`, `Deep Forest Velvet`
  - **Tepe Home Edmond 3-Seater Sofa:** `Ivory Linen`, `Terracotta Boucle`, `Slate Charcoal Linen`
- **`Room & Light` (`surfaces.js` + `daylight.js`):** Single compact top-right popover preserving 100% scan fidelity on load: `<1 ms` PBR swaps for **floors** (`5`), **walls** (`5`), **1:1 beveled rugs** (`3`), and **pleated glass-facade curtains** (`0–100%` closure slider), plus physical **Istanbul (`41.01° N`) solar elevation, Kelvin (`2400K–5700K`), and glare study** (OFF by default with explicit simulated-compass note).
- **`AI Design Advisor` (`server/advisor.mjs` + `#btnAiDesigner`):** Step-by-step warm-paper popover (`Use`, `Style`, `Budget ₺30k–₺350k`, `Brands`, optional note) calling `POST /api/advisor/recommend`. Powered by **`DeepSeek-V4.1-Flash`** (server-side `PRIMALABS_API_KEY`, per-IP rate limits, `$1.00/day` cap, SHA-256 cache) with an automatic **zero-key deterministic fallback**. Compiles relational seating macros in a stage-wall-aligned `(u, v)` frame solved through deterministic 2D SAT OBB physics for **0 hallucinated SKUs**, **100% budget compliance**, **0 overlaps**, **0 backwards-facing chairs**, and full `Ctrl/Cmd+Z` rollback.
- **Passive `80 cm` Doorway Delivery Fit Check (`doorwayFit.js`):** Zero extra toolbar clutter—evaluates every placed piece's narrowest horizontal dimension inside `Shop Room` against both **real LiDAR-scanned venue doors (`209 cm`)** and **standard home/apartment doors (`80 cm` interior / `87 cm` entrance)**.
- **Mobile Multi-Touch Walk Joystick, 3D Rotation Ring, `1:1 PLAN`, Compare Wipe & Full TR/EN Localization:** Minecraft-style mobile Walk joystick (collision-free with selection dock), visible IKEA-style 3D floor rotation ring with 2D SAT OBB collision rollback, smooth `Orbit -> Walk`, orthographic `1:1 PLAN` with mobile pinch-zoom, 30-step `Ctrl/Cmd+Z` Undo, pixel-accurate **Matched-Camera Split Wipe** against real posed smartphone photos (`f176`, `f038`, `f135`, `f189`, `f220`), unified custom dropdowns, full TR/EN localization (`35/35` products + `49` scene objects), optional `?presets=1` event layouts, optional `?qr=1` live SSE remote, and a collapsible **`Models & Render Pipeline`** drawer (closed by default for 10-second consumer clarity).

![AI Design Advisor, Room & Light Surfaces, and Istanbul Solar Glare Study](site/assets/v4_ai_surfaces.jpg)

---

## Generative Media Engineering (Criterion #3 Proof)

Before writing our final pipeline, we audited **1,415 live `fal.ai` endpoints** and ran controlled head-to-head benchmarks on identical real furniture photography and real LiDAR room captures.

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

![7-Way Image-to-3D Furniture Benchmark on Identical Mudo March Sofa Photo](client/public/evidence/7way_mudo_race.jpg)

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

- **Local Gaussian Splatting (`Brush v0.3.0`):** `0/1,415` cloud endpoints on `fal.ai`, `7m 57s` local Apple Silicon training, leaves a **`2.3 × 0.8 m` pitch-black occlusion void** whenever existing furniture is pruned out, and breaks into `1.7 m` spiky needle floaters off the capture path.
- **World Labs `Marble` / `vggt-1b`:** Hallucinates walls and proportions or introduces `0.27–0.44 m` metric depth drift, breaking 1:1 centimeter fit guarantees.
- **`Photoreal Preview` (`70–85 s` cloud render wait):** Removed completely so shoppers experience **100% real-time `60 FPS`** staging with zero dead waiting screens.

![Why We Eliminated Local Gaussian Splatting (Brush 3DGS) and Hallucinated Splat Worlds](client/public/evidence/splat_eliminated.jpg)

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

To prove scalability beyond a single venue, [`tools/auto_room_pipeline.mjs`](tools/auto_room_pipeline.mjs) orchestrates **5 modular specialist agents** with structured JSON handoffs, elevation-aware grounding, and crash-safe request logging to turn **any** raw `RoomScan` LiDAR capture (`room.json` + `meta.json` + `frames/*.jpg`) into a complete Three.js zone bundle:

1. **`shell-agent`** — Extracts metric walls, floor polygon, and ceiling height from `room.json` and emits procedural Three.js `zone_shell.js`.
2. **`openings-agent`** — Parses detected doors, windows, and architectural openings into framed portal meshes (`zone_openings.js`).
3. **`photo-projector-agent`** — Matches posed `frames/*.jpg` to walls via 3D camera-pose dot products and computes wall-reference surface telemetry.
4. **`furniture-extractor-agent`** — Clusters detected RoomPlan objects by category and metric dimensions into canonical archetypes (`zone_furniture.js`) with **elevation-aware grounding** (wall-mounted storage/cabinets with `rawFloorLift > 0.40 m` preserve their elevated height while floor-standing pieces snap flush to `floorY`). In `--dry-run` mode (`$0.00`) emits exact metric placeholders + a planned `fal.ai` cost manifest; in `--live-fal` mode calls `server/fal.mjs`, immediately persists every `requestId` to `submitted_requests.jsonl` via `onSubmit` for `$0` crash recovery, and canonicalizes via `tools/hall_canonicalize_glb.py`.
5. **`collision-validator-agent`** — Validates floor polygon containment, zero wall penetration, and 2D SAT OBB object clearances, emitting `pipeline_report.json`.

### Run the POC at `$0.00` on the Included Second LiDAR Scan (`41` Walls · `63` Objects)

```bash
npm run build-room -- --scan scan_20261128T184103Z --dry-run
```

Outputs validated ES modules (`zone_shell.js`, `zone_openings.js`, `zone_furniture.js`) and `pipeline_report.json` under `/tmp/inscribi_poc_scan_20261128T184103Z` by default without modifying `client/`.

---

## Repository Structure

```text
inscribi-architect/
├── client/                  # Vite + Three.js 60 FPS storefront, 3D rooms & optional ?qr=1 remote
│   ├── index.html           # Storefront home (#shopHome), Main Stage 3D Studio, 3D Price Tags, Room & Light, AI Designer, Shop Room
│   ├── apartment.html       # Live 32 m² Sunny Home Living Room (8 multi-brand SKUs, 3D tags, 60 FPS swatches, Shop Room)
│   ├── remote.html          # Optional (?qr=1) smartphone 2D floor-plan remote (SSE drag, rotate, fabrics)
│   ├── public/
│   │   ├── evidence/        # 7-model race & 3DGS elimination visual proof
│   │   ├── logos/           # Retailer & partner logos
│   │   └── surfaces/        # Web-optimized PBR floor, wall, rug & curtain textures
│   └── src/
│       ├── shopHome.js      # Full-screen multi-brand commerce storefront, My Rooms switcher & RoomScan modal
│       ├── room3d.js        # WebGL2 + GTAO engine, 3D price tags, 3D rotation handle, mobile joystick, Compare Wipe, 60 FPS swatches
│       ├── i18n.js          # Full TR/EN bilingual translation tables (35 SKUs + 49 venue objects)
│       ├── scene/           # RoomPlan loader, roomPhysics.js (2D SAT OBB), surfaces.js, daylight.js, doorwayFit.js
│       └── zones/           # Pure-Three.js architectural zones (shell, bleachers, stage props)
├── server/                  # Express server (AI Design Advisor advisor.mjs, LiDAR receiver, SSE hub, fal.mjs)
├── site/                    # Product landing page (TR/EN, Warm Architectural Paper, 4-brand 3D catalog, direct studio CTAs)
├── tools/                   # White-glove onboard_sku.mjs, 5-agent auto_room_pipeline.mjs, GLB canonicalizer
├── workflows/               # Declarative fal.ai workflow graph (inscribi-sku-to-3d.fal.json)
├── ios/RoomScan/            # Native SwiftUI LiDAR smartphone capture app (motion-angle keyframe sampler)
└── data/                    # Verified Bilişim Vadisi Main Stage 1:1 scan, second 41-wall POC scan & 35-SKU catalog
```

---

## Disclaimer & Team

- The included **35-SKU** multi-brand demo catalog uses publicly available **Mudo (9)**, **Vivense (9)**, **Tepe Home (9)**, and **Kelebek (8)** product dimensions, photos, and live verified store prices strictly to prove 1:1 multi-retailer metric accuracy and price comparison; Inscribi Architect is not affiliated with any of these brands.
- **Team Inscribi Architect:** Kaan Demir & Yakup Gündüz · **License:** MIT.
