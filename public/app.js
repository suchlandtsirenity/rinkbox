import { NHL_TEAMS, POPULAR_SETS, COMMON_VARIANTS, generateSeasons } from './shared-data.js';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const state = {
  activeTab: 'inventory', // 'inventory' | 'dupes' | 'sets'
  viewFilter: 'all',      // 'all' | 'dupes' | 'rookies' | 'hits' | 'pc' | 'trade'
  q: '',
  season: '',
  set_name: '',
  team: '',
  location: '',
  cards: [],
  cardsById: new Map(),
  selectedIds: new Set(),
  summary: null,
  playerTeamMap: new Map(),
  matches: [],
  exactMatch: null,
  showSetGaps: true
};

// --- Helpers ---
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
  }, undo ? 6500 : 3200);
}

// --- Dialog light-dismiss fallback (Safari) per light-dismiss-a-dialog guidance ---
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

// --- Color scheme 3-state control per dark-mode-toggle guidance ---
function setupThemeControl() {
  const meta = $('meta[name="color-scheme"]');
  const radios = $$('input[name="theme-mode"]');

  function syncThemeUI() {
    let stored = null;
    try {
      stored = localStorage.getItem('color-scheme');
    } catch {}
    const mode = stored === 'light' || stored === 'dark' ? stored : 'system';
    meta.content = mode === 'system' ? 'light dark' : mode;
    for (const r of radios) {
      r.checked = r.value === mode;
    }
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
    });
  }

  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') syncThemeUI();
  });

  syncThemeUI();
}

// --- Populate static datalists ---
function initStaticDatalists() {
  const seasons = generateSeasons(1951, 2026);
  $('#dl-seasons').innerHTML = seasons.map((s) => `<option value="${s}"></option>`).join('');
  $('#dl-teams').innerHTML = NHL_TEAMS.map(
    (t) => `<option value="${t.code}">${escapeHtml(t.name)}</option>`
  ).join('');
  $('#dl-variants').innerHTML = COMMON_VARIANTS.map(
    (v) => `<option value="${escapeHtml(v)}"></option>`
  ).join('');
  $('#dl-sets').innerHTML = POPULAR_SETS.map(
    (s) => `<option value="${escapeHtml(s)}"></option>`
  ).join('');
}

function updateDynamicFacets(facets) {
  // Merge user sets with popular sets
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
  populateSelect('#filter-set', 'All sets', facets.sets, state.set_name);
  populateSelect('#filter-team', 'All teams', facets.teams, state.team);
  populateSelect('#filter-location', 'All boxes', facets.locations, state.location);
}

function populateSelect(sel, defaultLabel, values, currentValue) {
  const el = $(sel);
  const opts = [`<option value="">${defaultLabel}</option>`];
  for (const v of values) {
    opts.push(`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`);
  }
  el.innerHTML = opts.join('');
  el.value = values.includes(currentValue) ? currentValue : '';
}

// --- Sticky Intake Context Persistence ---
function loadStickyIntake() {
  try {
    const saved = JSON.parse(localStorage.getItem('rinkbox-intake-context') || '{}');
    if (saved.season) $('#in-season').value = saved.season;
    if (saved.set_name) $('#in-set').value = saved.set_name;
    if (saved.location) $('#in-location').value = saved.location;
    if (saved.condition) $('#in-condition').value = saved.condition;
  } catch {}
}

function saveStickyIntake() {
  try {
    localStorage.setItem(
      'rinkbox-intake-context',
      JSON.stringify({
        season: $('#in-season').value.trim(),
        set_name: $('#in-set').value.trim(),
        location: $('#in-location').value.trim(),
        condition: $('#in-condition').value
      })
    );
  } catch {}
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
    renderDupeRadar();
  } catch {
    // Non-fatal radar lookup error
  }
}

