/* ═══════════════════════════════════════════════════════════════
   FONTRIPPER — app.js
   Vanilla JS, no dependencies. Runs on file:// and http://.
   ═══════════════════════════════════════════════════════════════ */

'use strict';

/* ── Constants ─────────────────────────────────────────────── */
const PER_PAGE_DESKTOP = 30;
const PER_PAGE_MOBILE  = 20;
const MAX_PAIRS        = 20;
const HISTORY_TTL_MS   = 48 * 60 * 60 * 1000; // 48 hours
const STORAGE_PAIRS    = 'fr_pairs';
const STORAGE_HISTORY  = 'fr_history';
const STORAGE_PREFS    = 'fr_prefs';
const STORAGE_FAVS     = 'fr_favs';

/* ── State ─────────────────────────────────────────────────── */
const state = {
  filters: {
    category: 'all',
    style:    'all',
    source:   'all',
    variable: false,
    pre2010:  false,
    pl:       true,
    search:   ''
  },
  page:        1,
  previewText: '... ostatecznie przerodziły się w pełnoskalową, III Wojnę Światową',
  fontSize:    67,
  pairing:     [],      // up to 2 slugs
  favs:        [],      // saved font slugs
  expanded:    null,    // slug of expanded variant row
  view:        'browse'
};

/* ── Storage helpers ───────────────────────────────────────── */
const storage = {
  get: (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  },
  set: (key, val) => {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  },
  getPairs:   () => storage.get(STORAGE_PAIRS, []),
  savePairs:  (v) => storage.set(STORAGE_PAIRS, v),
  getHistory: () => storage.get(STORAGE_HISTORY, []),
  saveHistory:(v) => storage.set(STORAGE_HISTORY, v),
  getPrefs:   () => storage.get(STORAGE_PREFS, {}),
  getFavs:    () => storage.get(STORAGE_FAVS, []),
  saveFavs:   (v) => storage.set(STORAGE_FAVS, v)
};

/* ── Font CSS loader ───────────────────────────────────────── */
const loadedNames = new Set();   // slugs with the light, name-only preview
const cssRequests = new Map();   // url → promise, so a stylesheet is requested once

function loadCss(url) {
  if (!cssRequests.has(url)) {
    cssRequests.set(url, new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel  = 'stylesheet';
      link.href = url;
      link.onload  = resolve;
      link.onerror = () => {
        link.remove();
        cssRequests.delete(url);   // allow a retry, e.g. after going back online
        reject(new Error('Font CSS failed: ' + url));
      };
      document.head.appendChild(link);
    }));
  }
  return cssRequests.get(url);
}

// The light preview holds only the characters of the name, so it gets its own family name.
// Under the original name it would mix with the full font and leave gaps, e.g. in the pair view.
const NAME_PREFIX = 'fr-name ';
const nameFamily  = font => font.source === 'google' ? NAME_PREFIX + font.family : font.family;

