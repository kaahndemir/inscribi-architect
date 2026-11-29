import { CATALOG, CATALOG_META } from "./catalog-data.js?v=43";

const STUDIO_BASE_URL = "https://studio.inscribi.com/";
const LANG_STORAGE_KEY = "inscribi-lang";
const PAGE_SIZE = 8;

const LOGO = {
  Mudo: "mudo.svg",
  Kelebek: "kelebek.png",
  Vivense: "vivense.svg",
  "Tepe Home": "tepehome.svg",
};
const LOGO_KEY = {
  Mudo: "mudo",
  Kelebek: "kelebek",
  Vivense: "vivense",
  "Tepe Home": "tepe",
};

const CATEGORY_LABELS = {
  all: { en: "All categories", tr: "Tüm kategoriler" },
  sofa: { en: "Sofas", tr: "Koltuklar" },
  seating: { en: "Armchairs & Chairs", tr: "Berjer ve Sandalyeler" },
  table: { en: "Tables", tr: "Masalar ve Sehpalar" },
  storage: { en: "Storage", tr: "Depolama" },
  lighting: { en: "Lighting", tr: "Aydınlatma" },
};

const SORT_LABELS = {
  en: {
    featured: "Sort: Featured",
    "price-asc": "Price: Low to High",
    "price-desc": "Price: High to Low",
  },
  tr: {
    featured: "Sırala: Öne çıkan",
    "price-asc": "Fiyat: Düşükten yükseğe",
    "price-desc": "Fiyat: Yüksekten düşüğe",
  },
};

const META = {
  en: {
    title: "Inscribi Architect — Try every brand in your own room.",
    desc: "Scan your room with a LiDAR smartphone, stage 35 real-size products across 4 brands at 60 FPS, flip fabrics, floors, walls, rugs, curtains & daylight, get zero-overlap AI layouts, check 80 cm doorway delivery fit, and buy straight from each store.",
  },
  tr: {
    title: "Inscribi Architect — Her markayı kendi odanda dene.",
    desc: "Odanı LiDAR sensörlü akıllı telefonla tara, 4 mobilya markasının 35 gerçek boyutlu ürününü 60 FPS canlı 3B ikizde dene, kumaş ve zemin/duvar/perdeleri değiştir, AI Tasarım Danışmanından öneri al, 80 cm kapı geçişini ve canlı mağaza fiyatlarını karşılaştır.",
  },
};

const both = (en, tr) => `<span class="en">${en}</span><span class="tr">${tr}</span>`;
const logo = (brand) => {
  const file = LOGO[brand];
  const key = LOGO_KEY[brand];
  if (!file) return `<span>${brand}</span>`;
  return `<img class="lg lg-${key}" src="assets/logos/${file}" alt="${brand}" />`;
};
const el = (tag, attrs = {}, html = "") => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (html) n.innerHTML = html;
  return n;
};
const formatTry = (amount) => {
  const v = Math.round(Number(amount) || 0);
  const en = "₺" + v.toLocaleString("en-US");
  const tr = "₺" + v.toLocaleString("tr-TR");
  return both(en, tr);
};

// State
let activeLang = "tr";
let activeBrand = "all";
let activeCategory = "all";
let activeSort = "featured";
let activePage = 1;

// Update dynamic catalog totals across the page
function syncCatalogCounters() {
  const total = CATALOG_META.totalCount || CATALOG.length;
  const brands = CATALOG_META.brandCount || 4;
  document.querySelectorAll("[data-sku-metric]").forEach((n) => {
    n.textContent = String(total);
  });
  document.querySelectorAll("[data-brand-count]").forEach((n) => {
    n.textContent = String(brands);
  });
  document.querySelectorAll("[data-sku-heading-en]").forEach((n) => {
    n.textContent = `${total} real products`;
  });
  document.querySelectorAll("[data-sku-heading-tr]").forEach((n) => {
    n.textContent = `${total} gerçek ürün`;
  });
  document.querySelectorAll("[data-sku-inline-en]").forEach((n) => {
    n.textContent = `${total} real products`;
  });
  document.querySelectorAll("[data-sku-inline-tr]").forEach((n) => {
    n.textContent = `${total} gerçek ürünü`;
  });
}

// Filter chips
const brandFiltersEl = document.getElementById("brand-filters");
const categoryFiltersEl = document.getElementById("category-filters");
const sortSelectEl = document.getElementById("catalog-sort");
const gridEl = document.getElementById("models");
const pagerEl = document.getElementById("catalog-pager");
const summaryEl = document.getElementById("catalog-summary");