const debouncedDupeRadar = debounce(checkDupeRadar, 90);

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
      const setInfo = [m.season, m.set_name].filter(Boolean).join(' ');
      const locInfo = m.location ? ` · ${m.location}` : '';
      return `
        <div class="dupe-match-row">
          <div class="dupe-match-info">
            <span class="badge badge-dupe">Owned ×${m.qty}</span>
            <strong>${escapeHtml(label)}</strong>
            <span class="muted">${escapeHtml(setInfo)}${escapeHtml(locInfo)}</span>
          </div>
          <div class="dupe-match-actions">
            <button type="button" class="btn btn-sm btn-dupe" data-radar-inc="${m.id}">
              +${qtyToAdd} Dupe (→ ${m.qty + qtyToAdd})
            </button>
            <button type="button" class="btn btn-sm btn-secondary" data-radar-edit="${m.id}">
              Edit
            </button>
          </div>
        </div>
      `;
    })
    .join('');

  radar.innerHTML = `
    <div class="dupe-radar-header">Duplicate Radar — Already in your collection</div>
    ${rows}
  `;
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
      <span class="recent-chip" title="${escapeHtml([c.season, c.set_name, c.variant].filter(Boolean).join(' · '))}">
        <span>${c.card_number ? '#' + escapeHtml(c.card_number) + ' ' : ''}${escapeHtml(c.player)} <strong>×${c.qty}</strong></span>
        <button type="button" data-quick-inc="${c.id}" aria-label="Add 1 copy of ${escapeHtml(c.player)}">+1</button>
      </span>
    `
      )
      .join('');
}

// --- Summary & Stats ---
function renderSummary(summary) {
  state.summary = summary;
  const s = summary.stats;
  $('#stat-total').textContent = s.total_cards.toLocaleString();
  $('#stat-unique').textContent = s.unique_cards.toLocaleString();
  $('#stat-extras').textContent = s.extra_copies.toLocaleString();
  $('#stat-sets').textContent = s.sets_count.toLocaleString();

  $('#tab-badge-all').textContent = s.unique_cards.toLocaleString();
  $('#tab-badge-dupes').textContent = `${s.extra_copies.toLocaleString()} extras`;
  $('#tab-badge-sets').textContent = s.sets_count.toLocaleString();

  $('#dupes-unique-count').textContent = s.dupe_unique_cards.toLocaleString();
  $('#dupes-extras-count').textContent = s.extra_copies.toLocaleString();
  $('#dupes-extras-value').textContent = formatMoney(s.extras_value);

  updateDynamicFacets(summary.facets);
  renderRecentTape(summary.recent);
}

// --- Table Rendering ---
function buildCardRow(c, index) {
  const tr = document.createElement('tr');
  tr.dataset.id = String(c.id);
  // Defer rendering strictly for rows below the initial fold (defer-rendering-heavy-content guidance)
  if (index >= 20) {
    tr.classList.add('deferred-row');
  }

  const extras = Math.max(0, c.qty - 1);
  const tags = [];
  if (c.is_rookie) tags.push('<span class="badge badge-rc">RC</span>');
  if (c.is_auto) tags.push('<span class="badge badge-hit">AUTO</span>');
  if (c.is_mem) tags.push('<span class="badge badge-hit">MEM</span>');
  if (c.serial_number) tags.push(`<span class="badge badge-hit">${escapeHtml(c.serial_number)}</span>`);
  if (c.graded) tags.push(`<span class="badge badge-neutral">${escapeHtml(c.graded)}</span>`);
  if (c.is_pc) tags.push('<span class="badge badge-pc">PC</span>');
  if (c.for_trade) tags.push('<span class="badge badge-trade">TRADE</span>');

  const checked = state.selectedIds.has(c.id) ? 'checked' : '';
  const numSortVal = c.card_number_num ?? 9999999;
  const valSortVal = c.est_value ?? -1;

  tr.innerHTML = `
    <td class="col-check">
      <input type="checkbox" class="row-select" data-id="${c.id}" ${checked} aria-label="Select ${escapeHtml(c.player)}">
    </td>
    <th scope="row" data-value="${escapeHtml(c.player)}">
      <div class="player-cell">
        <span class="player-name">${escapeHtml(c.player)}</span>
        ${tags.length ? `<div class="tag-row">${tags.join('')}</div>` : ''}
      </div>
    </th>
    <td data-value="${escapeHtml(c.season)}">${escapeHtml(c.season) || '<span class="muted">—</span>'}</td>
    <td data-value="${escapeHtml(c.set_name + ' ' + c.variant)}">
      <div class="set-primary">${escapeHtml(c.set_name) || '<span class="muted">—</span>'}</div>
      ${c.variant && c.variant !== 'Base' ? `<div class="set-variant">${escapeHtml(c.variant)}</div>` : ''}
    </td>
    <td data-value="${numSortVal}">
      ${c.card_number ? `<span class="card-num-mono">#${escapeHtml(c.card_number)}</span>` : '<span class="muted">—</span>'}
    </td>
    <td data-value="${escapeHtml(c.team)}">
      ${c.team ? `<span class="team-code">${escapeHtml(c.team)}</span>` : '<span class="muted">—</span>'}
    </td>
    <td data-value="${c.qty}">
      <div class="qty-cell">
        <div class="qty-stepper">
          <button type="button" data-qty-delta="-1" data-id="${c.id}" ${c.qty <= 1 ? 'disabled' : ''} aria-label="Decrease quantity of ${escapeHtml(c.player)}">−</button>
          <span>${c.qty}</span>
          <button type="button" data-qty-delta="1" data-id="${c.id}" aria-label="Increase quantity of ${escapeHtml(c.player)}">+</button>
        </div>
        ${extras > 0 ? `<span class="badge badge-dupe">+${extras} dupe${extras > 1 ? 's' : ''}</span>` : ''}
      </div>
    </td>
    <td data-value="${escapeHtml(c.location)}">
      <div>${escapeHtml(c.location) || '<span class="muted">Unassigned</span>'}</div>
      <div class="set-variant">${escapeHtml(c.condition)}</div>
    </td>
    <td data-value="${valSortVal}">${formatMoney(c.est_value)}</td>
    <td class="col-actions">
      <div class="row-actions">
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

  // Clean up selections that are no longer visible
  for (const id of [...state.selectedIds]) {
    if (!state.cardsById.has(id)) state.selectedIds.delete(id);
  }
  updateBulkBar();

  const tbody = $('#cards-tbody');
  const wrapper = $('#table-wrapper');
  const empty = $('#empty-state');

  const isFiltered = Boolean(
    state.q ||
    state.season ||
    state.set_name ||
    state.team ||
    state.location ||
    state.viewFilter !== 'all' ||
    state.activeTab === 'dupes'
  );
  $('#btn-reset-filters').hidden = !isFiltered;

  const extraText = data.extras > 0 ? ` · ${data.extras.toLocaleString()} extra dupe${data.extras === 1 ? '' : 's'}` : '';
  $('#results-summary').textContent =
    `Showing ${data.items.length.toLocaleString()} of ${data.total.toLocaleString()} unique cards (${data.total_qty.toLocaleString()} physical${extraText})`;

  if (!data.items.length) {
    tbody.innerHTML = '';
    wrapper.hidden = true;
    empty.hidden = false;
    const totalOwned = state.summary?.stats.unique_cards || 0;
    if (totalOwned === 0) {
      $('#empty-title').textContent = 'Your hockey card box is empty';
      $('#empty-desc').innerHTML =
        'Start logging cards in <strong>Quick Stack Entry</strong> above — dupes are detected and merged automatically as you type.';
      $('#empty-starter-actions').hidden = false;
    } else if (state.activeTab === 'dupes') {
      $('#empty-title').textContent = 'No duplicates or trade cards match';
      $('#empty-desc').textContent =
        'Cards with quantity 2+ or marked "For Trade" will show up here automatically.';
      $('#empty-starter-actions').hidden = true;
    } else {
      $('#empty-title').textContent = 'No cards match your current filters';
      $('#empty-desc').textContent = 'Try clearing your search or switching filters.';
      $('#empty-starter-actions').hidden = true;
    }
    return;
  }

  empty.hidden = true;
  wrapper.hidden = false;

  const frag = document.createDocumentFragment();
  data.items.forEach((card, i) => frag.appendChild(buildCardRow(card, i)));
  tbody.innerHTML = '';
  tbody.appendChild(frag);

  // Clear previous aria-sort after a fresh query load
  for (const th of $$('#cards-table thead th')) {
    th.removeAttribute('aria-sort');
  }
  $('#select-all-visible').checked = false;
}

