// Inscribi Architect — Full-Screen Multi-Brand Furniture Storefront (#shopHome)
// + Standalone Honest "Scan Your Own Room (iOS LiDAR / RoomScan 0.2)" Modal.
// Zero external runtime dependencies; 100% bilingual TR & EN via getLang().

import "./shopHome.css";

const BRAND_ORDER = ["Mudo", "Vivense", "Tepe Home", "Kelebek"];

const BRAND_LOGOS = {
  Mudo: { src: "/logos/mudo.svg", cls: "lg-mudo" },
  Vivense: { src: "/logos/vivense.svg", cls: "lg-vivense" },
  "Tepe Home": { src: "/logos/tepehome.svg", cls: "lg-tepe" },
  Kelebek: { src: "/logos/kelebek.png", cls: "lg-kelebek" },
};

const CATEGORY_ORDER = [
  "all",
  "sofa",
  "armchair",
  "table",
  "coffee_table",
  "chair",
  "storage",
  "lighting",
];

const STYLE_ORDER = ["all", "Modern", "Minimal", "Lounge", "Warm Wood"];

const SORT_OPTIONS = ["featured", "price_asc", "price_desc"];

const ROOMSCAN_GITHUB_URL =
  "https://github.com/kaahndemir/inscribi-architect/tree/main/ios/RoomScan";

const COPY = {
  tr: {
    brandSub: "1:1 LiDAR · 4 Marka · Canlı Fiyat",
    searchPlaceholder: "Marka, ürün, malzeme veya kategori ara…",
    searchAria: "Mobilya kataloğunda ara",
    searchClear: "Aramayı temizle",
    cartLabel: "Oda Sepeti",
    cartTitle: "Oda Sepeti ve mağaza bağlantılarını aç",

    roomsTitle: "Odalarım",
    roomsSub: "Mobilyaları gerçek 1:1 santimetre ölçüsüyle odanda dene",
    aiRoomBtn: "AI ile Oda Kur",
    aiRoomTitle: "Bütçene uygun çoklu marka 3B oda planı oluştur",

    room1Badge: "1:1 LiDAR · 187,3 m²",
    room1Title: "Bilişim Vadisi Ana Sahne",
    room1Meta: "1:1 LiDAR Taranmış Oda · 187,3 m² · 4 Markalı Hazır Vitrin",
    room1Primary: "3B Odada Düzenle",
    room1Secondary: "Boş Odayı Aç",

    room2Badge: "Örnek Daire · 32 m²",
    room2Title: "32 m² Ev Salonu",
    room2Meta: "Örnek Daire · 6,4 × 5,0 m · 1:1 Ölçek",
    room2Primary: "Ev Salonunu Aç",

    room3Badge: "iOS LiDAR · 60 sn",
    room3Title: "Kendi Odanı Tara",
    room3Meta: "iPhone LiDAR · 60 sn · RoomScan 0.2",
    room3Primary: "Nasıl Taranır?",

    catalogTitle: "Çoklu Marka Mobilya Kıyasla",
    catalogSub: "Canlı mağaza fiyatları · 1:1 3B dene ve doğrudan mağazadan al",
    storesLabel: "Mağazalar:",
    allBrands: "Tümü",
    productsUnit: "ürün",

    cat_all: "Tümü",
    cat_sofa: "Koltuklar",
    cat_armchair: "Berjerler",
    cat_table: "Masalar",
    cat_coffee_table: "Sehpalar",
    cat_chair: "Sandalyeler",
    cat_storage: "Konsol & Dolap",
    cat_lighting: "Aydınlatma",
    cat_furniture: "Mobilya",

    style_all: "Tüm Stiller",
    style_Modern: "Modern",
    style_Minimal: "Minimal",
    style_Lounge: "Konfor",
    "style_Warm Wood": "Sıcak Ahşap",

    sortAria: "Ürünleri sırala",
    sort_featured: "Sırala: Öne Çıkan",
    sort_price_asc: "Fiyat: Düşükten Yükseğe",
    sort_price_desc: "Fiyat: Yüksekten Düşüğe",

    liveStorePrice: "Canlı Mağaza Fiyatı",
    tryIn3D: "3B Odada Dene",
    buyStoreShort: "Mağazada Al ↗",
    buyAtTitle: "{brand} mağazasında canlı ürün sayfasını aç",
    swatchTitle: "60 FPS kumaş seç: {label}",

    emptyTitle: "Bu filtreye uygun mobilya bulunamadı",
    emptySub: "Farklı bir marka, kategori veya arama kelimesi deneyebilirsiniz.",
    clearFilters: "Filtreleri Temizle",

    footerNote:
      "Mudo, Vivense, Tepe Home ve Kelebek markalarının halka açık canlı fiyatları ve 1:1 doğrulanmış ölçüleriyle bağımsız karşılaştırma vitrini.",
    footerScanCta: "Kendi Odanı 1:1 Tara",

    scanEyebrow: "RoomScan 0.2 · iOS LiDAR Yakalama",
    scanTitle: "Kendi Odanı 60 Saniyede 1:1 Tara",
    scanClose: "Kapat",
    scanLead:
      "Açık kaynak RoomScan 0.2 iOS uygulamamızla kendi salonunuzun veya ofisinizin gerçek santimetre ikizini çıkarın, ardından 4 markanın ürünlerini odanızda 1:1 deneyin.",
    scanStep1Title: "RoomScan 0.2 ile 60 saniyede tara (iOS LiDAR + pozlu kareler)",
    scanStep1Desc:
      "LiDAR tarayıcılı iPhone ile odanın çevresinde yürüyün; duvar geometrisi, kapı açıklığı ve pozlu gerçek fotoğraflar tek seferde yakalanır.",
    scanStep2Title: "Otomatik 1:1 3B ikiz ve 80 cm kapı ölçümü",
    scanStep2Desc:
      "Tarama Wi-Fi üzerinden doğrudan Inscribi Architect sunucusuna aktarılır; gerçek santimetre duvar sınırları, kapı genişliği ve çarpışma fiziği otomatik kurulur.",
    scanStep3Title: "Çoklu marka mobilya yerleştir ve doğrudan satın al",
    scanStep3Desc:
      "Mudo, Vivense, Tepe Home ve Kelebek ürünlerini kendi odanızda 1:1 deneyin, 60 FPS kumaş değiştirin ve seçtiğiniz ürünleri mağazadan doğrudan alın.",
    scanNote:
      "Gereksinim: LiDAR tarayıcılı iPhone 12 Pro / iPad Pro veya üzeri (iOS 17+). Henüz kendi taramanız yoksa önceden taranmış 1:1 Bilişim Vadisi sahnesini hemen deneyebilirsiniz.",
    scanGithubCta: "RoomScan 0.2 (GitHub) ↗",
    scanTryNowCta: "Önceden Taranmış 1:1 Odayı Dene",
  },

  en: {
    brandSub: "1:1 LiDAR · 4 Brands · Live Prices",
    searchPlaceholder: "Search brand, product, material, or category…",
    searchAria: "Search furniture catalog",
    searchClear: "Clear search",
    cartLabel: "Shop Room",
    cartTitle: "Open Room Cart & Store Links",

    roomsTitle: "My Rooms",
    roomsSub: "Try multi-brand furniture at true 1:1 centimeter scale",
    aiRoomBtn: "AI Room Plan",
    aiRoomTitle: "Generate a zero-overlap 3D room layout within your budget",

    room1Badge: "1:1 LiDAR · 187.3 m²",
    room1Title: "Bilişim Vadisi Main Stage",
    room1Meta: "1:1 LiDAR Scan · 187.3 m² · 4-Brand Curated Room",
    room1Primary: "Edit in 3D Room",
    room1Secondary: "Open Empty Scan",

    room2Badge: "Sample Apt · 32 m²",
    room2Title: "32 m² Home Living Room",
    room2Meta: "Sample Apartment · 6.4 × 5.0 m · 1:1 Scale",
    room2Primary: "Open Living Room",

    room3Badge: "iOS LiDAR · 60s",
    room3Title: "Scan Your Own Room",
    room3Meta: "iPhone LiDAR · 60s · RoomScan 0.2",
    room3Primary: "How to Scan",

    catalogTitle: "Compare Multi-Brand Furniture",
    catalogSub: "Live store prices · Try 1:1 in 3D & buy direct from retailers",
    storesLabel: "Stores:",
    allBrands: "All",
    productsUnit: "products",

    cat_all: "All",
    cat_sofa: "Sofas",
    cat_armchair: "Armchairs",
    cat_table: "Tables",
    cat_coffee_table: "Coffee Tables",
    cat_chair: "Chairs",
    cat_storage: "Storage",
    cat_lighting: "Lighting",
    cat_furniture: "Furniture",

    style_all: "All Styles",
    style_Modern: "Modern",
    style_Minimal: "Minimal",
    style_Lounge: "Lounge",
    "style_Warm Wood": "Warm Wood",

    sortAria: "Sort products",
    sort_featured: "Sort: Featured",
    sort_price_asc: "Price: Low → High",
    sort_price_desc: "Price: High → Low",

    liveStorePrice: "Live Store Price",
    tryIn3D: "Try in 3D Room",
    buyStoreShort: "Buy at {brand} ↗",
    buyAtTitle: "Open live product page at {brand}",
    swatchTitle: "Switch 60 FPS fabric: {label}",

    emptyTitle: "No matching furniture found",
    emptySub: "Try another store, category, style, or search term.",
    clearFilters: "Clear Filters",

    footerNote:
      "Independent 1:1 multi-brand comparison storefront featuring live public retail prices from Mudo, Vivense, Tepe Home & Kelebek.",
    footerScanCta: "Scan Your Own Room 1:1",

    scanEyebrow: "RoomScan 0.2 · iOS LiDAR Capture",
    scanTitle: "Scan Your Own Room at 1:1 in 60s",
    scanClose: "Close",
    scanLead:
      "Capture a true-centimeter digital twin of your own living room or office using our open-source RoomScan 0.2 iOS app, then place real multi-brand furniture inside it.",
    scanStep1Title: "Scan room in 60s with RoomScan 0.2 (iOS LiDAR + posed frames)",
    scanStep1Desc:
      "Walk your room on any LiDAR-equipped iPhone Pro; wall geometry, doorway widths, and posed reference photos are captured together.",
    scanStep2Title: "Automatic 1:1 3D twin & doorway measurement",
    scanStep2Desc:
      "Upload straight to Inscribi Architect over Wi-Fi to build your exact centimeter 3D twin with 80 cm delivery doorway checks and collision bounds.",
    scanStep3Title: "Drop real multi-brand furniture and buy direct",
    scanStep3Desc:
      "Test Mudo, Vivense, Tepe Home & Kelebek pieces in your room, flip fabrics at 60 FPS, and purchase directly from each retailer.",
    scanNote:
      "Requires a LiDAR-equipped iPhone 12 Pro / iPad Pro or newer (iOS 17+). Don't have a scan handy? Jump into our pre-scanned 1:1 Bilişim Vadisi room right now.",
    scanGithubCta: "RoomScan 0.2 on GitHub ↗",
    scanTryNowCta: "Try Pre-Scanned 1:1 Room",
  },
};