function buildBrandFilters() {
  brandFiltersEl.innerHTML = "";
  const brandOrder = ["Mudo", "Vivense", "Tepe Home", "Kelebek"];
  const counts = {};
  for (const item of CATALOG) counts[item.brand] = (counts[item.brand] || 0) + 1;

  const entries = [
    { id: "all", label: both("All Brands", "Tüm Markalar"), count: CATALOG.length },
    ...brandOrder
      .filter((b) => counts[b] > 0)
      .map((b) => ({ id: b, label: b, count: counts[b] })),
  ];

  for (const entry of entries) {
    const btn = el(
      "button",
      {
        type: "button",
        class: "filter-chip",
        "data-brand": entry.id,
        "aria-pressed": String(activeBrand === entry.id),
      },
      `<span>${entry.label}</span><span class="chip-count">${entry.count}</span>`
    );
    btn.addEventListener("click", () => {
      activeBrand = entry.id;
      activePage = 1;
      updateFilterPressedState();
      renderCatalog();
    });
    brandFiltersEl.append(btn);
  }
}

function buildCategoryFilters() {
  categoryFiltersEl.innerHTML = "";
  const order = ["all", "sofa", "seating", "table", "storage", "lighting"];
  const present = new Set(CATALOG.map((item) => item.category));

  for (const cat of order) {
    if (cat !== "all" && !present.has(cat)) continue;
    const labels = CATEGORY_LABELS[cat] || { en: cat, tr: cat };
    const btn = el(
      "button",
      {
        type: "button",
        class: "filter-chip",
        "data-category": cat,
        "aria-pressed": String(activeCategory === cat),
      },
      both(labels.en, labels.tr)
    );
    btn.addEventListener("click", () => {
      activeCategory = cat;
      activePage = 1;
      updateFilterPressedState();
      renderCatalog();
    });
    categoryFiltersEl.append(btn);
  }
}

function updateFilterPressedState() {
  brandFiltersEl.querySelectorAll("[data-brand]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.brand === activeBrand));
  });
  categoryFiltersEl.querySelectorAll("[data-category]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.category === activeCategory));
  });
}

function getFilteredCatalog() {
  let list = CATALOG.filter((item) => {
    if (activeBrand !== "all" && item.brand !== activeBrand) return false;
    if (activeCategory !== "all" && item.category !== activeCategory) return false;
    return true;
  });
  if (activeSort === "price-asc") {
    list = [...list].sort((a, b) => (a.priceTry || 0) - (b.priceTry || 0));
  } else if (activeSort === "price-desc") {
    list = [...list].sort((a, b) => (b.priceTry || 0) - (a.priceTry || 0));
  }
  return list;
}

