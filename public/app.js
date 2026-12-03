import {
  NHL_TEAMS,
  PRODUCT_FAMILIES,
  POPULAR_SETS,
  COMMON_VARIANTS,
  CARD_MATERIALS,
  CARD_FINISHES,
  PATCH_TYPES,
  DEFAULT_SIG_VARIATIONS,
  PT_SIZES,
  SLEEVE_TYPES,
  HOLDER_TYPES,
  PROTECTION_TYPES,
  DEFAULT_SETTINGS,
  FIELD_LIST_META,
  evaluateProtectionRules,
  findProductFamily,
  formatProtection,
  getMemberStockDefault,
  inferCardFormat,
  parsePlayersList,
  generateSeasons,
  SURFACE_FLAWS,
  ACQUISITION_SOURCES
} from './shared-data.js';
import {
  isTokenForgeJson,
  parseTokenForgeJson,
  parseTokenForgeCss,
  exportToTokenForgeJson
} from './tokenforge-bridge.js';
import { initStudioModules } from './studio-modules.js';
import { initAiAndExtra } from './ai-and-extra.js';
import { initV4Studio } from './v4-studio.js';

let studio = null;
let aiExtra = null;
let v4Studio = null;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const state = {
  activeTab: 'inventory', // 'inventory' | 'dupes' | 'sets' | 'pc'
  viewFilter: 'all',
  q: '',
  season: '',
  set_family: '',
  set_name: '',
  team: '',
  material: '',
  protection: '',
  location: '',
  cards: [],
  cardsById: new Map(),
  selectedIds: new Set(),
  summary: null,
  settings: structuredClone(DEFAULT_SETTINGS),
  draftRules: [],
  playerTeamMap: new Map(),
  matches: [],
  exactMatch: null,
  notDupeOpen: false,
  notDupeReason: '',
  showSetGaps: true,
  setsMode: 'tiles',
  filmstripSelectedId: null,
  flippedCardIds: new Set(),
  compareSide: 'front',
  quickPhotoTarget: null,
  fieldListsData: null,
  activeFieldListKey: 'card_formats',
  activePcPlayer: '',
  bulkEditCards: [],
  ptTargetSelectId: 'in-pt',
  pxPerMm: null
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

async function api(path, options = {}) {
  const init = {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  };
  if (init.body && typeof init.body !== 'string') {
    init.body = JSON.stringify(init.body);
  }
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMoney(v) {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return '$' + n.toLocaleString(undefined, { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// --- Toast & Undo ---
let toastTimer;
function showToast(message, { undo } = {}) {
  const region = $('#toast-region');
  region.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'toast';
  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);

  if (undo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Undo';
    btn.addEventListener('click', async () => {
      clearTimeout(toastTimer);
      region.innerHTML = '';
      try {
        await undo();
        await refreshAll();
        showToast('Undone.');
      } catch (err) {
        showToast(`Undo failed: ${err.message}`);
      }
    });
    el.appendChild(btn);
  }

  region.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    region.innerHTML = '';
  }, undo ? 6500 : 3400);
}

// --- Dialog light-dismiss fallback (Safari) ---
function setupDialogs() {
  for (const dialog of $$('dialog.app-dialog')) {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (isDialogContent) return;
        dialog.close();
      });
    }
  }

  document.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close-dialog]');
    if (closeBtn) {
      const dlg = document.getElementById(closeBtn.dataset.closeDialog);
      if (dlg && dlg.open) dlg.close();
    }
  });
}

// --- Themes, Style Systems, TokenForge & Scroll-State Header ---
const STYLE_SYSTEMS = [
  { id: 'ledger', name: 'Rink Ledger', desc: 'Clean modern card desk & crisp tables', preview: 'A' },
  { id: 'glass', name: 'Arena Glass', desc: 'Frosted translucent panes, soft glow & ambient depth', preview: '✦' },
  { id: 'cyberprism', name: 'Allure Prism', desc: 'Iridescent chrome bevels, refractor rim light & glossy pills', preview: '◈' },
  { id: 'rinkside', name: 'Jumbotron', desc: 'Arena scoreboard headers, LED stat counters & rink-board trim', preview: 'LIVE' },
  { id: 'museum', name: 'Curator Museum', desc: 'Editorial serif headings, gallery whitespace & placard labels', preview: 'Mu' },
  { id: 'brutalist', name: '90s Card Shop', desc: 'Bold ink borders, hard offset shadows & retro sticker tags', preview: '90s' },
  { id: 'vintage', name: 'Vintage Binder', desc: 'Classic heritage serif, double-rule frames & 3-ring binder edge', preview: 'Vf' },
  { id: 'desk', name: 'Tactile Card Mat', desc: 'Warm cutting-mat feel, recessed wells & stitched borders', preview: 'Mat' },
  { id: 'terminal', name: 'Pro Grader', desc: 'Monospace slab spec sheet, sharp corners & subtle grid', preview: '>_' },
  { id: 'swiss', name: 'Swiss Checklist', desc: 'Razor-sharp 0px grid, bold grotesk weight & stark index rules', preview: 'CH' }
];

const UI_THEMES = [
  { id: 'ice', name: 'Rink Ice', desc: 'Crisp arena blue', dots: ['#f4f6f9', '#1552b8', '#f59e0b'] },
  { id: 'flames', name: 'Flames C of Red', desc: 'Calgary crimson & gold', dots: ['#faf5f2', '#b91c2e', '#d97706'] },
  { id: 'vintage', name: 'Original Six', desc: 'OPC cream & heritage green', dots: ['#f4efe6', '#166534', '#d97706'] },
  { id: 'allure', name: 'Allure Chrome', desc: 'Prism violet & obsidian', dots: ['#f4f2fa', '#6d28d9', '#f472b6'] },
  { id: 'frost', name: 'Nordic Frost', desc: 'Glacial cyan-teal', dots: ['#eef7f8', '#0e7490', '#f59e0b'] },
  { id: 'rose', name: 'Arena Rose', desc: 'Blush ivory & berry', dots: ['#faf3f6', '#be185d', '#f59e0b'] },
  { id: 'mono', name: 'High Contrast', desc: '7:1+ sharp ink ledger', dots: ['#ffffff', '#111114', '#767682'] }
];

const DEFAULT_UI_PREFS = {
  styleSystem: 'ledger',
  theme: 'ice',
  customColors: {},
  customTokens: {},
  density: 'comfortable',
  corners: 'rounded',
  layout: 'table',
  intakeCollapsed: false,
  showColStock: true,
  showColProt: true,
  showColBox: true,
  autoHideHeader: true,
  styleQuirks: true,
  financeMode: false,
  simpleMode: true
};

const ALL_CUSTOM_COLOR_VARS = [
  '--bg',
  '--surface',
  '--surface-subtle',
  '--text',
  '--text-muted',
  '--border',
  '--border-strong',
  '--accent',
  '--accent-text',
  '--accent-soft',
  '--accent-hover',
  '--dupe-border',
  '--danger',
  '--pc-text'
];

const ALL_CUSTOM_TOKEN_VARS = [
  '--font-display',
  '--font-body',
  '--font-mono',
  '--radius',
  '--radius-sm',
  '--shadow'
];

function cssColorToHex(colorStr) {
  const probe = document.createElement('span');
  probe.style.color = colorStr;
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  const m = resolved.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return '#1552b8';
  return (
    '#' +
    [m[1], m[2], m[3]]
      .map((n) => Number(n).toString(16).padStart(2, '0'))
      .join('')
  );
}

function downloadJsonFile(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let uiPrefs = { ...DEFAULT_UI_PREFS, customColors: {}, customTokens: {} };

function loadUiPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem('rinkbox-ui-prefs') || '{}');
    uiPrefs = {
      ...DEFAULT_UI_PREFS,
      ...raw,
      customColors: { ...(raw.customColors || {}) },
      customTokens: { ...(raw.customTokens || {}) }
    };
  } catch {
    uiPrefs = { ...DEFAULT_UI_PREFS, customColors: {}, customTokens: {} };
  }
}

function saveUiPrefs() {
  try {
    localStorage.setItem('rinkbox-ui-prefs', JSON.stringify(uiPrefs));
  } catch {}
}

function syncColorPickersToComputed() {
  const cs = getComputedStyle(document.documentElement);
  for (const input of $$('[data-color-var]')) {
    const varName = input.dataset.colorVar;
    const raw = uiPrefs.customColors?.[varName] || cs.getPropertyValue(varName).trim();
    if (raw) input.value = cssColorToHex(raw);
  }
}

function applyUiPrefs() {
  const root = document.documentElement;
  if (uiPrefs.styleSystem && uiPrefs.styleSystem !== 'ledger') root.dataset.style = uiPrefs.styleSystem;
  else delete root.dataset.style;

  if (uiPrefs.theme && uiPrefs.theme !== 'ice') root.dataset.theme = uiPrefs.theme;
  else delete root.dataset.theme;

  // Apply or clear direct custom color overrides independently of style system
  for (const v of ALL_CUSTOM_COLOR_VARS) {
    if (uiPrefs.customColors?.[v]) root.style.setProperty(v, uiPrefs.customColors[v]);
    else root.style.removeProperty(v);
  }

  // Apply or clear Token Forge typography/radius/shadow token overrides
  for (const v of ALL_CUSTOM_TOKEN_VARS) {
    if (uiPrefs.customTokens?.[v]) root.style.setProperty(v, uiPrefs.customTokens[v]);
    else root.style.removeProperty(v);
  }

  if (uiPrefs.density && uiPrefs.density !== 'comfortable') root.dataset.density = uiPrefs.density;
  else delete root.dataset.density;

  if (uiPrefs.corners && uiPrefs.corners !== 'rounded') root.dataset.corners = uiPrefs.corners;
  else delete root.dataset.corners;

  if (uiPrefs.autoHideHeader) root.dataset.autoHideHeader = '1';
  else {
    delete root.dataset.autoHideHeader;
    $('.app-header')?.classList.remove('is-hidden');
  }

  if (uiPrefs.styleQuirks !== false) root.dataset.quirks = '1';
  else delete root.dataset.quirks;

  if (uiPrefs.financeMode) root.dataset.finance = '1';
  else delete root.dataset.finance;

  const isSimple = uiPrefs.simpleMode !== false;
  if (isSimple) root.dataset.simple = '1';
  else delete root.dataset.simple;

  const simpleBtn = $('#btn-toggle-simple-ui');
  if (simpleBtn) {
    simpleBtn.textContent = isSimple ? 'Simple UI' : 'Full UI';
    simpleBtn.setAttribute('aria-pressed', String(isSimple));
    simpleBtn.classList.toggle('is-active', isSimple);
  }
  const extraDetails = $('#intake-extra-details');
  if (extraDetails) {
    extraDetails.open = !isSimple;
  }

  const table = $('#cards-table');
  if (table) {
    table.classList.toggle('hide-col-stock', !uiPrefs.showColStock);
    table.classList.toggle('hide-col-prot', !uiPrefs.showColProt);
    table.classList.toggle('hide-col-box', !uiPrefs.showColBox);
  }

  const body = $('#intake-body');
  const toggleBtn = $('#btn-toggle-intake');
  if (body && toggleBtn) {
    body.hidden = Boolean(uiPrefs.intakeCollapsed);
    toggleBtn.setAttribute('aria-expanded', String(!uiPrefs.intakeCollapsed));
  }

  for (const btn of $$('[data-layout-mode]')) {
    const active = btn.dataset.layoutMode === uiPrefs.layout;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  for (const r of $$('input[name="ui-style"]')) r.checked = r.value === uiPrefs.styleSystem;
  for (const r of $$('input[name="ui-theme"]')) r.checked = r.value === uiPrefs.theme;
  for (const r of $$('input[name="ui-density"]')) r.checked = r.value === uiPrefs.density;
  for (const r of $$('input[name="ui-corners"]')) r.checked = r.value === uiPrefs.corners;
  if ($('#opt-col-stock')) $('#opt-col-stock').checked = Boolean(uiPrefs.showColStock);
  if ($('#opt-col-prot')) $('#opt-col-prot').checked = Boolean(uiPrefs.showColProt);
  if ($('#opt-col-box')) $('#opt-col-box').checked = Boolean(uiPrefs.showColBox);
  if ($('#opt-auto-hide-header')) $('#opt-auto-hide-header').checked = Boolean(uiPrefs.autoHideHeader);
  if ($('#opt-style-quirks')) $('#opt-style-quirks').checked = uiPrefs.styleQuirks !== false;
  if ($('#opt-finance-mode')) $('#opt-finance-mode').checked = Boolean(uiPrefs.financeMode);
  if ($('#opt-simple-mode')) $('#opt-simple-mode').checked = uiPrefs.simpleMode !== false;

  if (state.cards.length) {
    $('#table-wrapper').hidden = uiPrefs.layout !== 'table';
    $('#cards-grid-view').hidden = uiPrefs.layout !== 'grid';
    $('#cards-filmstrip-view').hidden = uiPrefs.layout !== 'filmstrip';
    if ($('#cards-shelf-view')) $('#cards-shelf-view').hidden = uiPrefs.layout !== 'shelf';
    if ($('#cards-compact-view')) $('#cards-compact-view').hidden = uiPrefs.layout !== 'compact';
  }

  syncColorPickersToComputed();
}

function setupThemeControl() {
  const meta = $('meta[name="color-scheme"]');
  const radios = $$('input[name="theme-mode"]');

  // Render Style System cards
  const styleGrid = $('#style-system-grid');
  if (styleGrid) {
    styleGrid.innerHTML = STYLE_SYSTEMS.map(
      (s) => `
      <label class="theme-swatch">
        <input type="radio" name="ui-style" value="${s.id}">
        <span class="theme-swatch-head">
          <span>${escapeHtml(s.name)}</span>
          <span class="badge badge-neutral" aria-hidden="true">${escapeHtml(s.preview)}</span>
        </span>
        <span class="theme-swatch-desc">${escapeHtml(s.desc)}</span>
      </label>
    `
    ).join('');
  }

  // Render visual theme swatch cards
  const swatchGrid = $('#theme-swatch-grid');
  if (swatchGrid) {
    swatchGrid.innerHTML = UI_THEMES.map(
      (t) => `
      <label class="theme-swatch">
        <input type="radio" name="ui-theme" value="${t.id}">
        <span class="theme-swatch-head">
          <span>${escapeHtml(t.name)}</span>
          <span class="theme-swatch-dots" aria-hidden="true">
            ${t.dots.map((c) => `<span class="swatch-dot" style="background:${c}"></span>`).join('')}
          </span>
        </span>
        <span class="theme-swatch-desc">${escapeHtml(t.desc)}</span>
      </label>
    `
    ).join('');
  }

  function syncColorSchemeUI() {
    let stored = null;
    try {
      stored = localStorage.getItem('color-scheme');
    } catch {}
    const mode = stored === 'light' || stored === 'dark' ? stored : 'system';
    meta.content = mode === 'system' ? 'light dark' : mode;
    for (const r of radios) r.checked = r.value === mode;
  }

  for (const r of radios) {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      const mode = r.value;
      meta.content = mode === 'system' ? 'light dark' : mode;
      try {
        if (mode === 'system') localStorage.removeItem('color-scheme');
        else localStorage.setItem('color-scheme', mode);
      } catch {}
      syncColorPickersToComputed();
    });
  }

  for (const r of $$('input[name="ui-style"]')) {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      uiPrefs.styleSystem = r.value;
      // Clear Token Forge shape/font token overrides so the chosen Style System shines cleanly
      uiPrefs.customTokens = {};
      saveUiPrefs();
      applyUiPrefs();
    });
  }

  for (const r of $$('input[name="ui-theme"]')) {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      uiPrefs.theme = r.value;
      uiPrefs.customColors = {};
      saveUiPrefs();
      applyUiPrefs();
    });
  }

  // Direct color pickers (independent color scheme tweaking)
  for (const picker of $$('[data-color-var]')) {
    picker.addEventListener('input', (e) => {
      const varName = picker.dataset.colorVar;
      uiPrefs.customColors = { ...(uiPrefs.customColors || {}), [varName]: e.target.value };
      document.documentElement.style.setProperty(varName, e.target.value);
      saveUiPrefs();
    });
  }

  $('#btn-clear-custom-colors')?.addEventListener('click', () => {
    uiPrefs.customColors = {};
    uiPrefs.customTokens = {};
    saveUiPrefs();
    applyUiPrefs();
    showToast('Cleared custom color & token overrides.');
  });

  const getCurrentColorMode = () => {
    try {
      return localStorage.getItem('color-scheme') || 'system';
    } catch {
      return 'system';
    }
  };

  function applyTokenForgeImport(parsed) {
    const colorCount = Object.keys(parsed.customColors || {}).length;
    const tokenCount = Object.keys(parsed.customTokens || {}).length;
    if (colorCount + tokenCount === 0) {
      throw new Error('No Token Forge CSS variables or color tokens found.');
    }
    uiPrefs.customColors = { ...(parsed.customColors || {}) };
    uiPrefs.customTokens = { ...(parsed.customTokens || {}) };
    if (parsed.styleSystem) uiPrefs.styleSystem = parsed.styleSystem;
    if (parsed.colorMode === 'dark' || parsed.colorMode === 'light') {
      try {
        localStorage.setItem('color-scheme', parsed.colorMode);
      } catch {}
      syncColorSchemeUI();
    }
    saveUiPrefs();
    applyUiPrefs();
    const styleLabel = STYLE_SYSTEMS.find((s) => s.id === uiPrefs.styleSystem)?.name || uiPrefs.styleSystem;
    showToast(`Applied Token Forge (${colorCount} colors, ${tokenCount} tokens · ${styleLabel})!`);
  }

  $('#btn-export-colors-only')?.addEventListener('click', () => {
    downloadJsonFile(`rinkbox-colors-${uiPrefs.theme}.json`, {
      app: 'RinkBox',
      type: 'color-scheme',
      version: 1,
      basePalette: uiPrefs.theme,
      colorMode: getCurrentColorMode(),
      customColors: uiPrefs.customColors || {}
    });
    showToast('Exported color scheme JSON.');
  });

  $('#btn-export-full-theme')?.addEventListener('click', () => {
    downloadJsonFile(`rinkbox-theme-${uiPrefs.styleSystem}-${uiPrefs.theme}.json`, {
      app: 'RinkBox',
      type: 'full-theme',
      version: 2,
      colorScheme: {
        basePalette: uiPrefs.theme,
        colorMode: getCurrentColorMode(),
        customColors: uiPrefs.customColors || {}
      },
      style: {
        styleSystem: uiPrefs.styleSystem,
        customTokens: uiPrefs.customTokens || {},
        density: uiPrefs.density,
        corners: uiPrefs.corners,
        layout: uiPrefs.layout,
        autoHideHeader: uiPrefs.autoHideHeader,
        showColStock: uiPrefs.showColStock,
        showColProt: uiPrefs.showColProt,
        showColBox: uiPrefs.showColBox
      }
    });
    showToast('Exported full theme JSON.');
  });

  $('#btn-export-tokenforge')?.addEventListener('click', () => {
    const cs = getComputedStyle(document.documentElement);
    const colors = {};
    for (const v of ALL_CUSTOM_COLOR_VARS) {
      const raw = uiPrefs.customColors?.[v] || cs.getPropertyValue(v).trim();
      if (raw) colors[v] = cssColorToHex(raw);
    }
    const mode =
      getCurrentColorMode() === 'dark' ||
      (getCurrentColorMode() === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)
        ? 'dark'
        : 'light';
    const tfJson = exportToTokenForgeJson({
      colors,
      styleSystem: uiPrefs.styleSystem,
      colorMode: mode,
      radiusCard: uiPrefs.customTokens?.['--radius'] || cs.getPropertyValue('--radius').trim() || '10px',
      radiusBtn: uiPrefs.customTokens?.['--radius-sm'] || cs.getPropertyValue('--radius-sm').trim() || '6px',
      shadowCard: uiPrefs.customTokens?.['--shadow'] || cs.getPropertyValue('--shadow').trim() || 'none',
      fontDisplay: uiPrefs.customTokens?.['--font-display'] || cs.getPropertyValue('--font-display').trim() || 'system-ui, sans-serif',
      fontBody: uiPrefs.customTokens?.['--font-body'] || cs.getPropertyValue('--font-body').trim() || 'system-ui, sans-serif',
      fontMono: uiPrefs.customTokens?.['--font-mono'] || cs.getPropertyValue('--font-mono').trim() || 'ui-monospace, monospace'
    });
    downloadJsonFile(`rinkbox-${uiPrefs.styleSystem}-${uiPrefs.theme}.tokenforge.json`, tfJson);
    showToast('Exported Token Forge JSON (re-importable in Token Forge!).');
  });

  $('#import-theme-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = (await file.text()).trim();
      const isCss = file.name.toLowerCase().endsWith('.css') || !text.startsWith('{');
      if (isCss) {
        applyTokenForgeImport(parseTokenForgeCss(text));
        return;
      }
      const data = JSON.parse(text);
      if (isTokenForgeJson(data)) {
        applyTokenForgeImport(parseTokenForgeJson(data));
        return;
      }
      const scheme = data.type === 'full-theme' ? data.colorScheme || {} : data;
      if (scheme.basePalette) uiPrefs.theme = scheme.basePalette;
      uiPrefs.customColors = scheme.customColors && typeof scheme.customColors === 'object' ? { ...scheme.customColors } : {};
      if (scheme.colorMode) {
        try {
          if (scheme.colorMode === 'system') localStorage.removeItem('color-scheme');
          else localStorage.setItem('color-scheme', scheme.colorMode);
        } catch {}
        syncColorSchemeUI();
      }
      if (data.type === 'full-theme' && data.style) {
        const { customTokens, ...restStyle } = data.style;
        Object.assign(uiPrefs, restStyle);
        uiPrefs.customTokens = customTokens && typeof customTokens === 'object' ? { ...customTokens } : {};
      }
      saveUiPrefs();
      applyUiPrefs();
      if (uiPrefs.layout === 'grid') renderBinderGrid(state.cards);
      else if (uiPrefs.layout === 'filmstrip') renderFilmstripView(state.cards);
      showToast(data.type === 'full-theme' ? 'Imported full theme!' : 'Imported color scheme!');
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    }
  });

  $('#btn-apply-tf-paste')?.addEventListener('click', () => {
    const raw = ($('#tf-paste-input')?.value || '').trim();
    if (!raw) {
      showToast('Paste Token Forge JSON or tokens.css first.');
      return;
    }
    try {
      if (raw.startsWith('{')) {
        const data = JSON.parse(raw);
        if (isTokenForgeJson(data)) {
          applyTokenForgeImport(parseTokenForgeJson(data));
        } else {
          throw new Error('JSON does not look like a Token Forge export.');
        }
      } else {
        applyTokenForgeImport(parseTokenForgeCss(raw));
      }
      $('#tf-paste-input').value = '';
    } catch (err) {
      showToast(`Token Forge parse error: ${err.message}`);
    }
  });

  for (const r of $$('input[name="ui-density"]')) {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      uiPrefs.density = r.value;
      saveUiPrefs();
      applyUiPrefs();
    });
  }

  for (const r of $$('input[name="ui-corners"]')) {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      uiPrefs.corners = r.value;
      saveUiPrefs();
      applyUiPrefs();
    });
  }

  for (const [id, key] of [
    ['#opt-col-stock', 'showColStock'],
    ['#opt-col-prot', 'showColProt'],
    ['#opt-col-box', 'showColBox'],
    ['#opt-auto-hide-header', 'autoHideHeader'],
    ['#opt-style-quirks', 'styleQuirks'],
    ['#opt-finance-mode', 'financeMode'],
    ['#opt-simple-mode', 'simpleMode']
  ]) {
    $(id)?.addEventListener('change', (e) => {
      uiPrefs[key] = e.target.checked;
      saveUiPrefs();
      applyUiPrefs();
    });
  }

  $('#btn-toggle-intake')?.addEventListener('click', () => {
    uiPrefs.intakeCollapsed = !uiPrefs.intakeCollapsed;
    saveUiPrefs();
    applyUiPrefs();
  });

  $('#btn-toggle-simple-ui')?.addEventListener('click', () => {
    uiPrefs.simpleMode = uiPrefs.simpleMode === false;
    saveUiPrefs();
    applyUiPrefs();
    showToast(uiPrefs.simpleMode ? 'Switched to Simple / Calm UI.' : 'Switched to Full Studio UI.');
  });

  $('#btn-toggle-more-filters')?.addEventListener('click', () => {
    const bar = $('.filter-bar');
    if (!bar) return;
    const expanded = bar.classList.toggle('filters-expanded');
    const btn = $('#btn-toggle-more-filters');
    btn.setAttribute('aria-expanded', String(expanded));
    btn.textContent = expanded ? 'Filters ▴' : 'Filters ▾';
  });

  // Close header Tools dropdown automatically when a menu item is clicked or user clicks outside
  const toolsMenu = $('#header-tools-menu');
  if (toolsMenu) {
    toolsMenu.addEventListener('click', (e) => {
      if (e.target.closest('.menu-item')) {
        toolsMenu.open = false;
      }
    });
    document.addEventListener('click', (e) => {
      if (toolsMenu.open && !toolsMenu.contains(e.target)) {
        toolsMenu.open = false;
      }
    });
  }

  for (const btn of $$('[data-layout-mode]')) {
    btn.addEventListener('click', () => {
      uiPrefs.layout = btn.dataset.layoutMode;
      saveUiPrefs();
      applyUiPrefs();
      if (uiPrefs.layout === 'grid') renderBinderGrid(state.cards);
      else if (uiPrefs.layout === 'filmstrip') renderFilmstripView(state.cards);
      else if (uiPrefs.layout === 'shelf') renderShelfView(state.cards);
      else if (uiPrefs.layout === 'compact') renderCompactView(state.cards);
    });
  }

  $('#btn-reset-ui-prefs')?.addEventListener('click', () => {
    uiPrefs = { ...DEFAULT_UI_PREFS, customColors: {}, customTokens: {} };
    saveUiPrefs();
    try { localStorage.removeItem('color-scheme'); } catch {}
    syncColorSchemeUI();
    applyUiPrefs();
    showToast('Reset style system, colors, and display options to defaults.');
  });

  // Scroll-state auto-hide header fallback for browsers without container-type: scroll-state
  if (!CSS.supports('container-type', 'scroll-state')) {
    const bar = $('.app-header');
    let lastY = window.scrollY;
    window.addEventListener(
      'scroll',
      () => {
        if (!uiPrefs.autoHideHeader || !bar) return;
        const y = Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight));
        if (y === lastY) return;
        bar.classList.toggle('is-hidden', y > lastY && y > bar.offsetHeight);
        lastY = y;
      },
      { passive: true }
    );
  }

  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') syncColorSchemeUI();
    if (e.key === 'rinkbox-ui-prefs') {
      loadUiPrefs();
      applyUiPrefs();
    }
  });

  loadUiPrefs();
  syncColorSchemeUI();
  applyUiPrefs();
}