// --- Sortable Table (following sortable-table guidance) ---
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
      if (typeof container.moveBefore === 'function') {
        container.moveBefore(row, null);
      } else {
        container.appendChild(row);
      }
    }
  }

  function sortBy(button) {
    const th = button.closest('th');
    if (!th) return;
    const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';

    for (const header of table.tHead.rows[0].cells) {
      header.removeAttribute('aria-sort');
    }
    th.setAttribute('aria-sort', direction);

    const rows = sortRows([...tbody.rows], th.cellIndex, th.dataset.type || 'text', direction);
    reorder(tbody, rows);
    status.textContent = `Sorted by ${button.textContent.trim()}, ${direction}, ${rows.length} rows`;
  }

  table.addEventListener('command', (event) => {
    if (event.command === '--sort') sortBy(event.source);
  });

  // Mandatory fallback only when invoker commands are unsupported
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    for (const button of table.tHead.querySelectorAll('button[command="--sort"]')) {
      button.addEventListener('click', () => sortBy(button));
    }
  }
}

// --- Bulk Selection ---
function updateBulkBar() {
  const bar = $('#bulk-bar');
  const count = state.selectedIds.size;
  bar.hidden = count === 0;
  $('#bulk-count').textContent = `${count} card${count === 1 ? '' : 's'} selected`;
}