function renderCard(p) {
  const card = el("article", { class: "card" });
  const viewer = el("div", { class: "viewer" });
  const v0 = p.variants[0];
  const mv = el("model-viewer", {
    src: v0.glb,
    alt: activeLang === "tr"
      ? `${p.brand} ${p.name} 1:1 3B mobilya modeli`
      : `True-scale 3D model of ${p.brand} ${p.name}`,
    "data-alt-en": `True-scale 3D model of ${p.brand} ${p.name}`,
    "data-alt-tr": `${p.brand} ${p.name} 1:1 3B mobilya modeli`,
    "camera-controls": "",
    "touch-action": "pan-y",
    "auto-rotate": "",
    "auto-rotate-delay": "0",
    "rotation-per-second": "18deg",
    "interaction-prompt": "none",
    "camera-orbit": v0.cameraOrbit || p.cameraOrbit || "35deg 72deg auto",
    "shadow-intensity": "1",
    "shadow-softness": "0.9",
    exposure: "1.05",
    "environment-image": "neutral",
    loading: "lazy",
    "disable-zoom": "",
  });
  const bar = el("div", { class: "bar" });
  const loading = el("div", { class: "loading" }, both("Loading 3D…", "3B yükleniyor…"));
  mv.addEventListener("progress", (e) => {
    const t = e.detail.totalProgress;
    bar.style.opacity = "1";
    bar.style.transform = `scaleX(${t})`;
    if (t >= 1) {
      bar.style.opacity = "0";
      loading.style.opacity = "0";
    }
  });
  mv.addEventListener("load", () => {
    bar.style.opacity = "0";
    loading.style.opacity = "0";
  });
  mv.append(el("div", { slot: "progress-bar" }));

  const badge = el("span", { class: "brand-badge" }, logo(p.brand));
  const hint = el("span", { class: "drag-hint" }, both("↻ Drag to rotate", "↻ Sürükle, çevir"));
  viewer.append(mv, loading, bar, badge, hint);

  if (p.flag === "too-wide") {
    viewer.append(el("span", { class: "flag pill bad" }, both("Too wide demo", "Çok geniş örneği")));
  } else if (p.style) {
    viewer.append(el("span", { class: "style-tag" }, both(p.style, p.styleTr || p.style)));
  }

  const [w, d, h] = p.dims;
  const priceHtml = p.priceTry
    ? `<div class="price-row"><span class="price-now">${formatTry(p.priceTry)}</span>${
        p.listPriceTry && p.listPriceTry > p.priceTry
          ? `<span class="price-old">${formatTry(p.listPriceTry)}</span>`
          : ""
      }</div>`
    : "";

  const finishHtml = p.variants.length > 1
    ? ` <span class="muted finish">· ${both(v0.en, v0.tr)}</span>`
    : "";

  const body = el(
    "div",
    { class: "card-body" },
    `<h3>${both(p.name, p.nameTr || p.name)}</h3>
     ${priceHtml}
     <div class="dims">${w} × ${d} × ${h} cm${finishHtml}</div>`
  );

  if (p.variants.length > 1) {
    const row = el(
      "div",
      { class: "swatch-row" },
      `<span class="swatch-label">${both("Fabric finish", "Kumaş seçeneği")}</span>`
    );
    const sw = el("div", { class: "swatches", role: "radiogroup", "aria-label": "Fabric" });
    p.variants.forEach((v, idx) => {
      const b = el("button", {
        type: "button",
        class: "swatch",
        role: "radio",
        "aria-checked": String(idx === 0),
        title: v.en,
        "aria-label": v.en,
        style: `--c:${v.hex}`,
      });
      b.addEventListener("click", () => {
        sw.querySelectorAll(".swatch").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
        loading.style.opacity = "1";
        const orbit = v.cameraOrbit || p.cameraOrbit || "35deg 72deg auto";
        mv.setAttribute("camera-orbit", orbit);
        mv.cameraOrbit = orbit;
        if (typeof mv.resetTurntableRotation === "function") mv.resetTurntableRotation(0);
        mv.src = v.glb;
        const fin = body.querySelector(".finish");
        if (fin) fin.innerHTML = "· " + both(v.en, v.tr);
      });
      sw.append(b);
    });
    row.append(sw);
    body.append(row);
  }

  body.append(
    el(
      "a",
      {
        class: "buy-link",
        href: p.store,
        target: "_blank",
        rel: "noopener",
        "aria-label": `Buy at ${p.brand}`,
      },
      `${both("Buy at", "Satın al")} ${logo(p.brand)} <i aria-hidden="true">↗</i>`
    )
  );

  card.append(viewer, body);
  return card;
}

