// Studio feature modules for RinkBox:
// - PC Rainbow & Parallel Checklist Builder
// - Visual Binder Page Map (3x3 / 2x2) & Printable Box / Shelf Labels
// - Trade / Sale Session Builder (with Photo Collage PNG & atomic qty deduction)
// - Side-by-Side Card Inspector ("Spot the Difference")
// - Phone / Camera Quick-Snap & Crop Queue
// - Collection Wrapped Stats Dashboard & Binder Roulette
// - Ctrl+K Command Palette & Speed HUD

import { RAINBOW_PRESETS } from './shared-data.js';
import { renderSnapPreview, exportCanvasDataUrl, generateTradeCollageBlob } from './canvas-tools.js';

export function initStudioModules(ctx) {
  const {
    api,
    state,
    uiPrefsRef,
    $,
    $$,
    escapeHtml,
    formatMoney,
    showToast,
    refreshAll,
    openEditDialog,
    switchTab,
    loadCards
  } = ctx;

  // =========================================================================
  // 1. PC RAINBOW & PARALLEL CHECKLIST BUILDER
  // =========================================================================
  let rainbowsCache = [];

  function initRainbowPresetSelect() {
    const sel = $('#rb-preset');
    if (!sel) return;
    sel.innerHTML =
      `<option value="">Custom parallels →</option>` +
      RAINBOW_PRESETS.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.label)} (${p.parallels.length})</option>`).join('');
  }

  async function loadRainbowsView() {
    const listEl = $('#rainbows-list');
    if (!listEl) return;
    const { rainbows } = await api('/api/rainbows');
    rainbowsCache = rainbows || [];

    if (!rainbowsCache.length) {
      listEl.innerHTML = `<p class="muted" style="margin:0.5rem 0 0;">No rainbow checklists yet — create one above (e.g. Connor Zary · 2023-24 · O-Pee-Chee Platinum · #214) to track every parallel!</p>`;
      return;
    }

    listEl.innerHTML = rainbowsCache
      .map((rb) => {
        const title = [rb.player, rb.season, rb.set_name, rb.card_number ? `#${rb.card_number}` : ''].filter(Boolean).join(' · ');
        const slotsHtml = rb.slots
          .map((s) => {
            const st = s.status || 'Missing';
            const cls =
              st === 'Owned'
                ? 'is-owned'
                : st === 'Incoming'
                  ? 'is-incoming'
                  : st === 'Want'
                    ? 'is-want'
                    : 'is-missing';
            const badge =
              st === 'Owned'
                ? '<span class="badge badge-pc">Owned</span>'
                : st === 'Incoming'
                  ? '<span class="badge badge-incoming">✉ Mail</span>'
                  : st === 'Want'
                    ? '<span class="badge badge-want">☆ Want</span>'
                    : '<span class="muted">Missing</span>';
            const actions = s.card
              ? `<button type="button" class="btn btn-ghost btn-xs" data-rb-edit="${s.card.id}">Edit</button>`
              : `
                <button type="button" class="btn btn-secondary btn-xs" data-rb-quick-add="${escapeHtml(rb.id)}" data-rb-parallel="${escapeHtml(s.parallel)}" data-rb-status="Owned" title="Log as Owned">+Own</button>
                <button type="button" class="btn btn-ghost btn-xs" data-rb-quick-add="${escapeHtml(rb.id)}" data-rb-parallel="${escapeHtml(s.parallel)}" data-rb-status="Incoming" title="Add to Incoming Mail">+Mail</button>
                <button type="button" class="btn btn-ghost btn-xs" data-rb-quick-add="${escapeHtml(rb.id)}" data-rb-parallel="${escapeHtml(s.parallel)}" data-rb-status="Want" title="Add to Want List">+Want</button>
              `;
            return `
              <div class="rainbow-slot ${cls}">
                <div class="rainbow-slot-top">
                  <strong>${escapeHtml(s.parallel)}</strong>
                  ${badge}
                </div>
                <div class="rainbow-slot-actions">${actions}</div>
              </div>
            `;
          })
          .join('');

        return `
          <article class="rainbow-card">
            <div class="rainbow-card-head">
              <div>
                <strong>${escapeHtml(title)}</strong>
                <div class="set-badges" style="margin-top:0.25rem;">
                  <span class="badge badge-pc">${rb.stats.owned}/${rb.stats.total} Owned (${rb.stats.pct}%)</span>
                  ${rb.stats.incoming > 0 ? `<span class="badge badge-incoming">✉ ${rb.stats.incoming} Incoming</span>` : ''}
                  ${rb.stats.want > 0 ? `<span class="badge badge-want">☆ ${rb.stats.want} Want</span>` : ''}
                  <span class="badge badge-neutral">${rb.stats.missing} Missing</span>
                </div>
              </div>
              <button type="button" class="btn btn-ghost btn-sm" data-rb-delete="${escapeHtml(rb.id)}">Remove</button>
            </div>
            <div class="rainbow-progress-bar" aria-label="${rb.stats.pct}% complete">
              <div class="rainbow-progress-fill" style="width:${rb.stats.pct}%"></div>
            </div>
            <div class="rainbow-slots-grid">${slotsHtml}</div>
          </article>
        `;
      })
      .join('');
  }

  $('#rainbow-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const player = $('#rb-player').value.trim();
    if (!player) return;
    const presetId = $('#rb-preset').value;
    const presetObj = RAINBOW_PRESETS.find((p) => p.id === presetId);
    const customList = $('#rb-custom')
      .value.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parallels = customList.length ? customList : presetObj ? [...presetObj.parallels] : ['Base', 'Rainbow', 'Gold /50', '1/1'];

    const next = [
      {
        id: `rb-${Date.now().toString(36)}`,
        player,
        season: $('#rb-season').value.trim(),
        set_name: $('#rb-set').value.trim() || (presetObj ? presetObj.label.split(' (')[0] : ''),
        card_number: $('#rb-number').value.trim().replace(/^#/, ''),
        preset: presetId,
        parallels
      },
      ...rainbowsCache.map(({ slots, stats, ...raw }) => raw)
    ];
    await api('/api/rainbows', { method: 'PUT', body: { rainbows: next } });
    $('#rainbow-add-form').reset();
    await loadRainbowsView();
    showToast(`Created rainbow checklist for ${player}!`);
  });

  $('#rainbows-list')?.addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-rb-edit]');
    if (editBtn) {
      openEditDialog(Number(editBtn.dataset.rbEdit));
      return;
    }
    const delBtn = e.target.closest('[data-rb-delete]');
    if (delBtn) {
      const id = delBtn.dataset.rbDelete;
      const next = rainbowsCache.filter((r) => r.id !== id).map(({ slots, stats, ...raw }) => raw);
      await api('/api/rainbows', { method: 'PUT', body: { rainbows: next } });
      await loadRainbowsView();
      showToast('Removed rainbow checklist.');
      return;
    }
    const addBtn = e.target.closest('[data-rb-quick-add]');
    if (addBtn) {
      const rb = rainbowsCache.find((r) => r.id === addBtn.dataset.rbQuickAdd);
      if (!rb) return;
      const parallel = addBtn.dataset.rbParallel;
      const status = addBtn.dataset.rbStatus || 'Owned';
      const serialMatch = parallel.match(/(\/\d+|1\/1)$/);
      const variantName = parallel.replace(/\s*\/\d+$/, '').trim() || parallel;
      await api('/api/cards', {
        method: 'POST',
        body: {
          player: rb.player,
          season: rb.season,
          set_name: rb.set_name,
          card_number: rb.card_number,
          variant: variantName,
          serial_number: serialMatch ? serialMatch[1] : '',
          is_pc: 1,
          status,
          mail_note: status === 'Incoming' ? 'Rainbow chase in the mail' : ''
        }
      });
      await refreshAll();
      await loadRainbowsView();
      showToast(`Added ${rb.player} (${parallel}) as ${status}!`);
    }
  });

  // =========================================================================
  // 2. VISUAL BINDER PAGE MAP (3x3 / 2x2) & PRINTABLE BOX / SHELF LABELS
  // =========================================================================
  const binderState = {
    mode: 'map', // 'map' | 'labels'
    binders: [],
    activeBinderName: '',
    currentPage: 1,
    allCards: [],
    selectedCardIdToPlace: null
  };

  async function loadBindersView() {
    const [{ binders }, cardsData, boxData] = await Promise.all([
      api('/api/binders'),
      api('/api/cards?limit=1500'),
      api('/api/box-labels')
    ]);
    binderState.binders = binders || [];
    binderState.allCards = cardsData.items || [];

    const badge = $('#tab-badge-binders');
    if (badge) badge.textContent = String(binderState.binders.length || (boxData.labels || []).length);

    if (!binderState.activeBinderName && binderState.binders.length) {
      binderState.activeBinderName = binderState.binders[0].name;
      binderState.currentPage = 1;
    } else if (binderState.activeBinderName && !binderState.binders.some((b) => b.name === binderState.activeBinderName)) {
      binderState.activeBinderName = binderState.binders[0]?.name || '';
      binderState.currentPage = 1;
    }

    renderBinderMap();
    renderBoxLabels(boxData.labels || []);
  }

  function getActiveBinder() {
    return binderState.binders.find((b) => b.name === binderState.activeBinderName) || null;
  }

  function renderBinderMap() {
    const sel = $('#binder-select');
    const stage = $('#binder-page-stage');
    const ind = $('#binder-page-indicator');
    if (!sel || !stage) return;

    if (!binderState.binders.length) {
      sel.innerHTML = '<option value="">No binders yet — create one →</option>';
      ind.textContent = 'No binder';
      stage.innerHTML = `
        <div class="empty-state" style="padding:2rem 1rem;">
          <h3>Create your first visual binder</h3>
          <p>Name a binder above (like <strong>Zary PC Binder</strong> or <strong>UD Series 2 Binder</strong>) in 3×3 or 2×2 pockets, then drag or click cards right into exact pages &amp; slots!</p>
        </div>
      `;
      renderBinderUnassignedList();
      return;
    }

    sel.innerHTML = binderState.binders
      .map((b) => `<option value="${escapeHtml(b.name)}"${b.name === binderState.activeBinderName ? ' selected' : ''}>${escapeHtml(b.name)} (${b.layout} · ${b.cards.length} cards)</option>`)
      .join('');

    const binder = getActiveBinder();
    if (!binder) return;
    const totalPages = Math.max(1, binder.pages || 10);
    binderState.currentPage = Math.max(1, Math.min(totalPages, binderState.currentPage));
    ind.textContent = `Page ${binderState.currentPage} of ${totalPages}`;

    const slotCount = binder.layout === '2x2' ? 4 : 9;
    const cols = binder.layout === '2x2' ? 2 : 3;
    const pageCards = new Map();
    for (const c of binder.cards || []) {
      if (Number(c.binder_page) === binderState.currentPage && c.binder_slot) {
        pageCards.set(Number(c.binder_slot), c);
      }
    }

    const pockets = [];
    for (let slot = 1; slot <= slotCount; slot++) {
      const card = pageCards.get(slot);
      const phKey = `${binderState.currentPage}-${slot}`;
      const placeholderNote = binder.placeholders?.[phKey] || '';
      const row = Math.ceil(slot / cols);
      const col = ((slot - 1) % cols) + 1;

      if (card) {
        const photoHtml = card.photo_front
          ? `<img src="/photos/${encodeURIComponent(card.photo_front)}" alt="${escapeHtml(card.player)}" class="pocket-photo">`
          : `<div class="pocket-placeholder-art"><strong>${card.card_number ? '#' + escapeHtml(card.card_number) : 'CARD'}</strong><span>${escapeHtml(card.team || card.season || '')}</span></div>`;
        pockets.push(`
          <div class="binder-pocket is-filled" draggable="true" data-pocket-slot="${slot}" data-pocket-card="${card.id}">
            <div class="pocket-coord">R${row}·C${col} (#${slot})</div>
            ${photoHtml}
            <div class="pocket-meta">
              <strong title="${escapeHtml(card.player)}">${escapeHtml(card.player)}</strong>
              <span>${escapeHtml([card.season, card.set_name, card.variant !== 'Base' ? card.variant : ''].filter(Boolean).join(' · '))}</span>
            </div>
            <div class="pocket-actions">
              <button type="button" class="btn btn-ghost btn-xs" data-pocket-edit="${card.id}">Edit</button>
              <button type="button" class="btn btn-ghost btn-xs" data-pocket-remove="${card.id}" title="Remove from this pocket">✕</button>
            </div>
          </div>
        `);
      } else {
        pockets.push(`
          <div class="binder-pocket is-empty${placeholderNote ? ' has-placeholder' : ''}" data-pocket-slot="${slot}">
            <div class="pocket-coord">R${row}·C${col} (#${slot})</div>
            <div class="pocket-empty-body">
              ${
                placeholderNote
                  ? `<span class="badge badge-want">Placeholder</span><strong>${escapeHtml(placeholderNote)}</strong>`
                  : `<span class="muted">${binderState.selectedCardIdToPlace ? 'Click to place selected card' : 'Empty Pocket'}</span>`
              }
              <div class="pocket-empty-btns">
                ${binderState.selectedCardIdToPlace ? `<button type="button" class="btn btn-primary btn-xs" data-pocket-place="${slot}">Place Here</button>` : ''}
                <button type="button" class="btn btn-ghost btn-xs" data-pocket-placeholder="${slot}">${placeholderNote ? 'Edit Note' : '+ Placeholder'}</button>
              </div>
            </div>
          </div>
        `);
      }
    }

    stage.innerHTML = `
      <div class="binder-sheet binder-sheet-${binder.layout}">
        ${pockets.join('')}
      </div>
    `;
    renderBinderUnassignedList();
  }

  function renderBinderUnassignedList() {
    const container = $('#binder-unassigned-list');
    if (!container) return;
    const q = ($('#binder-card-search')?.value || '').trim().toLowerCase();
    const list = binderState.allCards
      .filter((c) => {
        if (!q) return true;
        return [c.player, c.set_name, c.season, c.card_number, c.variant, c.location, c.binder_name]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 80);

    if (!list.length) {
      container.innerHTML = '<p class="muted" style="font-size:0.8rem;">No matching cards.</p>';
      return;
    }

    container.innerHTML = list
      .map((c) => {
        const isSel = binderState.selectedCardIdToPlace === c.id;
        const loc = c.binder_name ? `${c.binder_name} Pg ${c.binder_page}·S${c.binder_slot}` : c.location || 'Unassigned';
        return `
          <div class="binder-drawer-item${isSel ? ' is-selected' : ''}" draggable="true" data-drawer-card="${c.id}">
            <div>
              <strong>${c.card_number ? '#' + escapeHtml(c.card_number) + ' ' : ''}${escapeHtml(c.player)}</strong>
              <div class="muted" style="font-size:0.74rem;">${escapeHtml([c.season, c.set_name, c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' · '))}</div>
              <div class="muted" style="font-size:0.71rem;">${escapeHtml(loc)}</div>
            </div>
            <button type="button" class="btn btn-xs ${isSel ? 'btn-primary' : 'btn-secondary'}" data-select-place-card="${c.id}">
              ${isSel ? 'Selected' : 'Pick'}
            </button>
          </div>
        `;
      })
      .join('');
  }

  async function saveBinderConfigs(nextBinders) {
    const clean = nextBinders.map(({ cards, ...rest }) => rest);
    await api('/api/binders', { method: 'PUT', body: { binders: clean } });
    await loadBindersView();
  }

  function renderBoxLabels(labels) {
    const grid = $('#box-labels-grid');
    if (!grid) return;
    if (!labels.length) {
      grid.innerHTML = `
        <div class="empty-state" style="padding:2rem 1rem;">
          <h3>No Boxes / Binders named yet</h3>
          <p>Assign a <strong>Box / Binder</strong> location on any card (like <code>Box A — 23-24 UD S2</code> or <code>Zary PC Box</code>) and printable physical shelf/divider labels will appear here automatically.</p>
        </div>
      `;
      return;
    }
    grid.innerHTML = labels
      .map(
        (lb) => `
        <article class="box-label-card">
          <div class="box-label-top">
            <span class="box-label-code">${escapeHtml(lb.code)}</span>
            <span class="badge badge-neutral">${lb.total_cards} cards</span>
          </div>
          <h3 class="box-label-title">${escapeHtml(lb.location)}</h3>
          <div class="box-label-meta">
            <span>${lb.unique_cards} unique</span>
            ${lb.extra_dupes > 0 ? `<span>· ${lb.extra_dupes} dupes</span>` : ''}
            ${lb.num_range ? `<span>· ${escapeHtml(lb.num_range)}</span>` : ''}
            ${lb.pc_cards > 0 ? `<span>· ★ ${lb.pc_cards} PC</span>` : ''}
          </div>
          ${lb.top_sets.length ? `<div class="box-label-sets">${lb.top_sets.map((s) => escapeHtml(s)).join(' / ')}</div>` : ''}
          <div class="box-label-actions no-print">
            <button type="button" class="btn btn-secondary btn-xs" data-jump-box="${escapeHtml(lb.location)}">Filter Box</button>
          </div>
        </article>
      `
      )
      .join('');
  }

  // Binder & Box Label events
  for (const btn of $$('[data-binders-mode]')) {
    btn.addEventListener('click', () => {
      binderState.mode = btn.dataset.bindersMode;
      for (const b of $$('[data-binders-mode]')) {
        const active = b.dataset.bindersMode === binderState.mode;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      $('#binder-map-view').hidden = binderState.mode !== 'map';
      $('#box-labels-view').hidden = binderState.mode !== 'labels';
    });
  }

  $('#binder-select')?.addEventListener('change', (e) => {
    binderState.activeBinderName = e.target.value;
    binderState.currentPage = 1;
    renderBinderMap();
  });
  $('#btn-binder-prev-page')?.addEventListener('click', () => {
    if (binderState.currentPage > 1) {
      binderState.currentPage--;
      renderBinderMap();
    }
  });
  $('#btn-binder-next-page')?.addEventListener('click', () => {
    const b = getActiveBinder();
    if (b && binderState.currentPage < (b.pages || 10)) {
      binderState.currentPage++;
      renderBinderMap();
    }
  });
  $('#btn-binder-add-page')?.addEventListener('click', async () => {
    const b = getActiveBinder();
    if (!b) return;
    b.pages = (b.pages || 10) + 1;
    binderState.currentPage = b.pages;
    await saveBinderConfigs(binderState.binders);
    showToast(`Added Page ${b.pages} to ${b.name}.`);
  });
  $('#btn-binder-delete')?.addEventListener('click', async () => {
    const b = getActiveBinder();
    if (!b) return;
    if (!confirm(`Remove binder "${b.name}" layout? (Your cards will NOT be deleted.)`)) return;
    const next = binderState.binders.filter((x) => x.name !== b.name);
    binderState.activeBinderName = next[0]?.name || '';
    await saveBinderConfigs(next);
    showToast(`Removed binder layout "${b.name}".`);
  });
  $('#binder-create-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#binder-new-name').value.trim();
    if (!name) return;
    const layout = $('#binder-new-layout').value;
    const pages = Math.max(1, Number.parseInt($('#binder-new-pages').value, 10) || 10);
    if (binderState.binders.some((b) => b.name.toLowerCase() === name.toLowerCase())) {
      showToast(`Binder "${name}" already exists.`);
      return;
    }
    const next = [...binderState.binders, { id: `binder-${Date.now().toString(36)}`, name, layout, pages, placeholders: {} }];
    binderState.activeBinderName = name;
    binderState.currentPage = 1;
    $('#binder-new-name').value = '';
    await saveBinderConfigs(next);
    showToast(`Created ${layout} binder "${name}"!`);
  });

  $('#binder-card-search')?.addEventListener('input', renderBinderUnassignedList);

  $('#binder-unassigned-list')?.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-select-place-card]');
    if (!pick) return;
    const id = Number(pick.dataset.selectPlaceCard);
    binderState.selectedCardIdToPlace = binderState.selectedCardIdToPlace === id ? null : id;
    renderBinderMap();
  });

  // Drag-and-drop into binder pockets
  let draggedCardId = null;
  document.addEventListener('dragstart', (e) => {
    const item = e.target.closest('[data-drawer-card], [data-pocket-card]');
    if (!item) return;
    draggedCardId = Number(item.dataset.drawerCard || item.dataset.pocketCard);
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(draggedCardId));
    }
  });
  $('#binder-page-stage')?.addEventListener('dragover', (e) => {
    const pocket = e.target.closest('[data-pocket-slot]');
    if (!pocket) return;
    e.preventDefault();
    pocket.classList.add('is-dragover');
  });
  $('#binder-page-stage')?.addEventListener('dragleave', (e) => {
    const pocket = e.target.closest('[data-pocket-slot]');
    if (pocket) pocket.classList.remove('is-dragover');
  });
  $('#binder-page-stage')?.addEventListener('drop', async (e) => {
    const pocket = e.target.closest('[data-pocket-slot]');
    if (!pocket) return;
    e.preventDefault();
    pocket.classList.remove('is-dragover');
    const cardId = draggedCardId || Number(e.dataTransfer?.getData('text/plain'));
    draggedCardId = null;
    const b = getActiveBinder();
    if (!b || !cardId) return;
    const slot = Number(pocket.dataset.pocketSlot);
    await api(`/api/cards/${cardId}/binder-slot`, {
      method: 'POST',
      body: { binder_name: b.name, binder_page: binderState.currentPage, binder_slot: slot, swap: true }
    });
    binderState.selectedCardIdToPlace = null;
    await loadBindersView();
    showToast(`Placed card in ${b.name} · Pg ${binderState.currentPage}, Slot ${slot}.`);
  });

  $('#binder-page-stage')?.addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-pocket-edit]');
    if (editBtn) {
      openEditDialog(Number(editBtn.dataset.pocketEdit));
      return;
    }
    const remBtn = e.target.closest('[data-pocket-remove]');
    if (remBtn) {
      await api(`/api/cards/${Number(remBtn.dataset.pocketRemove)}/binder-slot`, {
        method: 'POST',
        body: { binder_name: '', binder_page: null, binder_slot: null }
      });
      await loadBindersView();
      showToast('Removed card from binder pocket.');
      return;
    }
    const phBtn = e.target.closest('[data-pocket-placeholder]');
    if (phBtn) {
      const b = getActiveBinder();
      if (!b) return;
      const slot = Number(phBtn.dataset.pocketPlaceholder);
      const key = `${binderState.currentPage}-${slot}`;
      const existing = b.placeholders?.[key] || '';
      const note = prompt(`Placeholder note for ${b.name} Pg ${binderState.currentPage} Slot ${slot} (leave blank to clear):`, existing);
      if (note === null) return;
      b.placeholders = { ...(b.placeholders || {}) };
      if (note.trim()) b.placeholders[key] = note.trim();
      else delete b.placeholders[key];
      await saveBinderConfigs(binderState.binders);
      return;
    }
    const placeBtn = e.target.closest('[data-pocket-place]');
    const emptyPocket = !placeBtn && binderState.selectedCardIdToPlace ? e.target.closest('.binder-pocket.is-empty') : null;
    const targetSlot = placeBtn ? Number(placeBtn.dataset.pocketPlace) : emptyPocket ? Number(emptyPocket.dataset.pocketSlot) : null;
    if (targetSlot && binderState.selectedCardIdToPlace) {
      const b = getActiveBinder();
      if (!b) return;
      await api(`/api/cards/${binderState.selectedCardIdToPlace}/binder-slot`, {
        method: 'POST',
        body: { binder_name: b.name, binder_page: binderState.currentPage, binder_slot: targetSlot, swap: true }
      });
      binderState.selectedCardIdToPlace = null;
      await loadBindersView();
      showToast(`Placed in ${b.name} · Pg ${binderState.currentPage}, Slot ${targetSlot}!`);
    }
  });

  $('#btn-print-box-labels')?.addEventListener('click', () => {
    document.body.classList.add('printing-box-labels');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-box-labels'), 500);
  });

  $('#box-labels-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-jump-box]');
    if (!btn) return;
    state.location = btn.dataset.jumpBox;
    const sel = $('#filter-location');
    if (sel) sel.value = state.location;
    switchTab('inventory');
  });

  // =========================================================================
  // 3. TRADE / SALE SESSION BUILDER (with Photo Collage PNG & Atomic Deduct)
  // =========================================================================
  const tradeState = {
    sessions: [],
    activeId: null,
    draftItems: [],
    eligibleCards: []
  };

  async function openTradeBuilder() {
    const [{ sessions }, tradeCards] = await Promise.all([
      api('/api/trades'),
      api('/api/cards?limit=1500')
    ]);
    tradeState.sessions = sessions || [];
    // Sort trade/dupe cards to the top of picker
    tradeState.eligibleCards = (tradeCards.items || []).sort((a, b) => {
      const aScore = (a.qty > 1 ? 2 : 0) + (a.for_trade ? 1 : 0);
      const bScore = (b.qty > 1 ? 2 : 0) + (b.for_trade ? 1 : 0);
      return bScore - aScore || a.player.localeCompare(b.player);
    });

    const pickSel = $('#tr-pick-card');
    pickSel.innerHTML = tradeState.eligibleCards
      .map((c) => {
        const extra = c.qty > 1 ? ` [+${c.qty - 1} dupe]` : c.for_trade ? ' [FT]' : '';
        return `<option value="${c.id}">${escapeHtml([c.card_number ? '#' + c.card_number : '', c.player, c.season, c.set_name, c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' '))} (×${c.qty}${extra})</option>`;
      })
      .join('');

    if (tradeState.sessions.length && !tradeState.activeId) {
      selectTradeSession(tradeState.sessions[0].id);
    } else if (tradeState.activeId) {
      selectTradeSession(tradeState.activeId);
    } else {
      startNewTradeSession();
    }
    renderTradeSessionsList();
    $('#trade-dialog').showModal();
  }

  function startNewTradeSession() {
    tradeState.activeId = null;
    tradeState.draftItems = [];
    $('#tr-name').value = `Trade Lot — ${new Date().toISOString().slice(0, 10)}`;
    $('#tr-partner').value = '';
    $('#tr-notes').value = '';
    renderTradeItemsList();
    renderTradeSessionsList();
  }

  function selectTradeSession(id) {
    const s = tradeState.sessions.find((x) => x.id === id);
    if (!s) return startNewTradeSession();
    tradeState.activeId = s.id;
    tradeState.draftItems = (s.items || []).map((it) => ({ card_id: it.card_id, qty: it.qty, card: it.card }));
    $('#tr-name').value = s.name || '';
    $('#tr-partner').value = s.partner || '';
    $('#tr-notes').value = s.notes || '';
    renderTradeItemsList();
    renderTradeSessionsList();
  }

  function renderTradeSessionsList() {
    const list = $('#trade-sessions-list');
    if (!tradeState.sessions.length) {
      list.innerHTML = '<p class="muted" style="font-size:0.8rem;">No saved lots yet.</p>';
      return;
    }
    list.innerHTML = tradeState.sessions
      .map(
        (s) => `
        <button type="button" class="trade-session-btn${s.id === tradeState.activeId ? ' is-active' : ''}" data-tr-select="${s.id}">
          <strong>${escapeHtml(s.name)}</strong>
          <span class="muted">${escapeHtml(s.partner || 'No partner')} · ${(s.items || []).length} cards</span>
          <span class="badge ${s.status === 'Completed' ? 'badge-pc' : 'badge-dupe'}">${escapeHtml(s.status)}</span>
        </button>
      `
      )
      .join('');
  }

  function renderTradeItemsList() {
    const list = $('#tr-items-list');
    if (!tradeState.draftItems.length) {
      list.innerHTML = '<p class="muted" style="font-size:0.82rem;margin:0.5rem 0;">Add cards from your dupes or inventory above to build this trade/sale lot.</p>';
      return;
    }
    list.innerHTML = tradeState.draftItems
      .map((it, idx) => {
        const c = it.card || tradeState.eligibleCards.find((x) => x.id === it.card_id);
        const label = c
          ? [c.card_number ? `#${c.card_number}` : '', c.player, c.season, c.set_name, c.variant !== 'Base' ? `(${c.variant})` : ''].filter(Boolean).join(' ')
          : `Card #${it.card_id}`;
        const val = c?.est_value ? formatMoney(c.est_value * it.qty) : '';
        return `
          <div class="tr-item-row">
            <span><strong>×${it.qty}</strong> ${escapeHtml(label)} ${val ? `<span class="muted">(${val})</span>` : ''}</span>
            <button type="button" class="btn btn-ghost btn-xs" data-tr-rem="${idx}">Remove</button>
          </div>
        `;
      })
      .join('');
  }

  async function saveCurrentTradeSession() {
    const payload = {
      id: tradeState.activeId || undefined,
      name: $('#tr-name').value.trim() || 'Trade Lot',
      partner: $('#tr-partner').value.trim(),
      notes: $('#tr-notes').value.trim(),
      items: tradeState.draftItems.map((it) => ({ card_id: it.card_id, qty: it.qty }))
    };
    const { session } = await api('/api/trades', { method: 'POST', body: payload });
    const { sessions } = await api('/api/trades');
    tradeState.sessions = sessions || [];
    selectTradeSession(session.id);
    return session;
  }

  $('#btn-open-trade-builder')?.addEventListener('click', openTradeBuilder);
  $('#btn-trade-new')?.addEventListener('click', startNewTradeSession);
  $('#trade-sessions-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tr-select]');
    if (btn) selectTradeSession(Number(btn.dataset.trSelect));
  });
  $('#btn-tr-add-item')?.addEventListener('click', () => {
    const cardId = Number($('#tr-pick-card').value);
    const qty = Math.max(1, Number.parseInt($('#tr-pick-qty').value, 10) || 1);
    if (!cardId) return;
    const card = tradeState.eligibleCards.find((c) => c.id === cardId) || null;
    const existing = tradeState.draftItems.find((x) => x.card_id === cardId);
    if (existing) existing.qty += qty;
    else tradeState.draftItems.push({ card_id: cardId, qty, card });
    renderTradeItemsList();
  });
  $('#tr-items-list')?.addEventListener('click', (e) => {
    const rem = e.target.closest('[data-tr-rem]');
    if (!rem) return;
    tradeState.draftItems.splice(Number(rem.dataset.trRem), 1);
    renderTradeItemsList();
  });
  $('#btn-tr-save')?.addEventListener('click', async () => {
    await saveCurrentTradeSession();
    showToast('Saved trade session.');
  });
  $('#btn-tr-copy-post')?.addEventListener('click', async () => {
    if (!tradeState.draftItems.length) {
      showToast('Add at least one card to the lot first.');
      return;
    }
    const title = $('#tr-name').value.trim() || 'Hockey Cards FT/FS';
    const lines = [`**${title}**`, ''];
    for (const it of tradeState.draftItems) {
      const c = it.card || tradeState.eligibleCards.find((x) => x.id === it.card_id);
      if (!c) continue;
      const bits = [
        c.season,
        c.set_name,
        c.card_number ? `#${c.card_number}` : '',
        c.player,
        c.team ? `(${c.team})` : '',
        c.variant && c.variant !== 'Base' ? `[${c.variant}]` : '',
        c.serial_number ? `[${c.serial_number}]` : '',
        c.patch_type ? `[${c.patch_type}]` : '',
        `×${it.qty}`,
        c.est_value ? `— $${c.est_value}` : ''
      ].filter(Boolean);
      lines.push(`- ${bits.join(' ')}`);
    }
    if ($('#tr-notes').value.trim()) lines.push('', `_${$('#tr-notes').value.trim()}_`);
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast('Copied formatted Reddit/Discord trade post!');
  });
  $('#btn-tr-collage')?.addEventListener('click', async () => {
    if (!tradeState.draftItems.length) {
      showToast('Add at least one card to generate a collage.');
      return;
    }
    const items = tradeState.draftItems.map((it) => ({
      qty: it.qty,
      card: it.card || tradeState.eligibleCards.find((x) => x.id === it.card_id)
    }));
    const blob = await generateTradeCollageBlob({
      title: $('#tr-name').value.trim() || 'RinkBox Trade Lot',
      partner: $('#tr-partner').value.trim(),
      items
    });
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${($('#tr-name').value.trim() || 'rinkbox-trade').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Downloaded Photo Collage PNG!');
  });
  $('#btn-tr-complete')?.addEventListener('click', async () => {
    if (!tradeState.draftItems.length) {
      showToast('Add cards to this lot first.');
      return;
    }
    const session = await saveCurrentTradeSession();
    if (!confirm(`Complete "${session.name}" and deduct these quantities from your inventory?`)) return;
    try {
      const res = await api(`/api/trades/${session.id}/complete`, { method: 'POST' });
      const { sessions } = await api('/api/trades');
      tradeState.sessions = sessions || [];
      selectTradeSession(session.id);
      await refreshAll();
      showToast(`Trade completed! Updated ${res.updatedCards}, cleared ${res.deletedCards} cards.`);
    } catch (err) {
      showToast(err.message);
    }
  });
  $('#btn-tr-delete')?.addEventListener('click', async () => {
    if (!tradeState.activeId) return startNewTradeSession();
    if (!confirm('Delete this saved trade lot? (Does not affect card quantities.)')) return;
    await api(`/api/trades/${tradeState.activeId}`, { method: 'DELETE' });
    const { sessions } = await api('/api/trades');
    tradeState.sessions = sessions || [];
    tradeState.activeId = null;
    if (tradeState.sessions.length) selectTradeSession(tradeState.sessions[0].id);
    else startNewTradeSession();
    showToast('Deleted trade lot.');
  });

  // =========================================================================
  // 4. SIDE-BY-SIDE CARD INSPECTOR ("SPOT THE DIFFERENCE")
  // =========================================================================
  const inspState = {
    cards: [],
    idA: null,
    idB: null,
    side: 'front',
    zoomed: false
  };

  async function openInspector(preA = null, preB = null) {
    const data = await api('/api/cards?limit=1500');
    inspState.cards = data.items || [];
    if (inspState.cards.length < 2) {
      showToast('Add at least 2 cards to compare side-by-side!');
      return;
    }
    inspState.idA = preA || inspState.cards[0].id;
    // Smartly pick a second card by the same player if available!
    const cardA = inspState.cards.find((c) => c.id === inspState.idA) || inspState.cards[0];
    const samePlayerOther = inspState.cards.find((c) => c.id !== cardA.id && c.player === cardA.player);
    inspState.idB = preB || samePlayerOther?.id || inspState.cards.find((c) => c.id !== cardA.id)?.id;
    inspState.side = 'front';
    inspState.zoomed = false;

    const opts = inspState.cards
      .map((c) => `<option value="${c.id}">${escapeHtml([c.player, c.season, c.set_name, c.card_number ? '#' + c.card_number : '', c.variant !== 'Base' ? `(${c.variant})` : '', c.distinct_reason ? `≠ ${c.distinct_reason}` : ''].filter(Boolean).join(' · '))}</option>`)
      .join('');
    $('#insp-select-a').innerHTML = opts;
    $('#insp-select-b').innerHTML = opts;
    $('#insp-select-a').value = String(inspState.idA);
    $('#insp-select-b').value = String(inspState.idB);

    renderInspector();
    $('#inspector-dialog').showModal();
  }

  function renderInspector() {
    const stage = $('#inspector-stage');
    const a = inspState.cards.find((c) => c.id === Number(inspState.idA));
    const b = inspState.cards.find((c) => c.id === Number(inspState.idB));
    if (!a || !b) return;

    const photoCard = (c, slotLabel) => {
      const file = inspState.side === 'back' ? c.photo_back : c.photo_front;
      return `
        <div class="insp-photo-pane">
          <div class="insp-pane-head">
            <span class="badge badge-neutral">${slotLabel}</span>
            <strong>${escapeHtml(c.player)}</strong>
            <span class="muted">${escapeHtml([c.season, c.set_name, c.card_number ? '#' + c.card_number : ''].filter(Boolean).join(' · '))}</span>
          </div>
          <div class="insp-photo-box${inspState.zoomed ? ' is-zoomed' : ''}">
            ${
              file
                ? `<img src="/photos/${encodeURIComponent(file)}" alt="${escapeHtml(c.player)} ${inspState.side}">`
                : `<div class="card-photo-placeholder"><strong>No ${inspState.side} photo</strong><span>Use Quick-Snap to capture</span></div>`
            }
          </div>
        </div>
      `;
    };

    const specs = [
      ['Season / Set', [a.season, a.set_name, a.subset].filter(Boolean).join(' · '), [b.season, b.set_name, b.subset].filter(Boolean).join(' · ')],
      ['Card # / Format', `${a.card_number ? '#' + a.card_number : '—'} (${a.card_format})`, `${b.card_number ? '#' + b.card_number : '—'} (${b.card_format})`],
      ['Variant / Serial', [a.variant, a.serial_number].filter(Boolean).join(' · '), [b.variant, b.serial_number].filter(Boolean).join(' · ')],
      ['Stock / Finish / pt', [a.material, a.finish || 'Matte', `${a.thickness_pt}pt`].join(' · '), [b.material, b.finish || 'Matte', `${b.thickness_pt}pt`].join(' · ')],
      ['Patch / Sig Var.', [a.patch_type, a.sig_variation].filter(Boolean).join(' · ') || '—', [b.patch_type, b.sig_variation].filter(Boolean).join(' · ') || '—'],
      ['Condition / Flaws', [a.condition, ...(a.flaws || [])].join(' · '), [b.condition, ...(b.flaws || [])].join(' · ')],
      ['Protection / Box', [a.protection, a.location || 'Unassigned'].join(' · '), [b.protection, b.location || 'Unassigned'].join(' · ')],
      ['Not-a-Dupe Note', a.distinct_reason || '—', b.distinct_reason || '—'],
      ['Notes', a.notes || '—', b.notes || '—']
    ];

    const diffRows = specs
      .map(([label, va, vb]) => {
        const isDiff = va !== vb;
        return `
          <tr class="${isDiff ? 'is-diff' : ''}">
            <th>${escapeHtml(label)}${isDiff ? ' <span class="badge badge-distinct">DIFF</span>' : ''}</th>
            <td>${escapeHtml(va)}</td>
            <td>${escapeHtml(vb)}</td>
          </tr>
        `;
      })
      .join('');

    stage.innerHTML = `
      <div class="insp-photos-grid">
        ${photoCard(a, 'Card A')}
        ${photoCard(b, 'Card B')}
      </div>
      <table class="insp-diff-table">
        <thead><tr><th>Spec</th><th>Card A</th><th>Card B</th></tr></thead>
        <tbody>${diffRows}</tbody>
      </table>
    `;
  }

  $('#btn-open-inspector')?.addEventListener('click', () => openInspector());
  $('#btn-ed-compare')?.addEventListener('click', () => {
    const id = Number($('#ed-id').value);
    $('#edit-dialog').close();
    openInspector(id);
  });
  $('#insp-select-a')?.addEventListener('change', (e) => {
    inspState.idA = Number(e.target.value);
    renderInspector();
  });
  $('#insp-select-b')?.addEventListener('change', (e) => {
    inspState.idB = Number(e.target.value);
    renderInspector();
  });
  $('#btn-insp-flip')?.addEventListener('click', () => {
    inspState.side = inspState.side === 'front' ? 'back' : 'front';
    renderInspector();
  });
  $('#btn-insp-zoom')?.addEventListener('click', (e) => {
    inspState.zoomed = !inspState.zoomed;
    e.currentTarget.setAttribute('aria-pressed', String(inspState.zoomed));
    renderInspector();
  });
  $('#btn-insp-swap')?.addEventListener('click', () => {
    [inspState.idA, inspState.idB] = [inspState.idB, inspState.idA];
    $('#insp-select-a').value = String(inspState.idA);
    $('#insp-select-b').value = String(inspState.idB);
    renderInspector();
  });

  // =========================================================================
  // 5. PHONE / CAMERA QUICK-SNAP & CROP QUEUE
  // =========================================================================
  const qsState = {
    cards: [],
    img: null,
    rotation: 0,
    autoCrop: true
  };

  async function openQuickSnap(preCardId = null, side = 'front') {
    const data = await api('/api/cards?limit=1500');
    qsState.cards = data.items || [];
    if (!qsState.cards.length) {
      showToast('Add a card first before snapping photos.');
      return;
    }
    const sel = $('#qs-card-select');
    sel.innerHTML = qsState.cards
      .map((c) => {
        const mark = c.photo_front && c.photo_back ? '✓✓' : c.photo_front ? '✓F' : '○';
        return `<option value="${c.id}">[${mark}] ${escapeHtml([c.card_number ? '#' + c.card_number : '', c.player, c.season, c.set_name].filter(Boolean).join(' · '))}</option>`;
      })
      .join('');
    if (preCardId) sel.value = String(preCardId);
    else {
      const firstMissing = qsState.cards.find((c) => !c.photo_front);
      if (firstMissing) sel.value = String(firstMissing.id);
    }
    $('#qs-side-select').value = side;
    qsState.img = null;
    qsState.rotation = 0;
    $('#qs-empty-hint').hidden = false;
    $('#btn-qs-save').disabled = true;
    $('#btn-qs-save-next').disabled = true;
    $('#qs-status').textContent = '';
    const canvas = $('#qs-canvas');
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    $('#quicksnap-dialog').showModal();
  }

  function redrawQuickSnap() {
    if (!qsState.img) return;
    renderSnapPreview($('#qs-canvas'), qsState.img, {
      rotation: qsState.rotation,
      autoCrop: $('#qs-autocrop').checked
    });
    $('#qs-empty-hint').hidden = true;
    $('#btn-qs-save').disabled = false;
    $('#btn-qs-save-next').disabled = false;
  }

  async function saveQuickSnap(advance = false) {
    if (!qsState.img) return;
    const cardId = Number($('#qs-card-select').value);
    const side = $('#qs-side-select').value;
    const dataUrl = exportCanvasDataUrl($('#qs-canvas'), 0.88);
    await api(`/api/cards/${cardId}/photo`, { method: 'POST', body: { side, dataUrl } });
    await refreshAll();
    const target = qsState.cards.find((c) => c.id === cardId);
    if (target) {
      if (side === 'back') target.photo_back = 'saved';
      else target.photo_front = 'saved';
    }
    $('#qs-status').textContent = `Saved ${side} photo!`;
    showToast(`Saved cropped ${side} photo locally!`);

    if (advance) {
      qsState.img = null;
      qsState.rotation = 0;
      $('#btn-qs-save').disabled = true;
      $('#btn-qs-save-next').disabled = true;
      $('#qs-empty-hint').hidden = false;
      if (side === 'front') {
        $('#qs-side-select').value = 'back';
      } else {
        $('#qs-side-select').value = 'front';
        const idx = qsState.cards.findIndex((c) => c.id === cardId);
        const nextCard = qsState.cards[idx + 1] || qsState.cards.find((c) => !c.photo_front);
        if (nextCard) $('#qs-card-select').value = String(nextCard.id);
      }
    }
  }

  $('#btn-open-quicksnap')?.addEventListener('click', () => openQuickSnap());
  $('#btn-ed-quicksnap')?.addEventListener('click', () => {
    const id = Number($('#ed-id').value);
    $('#edit-dialog').close();
    openQuickSnap(id, 'front');
  });
  $('#qs-file-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        qsState.img = img;
        qsState.rotation = 0;
        redrawQuickSnap();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  $('#btn-qs-rot-left')?.addEventListener('click', () => {
    qsState.rotation = (qsState.rotation - 90 + 360) % 360;
    redrawQuickSnap();
  });
  $('#btn-qs-rot-right')?.addEventListener('click', () => {
    qsState.rotation = (qsState.rotation + 90) % 360;
    redrawQuickSnap();
  });
  $('#qs-autocrop')?.addEventListener('change', redrawQuickSnap);
  $('#btn-qs-save')?.addEventListener('click', () => saveQuickSnap(false));
  $('#btn-qs-save-next')?.addEventListener('click', () => saveQuickSnap(true));
  $('#btn-qs-next-missing')?.addEventListener('click', () => {
    const curId = Number($('#qs-card-select').value);
    const next = qsState.cards.find((c) => c.id !== curId && !c.photo_front) || qsState.cards.find((c) => !c.photo_front);
    if (next) {
      $('#qs-card-select').value = String(next.id);
      $('#qs-side-select').value = 'front';
      showToast(`Jumped to ${next.player}`);
    } else {
      showToast('Every card already has a front photo!');
    }
  });

  // =========================================================================
  // 6. COLLECTION WRAPPED STATS & BINDER ROULETTE
  // =========================================================================
  let lastRouletteId = null;

  async function spinRoulette() {
    const pool = $('#roulette-pool')?.value || 'all';
    const { card } = await api(`/api/cards/random?pool=${encodeURIComponent(pool)}&excludeId=${lastRouletteId || ''}`);
    const box = $('#roulette-result');
    if (!card) {
      box.innerHTML = '<p class="muted">No owned cards match this roulette pool yet!</p>';
      return;
    }
    lastRouletteId = card.id;
    const thumb = card.photo_front
      ? `<img src="/photos/${encodeURIComponent(card.photo_front)}" alt="${escapeHtml(card.player)}" class="roulette-photo">`
      : `<div class="roulette-photo-placeholder"><strong>${card.card_number ? '#' + escapeHtml(card.card_number) : '★'}</strong><span>${escapeHtml(card.team || card.season || '')}</span></div>`;
    box.innerHTML = `
      <div class="roulette-spotlight">
        ${thumb}
        <div class="roulette-info">
          <div class="roulette-title">${escapeHtml(card.player)} ${card.team ? `<span class="team-code">${escapeHtml(card.team)}</span>` : ''}</div>
          <div class="muted">${escapeHtml([card.season, card.set_name, card.subset, card.card_number ? '#' + card.card_number : ''].filter(Boolean).join(' · '))}</div>
          <div class="tag-row" style="margin-top:0.35rem;">
            <span class="pt-pill">${card.thickness_pt}pt</span>
            <span class="badge badge-neutral">${escapeHtml(card.material)}</span>
            ${card.variant && card.variant !== 'Base' ? `<span class="badge badge-hit">${escapeHtml(card.variant)}</span>` : ''}
            ${card.is_fav ? '<span class="badge badge-fav">♥ Fav</span>' : ''}
            ${card.is_sentimental ? '<span class="badge badge-sent">✦ Sentimental</span>' : ''}
            ${card.is_blah ? '<span class="badge badge-blah">~ Blah</span>' : ''}
            <span class="badge badge-neutral">${escapeHtml(card.protection)}</span>
            ${card.location ? `<span class="badge badge-neutral">Box: ${escapeHtml(card.location)}</span>` : ''}
          </div>
          ${card.notes ? `<p class="muted" style="margin:0.4rem 0 0;font-size:0.82rem;">"${escapeHtml(card.notes)}"</p>` : ''}
          <div style="margin-top:0.5rem;">
            <button type="button" class="btn btn-secondary btn-sm" data-roulette-edit="${card.id}">Open Card</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderBarChart(title, items) {
    if (!items || !items.length) return `<div class="wrapped-box"><h4>${escapeHtml(title)}</h4><p class="muted">No data yet</p></div>`;
    const max = Math.max(1, ...items.map((x) => x.count));
    return `
      <div class="wrapped-box">
        <h4>${escapeHtml(title)}</h4>
        <div class="wrapped-bars">
          ${items
            .map(
              (x) => `
            <div class="wrapped-bar-row">
              <span class="wrapped-bar-label" title="${escapeHtml(x.label)}">${escapeHtml(x.label)}</span>
              <div class="wrapped-bar-track"><div class="wrapped-bar-fill" style="width:${Math.max(4, Math.round((x.count / max) * 100))}%"></div></div>
              <span class="wrapped-bar-val">${x.count}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  async function openWrapped(autoSpin = false) {
    const data = await api('/api/stats/wrapped');
    const t = data.totals;
    const body = $('#wrapped-stats-body');

    const financeCard = uiPrefsRef().financeMode
      ? `
        <div class="wrapped-box">
          <h4>Finance Summary</h4>
          <div class="wrapped-kpi-grid">
            <div><span class="muted">Total Paid</span><strong>${formatMoney(data.finance.total_paid)}</strong></div>
            <div><span class="muted">Total Est. Value</span><strong>${formatMoney(data.finance.total_est)}</strong></div>
            <div><span class="muted">Net Delta</span><strong>${data.finance.net_delta >= 0 ? '+' : ''}${formatMoney(data.finance.net_delta)}</strong></div>
          </div>
        </div>
      `
      : '';

    const hallOfShame = data.most_duped.length
      ? `
        <div class="wrapped-box">
          <h4>Most Duped Hall of Shame</h4>
          <div class="wrapped-shame-list">
            ${data.most_duped
              .map(
                (c) => `
              <div class="wrapped-shame-row">
                <span><strong>${escapeHtml(c.player)}</strong> · ${escapeHtml([c.season, c.set_name, c.card_number ? '#' + c.card_number : ''].filter(Boolean).join(' '))}</span>
                <span class="badge badge-dupe">×${c.qty} (+${c.extras})</span>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `
      : '';

    body.innerHTML = `
      <div class="wrapped-hero-strip">
        <div class="wrapped-kpi"><span>Owned Cards</span><strong>${t.physical_owned.toLocaleString()}</strong><small>${t.unique_owned.toLocaleString()} unique</small></div>
        <div class="wrapped-kpi"><span>Extra Dupes</span><strong>${t.extra_dupes.toLocaleString()}</strong><small>Ready to trade</small></div>
        <div class="wrapped-kpi"><span>Hits &amp; Plates</span><strong>${(t.autos + t.mems + t.plates).toLocaleString()}</strong><small>${t.autos} Auto · ${t.mems} Mem · ${t.plates} Plate</small></div>
        <div class="wrapped-kpi"><span>Evil Chrome / Allure</span><strong>${t.evil_allure_chrome.toLocaleString()}</strong><small>Curly sleeve-haters</small></div>
        <div class="wrapped-kpi"><span>Vibes</span><strong>♥ ${t.favs}</strong><small>✦ ${t.sentimental} Sent. · ~ ${t.blah} Blah</small></div>
        <div class="wrapped-kpi"><span>Mail &amp; Grade Prep</span><strong>✉ ${t.incoming}</strong><small>☆ ${t.want} Want · ⬡ ${t.grade_candidates} Grade</small></div>
      </div>
      ${financeCard}
      <div class="wrapped-charts-grid">
        ${renderBarChart('Top 10 Players', data.top_players)}
        ${renderBarChart('NHL Team Breakdown', data.top_teams)}
        ${renderBarChart('Card Stock / Material', data.materials)}
        ${renderBarChart('Thickness (pt) Distribution', data.thickness_pt)}
      </div>
      ${hallOfShame}
    `;

    $('#wrapped-dialog').showModal();
    if (autoSpin || !$('#roulette-result').innerHTML.trim()) {
      await spinRoulette();
    }
  }

  $('#btn-open-wrapped')?.addEventListener('click', () => openWrapped(false));
  $('#btn-roulette-spin')?.addEventListener('click', spinRoulette);
  $('#roulette-result')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-roulette-edit]');
    if (btn) {
      $('#wrapped-dialog').close();
      openEditDialog(Number(btn.dataset.rouletteEdit));
    }
  });

  // =========================================================================
  // 7. CTRL+K COMMAND PALETTE & SPEED HUD
  // =========================================================================
  let cmdkItems = [];
  let cmdkIndex = 0;

  function buildCmdKCatalog() {
    const items = [
      { kind: 'Action', label: 'Log New Card (Quick Stack Entry)', hint: 'N', run: () => { $('#intake-body').hidden = false; $('#in-number').focus(); } },
      { kind: 'View', label: 'View: Incoming Mail Tracker', hint: '✉', run: () => { switchTab('inventory'); state.viewFilter = 'incoming'; loadCards(); } },
      { kind: 'View', label: 'View: Want List', hint: '☆', run: () => { switchTab('inventory'); state.viewFilter = 'want'; loadCards(); } },
      { kind: 'View', label: 'View: Grade Prep Queue', hint: '⬡', run: () => { switchTab('inventory'); state.viewFilter = 'grade_candidates'; loadCards(); } },
      { kind: 'Tab', label: 'Open Binders & Printable Box Labels', hint: '3×3', run: () => switchTab('binders') },
      { kind: 'Tab', label: 'Open PC, Rainbows & Supplies', hint: '★', run: () => switchTab('pc') },
      { kind: 'Tab', label: 'Open Sets & Checklists', hint: 'Sets', run: () => switchTab('sets') },
      { kind: 'Tab', label: 'Open Dupes & Trade', hint: 'Dupes', run: () => switchTab('dupes') },
      { kind: 'Tool', label: 'Trade / Sale Session Builder & Collage', hint: 'Lot', run: () => openTradeBuilder() },
      { kind: 'Tool', label: 'Spot the Difference (Compare 2 Cards)', hint: 'A vs B', run: () => openInspector() },
      { kind: 'Tool', label: 'Quick-Snap Camera & Photo Cropper', hint: 'Cam', run: () => openQuickSnap() },
      { kind: 'Tool', label: 'Collection Wrapped Stats & Binder Roulette', hint: 'R', run: () => openWrapped(true) },
      { kind: 'Tool', label: 'Open pt Thickness Gauge Visualizer', hint: 'pt', run: () => $('#btn-open-pt-gauge')?.click() },
      { kind: 'Tool', label: 'Open Field Values Manager', hint: 'Types', run: () => $('#btn-open-fields')?.click() },
      { kind: 'Tool', label: 'Open Defaults & Auto-Protection Rules', hint: 'Rules', run: () => $('#btn-open-rules')?.click() },
      { kind: 'Tool', label: 'Open Themes, Style Systems & Token Forge', hint: 'Theme', run: () => $('#btn-open-tools')?.click() }
    ];

    const facets = state.summary?.facets || {};
    for (const p of (facets.players || []).slice(0, 60)) {
      items.push({
        kind: 'Player',
        label: p.player,
        hint: p.team || 'Filter',
        run: () => {
          state.q = p.player;
          $('#filter-q').value = p.player;
          switchTab('inventory');
        }
      });
    }
    for (const loc of facets.locations || []) {
      items.push({
        kind: 'Box',
        label: loc,
        hint: 'Filter Box',
        run: () => {
          state.location = loc;
          if ($('#filter-location')) $('#filter-location').value = loc;
          switchTab('inventory');
        }
      });
    }
    for (const setName of facets.sets || []) {
      items.push({
        kind: 'Set',
        label: setName,
        hint: 'Filter Set',
        run: () => {
          state.set_name = setName;
          if ($('#filter-set')) $('#filter-set').value = setName;
          switchTab('inventory');
        }
      });
    }
    return items;
  }

  function renderCmdKResults() {
    const q = ($('#cmdk-input')?.value || '').trim().toLowerCase();
    const all = buildCmdKCatalog();
    cmdkItems = q
      ? all.filter((it) => `${it.kind} ${it.label} ${it.hint}`.toLowerCase().includes(q)).slice(0, 14)
      : all.slice(0, 12);
    cmdkIndex = Math.max(0, Math.min(cmdkIndex, Math.max(0, cmdkItems.length - 1)));

    const box = $('#cmdk-results');
    if (!cmdkItems.length) {
      box.innerHTML = `<div class="muted" style="padding:1rem;text-align:center;">No matches for "${escapeHtml(q)}"</div>`;
      return;
    }
    box.innerHTML = cmdkItems
      .map(
        (it, idx) => `
        <button type="button" class="cmdk-row${idx === cmdkIndex ? ' is-active' : ''}" data-cmdk-idx="${idx}" role="option" aria-selected="${idx === cmdkIndex}">
          <span class="badge badge-neutral">${escapeHtml(it.kind)}</span>
          <span class="cmdk-label">${escapeHtml(it.label)}</span>
          <span class="muted">${escapeHtml(it.hint)}</span>
        </button>
      `
      )
      .join('');
  }

  function openCmdK() {
    $('#cmdk-input').value = '';
    cmdkIndex = 0;
    renderCmdKResults();
    $('#cmdk-dialog').showModal();
    $('#cmdk-input').focus();
  }

  function executeCmdK(idx) {
    const item = cmdkItems[idx];
    if (!item) return;
    $('#cmdk-dialog').close();
    item.run();
  }

  $('#btn-open-cmdk')?.addEventListener('click', openCmdK);
  $('#cmdk-input')?.addEventListener('input', () => {
    cmdkIndex = 0;
    renderCmdKResults();
  });
  $('#cmdk-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cmdkIndex = (cmdkIndex + 1) % Math.max(1, cmdkItems.length);
      renderCmdKResults();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cmdkIndex = (cmdkIndex - 1 + Math.max(1, cmdkItems.length)) % Math.max(1, cmdkItems.length);
      renderCmdKResults();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeCmdK(cmdkIndex);
    }
  });
  $('#cmdk-results')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-cmdk-idx]');
    if (row) executeCmdK(Number(row.dataset.cmdkIdx));
  });

  // Global keyboard shortcuts (Ctrl+K / Cmd+K for Command Palette, R for Binder Roulette)
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if ($('#cmdk-dialog').open) $('#cmdk-dialog').close();
      else openCmdK();
      return;
    }
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.toLowerCase() === 'r' && !$$('dialog[open]').length) {
      e.preventDefault();
      openWrapped(true);
    }
  });

  initRainbowPresetSelect();

  return {
    loadRainbowsView,
    loadBindersView,
    openTradeBuilder,
    openInspector,
    openQuickSnap,
    openWrapped,
    openCmdK
  };
}