// --- Sets & Checklists Rendering ---
async function loadSetsView() {
  const { sets } = await api('/api/sets');
  const grid = $('#sets-grid');
  if (!sets.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>No sets logged yet</h3>
        <p>Add cards with a Season &amp; Set above to automatically build interactive number checklists.</p>
      </div>
    `;
    return;
  }

  const showGaps = state.showSetGaps;

  grid.innerHTML = sets
    .map((s, idx) => {
      const title = [s.season, s.set_name || 'Unspecified Set'].filter(Boolean).join(' · ');
      const byNum = new Map();
      const nonNumeric = [];
      for (const c of s.cards) {
        if (c.card_number_num !== null && c.card_number_num !== undefined && /^\d+$/.test(c.card_number)) {
          const prev = byNum.get(c.card_number_num);
          if (!prev) {
            byNum.set(c.card_number_num, { ...c });
          } else {
            prev.qty += c.qty;
          }
        } else {
          nonNumeric.push(c);
        }
      }

      const tiles = [];
      const maxNum = s.max_card_num || 0;
      const cap = Math.min(maxNum, 500);
      if (showGaps && cap > 0 && byNum.size > 0) {
        for (let n = 1; n <= cap; n++) {
          const card = byNum.get(n);
          if (card) {
            const cls = card.qty > 1 ? 'is-dupe' : 'is-owned';
            tiles.push(`
              <button type="button" class="checklist-tile ${cls}"
                data-tile-inc="${card.id}"
                title="#${n} ${escapeHtml(card.player)} (Owned ×${card.qty}) — Click for +1">
                <span>#${n}</span>
                <span class="tile-qty">×${card.qty}</span>
              </button>
            `);
          } else {
            tiles.push(`
              <button type="button" class="checklist-tile is-missing"
                data-tile-missing="${n}"
                data-season="${escapeHtml(s.season)}"
                data-set="${escapeHtml(s.set_name)}"
                title="Missing #${n} — Click to add in Quick Entry">
                <span>#${n}</span>
              </button>
            `);
          }
        }
        // Any cards above cap
        for (const [n, card] of byNum.entries()) {
          if (n > cap) {
            const cls = card.qty > 1 ? 'is-dupe' : 'is-owned';
            tiles.push(`
              <button type="button" class="checklist-tile ${cls}" data-tile-inc="${card.id}"
                title="#${n} ${escapeHtml(card.player)} (Owned ×${card.qty})">
                <span>#${n}</span><span class="tile-qty">×${card.qty}</span>
              </button>
            `);
          }
        }
      } else {
        for (const [n, card] of byNum.entries()) {
          const cls = card.qty > 1 ? 'is-dupe' : 'is-owned';
          tiles.push(`
            <button type="button" class="checklist-tile ${cls}" data-tile-inc="${card.id}"
              title="#${n} ${escapeHtml(card.player)} (Owned ×${card.qty}) — Click for +1">
              <span>#${n}</span><span class="tile-qty">×${card.qty}</span>
            </button>
          `);
        }
      }

      for (const c of nonNumeric) {
        const cls = c.qty > 1 ? 'is-dupe' : 'is-owned';
        tiles.push(`
          <button type="button" class="checklist-tile ${cls}" data-tile-inc="${c.id}"
            title="${escapeHtml(c.card_number || c.player)} (Owned ×${c.qty}) — Click for +1">
            <span>${escapeHtml(c.card_number || c.player.slice(0, 5))}</span>
            <span class="tile-qty">×${c.qty}</span>
          </button>
        `);
      }

      return `
        <article class="set-card${idx >= 6 ? ' deferred-section' : ''}">
          <div class="set-card-header">
            <div>
              <h3 class="set-card-title">${escapeHtml(title)}</h3>
              <div class="set-card-meta">
                <span><strong>${s.unique_cards}</strong> unique</span>
                <span><strong>${s.total_cards}</strong> total</span>
                ${s.extra_copies > 0 ? `<span class="badge badge-dupe">+${s.extra_copies} extras</span>` : ''}
                ${s.rookies > 0 ? `<span class="badge badge-rc">${s.rookies} RC</span>` : ''}
              </div>
            </div>
            <div class="set-card-actions">
              <button type="button" class="btn btn-sm btn-secondary"
                data-use-set-season="${escapeHtml(s.season)}"
                data-use-set-name="${escapeHtml(s.set_name)}">
                Use in Quick Entry
              </button>
              <button type="button" class="btn btn-sm btn-secondary"
                data-filter-set-season="${escapeHtml(s.season)}"
                data-filter-set-name="${escapeHtml(s.set_name)}">
                Filter Table
              </button>
            </div>
          </div>
          <div class="checklist-tiles">${tiles.join('')}</div>
        </article>
      `;
    })
    .join('');
}

// --- Data Loading ---
async function loadCards() {
  const effectiveView = state.activeTab === 'dupes' ? 'trade' : state.viewFilter;
  const params = new URLSearchParams({
    view: effectiveView,
    q: state.q,
    season: state.season,
    set_name: state.set_name,
    team: state.team,
    location: state.location,
    limit: '1000'
  });
  const data = await api(`/api/cards?${params.toString()}`);
  renderTable(data);
}

async function refreshAll() {
  const summary = await api('/api/summary');
  renderSummary(summary);
  if (state.activeTab === 'sets') {
    await loadSetsView();
  } else {
    await loadCards();
  }
}

// --- Tab Switching ---
function switchTab(tab) {
  state.activeTab = tab;
  for (const btn of $$('.view-tab')) {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }

  const invPanel = $('#panel-inventory');
  const setsPanel = $('#panel-sets');
  const dupesBanner = $('#dupes-banner');
  const quickPills = $('#quick-filter-pills');

  if (tab === 'sets') {
    invPanel.classList.add('is-inactive');
    setsPanel.classList.remove('is-inactive');
    loadSetsView();
  } else {
    setsPanel.classList.add('is-inactive');
    invPanel.classList.remove('is-inactive');
    dupesBanner.hidden = tab !== 'dupes';
    quickPills.hidden = tab === 'dupes';
    loadCards();
  }
}

// --- Intake Submission & Quick Reset ---
function resetCardFieldsAfterAdd() {
  const lockSet = $('#intake-lock-set').checked;
  if (!lockSet) {
    $('#in-season').value = '';
    $('#in-set').value = '';
    $('#in-location').value = '';
  }
  $('#in-number').value = '';
  $('#in-player').value = '';
  $('#in-team').value = '';
  $('#in-variant').value = 'Base';
  $('#in-qty').value = '1';
  $('#in-serial').value = '';
  $('#in-graded').value = '';
  $('#in-value').value = '';
  for (const id of ['#in-rookie', '#in-auto', '#in-mem', '#in-insert', '#in-pc', '#in-trade']) {
    $(id).checked = false;
  }
  state.matches = [];
  state.exactMatch = null;
  renderDupeRadar();
  $('#in-number').focus();
}

async function incrementCardWithUndo(id, delta = 1) {
  const res = await api(`/api/cards/${id}/qty`, {
    method: 'POST',
    body: { delta }
  });
  await refreshAll();
  const c = res.card;
  const label = `${c.card_number ? '#' + c.card_number + ' ' : ''}${c.player}`;
  showToast(
    delta > 0 ? `+${delta} ${label} (now ×${c.qty})` : `${delta} ${label} (now ×${c.qty})`,
    {
      undo: () => api(`/api/cards/${id}/qty`, { method: 'POST', body: { delta: -delta } })
    }
  );
  return res;
}

async function handleIntakeSubmit(e) {
  e.preventDefault();
  saveStickyIntake();

  const qtyToAdd = Math.max(1, Number.parseInt($('#in-qty').value || '1', 10) || 1);
  const playerVal = $('#in-player').value.trim();

  // Super-fast card # dupe flow: if player is blank but exact match exists, increment it!
  if (!playerVal && state.exactMatch) {
    await incrementCardWithUndo(state.exactMatch.id, qtyToAdd);
    resetCardFieldsAfterAdd();
    return;
  }

  if (!playerVal) {
    $('#in-player').reportValidity();
    $('#in-player').focus();
    return;
  }

  const payload = {
    season: $('#in-season').value.trim(),
    set_name: $('#in-set').value.trim(),
    card_number: $('#in-number').value.trim(),
    player: playerVal,
    team: $('#in-team').value.trim(),
    variant: $('#in-variant').value.trim() || 'Base',
    serial_number: $('#in-serial').value.trim(),
    graded: $('#in-graded').value.trim(),
    qty: qtyToAdd,
    condition: $('#in-condition').value,
    location: $('#in-location').value.trim(),
    est_value: $('#in-value').value,
    is_rookie: $('#in-rookie').checked ? 1 : 0,
    is_auto: $('#in-auto').checked ? 1 : 0,
    is_mem: $('#in-mem').checked ? 1 : 0,
    is_insert: $('#in-insert').checked ? 1 : 0,
    is_pc: $('#in-pc').checked ? 1 : 0,
    for_trade: $('#in-trade').checked ? 1 : 0,
    mergeIfExists: true
  };

  try {
    const result = await api('/api/cards', { method: 'POST', body: payload });
    const c = result.card;
    const label = `${c.card_number ? '#' + c.card_number + ' ' : ''}${c.player}`;

    if (result.action === 'incremented') {
      showToast(`Merged dupe: ${label} (${result.previousQty} → ${c.qty})`, {
        undo: () => api(`/api/cards/${c.id}/qty`, { method: 'POST', body: { delta: -result.delta } })
      });
    } else {
      showToast(`Added ${label} (×${c.qty})`, {
        undo: () => api(`/api/cards/${c.id}`, { method: 'DELETE' })
      });
    }

    resetCardFieldsAfterAdd();
    await refreshAll();
  } catch (err) {
    showToast(`Error: ${err.message}`);
  }
}

// --- Edit Dialog ---
function openEditDialog(id) {
  const card = state.cardsById.get(Number(id));
  if (!card) {
    api(`/api/cards/${id}`).then(({ card: fetched }) => populateAndShowEdit(fetched));
    return;
  }
  populateAndShowEdit(card);
}

function populateAndShowEdit(c) {
  $('#ed-id').value = c.id;
  $('#ed-season').value = c.season || '';
  $('#ed-set').value = c.set_name || '';
  $('#ed-number').value = c.card_number || '';
  $('#ed-player').value = c.player || '';
  $('#ed-team').value = c.team || '';
  $('#ed-variant').value = c.variant || 'Base';
  $('#ed-serial').value = c.serial_number || '';
  $('#ed-qty').value = c.qty || 1;
  $('#ed-condition').value = c.condition || 'NM-MT';
  $('#ed-graded').value = c.graded || '';
  $('#ed-location').value = c.location || '';
  $('#ed-value').value = c.est_value ?? '';
  $('#ed-notes').value = c.notes || '';
  $('#ed-rookie').checked = Boolean(c.is_rookie);
  $('#ed-auto').checked = Boolean(c.is_auto);
  $('#ed-mem').checked = Boolean(c.is_mem);
  $('#ed-insert').checked = Boolean(c.is_insert);
  $('#ed-pc').checked = Boolean(c.is_pc);
  $('#ed-trade').checked = Boolean(c.for_trade);
  $('#edit-dialog').showModal();
}

// --- Copy Trade List (Plain Text grouped by Set) ---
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
      c.serial_number ? `[${c.serial_number}]` : '',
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
    // Fallback if clipboard API blocked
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

  // Instant Enter inside Card # when unambiguous dupe match exists (even with blank player!)
  $('#in-number').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !$('#in-player').value.trim() && state.exactMatch) {
      e.preventDefault();
      const qtyToAdd = Math.max(1, Number.parseInt($('#in-qty').value || '1', 10) || 1);
      incrementCardWithUndo(state.exactMatch.id, qtyToAdd).then(resetCardFieldsAfterAdd);
    }
  });

  // Live Dupe Radar triggers
  for (const id of ['#in-season', '#in-set', '#in-number', '#in-player', '#in-variant', '#in-qty']) {
    $(id).addEventListener('input', debouncedDupeRadar);
  }

  // Save sticky context on change
  for (const id of ['#in-season', '#in-set', '#in-location', '#in-condition']) {
    $(id).addEventListener('change', saveStickyIntake);
  }

  // Auto-fill Team when selecting a known Player
  $('#in-player').addEventListener('change', () => {
    const p = $('#in-player').value.trim().toLowerCase();
    if (p && !$('#in-team').value.trim() && state.playerTeamMap.has(p)) {
      $('#in-team').value = state.playerTeamMap.get(p);
    }
  });

  // Auto-check RC when typing Young Guns in variant
  $('#in-variant').addEventListener('input', () => {
    if (/young\s*guns/i.test($('#in-variant').value)) {
      $('#in-rookie').checked = true;
    }
  });

  // Dupe radar click actions
  $('#dupe-radar').addEventListener('click', async (e) => {
    const incBtn = e.target.closest('[data-radar-inc]');
    if (incBtn) {
      const qtyToAdd = Math.max(1, Number.parseInt($('#in-qty').value || '1', 10) || 1);
      await incrementCardWithUndo(Number(incBtn.dataset.radarInc), qtyToAdd);
      resetCardFieldsAfterAdd();
      return;
    }
    const editBtn = e.target.closest('[data-radar-edit]');
    if (editBtn) {
      openEditDialog(Number(editBtn.dataset.radarEdit));
    }
  });

  // Recent tape click
  $('#recent-tape').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-quick-inc]');
    if (btn) {
      await incrementCardWithUndo(Number(btn.dataset.quickInc), 1);
    }
  });

  // View tabs
  for (const tabBtn of $$('.view-tab')) {
    tabBtn.addEventListener('click', () => switchTab(tabBtn.dataset.tab));
  }

  // Search & Filters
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

  const bindSelect = (sel, key) => {
    $(sel).addEventListener('change', (e) => {
      state[key] = e.target.value;
      loadCards();
    });
  };
  bindSelect('#filter-season', 'season');
  bindSelect('#filter-set', 'set_name');
  bindSelect('#filter-team', 'team');
  bindSelect('#filter-location', 'location');

  $('#btn-reset-filters').addEventListener('click', () => {
    state.q = '';
    state.season = '';
    state.set_name = '';
    state.team = '';
    state.location = '';
    state.viewFilter = 'all';
    $('#filter-q').value = '';
    $('#filter-season').value = '';
    $('#filter-set').value = '';
    $('#filter-team').value = '';
    $('#filter-location').value = '';
    for (const p of $$('.filter-pill')) p.classList.toggle('is-active', p.dataset.view === 'all');
    if (state.activeTab === 'dupes') switchTab('inventory');
    else loadCards();
  });

  // Table row interactions (delegated)
  $('#cards-tbody').addEventListener('click', async (e) => {
    const deltaBtn = e.target.closest('[data-qty-delta]');
    if (deltaBtn && !deltaBtn.disabled) {
      await incrementCardWithUndo(Number(deltaBtn.dataset.id), Number(deltaBtn.dataset.qtyDelta));
      return;
    }
    const editBtn = e.target.closest('[data-edit-id]');
    if (editBtn) {
      openEditDialog(Number(editBtn.dataset.editId));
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

  // Bulk bar actions
  $('#btn-bulk-clear').addEventListener('click', () => {
    state.selectedIds.clear();
    for (const cb of $$('.row-select')) cb.checked = false;
    $('#select-all-visible').checked = false;
    updateBulkBar();
  });

  $('#btn-bulk-move').addEventListener('click', async () => {
    const loc = $('#bulk-location-input').value.trim();
    if (!loc) {
      $('#bulk-location-input').focus();
      return;
    }
    const ids = [...state.selectedIds];
    const { updated } = await api('/api/cards/bulk-update', {
      method: 'POST',
      body: { ids, patch: { location: loc } }
    });
    state.selectedIds.clear();
    $('#bulk-location-input').value = '';
    await refreshAll();
    showToast(`Moved ${updated} card${updated === 1 ? '' : 's'} to "${loc}".`);
  });

  $('#btn-bulk-pc').addEventListener('click', async () => {
    const ids = [...state.selectedIds];
    const { updated } = await api('/api/cards/bulk-update', {
      method: 'POST',
      body: { ids, patch: { is_pc: 1 } }
    });
    state.selectedIds.clear();
    await refreshAll();
    showToast(`Marked ${updated} card${updated === 1 ? '' : 's'} as PC.`);
  });

  $('#btn-bulk-trade').addEventListener('click', async () => {
    const ids = [...state.selectedIds];
    const { updated } = await api('/api/cards/bulk-update', {
      method: 'POST',
      body: { ids, patch: { for_trade: 1 } }
    });
    state.selectedIds.clear();
    await refreshAll();
    showToast(`Marked ${updated} card${updated === 1 ? '' : 's'} as For Trade.`);
  });

  $('#btn-bulk-delete').addEventListener('click', async () => {
    const ids = [...state.selectedIds];
    if (!ids.length) return;
    if (!confirm(`Delete ${ids.length} selected card${ids.length === 1 ? '' : 's'}?`)) return;
    const { deleted } = await api('/api/cards/bulk-delete', {
      method: 'POST',
      body: { ids }
    });
    state.selectedIds.clear();
    await refreshAll();
    showToast(`Deleted ${deleted} card${deleted === 1 ? '' : 's'}.`);
  });

  // Edit form save & delete
  $('#edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = Number($('#ed-id').value);
    const payload = {
      season: $('#ed-season').value.trim(),
      set_name: $('#ed-set').value.trim(),
      card_number: $('#ed-number').value.trim(),
      player: $('#ed-player').value.trim(),
      team: $('#ed-team').value.trim(),
      variant: $('#ed-variant').value.trim() || 'Base',
      serial_number: $('#ed-serial').value.trim(),
      qty: Number.parseInt($('#ed-qty').value, 10) || 1,
      condition: $('#ed-condition').value,
      graded: $('#ed-graded').value.trim(),
      location: $('#ed-location').value.trim(),
      est_value: $('#ed-value').value === '' ? null : $('#ed-value').value,
      notes: $('#ed-notes').value.trim(),
      is_rookie: $('#ed-rookie').checked ? 1 : 0,
      is_auto: $('#ed-auto').checked ? 1 : 0,
      is_mem: $('#ed-mem').checked ? 1 : 0,
      is_insert: $('#ed-insert').checked ? 1 : 0,
      is_pc: $('#ed-pc').checked ? 1 : 0,
      for_trade: $('#ed-trade').checked ? 1 : 0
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

  // Dupes copy trade list
  $('#btn-copy-trade-list').addEventListener('click', copyTradeList);

  // Sets checklist interactions
  $('#sets-show-gaps').addEventListener('change', (e) => {
    state.showSetGaps = e.target.checked;
    loadSetsView();
  });

  $('#sets-grid').addEventListener('click', async (e) => {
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
      return;
    }
    const useSetBtn = e.target.closest('[data-use-set-name]');
    if (useSetBtn) {
      $('#in-season').value = useSetBtn.dataset.useSetSeason || '';
      $('#in-set').value = useSetBtn.dataset.useSetName || '';
      saveStickyIntake();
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
      box.innerHTML = '<p class="muted">No cards detected. Try lines like: <code>201 Connor Bedard CHI YG x2</code></p>';
      return;
    }
    box.innerHTML = items
      .map((it) => {
        const badge = it.will_merge
          ? `<span class="badge badge-dupe">DUPE +${it.qty} (${it.existing_qty} → ${it.existing_qty + it.qty})</span>`
          : `<span class="badge badge-pc">NEW ×${it.qty}</span>`;
        const desc = [it.card_number ? `#${it.card_number}` : '', it.player, it.team, it.variant !== 'Base' ? `(${it.variant})` : '']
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

  // Tools & Backup dialog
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
        const parsed = JSON.parse(text);
        res = await api('/api/import/json', { method: 'POST', body: parsed });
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

  // Global keyboard shortcuts (when not typing in an input)
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      if (state.activeTab === 'sets') switchTab('inventory');
      $('#filter-q').focus();
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      $('#in-number').focus();
      $('#in-number').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}

// --- Boot ---
async function init() {
  initStaticDatalists();
  setupDialogs();
  setupThemeControl();
  setupSortableTable();
  loadStickyIntake();
  wireEvents();
  await refreshAll();
}

init().catch((err) => {
  console.error(err);
  showToast(`Failed to load RinkBox: ${err.message}`);
});