function renderCatalog() {
  const filtered = getFilteredCatalog();
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (activePage > totalPages) activePage = totalPages;

  const start = (activePage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  gridEl.innerHTML = "";
  if (pageItems.length === 0) {
    gridEl.append(
      el(
        "p",
        { class: "muted" },
        both(
          "No pieces match this filter. Try selecting All Brands.",
          "Bu filtreye uyan ürün bulunamadı. Tüm Markalar seçeneğini deneyin."
        )
      )
    );
  } else {
    for (const item of pageItems) gridEl.append(renderCard(item));
  }

  // Pagination (keeps active WebGL contexts <= 8 for crisp 60 FPS across 35+ SKUs)
  pagerEl.innerHTML = "";
  if (totalPages > 1) {
    pagerEl.hidden = false;
    const prevBtn = el("button", { type: "button", class: "pager-btn" }, both("← Prev", "← Önceki"));
    prevBtn.disabled = activePage <= 1;
    prevBtn.addEventListener("click", () => {
      activePage -= 1;
      renderCatalog();
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    pagerEl.append(prevBtn);

    for (let i = 1; i <= totalPages; i++) {
      const numBtn = el(
        "button",
        {
          type: "button",
          class: "pager-btn",
          ...(i === activePage ? { "aria-current": "page" } : {}),
        },
        String(i)
      );
      numBtn.addEventListener("click", () => {
        activePage = i;
        renderCatalog();
        document.getElementById("catalog").scrollIntoView({ behavior: "smooth", block: "start" });
      });
      pagerEl.append(numBtn);
    }

    const nextBtn = el("button", { type: "button", class: "pager-btn" }, both("Next →", "Sonraki →"));
    nextBtn.disabled = activePage >= totalPages;
    nextBtn.addEventListener("click", () => {
      activePage += 1;
      renderCatalog();
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    pagerEl.append(nextBtn);
  } else {
    pagerEl.hidden = true;
  }

  const totalCatalog = CATALOG_META.totalCount || CATALOG.length;
  const showingFrom = filtered.length === 0 ? 0 : start + 1;
  const showingTo = start + pageItems.length;
  const rangeText = filtered.length > PAGE_SIZE
    ? `${showingFrom}–${showingTo} / ${filtered.length}`
    : `${filtered.length}`;
  summaryEl.innerHTML = both(
    `Showing <b>${rangeText}</b> interactive 3D previews · Full <b>${totalCatalog}-product catalog</b> across <b>${CATALOG_META.brandCount || 4} brands</b> live inside the 3D studio.`,
    `<b>${rangeText}</b> etkileşimli 3B önizleme gösteriliyor · <b>${CATALOG_META.brandCount || 4} markadan ${totalCatalog} ürünlük tam katalog</b> canlı 3B stüdyoda.`
  );
}

sortSelectEl.addEventListener("change", () => {
  activeSort = sortSelectEl.value;
  activePage = 1;
  renderCatalog();
});

// Locale-aware language detection (Kaan A3 decision):
// ?lang=en|tr -> localStorage("inscribi-lang") -> navigator.languages/language -> "tr"
function detectInitialLang() {
  const param = new URLSearchParams(location.search).get("lang");
  if (param === "en" || param === "tr") return param;
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === "en" || saved === "tr") return saved;
  } catch {}
  const langs = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : [navigator.language || ""];
  for (const raw of langs) {
    const lc = String(raw || "").toLowerCase();
    if (lc.startsWith("tr")) return "tr";
    if (lc.startsWith("en")) return "en";
  }
  return "tr";
}

const studioLaunchLink = document.getElementById("studio-launch-link");
const modalCloseBtn = document.querySelector(".modal-close");

function setLang(lang, remember) {
  if (!META[lang]) lang = "tr";
  activeLang = lang;
  document.documentElement.lang = lang;
  document.title = META[lang].title;
  const descEl = document.querySelector('meta[name="description"]');
  if (descEl) descEl.setAttribute("content", META[lang].desc);

  document.querySelectorAll("[data-alt-tr]").forEach((n) => {
    if (!n.dataset.altEn) n.dataset.altEn = n.getAttribute("alt") || "";
    n.setAttribute("alt", lang === "tr" ? n.dataset.altTr : n.dataset.altEn);
  });

  document.querySelectorAll(".lang button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  });

  // Update sort option labels
  const labels = SORT_LABELS[lang];
  for (const opt of sortSelectEl.options) {
    if (labels[opt.value]) opt.textContent = labels[opt.value];
  }
  sortSelectEl.setAttribute("aria-label", lang === "tr" ? "Kataloğu sırala" : "Sort catalog");
  syncSiteCustomSort();

  // Update studio bridge URL with active language
  if (studioLaunchLink) {
    studioLaunchLink.href = `${STUDIO_BASE_URL}?lang=${lang}`;
  }
  if (modalCloseBtn) {
    modalCloseBtn.setAttribute("aria-label", lang === "tr" ? "Kapat" : "Close");
  }

  if (remember) {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {}
  }
}

document.querySelector(".lang").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-lang]");
  if (b) setLang(b.dataset.lang, true);
});

// Try Free -> Pre-Scanned Room Studio Bridge modal
const tryModal = document.getElementById("try-modal");
let lastModalTrigger = null;

function openTryModal(trigger) {
  lastModalTrigger = trigger || document.activeElement;
  if (studioLaunchLink) studioLaunchLink.href = `${STUDIO_BASE_URL}?lang=${activeLang}`;
  tryModal.hidden = false;
  document.body.classList.add("modal-open");
  setMenu(false);
  if (studioLaunchLink) studioLaunchLink.focus();
}

function closeTryModal() {
  if (tryModal.hidden) return;
  tryModal.hidden = true;
  document.body.classList.remove("modal-open");
  if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
    lastModalTrigger.focus();
  }
}

document.querySelectorAll("[data-open-try]").forEach((btn) => {
  btn.addEventListener("click", () => openTryModal(btn));
});
document.querySelectorAll("[data-close-try]").forEach((btn) => {
  btn.addEventListener("click", closeTryModal);
});
tryModal.addEventListener("click", (e) => {
  if (e.target === tryModal) closeTryModal();
});