function loadNamesCss(url) {
  if (!cssRequests.has(url)) {
    cssRequests.set(url, fetch(url).then(res => {
      if (!res.ok) throw new Error('Font CSS failed: ' + res.status);
      return res.text();
    }).then(css => {
      const style = document.createElement('style');
      style.textContent = css.replace(/font-family:\s*'/g, `font-family: '${NAME_PREFIX}`);
      document.head.appendChild(style);
    }).catch(err => {
      cssRequests.delete(url);
      throw err;
    }));
  }
  return cssRequests.get(url);
}

// Fonts in one request share one set of characters, so small groups keep the files small.
const NAMES_PER_REQUEST = 4;

// If a group fails, each of its fonts is tried on its own, so one bad entry cannot take the others down.
async function loadNames(fonts) {
  const todo   = fonts.filter(f => !loadedNames.has(f.slug));
  const google = todo.filter(f => f.source === 'google');
  const single = f => (f.source === 'google' ? loadNamesCss(getNamesUrl([f])) : loadCss(getFontPreviewUrl(f)))
    .then(() => loadedNames.add(f.slug), () => {});

  const jobs = todo.filter(f => f.source !== 'google').map(single);
  for (let i = 0; i < google.length; i += NAMES_PER_REQUEST) {
    const group = google.slice(i, i + NAMES_PER_REQUEST);
    jobs.push(loadNamesCss(getNamesUrl(group)).then(
      () => group.forEach(f => loadedNames.add(f.slug)),
      () => Promise.all(group.map(single))
    ));
  }
  await Promise.all(jobs);
}

async function showRowFont(row, font) {
  const el = row.querySelector('.font-name');
  const weight = getBaseWeight(font);
  // Wait for the font file itself, so the name does not flash in a fallback font
  try { await document.fonts.load(`${weight} 1em "${nameFamily(font)}"`, font.family); } catch {}
  el.style.fontWeight = weight;
  el.style.fontFamily = `"${nameFamily(font)}", serif`;
  el.classList.remove('loading');
}

/* ── Font site URL helper ──────────────────────────────────── */
function getFontSiteUrl(font) {
  if (font.source === 'google')
    return `https://fonts.google.com/specimen/${font.family.replace(/ /g, '+')}`;
  if (font.source === 'fontshare')
    return `https://www.fontshare.com/fonts/${font.slug}`;
  return '#';
}

/* ── Font DB query ─────────────────────────────────────────── */
function getFiltered() {
  const f = state.filters;
  return FONTS_DB.filter(font => {
    // Deduplicate (fonts.db.js has one Bebas Neue entry duplicated — guard)
    // Handled by slug uniqueness in render

    if (f.pl && !font.pl) return false;
    if (f.variable && !font.variable) return false;
    if (f.pre2010 && font.year >= 2010) return false;  // keep only year < 2010

    if (f.category !== 'all') {
      if (font.category !== f.category) return false;
    }

    if (f.style !== 'all' && !(font.style || []).includes(f.style)) return false;

    if (f.source !== 'all') {
      if (f.source === 'google' && font.source !== 'google') return false;
      if (f.source === 'independent' && font.source !== 'fontshare') return false;
    }

    if (f.search) {
      const q = f.search.toLowerCase();
      if (!font.family.toLowerCase().includes(q)) return false;
    }

    return true;
  // Deduplicate by slug
  }).filter((font, idx, arr) => arr.findIndex(x => x.slug === font.slug) === idx);
}

function perPage() {
  return window.innerWidth <= 768 ? PER_PAGE_MOBILE : PER_PAGE_DESKTOP;
}

/* ── Render: Font Grid ─────────────────────────────────────── */
function renderGrid() {
  const grid  = document.getElementById('font-grid');
  const fonts = getFiltered();
  const pp    = perPage();
  const total = fonts.length;
  const pages = Math.ceil(total / pp) || 1;
  if (state.page > pages) state.page = 1;

  const slice = fonts.slice((state.page - 1) * pp, state.page * pp);

  // Update count bar
  const countEl = document.getElementById('grid-count');
  if (countEl) {
    const srcLabel = { all: 'all sources', google: 'google fonts', independent: 'independent' }
                     [state.filters.source] || state.filters.source;
    countEl.innerHTML = `<strong>${total}</strong> fonts · ${srcLabel}`;
  }

  if (slice.length === 0) {
    grid.innerHTML = `<div class="grid-empty">No fonts match your filters.</div>`;
    document.getElementById('pagination').innerHTML = '';
    return;
  }

  grid.innerHTML = slice.map(font => renderRow(font)).join('');
  renderPagination(total, pages);

  const rows = [...grid.querySelectorAll('.font-row')];
  rows.forEach(row => {
    row.querySelector('.font-name').style.fontSize = state.fontSize + 'px';
  });
  loadNames(slice).then(() => rows.forEach((row, i) => showRowFont(row, slice[i])));

  // Variant rows (collapsed by default)
  grid.querySelectorAll('.font-variants').forEach(v => v.classList.remove('open'));
}

function renderRow(font) {
  const inPair  = state.pairing.includes(font.slug);
  const isFav   = state.favs.includes(font.slug);
  const srcLabel = { google: 'GF', fontshare: 'FSH' }[font.source] || font.source;

  const badges = [
    font.variable ? `<span class="badge badge-var">variable</span>` : '',
    font.pl       ? `<span class="badge badge-pl">PL</span>` : '',
    `<span class="badge badge-src">${srcLabel}</span>`
  ].join('');

  const styleTags = (font.style || []).slice(0,3)
    .map(s => `<span class="tag tag-style">${s}</span>`).join('');

  const variants = renderVariants(font);

  return `
    <div class="font-row ${inPair ? 'is-paired' : ''}"
         data-slug="${font.slug}"
         data-family="${font.family}">
      <div class="font-preview">
        <div class="font-name loading">${font.family}</div>
        <div class="font-info">
          <span class="tag tag-cat">${font.category}</span>
          ${styleTags}
          ${badges}
          <span class="tag tag-year">${font.year || ''}</span>
        </div>
      </div>
      <div class="font-row-actions">
        <button class="btn-expand" data-slug="${font.slug}" title="Variants">wt</button>
        <button class="btn-fav ${isFav ? 'active' : ''}"
                data-slug="${font.slug}" title="${isFav ? 'Remove from favourites' : 'Add to favourites'}">♥</button>
        <button class="btn-pair ${inPair ? 'active' : ''}"
                data-slug="${font.slug}" title="Add to pair">⊕</button>
        <a class="btn-visit" href="${getFontSiteUrl(font)}"
           target="_blank" rel="noopener"
           data-slug="${font.slug}" data-family="${font.family}">↗ visit</a>
      </div>
    </div>
    ${variants}`;
}

function renderVariants(font) {
  const weightNames = {
    100: 'Thin', 200: 'ExtraLight', 300: 'Light',
    400: 'Regular', 500: 'Medium', 600: 'SemiBold',
    700: 'Bold', 800: 'ExtraBold', 900: 'Black'
  };
  const weights = getFontWeights(font);

  const items = weights.map(w => `
    <div class="variant-item">
      <span class="variant-label">${weightNames[w] || w}</span>
      <span class="variant-sample"
            style="font-family:'${nameFamily(font)}', serif; font-weight:${w}">
        ${font.family}
      </span>
    </div>`).join('');

  return `<div class="font-variants" data-slug="${font.slug}">
    <div class="variant-list">${items}</div>
  </div>`;
}

/* ── Render: Pagination ────────────────────────────────────── */
function renderPagination(total, pages) {
  const pg = document.getElementById('pagination');
  if (pages <= 1) { pg.innerHTML = ''; return; }

  const cur = state.page;
  let html = '';

  html += `<button class="page-btn prev-next" data-page="${cur - 1}"
            ${cur === 1 ? 'disabled' : ''}>← prev</button>`;

  // Always show first, last, current ±1
  const shown = new Set([1, pages, cur, cur-1, cur+1].filter(p => p >= 1 && p <= pages));
  let prev = 0;
  [...shown].sort((a,b) => a-b).forEach(p => {
    if (prev && p - prev > 1) html += `<span class="page-ellipsis">…</span>`;
    html += `<button class="page-btn ${p === cur ? 'active' : ''}" data-page="${p}">${p}</button>`;
    prev = p;
  });

  html += `<button class="page-btn prev-next" data-page="${cur + 1}"
            ${cur === pages ? 'disabled' : ''}>next →</button>`;

  pg.innerHTML = html;
}

/* ── Render: Pair view ─────────────────────────────────────── */
function renderPairView() {
  const container = document.getElementById('pair-view-inner');
  const pairs     = storage.getPairs();
  const [slugH, slugT] = state.pairing;
  const fontH = slugH ? FONTS_DB.find(f => f.slug === slugH) : null;
  const fontT = slugT ? FONTS_DB.find(f => f.slug === slugT) : null;

  const savedHTML = pairs.length === 0
    ? '<div class="history-empty">No saved pairs yet.</div>'
    : `<div class="pair-saved-list">${pairs.map(p => `
        <div class="pair-saved-item">
          <div class="pair-saved-fonts">
            <div class="pair-saved-fname">${p.headerFont}</div>
            <div class="pair-saved-plus">+</div>
            <div class="pair-saved-fname">${p.textFont}</div>
          </div>
          <div class="pair-saved-actions">
            <button class="btn-load-pair" data-id="${p.id}">load</button>
            <button class="btn-del-pair" data-id="${p.id}" title="Remove">×</button>
          </div>
        </div>`).join('')}
      </div>`;

  if (!fontH && !fontT) {
    container.innerHTML = `
      <div class="pair-empty">
        <strong>No fonts selected</strong>
        Select two fonts using the ⊕ button in the grid.
      </div>
      <div class="pair-saved-section">
        <div class="pair-saved-title">saved pairs (${pairs.length}/${MAX_PAIRS})</div>
        ${savedHTML}
      </div>`;
    return;
  }

  const h = fontH || { family: '—', slug: '' };
  const t = fontT || { family: '—', slug: '' };
  const canSave = fontH && fontT && pairs.length < MAX_PAIRS;

  // Load preview fonts if needed
  [fontH, fontT].filter(Boolean).forEach(font => {
    loadCss(getFontPreviewUrl(font)).then(updatePairCanvas, () => {});
  });

  container.innerHTML = `
    <div class="pair-toolbar">
      <div class="pair-chip">
        <span class="pair-chip-label">header</span>
        <span class="pair-chip-name">${h.family}</span>
      </div>
      <div class="pair-mid">
        <button class="btn-invert" id="btn-invert">⇄ invert</button>
      </div>
      <div class="pair-chip">
        <span class="pair-chip-label">text</span>
        <span class="pair-chip-name">${t.family}</span>
      </div>
      <div class="pair-toolbar-right">
        <button class="btn-save-pair" id="btn-save-pair"
                ${!canSave ? 'disabled' : ''}>
          ${pairs.length >= MAX_PAIRS ? 'max pairs reached' : '+ save pair'}
        </button>
        <button class="btn-clear-pair" id="btn-clear-pair-page">× clear</button>
      </div>
    </div>

    <div class="pair-canvas" id="pair-canvas">
      <div class="pair-canvas-header"
           id="pair-h"
           style="font-family:'${h.family}', serif; font-size: 2.8rem;">
        Orzeł Koronny
      </div>
      <div class="pair-canvas-body"
           id="pair-t"
           style="font-family:'${t.family}', serif;">
        Symbol suwerenności, ciągłości i powrotu.<br>
        Orzeł Koronny towarzyszy ĐysBalans jako znak pochodzenia. Kontekst, nie dekoracja.<br>
        Przypomnienie skąd, po co i dla kogo.<br>
        Naród bez godła to pół narodu.
      </div>
    </div>

    <div class="pair-saved-section">
      <div class="pair-saved-title">saved pairs (${pairs.length}/${MAX_PAIRS})</div>
      ${savedHTML}
    </div>`;

  // Force canvas font update (fonts may already be loaded)
  updatePairCanvas();
}

function updatePairCanvas() {
  const [slugH, slugT] = state.pairing;
  const fontH = slugH ? FONTS_DB.find(f => f.slug === slugH) : null;
  const fontT = slugT ? FONTS_DB.find(f => f.slug === slugT) : null;
  const elH = document.getElementById('pair-h');
  const elT = document.getElementById('pair-t');
  if (elH && fontH) elH.style.fontFamily = `"${fontH.family}", serif`;
  if (elT && fontT) elT.style.fontFamily = `"${fontT.family}", serif`;
}

/* ── Render: Pair tray (topbar) ────────────────────────────── */
function renderPairTray() {
  const tray = document.getElementById('pair-tray');
  const [slugH, slugT] = state.pairing;
  const fH = slugH ? FONTS_DB.find(f => f.slug === slugH) : null;
  const fT = slugT ? FONTS_DB.find(f => f.slug === slugT) : null;

  if (!fH && !fT) { tray.innerHTML = ''; return; }

  tray.innerHTML = [
    fH ? `<span class="tray-chip">${fH.family}</span>` : '',
    (fH || fT) ? `<span class="tray-sep">+</span>` : '',
    fT ? `<span class="tray-chip">${fT.family}</span>` : '',
    fH && fT ? `<a class="tray-go" href="#/pair">open pair →</a>` : '',
    `<button class="tray-clear" id="tray-clear-btn" title="Clear selection">×</button>`
  ].join('');
}

/* ── Clear pairing selection ───────────────────────────────── */
function clearPairing() {
  state.pairing = [];
  document.querySelectorAll('.font-row.is-paired').forEach(row => {
    row.classList.remove('is-paired');
    const btn = row.querySelector('.btn-pair');
    if (btn) btn.classList.remove('active');
  });
  renderPairTray();
  savePrefs();
  if (state.view === 'pair') renderPairView();
}

/* ── Favourites ────────────────────────────────────────────── */
function toggleFav(slug) {
  const idx = state.favs.indexOf(slug);
  if (idx >= 0) {
    state.favs.splice(idx, 1);
  } else {
    state.favs.push(slug);
  }
  storage.saveFavs(state.favs);
  // Update any visible fav buttons for this slug
  document.querySelectorAll(`.btn-fav[data-slug="${slug}"]`).forEach(btn => {
    const isFav = state.favs.includes(slug);
    btn.classList.toggle('active', isFav);
    btn.title = isFav ? 'Remove from favourites' : 'Add to favourites';
  });
}

function renderFavs() {
  const container = document.getElementById('favs-inner');
  if (!container) return;
  const favFonts = state.favs
    .map(slug => FONTS_DB.find(f => f.slug === slug))
    .filter(Boolean);

  const listHTML = favFonts.length === 0
    ? `<div class="favs-empty">No favourites yet.<br>Use the ♥ button on any font to save it here.</div>`
    : `<div class="favs-list">
        ${favFonts.map(font => `
          <div class="favs-item">
            <span class="favs-cat">${font.category}</span>
            <span class="favs-family">${font.family}</span>
            <a class="favs-visit" href="${getFontSiteUrl(font)}"
               target="_blank" rel="noopener">↗ visit</a>
            <button class="favs-unfav" data-slug="${font.slug}" title="Remove">♥</button>
          </div>`).join('')}
      </div>
      <button class="btn-clear-favs" id="btn-clear-favs">clear all</button>`;

  container.innerHTML = `
    <div class="view-title">Favourites</div>
    <div class="view-subtitle">${favFonts.length} font${favFonts.length !== 1 ? 's' : ''} saved</div>
    ${listHTML}`;
}

/* ── Render: History view ──────────────────────────────────── */
function renderHistory() {
  const container = document.getElementById('history-inner');
  const history   = storage.getHistory()
    .filter(h => Date.now() - h.clickedAt < HISTORY_TTL_MS)
    .sort((a, b) => b.clickedAt - a.clickedAt);

  const listHTML = history.length === 0
    ? '<div class="history-empty">No fonts visited in the last 48 hours.</div>'
    : `<div class="history-list">
        ${history.map(h => `
          <div class="history-item">
            <span class="history-time">${formatTime(h.clickedAt)}</span>
            <span class="history-family">${h.family}</span>
            <a class="history-visit" href="${h.url}"
               target="_blank" rel="noopener">↗ visit</a>
          </div>`).join('')}
      </div>
      ${history.length > 0
        ? `<button class="btn-clear-history" id="btn-clear-history">clear history</button>`
        : ''}`;

  container.innerHTML = `
    <div class="view-title">History</div>
    <div class="view-subtitle">Fonts you visited in the last 48 hours</div>
    ${listHTML}`;
}

/* ── History helpers ───────────────────────────────────────── */
function recordHistory(font) {
  let history = storage.getHistory()
    .filter(h => Date.now() - h.clickedAt < HISTORY_TTL_MS);
  // Avoid duplicates within same day
  history = history.filter(h => h.slug !== font.slug ||
    Date.now() - h.clickedAt > 60 * 60 * 1000);
  history.push({ slug: font.slug, family: font.family,
                 url: getFontSiteUrl(font), clickedAt: Date.now() });
  storage.saveHistory(history);
}

function cleanHistory() {
  const h = storage.getHistory().filter(x => Date.now() - x.clickedAt < HISTORY_TTL_MS);
  storage.saveHistory(h);
}

function formatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  return isToday ? `Today ${time}` : `${d.toLocaleDateString('pl-PL')} ${time}`;
}

/* ── Router ────────────────────────────────────────────────── */
function route() {
  const hash = window.location.hash || '#/';

  document.getElementById('view-browse').hidden  = true;
  document.getElementById('view-pair').hidden    = true;
  document.getElementById('view-history').hidden = true;
  document.getElementById('view-favs').hidden    = true;

  document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));

  if (hash.startsWith('#/pair')) {
    state.view = 'pair';
    document.getElementById('view-pair').hidden = false;
    document.getElementById('nav-pair').classList.add('active');
    renderPairView();
  } else if (hash.startsWith('#/history')) {
    state.view = 'history';
    document.getElementById('view-history').hidden = false;
    document.getElementById('nav-history').classList.add('active');
    renderHistory();
  } else if (hash.startsWith('#/favs')) {
    state.view = 'favs';
    document.getElementById('view-favs').hidden = false;
    document.getElementById('nav-favs').classList.add('active');
    renderFavs();
  } else {
    state.view = 'browse';
    document.getElementById('view-browse').hidden = false;
    renderGrid();
  }
}

/* ── Show/hide sidebar (mobile) ────────────────────────────── */
function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-overlay').classList.add('visible');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('visible');
}

/* ── Pair management ───────────────────────────────────────── */
function togglePair(slug) {
  const idx = state.pairing.indexOf(slug);
  if (idx >= 0) {
    state.pairing.splice(idx, 1);
  } else {
    if (state.pairing.length >= 2) state.pairing.shift();
    state.pairing.push(slug);
  }
  renderPairTray();
  // Update visual state on any visible row
  document.querySelectorAll('.font-row').forEach(row => {
    const s = row.dataset.slug;
    row.classList.toggle('is-paired', state.pairing.includes(s));
    const btn = row.querySelector('.btn-pair');
    if (btn) btn.classList.toggle('active', state.pairing.includes(s));
  });
}

function savePair(headerFont, textFont) {
  let pairs = storage.getPairs();
  if (pairs.length >= MAX_PAIRS) return;
  pairs.push({
    id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2),
    headerFont, textFont, savedAt: Date.now()
  });
  storage.savePairs(pairs);
  renderPairView();
}

