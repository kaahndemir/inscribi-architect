# Inscribi Architect · Promo Site

Static one-page product marketing site in Turkish and English (locale auto-detection: `?lang=en|tr` → `localStorage("inscribi-lang")` → browser locale → `tr` fallback; plus `TR | EN` switcher in the navbar). No build step, no server code.

```bash
cd site
python3 -m http.server 5191 --bind 127.0.0.1   # http://127.0.0.1:5191
```

Deploy: serve this folder as static files (e.g. Coolify static site at `https://architect.116.203.199.145.sslip.io/`). No `.glb` files are stored here; interactive `<model-viewer>` cards stream GLBs directly from the fal CDN.

## Page structure

1. **Hero + Try Free Bridge**: "Try every brand in your own room", brand strip (Mudo · Vivense · Tepe Home · Kelebek), primary **Try Free / Ücretsiz Dene** modal bridging to the pre-scanned Bilişim Vadisi Main Stage (`187.3 m² · 1:1`) live 3D studio (`https://studio.116.203.199.145.sslip.io/?lang=<lang>`).
2. **Two sides**: Shoppers (free, multi-brand 1:1 room try-on, live TRY price comparison, buy straight from each brand) and Furniture Brands (white-glove 1:1 3D onboarding from existing photos, direct store checkout, fewer returns).
3. **Shop every brand**: Your Room Summary with estimated room total, store subtotals, centimeter fit badges, and direct per-brand product links.
4. **How it works**: LiDAR smartphone scan → cross-brand price/style filtering & centimeter fit check → mobile 3D studio & Live QR 2D remote collaboration.
5. **Interactive 3D catalog**: Filterable by brand and category, sortable by live TRY store price, with 360° `<model-viewer>` inspection, instant fabric swatches, and direct store checkout links.
6. **For furniture brands & Roadmap**: White-glove B2B value proposition and 3-stage roadmap (Today: LiDAR scan + web-first 3D studio → Next: step-by-step AI design advisor → Then: unified iOS app & whole-home categories).

## Files

| File | Role |
|---|---|
| `index.html` | Product-first bilingual sections (`TR` + `EN`) and Try Free → Pre-Scanned Studio onboarding modal |
| `style.css` | Warm Architectural Paper design system (`#f6f3ee`, `#fffdf9`, `#b5532c`, Instrument Serif + Inter), responsive breakpoints |
| `main.js` | Locale-aware TR/EN switcher, studio bridge modal, brand/category filters, price sort, WebGL-safe pagination |
| `catalog-data.js` | Auto-synced catalog data (fal CDN GLBs, live TRY prices, dimensions, store links, fabric variants) |
| `assets/` | V4 Warm Architectural Paper screenshots and brand/organizer logos |

Products from Mudo, Vivense, Tepe Home, and Kelebek are shown as a demo catalog built from public product photos and live store prices. Not affiliated with these brands; logos belong to their respective owners.