// Nav border once scrolled
const nav = document.querySelector(".nav");
const onScroll = () => nav.classList.toggle("scrolled", scrollY > 8);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// Mobile menu
const menuBtn = document.querySelector(".menu-btn");
const menu = document.getElementById("mobile-menu");
function setMenu(open) {
  menuBtn.setAttribute("aria-expanded", String(open));
  menu.hidden = !open;
  menuBtn.setAttribute(
    "aria-label",
    activeLang === "tr" ? (open ? "Menüyü kapat" : "Menü") : open ? "Close menu" : "Menu"
  );
}
menuBtn.addEventListener("click", () => setMenu(menuBtn.getAttribute("aria-expanded") !== "true"));
menu.addEventListener("click", (e) => {
  if (e.target.closest("a")) setMenu(false);
});
addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeTryModal();
    setMenu(false);
  }
});
matchMedia("(min-width: 961px)").addEventListener("change", (e) => {
  if (e.matches) setMenu(false);
});

// Unified Custom Dropdown for #catalog-sort (matches Studio custom dropdowns)
let siteSortUi = null;
function initSiteCustomSort() {
  if (!sortSelectEl || siteSortUi) return;
  const wrap = el("div", { class: "csel" });
  const trigger = el(
    "button",
    { type: "button", class: "csel-trigger", "aria-haspopup": "listbox", "aria-expanded": "false" },
    `<span class="csel-lbl"></span><svg class="csel-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`
  );
  const menu = el("div", { class: "csel-menu", role: "listbox" });
  sortSelectEl.classList.add("sr-only");
  sortSelectEl.tabIndex = -1;
  sortSelectEl.parentNode.insertBefore(wrap, sortSelectEl);
  wrap.append(trigger, sortSelectEl, menu);
  siteSortUi = { wrap, trigger, lbl: trigger.querySelector(".csel-lbl"), menu };

  const close = () => {
    wrap.classList.remove("open");
    menu.classList.remove("open");
    trigger.setAttribute("aria-expanded", "false");
  };
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = !wrap.classList.contains("open");
    if (open) {
      syncSiteCustomSort();
      wrap.classList.add("open");
      menu.classList.add("open");
      trigger.setAttribute("aria-expanded", "true");
    } else close();
  });
  document.addEventListener("click", (e) => {
    if (!wrap.contains(e.target)) close();
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
}

function syncSiteCustomSort() {
  if (!siteSortUi) return;
  const opts = [...sortSelectEl.options];
  const cur = opts.find((o) => o.value === sortSelectEl.value) || opts[0];
  siteSortUi.lbl.textContent = cur ? cur.textContent : "";
  siteSortUi.trigger.setAttribute("aria-label", sortSelectEl.getAttribute("aria-label") || "Sort");
  siteSortUi.menu.innerHTML = "";
  for (const o of opts) {
    const b = el(
      "button",
      {
        type: "button",
        class: "csel-opt" + (o.value === sortSelectEl.value ? " selected" : ""),
        role: "option",
        "aria-selected": String(o.value === sortSelectEl.value),
      },
      `<span>${o.textContent}</span><svg class="csel-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`
    );
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (sortSelectEl.value !== o.value) {
        sortSelectEl.value = o.value;
        sortSelectEl.dispatchEvent(new Event("change", { bubbles: true }));
      }
      syncSiteCustomSort();
      siteSortUi.wrap.classList.remove("open");
      siteSortUi.menu.classList.remove("open");
      siteSortUi.trigger.setAttribute("aria-expanded", "false");
    });
    siteSortUi.menu.append(b);
  }
}

// Initialize
document.documentElement.classList.replace("no-js", "js");
initSiteCustomSort();
syncCatalogCounters();
buildBrandFilters();
buildCategoryFilters();
setLang(detectInitialLang(), false);
renderCatalog();

// Section highlight & scroll reveal
const links = [...document.querySelectorAll(".nav-links a")];
if ("IntersectionObserver" in window) {
  const byId = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
  const spy = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          links.forEach((a) => a.classList.toggle("active", a === byId.get(en.target.id)));
        }
      });
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  byId.forEach((_, id) => {
    const s = document.getElementById(id);
    if (s) spy.observe(s);
  });
  const heroSpy = new IntersectionObserver(
    ([en]) => {
      if (en.isIntersecting) links.forEach((a) => a.classList.remove("active"));
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  heroSpy.observe(document.querySelector(".hero-band"));

  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const items = document.querySelectorAll(
      ".sides .side, .sec-head, .buy-media, .buy-copy, .step, .metrics, .econ, .road"
    );
    const seen = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add("in");
            seen.unobserve(en.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.06 }
    );
    items.forEach((n) => {
      n.classList.add("reveal");
      seen.observe(n);
    });
  }
}