function deletePair(id) {
  const pairs = storage.getPairs().filter(p => p.id !== id);
  storage.savePairs(pairs);
  renderPairView();
}

function loadPair(id) {
  const pair = storage.getPairs().find(p => p.id === id);
  if (!pair) return;
  const fH = FONTS_DB.find(f => f.family === pair.headerFont);
  const fT = FONTS_DB.find(f => f.family === pair.textFont);
  state.pairing = [fH?.slug, fT?.slug].filter(Boolean);
  renderPairView();
  renderPairTray();
}

/* ── Pill filter helper ────────────────────────────────────── */
function setupPillGroup(containerId, filterKey) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.addEventListener('click', e => {
    const btn = e.target.closest('.pill');
    if (!btn) return;
    container.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    state.filters[filterKey] = btn.dataset.val;
    state.page = 1;
    if (state.view === 'browse') renderGrid();
  });
}

/* ── Load prefs from localStorage ─────────────────────────── */
function loadPrefs() {
  const prefs = storage.getPrefs();
  if (prefs.previewText) state.previewText = prefs.previewText;
  if (prefs.fontSize)    state.fontSize    = prefs.fontSize;
  if (prefs.filters)     Object.assign(state.filters, prefs.filters);
  if (prefs.pairing)     state.pairing = prefs.pairing;
  // Favs stored separately for independent persistence
  state.favs = storage.getFavs();
}