// --- Static Datalists & Selects ---
function materialOptionsHtml(firstOpt) {
  const opts = firstOpt ? [`<option value="${firstOpt.value}">${escapeHtml(firstOpt.label)}</option>`] : [];
  for (const m of CARD_MATERIALS) {
    opts.push(`<option value="${escapeHtml(m.value)}">${escapeHtml(m.label)}</option>`);
  }
  return opts.join('');
}

function ptOptionsHtml(firstOpt) {
  const opts = firstOpt ? [`<option value="${firstOpt.value}">${escapeHtml(firstOpt.label)}</option>`] : [];
  for (const p of PT_SIZES) {
    opts.push(`<option value="${p.pt}">${p.label} (${p.mm.toFixed(2)} mm)</option>`);
  }
  return opts.join('');
}

function listOptionsHtml(list, firstOpt) {
  const opts = firstOpt ? [`<option value="${firstOpt.value}">${escapeHtml(firstOpt.label)}</option>`] : [];
  for (const item of list) {
    opts.push(`<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`);
  }
  return opts.join('');
}

function getFieldList(key) {
  return state.settings?.field_lists?.[key] || FIELD_LIST_META[key]?.defaults || [];
}

function setSelectPreservingValue(sel, html) {
  const el = $(sel);
  if (!el) return;
  const prev = el.value;
  el.innerHTML = html;
  if ([...el.options].some((o) => o.value === prev)) {
    el.value = prev;
  }
}

function syncManagedFieldInputs() {
  const materials = getFieldList('materials');
  const finishes = getFieldList('finishes');
  const cardFormats = getFieldList('card_formats');
  const patchTypes = getFieldList('patch_types');
  const sigVars = getFieldList('sig_variations');
  const sleeves = getFieldList('sleeves');
  const holders = getFieldList('holders');
  const targetChoices = [...new Set([...holders.filter((h) => h !== 'None'), ...sleeves.filter((s) => s !== 'None')])];

  const matLabel = (val) => CARD_MATERIALS.find((m) => m.value === val)?.label || val;
  const matHtml = (firstOpt) =>
    (firstOpt ? `<option value="${firstOpt.value}">${escapeHtml(firstOpt.label)}</option>` : '') +
    materials.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(matLabel(v))}</option>`).join('');

  setSelectPreservingValue('#in-material', matHtml({ value: '', label: 'Auto (Set / Base default)' }));
  setSelectPreservingValue('#ed-material', matHtml(null));
  setSelectPreservingValue('#cfg-def-material', matHtml(null));
  setSelectPreservingValue('#rl-material', matHtml({ value: '', label: 'Any stock' }));
  setSelectPreservingValue('#be-material', matHtml({ value: '', label: '(no change)' }));

  setSelectPreservingValue('#in-finish', listOptionsHtml(finishes, { value: '', label: 'None / Default' }));
  setSelectPreservingValue('#ed-finish', listOptionsHtml(finishes, { value: '', label: 'None / Default' }));
  setSelectPreservingValue(
    '#be-finish',
    '<option value="__unchanged__">(no change)</option><option value="">Clear finish</option>' +
      finishes.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('')
  );

  setSelectPreservingValue('#ed-format', listOptionsHtml(cardFormats, null));

  setSelectPreservingValue('#in-sleeve', listOptionsHtml(sleeves, { value: 'Auto', label: 'Auto (By rules)' }));
  setSelectPreservingValue('#in-holder', listOptionsHtml(holders, { value: 'Auto', label: 'Auto (By rules)' }));
  setSelectPreservingValue('#in-target-protection', listOptionsHtml(targetChoices, { value: '', label: 'None (Already good)' }));

  setSelectPreservingValue('#ed-sleeve', listOptionsHtml(sleeves, null));
  setSelectPreservingValue('#ed-holder', listOptionsHtml(holders, null));
  setSelectPreservingValue('#ed-target-protection', listOptionsHtml(targetChoices, { value: '', label: 'None (Already good)' }));

  setSelectPreservingValue('#cfg-def-sleeve', listOptionsHtml(sleeves, null));
  setSelectPreservingValue('#cfg-def-holder', listOptionsHtml(holders, null));

  setSelectPreservingValue('#rl-sleeve', listOptionsHtml(sleeves, { value: '', label: '(leave to other rules)' }));
  setSelectPreservingValue('#rl-holder', listOptionsHtml(holders, { value: '', label: '(leave to other rules)' }));

  setSelectPreservingValue('#be-sleeve', listOptionsHtml(sleeves, { value: '', label: '(no change)' }));
  setSelectPreservingValue('#be-holder', listOptionsHtml(holders, { value: '', label: '(no change)' }));
  setSelectPreservingValue(
    '#be-target-protection',
    '<option value="__unchanged__">(no change)</option><option value="">Clear upgrade flag</option>' +
      targetChoices.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('')
  );

  $('#dl-patch-types').innerHTML = patchTypes.map((p) => `<option value="${escapeHtml(p)}"></option>`).join('');
  $('#dl-sig-variations').innerHTML = sigVars.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
}

function initStaticInputs() {
  const seasons = generateSeasons(1951, 2026);
  $('#dl-seasons').innerHTML = seasons.map((s) => `<option value="${s}"></option>`).join('');
  $('#dl-teams').innerHTML = NHL_TEAMS.map(
    (t) => `<option value="${t.code}">${escapeHtml(t.name)}</option>`
  ).join('');
  if ($('#dl-sources')) {
    $('#dl-sources').innerHTML = ACQUISITION_SOURCES.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
  }
  if ($('#ed-flaws-group')) {
    $('#ed-flaws-group').innerHTML = SURFACE_FLAWS.map(
      (f) => `<label class="toggle-chip"><input type="checkbox" name="ed-flaw" value="${escapeHtml(f)}"><span>${escapeHtml(f)}</span></label>`
    ).join('');
  }
  $('#dl-variants').innerHTML = COMMON_VARIANTS.map((v) => `<option value="${escapeHtml(v)}"></option>`).join('');
  $('#dl-sets').innerHTML = POPULAR_SETS.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');

  $('#in-pt').innerHTML = ptOptionsHtml({ value: '', label: 'Auto (Set / Base default)' });
  $('#ed-pt').innerHTML = ptOptionsHtml(null);
  $('#cfg-def-pt').innerHTML = ptOptionsHtml(null);
  $('#be-pt').innerHTML = ptOptionsHtml({ value: '', label: '(no change)' });

  syncManagedFieldInputs();
}

function updateDynamicFacets(facets) {
  const allSets = [...new Set([...facets.sets, ...POPULAR_SETS])];
  $('#dl-sets').innerHTML = allSets.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');

  const allVariants = [...new Set([...facets.variants, ...COMMON_VARIANTS])];
  $('#dl-variants').innerHTML = allVariants.map((v) => `<option value="${escapeHtml(v)}"></option>`).join('');

  $('#dl-locations').innerHTML = facets.locations
    .map((l) => `<option value="${escapeHtml(l)}"></option>`)
    .join('');

  state.playerTeamMap.clear();
  for (const p of facets.players) {
    if (p.team) state.playerTeamMap.set(p.player.toLowerCase(), p.team);
  }
  $('#dl-players').innerHTML = facets.players
    .map((p) => `<option value="${escapeHtml(p.player)}">${p.team ? escapeHtml(p.team) : ''}</option>`)
    .join('');

  populateSelect('#filter-season', 'All seasons', facets.seasons, state.season);
  populateSelect('#filter-family', 'All product lines', facets.set_families || [], state.set_family);
  populateSelect('#filter-set', 'All sets', facets.sets, state.set_name);
  populateSelect('#filter-team', 'All teams', facets.teams, state.team);
  populateSelect('#filter-material', 'All stocks', facets.materials || [], state.material);
  populateSelect('#filter-protection', 'All sleeves/cases', facets.protections || [], state.protection);
  populateSelect('#filter-location', 'All boxes', facets.locations, state.location);

  updateSubsetDatalist();
  const sigs = state.settings?.sig_variations || DEFAULT_SIG_VARIATIONS;
  $('#dl-sig-variations').innerHTML = sigs.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
}

function updateSubsetDatalist() {
  const fam = findProductFamily($('#in-set').value.trim());
  const userSubsets = state.summary?.facets?.subsets || [];
  const allSubsets = [...new Set([...(fam?.subsets || []), ...userSubsets])];
  $('#dl-subsets').innerHTML = allSubsets.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
}

function renderSetFamilyStrip() {
  const strip = $('#set-family-strip');
  const currentSet = $('#in-set').value.trim();
  const fam = findProductFamily(currentSet);
  if (!fam || fam.members.length < 2) {
    strip.hidden = true;
    strip.innerHTML = '';
    return;
  }

  const cardNumInt = Number.parseInt($('#in-number').value.trim().replace(/^#/, ''), 10);
  const currentLower = currentSet.toLowerCase();

  const pills = fam.members
    .map((m) => {
      const isActive = m.name.toLowerCase() === currentLower;
      const inRange =
        !isActive &&
        Array.isArray(m.range) &&
        Number.isFinite(cardNumInt) &&
        cardNumInt >= m.range[0] &&
        cardNumInt <= m.range[1];
      const meta = m.range ? `#${m.range[0]}–${m.range[1]}` : `${m.thickness_pt}pt`;
      return `
        <button type="button" class="sibling-pill${isActive ? ' is-active' : ''}${inRange ? ' is-suggested' : ''}"
          data-pick-sibling-set="${escapeHtml(m.name)}"
          title="${escapeHtml(m.name)} (${m.material}, ${m.thickness_pt}pt)">
          <span>${escapeHtml(m.label)}</span>
          <span class="sibling-pill-meta">${escapeHtml(meta)}</span>
        </button>
      `;
    })
    .join('');

  strip.hidden = false;
  strip.innerHTML = `<span class="set-family-label">${escapeHtml(fam.family)}:</span>${pills}`;
}

function populateSelect(sel, defaultLabel, values, currentValue) {
  const el = $(sel);
  const opts = [`<option value="">${defaultLabel}</option>`];
  for (const v of values) opts.push(`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`);
  el.innerHTML = opts.join('');
  el.value = values.includes(currentValue) ? currentValue : '';
}

// --- Sticky Intake Context ---
function loadStickyIntake() {
  try {
    const saved = JSON.parse(localStorage.getItem('rinkbox-intake-context') || '{}');
    if (saved.season) $('#in-season').value = saved.season;
    if (saved.set_name) $('#in-set').value = saved.set_name;
    if (saved.subset) $('#in-subset').value = saved.subset;
    if (saved.location) $('#in-location').value = saved.location;
    if (saved.condition !== undefined) $('#in-condition').value = saved.condition;
    if (saved.material !== undefined) $('#in-material').value = saved.material;
    if (saved.thickness_pt !== undefined) $('#in-pt').value = saved.thickness_pt;
  } catch {}
}

function saveStickyIntake() {
  try {
    localStorage.setItem(
      'rinkbox-intake-context',
      JSON.stringify({
        season: $('#in-season').value.trim(),
        set_name: $('#in-set').value.trim(),
        subset: $('#in-subset').value.trim(),
        location: $('#in-location').value.trim(),
        condition: $('#in-condition').value,
        material: $('#in-material').value,
        thickness_pt: $('#in-pt').value
      })
    );
  } catch {}
}

// --- Live Quick Entry Auto-Rule & Format Preview ---
function updateIntakeLiveHints() {
  const playerVal = $('#in-player').value.trim();
  const players = parsePlayersList(playerVal);
  const fmtPill = $('#in-format-pill');
  if (players.length > 1) {
    fmtPill.textContent = `${inferCardFormat(players)} (${players.length} players)`;
    fmtPill.hidden = false;
  } else {
    fmtPill.hidden = true;
  }

  const setVal = $('#in-set').value.trim();
  const setKey = setVal.toLowerCase();
  const mem = state.settings?.set_stock_memory?.[setKey] || getMemberStockDefault(setVal);
  const base = state.settings?.base_defaults || DEFAULT_SETTINGS.base_defaults;
  const isPlate = $('#in-plate').checked;

  const effectiveMaterial = $('#in-material').value || (isPlate ? 'Printing Plate' : mem?.material || base.material);
  const effectivePt = Number($('#in-pt').value) || mem?.thickness_pt || Number(base.thickness_pt) || 35;

  const fam = findProductFamily(setVal);
  const previewCard = {
    player: playerVal,
    players,
    set_name: setVal,
    set_family: fam?.family || setVal,
    subset: $('#in-subset').value.trim(),
    material: effectiveMaterial,
    thickness_pt: effectivePt,
    is_pc: $('#in-pc').checked ? 1 : 0,
    is_plate: isPlate ? 1 : 0,
    is_auto: $('#in-auto').checked ? 1 : 0,
    is_mem: $('#in-mem').checked ? 1 : 0,
    is_rookie: $('#in-rookie').checked ? 1 : 0,
    graded: $('#in-graded').value.trim()
  };

  renderSetFamilyStrip();
  updateSubsetDatalist();

  const rec = evaluateProtectionRules(previewCard, state.settings);
  const sleeveHint = $('#in-auto-sleeve-hint');
  const holderHint = $('#in-auto-holder-hint');
  sleeveHint.textContent = $('#in-sleeve').value === 'Auto' ? `→ ${rec.sleeve}` : '';
  holderHint.textContent = $('#in-holder').value === 'Auto' ? `→ ${rec.holder}` : '';

  // Update placeholder on material/pt first option to show what Auto resolves to
  const matAutoOpt = $('#in-material').options[0];
  if (matAutoOpt) matAutoOpt.textContent = `Auto (${effectiveMaterial})`;
  const ptAutoOpt = $('#in-pt').options[0];
  if (ptAutoOpt) ptAutoOpt.textContent = `Auto (${effectivePt}pt)`;
}