const ICONS = {
  cube: `<svg class="sh-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>`,
  search: `<svg class="sh-icon sh-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>`,
  close: `<svg class="sh-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>`,
  bag: `<svg class="sh-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  arrowRight: `<svg class="sh-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  layoutPlan: `<svg class="sh-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 10h18M11 10v11"/></svg>`,
  scan: `<svg class="sh-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M7 12h10"/></svg>`,
  chevDown: `<svg class="csel-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`,
  check: `<svg class="csel-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>`,
};

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTry(val, lang) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return "";
  return `₺${Math.round(n).toLocaleString(lang === "tr" ? "tr-TR" : "en-US")}`;
}

function brandLogoMarkup(brand) {
  const info = BRAND_LOGOS[brand];
  if (!info) return `<span>${escHtml(brand || "")}</span>`;
  return `<img class="brand-lg ${info.cls}" src="${info.src}" alt="${escHtml(brand)}" decoding="async">`;
}

function normalizeSearchText(str) {
  return String(str || "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

function fallbackStageSvg() {
  return `<svg class="sh-room-svg" viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="360" height="120" fill="#ebe6dc"/>
    <path d="M24 96 L180 26 L336 96" fill="none" stroke="#cfc6b7" stroke-width="1.2"/>
    <path d="M68 96 L180 44 L292 96" fill="none" stroke="#b54d2b" stroke-width="1.2" stroke-dasharray="4 3"/>
    <rect x="132" y="68" width="96" height="22" rx="4" fill="#fffdf9" stroke="#1b1a18" stroke-width="1.4"/>
    <rect x="92" y="76" width="28" height="16" rx="3" fill="#fffdf9" stroke="#5e5952" stroke-width="1.2"/>
    <rect x="240" y="76" width="28" height="16" rx="3" fill="#fffdf9" stroke="#5e5952" stroke-width="1.2"/>
    <line x1="24" y1="96" x2="336" y2="96" stroke="#1b1a18" stroke-width="1.2"/>
  </svg>`;
}

function apartmentBlueprintSvg() {
  return `<svg class="sh-room-svg" viewBox="0 0 360 128" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <!-- Top dimension line: 640 cm (generous top breathing room) -->
    <line x1="72" y1="21" x2="280" y2="21" stroke="#837c72" stroke-width="0.9"/>
    <line x1="72" y1="18" x2="72" y2="24" stroke="#837c72" stroke-width="0.9"/>
    <line x1="280" y1="18" x2="280" y2="24" stroke="#837c72" stroke-width="0.9"/>
    <rect x="152" y="9" width="48" height="15" rx="3" fill="#f7f4ee"/>
    <text x="176" y="19.5" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9.5" font-weight="600" fill="#5e5952">640 cm</text>

    <!-- Right dimension line: 500 cm -->
    <line x1="290" y1="29" x2="290" y2="113" stroke="#837c72" stroke-width="0.9"/>
    <line x1="287" y1="29" x2="293" y2="29" stroke="#837c72" stroke-width="0.9"/>
    <line x1="287" y1="113" x2="293" y2="113" stroke="#837c72" stroke-width="0.9"/>
    <text x="322" y="74" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9.5" font-weight="600" fill="#5e5952">500 cm</text>

    <!-- 6.4 x 5.0 m room perimeter -->
    <rect x="72" y="29" width="208" height="84" fill="#fffdf9" stroke="#1b1a18" stroke-width="1.6"/>
    <!-- Window wall highlight -->
    <line x1="104" y1="29" x2="248" y2="29" stroke="#b54d2b" stroke-width="3"/>
    <!-- 1:1 Area rug -->
    <rect x="116" y="49" width="120" height="50" rx="2" fill="#f6e7df" stroke="#dfb8a4" stroke-width="1"/>
    <!-- Sofa -->
    <rect x="128" y="85" width="96" height="19" rx="3" fill="#1b1a18"/>
    <!-- Coffee table -->
    <rect x="150" y="60" width="52" height="17" rx="2" fill="#fffdf9" stroke="#5e5952" stroke-width="1.2"/>
    <!-- Armchair -->
    <rect x="92" y="57" width="24" height="24" rx="4" fill="#b54d2b" fill-opacity="0.88"/>
    <!-- Side console -->
    <rect x="238" y="40" width="32" height="13" rx="2" fill="#5e5952"/>
  </svg>`;
}

function lidarWireframeSvg() {
  return `<svg class="sh-room-svg" viewBox="0 0 340 128" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <!-- Isometric room wireframe -->
    <polygon points="170,18 266,50 266,102 170,115 74,102 74,50" fill="#fffdf9" stroke="#cfc6b7" stroke-width="1.2"/>
    <polyline points="74,50 170,68 266,50" fill="none" stroke="#1b1a18" stroke-width="1.3"/>
    <line x1="170" y1="18" x2="170" y2="68" stroke="#cfc6b7" stroke-width="1.1" stroke-dasharray="3 3"/>
    <line x1="170" y1="68" x2="170" y2="115" stroke="#1b1a18" stroke-width="1.3"/>
    <!-- LiDAR scan wave arcs -->
    <path d="M122 83 Q170 55 218 83" fill="none" stroke="#b54d2b" stroke-width="1.5"/>
    <path d="M100 91 Q170 43 240 91" fill="none" stroke="#b54d2b" stroke-width="1.1" stroke-dasharray="3 3" opacity="0.72"/>
    <!-- Capture nodes -->
    <circle cx="170" cy="68" r="3.5" fill="#b54d2b"/>
    <circle cx="122" cy="83" r="2.5" fill="#1b1a18"/>
    <circle cx="218" cy="83" r="2.5" fill="#1b1a18"/>
    <!-- Doorway check tick -->
    <rect x="220" y="62" width="19" height="32" fill="none" stroke="#21663f" stroke-width="1.3"/>
    <text x="229.5" y="57" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9" font-weight="600" fill="#21663f">80 cm</text>
  </svg>`;
}

function loadUprightStagePreview(src, onReady) {
  const raw = new Image();
  raw.decoding = "async";
  raw.onload = () => {
    try {
      const w = raw.naturalWidth || raw.width;
      const h = raw.naturalHeight || raw.height;
      if (!w || !h) return;
      // ARKit portrait scans store landscape sensor frames rotated 90 deg CCW; rotate +90 deg CW upright.
      if (w > h) {
        const outW = Math.min(960, h);
        const outH = Math.round((w / h) * outW);
        const cv = document.createElement("canvas");
        cv.width = outW;
        cv.height = outH;
        const ctx = cv.getContext("2d");
        ctx.translate(outW * 0.5, outH * 0.5);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(raw, -outH * 0.5, -outW * 0.5, outH, outW);
        onReady(cv.toDataURL("image/jpeg", 0.9));
      } else {
        onReady(src);
      }
    } catch {
      onReady(src);
    }
  };
  raw.src = src;
}

export function createShopHome({
  rootEl,
  getCatalog = () => [],
  getLang = () => "tr",
  setLang = () => {},
  getCartStats = () => ({ count: 0, totalTry: 0, brandsCount: 0 }),
  getSelectedVariantId = () => null,
  setSelectedVariantId = () => {},
  onEnterMainRoom = () => {},
  onTryProductInRoom = () => {},
  onOpenCart = () => {},
  onOpenAiDesigner = () => {},
  onOpenApartment = () => {},
} = {}) {
  const host = rootEl || document.body;

  const ui = {
    open: false,
    scanOpen: false,
    sortOpen: false,
    search: "",
    brand: "all",
    category: "all",
    style: "all",
    sort: "featured",
    localVariants: new Map(),
  };

  function lang() {
    return getLang() === "en" ? "en" : "tr";
  }

  function t(key, vars = null) {
    const l = lang();
    let str = (COPY[l] && COPY[l][key]) ?? COPY.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll(`{${k}}`, String(v ?? ""));
      }
    }
    return str;
  }

  function getItemName(item, l = lang()) {
    if (!item) return "";
    return l === "tr" ? (item.nameTr || item.name || item.id || "") : (item.name || item.nameTr || item.id || "");
  }

  function getItemMaterial(item, l = lang()) {
    if (!item) return "";
    return l === "tr" ? (item.materialTr || item.material || "") : (item.material || item.materialTr || "");
  }

  function getActiveVariant(item) {
    const variants = Array.isArray(item?.variants) ? item.variants : [];
    if (!variants.length) return null;
    const extId = getSelectedVariantId?.(item.id);
    const wanted = extId || ui.localVariants.get(item.id);
    if (wanted) {
      const hit = variants.find((v) => v.id === wanted);
      if (hit) return hit;
    }
    return variants.find((v) => v.default) || variants[0];
  }

  function getItemDimsCmText(item) {
    const dm = item?.dimensions_m;
    if (!dm || !Number(dm.w) || !Number(dm.d)) return "";
    const w = Math.round(Number(dm.w) * 100);
    const d = Math.round(Number(dm.d) * 100);
    const h = Number(dm.h) > 0 ? Math.round(Number(dm.h) * 100) : 0;
    return h ? `${w} × ${d} × ${h} cm` : `${w} × ${d} cm`;
  }

  // ---- Build Persistent Shell DOM (never tears down search input on typing!)
  const shopEl = document.createElement("section");
  shopEl.id = "shopHome";
  shopEl.className = "shop-home";
  shopEl.setAttribute("aria-label", "Inscribi Architect Storefront");

  shopEl.innerHTML = `
    <header class="sh-header">
      <div class="sh-header-inner">
        <div class="sh-brand">
          <div class="sh-brand-mark">${ICONS.cube}</div>
          <div class="sh-brand-text">
            <span class="sh-brand-title">Inscribi Architect</span>
            <span class="sh-brand-sub" data-sh-text="brandSub"></span>
          </div>
        </div>

        <div class="sh-search-wrap">
          ${ICONS.search}
          <input
            type="search"
            id="shSearchInput"
            class="sh-search-input"
            autocomplete="off"
            spellcheck="false"
          >
          <button type="button" id="shSearchClear" class="sh-search-clear">${ICONS.close}</button>
        </div>

        <div class="sh-header-actions">
          <div class="sh-lang-switch" role="group" aria-label="Language">
            <button type="button" class="sh-lang-btn" data-sh-lang="tr">TR</button>
            <span class="sh-lang-sep" aria-hidden="true">|</span>
            <button type="button" class="sh-lang-btn" data-sh-lang="en">EN</button>
          </div>
          <button type="button" id="shCartBtn" class="sh-cart-btn">
            ${ICONS.bag}
            <span id="shCartLabel"></span>
            <span id="shCartCount" class="sh-cart-count empty">0</span>
            <span id="shCartTotal" class="sh-cart-total"></span>
          </button>
        </div>
      </div>
    </header>

    <main class="sh-main">
      <!-- Personal Rooms Shelf -->
      <section class="sh-rooms-section" aria-labelledby="shRoomsHeading">
        <div class="sh-section-head">
          <div class="sh-section-title-group">
            <h2 id="shRoomsHeading" class="sh-section-title" data-sh-text="roomsTitle"></h2>
            <span class="sh-section-sub" data-sh-text="roomsSub"></span>
          </div>
          <button type="button" id="shAiRoomBtn" class="sh-ai-btn">
            ${ICONS.layoutPlan}
            <span data-sh-text="aiRoomBtn"></span>
          </button>
        </div>

        <div class="sh-rooms-grid" id="shRoomsGrid">
          <!-- Card 1: Primary 1:1 LiDAR Room -->
          <article class="sh-room-card primary" data-room-card="main">
            <div class="sh-room-media" id="shRoom1Media">
              ${fallbackStageSvg()}
              <span class="sh-room-badge live" data-sh-text="room1Badge"></span>
            </div>
            <div class="sh-room-body">
              <h3 class="sh-room-title" data-sh-text="room1Title"></h3>
              <p class="sh-room-meta" data-sh-text="room1Meta"></p>
              <div class="sh-room-actions">
                <button type="button" id="shBtnMainStaged" class="sh-btn sh-btn-accent">
                  <span data-sh-text="room1Primary"></span>
                  ${ICONS.arrowRight}
                </button>
                <button type="button" id="shBtnMainEmpty" class="sh-link-subtle">
                  <span data-sh-text="room1Secondary"></span>
                </button>
              </div>
            </div>
          </article>

          <!-- Card 2: 32 m2 Apartment Living Room -->
          <article class="sh-room-card" data-room-card="apartment">
            <div class="sh-room-media sh-room-media-blueprint" id="shRoom2Media">
              ${apartmentBlueprintSvg()}
              <span class="sh-room-badge" data-sh-text="room2Badge"></span>
            </div>
            <div class="sh-room-body">
              <h3 class="sh-room-title" data-sh-text="room2Title"></h3>
              <p class="sh-room-meta" data-sh-text="room2Meta"></p>
              <div class="sh-room-actions">
                <button type="button" id="shBtnApartment" class="sh-btn sh-btn-ink">
                  <span data-sh-text="room2Primary"></span>
                  ${ICONS.arrowRight}
                </button>
              </div>
            </div>
          </article>

          <!-- Card 3: Scan Your Own Room -->
          <article class="sh-room-card" data-room-card="scan">
            <div class="sh-room-media sh-room-media-lidar" id="shRoom3Media">
              ${lidarWireframeSvg()}
              <span class="sh-room-badge" data-sh-text="room3Badge"></span>
            </div>
            <div class="sh-room-body">
              <h3 class="sh-room-title" data-sh-text="room3Title"></h3>
              <p class="sh-room-meta" data-sh-text="room3Meta"></p>
              <div class="sh-room-actions">
                <button type="button" id="shBtnScanModal" class="sh-btn">
                  ${ICONS.scan}
                  <span data-sh-text="room3Primary"></span>
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- Multi-Brand Comparison Bar & 35-Product Affiliate Grid -->
      <section class="sh-catalog-section" aria-labelledby="shCatalogHeading">
        <div class="sh-section-head">
          <div class="sh-section-title-group">
            <h2 id="shCatalogHeading" class="sh-section-title" data-sh-text="catalogTitle"></h2>
            <span class="sh-section-sub" data-sh-text="catalogSub"></span>
          </div>
          <div id="shSummaryStrip" class="sh-summary-strip"></div>
        </div>

        <div class="sh-toolbar">
          <div class="sh-brand-row">
            <div class="sh-brand-strip" id="shBrandStrip" role="group"></div>
          </div>

          <div class="sh-filter-row">
            <div class="sh-cat-pills" id="shCatPills" role="group"></div>
          </div>

          <div class="sh-subfilter-row">
            <div class="sh-style-pills" id="shStylePills" role="group"></div>
            <div class="sh-sort-wrap">
              <div class="csel" id="shSortCsel">
                <button
                  type="button"
                  id="shSortTrigger"
                  class="csel-trigger"
                  aria-haspopup="listbox"
                  aria-expanded="false"
                >
                  <span class="csel-trigger-lbl" id="shSortLabel"></span>
                  ${ICONS.chevDown}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="sh-grid" id="shProductGrid"></div>

        <footer class="sh-footer">
          <span data-sh-text="footerNote"></span>
          <button type="button" id="shFooterScanBtn" class="sh-link-subtle">
            <span data-sh-text="footerScanCta"></span>
            ${ICONS.arrowRight}
          </button>
        </footer>
      </section>
    </main>
  `;

  // Body-mounted custom sort menu (zero clipping inside scroll containers!)
  const sortMenuEl = document.createElement("div");
  sortMenuEl.id = "shSortMenu";
  sortMenuEl.className = "csel-menu sh-csel-menu";
  sortMenuEl.setAttribute("role", "listbox");

  // Standalone "Scan Your Own Room" Modal (sibling of #shopHome so it works even when #shopHome is closed!)
  const scanModalEl = document.createElement("div");
  scanModalEl.id = "scanOwnRoomModal";
  scanModalEl.className = "sh-scan-backdrop";
  scanModalEl.setAttribute("role", "dialog");
  scanModalEl.setAttribute("aria-modal", "true");
  scanModalEl.setAttribute("aria-labelledby", "shScanModalTitle");
  scanModalEl.innerHTML = `
    <div class="sh-scan-card">
      <div class="sh-scan-head">
        <div>
          <div class="sh-scan-eyebrow" data-scan-text="scanEyebrow"></div>
          <h2 id="shScanModalTitle" class="sh-scan-title" data-scan-text="scanTitle"></h2>
        </div>
        <button type="button" id="shScanCloseBtn" class="sh-scan-close">${ICONS.close}</button>
      </div>
      <div class="sh-scan-body">
        <p class="sh-scan-lead" data-scan-text="scanLead"></p>
        <div class="sh-scan-steps">
          <div class="sh-scan-step">
            <div class="sh-step-num">01</div>
            <div>
              <div class="sh-step-title" data-scan-text="scanStep1Title"></div>
              <div class="sh-step-desc" data-scan-text="scanStep1Desc"></div>
            </div>
          </div>
          <div class="sh-scan-step">
            <div class="sh-step-num">02</div>
            <div>
              <div class="sh-step-title" data-scan-text="scanStep2Title"></div>
              <div class="sh-step-desc" data-scan-text="scanStep2Desc"></div>
            </div>
          </div>
          <div class="sh-scan-step">
            <div class="sh-step-num">03</div>
            <div>
              <div class="sh-step-title" data-scan-text="scanStep3Title"></div>
              <div class="sh-step-desc" data-scan-text="scanStep3Desc"></div>
            </div>
          </div>
        </div>
        <div class="sh-scan-note" data-scan-text="scanNote"></div>
      </div>
      <div class="sh-scan-foot">
        <a
          id="shScanGithubLink"
          class="sh-btn"
          href="${ROOMSCAN_GITHUB_URL}"
          target="_blank"
          rel="noopener noreferrer"
          data-scan-text="scanGithubCta"
        ></a>
        <button type="button" id="shScanTryBtn" class="sh-btn sh-btn-accent">
          <span data-scan-text="scanTryNowCta"></span>
          ${ICONS.arrowRight}
        </button>
      </div>
    </div>
  `;

  host.appendChild(shopEl);
  document.body.appendChild(scanModalEl);
  document.body.appendChild(sortMenuEl);

  // ---- Element refs
  const searchInput = shopEl.querySelector("#shSearchInput");
  const searchClearBtn = shopEl.querySelector("#shSearchClear");
  const cartBtn = shopEl.querySelector("#shCartBtn");
  const cartLabelEl = shopEl.querySelector("#shCartLabel");
  const cartCountEl = shopEl.querySelector("#shCartCount");
  const cartTotalEl = shopEl.querySelector("#shCartTotal");
  const room1Media = shopEl.querySelector("#shRoom1Media");
  const brandStripEl = shopEl.querySelector("#shBrandStrip");
  const catPillsEl = shopEl.querySelector("#shCatPills");
  const stylePillsEl = shopEl.querySelector("#shStylePills");
  const summaryStripEl = shopEl.querySelector("#shSummaryStrip");
  const productGridEl = shopEl.querySelector("#shProductGrid");
  const sortCselEl = shopEl.querySelector("#shSortCsel");
  const sortTriggerEl = shopEl.querySelector("#shSortTrigger");
  const sortLabelEl = shopEl.querySelector("#shSortLabel");
  const scanCloseBtn = scanModalEl.querySelector("#shScanCloseBtn");
  const scanTryBtn = scanModalEl.querySelector("#shScanTryBtn");

  // Rotate raw ARKit landscape sensor frame +90 deg CW upright so walls & signage render level
  loadUprightStagePreview("/scans/scan_20261128T194021Z/frames/f176.jpg", (uprightSrc) => {
    const img = document.createElement("img");
    img.src = uprightSrc;
    img.alt = "Bilişim Vadisi Ana Sahne";
    img.decoding = "async";
    const existingSvg = room1Media.querySelector(".sh-room-svg");
    if (existingSvg) existingSvg.remove();
    const badge = room1Media.querySelector(".sh-room-badge");
    room1Media.insertBefore(img, badge || null);
  });

  // ---- Filtering & Sorting
  function matchesSearch(item, qNorm) {
    if (!qNorm) return true;
    const l = lang();
    const catTr = COPY.tr[`cat_${item.category}`] || "";
    const catEn = COPY.en[`cat_${item.category}`] || "";
    const styleTr = COPY.tr[`style_${item.style}`] || "";
    const styleEn = COPY.en[`style_${item.style}`] || "";
    const haystack = normalizeSearchText(
      [
        item.name,
        item.nameTr,
        item.brand,
        item.category,
        catTr,
        catEn,
        item.style,
        ...(Array.isArray(item.styleTags) ? item.styleTags : []),
        styleTr,
        styleEn,
        item.material,
        item.materialTr,
        l === "tr" ? item.nameTr : item.name,
      ].join(" ")
    );
    return haystack.includes(qNorm);
  }

  function getFilteredItems() {
    const all = Array.isArray(getCatalog()) ? getCatalog() : [];
    const qNorm = normalizeSearchText(ui.search.trim());
    const list = all.filter((item) => {
      if (ui.brand !== "all" && item.brand !== ui.brand) return false;
      if (ui.category !== "all" && item.category !== ui.category) return false;
      if (ui.style !== "all") {
        const tags = Array.isArray(item.styleTags) && item.styleTags.length
          ? item.styleTags
          : [item.style];
        if (!tags.includes(ui.style)) return false;
      }
      if (!matchesSearch(item, qNorm)) return false;
      return true;
    });

    if (ui.sort === "price_asc") {
      return [...list].sort((a, b) => (Number(a.priceTry) || 0) - (Number(b.priceTry) || 0));
    }
    if (ui.sort === "price_desc") {
      return [...list].sort((a, b) => (Number(b.priceTry) || 0) - (Number(a.priceTry) || 0));
    }
    return list;
  }

  // ---- Custom Sort Dropdown Logic (zero native <select>, zero viewport clipping)
  function renderSortMenu() {
    sortTriggerEl.setAttribute("aria-label", t("sortAria"));
    sortLabelEl.textContent = t(`sort_${ui.sort}`);
    sortMenuEl.innerHTML = SORT_OPTIONS.map((val) => {
      const sel = ui.sort === val;
      return `<button type="button" class="csel-opt${sel ? " selected" : ""}" role="option" aria-selected="${sel}" data-sort="${val}">
        <span class="csel-opt-main">${escHtml(t(`sort_${val}`))}</span>
        ${ICONS.check}
      </button>`;
    }).join("");
  }

  function positionSortMenu() {
    if (!ui.sortOpen) return;
    const r = sortTriggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const menuW = Math.max(r.width, 206);
    sortMenuEl.style.width = `${Math.min(menuW, vw - 20)}px`;
    const menuH = sortMenuEl.offsetHeight || 124;

    let left = r.right - Math.min(menuW, vw - 20);
    if (left < 10) left = 10;
    if (left + menuW > vw - 10) left = Math.max(10, vw - menuW - 10);

    let top = r.bottom + 6;
    if (top + menuH > vh - 12 && r.top - menuH - 6 >= 10) {
      top = r.top - menuH - 6;
    }

    sortMenuEl.style.left = `${Math.round(left)}px`;
    sortMenuEl.style.top = `${Math.round(top)}px`;
  }

  function closeSortMenu() {
    if (!ui.sortOpen) return;
    ui.sortOpen = false;
    sortCselEl.classList.remove("open");
    sortMenuEl.classList.remove("open");
    sortTriggerEl.setAttribute("aria-expanded", "false");
  }

  function openSortMenu() {
    renderSortMenu();
    ui.sortOpen = true;
    sortCselEl.classList.add("open");
    sortMenuEl.classList.add("open");
    sortTriggerEl.setAttribute("aria-expanded", "true");
    positionSortMenu();
  }

  // ---- Render Subsections
  function renderStaticCopy() {
    const l = lang();
    for (const el of shopEl.querySelectorAll("[data-sh-text]")) {
      el.textContent = t(el.dataset.shText);
    }
    for (const el of scanModalEl.querySelectorAll("[data-scan-text]")) {
      el.textContent = t(el.dataset.scanText);
    }

    searchInput.placeholder = t("searchPlaceholder");
    searchInput.setAttribute("aria-label", t("searchAria"));
    searchClearBtn.setAttribute("aria-label", t("searchClear"));
    searchClearBtn.title = t("searchClear");
    cartBtn.title = t("cartTitle");
    shopEl.querySelector("#shAiRoomBtn").title = t("aiRoomTitle");
    scanCloseBtn.setAttribute("aria-label", t("scanClose"));
    scanCloseBtn.title = t("scanClose");

    // Language switch active state
    for (const btn of shopEl.querySelectorAll("[data-sh-lang]")) {
      const active = btn.dataset.shLang === l;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function renderCartButton() {
    const l = lang();
    const stats = getCartStats?.() || { count: 0, totalTry: 0, brandsCount: 0 };
    const count = Math.max(0, Number(stats.count) || 0);
    const totalTry = Number(stats.totalTry) || 0;

    cartLabelEl.textContent = t("cartLabel");
    cartCountEl.textContent = String(count);
    cartCountEl.classList.toggle("empty", count === 0);
    cartTotalEl.textContent = totalTry > 0 ? formatTry(totalTry, l) : "";
  }

  function renderFilterBars(allItems, filteredItems) {
    const l = lang();
    const brandCounts = new Map();
    const catCounts = new Map();
    for (const item of allItems) {
      brandCounts.set(item.brand, (brandCounts.get(item.brand) || 0) + 1);
      catCounts.set(item.category, (catCounts.get(item.category) || 0) + 1);
    }

    const presentBrands = BRAND_ORDER.filter((b) => brandCounts.has(b));
    for (const b of brandCounts.keys()) {
      if (!presentBrands.includes(b)) presentBrands.push(b);
    }

    // Brand Comparison Pills
    const brandHtml = [
      `<span class="sh-strip-label">${escHtml(t("storesLabel"))}</span>`,
      `<button type="button" class="sh-brand-pill${ui.brand === "all" ? " active" : ""}" data-brand="all" aria-pressed="${ui.brand === "all"}">
        <span>${escHtml(t("allBrands"))}</span>
        <span class="sh-brand-cnt">(${allItems.length})</span>
      </button>`,
      ...presentBrands.map((b) => {
        const active = ui.brand === b;
        const cnt = brandCounts.get(b) || 0;
        return `<button type="button" class="sh-brand-pill${active ? " active" : ""}" data-brand="${escHtml(b)}" aria-pressed="${active}">
          ${brandLogoMarkup(b)}
          <span class="sh-brand-cnt">${cnt}</span>
        </button>`;
      }),
    ].join("");
    brandStripEl.innerHTML = brandHtml;

    // Category Pills
    const presentCats = CATEGORY_ORDER.filter((c) => c === "all" || catCounts.has(c));
    catPillsEl.innerHTML = presentCats
      .map((c) => {
        const active = ui.category === c;
        const cnt = c === "all" ? allItems.length : catCounts.get(c) || 0;
        const label = t(`cat_${c}`);
        return `<button type="button" class="sh-cat-chip${active ? " active" : ""}" data-cat="${escHtml(c)}" aria-pressed="${active}">
          <span>${escHtml(label)}</span>
          <span class="sh-cat-cnt">${cnt}</span>
        </button>`;
      })
      .join("");

    // Style Pills
    stylePillsEl.innerHTML = STYLE_ORDER.map((s) => {
      const active = ui.style === s;
      const label = t(`style_${s}`);
      return `<button type="button" class="sh-style-chip${active ? " active" : ""}" data-style="${escHtml(s)}" aria-pressed="${active}">${escHtml(label)}</button>`;
    }).join("");

    // Live Comparison Price Range Summary Strip
    if (filteredItems.length > 0) {
      const prices = filteredItems.map((x) => Number(x.priceTry) || 0).filter((p) => p > 0);
      if (prices.length >= 2) {
        const minP = Math.min(...prices);
        const maxP = Math.max(...prices);
        summaryStripEl.innerHTML = `<strong>${filteredItems.length} ${escHtml(t("productsUnit"))}</strong><span>·</span><span>${escHtml(formatTry(minP, l))} – ${escHtml(formatTry(maxP, l))}</span>`;
      } else if (prices.length === 1) {
        summaryStripEl.innerHTML = `<strong>${filteredItems.length} ${escHtml(t("productsUnit"))}</strong><span>·</span><span>${escHtml(formatTry(prices[0], l))}</span>`;
      } else {
        summaryStripEl.innerHTML = `<strong>${filteredItems.length} ${escHtml(t("productsUnit"))}</strong>`;
      }
    } else if (allItems.length > 0) {
      summaryStripEl.innerHTML = `<strong>0 ${escHtml(t("productsUnit"))}</strong>`;
    } else {
      summaryStripEl.innerHTML = "";
    }

    renderSortMenu();
  }

  function renderProductGrid(allItems, filteredItems) {
    const l = lang();

    // Show structured Warm Architectural Paper skeleton while catalog.json loads
    if (!allItems.length) {
      productGridEl.innerHTML = Array.from({ length: 8 })
        .map(
          () => `<div class="sh-skeleton" aria-hidden="true">
            <div class="sh-skel-box" style="height:160px;"></div>
            <div class="sh-skel-box" style="height:18px;width:54%;"></div>
            <div class="sh-skel-box" style="height:14px;width:88%;"></div>
            <div class="sh-skel-box" style="height:12px;width:65%;"></div>
            <div class="sh-skel-box" style="height:34px;margin-top:4px;"></div>
          </div>`
        )
        .join("");
      return;
    }

    if (!filteredItems.length) {
      productGridEl.innerHTML = `
        <div class="sh-empty">
          <div class="sh-empty-title">${escHtml(t("emptyTitle"))}</div>
          <div class="sh-empty-sub">${escHtml(t("emptySub"))}</div>
          <button type="button" class="sh-btn sh-btn-ink" id="shClearFiltersBtn">${escHtml(t("clearFilters"))}</button>
        </div>
      `;
      return;
    }

    productGridEl.innerHTML = filteredItems
      .map((item) => {
        const activeVar = getActiveVariant(item);
        const thumb = (activeVar && activeVar.thumbnailUrl) || item.thumbnailUrl || "";
        const name = getItemName(item, l);
        const material = getItemMaterial(item, l);
        const dims = getItemDimsCmText(item);
        const priceStr = formatTry(item.priceTry, l);
        const hasDiscount = Number(item.listPriceTry) > Number(item.priceTry);
        const listPriceStr = hasDiscount ? formatTry(item.listPriceTry, l) : "";
        const pctOff = hasDiscount
          ? Math.round(((Number(item.listPriceTry) - Number(item.priceTry)) / Number(item.listPriceTry)) * 100)
          : 0;
        const styleLbl = t(`style_${item.style}`) || item.style || "";

        const variants = Array.isArray(item.variants) ? item.variants : [];
        const swatchHtml =
          variants.length > 1
            ? `<div class="sh-card-swatches" role="group">
                ${variants
                  .map((v) => {
                    const isAct = activeVar && activeVar.id === v.id;
                    const vLabel = l === "tr" ? (v.labelTr || v.label || v.id) : (v.label || v.labelTr || v.id);
                    const vTitle = t("swatchTitle", { label: vLabel });
                    return `<button
                      type="button"
                      class="sh-swatch-dot${isAct ? " active" : ""}"
                      data-sku="${escHtml(item.id)}"
                      data-vid="${escHtml(v.id)}"
                      style="background:${escHtml(v.hex || "#888")}"
                      title="${escHtml(vTitle)}"
                      aria-label="${escHtml(vTitle)}"
                      aria-pressed="${isAct}"
                    ></button>`;
                  })
                  .join("")}
              </div>`
            : "";

        const buyLabel =
          l === "tr"
            ? t("buyStoreShort")
            : t("buyStoreShort", { brand: item.brand || "Store" });
        const buyTitle = t("buyAtTitle", { brand: item.brand || "" });

        const buyHtml = item.sourceUrl
          ? `<a
              class="sh-btn-buy"
              href="${escHtml(item.sourceUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              title="${escHtml(buyTitle)}"
            >${escHtml(buyLabel)}</a>`
          : "";

        return `
          <article class="sh-card" data-sku="${escHtml(item.id)}">
            <div class="sh-card-media" data-try-sku="${escHtml(item.id)}" title="${escHtml(t("tryIn3D"))}">
              <img class="sh-card-thumb" src="${escHtml(thumb)}" alt="${escHtml(name)}" loading="lazy" decoding="async">
              <span class="sh-card-brand-pill">${brandLogoMarkup(item.brand)}</span>
              ${styleLbl ? `<span class="sh-card-style-tag">${escHtml(styleLbl)}</span>` : ""}
              ${pctOff >= 5 ? `<span class="sh-card-discount">-${pctOff}%</span>` : ""}
              ${swatchHtml}
            </div>

            <div class="sh-card-price-block">
              <div class="sh-card-price-row">
                <span class="sh-card-price">${escHtml(priceStr)}</span>
                ${listPriceStr ? `<span class="sh-card-list-price">${escHtml(listPriceStr)}</span>` : ""}
              </div>
              <span class="sh-live-price-tag">
                <span class="sh-live-dot" aria-hidden="true"></span>
                <span>${escHtml(t("liveStorePrice"))}</span>
              </span>
            </div>

            <div class="sh-card-info">
              <h3 class="sh-card-name" title="${escHtml(name)}">${escHtml(name)}</h3>
              ${dims ? `<div class="sh-card-dims">${escHtml(dims)}</div>` : ""}
              ${material ? `<div class="sh-card-mat" title="${escHtml(material)}">${escHtml(material)}</div>` : ""}
            </div>

            <div class="sh-card-actions">
              <button type="button" class="sh-btn-try" data-try-sku="${escHtml(item.id)}">
                ${ICONS.cube}
                <span>${escHtml(t("tryIn3D"))}</span>
              </button>
              ${buyHtml}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderCatalog() {
    const allItems = Array.isArray(getCatalog()) ? getCatalog() : [];
    const filteredItems = getFilteredItems();
    renderFilterBars(allItems, filteredItems);
    renderProductGrid(allItems, filteredItems);
  }

  function refresh() {
    renderStaticCopy();
    renderCartButton();
    renderCatalog();
    searchClearBtn.classList.toggle("show", ui.search.length > 0);
  }

  // ---- Event Wiring
  searchInput.addEventListener("input", () => {
    ui.search = searchInput.value;
    searchClearBtn.classList.toggle("show", ui.search.length > 0);
    renderCatalog();
  });

  searchClearBtn.addEventListener("click", () => {
    ui.search = "";
    searchInput.value = "";
    searchClearBtn.classList.remove("show");
    renderCatalog();
    searchInput.focus();
  });

  // Language switcher
  for (const btn of shopEl.querySelectorAll("[data-sh-lang]")) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.shLang;
      if (next !== "tr" && next !== "en") return;
      setLang(next);
      refresh();
    });
  }

  // Header & Room Actions
  cartBtn.addEventListener("click", () => {
    closeSortMenu();
    onOpenCart();
  });

  shopEl.querySelector("#shAiRoomBtn").addEventListener("click", () => {
    closeSortMenu();
    onOpenAiDesigner();
  });

  shopEl.querySelector("#shBtnMainStaged").addEventListener("click", () => {
    closeSortMenu();
    onEnterMainRoom({ staged: true });
  });

  shopEl.querySelector("#shBtnMainEmpty").addEventListener("click", () => {
    closeSortMenu();
    onEnterMainRoom({ staged: false });
  });

  shopEl.querySelector("#shBtnApartment").addEventListener("click", () => {
    closeSortMenu();
    onOpenApartment();
  });

  shopEl.querySelector("#shBtnScanModal").addEventListener("click", () => {
    closeSortMenu();
    openScanModal();
  });

  shopEl.querySelector("#shFooterScanBtn").addEventListener("click", () => {
    closeSortMenu();
    openScanModal();
  });

  // Brand Filter Clicks (delegated)
  brandStripEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-brand]");
    if (!btn) return;
    const val = btn.dataset.brand;
    ui.brand = ui.brand === val && val !== "all" ? "all" : val;
    renderCatalog();
  });

  // Category Filter Clicks (delegated)
  catPillsEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat]");
    if (!btn) return;
    ui.category = btn.dataset.cat;
    renderCatalog();
  });

  // Style Filter Clicks (delegated)
  stylePillsEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-style]");
    if (!btn) return;
    const val = btn.dataset.style;
    ui.style = ui.style === val && val !== "all" ? "all" : val;
    renderCatalog();
  });

  // Custom Sort Dropdown Events
  sortTriggerEl.addEventListener("click", (e) => {
    e.stopPropagation();
    if (ui.sortOpen) closeSortMenu();
    else openSortMenu();
  });

  sortMenuEl.addEventListener("click", (e) => {
    const opt = e.target.closest("[data-sort]");
    if (!opt) return;
    ui.sort = opt.dataset.sort;
    closeSortMenu();
    renderCatalog();
    sortTriggerEl.focus();
  });

  shopEl.addEventListener("scroll", () => {
    if (ui.sortOpen) closeSortMenu();
  }, { passive: true });

  window.addEventListener("resize", () => {
    if (ui.sortOpen) positionSortMenu();
  });

  document.addEventListener("click", (e) => {
    if (ui.sortOpen && !sortCselEl.contains(e.target) && !sortMenuEl.contains(e.target)) {
      closeSortMenu();
    }
  });

  // Product Grid Delegated Clicks (Swatches, Try in 3D, Clear Filters)
  productGridEl.addEventListener("click", (e) => {
    // 1. Swatch selection (60 FPS finish preview)
    const swatchBtn = e.target.closest(".sh-swatch-dot");
    if (swatchBtn) {
      e.stopPropagation();
      const sku = swatchBtn.dataset.sku;
      const vid = swatchBtn.dataset.vid;
      const all = Array.isArray(getCatalog()) ? getCatalog() : [];
      const item = all.find((x) => x.id === sku);
      if (!item) return;

      ui.localVariants.set(sku, vid);
      setSelectedVariantId?.(sku, vid);

      const card = swatchBtn.closest(".sh-card");
      if (card) {
        const variant = (item.variants || []).find((v) => v.id === vid);
        const thumbImg = card.querySelector(".sh-card-thumb");
        if (thumbImg && variant && variant.thumbnailUrl) {
          thumbImg.src = variant.thumbnailUrl;
        }
        for (const dot of card.querySelectorAll(".sh-swatch-dot")) {
          const act = dot.dataset.vid === vid;
          dot.classList.toggle("active", act);
          dot.setAttribute("aria-pressed", String(act));
        }
      }
      return;
    }

    // 2. Affiliate link clicks navigate naturally
    if (e.target.closest(".sh-btn-buy")) return;

    // 3. Clear filters button in empty state
    if (e.target.closest("#shClearFiltersBtn")) {
      ui.search = "";
      ui.brand = "all";
      ui.category = "all";
      ui.style = "all";
      searchInput.value = "";
      searchClearBtn.classList.remove("show");
      renderCatalog();
      return;
    }

    // 4. Try in 3D Room CTA (or clicking product image)
    const tryEl = e.target.closest("[data-try-sku]");
    if (tryEl) {
      const sku = tryEl.dataset.trySku;
      const all = Array.isArray(getCatalog()) ? getCatalog() : [];
      const item = all.find((x) => x.id === sku);
      if (!item) return;
      const activeVar = getActiveVariant(item);
      closeSortMenu();
      onTryProductInRoom(item, activeVar ? activeVar.id : null);
    }
  });

  // Standalone Scan Modal Events
  scanCloseBtn.addEventListener("click", () => closeScanModal());

  scanModalEl.addEventListener("click", (e) => {
    if (e.target === scanModalEl) closeScanModal();
  });

  scanTryBtn.addEventListener("click", () => {
    closeScanModal();
    onEnterMainRoom({ staged: true });
  });

  // Keyboard Escape Handling
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (ui.scanOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeScanModal();
      return;
    }
    if (ui.sortOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeSortMenu();
      sortTriggerEl.focus();
    }
  }, true);

  // ---- Public Controller Methods
  function open() {
    ui.open = true;
    refresh();
    shopEl.classList.add("open");
    shopEl.scrollTop = 0;
  }

  function close() {
    ui.open = false;
    closeSortMenu();
    shopEl.classList.remove("open");
  }

  function isOpen() {
    return ui.open;
  }

  function openScanModal() {
    ui.scanOpen = true;
    closeSortMenu();
    renderStaticCopy();
    scanModalEl.classList.add("open");
    scanCloseBtn.focus();
  }

  function closeScanModal() {
    ui.scanOpen = false;
    scanModalEl.classList.remove("open");
  }

  // Initial sync so copy is populated even before open()
  renderStaticCopy();
  renderCartButton();

  return {
    open,
    close,
    isOpen,
    refresh,
    openScanModal,
    closeScanModal,
  };
}