function savePrefs() {
  storage.set(STORAGE_PREFS, {
    previewText: state.previewText,
    fontSize:    state.fontSize,
    filters:     state.filters,
    pairing:     state.pairing
  });
}

/* ── Apply saved filter state to UI ───────────────────────── */
function syncFiltersToUI() {
  const f = state.filters;

  // pills
  [['pills-category', 'category'], ['pills-style', 'style'], ['pills-source', 'source']]
    .forEach(([id, key]) => {
      const container = document.getElementById(id);
      if (!container) return;
      container.querySelectorAll('.pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.val === f[key]);
      });
    });

  // toggles
  const tv = document.getElementById('toggle-variable');
  const tp = document.getElementById('toggle-pre2010');
  const tpl = document.getElementById('toggle-pl');
  if (tv)  tv.checked  = f.variable;
  if (tp)  tp.checked  = f.pre2010;
  if (tpl) tpl.checked = f.pl;

  // preview text & size
  const pt = document.getElementById('preview-text');
  const fs = document.getElementById('font-size');
  const sv = document.getElementById('size-val');
  if (pt) pt.value = state.previewText;
  if (fs) { fs.value = state.fontSize; if (sv) sv.textContent = state.fontSize + 'px'; }
  if (sv && !fs) sv.textContent = state.fontSize + 'px';
}