// --- Live Duplicate Radar ---
async function checkDupeRadar() {
  const season = $('#in-season').value.trim();
  const set_name = $('#in-set').value.trim();
  const card_number = $('#in-number').value.trim().replace(/^#/, '');
  const player = $('#in-player').value.trim();
  const variant = $('#in-variant').value.trim() || 'Base';

  if (!card_number && player.length < 2) {
    state.matches = [];
    state.exactMatch = null;
    state.notDupeOpen = false;
    state.notDupeReason = '';
    renderDupeRadar();
    return;
  }

  try {
    const params = new URLSearchParams({ season, set_name, card_number, player, variant });
    const { matches } = await api(`/api/matches?${params.toString()}`);
    state.matches = matches || [];
    state.exactMatch =
      state.matches.find((m) => m.match_score >= 92) ||
      (card_number && !player && state.matches.length === 1 && state.matches[0].match_score >= 85
        ? state.matches[0]
        : null);
    if (!state.matches.length) {
      state.notDupeOpen = false;
      state.notDupeReason = '';
    }
    renderDupeRadar();
  } catch {}
}

const debouncedDupeRadar = debounce(checkDupeRadar, 90);

const NOT_DUPE_QUICK_REASONS = [
  'Diff. Variant / Foil',
  'Diff. Patch',
  'Diff. Sig',
  'Diff. Condition',
  'Photo / SP',
  'Check Later'
];

function renderDupeRadar() {
  const radar = $('#dupe-radar');
  const submitBtn = $('#btn-intake-submit');
  const qtyToAdd = Math.max(1, Number.parseInt($('#in-qty').value || '1', 10) || 1);

  if (state.exactMatch) {
    const nextQty = state.exactMatch.qty + qtyToAdd;
    submitBtn.textContent = `+${qtyToAdd} Dupe (→ ${nextQty})`;
    submitBtn.classList.remove('btn-primary');
    submitBtn.classList.add('btn-dupe');
  } else {
    submitBtn.textContent = 'Add Card';
    submitBtn.classList.remove('btn-dupe');
    submitBtn.classList.add('btn-primary');
  }

  if (!state.matches.length) {
    radar.hidden = true;
    radar.innerHTML = '';
    return;
  }

  radar.hidden = false;
  const rows = state.matches
    .map((m) => {
      const label = [
        m.card_number ? `#${m.card_number}` : '',
        m.player,
        m.team ? `(${m.team})` : '',
        m.variant && m.variant !== 'Base' ? `· ${m.variant}` : ''
      ]
        .filter(Boolean)
        .join(' ');
      const specs = [
        m.season,
        m.set_name,
        m.subset,
        m.material,
        m.finish && m.finish !== 'None / Matte' ? m.finish : '',
        m.thickness_pt ? `${m.thickness_pt}pt` : '',
        m.patch_type,
        m.sig_variation,
        m.serial_number,
        m.protection,
        m.condition,
        m.location ? `Box: ${m.location}` : '',
        m.distinct_reason ? `≠ ${m.distinct_reason}` : '',
        m.notes ? `Note: ${m.notes}` : ''
      ]
        .filter(Boolean)
        .join(' · ');
      const thumb = m.photo_front
        ? `<img src="/photos/${encodeURIComponent(m.photo_front)}" alt="" class="dupe-match-thumb">`
        : '';
      const statusPill =
        m.status === 'Incoming'
          ? `<span class="badge badge-incoming">✉ INCOMING (In Mail${m.mail_note ? ': ' + escapeHtml(m.mail_note) : ''})</span>`
          : m.status === 'Want'
            ? `<span class="badge badge-want">☆ ON WANT LIST</span>`
            : `<span class="badge badge-dupe">Owned ×${m.qty}</span>`;
      return `
        <div class="dupe-match-row">
          <div class="dupe-match-info">
            ${thumb}
            <div>
              <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                ${statusPill}
                <strong>${escapeHtml(label)}</strong>
              </div>
              <div class="dupe-match-specs">${escapeHtml(specs)}</div>
            </div>
          </div>
          <div class="dupe-match-actions">
            <button type="button" class="btn btn-sm btn-dupe" data-radar-inc="${m.id}">
              +${qtyToAdd} Dupe (→ ${m.qty + qtyToAdd})
            </button>
            <button type="button" class="btn btn-sm btn-secondary" data-radar-not-dupe="1">Not a Dupe!</button>
            <button type="button" class="btn btn-sm btn-ghost" data-radar-edit="${m.id}">Edit</button>
          </div>
        </div>
      `;
    })
    .join('');

  const notDupePanel = state.notDupeOpen
    ? `
      <div class="not-dupe-panel">
        <div style="font-size:0.82rem;font-weight:700;">Save as a Separate Card (Not a Dupe)</div>
        <div class="muted" style="font-size:0.78rem;">Won't merge with the card above — jot down why it's different so future-you remembers!</div>
        <div class="not-dupe-reasons">
          ${NOT_DUPE_QUICK_REASONS.map(
            (reason) => `<button type="button" class="pill-btn" data-not-dupe-pill="${escapeHtml(reason)}">${escapeHtml(reason)}</button>`
          ).join('')}
        </div>
        <div class="not-dupe-row">
          <input id="in-not-dupe-reason" value="${escapeHtml(state.notDupeReason)}" placeholder="Why is it different? (e.g. 3-color patch, no # on auto, foil tint, check later)">
          <button type="button" class="btn btn-sm btn-primary" data-radar-add-separate="1">Add as Separate Card</button>
          <button type="button" class="btn btn-sm btn-ghost" data-radar-cancel-separate="1">Cancel</button>
        </div>
      </div>
    `
    : '';

  radar.innerHTML = `<div class="dupe-radar-header">Duplicate Radar — Compare against what you already own</div>${rows}${notDupePanel}`;
}

// --- Recent Session Tape ---
function renderRecentTape(recent) {
  const tape = $('#recent-tape');
  if (!recent || !recent.length) {
    tape.hidden = true;
    tape.innerHTML = '';
    return;
  }
  tape.hidden = false;
  tape.innerHTML =
    '<span class="recent-label">Recent:</span>' +
    recent
      .map(
        (c) => `
      <span class="recent-chip" title="${escapeHtml([c.season, c.set_name, c.variant, `${c.thickness_pt}pt`, c.protection].filter(Boolean).join(' · '))}">
        <span>${c.card_number ? '#' + escapeHtml(c.card_number) + ' ' : ''}${escapeHtml(c.player)} <strong>×${c.qty}</strong></span>
        <button type="button" data-quick-inc="${c.id}" aria-label="Add 1 copy of ${escapeHtml(c.player)}">+1</button>
      </span>
    `
      )
      .join('');
}

// --- Summary ---
function renderSummary(summary) {
  state.summary = summary;
  if (summary.settings) state.settings = summary.settings;
  const s = summary.stats;

  $('#stat-total').textContent = s.total_cards.toLocaleString();
  $('#stat-unique').textContent = s.unique_cards.toLocaleString();
  $('#stat-extras').textContent = s.extra_copies.toLocaleString();
  $('#stat-sets').textContent = s.sets_count.toLocaleString();

  $('#tab-badge-all').textContent = s.unique_cards.toLocaleString();
  $('#tab-badge-dupes').textContent = `${s.extra_copies.toLocaleString()} extras`;
  $('#tab-badge-sets').textContent = s.sets_count.toLocaleString();
  $('#tab-badge-needs').textContent = s.needs_upgrade > 0 ? `${s.needs_upgrade} needs` : `${(state.settings.pinned_pcs || []).length} PC`;
  if ($('#tab-badge-binders')) {
    const bCount = (state.settings.binders || []).length;
    const locCount = (summary.facets?.locations || []).length;
    $('#tab-badge-binders').textContent = bCount > 0 ? `${bCount} Binders` : `${locCount} Boxes`;
  }
  if ($('#pill-incoming-count')) {
    $('#pill-incoming-count').textContent = s.incoming_count > 0 ? `(${s.incoming_count})` : '';
  }
  if ($('#pill-want-count')) {
    $('#pill-want-count').textContent = s.want_count > 0 ? `(${s.want_count})` : '';
  }

  $('#dupes-unique-count').textContent = s.dupe_unique_cards.toLocaleString();
  $('#dupes-extras-count').textContent = s.extra_copies.toLocaleString();
  $('#dupes-extras-value').textContent = formatMoney(s.extras_value);

  updateDynamicFacets(summary.facets);
  syncManagedFieldInputs();
  renderRecentTape(summary.recent);
  updateIntakeLiveHints();
}

// --- Table Rendering ---
function plateBadgeHtml(c) {
  if (!c.is_plate && c.material !== 'Printing Plate') return '';
  const color = (c.plate_color || '').toLowerCase();
  const cls = ['cyan', 'magenta', 'yellow', 'black'].includes(color)
    ? `badge-plate-${color}`
    : 'badge-hit';
  const label = c.plate_color ? `${c.plate_color.toUpperCase()} PLATE` : 'PLATE 1/1';
  return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

function buildCardBadgesHtml(c) {
  const tags = [];
  if (c.card_format && c.card_format !== 'Single') {
    tags.push(`<span class="badge badge-multi">${escapeHtml(c.card_format)}</span>`);
  }
  const pb = plateBadgeHtml(c);
  if (pb) tags.push(pb);
  if (c.is_rookie) tags.push('<span class="badge badge-rc">RC</span>');
  if (c.is_auto) {
    tags.push(`<span class="badge badge-hit">AUTO${c.sig_variation ? ' · ' + escapeHtml(c.sig_variation) : ''}</span>`);
  } else if (c.sig_variation) {
    tags.push(`<span class="badge badge-hit">${escapeHtml(c.sig_variation)}</span>`);
  }
  if (c.is_mem) {
    tags.push(`<span class="badge badge-hit">${escapeHtml(c.patch_type || 'MEM')}</span>`);
  } else if (c.patch_type) {
    tags.push(`<span class="badge badge-hit">${escapeHtml(c.patch_type)}</span>`);
  }
  if (c.finish && c.finish !== 'None / Matte') {
    tags.push(`<span class="badge badge-neutral">${escapeHtml(c.finish)}</span>`);
  }
  if (c.serial_number) tags.push(`<span class="badge badge-hit">${escapeHtml(c.serial_number)}</span>`);
  if (Array.isArray(c.serial_badges) && c.serial_badges.length) {
    for (const sb of c.serial_badges) {
      tags.push(`<span class="badge badge-serial-special">★ ${escapeHtml(sb)}</span>`);
    }
  }
  if (c.graded) tags.push(`<span class="badge badge-neutral">${escapeHtml(c.graded)}</span>`);
  if (c.is_pc) tags.push('<span class="badge badge-pc">★ PC</span>');
  if (c.for_trade) tags.push('<span class="badge badge-trade">TRADE</span>');
  if (c.status === 'Incoming') {
    tags.push(`<span class="badge badge-incoming" title="${escapeHtml(c.mail_note || 'In the mail')}">✉ Incoming${c.mail_note ? ' · ' + escapeHtml(c.mail_note) : ''}</span>`);
  } else if (c.status === 'Want') {
    tags.push(`<span class="badge badge-want" title="${escapeHtml(c.mail_note || 'On Want List')}">☆ Want</span>`);
  }
  if (c.grade_candidate) {
    tags.push(`<span class="badge badge-grade">⬡ Grade${c.grade_service ? ' · ' + escapeHtml(c.grade_service) : ''}</span>`);
  }
  if (Array.isArray(c.flaws) && c.flaws.length) {
    tags.push(`<span class="badge badge-flaw" title="${escapeHtml(c.flaws.join(', '))}">⚠ ${c.flaws.length} flaw${c.flaws.length === 1 ? '' : 's'}</span>`);
  }
  if (c.binder_name && c.binder_page && c.binder_slot) {
    tags.push(`<span class="badge badge-neutral" title="${escapeHtml(c.binder_name)}">Pg ${c.binder_page}·S${c.binder_slot}</span>`);
  }
  if (c.is_sentimental) tags.push('<span class="badge badge-sent">✦ Sentimental</span>');
  if (c.is_blah) tags.push('<span class="badge badge-blah">~ Blah</span>');
  if (c.distinct_reason) tags.push(`<span class="badge badge-distinct" title="Marked Not a Dupe">≠ ${escapeHtml(c.distinct_reason)}</span>`);
  return tags;
}

function buildVibeButtonsHtml(c, compact = false) {
  const favBtn = `<button type="button" class="vibe-btn${c.is_fav ? ' is-fav' : ''}" data-toggle-flag="is_fav" data-id="${c.id}" aria-pressed="${Boolean(c.is_fav)}" title="Toggle Favourite">♥</button>`;
  if (compact) return favBtn;
  const sentBtn = `<button type="button" class="vibe-btn${c.is_sentimental ? ' is-sent' : ''}" data-toggle-flag="is_sentimental" data-id="${c.id}" aria-pressed="${Boolean(c.is_sentimental)}" title="Toggle Sentimental">✦</button>`;
  const blahBtn = `<button type="button" class="vibe-btn${c.is_blah ? ' is-blah' : ''}" data-toggle-flag="is_blah" data-id="${c.id}" aria-pressed="${Boolean(c.is_blah)}" title="Toggle Blah">~</button>`;
  return `${favBtn}${sentBtn}${blahBtn}`;
}

function buildPhotoFrameHtml(c, sideOverride = null) {
  const flipped = sideOverride ? sideOverride === 'back' : state.flippedCardIds.has(c.id);
  const activeSide = flipped && c.photo_back ? 'back' : c.photo_front ? 'front' : c.photo_back ? 'back' : 'front';
  const photoFile = sideOverride === 'back' ? c.photo_back : sideOverride === 'front' ? c.photo_front : activeSide === 'back' ? c.photo_back : c.photo_front;
  const hasBoth = Boolean(c.photo_front && c.photo_back);
  const uploadSide = sideOverride || (c.photo_front ? 'back' : 'front');

  if (photoFile) {
    return `
      <div class="card-photo-frame">
        <img src="/photos/${encodeURIComponent(photoFile)}" alt="${escapeHtml(c.player)} (${activeSide})" loading="lazy">
        <div class="card-photo-overlay">
          ${hasBoth && !sideOverride ? `<button type="button" class="btn btn-secondary" data-flip-card="${c.id}" title="Flip front/back">${flipped ? 'Front' : 'Back'}</button>` : ''}
          <button type="button" class="btn btn-secondary" data-quick-photo-id="${c.id}" data-quick-photo-side="${uploadSide}" title="Upload ${uploadSide} photo">+Photo</button>
        </div>
      </div>
    `;
  }
  return `
    <div class="card-photo-frame">
      <div class="card-photo-placeholder">
        <strong>${c.card_number ? '#' + escapeHtml(c.card_number) : 'Card'}</strong>
        <span>${escapeHtml(c.team || c.season || 'No photo')}</span>
        <button type="button" class="btn btn-sm btn-secondary" data-quick-photo-id="${c.id}" data-quick-photo-side="${sideOverride || 'front'}">+ Add Photo</button>
      </div>
    </div>
  `;
}

function buildCardRow(c, index) {
  const tr = document.createElement('tr');
  tr.dataset.id = String(c.id);
  if (index >= 20) tr.classList.add('deferred-row');

  const extras = Math.max(0, c.qty - 1);
  const tags = buildCardBadgesHtml(c);

  const checked = state.selectedIds.has(c.id) ? 'checked' : '';
  const numSortVal = c.card_number_num ?? 9999999;
  const thumb = c.photo_front
    ? `<img src="/photos/${encodeURIComponent(c.photo_front)}" alt="" class="thumb-dot"> `
    : '';
  const stockLine = [c.material || 'Standard', c.finish && c.finish !== 'None / Matte' ? c.finish : ''].filter(Boolean).join(' · ');

  tr.innerHTML = `
    <td class="col-check">
      <input type="checkbox" class="row-select" data-id="${c.id}" ${checked} aria-label="Select ${escapeHtml(c.player)}">
    </td>
    <th scope="row" data-value="${escapeHtml(c.player)}">
      <div class="player-cell">
        <span class="player-name">${thumb}${escapeHtml(c.player)}</span>
        ${tags.length ? `<div class="tag-row">${tags.join('')}</div>` : ''}
      </div>
    </th>
    <td data-value="${escapeHtml(c.season)}">${escapeHtml(c.season) || '<span class="muted">—</span>'}</td>
    <td data-value="${escapeHtml([c.set_name, c.subset, c.variant].filter(Boolean).join(' '))}">
      <div class="set-primary">${escapeHtml(c.set_name) || '<span class="muted">—</span>'}</div>
      ${
        c.subset || (c.variant && c.variant !== 'Base')
          ? `<div class="set-variant">${escapeHtml([c.subset, c.variant && c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' · '))}</div>`
          : ''
      }
    </td>
    <td data-value="${numSortVal}">
      ${c.card_number ? `<span class="card-num-mono">#${escapeHtml(c.card_number)}</span>` : '<span class="muted">—</span>'}
    </td>
    <td data-value="${escapeHtml(c.team)}">
      ${c.team ? `<span class="team-code">${escapeHtml(c.team)}</span>` : '<span class="muted">—</span>'}
    </td>
    <td data-value="${c.thickness_pt || 35}">
      <div><span class="pt-pill">${c.thickness_pt || 35}pt</span></div>
      <div class="set-variant">${escapeHtml(stockLine)}</div>
    </td>
    <td data-value="${escapeHtml(c.protection || '')}">
      <div>${escapeHtml(c.protection || 'Inner Sleeve')}</div>
      ${c.needs_upgrade ? `<div class="tag-row"><span class="badge badge-upgrade">⚠ Needs ${escapeHtml(c.target_protection)}</span></div>` : ''}
    </td>
    <td data-value="${c.qty}">
      <div class="qty-cell">
        <div class="qty-stepper">
          <button type="button" data-qty-delta="-1" data-id="${c.id}" ${c.qty <= 1 ? 'disabled' : ''} aria-label="Decrease quantity of ${escapeHtml(c.player)}">−</button>
          <span>${c.qty}</span>
          <button type="button" data-qty-delta="1" data-id="${c.id}" aria-label="Increase quantity of ${escapeHtml(c.player)}">+</button>
        </div>
        ${extras > 0 ? `<span class="badge badge-dupe">+${extras}</span>` : ''}
      </div>
    </td>
    <td data-value="${escapeHtml(c.location)}">
      <div>${escapeHtml(c.location) || '<span class="muted">Unassigned</span>'}</div>
      <div class="set-variant">${escapeHtml(c.condition)}${c.est_value !== null && c.est_value !== undefined ? ' · ' + formatMoney(c.est_value) : ''}</div>
    </td>
    <td class="col-actions">
      <div class="row-actions">
        ${buildVibeButtonsHtml(c, true)}
        ${
          c.status === 'Incoming' || c.status === 'Want'
            ? `<button type="button" class="btn btn-sm btn-primary" data-mark-owned="${c.id}" title="Flip status to Owned">${c.status === 'Incoming' ? 'Arrived!' : 'Got It!'}</button>`
            : ''
        }
        ${state.activeTab === 'dupes' && extras > 0
          ? `<button type="button" class="btn btn-sm btn-secondary" data-qty-delta="-1" data-id="${c.id}" title="Mark one extra copy as traded or sold">−1 Traded</button>`
          : ''}
        <button type="button" class="btn btn-sm btn-secondary" data-edit-id="${c.id}">Edit</button>
      </div>
    </td>
  `;
  return tr;
}

function renderTable(data) {
  state.cards = data.items;
  state.cardsById.clear();
  for (const c of data.items) state.cardsById.set(c.id, c);

  for (const id of [...state.selectedIds]) {
    if (!state.cardsById.has(id)) state.selectedIds.delete(id);
  }
  updateBulkBar();

  const tbody = $('#cards-tbody');
  const wrapper = $('#table-wrapper');
  const empty = $('#empty-state');
  const editVisibleBtn = $('#btn-edit-visible-lines');

  const isFiltered = Boolean(
    state.q ||
    state.season ||
    state.set_family ||
    state.set_name ||
    state.team ||
    state.material ||
    state.protection ||
    state.location ||
    state.viewFilter !== 'all' ||
    state.activeTab === 'dupes'
  );
  $('#btn-reset-filters').hidden = !isFiltered;

  const extraText = data.extras > 0 ? ` · ${data.extras.toLocaleString()} extra dupe${data.extras === 1 ? '' : 's'}` : '';
  $('#results-summary').textContent =
    `Showing ${data.items.length.toLocaleString()} of ${data.total.toLocaleString()} unique cards (${data.total_qty.toLocaleString()} physical${extraText})`;
  editVisibleBtn.hidden = data.items.length === 0;

  if (!data.items.length) {
    tbody.innerHTML = '';
    wrapper.hidden = true;
    $('#cards-grid-view').hidden = true;
    $('#cards-grid-view').innerHTML = '';
    $('#cards-filmstrip-view').hidden = true;
    if ($('#cards-shelf-view')) {
      $('#cards-shelf-view').hidden = true;
      $('#cards-shelf-view').innerHTML = '';
    }
    if ($('#cards-compact-view')) {
      $('#cards-compact-view').hidden = true;
      $('#cards-compact-view').innerHTML = '';
    }
    empty.hidden = false;
    const totalOwned = state.summary?.stats.unique_cards || 0;
    if (totalOwned === 0) {
      $('#empty-title').textContent = 'Your hockey card box is empty';
      $('#empty-desc').innerHTML =
        'Start logging cards in <strong>Quick Stack Entry</strong> above — dupes merge automatically, multi-player cards split cleanly, and your protection rules auto-sleeve as you go.';
      $('#empty-starter-actions').hidden = false;
    } else if (state.activeTab === 'dupes') {
      $('#empty-title').textContent = 'No duplicates or trade cards match';
      $('#empty-desc').textContent = 'Cards with quantity 2+ or marked "For Trade" show up here automatically.';
      $('#empty-starter-actions').hidden = true;
    } else {
      $('#empty-title').textContent = 'No cards match your current filters';
      $('#empty-desc').textContent = 'Try clearing your search or switching filters.';
      $('#empty-starter-actions').hidden = true;
    }
    return;
  }

  empty.hidden = true;
  wrapper.hidden = uiPrefs.layout !== 'table';
  $('#cards-grid-view').hidden = uiPrefs.layout !== 'grid';
  $('#cards-filmstrip-view').hidden = uiPrefs.layout !== 'filmstrip';
  if ($('#cards-shelf-view')) $('#cards-shelf-view').hidden = uiPrefs.layout !== 'shelf';
  if ($('#cards-compact-view')) $('#cards-compact-view').hidden = uiPrefs.layout !== 'compact';

  const frag = document.createDocumentFragment();
  data.items.forEach((card, i) => frag.appendChild(buildCardRow(card, i)));
  tbody.innerHTML = '';
  tbody.appendChild(frag);

  if (uiPrefs.layout === 'grid') renderBinderGrid(data.items);
  else if (uiPrefs.layout === 'filmstrip') renderFilmstripView(data.items);
  else if (uiPrefs.layout === 'shelf') renderShelfView(data.items);
  else if (uiPrefs.layout === 'compact') renderCompactView(data.items);

  for (const th of $$('#cards-table thead th')) th.removeAttribute('aria-sort');
  $('#select-all-visible').checked = false;
}

function isHoloCard(c) {
  if (!c) return false;
  if (c.material === 'Chrome') return true;
  const fin = String(c.finish || '').toLowerCase();
  return /holo|foil|refractor|prizm|chrome|glitter/.test(fin);
}

function setupHoloTilt() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reducedMotion.matches) return;

  let activeEl = null;
  const resetEl = (el) => {
    if (!el) return;
    el.classList.remove('is-tilting');
    el.style.removeProperty('--tilt-x');
    el.style.removeProperty('--tilt-y');
    el.style.removeProperty('--glare-x');
    el.style.removeProperty('--glare-y');
  };

  document.addEventListener('pointermove', (e) => {
    if (reducedMotion.matches) {
      if (activeEl) {
        resetEl(activeEl);
        activeEl = null;
      }
      return;
    }
    const cardEl = e.target.closest?.('.binder-tile[data-holo="1"], .filmstrip-card[data-holo="1"]');
    if (activeEl && activeEl !== cardEl) {
      resetEl(activeEl);
      activeEl = null;
    }
    if (!cardEl) return;
    activeEl = cardEl;
    const rect = cardEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const tiltX = ((px - 0.5) * 12).toFixed(2);
    const tiltY = ((0.5 - py) * 12).toFixed(2);
    cardEl.classList.add('is-tilting');
    cardEl.style.setProperty('--tilt-x', `${tiltX}deg`);
    cardEl.style.setProperty('--tilt-y', `${tiltY}deg`);
    cardEl.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
    cardEl.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
  });

  document.addEventListener('pointerleave', () => {
    if (activeEl) {
      resetEl(activeEl);
      activeEl = null;
    }
  });
}

let galleryRenderSeq = 0;

function renderBinderGridItems(grid, items) {
  grid.innerHTML = items
    .map((c, idx) => {
      const extras = Math.max(0, c.qty - 1);
      const tags = buildCardBadgesHtml(c);
      const setLine = [c.season, c.set_name].filter(Boolean).join(' · ');
      const subLine = [c.subset, c.variant && c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' · ');
      const holoAttr = isHoloCard(c) ? ' data-holo="1"' : '';
      return `
        <article class="binder-tile${idx >= 12 ? ' deferred-section' : ''}"${holoAttr}>
          ${buildPhotoFrameHtml(c)}
          <div class="binder-tile-top">
            <div>
              <div class="player-name">${escapeHtml(c.player)}</div>
              <div class="set-variant">${escapeHtml(setLine)}${c.card_number ? ` · <span class="card-num-mono">#${escapeHtml(c.card_number)}</span>` : ''}</div>
              ${subLine ? `<div class="set-variant">${escapeHtml(subLine)}</div>` : ''}
            </div>
            ${c.team ? `<span class="team-code">${escapeHtml(c.team)}</span>` : ''}
          </div>
          ${tags.length ? `<div class="tag-row">${tags.join('')}</div>` : ''}
          <div class="binder-tile-meta">
            <div><span class="pt-pill">${c.thickness_pt || 35}pt</span> ${escapeHtml(c.material || 'Standard')} · ${escapeHtml(c.protection || 'Inner Sleeve')}</div>
            ${c.needs_upgrade ? `<div><span class="badge badge-upgrade">⚠ Needs ${escapeHtml(c.target_protection)}</span></div>` : ''}
            <div>${escapeHtml(c.location || 'Unassigned')} · ${escapeHtml(c.condition)}${c.est_value !== null && c.est_value !== undefined ? ' · ' + formatMoney(c.est_value) : ''}</div>
          </div>
          <div class="binder-tile-footer">
            <div class="qty-cell">
              <div class="qty-stepper">
                <button type="button" data-qty-delta="-1" data-id="${c.id}" ${c.qty <= 1 ? 'disabled' : ''} aria-label="Decrease quantity of ${escapeHtml(c.player)}">−</button>
                <span>${c.qty}</span>
                <button type="button" data-qty-delta="1" data-id="${c.id}" aria-label="Increase quantity of ${escapeHtml(c.player)}">+</button>
              </div>
              ${extras > 0 ? `<span class="badge badge-dupe">+${extras}</span>` : ''}
            </div>
            <div class="row-actions">
              ${buildVibeButtonsHtml(c, false)}
              <button type="button" class="btn btn-sm btn-secondary" data-edit-id="${c.id}">Edit</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderBinderGrid(items) {
  const grid = $('#cards-grid-view');
  if (!grid) return;
  const seq = ++galleryRenderSeq;
  if (v4Studio?.isRainbowSortActive?.()) {
    v4Studio.sortCardsByColor(items).then((sorted) => {
      if (seq !== galleryRenderSeq) return;
      renderBinderGridItems(grid, sorted);
    });
    return;
  }
  renderBinderGridItems(grid, items);
}

function renderShelfView(items) {
  const container = $('#cards-shelf-view');
  if (!container) return;
  const groups = new Map();
  for (const c of items) {
    const key = c.location || 'Unassigned / Loose';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const sortedGroups = [...groups.entries()].sort((a, b) => {
    if (a[0] === 'Unassigned / Loose') return 1;
    if (b[0] === 'Unassigned / Loose') return -1;
    return collator.compare(a[0], b[0]);
  });

  container.innerHTML = sortedGroups
    .map(([loc, cards]) => {
      const totalQty = cards.reduce((sum, c) => sum + (c.qty || 1), 0);
      const extras = cards.reduce((sum, c) => sum + Math.max(0, (c.qty || 1) - 1), 0);
      return `
        <section class="box-shelf-group">
          <div class="box-shelf-head">
            <h3>${escapeHtml(loc)}</h3>
            <div class="set-badges">
              <span class="badge badge-neutral">${cards.length} unique · ${totalQty} total</span>
              ${extras > 0 ? `<span class="badge badge-dupe">+${extras} dupes</span>` : ''}
            </div>
          </div>
          <div class="box-shelf-strip">
            ${cards
              .map((c) => {
                const thumb = c.photo_front
                  ? `<img src="/photos/${encodeURIComponent(c.photo_front)}" alt="${escapeHtml(c.player)}" class="shelf-card-img" loading="lazy">`
                  : `<div class="shelf-card-art"><strong>${c.card_number ? '#' + escapeHtml(c.card_number) : '★'}</strong><span>${escapeHtml(c.team || c.season || '')}</span></div>`;
                return `
                  <article class="shelf-card">
                    ${thumb}
                    <div class="shelf-card-info">
                      <strong title="${escapeHtml(c.player)}">${escapeHtml(c.player)}</strong>
                      <span class="muted">${escapeHtml([c.season, c.set_name, c.card_number ? '#' + c.card_number : ''].filter(Boolean).join(' · '))}</span>
                      <div class="shelf-card-foot">
                        <span class="pt-pill">${c.thickness_pt || 35}pt</span>
                        <span class="badge ${c.qty > 1 ? 'badge-dupe' : 'badge-neutral'}">×${c.qty}</span>
                        <button type="button" class="btn btn-ghost btn-xs" data-edit-id="${c.id}">Edit</button>
                      </div>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </section>
      `;
    })
    .join('');
}

function renderCompactView(items) {
  const container = $('#cards-compact-view');
  if (!container) return;
  container.innerHTML = items
    .map((c) => {
      const extras = Math.max(0, (c.qty || 1) - 1);
      return `
        <div class="compact-row">
          <span class="card-num-mono compact-num">${c.card_number ? '#' + escapeHtml(c.card_number) : '—'}</span>
          <strong class="compact-player" title="${escapeHtml(c.player)}">${escapeHtml(c.player)}</strong>
          <span class="compact-set muted">${escapeHtml([c.season, c.set_name, c.variant && c.variant !== 'Base' ? `(${c.variant})` : ''].filter(Boolean).join(' · '))}</span>
          <span class="pt-pill">${c.thickness_pt || 35}pt</span>
          <span class="compact-prot muted">${escapeHtml(c.protection || 'Inner Sleeve')}</span>
          <span class="compact-loc muted">${escapeHtml(c.location || '—')}</span>
          <span class="badge ${extras > 0 ? 'badge-dupe' : 'badge-neutral'}">×${c.qty}</span>
          <button type="button" class="btn btn-ghost btn-xs" data-edit-id="${c.id}">Edit</button>
        </div>
      `;
    })
    .join('');
}

function renderFilmstripView(items) {
  const track = $('#filmstrip-track');
  if (!track || !items.length) return;
  if (!state.filmstripSelectedId || !items.some((c) => c.id === state.filmstripSelectedId)) {
    state.filmstripSelectedId = items[0].id;
  }

  track.innerHTML = items
    .map((c) => {
      const selected = c.id === state.filmstripSelectedId;
      const thumbPhoto = c.photo_front || c.photo_back;
      const holoAttr = isHoloCard(c) ? ' data-holo="1"' : '';
      return `
        <button type="button" role="option" aria-selected="${selected}" class="filmstrip-card${selected ? ' is-selected' : ''}" data-film-select="${c.id}"${holoAttr}>
          <div class="card-photo-frame">
            ${
              thumbPhoto
                ? `<img src="/photos/${encodeURIComponent(thumbPhoto)}" alt="${escapeHtml(c.player)}" loading="lazy">`
                : `<div class="card-photo-placeholder"><strong>${c.card_number ? '#' + escapeHtml(c.card_number) : 'Card'}</strong><span>${escapeHtml(c.team || c.season || '')}</span></div>`
            }
          </div>
          <div class="filmstrip-card-caption">${c.is_fav ? '♥ ' : ''}${escapeHtml(c.player)}</div>
          <div class="filmstrip-card-sub">${escapeHtml([c.season, c.set_name].filter(Boolean).join(' '))}</div>
        </button>
      `;
    })
    .join('');

  const activeCard = items.find((c) => c.id === state.filmstripSelectedId) || items[0];
  renderFilmstripInfo(activeCard);
}

function renderFilmstripInfo(c) {
  const info = $('#filmstrip-info');
  if (!info || !c) return;
  const extras = Math.max(0, c.qty - 1);
  const tags = buildCardBadgesHtml(c);
  const setFull = [c.season, c.set_name, c.subset, c.variant && c.variant !== 'Base' ? c.variant : '']
    .filter(Boolean)
    .join(' · ');

  info.innerHTML = `
    <div>${buildPhotoFrameHtml(c)}</div>
    <div class="filmstrip-info-main">
      <div class="filmstrip-info-head">
        <div>
          <h3>${escapeHtml(c.player)} ${c.card_number ? `<span class="card-num-mono muted">#${escapeHtml(c.card_number)}</span>` : ''}</h3>
          <div class="muted">${escapeHtml(setFull)} ${c.team ? `· <span class="team-code">${escapeHtml(c.team)}</span>` : ''}</div>
        </div>
        <div class="row-actions">
          ${buildVibeButtonsHtml(c, false)}
          <div class="qty-stepper">
            <button type="button" data-qty-delta="-1" data-id="${c.id}" ${c.qty <= 1 ? 'disabled' : ''}>−</button>
            <span>${c.qty}</span>
            <button type="button" data-qty-delta="1" data-id="${c.id}">+</button>
          </div>
          ${extras > 0 ? `<span class="badge badge-dupe">+${extras}</span>` : ''}
          <button type="button" class="btn btn-sm btn-primary" data-edit-id="${c.id}">Edit Card</button>
        </div>
      </div>
      ${tags.length ? `<div class="tag-row">${tags.join('')}</div>` : ''}
      <dl class="filmstrip-specs">
        <div><dt>Material &amp; Finish</dt><dd>${escapeHtml(c.material || 'Standard')}${c.finish ? ' · ' + escapeHtml(c.finish) : ''} (${c.thickness_pt || 35}pt)</dd></div>
        <div><dt>Protection</dt><dd>${escapeHtml(c.protection || 'Inner Sleeve')}${c.needs_upgrade ? ` · ⚠ Needs ${escapeHtml(c.target_protection)}` : ''}</dd></div>
        <div><dt>Box / Condition</dt><dd>${escapeHtml(c.location || 'Unassigned')} · ${escapeHtml(c.condition)}${c.est_value !== null && c.est_value !== undefined ? ' · ' + formatMoney(c.est_value) : ''}</dd></div>
        ${c.patch_type ? `<div><dt>Patch / Mem</dt><dd>${escapeHtml(c.patch_type)}</dd></div>` : ''}
        ${c.sig_variation ? `<div><dt>Sig Variation</dt><dd>${escapeHtml(c.sig_variation)}</dd></div>` : ''}
        ${c.notes ? `<div><dt>Notes</dt><dd>${escapeHtml(c.notes)}</dd></div>` : ''}
      </dl>
    </div>
  `;
}

// --- Sortable Table ---
function setupSortableTable() {
  const table = $('#cards-table');
  const tbody = $('#cards-tbody');
  const status = $('#table-sort-status');

  function sortRows(rows, index, type, direction) {
    const factor = direction === 'ascending' ? 1 : -1;
    const keyed = rows.map((row) => {
      const cell = row.cells[index];
      const raw = cell.dataset.value ?? cell.textContent.trim();
      return { row, val: type === 'number' ? Number(raw) : raw };
    });
    keyed.sort((a, b) =>
      factor * (type === 'number' ? a.val - b.val : collator.compare(a.val, b.val))
    );
    return keyed.map((k) => k.row);
  }

  function reorder(container, orderedRows) {
    for (const row of orderedRows) {
      if (typeof container.moveBefore === 'function') container.moveBefore(row, null);
      else container.appendChild(row);
    }
  }

  function sortBy(button) {
    const th = button.closest('th');
    if (!th) return;
    const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
    for (const header of table.tHead.rows[0].cells) header.removeAttribute('aria-sort');
    th.setAttribute('aria-sort', direction);
    const rows = sortRows([...tbody.rows], th.cellIndex, th.dataset.type || 'text', direction);
    reorder(tbody, rows);
    status.textContent = `Sorted by ${button.textContent.trim()}, ${direction}, ${rows.length} rows`;
  }

  table.addEventListener('command', (event) => {
    if (event.command === '--sort') sortBy(event.source);
  });

  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    for (const button of table.tHead.querySelectorAll('button[command="--sort"]')) {
      button.addEventListener('click', () => sortBy(button));
    }
  }
}

// --- True-Scale pt Thickness Visualizer ---
function getInitialPxPerMm() {
  try {
    const saved = Number.parseFloat(localStorage.getItem('rinkbox-px-per-mm'));
    if (Number.isFinite(saved) && saved >= 2 && saved <= 12) return saved;
  } catch {}
  // Default: 15.3" 1920x1080 display (~340mm x 190mm -> ~5.67 physical px/mm)
  const dpr = window.devicePixelRatio || 1;
  const ppi = Math.hypot(1920, 1080) / 15.3;
  return (ppi / dpr) / 25.4;
}

function setPxPerMm(val) {
  state.pxPerMm = Math.min(8, Math.max(2, Number(val)));
  try {
    localStorage.setItem('rinkbox-px-per-mm', state.pxPerMm.toFixed(4));
  } catch {}
  renderPtGauge();
}

function renderPtGauge() {
  const pxPerMm = state.pxPerMm || getInitialPxPerMm();
  const slider = $('#pt-cal-slider');
  slider.value = pxPerMm.toFixed(2);
  const refCardWidthPx = 63.5 * pxPerMm;
  $('#pt-ref-card').style.width = `${Math.round(refCardWidthPx)}px`;
  const effectivePpi = Math.round(pxPerMm * 25.4 * (window.devicePixelRatio || 1));
  $('#pt-cal-readout').textContent = ` · ${pxPerMm.toFixed(2)} CSS px/mm (~${effectivePpi} PPI @ ${window.devicePixelRatio || 1}x zoom)`;

  const list = $('#pt-gauge-list');
  list.innerHTML = PT_SIZES.map((item) => {
    const hPx = Math.max(1.5, item.mm * pxPerMm);
    return `
      <div class="pt-gauge-row">
        <div class="pt-bar-well" title="Physical height: ${item.mm.toFixed(2)} mm (${hPx.toFixed(1)} CSS px)">
          <div class="pt-real-bar" style="height:${hPx.toFixed(2)}px"></div>
        </div>
        <div class="pt-size-meta">
          <strong>${item.label}</strong>
          <span>${item.mm.toFixed(2)} mm</span>
        </div>
        <div class="pt-examples">
          <div>${escapeHtml(item.examples)}</div>
          <div class="pt-tip">${escapeHtml(item.sleeveTip)}</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-pick-pt="${item.pt}">Use ${item.label}</button>
      </div>
    `;
  }).join('');
}

function openPtGauge(targetSelectId = 'in-pt') {
  state.ptTargetSelectId = targetSelectId;
  if (!state.pxPerMm) state.pxPerMm = getInitialPxPerMm();
  renderPtGauge();
  $('#pt-gauge-dialog').showModal();
}

// --- Base Defaults & Auto-Protection Rules Dialog ---
function describeRuleMatch(m = {}) {
  const bits = [];
  if (m.player) bits.push(`Player contains "${m.player}"`);
  if (m.is_pc) bits.push('PC');
  if (m.set_contains) bits.push(`Set contains "${m.set_contains}"`);
  if (m.material) bits.push(`Stock = ${m.material}`);
  if (m.min_pt) bits.push(`≥ ${m.min_pt}pt`);
  if (m.is_plate) bits.push('Printing Plate');
  if (m.is_auto) bits.push('Auto');
  if (m.is_mem) bits.push('Mem/Patch');
  if (m.is_rookie) bits.push('Rookie');
  return bits.length ? bits.join(' + ') : 'Any card';
}

function describeRuleOutput(r) {
  const out = [];
  if (r.sleeve) out.push(`Sleeve: ${r.sleeve}`);
  if (r.holder) out.push(`Case: ${r.holder}`);
  if (!out.length && r.protection) out.push(r.protection);
  return out.join(' + ') || '—';
}

function renderRulesList() {
  const list = $('#rules-list');
  if (!state.draftRules.length) {
    list.innerHTML = '<p class="muted">No custom rules yet — all cards will use your Fallback Sleeve &amp; Case.</p>';
    return;
  }
  list.innerHTML = state.draftRules
    .map(
      (r, idx) => `
      <div class="rule-item${r.enabled === false ? ' is-disabled' : ''}" data-rule-idx="${idx}">
        <div class="rule-item-left">
          <input type="checkbox" data-rule-toggle="${idx}" ${r.enabled !== false ? 'checked' : ''} aria-label="Enable rule">
          <strong>${idx + 1}. ${escapeHtml(r.name || describeRuleMatch(r.match))}</strong>
          <span class="muted">(${escapeHtml(describeRuleMatch(r.match))})</span>
          <span class="badge badge-trade">→ ${escapeHtml(describeRuleOutput(r))}</span>
        </div>
        <div class="rule-item-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-rule-up="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Move rule up">↑</button>
          <button type="button" class="btn btn-ghost btn-sm" data-rule-down="${idx}" ${idx === state.draftRules.length - 1 ? 'disabled' : ''} aria-label="Move rule down">↓</button>
          <button type="button" class="btn btn-danger btn-sm" data-rule-del="${idx}">Remove</button>
        </div>
      </div>
    `
    )
    .join('');
}

function openRulesDialog() {
  const base = state.settings.base_defaults || DEFAULT_SETTINGS.base_defaults;
  $('#cfg-def-condition').value = base.condition || 'NM-MT';
  $('#cfg-def-material').value = base.material || 'Standard';
  $('#cfg-def-pt').value = String(base.thickness_pt || 35);
  $('#cfg-def-sleeve').value = base.sleeve || 'Inner Sleeve';
  $('#cfg-def-holder').value = base.holder || 'None';
  $('#cfg-def-location').value = base.location || '';
  state.draftRules = structuredClone(state.settings.protection_rules || []);
  renderRulesList();
  $('#rules-dialog').showModal();
}

async function saveRulesFromDialog() {
  const sleeve = $('#cfg-def-sleeve').value;
  const holder = $('#cfg-def-holder').value;
  const nextSettings = {
    base_defaults: {
      condition: $('#cfg-def-condition').value,
      material: $('#cfg-def-material').value,
      thickness_pt: Number($('#cfg-def-pt').value) || 35,
      sleeve,
      holder,
      protection: formatProtection(sleeve, holder),
      location: $('#cfg-def-location').value.trim()
    },
    protection_rules: state.draftRules
  };
  const { settings } = await api('/api/settings', { method: 'PUT', body: nextSettings });
  state.settings = settings;
  updateIntakeLiveHints();
  $('#rules-dialog').close();
  showToast('Saved base defaults & auto-protection rules.');
}

// --- Power Bulk Edit & Line-by-Line Editor ---
function setBulkEditMode(mode) {
  for (const btn of $$('[data-bulk-mode]')) {
    const active = btn.dataset.bulkMode === mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  $('#bulk-batch-form').hidden = mode !== 'batch';
  $('#bulk-lines-panel').hidden = mode !== 'lines';
}

function renderBulkLinesTable(cards) {
  const tbody = $('#bulk-lines-tbody');
  const matOpts = getFieldList('materials').map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
  const ptOpts = PT_SIZES.map((p) => `<option value="${p.pt}">${p.label}</option>`).join('');
  const sleeveOpts = getFieldList('sleeves').map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');
  const holderOpts = getFieldList('holders').map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');
  const targetChoices = [...new Set([...getFieldList('holders').filter((h) => h !== 'None'), ...getFieldList('sleeves').filter((s) => s !== 'None')])];
  const targetOpts =
    '<option value="">—</option>' +
    targetChoices.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');

  tbody.innerHTML = cards
    .map(
      (c) => `
      <tr data-line-id="${c.id}">
        <td style="width:70px"><input data-field="card_number" value="${escapeHtml(c.card_number)}"></td>
        <td style="min-width:165px"><input data-field="player" value="${escapeHtml(c.player)}"></td>
        <td style="min-width:105px"><input data-field="variant" value="${escapeHtml(c.variant)}"></td>
        <td style="min-width:110px"><select data-field="material">${matOpts}</select></td>
        <td style="width:78px"><select data-field="thickness_pt">${ptOpts}</select></td>
        <td style="min-width:115px"><select data-field="sleeve">${sleeveOpts}</select></td>
        <td style="min-width:115px"><select data-field="holder">${holderOpts}</select></td>
        <td style="min-width:110px"><select data-field="target_protection">${targetOpts}</select></td>
        <td style="min-width:110px"><input data-field="location" list="dl-locations" value="${escapeHtml(c.location)}"></td>
        <td style="width:58px"><input data-field="qty" type="number" min="1" value="${c.qty}"></td>
      </tr>
    `
    )
    .join('');

  cards.forEach((c) => {
    const row = tbody.querySelector(`tr[data-line-id="${c.id}"]`);
    if (!row) return;
    row.querySelector('[data-field="material"]').value = c.material || 'Standard';
    row.querySelector('[data-field="thickness_pt"]').value = String(c.thickness_pt || 35);
    row.querySelector('[data-field="sleeve"]').value = c.sleeve || 'Inner Sleeve';
    row.querySelector('[data-field="holder"]').value = c.holder || 'None';
    row.querySelector('[data-field="target_protection"]').value = c.target_protection || '';
  });
}

function openBulkEditDialog(cards, title = null, defaultMode = 'batch') {
  if (!cards || !cards.length) {
    showToast('Select at least one card first.');
    return;
  }
  state.bulkEditCards = cards;
  $('#bulk-edit-title').textContent = title || `Bulk Edit ${cards.length} Card${cards.length === 1 ? '' : 's'}`;
  $('#bulk-batch-desc').textContent = `Updating ${cards.length} card${cards.length === 1 ? '' : 's'}. Only fields you change below will be modified.`;

  $('#be-material').value = '';
  $('#be-finish').value = '__unchanged__';
  $('#be-pt').value = '';
  $('#be-sleeve').value = '';
  $('#be-holder').value = '';
  $('#be-target-protection').value = '__unchanged__';
  $('#be-location').value = '';
  $('#be-condition').value = '';
  $('#be-pc').value = '';
  $('#be-trade').value = '';
  $('#be-plate').value = '';
  $('#be-fav').value = '';
  $('#be-reapply-rules').checked = false;

  renderBulkLinesTable(cards);
  setBulkEditMode(defaultMode);
  $('#bulk-edit-dialog').showModal();
}

function renderReleaseChecklistHtml(s, showGaps, isNested) {
  const byNum = new Map();
  const nonNumeric = [];
  for (const c of s.cards) {
    if (c.card_number_num !== null && c.card_number_num !== undefined && /^\d+$/.test(c.card_number)) {
      const prev = byNum.get(c.card_number_num);
      if (!prev) byNum.set(c.card_number_num, { ...c });
      else prev.qty += c.qty;
    } else {
      nonNumeric.push(c);
    }
  }

  const famDef = findProductFamily(s.set_name);
  const memberDef = famDef?.members.find((m) => m.name.toLowerCase() === String(s.set_name || '').toLowerCase());
  const rangeKey = `${s.season}||${s.set_name}`;
  const customRange = s.custom_range || state.settings?.set_ranges?.[rangeKey] || null;
  const rangeStart = customRange?.start ? Number(customRange.start) : memberDef?.range ? memberDef.range[0] : 1;
  const maxOwned = s.max_card_num || 0;
  const defaultEnd = memberDef?.range ? Math.max(memberDef.range[1], maxOwned) : Math.min(maxOwned, 500);
  const rangeEnd = customRange?.end ? Number(customRange.end) : defaultEnd;

  const totalSlots = rangeEnd >= rangeStart ? rangeEnd - rangeStart + 1 : 0;
  const pct = totalSlots > 0 ? Math.min(100, Math.round((byNum.size / totalSlots) * 100)) : null;

  const isGalleryMode = state.setsMode === 'gallery';
  const itemsHtml = [];

  const renderSlot = (n, card) => {
    if (isGalleryMode) {
      if (card) {
        return `
          <div class="set-slot-card${card.qty > 1 ? ' is-dupe' : ''}">
            ${buildPhotoFrameHtml(card)}
            <div><strong>#${n}</strong> ${escapeHtml(card.player)}</div>
            <div class="set-variant">${escapeHtml(card.variant || 'Base')} · ×${card.qty}</div>
            <div class="row-actions">
              <button type="button" class="btn btn-sm btn-secondary" data-tile-inc="${card.id}">+1</button>
              <button type="button" class="btn btn-sm btn-ghost" data-edit-id="${card.id}">Edit</button>
            </div>
          </div>
        `;
      }
      return `
        <button type="button" class="set-slot-blank"
          data-tile-missing="${n}" data-season="${escapeHtml(s.season)}" data-set="${escapeHtml(s.set_name)}"
          title="Missing #${n} — Click to log in Quick Entry">
          <span>#${n}</span>
          <span style="font-size:0.7rem;font-weight:500;">Missing · + Add</span>
        </button>
      `;
    }

    if (card) {
      const cls = card.qty > 1 ? 'is-dupe' : 'is-owned';
      return `
        <button type="button" class="checklist-tile ${cls}" data-tile-inc="${card.id}"
          title="#${n} ${escapeHtml(card.player)} (Owned ×${card.qty}) — Click for +1">
          <span>#${n}</span><span class="tile-qty">×${card.qty}</span>
        </button>
      `;
    }
    return `
      <button type="button" class="checklist-tile is-missing"
        data-tile-missing="${n}" data-season="${escapeHtml(s.season)}" data-set="${escapeHtml(s.set_name)}"
        title="Missing #${n} — Click to add">
        <span>#${n}</span>
      </button>
    `;
  };

  const maxRenderedSlots = isGalleryMode ? 350 : 600;
  if (showGaps && rangeEnd >= rangeStart && rangeEnd - rangeStart <= maxRenderedSlots) {
    for (let n = rangeStart; n <= rangeEnd; n++) {
      itemsHtml.push(renderSlot(n, byNum.get(n) || null));
    }
  } else {
    for (const [n, card] of byNum.entries()) {
      itemsHtml.push(renderSlot(n, card));
    }
  }

  for (const c of nonNumeric) {
    if (isGalleryMode) {
      itemsHtml.push(`
        <div class="set-slot-card${c.qty > 1 ? ' is-dupe' : ''}">
          ${buildPhotoFrameHtml(c)}
          <div><strong>${escapeHtml(c.card_number || '—')}</strong> ${escapeHtml(c.player)}</div>
          <div class="set-variant">${escapeHtml(c.variant || 'Base')} · ×${c.qty}</div>
          <div class="row-actions">
            <button type="button" class="btn btn-sm btn-secondary" data-tile-inc="${c.id}">+1</button>
            <button type="button" class="btn btn-sm btn-ghost" data-edit-id="${c.id}">Edit</button>
          </div>
        </div>
      `);
    } else {
      const cls = c.qty > 1 ? 'is-dupe' : 'is-owned';
      itemsHtml.push(`
        <button type="button" class="checklist-tile ${cls}" data-tile-inc="${c.id}"
          title="${escapeHtml(c.card_number || c.player)} (Owned ×${c.qty}) — Click for +1">
          <span>${escapeHtml(c.card_number || c.player.slice(0, 5))}</span><span class="tile-qty">×${c.qty}</span>
        </button>
      `);
    }
  }

  const title = isNested
    ? s.set_name || 'Unspecified Set'
    : [s.season, s.set_name || 'Unspecified Set'].filter(Boolean).join(' · ');

  return `
    <div class="${isNested ? 'release-subcard' : 'set-card'}">
      <div class="set-card-header">
        <div>
          <h4 class="set-card-title">${escapeHtml(title)}</h4>
          <div class="set-card-meta">
            <span><strong>${s.unique_cards}</strong> unique</span>
            <span><strong>${s.total_cards}</strong> total</span>
            ${pct !== null ? `<span class="badge badge-pc">${byNum.size}/${totalSlots} (${pct}%)</span>` : ''}
            ${s.extra_copies > 0 ? `<span class="badge badge-dupe">+${s.extra_copies} extras</span>` : ''}
            ${s.rookies > 0 ? `<span class="badge badge-rc">${s.rookies} RC</span>` : ''}
            ${s.plates > 0 ? `<span class="badge badge-plate-cyan">${s.plates} Plate</span>` : ''}
          </div>
        </div>
        <div class="set-card-actions">
          <label class="set-range-form" title="Manually set the ending card number of this checklist (saved automatically)">
            <span>End #</span>
            <input type="number" min="1" max="2000" value="${rangeEnd || ''}" placeholder="250"
              data-set-end-key="${escapeHtml(rangeKey)}" data-set-start="${rangeStart}">
          </label>
          <button type="button" class="btn btn-sm btn-secondary" data-compare-set="${escapeHtml(s.set_name)}" title="Compare this set across seasons">
            Compare Years
          </button>
          <button type="button" class="btn btn-sm btn-primary"
            data-bulk-edit-set-season="${escapeHtml(s.season)}"
            data-bulk-edit-set-name="${escapeHtml(s.set_name)}">
            Bulk Edit
          </button>
          <button type="button" class="btn btn-sm btn-secondary"
            data-use-set-season="${escapeHtml(s.season)}"
            data-use-set-name="${escapeHtml(s.set_name)}">
            Use in Entry
          </button>
          <button type="button" class="btn btn-sm btn-secondary"
            data-filter-set-season="${escapeHtml(s.season)}"
            data-filter-set-name="${escapeHtml(s.set_name)}">
            Filter
          </button>
        </div>
      </div>
      <div class="${isGalleryMode ? 'set-gallery-grid' : 'checklist-tiles'}">${itemsHtml.join('')}</div>
    </div>
  `;
}

// --- Guarded Field Values Manager Dialog ---
async function openFieldsDialog(initialKey = 'card_formats') {
  state.activeFieldListKey = FIELD_LIST_META[initialKey] ? initialKey : 'card_formats';
  const { lists } = await api('/api/field-lists');
  state.fieldListsData = lists;
  renderFieldsDialog();
  $('#fields-dialog').showModal();
  $('#fields-new-input').focus();
}

function renderFieldsDialog() {
  const lists = state.fieldListsData;
  if (!lists) return;

  $('#fields-cat-tabs').innerHTML = Object.values(lists)
    .map(
      (cat) => `
      <button type="button" role="tab" class="subtab-btn${cat.key === state.activeFieldListKey ? ' is-active' : ''}"
        aria-selected="${cat.key === state.activeFieldListKey}" data-field-cat="${cat.key}">
        ${escapeHtml(cat.label)}
      </button>
    `
    )
    .join('');

  const active = lists[state.activeFieldListKey];
  if (!active) return;

  $('#fields-items-list').innerHTML = active.items
    .map((item) => {
      const lockedReason =
        item.usage_count > 0
          ? `Used by ${item.usage_count} card${item.usage_count === 1 ? '' : 's'} — reassign or rename first`
          : item.rule_refs > 0
            ? `Referenced by ${item.rule_refs} default/rule — update Defaults & Rules first`
            : 'At least one option is required';
      return `
        <div class="field-value-row">
          <div class="field-value-left">
            <strong>${escapeHtml(item.value)}</strong>
            <span class="badge ${item.usage_count > 0 ? 'badge-pc' : 'badge-neutral'}">${item.usage_count} card${item.usage_count === 1 ? '' : 's'}</span>
            ${item.rule_refs > 0 ? `<span class="badge badge-trade">${item.rule_refs} rule${item.rule_refs === 1 ? '' : 's'}</span>` : ''}
            ${!item.can_delete ? `<span class="badge badge-dupe" title="${escapeHtml(lockedReason)}">Protected</span>` : ''}
          </div>
          <div class="field-value-actions">
            ${item.usage_count > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-field-view="${escapeHtml(item.value)}">View Cards</button>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" data-field-rename="${escapeHtml(item.value)}">Rename / Merge</button>
            <button type="button" class="btn btn-danger btn-sm" data-field-delete="${escapeHtml(item.value)}"
              ${item.can_delete ? '' : `disabled title="${escapeHtml(lockedReason)}"`}>
              Delete
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

// --- Compare Same Set Over Years ---
async function openCompareYearsDialog(preselectSet = '') {
  const sets = state.summary?.facets?.sets || [];
  const fams = state.summary?.facets?.set_families || [];
  const select = $('#cmp-set-select');
  const opts = [];
  if (sets.length) {
    opts.push('<optgroup label="Exact Sets">' + sets.map((s) => `<option value="set:${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('') + '</optgroup>');
  }
  if (fams.length) {
    opts.push('<optgroup label="Product Lines (All Releases)">' + fams.map((f) => `<option value="fam:${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('') + '</optgroup>');
  }
  select.innerHTML = opts.join('') || '<option value="">No sets logged yet</option>';

  if (preselectSet && sets.includes(preselectSet)) {
    select.value = `set:${preselectSet}`;
  } else if (preselectSet && fams.includes(preselectSet)) {
    select.value = `fam:${preselectSet}`;
  }
  $('#compare-dialog').showModal();
  await renderCompareYears();
}

async function renderCompareYears() {
  const val = $('#cmp-set-select').value;
  const lanes = $('#compare-lanes');
  if (!val) {
    lanes.innerHTML = '<p class="muted">Log cards in a set across one or more seasons to compare them side-by-side here.</p>';
    return;
  }
  const params = val.startsWith('fam:')
    ? `set_family=${encodeURIComponent(val.slice(4))}`
    : `set_name=${encodeURIComponent(val.slice(4))}`;
  const data = await api(`/api/compare-years?${params}`);
  if (!data.seasons.length) {
    lanes.innerHTML = '<p class="muted">No cards found for that selection.</p>';
    return;
  }

  lanes.innerHTML = data.seasons
    .map(
      (yr) => `
      <div class="compare-year-col">
        <div>
          <h3>${escapeHtml(yr.season)}</h3>
          <div class="set-variant">${yr.total_unique} card${yr.total_unique === 1 ? '' : 's'} · ${yr.with_photos} photo${yr.with_photos === 1 ? '' : 's'}</div>
          <div class="tag-row" style="margin-top:0.25rem;">
            ${yr.pts.map((p) => `<span class="pt-pill">${escapeHtml(p)}</span>`).join('')}
            ${yr.materials.map((m) => `<span class="badge badge-neutral">${escapeHtml(m)}</span>`).join('')}
            ${yr.finishes.map((f) => `<span class="badge badge-trade">${escapeHtml(f)}</span>`).join('')}
          </div>
        </div>
        <div class="compare-card-stack">
          ${yr.cards
            .slice(0, 8)
            .map(
              (c) => `
            <div class="set-slot-card">
              ${buildPhotoFrameHtml(c, state.compareSide)}
              <div><strong>${c.card_number ? '#' + escapeHtml(c.card_number) + ' ' : ''}</strong>${escapeHtml(c.player)}</div>
              <div class="set-variant">${escapeHtml([c.subset, c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' · ') || 'Base')}</div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    )
    .join('');
}

// --- Sets & Checklists (Nested Product Family -> Releases) ---
async function loadSetsView() {
  const data = await api('/api/sets');
  const families = data.families || [];
  const grid = $('#sets-grid');
  if (!families.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>No sets logged yet</h3>
        <p>Add cards with a Season &amp; Set above to automatically build interactive number checklists grouped by product line (OPC, SP, Upper Deck Series, etc.).</p>
      </div>
    `;
    return;
  }

  const showGaps = state.showSetGaps;

  grid.innerHTML = families
    .map((fam, idx) => {
      const catalogFam = PRODUCT_FAMILIES.find((f) => f.family === fam.set_family);
      const isMultiRelease = fam.releases.length > 1 || (catalogFam && catalogFam.members.length > 1);

      if (!isMultiRelease) {
        const single = fam.releases[0];
        return `<div class="${idx >= 6 ? 'deferred-section' : ''}">${renderReleaseChecklistHtml(single, showGaps, false)}</div>`;
      }

      const famTitle = [fam.season, fam.set_family].filter(Boolean).join(' · ');
      const ownedNames = new Set(fam.releases.map((r) => String(r.set_name || '').toLowerCase()));
      const unloggedSiblings = (catalogFam?.members || []).filter(
        (m) => !ownedNames.has(m.name.toLowerCase())
      );

      return `
        <article class="family-card${idx >= 6 ? ' deferred-section' : ''}">
          <div class="set-card-header">
            <div>
              <h3 class="set-card-title">${escapeHtml(famTitle)} <span class="badge badge-neutral">${fam.releases.length} set${fam.releases.length === 1 ? '' : 's'}</span></h3>
              <div class="set-card-meta">
                <span><strong>${fam.unique_cards}</strong> unique</span>
                <span><strong>${fam.total_cards}</strong> total</span>
                ${fam.extra_copies > 0 ? `<span class="badge badge-dupe">+${fam.extra_copies} extras</span>` : ''}
                ${fam.rookies > 0 ? `<span class="badge badge-rc">${fam.rookies} RC</span>` : ''}
                ${fam.plates > 0 ? `<span class="badge badge-plate-cyan">${fam.plates} Plate</span>` : ''}
              </div>
            </div>
            <div class="set-card-actions">
              <button type="button" class="btn btn-sm btn-primary"
                data-bulk-edit-family-season="${escapeHtml(fam.season)}"
                data-bulk-edit-family-name="${escapeHtml(fam.set_family)}">
                Bulk Edit Entire Line
              </button>
              <button type="button" class="btn btn-sm btn-secondary"
                data-filter-family-season="${escapeHtml(fam.season)}"
                data-filter-family-name="${escapeHtml(fam.set_family)}">
                Filter Line
              </button>
            </div>
          </div>

          <div class="family-releases">
            ${fam.releases.map((rel) => renderReleaseChecklistHtml(rel, showGaps, true)).join('')}
          </div>

          ${
            unloggedSiblings.length
              ? `<div class="sibling-quick-add">
                  <span>Other sets in ${escapeHtml(fam.set_family)}:</span>
                  ${unloggedSiblings
                    .map(
                      (m) => `<button type="button" class="sibling-pill" data-use-set-season="${escapeHtml(fam.season)}" data-use-set-name="${escapeHtml(m.name)}">+ ${escapeHtml(m.label)} <span class="sibling-pill-meta">${m.thickness_pt}pt</span></button>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </article>
      `;
    })
    .join('');
}

// --- PC & Supplies Tab ---
async function loadPcAndSuppliesView() {
  const pinned = state.settings?.pinned_pcs || [];
  if (!state.activePcPlayer && pinned.length) {
    state.activePcPlayer = pinned[0];
  } else if (state.activePcPlayer && pinned.length && !pinned.includes(state.activePcPlayer)) {
    state.activePcPlayer = pinned[0];
  }

  renderPinnedPcBar(pinned);
  await Promise.all([
    renderPcDetail(state.activePcPlayer),
    renderSuppliesList(),
    studio?.loadRainbowsView ? studio.loadRainbowsView() : Promise.resolve()
  ]);
}

function renderPinnedPcBar(pinned) {
  const bar = $('#pc-pinned-bar');
  if (!pinned.length) {
    bar.innerHTML = '<span class="muted">No players pinned yet — type a player above (like Connor Zary) and click Pin PC.</span>';
    return;
  }
  bar.innerHTML = pinned
    .map(
      (p) => `
      <span class="pc-pin-chip${p === state.activePcPlayer ? ' is-active' : ''}">
        <button type="button" data-select-pc="${escapeHtml(p)}">${escapeHtml(p)}</button>
        <button type="button" class="pc-unpin" data-unpin-pc="${escapeHtml(p)}" aria-label="Unpin ${escapeHtml(p)}">&times;</button>
      </span>
    `
    )
    .join('');
}

async function renderPcDetail(playerName) {
  const body = $('#pc-detail-body');
  if (!playerName) {
    body.innerHTML = '';
    return;
  }
  const data = await api(`/api/pc?player=${encodeURIComponent(playerName)}`);
  if (!data.cards.length) {
    body.innerHTML = `<p class="muted">No cards matching <strong>${escapeHtml(playerName)}</strong> yet.</p>`;
    return;
  }

  const cmykHtml = ['Cyan', 'Magenta', 'Yellow', 'Black']
    .map((color) => {
      const owned = data.plates[color] || [];
      return `
        <div class="cmyk-slot cmyk-${color.toLowerCase()}${owned.length ? ' is-owned' : ''}">
          <span class="cmyk-title">${color} 1/1</span>
          <span class="cmyk-count">${owned.length ? `${owned.length} owned` : 'Missing'}</span>
        </div>
      `;
    })
    .join('');

  const rainbowsHtml = data.rainbows
    .map(
      (g) => `
      <div class="rainbow-group">
        <div class="rainbow-group-title">${escapeHtml(g.key)}</div>
        <div class="rainbow-pills">
          ${g.cards
            .map(
              (c) => `
            <button type="button" class="rainbow-card-btn" data-pc-edit="${c.id}">
              <span>${escapeHtml(c.variant)}${c.serial_number ? ' ' + escapeHtml(c.serial_number) : ''}</span>
              ${c.card_format !== 'Single' ? `<span class="badge badge-multi">${escapeHtml(c.card_format)}</span>` : ''}
              <span class="pt-pill">${c.thickness_pt}pt</span>
              <span class="muted">${escapeHtml(c.protection)}</span>
              ${c.qty > 1 ? `<span class="badge badge-dupe">×${c.qty}</span>` : ''}
              ${c.needs_upgrade ? `<span class="badge badge-upgrade">Needs ${escapeHtml(c.target_protection)}</span>` : ''}
            </button>
          `
            )
            .join('')}
        </div>
      </div>
    `
    )
    .join('');

  body.innerHTML = `
    <div class="header-stats">
      <div class="stat-pill"><dt>Unique</dt><dd>${data.stats.unique}</dd></div>
      <div class="stat-pill"><dt>Total</dt><dd>${data.stats.total}</dd></div>
      <div class="stat-pill"><dt>Multi-Player</dt><dd>${data.stats.multi_player}</dd></div>
      <div class="stat-pill"><dt>Plates 1/1</dt><dd>${data.stats.plates}</dd></div>
      <div class="stat-pill stat-pill-dupes"><dt>Needs Case</dt><dd>${data.stats.needs_upgrade}</dd></div>
    </div>
    <div>
      <h3 style="margin:0.5rem 0 0.4rem;font-size:0.86rem;">CMYK Printing Plates (1/1)</h3>
      <div class="cmyk-grid">${cmykHtml}</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:0.5rem;margin-top:0.5rem;">
      <h3 style="margin:0;font-size:0.86rem;">Cards &amp; Rainbows (Singles + Multi-Player)</h3>
      ${rainbowsHtml}
    </div>
  `;
}

async function renderSuppliesList() {
  const data = await api('/api/supplies-needed');
  const body = $('#supplies-body');

  if (!data.buckets.length) {
    body.innerHTML = `
      <div class="empty-state" style="padding:1.5rem 1rem;">
        <h3>All sleeved up!</h3>
        <p>No cards are currently flagged as needing an upgrade. Set <strong>Needs Upgrade To</strong> on a card (or click <strong>Check Rules for Upgrades</strong>) when you're out of Mag-Touches or thick sleeves.</p>
      </div>
    `;
    return;
  }

  body.innerHTML = data.buckets
    .map(
      (b) => `
      <div class="supply-bucket">
        <div class="supply-bucket-head">
          <div>
            <strong>${escapeHtml(b.key)}</strong>
            <span class="badge badge-upgrade">${b.cards_count} needed</span>
            ${b.shortfall > 0 ? `<span class="badge badge-dupe">Buy ${b.shortfall}</span>` : '<span class="badge badge-pc">In stock</span>'}
          </div>
          <label class="supply-stock-control">
            <span>On hand:</span>
            <input type="number" min="0" value="${b.on_hand}" data-supply-key="${escapeHtml(b.key)}">
          </label>
        </div>
        <div class="supply-card-list">
          ${b.cards
            .map(
              (c) => `
            <div class="supply-card-item">
              <span><strong>${escapeHtml(c.player)}</strong> · ${escapeHtml([c.season, c.set_name, c.card_number ? '#' + c.card_number : '', c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' '))} <span class="muted">(in ${escapeHtml(c.protection)})</span></span>
              <button type="button" class="btn btn-sm btn-primary" data-mark-upgraded="${c.id}" data-new-prot="${escapeHtml(c.target_protection)}">Mark Cased</button>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    )
    .join('');
}

// --- Bulk Bar ---
function updateBulkBar() {
  const bar = $('#bulk-bar');
  const count = state.selectedIds.size;
  bar.hidden = count === 0;
  $('#bulk-count').textContent = `${count} card${count === 1 ? '' : 's'} selected`;
}

// --- Data Loading ---
async function loadCards() {
  const effectiveView = state.activeTab === 'dupes' ? 'trade' : state.viewFilter;
  const params = new URLSearchParams({
    view: effectiveView,
    q: state.q,
    season: state.season,
    set_family: state.set_family,
    set_name: state.set_name,
    team: state.team,
    material: state.material,
    protection: state.protection,
    location: state.location,
    limit: '1000'
  });
  const data = await api(`/api/cards?${params.toString()}`);
  renderTable(data);
}

async function refreshAll() {
  const summary = await api('/api/summary');
  renderSummary(summary);
  if (state.activeTab === 'sets') await loadSetsView();
  else if (state.activeTab === 'pc') await loadPcAndSuppliesView();
  else if (state.activeTab === 'binders') {
    await studio?.loadBindersView?.();
    await aiExtra?.loadBoxCapacity?.();
  } else await loadCards();
}

function switchTab(tab) {
  state.activeTab = tab;
  for (const btn of $$('.view-tab')) {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }

  const invPanel = $('#panel-inventory');
  const setsPanel = $('#panel-sets');
  const pcPanel = $('#panel-pc');
  const bindersPanel = $('#panel-binders');

  invPanel.classList.toggle('is-inactive', tab !== 'inventory' && tab !== 'dupes');
  setsPanel.classList.toggle('is-inactive', tab !== 'sets');
  pcPanel.classList.toggle('is-inactive', tab !== 'pc');
  if (bindersPanel) bindersPanel.classList.toggle('is-inactive', tab !== 'binders');

  if (tab === 'sets') {
    loadSetsView();
  } else if (tab === 'pc') {
    loadPcAndSuppliesView();
  } else if (tab === 'binders') {
    studio?.loadBindersView?.();
  } else {
    $('#dupes-banner').hidden = tab !== 'dupes';
    $('#quick-filter-pills').hidden = tab === 'dupes';
    loadCards();
  }
}

// --- Intake Submit ---
function resetCardFieldsAfterAdd() {
  const lockSet = $('#intake-lock-set').checked;
  if (!lockSet) {
    $('#in-season').value = '';
    $('#in-set').value = '';
    $('#in-subset').value = '';
    $('#in-location').value = '';
    $('#in-material').value = '';
    $('#in-pt').value = '';
  }
  $('#in-number').value = '';
  $('#in-player').value = '';
  $('#in-team').value = '';
  $('#in-variant').value = 'Base';
  $('#in-qty').value = '1';
  $('#in-finish').value = '';
  $('#in-patch-type').value = '';
  $('#in-sig-variation').value = '';
  $('#in-patch-wrap').hidden = true;
  $('#in-sig-wrap').hidden = true;
  $('#in-sleeve').value = 'Auto';
  $('#in-holder').value = 'Auto';
  $('#in-target-protection').value = '';
  $('#in-serial').value = '';
  $('#in-graded').value = '';
  $('#in-value').value = '';
  if ($('#in-paid')) $('#in-paid').value = '';
  if ($('#in-source')) $('#in-source').value = '';
  if ($('#in-status')) $('#in-status').value = 'Owned';
  if ($('#in-mail-note')) $('#in-mail-note').value = '';
  if ($('#in-mail-wrap')) $('#in-mail-wrap').hidden = true;
  $('#in-plate-color').value = '';
  $('#in-plate-color-wrap').hidden = true;
  for (const id of ['#in-rookie', '#in-auto', '#in-mem', '#in-plate', '#in-insert', '#in-pc', '#in-trade', '#in-fav', '#in-sentimental', '#in-blah']) {
    $(id).checked = false;
  }
  state.matches = [];
  state.exactMatch = null;
  state.notDupeOpen = false;
  state.notDupeReason = '';
  renderDupeRadar();
  updateIntakeLiveHints();
  $('#in-number').focus();
}

async function incrementCardWithUndo(id, delta = 1) {
  const res = await api(`/api/cards/${id}/qty`, { method: 'POST', body: { delta } });
  await refreshAll();
  const c = res.card;
  const label = `${c.card_number ? '#' + c.card_number + ' ' : ''}${c.player}`;
  showToast(
    delta > 0 ? `+${delta} ${label} (now ×${c.qty})` : `${delta} ${label} (now ×${c.qty})`,
    { undo: () => api(`/api/cards/${id}/qty`, { method: 'POST', body: { delta: -delta } }) }
  );
  return res;
}

async function submitIntakeCard({ forceSeparate = false, distinctReason = '' } = {}) {
  saveStickyIntake();

  const qtyToAdd = Math.max(1, Number.parseInt($('#in-qty').value || '1', 10) || 1);
  let playerVal = $('#in-player').value.trim();

  if (!playerVal && state.exactMatch && !forceSeparate) {
    await incrementCardWithUndo(state.exactMatch.id, qtyToAdd);
    resetCardFieldsAfterAdd();
    return;
  }

  if (!playerVal && forceSeparate) {
    const ref = state.exactMatch || state.matches[0];
    if (ref?.player) {
      playerVal = ref.player;
      $('#in-player').value = ref.player;
      if (!$('#in-team').value.trim() && ref.team) $('#in-team').value = ref.team;
    }
  }

  if (!playerVal) {
    $('#in-player').reportValidity();
    $('#in-player').focus();
    return;
  }

  const payload = {
    season: $('#in-season').value.trim(),
    set_name: $('#in-set').value.trim(),
    subset: $('#in-subset').value.trim(),
    card_number: $('#in-number').value.trim(),
    player: playerVal,
    team: $('#in-team').value.trim(),
    variant: $('#in-variant').value.trim() || 'Base',
    material: $('#in-material').value,
    finish: $('#in-finish').value,
    patch_type: $('#in-patch-type').value.trim(),
    sig_variation: $('#in-sig-variation').value.trim(),
    thickness_pt: $('#in-pt').value,
    sleeve: $('#in-sleeve').value,
    holder: $('#in-holder').value,
    target_protection: $('#in-target-protection').value,
    serial_number: $('#in-serial').value.trim(),
    graded: $('#in-graded').value.trim(),
    qty: qtyToAdd,
    condition: $('#in-condition').value,
    location: $('#in-location').value.trim(),
    est_value: $('#in-value').value,
    paid_price: $('#in-paid')?.value || '',
    source: $('#in-source')?.value.trim() || '',
    status: $('#in-status')?.value || 'Owned',
    mail_note: $('#in-mail-note')?.value.trim() || '',
    is_rookie: $('#in-rookie').checked ? 1 : 0,
    is_auto: $('#in-auto').checked ? 1 : 0,
    is_mem: $('#in-mem').checked ? 1 : 0,
    is_plate: $('#in-plate').checked ? 1 : 0,
    plate_color: $('#in-plate').checked ? $('#in-plate-color').value : '',
    is_insert: $('#in-insert').checked ? 1 : 0,
    is_pc: $('#in-pc').checked ? 1 : 0,
    for_trade: $('#in-trade').checked ? 1 : 0,
    is_fav: $('#in-fav').checked ? 1 : 0,
    is_sentimental: $('#in-sentimental').checked ? 1 : 0,
    is_blah: $('#in-blah').checked ? 1 : 0,
    distinct_reason: forceSeparate ? (distinctReason.trim() || 'Marked Not a Dupe') : '',
    forceSeparate,
    mergeIfExists: !forceSeparate
  };

  try {
    const result = await api('/api/cards', { method: 'POST', body: payload });
    const c = result.card;
    const label = `${c.card_number ? '#' + c.card_number + ' ' : ''}${c.player}`;

    if (result.action === 'incremented') {
      showToast(`Merged dupe: ${label} (${result.previousQty} → ${c.qty})`, {
        undo: () => api(`/api/cards/${c.id}/qty`, { method: 'POST', body: { delta: -result.delta } })
      });
    } else if (forceSeparate) {
      showToast(`Added separately (≠ ${c.distinct_reason}): ${label}`, {
        undo: () => api(`/api/cards/${c.id}`, { method: 'DELETE' })
      });
    } else {
      showToast(`Added ${label} (${c.thickness_pt}pt · ${c.protection})`, {
        undo: () => api(`/api/cards/${c.id}`, { method: 'DELETE' })
      });
    }

    resetCardFieldsAfterAdd();
    await refreshAll();
  } catch (err) {
    showToast(`Error: ${err.message}`);
  }
}

async function handleIntakeSubmit(e) {
  e.preventDefault();
  await submitIntakeCard({ forceSeparate: false });
}

// --- Edit Single Card Dialog ---
function openEditDialog(id) {
  const card = state.cardsById.get(Number(id));
  if (!card) {
    api(`/api/cards/${id}`).then(({ card: fetched }) => populateAndShowEdit(fetched));
    return;
  }
  populateAndShowEdit(card);
}

function renderEditPhotoPreview(side, filename) {
  const box = $(side === 'back' ? '#ed-photo-back-preview' : '#ed-photo-front-preview');
  const clearBtn = $(side === 'back' ? '#btn-clear-back' : '#btn-clear-front');
  if (filename) {
    box.innerHTML = `<img src="/photos/${encodeURIComponent(filename)}" alt="Card ${side} photo">`;
    clearBtn.hidden = false;
  } else {
    box.innerHTML = '<span class="muted">No photo attached</span>';
    clearBtn.hidden = true;
  }
}

function populateAndShowEdit(c) {
  $('#ed-id').value = c.id;
  $('#ed-season').value = c.season || '';
  $('#ed-set').value = c.set_name || '';
  $('#ed-subset').value = c.subset || '';
  $('#ed-number').value = c.card_number || '';
  $('#ed-player').value = c.player || '';
  $('#ed-team').value = c.team || '';
  $('#ed-format').value = c.card_format || 'Single';
  $('#ed-variant').value = c.variant || 'Base';
  $('#ed-material').value = c.material || 'Standard';
  $('#ed-finish').value = c.finish || '';
  $('#ed-patch-type').value = c.patch_type || '';
  $('#ed-sig-variation').value = c.sig_variation || '';
  $('#ed-pt').value = String(c.thickness_pt || 35);
  $('#ed-plate-color').value = c.plate_color || '';
  $('#ed-sleeve').value = c.sleeve || 'Inner Sleeve';
  $('#ed-holder').value = c.holder || 'None';
  $('#ed-target-protection').value = c.target_protection || '';
  $('#ed-serial').value = c.serial_number || '';
  if ($('#ed-jersey-number')) $('#ed-jersey-number').value = c.jersey_number || '';
  $('#ed-qty').value = c.qty || 1;
  $('#ed-condition').value = c.condition || 'NM-MT';
  $('#ed-graded').value = c.graded || '';
  $('#ed-location').value = c.location || '';
  if ($('#ed-status')) $('#ed-status').value = c.status || 'Owned';
  if ($('#ed-mail-note')) $('#ed-mail-note').value = c.mail_note || '';
  $('#ed-value').value = c.est_value ?? '';
  if ($('#ed-paid')) $('#ed-paid').value = c.paid_price ?? '';
  if ($('#ed-source')) $('#ed-source').value = c.source || '';
  if ($('#ed-grade-candidate')) $('#ed-grade-candidate').checked = Boolean(c.grade_candidate);
  if ($('#ed-grade-service')) $('#ed-grade-service').value = c.grade_service || '';
  const flawSet = new Set(Array.isArray(c.flaws) ? c.flaws : []);
  for (const cb of $$('input[name="ed-flaw"]')) {
    cb.checked = flawSet.has(cb.value);
  }
  if ($('#ed-distinct-reason')) $('#ed-distinct-reason').value = c.distinct_reason || '';
  $('#ed-notes').value = c.notes || '';
  $('#ed-rookie').checked = Boolean(c.is_rookie);
  $('#ed-auto').checked = Boolean(c.is_auto);
  $('#ed-mem').checked = Boolean(c.is_mem);
  $('#ed-plate').checked = Boolean(c.is_plate);
  $('#ed-insert').checked = Boolean(c.is_insert);
  $('#ed-pc').checked = Boolean(c.is_pc);
  $('#ed-trade').checked = Boolean(c.for_trade);
  $('#ed-fav').checked = Boolean(c.is_fav);
  $('#ed-sentimental').checked = Boolean(c.is_sentimental);
  $('#ed-blah').checked = Boolean(c.is_blah);
  if ($('#ed-needs-triage')) $('#ed-needs-triage').checked = Boolean(c.needs_triage);
  $('#btn-ed-split').hidden = (c.qty || 1) <= 1;
  if ($('#btn-ed-keep-best')) $('#btn-ed-keep-best').hidden = (c.qty || 1) <= 1;

  renderEditPhotoPreview('front', c.photo_front);
  renderEditPhotoPreview('back', c.photo_back);
  $('#ed-photo-front-input').value = '';
  $('#ed-photo-back-input').value = '';

  const histEl = $('#ed-history-list');
  if (histEl) {
    histEl.innerHTML = '<span class="muted">Loading history...</span>';
    api(`/api/cards/${c.id}/history`)
      .then(({ history }) => {
        if (!history || !history.length) {
          histEl.innerHTML = '<span class="muted">No history entries yet.</span>';
          return;
        }
        histEl.innerHTML = history
          .map((h) => `<div class="history-item"><span>${escapeHtml(h.summary)}</span><time class="muted">${escapeHtml(String(h.created_at || '').slice(0, 16).replace('T', ' '))}</time></div>`)
          .join('');
      })
      .catch(() => {
        histEl.innerHTML = '<span class="muted">Could not load history.</span>';
      });
  }

  v4Studio?.loadValueHistory?.(c.id);

  $('#edit-dialog').showModal();
}

async function uploadCardPhoto(side, file) {
  const id = Number($('#ed-id').value);
  if (!id || !file) return;
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const { card } = await api(`/api/cards/${id}/photo`, {
    method: 'POST',
    body: { side, dataUrl }
  });
  renderEditPhotoPreview(side, side === 'back' ? card.photo_back : card.photo_front);
  await refreshAll();
  showToast(`Saved ${side} photo locally.`);
}

// --- Copy Trade List ---
async function copyTradeList() {
  const data = await api('/api/cards?view=trade&limit=2000');
  if (!data.items.length) {
    showToast('No duplicate extras or trade cards to copy.');
    return;
  }
  const grouped = new Map();
  for (const c of data.items) {
    const available = c.qty > 1 ? c.qty - 1 : c.for_trade ? 1 : 0;
    if (available <= 0) continue;
    const key = [c.season, c.set_name || 'Other Cards'].filter(Boolean).join(' ');
    if (!grouped.has(key)) grouped.set(key, []);
    const bits = [
      c.card_number ? `#${c.card_number}` : '',
      c.player,
      c.team ? `(${c.team})` : '',
      c.variant && c.variant !== 'Base' ? `[${c.variant}]` : '',
      c.is_rookie ? '[RC]' : '',
      c.is_auto ? '[AUTO]' : '',
      c.is_mem ? '[MEM]' : '',
      c.is_plate ? `[${c.plate_color || ''} Plate 1/1]` : '',
      c.serial_number && !c.is_plate ? `[${c.serial_number}]` : '',
      `x${available}`
    ].filter(Boolean);
    grouped.get(key).push('- ' + bits.join(' '));
  }

  const lines = [];
  for (const [setHeading, items] of grouped.entries()) {
    lines.push(setHeading);
    lines.push(...items);
    lines.push('');
  }
  const text = lines.join('\n').trim();
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Copied trade list (${grouped.size} set${grouped.size === 1 ? '' : 's'}) to clipboard!`);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('Copied trade list to clipboard!');
  }
}

// --- Event Wiring ---
function wireEvents() {
  // Intake form
  $('#intake-form').addEventListener('submit', handleIntakeSubmit);

  $('#in-number').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !$('#in-player').value.trim() && state.exactMatch) {
      e.preventDefault();
      const qtyToAdd = Math.max(1, Number.parseInt($('#in-qty').value || '1', 10) || 1);
      incrementCardWithUndo(state.exactMatch.id, qtyToAdd).then(resetCardFieldsAfterAdd);
    }
  });

  for (const id of ['#in-season', '#in-set', '#in-number', '#in-player', '#in-variant', '#in-qty']) {
    $(id).addEventListener('input', () => {
      debouncedDupeRadar();
      updateIntakeLiveHints();
    });
  }

  for (const id of [
    '#in-material',
    '#in-pt',
    '#in-sleeve',
    '#in-holder',
    '#in-pc',
    '#in-plate',
    '#in-auto',
    '#in-mem',
    '#in-rookie',
    '#in-graded'
  ]) {
    $(id).addEventListener('change', updateIntakeLiveHints);
  }

  for (const id of ['#in-season', '#in-set', '#in-subset', '#in-location', '#in-condition', '#in-material', '#in-pt']) {
    $(id).addEventListener('change', saveStickyIntake);
  }

  $('#in-subset').addEventListener('input', () => {
    const val = $('#in-subset').value;
    if (/young\s*guns|marquee\s*rookies|future\s*watch|ice\s*premieres|authentic\s*rookies/i.test(val)) {
      $('#in-rookie').checked = true;
    }
    updateIntakeLiveHints();
  });

  // Sibling set switcher pills (e.g., OPC Normal <-> Platinum, SP <-> SPA <-> SPGU <-> SPx, UD S1 <-> S2 <-> Extended)
  $('#set-family-strip').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-sibling-set]');
    if (!btn) return;
    $('#in-set').value = btn.dataset.pickSiblingSet;
    saveStickyIntake();
    updateIntakeLiveHints();
    debouncedDupeRadar();
    $('#in-number').focus();
  });

  // Plate / Patch / Sig contextual inputs
  $('#in-plate').addEventListener('change', (e) => {
    $('#in-plate-color-wrap').hidden = !e.target.checked;
    if (e.target.checked) {
      if (!$('#in-serial').value.trim()) $('#in-serial').value = '1/1';
      if (!$('#in-material').value) $('#in-material').value = 'Printing Plate';
    }
    updateIntakeLiveHints();
  });
  $('#in-mem').addEventListener('change', (e) => {
    $('#in-patch-wrap').hidden = !e.target.checked;
  });
  $('#in-auto').addEventListener('change', (e) => {
    $('#in-sig-wrap').hidden = !e.target.checked;
  });
  $('#in-status')?.addEventListener('change', (e) => {
    if ($('#in-mail-wrap')) $('#in-mail-wrap').hidden = e.target.value === 'Owned';
  });

  // Global delegated handlers for Vibe Toggles, Status Arrived, Front/Back Flip, and Quick Photo Upload
  document.addEventListener('click', async (e) => {
    const ownedBtn = e.target.closest('[data-mark-owned]');
    if (ownedBtn) {
      const id = Number(ownedBtn.dataset.markOwned);
      await api(`/api/cards/${id}/status`, { method: 'POST', body: { status: 'Owned' } });
      await refreshAll();
      showToast('Marked as Owned! Logged in Audit Trail.');
      return;
    }

    const flagBtn = e.target.closest('[data-toggle-flag]');
    if (flagBtn) {
      const id = Number(flagBtn.dataset.id);
      const field = flagBtn.dataset.toggleFlag;
      const existing = state.cardsById.get(id);
      const nextVal = existing ? (existing[field] ? 0 : 1) : 1;
      await api(`/api/cards/${id}/flags`, { method: 'POST', body: { [field]: nextVal } });
      await refreshAll();
      return;
    }

    const flipBtn = e.target.closest('[data-flip-card]');
    if (flipBtn) {
      const id = Number(flipBtn.dataset.flipCard);
      if (state.flippedCardIds.has(id)) state.flippedCardIds.delete(id);
      else state.flippedCardIds.add(id);
      if (state.activeTab === 'sets') await loadSetsView();
      else if (uiPrefs.layout === 'grid') renderBinderGrid(state.cards);
      else if (uiPrefs.layout === 'filmstrip') renderFilmstripView(state.cards);
      return;
    }

    const photoBtn = e.target.closest('[data-quick-photo-id]');
    if (photoBtn) {
      state.quickPhotoTarget = {
        id: Number(photoBtn.dataset.quickPhotoId),
        side: photoBtn.dataset.quickPhotoSide || 'front'
      };
      $('#quick-photo-file').click();
    }
  });

  $('#quick-photo-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !state.quickPhotoTarget) return;
    const { id, side } = state.quickPhotoTarget;
    state.quickPhotoTarget = null;
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await api(`/api/cards/${id}/photo`, { method: 'POST', body: { side, dataUrl } });
      await refreshAll();
      if ($('#compare-dialog').open) await renderCompareYears();
      showToast(`Saved ${side} photo!`);
    } catch (err) {
      showToast(`Photo upload failed: ${err.message}`);
    }
  });

  $('#in-player').addEventListener('change', () => {
    const p = $('#in-player').value.trim().toLowerCase();
    if (p && !$('#in-team').value.trim() && state.playerTeamMap.has(p)) {
      $('#in-team').value = state.playerTeamMap.get(p);
    }
  });

  $('#in-variant').addEventListener('input', () => {
    if (/young\s*guns/i.test($('#in-variant').value)) $('#in-rookie').checked = true;
  });

  // pt Gauge triggers everywhere
  $('#btn-open-pt-gauge').addEventListener('click', () => openPtGauge('in-pt'));
  document.addEventListener('click', (e) => {
    const ptBtn = e.target.closest('[data-open-pt-for]');
    if (ptBtn) openPtGauge(ptBtn.dataset.openPtFor);
  });

  $('#pt-cal-slider').addEventListener('input', (e) => setPxPerMm(e.target.value));
  for (const presetBtn of $$('[data-screen-diag]')) {
    presetBtn.addEventListener('click', () => {
      const diag = Number(presetBtn.dataset.screenDiag);
      const dpr = window.devicePixelRatio || 1;
      const ppi = Math.hypot(1920, 1080) / diag;
      $('#pt-custom-diag').value = String(diag);
      setPxPerMm((ppi / dpr) / 25.4);
    });
  }

  $('#pt-custom-diag').addEventListener('change', (e) => {
    const diag = Number.parseFloat(e.target.value);
    if (!Number.isFinite(diag) || diag < 8 || diag > 65) return;
    const dpr = window.devicePixelRatio || 1;
    const resW = window.screen?.width ? window.screen.width * dpr : 1920;
    const resH = window.screen?.height ? window.screen.height * dpr : 1080;
    const ppi = Math.hypot(resW, resH) / diag;
    setPxPerMm((ppi / dpr) / 25.4);
  });

  $('#pt-gauge-list').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick-pt]');
    if (!pick) return;
    const target = document.getElementById(state.ptTargetSelectId);
    if (target) {
      target.value = pick.dataset.pickPt;
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
    $('#pt-gauge-dialog').close();
    showToast(`Selected ${pick.dataset.pickPt}pt.`);
  });

  // Guarded Field Values Manager wiring
  $('#btn-open-fields').addEventListener('click', () => openFieldsDialog('card_formats'));
  document.addEventListener('click', (e) => {
    const manageBtn = e.target.closest('[data-manage-list]');
    if (manageBtn) openFieldsDialog(manageBtn.dataset.manageList);
  });

  $('#fields-cat-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-field-cat]');
    if (!tab) return;
    state.activeFieldListKey = tab.dataset.fieldCat;
    renderFieldsDialog();
  });

  $('#fields-add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = $('#fields-new-input').value.trim();
    if (!val) return;
    try {
      const { lists } = await api(`/api/field-lists/${state.activeFieldListKey}`, {
        method: 'POST',
        body: { value: val }
      });
      state.fieldListsData = lists;
      $('#fields-new-input').value = '';
      renderFieldsDialog();
      await refreshAll();
      showToast(`Added "${val}".`);
    } catch (err) {
      showToast(err.message);
    }
  });

  $('#fields-items-list').addEventListener('click', async (e) => {
    const viewBtn = e.target.closest('[data-field-view]');
    if (viewBtn) {
      const val = viewBtn.dataset.fieldView;
      $('#fields-dialog').close();
      state.q = val;
      $('#filter-q').value = val;
      switchTab('inventory');
      return;
    }

    const renBtn = e.target.closest('[data-field-rename]');
    if (renBtn) {
      const oldValue = renBtn.dataset.fieldRename;
      const newValue = prompt(`Rename or merge "${oldValue}" across all cards & rules to:`, oldValue);
      if (!newValue || !newValue.trim() || newValue.trim() === oldValue) return;
      try {
        const res = await api(`/api/field-lists/${state.activeFieldListKey}/rename`, {
          method: 'POST',
          body: { oldValue, newValue: newValue.trim() }
        });
        state.fieldListsData = res.lists;
        renderFieldsDialog();
        await refreshAll();
        showToast(`Renamed "${oldValue}" → "${newValue.trim()}" (${res.renamed} card${res.renamed === 1 ? '' : 's'} migrated).`);
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    const delBtn = e.target.closest('[data-field-delete]');
    if (delBtn && !delBtn.disabled) {
      const value = delBtn.dataset.fieldDelete;
      try {
        const { lists } = await api(`/api/field-lists/${state.activeFieldListKey}`, {
          method: 'DELETE',
          body: { value }
        });
        state.fieldListsData = lists;
        renderFieldsDialog();
        await refreshAll();
        showToast(`Removed unused option "${value}".`);
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  // Defaults & Rules Dialog
  $('#btn-open-rules').addEventListener('click', openRulesDialog);
  $('#btn-save-rules').addEventListener('click', saveRulesFromDialog);

  $('#btn-add-zary-template').addEventListener('click', () => {
    $('#rl-player').value = state.activePcPlayer || 'Connor Zary';
    $('#rl-pc').checked = true;
    $('#rl-sleeve').value = '';
    $('#rl-holder').value = 'Mag-Touch';
    $('#rl-name').value = `${$('#rl-player').value} PC → Mag-Touch`;
    $('#rl-player').focus();
  });

  $('#add-rule-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const match = {};
    if ($('#rl-player').value.trim()) match.player = $('#rl-player').value.trim();
    if ($('#rl-set').value.trim()) match.set_contains = $('#rl-set').value.trim();
    if ($('#rl-material').value) match.material = $('#rl-material').value;
    if ($('#rl-min-pt').value) match.min_pt = Number($('#rl-min-pt').value);
    if ($('#rl-pc').checked) match.is_pc = true;
    if ($('#rl-plate').checked) match.is_plate = true;
    if ($('#rl-auto').checked) match.is_auto = true;
    if ($('#rl-mem').checked) match.is_mem = true;
    if ($('#rl-rookie').checked) match.is_rookie = true;

    const sleeve = $('#rl-sleeve').value;
    const holder = $('#rl-holder').value;
    if (!sleeve && !holder) {
      showToast('Pick a Sleeve and/or Case/Holder for this rule.');
      return;
    }
    const outLabel = [sleeve, holder].filter(Boolean).join(' + ');
    const name = $('#rl-name').value.trim() || `${describeRuleMatch(match)} → ${outLabel}`;

    state.draftRules.unshift({
      id: `rule-${Date.now().toString(36)}`,
      enabled: true,
      name,
      match,
      sleeve,
      holder
    });
    $('#add-rule-form').reset();
    renderRulesList();
  });

  $('#rules-list').addEventListener('click', (e) => {
    const up = e.target.closest('[data-rule-up]');
    if (up) {
      const i = Number(up.dataset.ruleUp);
      if (i > 0) {
        [state.draftRules[i - 1], state.draftRules[i]] = [state.draftRules[i], state.draftRules[i - 1]];
        renderRulesList();
      }
      return;
    }
    const down = e.target.closest('[data-rule-down]');
    if (down) {
      const i = Number(down.dataset.ruleDown);
      if (i < state.draftRules.length - 1) {
        [state.draftRules[i], state.draftRules[i + 1]] = [state.draftRules[i + 1], state.draftRules[i]];
        renderRulesList();
      }
      return;
    }
    const del = e.target.closest('[data-rule-del]');
    if (del) {
      state.draftRules.splice(Number(del.dataset.ruleDel), 1);
      renderRulesList();
    }
  });

  $('#rules-list').addEventListener('change', (e) => {
    const tog = e.target.closest('[data-rule-toggle]');
    if (tog) {
      state.draftRules[Number(tog.dataset.ruleToggle)].enabled = tog.checked;
      renderRulesList();
    }
  });

  $('#btn-rules-flag-all').addEventListener('click', async () => {
    await saveRulesFromDialog();
    const { updated } = await api('/api/cards/reapply-rules', {
      method: 'POST',
      body: { setAsTargetOnly: true }
    });
    await refreshAll();
    showToast(`Flagged ${updated} card${updated === 1 ? '' : 's'} as needing an upgrade.`);
  });

  $('#btn-rules-apply-all').addEventListener('click', async () => {
    if (!confirm('Update current protection on all cards to match your rules?')) return;
    await saveRulesFromDialog();
    const { updated } = await api('/api/cards/reapply-rules', {
      method: 'POST',
      body: { setAsTargetOnly: false }
    });
    await refreshAll();
    showToast(`Updated protection on ${updated} card${updated === 1 ? '' : 's'}.`);
  });

  // Dupe radar & Recent tape
  $('#dupe-radar').addEventListener('click', async (e) => {
    const incBtn = e.target.closest('[data-radar-inc]');
    if (incBtn) {
      const qtyToAdd = Math.max(1, Number.parseInt($('#in-qty').value || '1', 10) || 1);
      await incrementCardWithUndo(Number(incBtn.dataset.radarInc), qtyToAdd);
      resetCardFieldsAfterAdd();
      return;
    }

    const notDupeBtn = e.target.closest('[data-radar-not-dupe]');
    if (notDupeBtn) {
      state.notDupeOpen = true;
      const ref = state.exactMatch || state.matches[0];
      if (ref && !$('#in-player').value.trim()) {
        $('#in-player').value = ref.player || '';
        if (!$('#in-team').value.trim() && ref.team) $('#in-team').value = ref.team;
      }
      renderDupeRadar();
      $('#in-not-dupe-reason')?.focus();
      return;
    }

    const pillBtn = e.target.closest('[data-not-dupe-pill]');
    if (pillBtn) {
      state.notDupeReason = pillBtn.dataset.notDupePill;
      const input = $('#in-not-dupe-reason');
      if (input) {
        input.value = state.notDupeReason;
        input.focus();
      }
      return;
    }

    const cancelSepBtn = e.target.closest('[data-radar-cancel-separate]');
    if (cancelSepBtn) {
      state.notDupeOpen = false;
      state.notDupeReason = '';
      renderDupeRadar();
      return;
    }

    const addSepBtn = e.target.closest('[data-radar-add-separate]');
    if (addSepBtn) {
      const reason = ($('#in-not-dupe-reason')?.value || state.notDupeReason || '').trim();
      await submitIntakeCard({ forceSeparate: true, distinctReason: reason });
      return;
    }

    const editBtn = e.target.closest('[data-radar-edit]');
    if (editBtn) openEditDialog(Number(editBtn.dataset.radarEdit));
  });

  $('#dupe-radar').addEventListener('input', (e) => {
    if (e.target.id === 'in-not-dupe-reason') {
      state.notDupeReason = e.target.value;
    }
  });

  $('#dupe-radar').addEventListener('keydown', async (e) => {
    if (e.target.id === 'in-not-dupe-reason' && e.key === 'Enter') {
      e.preventDefault();
      await submitIntakeCard({ forceSeparate: true, distinctReason: e.target.value.trim() });
    }
  });

  $('#recent-tape').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-quick-inc]');
    if (btn) await incrementCardWithUndo(Number(btn.dataset.quickInc), 1);
  });

  // View tabs
  for (const tabBtn of $$('.view-tab')) {
    tabBtn.addEventListener('click', () => switchTab(tabBtn.dataset.tab));
  }

  // Filters
  $('#filter-q').addEventListener(
    'input',
    debounce((e) => {
      state.q = e.target.value.trim();
      loadCards();
    }, 130)
  );

  $('#quick-filter-pills').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;
    state.viewFilter = btn.dataset.view;
    for (const p of $$('.filter-pill')) p.classList.toggle('is-active', p === btn);
    loadCards();
  });

  for (const [sel, key] of [
    ['#filter-season', 'season'],
    ['#filter-family', 'set_family'],
    ['#filter-set', 'set_name'],
    ['#filter-team', 'team'],
    ['#filter-material', 'material'],
    ['#filter-protection', 'protection'],
    ['#filter-location', 'location']
  ]) {
    $(sel).addEventListener('change', (e) => {
      state[key] = e.target.value;
      loadCards();
    });
  }

  $('#btn-reset-filters').addEventListener('click', () => {
    state.q = '';
    state.season = '';
    state.set_family = '';
    state.set_name = '';
    state.team = '';
    state.material = '';
    state.protection = '';
    state.location = '';
    state.viewFilter = 'all';
    for (const id of ['#filter-q', '#filter-season', '#filter-family', '#filter-set', '#filter-team', '#filter-material', '#filter-protection', '#filter-location']) {
      $(id).value = '';
    }
    for (const p of $$('.filter-pill')) p.classList.toggle('is-active', p.dataset.view === 'all');
    if (state.activeTab === 'dupes') switchTab('inventory');
    else loadCards();
  });

  // Table & Binder Grid row actions
  const handleCardActionClick = async (e) => {
    const deltaBtn = e.target.closest('[data-qty-delta]');
    if (deltaBtn && !deltaBtn.disabled) {
      await incrementCardWithUndo(Number(deltaBtn.dataset.id), Number(deltaBtn.dataset.qtyDelta));
      return;
    }
    const editBtn = e.target.closest('[data-edit-id]');
    if (editBtn) openEditDialog(Number(editBtn.dataset.editId));
  };
  $('#cards-tbody').addEventListener('click', handleCardActionClick);
  $('#cards-grid-view').addEventListener('click', handleCardActionClick);
  $('#filmstrip-info').addEventListener('click', handleCardActionClick);
  $('#cards-shelf-view')?.addEventListener('click', handleCardActionClick);
  $('#cards-compact-view')?.addEventListener('click', handleCardActionClick);

  // Horizontal Showcase navigation
  const selectFilmstripIndex = (idx) => {
    if (!state.cards.length) return;
    const clamped = (idx + state.cards.length) % state.cards.length;
    state.filmstripSelectedId = state.cards[clamped].id;
    renderFilmstripView(state.cards);
    const activeEl = $(`#filmstrip-track [data-film-select="${state.filmstripSelectedId}"]`);
    activeEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  };

  $('#filmstrip-track').addEventListener('click', (e) => {
    const cardBtn = e.target.closest('[data-film-select]');
    if (!cardBtn) return;
    state.filmstripSelectedId = Number(cardBtn.dataset.filmSelect);
    renderFilmstripView(state.cards);
  });

  $('#btn-film-prev').addEventListener('click', () => {
    const idx = state.cards.findIndex((c) => c.id === state.filmstripSelectedId);
    selectFilmstripIndex(idx <= 0 ? state.cards.length - 1 : idx - 1);
  });
  $('#btn-film-next').addEventListener('click', () => {
    const idx = state.cards.findIndex((c) => c.id === state.filmstripSelectedId);
    selectFilmstripIndex(idx + 1);
  });
  $('#filmstrip-track').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      $('#btn-film-prev').click();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      $('#btn-film-next').click();
    }
  });

  $('#cards-tbody').addEventListener('change', (e) => {
    const cb = e.target.closest('.row-select');
    if (!cb) return;
    const id = Number(cb.dataset.id);
    if (cb.checked) state.selectedIds.add(id);
    else state.selectedIds.delete(id);
    updateBulkBar();
  });

  $('#select-all-visible').addEventListener('change', (e) => {
    const checked = e.target.checked;
    for (const cb of $$('.row-select')) {
      cb.checked = checked;
      const id = Number(cb.dataset.id);
      if (checked) state.selectedIds.add(id);
      else state.selectedIds.delete(id);
    }
    updateBulkBar();
  });

  // Bulk bar & Edit Visible Lines
  $('#btn-bulk-clear').addEventListener('click', () => {
    state.selectedIds.clear();
    for (const cb of $$('.row-select')) cb.checked = false;
    $('#select-all-visible').checked = false;
    updateBulkBar();
  });

  $('#btn-open-bulk-edit').addEventListener('click', () => {
    const selected = [...state.selectedIds].map((id) => state.cardsById.get(id)).filter(Boolean);
    openBulkEditDialog(selected, null, 'batch');
  });

  $('#btn-edit-visible-lines').addEventListener('click', () => {
    openBulkEditDialog(state.cards.slice(0, 150), `Edit Visible Lines (${Math.min(state.cards.length, 150)})`, 'lines');
  });

  $('#btn-bulk-reapply').addEventListener('click', async () => {
    const ids = [...state.selectedIds];
    const { updated } = await api('/api/cards/reapply-rules', {
      method: 'POST',
      body: { ids, setAsTargetOnly: false }
    });
    state.selectedIds.clear();
    await refreshAll();
    showToast(`Applied protection rules to ${updated} card${updated === 1 ? '' : 's'}.`);
  });

  $('#btn-bulk-pc').addEventListener('click', async () => {
    const ids = [...state.selectedIds];
    const { updated } = await api('/api/cards/bulk-update', { method: 'POST', body: { ids, patch: { is_pc: 1 } } });
    state.selectedIds.clear();
    await refreshAll();
    showToast(`Marked ${updated} card${updated === 1 ? '' : 's'} as PC.`);
  });

  $('#btn-bulk-trade').addEventListener('click', async () => {
    const ids = [...state.selectedIds];
    const { updated } = await api('/api/cards/bulk-update', { method: 'POST', body: { ids, patch: { for_trade: 1 } } });
    state.selectedIds.clear();
    await refreshAll();
    showToast(`Marked ${updated} card${updated === 1 ? '' : 's'} as For Trade.`);
  });

  $('#btn-bulk-delete').addEventListener('click', async () => {
    const ids = [...state.selectedIds];
    if (!ids.length) return;
    if (!confirm(`Delete ${ids.length} selected card${ids.length === 1 ? '' : 's'}?`)) return;
    const { deleted } = await api('/api/cards/bulk-delete', { method: 'POST', body: { ids } });
    state.selectedIds.clear();
    await refreshAll();
    showToast(`Deleted ${deleted} card${deleted === 1 ? '' : 's'}.`);
  });

  // Bulk Edit Dialog mode tabs & submit
  for (const btn of $$('[data-bulk-mode]')) {
    btn.addEventListener('click', () => setBulkEditMode(btn.dataset.bulkMode));
  }

  $('#bulk-batch-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids = state.bulkEditCards.map((c) => c.id);
    const patch = {};
    if ($('#be-material').value) patch.material = $('#be-material').value;
    if ($('#be-finish').value !== '__unchanged__') patch.finish = $('#be-finish').value;
    if ($('#be-pt').value) patch.thickness_pt = Number($('#be-pt').value);
    if ($('#be-sleeve').value) patch.sleeve = $('#be-sleeve').value;
    if ($('#be-holder').value) patch.holder = $('#be-holder').value;
    if ($('#be-target-protection').value !== '__unchanged__') {
      patch.target_protection = $('#be-target-protection').value;
    }
    if ($('#be-location').value.trim()) patch.location = $('#be-location').value.trim();
    if ($('#be-condition').value) patch.condition = $('#be-condition').value;
    if ($('#be-pc').value !== '') patch.is_pc = Number($('#be-pc').value);
    if ($('#be-trade').value !== '') patch.for_trade = Number($('#be-trade').value);
    if ($('#be-plate').value !== '') patch.is_plate = Number($('#be-plate').value);
    const favMode = $('#be-fav').value;
    if (favMode === 'fav:1') patch.is_fav = 1;
    else if (favMode === 'fav:0') patch.is_fav = 0;
    else if (favMode === 'sent:1') patch.is_sentimental = 1;
    else if (favMode === 'blah:1') patch.is_blah = 1;
    if ($('#be-reapply-rules').checked) patch.apply_auto_rules = true;

    if (!Object.keys(patch).length) {
      showToast('Pick at least one field to update.');
      return;
    }
    const { updated } = await api('/api/cards/bulk-update', { method: 'POST', body: { ids, patch } });
    state.selectedIds.clear();
    $('#bulk-edit-dialog').close();
    await refreshAll();
    showToast(`Bulk updated ${updated} card${updated === 1 ? '' : 's'}.`);
  });

  $('#btn-save-bulk-lines').addEventListener('click', async () => {
    const edits = [];
    for (const tr of $$('#bulk-lines-tbody tr')) {
      const id = Number(tr.dataset.lineId);
      const getVal = (f) => tr.querySelector(`[data-field="${f}"]`).value;
      edits.push({
        id,
        card_number: getVal('card_number').trim(),
        player: getVal('player').trim(),
        variant: getVal('variant').trim() || 'Base',
        material: getVal('material'),
        thickness_pt: Number(getVal('thickness_pt')) || 35,
        sleeve: getVal('sleeve'),
        holder: getVal('holder'),
        target_protection: getVal('target_protection'),
        location: getVal('location').trim(),
        qty: Math.max(1, Number.parseInt(getVal('qty'), 10) || 1)
      });
    }
    const { updated } = await api('/api/cards/bulk-lines', { method: 'POST', body: { edits } });
    state.selectedIds.clear();
    $('#bulk-edit-dialog').close();
    await refreshAll();
    showToast(`Saved ${updated} line${updated === 1 ? '' : 's'}.`);
  });

  // Single Card Edit form
  $('#edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = Number($('#ed-id').value);
    const payload = {
      season: $('#ed-season').value.trim(),
      set_name: $('#ed-set').value.trim(),
      subset: $('#ed-subset').value.trim(),
      card_number: $('#ed-number').value.trim(),
      player: $('#ed-player').value.trim(),
      team: $('#ed-team').value.trim(),
      card_format: $('#ed-format').value,
      variant: $('#ed-variant').value.trim() || 'Base',
      material: $('#ed-material').value,
      finish: $('#ed-finish').value,
      patch_type: $('#ed-patch-type').value.trim(),
      sig_variation: $('#ed-sig-variation').value.trim(),
      thickness_pt: Number($('#ed-pt').value) || 35,
      plate_color: $('#ed-plate').checked ? $('#ed-plate-color').value : '',
      sleeve: $('#ed-sleeve').value,
      holder: $('#ed-holder').value,
      target_protection: $('#ed-target-protection').value,
      serial_number: $('#ed-serial').value.trim(),
      jersey_number: $('#ed-jersey-number') ? $('#ed-jersey-number').value.trim() : '',
      qty: Number.parseInt($('#ed-qty').value, 10) || 1,
      condition: $('#ed-condition').value,
      graded: $('#ed-graded').value.trim(),
      location: $('#ed-location').value.trim(),
      status: $('#ed-status') ? $('#ed-status').value : 'Owned',
      mail_note: $('#ed-mail-note') ? $('#ed-mail-note').value.trim() : '',
      est_value: $('#ed-value').value === '' ? null : $('#ed-value').value,
      paid_price: $('#ed-paid') && $('#ed-paid').value !== '' ? $('#ed-paid').value : null,
      source: $('#ed-source') ? $('#ed-source').value.trim() : '',
      grade_candidate: $('#ed-grade-candidate')?.checked ? 1 : 0,
      grade_service: $('#ed-grade-service') ? $('#ed-grade-service').value : '',
      flaws: $$('input[name="ed-flaw"]:checked').map((cb) => cb.value),
      distinct_reason: $('#ed-distinct-reason') ? $('#ed-distinct-reason').value.trim() : '',
      notes: $('#ed-notes').value.trim(),
      is_rookie: $('#ed-rookie').checked ? 1 : 0,
      is_auto: $('#ed-auto').checked ? 1 : 0,
      is_mem: $('#ed-mem').checked ? 1 : 0,
      is_plate: $('#ed-plate').checked ? 1 : 0,
      is_insert: $('#ed-insert').checked ? 1 : 0,
      is_pc: $('#ed-pc').checked ? 1 : 0,
      for_trade: $('#ed-trade').checked ? 1 : 0,
      is_fav: $('#ed-fav').checked ? 1 : 0,
      is_sentimental: $('#ed-sentimental').checked ? 1 : 0,
      is_blah: $('#ed-blah').checked ? 1 : 0,
      needs_triage: $('#ed-needs-triage')?.checked ? 1 : 0
    };
    try {
      await api(`/api/cards/${id}`, { method: 'PATCH', body: payload });
      $('#edit-dialog').close();
      await refreshAll();
      showToast(`Saved ${payload.player}.`);
    } catch (err) {
      showToast(`Save failed: ${err.message}`);
    }
  });

  $('#btn-ed-delete').addEventListener('click', async () => {
    const id = Number($('#ed-id').value);
    const { deleted } = await api(`/api/cards/${id}`, { method: 'DELETE' });
    $('#edit-dialog').close();
    await refreshAll();
    showToast(`Deleted ${deleted.player}.`, {
      undo: () => api('/api/cards/restore', { method: 'POST', body: { snapshot: deleted } })
    });
  });

  $('#btn-ed-split').addEventListener('click', async () => {
    const id = Number($('#ed-id').value);
    try {
      const { split } = await api(`/api/cards/${id}/split`, { method: 'POST', body: {} });
      await refreshAll();
      populateAndShowEdit(split);
      showToast('Split 1 copy into its own row — customize its sleeve/box and Save!');
    } catch (err) {
      showToast(`Split failed: ${err.message}`);
    }
  });

  // Photo uploads
  $('#ed-photo-front-input').addEventListener('change', (e) => uploadCardPhoto('front', e.target.files?.[0]));
  $('#ed-photo-back-input').addEventListener('change', (e) => uploadCardPhoto('back', e.target.files?.[0]));
  $('#btn-clear-front').addEventListener('click', async () => {
    const id = Number($('#ed-id').value);
    await api(`/api/cards/${id}/photo`, { method: 'POST', body: { side: 'front', clear: true } });
    renderEditPhotoPreview('front', '');
    await refreshAll();
  });
  $('#btn-clear-back').addEventListener('click', async () => {
    const id = Number($('#ed-id').value);
    await api(`/api/cards/${id}/photo`, { method: 'POST', body: { side: 'back', clear: true } });
    renderEditPhotoPreview('back', '');
    await refreshAll();
  });

  // Dupes copy trade list
  $('#btn-copy-trade-list').addEventListener('click', copyTradeList);

  // Save new reusable Sig Variation
  $('#btn-save-sig-var').addEventListener('click', async () => {
    const val = $('#ed-sig-variation').value.trim();
    if (!val) {
      $('#ed-sig-variation').focus();
      return;
    }
    const next = [...new Set([...(state.settings.sig_variations || DEFAULT_SIG_VARIATIONS), val])];
    const { settings } = await api('/api/settings', { method: 'PUT', body: { sig_variations: next } });
    state.settings = settings;
    $('#dl-sig-variations').innerHTML = settings.sig_variations.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
    showToast(`Saved "${val}" to your Sig Variations list!`);
  });

  // Sets checklist mode toggle (Number Tiles vs Gallery Set View), Compare Years, & manual End #
  for (const btn of $$('[data-sets-mode]')) {
    btn.addEventListener('click', () => {
      state.setsMode = btn.dataset.setsMode;
      for (const b of $$('[data-sets-mode]')) {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      loadSetsView();
    });
  }

  $('#btn-open-compare-years').addEventListener('click', () => openCompareYearsDialog());
  $('#cmp-set-select').addEventListener('change', renderCompareYears);
  for (const btn of $$('[data-cmp-side]')) {
    btn.addEventListener('click', () => {
      state.compareSide = btn.dataset.cmpSide;
      for (const b of $$('[data-cmp-side]')) {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      renderCompareYears();
    });
  }

  $('#sets-show-gaps').addEventListener('change', (e) => {
    state.showSetGaps = e.target.checked;
    loadSetsView();
  });

  $('#sets-grid').addEventListener('change', async (e) => {
    const endInput = e.target.closest('[data-set-end-key]');
    if (!endInput) return;
    const key = endInput.dataset.setEndKey;
    const start = Number.parseInt(endInput.dataset.setStart || '1', 10) || 1;
    const end = Number.parseInt(endInput.value, 10);
    const set_ranges = { ...(state.settings.set_ranges || {}) };
    if (Number.isFinite(end) && end >= start) {
      set_ranges[key] = { start, end };
    } else {
      delete set_ranges[key];
    }
    const { settings } = await api('/api/settings', { method: 'PUT', body: { set_ranges } });
    state.settings = settings;
    await loadSetsView();
    showToast(Number.isFinite(end) ? `Set checklist end saved at #${end}.` : 'Cleared custom set end.');
  });

  $('#sets-grid').addEventListener('click', async (e) => {
    const cmpBtn = e.target.closest('[data-compare-set]');
    if (cmpBtn) {
      await openCompareYearsDialog(cmpBtn.dataset.compareSet);
      return;
    }
    const editBtn = e.target.closest('[data-edit-id]');
    if (editBtn) {
      openEditDialog(Number(editBtn.dataset.editId));
      return;
    }
    const bulkFamBtn = e.target.closest('[data-bulk-edit-family-name]');
    if (bulkFamBtn) {
      const season = bulkFamBtn.dataset.bulkEditFamilySeason || '';
      const set_family = bulkFamBtn.dataset.bulkEditFamilyName || '';
      const params = new URLSearchParams({ season, set_family, limit: '500' });
      const { items } = await api(`/api/cards?${params.toString()}`);
      openBulkEditDialog(items, `Bulk Edit Line: ${[season, set_family].filter(Boolean).join(' ')} (${items.length})`, 'batch');
      return;
    }
    const filterFamBtn = e.target.closest('[data-filter-family-name]');
    if (filterFamBtn) {
      state.season = filterFamBtn.dataset.filterFamilySeason || '';
      state.set_family = filterFamBtn.dataset.filterFamilyName || '';
      state.set_name = '';
      $('#filter-season').value = state.season;
      $('#filter-family').value = state.set_family;
      $('#filter-set').value = '';
      switchTab('inventory');
      return;
    }
    const bulkSetBtn = e.target.closest('[data-bulk-edit-set-name]');
    if (bulkSetBtn) {
      const season = bulkSetBtn.dataset.bulkEditSetSeason || '';
      const set_name = bulkSetBtn.dataset.bulkEditSetName || '';
      const params = new URLSearchParams({ season, set_name, limit: '500' });
      const { items } = await api(`/api/cards?${params.toString()}`);
      openBulkEditDialog(items, `Bulk Edit Set: ${[season, set_name].filter(Boolean).join(' ')} (${items.length})`, 'batch');
      return;
    }
    const incTile = e.target.closest('[data-tile-inc]');
    if (incTile) {
      await incrementCardWithUndo(Number(incTile.dataset.tileInc), 1);
      return;
    }
    const missingTile = e.target.closest('[data-tile-missing]');
    if (missingTile) {
      $('#in-season').value = missingTile.dataset.season || '';
      $('#in-set').value = missingTile.dataset.set || '';
      $('#in-number').value = missingTile.dataset.tileMissing || '';
      saveStickyIntake();
      $('#in-player').focus();
      $('#in-player').scrollIntoView({ behavior: 'smooth', block: 'center' });
      debouncedDupeRadar();
      updateIntakeLiveHints();
      return;
    }
    const useSetBtn = e.target.closest('[data-use-set-name]');
    if (useSetBtn) {
      $('#in-season').value = useSetBtn.dataset.useSetSeason || '';
      $('#in-set').value = useSetBtn.dataset.useSetName || '';
      saveStickyIntake();
      updateIntakeLiveHints();
      $('#in-number').focus();
      $('#in-number').scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast(`Quick Entry locked to ${useSetBtn.dataset.useSetSeason} ${useSetBtn.dataset.useSetName}`);
      return;
    }
    const filterSetBtn = e.target.closest('[data-filter-set-name]');
    if (filterSetBtn) {
      state.season = filterSetBtn.dataset.filterSetSeason || '';
      state.set_name = filterSetBtn.dataset.filterSetName || '';
      $('#filter-season').value = state.season;
      $('#filter-set').value = state.set_name;
      switchTab('inventory');
    }
  });

  // PC & Supplies interactions
  $('#pc-pin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const player = $('#pc-pin-input').value.trim();
    if (!player) return;
    const pinned = [...new Set([...(state.settings.pinned_pcs || []), player])];
    const { settings } = await api('/api/settings', { method: 'PUT', body: { pinned_pcs: pinned } });
    state.settings = settings;
    state.activePcPlayer = player;
    $('#pc-pin-input').value = '';
    await loadPcAndSuppliesView();
    showToast(`Pinned ${player} to Player PCs.`);
  });

  $('#pc-pinned-bar').addEventListener('click', async (e) => {
    const unpin = e.target.closest('[data-unpin-pc]');
    if (unpin) {
      const target = unpin.dataset.unpinPc;
      const pinned = (state.settings.pinned_pcs || []).filter((p) => p !== target);
      const { settings } = await api('/api/settings', { method: 'PUT', body: { pinned_pcs: pinned } });
      state.settings = settings;
      if (state.activePcPlayer === target) state.activePcPlayer = pinned[0] || '';
      await loadPcAndSuppliesView();
      return;
    }
    const sel = e.target.closest('[data-select-pc]');
    if (sel) {
      state.activePcPlayer = sel.dataset.selectPc;
      await loadPcAndSuppliesView();
    }
  });

  $('#pc-detail-body').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pc-edit]');
    if (btn) openEditDialog(Number(btn.dataset.pcEdit));
  });

  $('#btn-flag-rule-mismatches').addEventListener('click', async () => {
    const { updated } = await api('/api/cards/reapply-rules', {
      method: 'POST',
      body: { setAsTargetOnly: true }
    });
    await refreshAll();
    showToast(`Checked rules: ${updated} card${updated === 1 ? '' : 's'} updated on Shopping List.`);
  });

  $('#supplies-body').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-mark-upgraded]');
    if (!btn) return;
    const id = Number(btn.dataset.markUpgraded);
    const newProt = btn.dataset.newProt;
    // Preserve existing sleeve when upgrading to a Case/Holder (e.g. Outer Sleeve -> Outer Sleeve + Mag-Touch)!
    const patch = getFieldList('holders').includes(newProt)
      ? { holder: newProt, target_protection: '' }
      : getFieldList('sleeves').includes(newProt)
        ? { sleeve: newProt, target_protection: '' }
        : { protection: newProt, target_protection: '' };
    await api(`/api/cards/${id}`, { method: 'PATCH', body: patch });
    await refreshAll();
    showToast(`Upgraded card with ${newProt}!`);
  });

  $('#supplies-body').addEventListener('change', async (e) => {
    const input = e.target.closest('[data-supply-key]');
    if (!input) return;
    const key = input.dataset.supplyKey;
    const qty = Math.max(0, Number.parseInt(input.value, 10) || 0);
    const supplies = { ...(state.settings.supplies || {}), [key]: qty };
    const { settings } = await api('/api/settings', { method: 'PUT', body: { supplies } });
    state.settings = settings;
    await renderSuppliesList();
  });

  // Bulk Paste dialog
  const openBulk = () => {
    $('#bk-season').value = $('#in-season').value.trim();
    $('#bk-set').value = $('#in-set').value.trim();
    $('#bk-location').value = $('#in-location').value.trim();
    $('#bk-preview').hidden = true;
    $('#bulk-dialog').showModal();
    $('#bk-text').focus();
  };
  $('#btn-open-bulk').addEventListener('click', openBulk);
  $('#btn-empty-bulk').addEventListener('click', openBulk);

  $('#btn-bk-preview').addEventListener('click', async () => {
    const text = $('#bk-text').value;
    const defaults = {
      season: $('#bk-season').value.trim(),
      set_name: $('#bk-set').value.trim(),
      location: $('#bk-location').value.trim(),
      condition: $('#in-condition').value
    };
    const { items } = await api('/api/parse-lines', { method: 'POST', body: { text, defaults } });
    const box = $('#bk-preview');
    box.hidden = false;
    if (!items.length) {
      box.innerHTML = '<p class="muted">No cards detected. Try: <code>462 Connor Zary CGY Cyan Plate 1/1 PC</code></p>';
      return;
    }
    box.innerHTML = items
      .map((it) => {
        const badge = it.will_merge
          ? `<span class="badge badge-dupe">DUPE +${it.qty} (${it.existing_qty} → ${it.existing_qty + it.qty})</span>`
          : `<span class="badge badge-pc">NEW ×${it.qty} · ${it.thickness_pt}pt · ${escapeHtml(it.protection)}</span>`;
        const desc = [
          it.card_number ? `#${it.card_number}` : '',
          it.player,
          it.team,
          it.card_format !== 'Single' ? `[${it.card_format}]` : '',
          it.variant !== 'Base' ? `(${it.variant})` : ''
        ]
          .filter(Boolean)
          .join(' ');
        return `<div class="bulk-preview-item"><span>${escapeHtml(desc)}</span>${badge}</div>`;
      })
      .join('');
  });

  $('#btn-bk-import').addEventListener('click', async () => {
    const text = $('#bk-text').value;
    if (!text.trim()) return;
    const defaults = {
      season: $('#bk-season').value.trim(),
      set_name: $('#bk-set').value.trim(),
      location: $('#bk-location').value.trim(),
      condition: $('#in-condition').value
    };
    const res = await api('/api/import/lines', {
      method: 'POST',
      body: { text, defaults, mergeDupes: $('#bk-merge').checked }
    });
    $('#bk-text').value = '';
    $('#bk-preview').hidden = true;
    $('#bulk-dialog').close();
    await refreshAll();
    showToast(`Imported: ${res.created} new, ${res.incremented} dupes merged.`);
  });

  // Tools & Backup
  $('#btn-open-tools').addEventListener('click', () => $('#tools-dialog').showModal());

  $('#btn-run-file-import').addEventListener('click', async () => {
    const file = $('#import-file-input').files?.[0];
    if (!file) {
      showToast('Pick a .csv or .json file first.');
      return;
    }
    const text = await file.text();
    try {
      let res;
      if (file.name.toLowerCase().endsWith('.json')) {
        res = await api('/api/import/json', { method: 'POST', body: JSON.parse(text) });
      } else {
        res = await api('/api/import/csv', { method: 'POST', body: { csv: text, mergeDupes: true } });
      }
      $('#import-file-input').value = '';
      $('#tools-dialog').close();
      await refreshAll();
      showToast(`Imported file: ${res.created} new, ${res.incremented} dupes merged.`);
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    }
  });

  const loadSample = async () => {
    const res = await api('/api/sample', { method: 'POST' });
    const toolsDlg = $('#tools-dialog');
    if (toolsDlg.open) toolsDlg.close();
    await refreshAll();
    showToast(`Loaded sample cards (${res.created} new, ${res.incremented} merged).`);
  };
  $('#btn-load-sample').addEventListener('click', loadSample);
  $('#btn-tools-sample').addEventListener('click', loadSample);

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      if (state.activeTab === 'sets' || state.activeTab === 'pc') switchTab('inventory');
      $('#filter-q').focus();
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      if (uiPrefs.intakeCollapsed) {
        uiPrefs.intakeCollapsed = false;
        saveUiPrefs();
        applyUiPrefs();
      }
      $('#in-number').focus();
      $('#in-number').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}

// --- Boot ---
async function init() {
  initStaticInputs();
  setupDialogs();
  setupThemeControl();
  setupSortableTable();
  loadStickyIntake();
  wireEvents();
  studio = initStudioModules({
    api,
    state,
    uiPrefsRef: () => uiPrefs,
    $,
    $$,
    escapeHtml,
    formatMoney,
    showToast,
    refreshAll,
    openEditDialog,
    switchTab,
    loadCards
  });
  aiExtra = initAiAndExtra({
    api,
    state,
    $,
    $$,
    escapeHtml,
    formatMoney,
    showToast,
    refreshAll,
    loadCards,
    openEditDialog,
    populateAndShowEdit,
    switchTab
  });
  v4Studio = initV4Studio({
    api,
    state,
    $,
    $$,
    escapeHtml,
    formatMoney,
    showToast,
    refreshAll,
    openEditDialog,
    getFieldList,
    ensureGalleryLayout: () => {
      if (uiPrefs.layout !== 'grid') {
        uiPrefs.layout = 'grid';
        saveUiPrefs();
        applyUiPrefs();
      }
    },
    rerenderGallery: async () => {
      if (uiPrefs.layout === 'grid') {
        renderBinderGrid(state.cards);
      }
    }
  });
  setupHoloTilt();
  await refreshAll();
}

init().catch((err) => {
  console.error(err);
  showToast(`Failed to load RinkBox: ${err.message}`);
});