/* ── Events ────────────────────────────────────────────────── */
function setupEvents() {

  // Pill groups
  setupPillGroup('pills-category', 'category');
  setupPillGroup('pills-style',    'style');
  setupPillGroup('pills-source',   'source');

  // Toggles
  document.getElementById('toggle-variable')?.addEventListener('change', e => {
    state.filters.variable = e.target.checked; state.page = 1;
    if (state.view === 'browse') renderGrid();
  });
  document.getElementById('toggle-pre2010')?.addEventListener('change', e => {
    state.filters.pre2010 = e.target.checked; state.page = 1;
    if (state.view === 'browse') renderGrid();
  });
  document.getElementById('toggle-pl')?.addEventListener('change', e => {
    state.filters.pl = e.target.checked; state.page = 1;
    if (state.view === 'browse') renderGrid();
  });

  // Search
  let searchTimer;
  document.getElementById('search')?.addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.filters.search = e.target.value.trim();
      state.page = 1;
      if (state.view === 'browse') renderGrid();
    }, 240);
  });

  // Preview text — updates state only (used in pairing canvas)
  let previewTimer;
  document.getElementById('preview-text')?.addEventListener('input', e => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      state.previewText = e.target.value || '... ostatecznie przerodziły się w pełnoskalową, III Wojnę Światową';
      savePrefs();
      // Re-render pair canvas if open
      if (state.view === 'pair') renderPairView();
    }, 180);
  });

  // Font size
  document.getElementById('font-size')?.addEventListener('input', e => {
    state.fontSize = +e.target.value;
    document.getElementById('size-val').textContent = state.fontSize + 'px';
    document.querySelectorAll('.font-name').forEach(el => {
      el.style.fontSize = state.fontSize + 'px';
    });
    savePrefs();
  });

  // Font grid events (delegated)
  document.getElementById('font-grid')?.addEventListener('click', e => {

    // Pagination
    const pageBtn = e.target.closest('[data-page]');
    if (pageBtn && !pageBtn.disabled) {
      state.page = +pageBtn.dataset.page;
      renderGrid();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Fav button
    const favBtn = e.target.closest('.btn-fav');
    if (favBtn) { e.stopPropagation(); toggleFav(favBtn.dataset.slug); return; }

    // Pair button
    const pairBtn = e.target.closest('.btn-pair');
    if (pairBtn) { e.stopPropagation(); togglePair(pairBtn.dataset.slug); savePrefs(); return; }

    // Expand button
    const expandBtn = e.target.closest('.btn-expand');
    if (expandBtn) {
      e.stopPropagation();
      const slug = expandBtn.dataset.slug;
      const variantsEl = document.querySelector(`.font-variants[data-slug="${slug}"]`);
      if (!variantsEl) return;
      const isOpen = variantsEl.classList.contains('open');
      // Close any other open
      document.querySelectorAll('.font-variants.open').forEach(v => {
        v.classList.remove('open');
        const btn = document.querySelector(`.btn-expand[data-slug="${v.dataset.slug}"]`);
        if (btn) btn.classList.remove('open');
      });
      if (!isOpen) {
        variantsEl.classList.add('open');
        expandBtn.classList.add('open');
        const font = FONTS_DB.find(f => f.slug === slug);
        if (font) {
          // All weights, still only the characters of the name
          (font.source === 'google' ? loadNamesCss(getNamesUrl([font], true)) : loadCss(getFontPreviewUrl(font))).catch(() => {});
          variantsEl.querySelectorAll('.variant-sample').forEach(s => {
            s.style.fontFamily = `"${nameFamily(font)}", serif`;
          });
        }
      }
      return;
    }

    // Visit link (record history)
    const visitLink = e.target.closest('.btn-visit');
    if (visitLink) {
      const slug   = visitLink.dataset.slug;
      const family = visitLink.dataset.family;
      const font   = FONTS_DB.find(f => f.slug === slug);
      if (font) recordHistory(font);
      return; // let browser follow the link
    }

    // Click on row body = visit
    const row = e.target.closest('.font-row');
    if (row && !e.target.closest('button') && !e.target.closest('a')) {
      const font = FONTS_DB.find(f => f.slug === row.dataset.slug);
      if (font) {
        recordHistory(font);
        window.open(getFontSiteUrl(font), '_blank', 'noopener');
      }
    }
  });

  // Pagination (delegated on pagination div)
  document.getElementById('pagination')?.addEventListener('click', e => {
    const btn = e.target.closest('.page-btn');
    if (!btn || btn.disabled || btn.classList.contains('active')) return;
    state.page = +btn.dataset.page;
    renderGrid();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Pair view events (delegated)
  document.getElementById('pair-view-inner')?.addEventListener('click', e => {
    // Invert — explicit swap, robust closest check
    if (e.target.closest('#btn-invert')) {
      const [a, b] = state.pairing;
      state.pairing = [b, a].filter(Boolean);
      renderPairView();
      renderPairTray();
      return;
    }
    // Save pair
    if (e.target.closest('#btn-save-pair')) {
      const [slugH, slugT] = state.pairing;
      const fH = FONTS_DB.find(f => f.slug === slugH);
      const fT = FONTS_DB.find(f => f.slug === slugT);
      if (fH && fT) savePair(fH.family, fT.family);
      return;
    }
    // Clear pair (from pair page)
    if (e.target.closest('#btn-clear-pair-page')) {
      clearPairing();
      return;
    }
    const loadBtn = e.target.closest('.btn-load-pair');
    if (loadBtn) { loadPair(loadBtn.dataset.id); return; }
    const delBtn = e.target.closest('.btn-del-pair');
    if (delBtn) { deletePair(delBtn.dataset.id); return; }
  });

  // Pair tray clear button (delegated on tray container)
  document.getElementById('pair-tray')?.addEventListener('click', e => {
    if (e.target.closest('#tray-clear-btn')) clearPairing();
  });

  // History events
  document.getElementById('history-inner')?.addEventListener('click', e => {
    if (e.target.id === 'btn-clear-history') {
      storage.saveHistory([]);
      renderHistory();
    }
  });

  // Favs view events
  document.getElementById('favs-inner')?.addEventListener('click', e => {
    const unfavBtn = e.target.closest('.favs-unfav');
    if (unfavBtn) { toggleFav(unfavBtn.dataset.slug); renderFavs(); return; }
    if (e.target.id === 'btn-clear-favs') {
      state.favs = [];
      storage.saveFavs(state.favs);
      renderFavs();
    }
  });

  // Other sources accordion
  document.getElementById('other-src-toggle')?.addEventListener('click', () => {
    document.getElementById('other-src-toggle').classList.toggle('open');
    document.getElementById('other-src-list').classList.toggle('open');
  });

  // Sidebar toggle (mobile)
  document.getElementById('filter-toggle')?.addEventListener('click', openSidebar);
  document.getElementById('sidebar-overlay')?.addEventListener('click', closeSidebar);

  // Router
  window.addEventListener('hashchange', route);

  // Resize: re-render grid if column count changes
  let lastMobile = window.innerWidth <= 768;
  window.addEventListener('resize', () => {
    const isMobile = window.innerWidth <= 768;
    if (isMobile !== lastMobile) {
      lastMobile = isMobile;
      state.page = 1;
      if (state.view === 'browse') renderGrid();
    }
  });
}

/* ── Init ──────────────────────────────────────────────────── */
function init() {
  cleanHistory();
  loadPrefs();
  syncFiltersToUI();
  setupEvents();
  route();
}

document.addEventListener('DOMContentLoaded', init);
