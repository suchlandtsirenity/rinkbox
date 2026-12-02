// RinkBox — AI Photo Scanner, Smart Folders, Keep Best Copy, Box Capacity Meter,
// Rip Session Logger, Master Checklist Importer & Rolling Auto-Snapshots

export function initAiAndExtra(ctx) {
  const {
    api,
    state,
    $,
    $$,
    escapeHtml,
    formatMoney,
    showToast,
    refreshAll,
    loadCards,
    populateAndShowEdit,
    switchTab
  } = ctx;

  // =========================================================================
  // Helpers
  // =========================================================================
  function formatBytes(bytes) {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function resizeImageToDataUrl(file, maxDim = 1400) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(String(reader.result || ''));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const g = canvas.getContext('2d');
          g.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  async function fetchAllInventoryCards() {
    try {
      const data = await api('/api/cards?limit=2000');
      return Array.isArray(data.items) ? data.items : state.cards || [];
    } catch {
      return state.cards || [];
    }
  }

  // =========================================================================
  // 1. Smart Folders (Saved Searches)
  // =========================================================================
  let smartFolders = [];

  function renderSmartFoldersBar() {
    const bar = $('#smart-folders-bar');
    if (!bar) return;
    if (!smartFolders.length) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    bar.hidden = false;
    bar.innerHTML =
      `<span class="smart-folders-label">Saved:</span>` +
      smartFolders
        .map(
          (f) => `
        <span class="smart-folder-chip">
          <button type="button" data-apply-folder="${escapeHtml(f.id)}" title="Apply saved search">${escapeHtml(f.name)}</button>
          <button type="button" class="smart-folder-del" data-del-folder="${escapeHtml(f.id)}" aria-label="Delete smart folder ${escapeHtml(f.name)}">&times;</button>
        </span>
      `
        )
        .join('');
  }

  async function loadSmartFolders() {
    try {
      const data = await api('/api/smart-folders');
      smartFolders = Array.isArray(data.folders) ? data.folders : [];
      renderSmartFoldersBar();
    } catch {
      // Silently ignore if backend not ready yet
    }
  }

  function applySmartFolder(folder) {
    const f = folder.filters || {};
    state.q = f.q || '';
    state.viewFilter = f.viewFilter || 'all';
    state.season = f.season || '';
    state.set_family = f.set_family || '';
    state.set_name = f.set_name || '';
    state.team = f.team || '';
    state.material = f.material || '';
    state.protection = f.protection || '';
    state.location = f.location || '';

    const map = [
      ['#filter-q', state.q],
      ['#filter-season', state.season],
      ['#filter-family', state.set_family],
      ['#filter-set', state.set_name],
      ['#filter-team', state.team],
      ['#filter-material', state.material],
      ['#filter-protection', state.protection],
      ['#filter-location', state.location]
    ];
    for (const [sel, val] of map) {
      const el = $(sel);
      if (el) el.value = val;
    }
    for (const p of $$('#quick-filter-pills .filter-pill')) {
      p.classList.toggle('is-active', p.dataset.view === state.viewFilter);
    }

    if (state.activeTab !== 'inventory') {
      switchTab('inventory');
    } else {
      loadCards();
    }
    showToast(`Applied Smart Folder: ${folder.name}`);
  }

  $('#btn-save-smart-folder')?.addEventListener('click', async () => {
    const parts = [
      state.q,
      state.viewFilter !== 'all' ? state.viewFilter : '',
      state.season,
      state.set_family,
      state.set_name,
      state.team,
      state.material,
      state.protection,
      state.location
    ].filter(Boolean);
    const defaultName = parts.length ? parts.slice(0, 3).join(' · ') : 'My Search';
    const name = window.prompt('Name this Smart Folder:', defaultName);
    if (!name || !name.trim()) return;

    const nextFolder = {
      id: `sf_${Date.now().toString(36)}`,
      name: name.trim(),
      filters: {
        q: state.q || '',
        viewFilter: state.viewFilter || 'all',
        season: state.season || '',
        set_family: state.set_family || '',
        set_name: state.set_name || '',
        team: state.team || '',
        material: state.material || '',
        protection: state.protection || '',
        location: state.location || ''
      }
    };

    try {
      const res = await api('/api/smart-folders', {
        method: 'PUT',
        body: { folders: [...smartFolders, nextFolder] }
      });
      smartFolders = Array.isArray(res.folders) ? res.folders : [...smartFolders, nextFolder];
      renderSmartFoldersBar();
      showToast(`Saved Smart Folder "${nextFolder.name}"`);
    } catch (err) {
      showToast(`Could not save Smart Folder: ${err.message}`);
    }
  });

  $('#smart-folders-bar')?.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-del-folder]');
    if (delBtn) {
      const id = delBtn.dataset.delFolder;
      const updated = smartFolders.filter((f) => f.id !== id);
      try {
        const res = await api('/api/smart-folders', {
          method: 'PUT',
          body: { folders: updated }
        });
        smartFolders = Array.isArray(res.folders) ? res.folders : updated;
        renderSmartFoldersBar();
        showToast('Removed Smart Folder.');
      } catch (err) {
        showToast(`Delete failed: ${err.message}`);
      }
      return;
    }

    const applyBtn = e.target.closest('[data-apply-folder]');
    if (applyBtn) {
      const folder = smartFolders.find((f) => f.id === applyBtn.dataset.applyFolder);
      if (folder) applySmartFolder(folder);
    }
  });

  // =========================================================================
  // 2. Keep Best Copy (#btn-ed-keep-best)
  // =========================================================================
  $('#btn-ed-keep-best')?.addEventListener('click', async () => {
    const id = Number($('#ed-id')?.value);
    if (!id) return;
    try {
      const { keeper, tradeCopy } = await api(`/api/cards/${id}/keep-best`, {
        method: 'POST',
        body: {}
      });
      await refreshAll();
      if (keeper && populateAndShowEdit) {
        populateAndShowEdit(keeper);
      } else {
        $('#edit-dialog')?.close();
      }
      const movedQty = tradeCopy?.qty ?? 1;
      showToast(`Kept 1 best copy in PC and split ${movedQty} extra copy(s) to For Trade!`);
    } catch (err) {
      showToast(`Keep Best Copy failed: ${err.message}`);
    }
  });

  // =========================================================================
  // 3. Physical Box Capacity Meter (#box-capacity-section)
  // =========================================================================
  let boxCapacitiesMap = {};

  async function loadBoxCapacity() {
    const container = $('#box-capacity-section');
    if (!container) return;
    try {
      const { boxes } = await api('/api/box-capacity');
      const list = Array.isArray(boxes) ? boxes : [];
      boxCapacitiesMap = {};
      for (const b of list) {
        boxCapacitiesMap[b.location] = Number(b.capacity_35pt || 800);
      }

      if (!list.length) {
        container.innerHTML = `
          <div class="box-cap-head">
            <h3>Box Capacity Meter (35pt-Weighted)</h3>
            <span class="muted">Assign cards to a Box / Binder location to track physical fill level.</span>
          </div>
        `;
        return;
      }

      const presets = [400, 800, 1600, 3200];
      container.innerHTML = `
        <div class="box-cap-head">
          <h3>Box Capacity Meter (35pt-Weighted)</h3>
          <span class="muted">Accounts for thick 55pt–180pt stock · Amber ≥70% · Red &gt;85%</span>
        </div>
        <div class="box-cap-grid">
          ${list
            .map((b) => {
              const cap = Number(b.capacity_35pt || 800);
              const pct = Math.round(Number(b.pct_full || 0));
              const barPct = Math.min(100, Math.max(0, pct));
              const level = pct > 85 ? 'is-full' : pct >= 70 ? 'is-warn' : 'is-ok';
              const options = presets.includes(cap) ? presets : [...presets, cap].sort((x, y) => x - y);
              return `
                <div class="box-cap-card">
                  <div class="box-cap-top">
                    <span class="box-cap-name" title="${escapeHtml(b.location)}">${escapeHtml(b.location)}</span>
                    <select class="box-cap-select" data-box-cap-loc="${escapeHtml(b.location)}" aria-label="Box capacity for ${escapeHtml(b.location)}">
                      ${options
                        .map((n) => `<option value="${n}" ${n === cap ? 'selected' : ''}>${n}-ct</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div class="box-cap-bar-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(b.location)} fill">
                    <div class="box-cap-bar-fill ${level}" style="inline-size:${barPct}%"></div>
                  </div>
                  <div class="box-cap-meta">
                    <span>${Math.round(Number(b.used_35pt_equiv || 0))} / ${cap} eq · ${b.total_qty || 0} cards${b.thick_cards ? ` (${b.thick_cards} thick)` : ''}</span>
                    <span class="box-cap-pct ${level}">${pct}%${pct > 85 ? ' ⚠' : ''}</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    } catch {
      // Ignore if endpoint unavailable
    }
  }

  $('#box-capacity-section')?.addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-box-cap-loc]');
    if (!sel) return;
    const loc = sel.dataset.boxCapLoc;
    const val = Number(sel.value) || 800;
    boxCapacitiesMap[loc] = val;
    try {
      await api('/api/box-capacity', {
        method: 'PUT',
        body: { capacities: boxCapacitiesMap }
      });
      await loadBoxCapacity();
      showToast(`Updated ${loc} capacity to ${val}-ct.`);
    } catch (err) {
      showToast(`Could not save capacity: ${err.message}`);
    }
  });

  // Auto-load box capacity whenever user opens Box Labels subview or Binders tab
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-binders-mode="labels"]') || e.target.closest('#tab-binders')) {
      loadBoxCapacity();
    }
  });

  // =========================================================================
  // 4. Rolling Auto-Snapshots (#tools-dialog Backup section)
  // =========================================================================
  async function loadBackupsList() {
    const listEl = $('#backups-list');
    if (!listEl) return;
    try {
      const { backups } = await api('/api/backups');
      const items = Array.isArray(backups) ? backups : [];
      if (!items.length) {
        listEl.innerHTML = '<span class="muted">No snapshots in data/backups/ yet. Click "+ Create Snapshot Now" above.</span>';
        return;
      }
      listEl.innerHTML = items
        .map(
          (b) => `
          <div class="backup-row">
            <div class="backup-meta">
              <strong>${escapeHtml(b.filename)}</strong>
              <span class="muted">${escapeHtml(String(b.created_at || '').slice(0, 19).replace('T', ' '))} · ${b.card_count ?? '?'} cards · ${formatBytes(b.size_bytes)}</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-restore-backup="${escapeHtml(b.filename)}">Restore</button>
          </div>
        `
        )
        .join('');
    } catch {
      listEl.innerHTML = '<span class="muted">Could not load snapshots.</span>';
    }
  }

  $('#btn-open-tools')?.addEventListener('click', () => {
    loadBackupsList();
  });

  $('#btn-create-snapshot')?.addEventListener('click', async () => {
    const btn = $('#btn-create-snapshot');
    if (btn) btn.disabled = true;
    try {
      const { backup } = await api('/api/backups', { method: 'POST', body: {} });
      await loadBackupsList();
      showToast(`Created snapshot ${backup?.filename || 'backup'}`);
    } catch (err) {
      showToast(`Snapshot failed: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $('#backups-list')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-restore-backup]');
    if (!btn) return;
    const filename = btn.dataset.restoreBackup;
    if (!window.confirm(`Restore snapshot "${filename}"? Current unsaved changes will be replaced.`)) {
      return;
    }
    btn.disabled = true;
    try {
      const { restored } = await api('/api/backups/restore', {
        method: 'POST',
        body: { filename }
      });
      await refreshAll();
      await loadBackupsList();
      const countText = typeof restored === 'number' ? ` (${restored} card${restored === 1 ? '' : 's'})` : '';
      showToast(`Restored snapshot ${filename}${countText}.`);
    } catch (err) {
      showToast(`Restore failed: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });

  // =========================================================================
  // 5. AI Photo-to-Card Scanner (#ai-scanner-dialog)
  // =========================================================================
  let aiScannedDataUrl = '';
  let aiConfigured = false;

  async function openAiScanner() {
    const dlg = $('#ai-scanner-dialog');
    if (!dlg) return;
    dlg.showModal();
    const banner = $('#ai-status-banner');
    if (banner) {
      banner.className = 'ai-status-banner';
      banner.textContent = 'Checking AI scanner status...';
    }
    try {
      const status = await api('/api/ai/status');
      aiConfigured = Boolean(status.configured);
      if (banner) {
        if (aiConfigured) {
          banner.className = 'ai-status-banner is-ok';
          banner.innerHTML = `<strong>AI Scanner Ready</strong> — powered by <code>${escapeHtml(status.model || 'Gemini')}</code>. Snap or upload a card photo to auto-extract fields.`;
        } else {
          banner.className = 'ai-status-banner is-warn';
          banner.innerHTML = `<strong>Setup Required:</strong> <code>GEMINI_API_KEY</code> is not configured on the server. Set <code>GEMINI_API_KEY</code> in your environment and restart RinkBox to enable AI photo scanning.`;
        }
      }
    } catch (err) {
      aiConfigured = false;
      if (banner) {
        banner.className = 'ai-status-banner is-warn';
        banner.textContent = `Could not reach AI status endpoint: ${err.message}`;
      }
    }
  }

  function resetAiScannerForm() {
    aiScannedDataUrl = '';
    if ($('#ai-scan-file')) $('#ai-scan-file').value = '';
    if ($('#ai-preview-wrap')) $('#ai-preview-wrap').hidden = true;
    if ($('#ai-scan-preview')) $('#ai-scan-preview').src = '';
    if ($('#btn-ai-run-scan')) $('#btn-ai-run-scan').disabled = true;
    if ($('#ai-scan-status')) $('#ai-scan-status').textContent = '';
    if ($('#ai-dupe-warning')) {
      $('#ai-dupe-warning').hidden = true;
      $('#ai-dupe-warning').innerHTML = '';
    }
    if ($('#ai-review-form')) {
      $('#ai-review-form').reset();
      $('#ai-review-form').hidden = true;
    }
  }

  $('#btn-open-ai-scanner')?.addEventListener('click', openAiScanner);
  $('#btn-ai-reset')?.addEventListener('click', resetAiScannerForm);

  $('#ai-scan-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = $('#ai-scan-status');
    if (statusEl) statusEl.textContent = 'Preparing image...';
    try {
      aiScannedDataUrl = await resizeImageToDataUrl(file);
      const preview = $('#ai-scan-preview');
      if (preview) preview.src = aiScannedDataUrl;
      if ($('#ai-preview-wrap')) $('#ai-preview-wrap').hidden = false;
      if ($('#btn-ai-run-scan')) $('#btn-ai-run-scan').disabled = false;
      if (statusEl) statusEl.textContent = aiConfigured ? 'Ready to scan.' : 'Photo loaded (set GEMINI_API_KEY to scan).';
    } catch (err) {
      if (statusEl) statusEl.textContent = `Image error: ${err.message}`;
    }
  });

  $('#btn-ai-run-scan')?.addEventListener('click', async () => {
    if (!aiScannedDataUrl) return;
    const btn = $('#btn-ai-run-scan');
    const statusEl = $('#ai-scan-status');
    btn.disabled = true;
    if (statusEl) statusEl.textContent = 'Scanning card with Gemini AI...';
    if ($('#ai-dupe-warning')) $('#ai-dupe-warning').hidden = true;

    try {
      const result = await api('/api/ai/scan-card', {
        method: 'POST',
        body: { dataUrl: aiScannedDataUrl }
      });
      const c = result.card || {};
      const matches = Array.isArray(result.matches) ? result.matches : [];

      if ($('#ai-player')) $('#ai-player').value = c.player || '';
      if ($('#ai-team')) $('#ai-team').value = c.team || '';
      if ($('#ai-season')) $('#ai-season').value = c.season || '';
      if ($('#ai-set')) $('#ai-set').value = c.set_name || '';
      if ($('#ai-subset')) $('#ai-subset').value = c.subset || '';
      if ($('#ai-number')) $('#ai-number').value = c.card_number || '';
      if ($('#ai-variant')) $('#ai-variant').value = c.variant || 'Base';
      if ($('#ai-material')) $('#ai-material').value = c.material || 'Standard';
      if ($('#ai-finish')) $('#ai-finish').value = c.finish || '';
      if ($('#ai-pt')) $('#ai-pt').value = String(c.thickness_pt || 35);
      if ($('#ai-serial')) $('#ai-serial').value = c.serial_number || '';
      if ($('#ai-location')) $('#ai-location').value = c.location || '';
      if ($('#ai-notes')) $('#ai-notes').value = c.notes || '';
      if ($('#ai-rookie')) $('#ai-rookie').checked = Boolean(c.is_rookie);
      if ($('#ai-auto')) $('#ai-auto').checked = Boolean(c.is_auto);
      if ($('#ai-mem')) $('#ai-mem').checked = Boolean(c.is_mem);
      if ($('#ai-insert')) $('#ai-insert').checked = Boolean(c.is_insert);
      if ($('#ai-pc')) $('#ai-pc').checked = Boolean(c.is_pc);

      if ($('#ai-review-form')) $('#ai-review-form').hidden = false;

      const dupeWarn = $('#ai-dupe-warning');
      if (dupeWarn && matches.length) {
        dupeWarn.hidden = false;
        dupeWarn.innerHTML =
          `<strong>Duplicate Radar:</strong> Found ${matches.length} similar card${matches.length === 1 ? '' : 's'} already in your inventory:` +
          `<ul style="margin:0.35rem 0 0 1.1rem;padding:0;">` +
          matches
            .slice(0, 4)
            .map(
              (m) =>
                `<li>${m.card_number ? `#${escapeHtml(m.card_number)} ` : ''}<strong>${escapeHtml(m.player)}</strong> · ${escapeHtml([m.season, m.set_name, m.variant].filter(Boolean).join(' '))} (×${m.qty || 1})</li>`
            )
            .join('') +
          `</ul>`;
      }

      if (statusEl) statusEl.textContent = `Extracted with ${result.model || 'Gemini'}. Review fields below & confirm.`;
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(`AI Scan failed: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });

  $('#ai-review-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const player = $('#ai-player')?.value.trim();
    if (!player) {
      $('#ai-player')?.focus();
      return;
    }
    const saveBtn = $('#btn-ai-confirm-save');
    if (saveBtn) saveBtn.disabled = true;

    try {
      const payload = {
        player,
        team: $('#ai-team')?.value.trim() || '',
        season: $('#ai-season')?.value.trim() || '',
        set_name: $('#ai-set')?.value.trim() || '',
        subset: $('#ai-subset')?.value.trim() || '',
        card_number: $('#ai-number')?.value.trim() || '',
        variant: $('#ai-variant')?.value.trim() || 'Base',
        material: $('#ai-material')?.value.trim() || 'Standard',
        finish: $('#ai-finish')?.value.trim() || '',
        thickness_pt: Number($('#ai-pt')?.value || 35) || 35,
        serial_number: $('#ai-serial')?.value.trim() || '',
        location: $('#ai-location')?.value.trim() || '',
        notes: $('#ai-notes')?.value.trim() || '',
        is_rookie: $('#ai-rookie')?.checked ? 1 : 0,
        is_auto: $('#ai-auto')?.checked ? 1 : 0,
        is_mem: $('#ai-mem')?.checked ? 1 : 0,
        is_insert: $('#ai-insert')?.checked ? 1 : 0,
        is_pc: $('#ai-pc')?.checked ? 1 : 0,
        qty: 1,
        mergeIfExists: true
      };

      const res = await api('/api/cards', { method: 'POST', body: payload });
      const savedCard = res.card;

      if ($('#ai-attach-photo')?.checked && aiScannedDataUrl && savedCard?.id) {
        try {
          await api(`/api/cards/${savedCard.id}/photo`, {
            method: 'POST',
            body: { side: 'front', dataUrl: aiScannedDataUrl }
          });
        } catch {
          // Card saved even if photo attachment fails
        }
      }

      await refreshAll();
      resetAiScannerForm();
      $('#ai-scanner-dialog')?.close();
      showToast(
        res.action === 'incremented'
          ? `Merged AI-scanned dupe: ${savedCard.player} (×${savedCard.qty})`
          : `Saved AI-scanned card: ${savedCard.player}`
      );
    } catch (err) {
      showToast(`Save failed: ${err.message}`);
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });

  // =========================================================================
  // 6. Box Break / Rip Session Logger (#rip-dialog)
  // =========================================================================
  let ripSessions = [];
  let ripAllCards = [];
  let ripAllCardsById = new Map();
  let activeRipId = null;
  let draftRipCardIds = [];

  function renderRipPickerOptions(filterText = '') {
    const sel = $('#rip-pick-card');
    if (!sel) return;
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? ripAllCards.filter((c) =>
          `${c.card_number || ''} ${c.player || ''} ${c.season || ''} ${c.set_name || ''} ${c.variant || ''}`
            .toLowerCase()
            .includes(q)
        )
      : ripAllCards;
    sel.innerHTML = filtered.length
      ? filtered
          .slice(0, 250)
          .map(
            (c) =>
              `<option value="${c.id}">${escapeHtml(c.card_number ? `#${c.card_number} ` : '')}${escapeHtml(c.player)} · ${escapeHtml([c.season, c.set_name, c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' '))}</option>`
          )
          .join('')
      : '<option value="">No matching cards in inventory</option>';
  }

  function renderRipRecap() {
    const recapEl = $('#rip-recap');
    if (!recapEl) return;
    const cards = draftRipCardIds.map((id) => ripAllCardsById.get(Number(id))).filter(Boolean);
    const totalPulled = cards.length;
    const hits = cards.filter((c) => c.is_auto || c.is_mem || c.is_plate).length;
    const dupes = cards.filter((c) => (c.qty || 1) > 1).length;
    const pcHits = cards.filter((c) => c.is_pc).length;
    const estValue = cards.reduce((sum, c) => sum + (Number(c.est_value) || 0), 0);
    const cost = Number($('#rip-cost')?.value || 0) || 0;
    const net = estValue - cost;
    const netClass = cost > 0 ? (net >= 0 ? 'is-pos' : 'is-neg') : '';

    recapEl.innerHTML = `
      <div class="rip-recap-stat"><span>Pulled</span><strong>${totalPulled}</strong></div>
      <div class="rip-recap-stat"><span>Hits</span><strong>${hits}</strong></div>
      <div class="rip-recap-stat"><span>Dupes</span><strong>${dupes}</strong></div>
      <div class="rip-recap-stat"><span>PC Hits</span><strong>${pcHits}</strong></div>
      <div class="rip-recap-stat"><span>Est. Value</span><strong>${formatMoney(estValue)}</strong></div>
      <div class="rip-recap-stat"><span>vs Cost</span><strong class="${netClass}">${cost > 0 ? `${net >= 0 ? '+' : '−'}${formatMoney(Math.abs(net))}` : '—'}</strong></div>
    `;
  }

  function renderRipCardsList() {
    const listEl = $('#rip-cards-list');
    if (!listEl) return;
    if (!draftRipCardIds.length) {
      listEl.innerHTML = '<span class="muted">No pulled cards tagged yet. Pick cards above and click "+ Tag Pull".</span>';
      renderRipRecap();
      return;
    }
    listEl.innerHTML = draftRipCardIds
      .map((id, idx) => {
        const c = ripAllCardsById.get(Number(id));
        if (!c) {
          return `<div class="rip-card-row"><span class="muted">Card #${id} (removed)</span><button type="button" class="btn btn-ghost btn-sm" data-rip-remove-idx="${idx}">Remove</button></div>`;
        }
        const badges = [
          c.is_rookie ? 'RC' : '',
          c.is_auto ? 'AUTO' : '',
          c.is_mem ? 'MEM' : '',
          c.is_plate ? '1/1' : '',
          c.is_pc ? 'PC' : ''
        ]
          .filter(Boolean)
          .join(' · ');
        return `
          <div class="rip-card-row">
            <span>
              <strong>${c.card_number ? `#${escapeHtml(c.card_number)} ` : ''}${escapeHtml(c.player)}</strong>
              <span class="muted"> · ${escapeHtml([c.season, c.set_name].filter(Boolean).join(' '))}${badges ? ` · ${badges}` : ''}${c.est_value ? ` · ${formatMoney(c.est_value)}` : ''}</span>
            </span>
            <button type="button" class="btn btn-ghost btn-sm" data-rip-remove-idx="${idx}">&times;</button>
          </div>
        `;
      })
      .join('');
    renderRipRecap();
  }

  function renderRipSessionsList() {
    const listEl = $('#rip-sessions-list');
    if (!listEl) return;
    if (!ripSessions.length) {
      listEl.innerHTML = '<span class="muted">No rip sessions saved yet.</span>';
      return;
    }
    listEl.innerHTML = ripSessions
      .map(
        (s) => `
        <button type="button" class="rip-session-btn${s.id === activeRipId ? ' is-active' : ''}" data-select-rip="${escapeHtml(s.id)}">
          <strong>${escapeHtml(s.name || 'Untitled Rip')}</strong>
          <span class="muted">${escapeHtml(s.date || '')}${s.product ? ` · ${escapeHtml(s.product)}` : ''} · ${(s.card_ids || []).length} pulls</span>
        </button>
      `
      )
      .join('');
  }

  function loadRipIntoEditor(session) {
    if (!session) {
      activeRipId = null;
      draftRipCardIds = [];
      if ($('#rip-name')) $('#rip-name').value = '';
      if ($('#rip-product')) $('#rip-product').value = '';
      if ($('#rip-cost')) $('#rip-cost').value = '';
      if ($('#rip-date')) $('#rip-date').value = new Date().toISOString().slice(0, 10);
      if ($('#rip-notes')) $('#rip-notes').value = '';
      if ($('#btn-rip-delete')) $('#btn-rip-delete').hidden = true;
    } else {
      activeRipId = session.id;
      draftRipCardIds = Array.isArray(session.card_ids) ? [...session.card_ids] : [];
      if ($('#rip-name')) $('#rip-name').value = session.name || '';
      if ($('#rip-product')) $('#rip-product').value = session.product || '';
      if ($('#rip-cost')) $('#rip-cost').value = session.cost ?? '';
      if ($('#rip-date')) $('#rip-date').value = session.date || '';
      if ($('#rip-notes')) $('#rip-notes').value = session.notes || '';
      if ($('#btn-rip-delete')) $('#btn-rip-delete').hidden = false;
    }
    renderRipSessionsList();
    renderRipCardsList();
  }

  async function openRipDialog() {
    const dlg = $('#rip-dialog');
    if (!dlg) return;
    dlg.showModal();
    ripAllCards = await fetchAllInventoryCards();
    ripAllCardsById = new Map(ripAllCards.map((c) => [Number(c.id), c]));
    renderRipPickerOptions($('#rip-card-search')?.value || '');
    try {
      const data = await api('/api/rip-sessions');
      ripSessions = Array.isArray(data.sessions) ? data.sessions : Array.isArray(data) ? data : [];
      if (ripSessions.length) {
        const existing = ripSessions.find((s) => s.id === activeRipId) || ripSessions[0];
        loadRipIntoEditor(existing);
      } else {
        loadRipIntoEditor(null);
      }
    } catch (err) {
      showToast(`Could not load rip sessions: ${err.message}`);
    }
  }

  $('#btn-open-rip-logger')?.addEventListener('click', openRipDialog);
  $('#btn-rip-new')?.addEventListener('click', () => loadRipIntoEditor(null));
  $('#rip-cost')?.addEventListener('input', renderRipRecap);
  $('#rip-card-search')?.addEventListener('input', (e) => renderRipPickerOptions(e.target.value));

  $('#btn-rip-add-card')?.addEventListener('click', () => {
    const id = Number($('#rip-pick-card')?.value);
    if (!id) return;
    draftRipCardIds.push(id);
    renderRipCardsList();
  });

  $('#rip-cards-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rip-remove-idx]');
    if (!btn) return;
    const idx = Number(btn.dataset.ripRemoveIdx);
    draftRipCardIds.splice(idx, 1);
    renderRipCardsList();
  });

  $('#rip-sessions-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-select-rip]');
    if (!btn) return;
    const s = ripSessions.find((x) => String(x.id) === String(btn.dataset.selectRip));
    if (s) loadRipIntoEditor(s);
  });

  $('#btn-rip-save')?.addEventListener('click', async () => {
    const name = $('#rip-name')?.value.trim();
    if (!name) {
      $('#rip-name')?.focus();
      showToast('Enter a session name first.');
      return;
    }
    const payload = {
      ...(activeRipId ? { id: activeRipId } : {}),
      name,
      product: $('#rip-product')?.value.trim() || '',
      cost: $('#rip-cost')?.value !== '' ? Number($('#rip-cost').value) : 0,
      date: $('#rip-date')?.value || new Date().toISOString().slice(0, 10),
      notes: $('#rip-notes')?.value.trim() || '',
      card_ids: draftRipCardIds
    };
    try {
      const res = await api('/api/rip-sessions', { method: 'POST', body: payload });
      const saved = res.session || res;
      const data = await api('/api/rip-sessions');
      ripSessions = Array.isArray(data.sessions) ? data.sessions : Array.isArray(data) ? data : [];
      loadRipIntoEditor(ripSessions.find((s) => s.id === saved.id) || ripSessions[0] || null);
      showToast(`Saved rip session "${name}"`);
    } catch (err) {
      showToast(`Save failed: ${err.message}`);
    }
  });

  $('#btn-rip-delete')?.addEventListener('click', async () => {
    if (!activeRipId) return;
    if (!window.confirm('Delete this rip session? (Your cards will NOT be deleted.)')) return;
    try {
      await api(`/api/rip-sessions/${encodeURIComponent(activeRipId)}`, { method: 'DELETE' });
      ripSessions = ripSessions.filter((s) => s.id !== activeRipId);
      loadRipIntoEditor(ripSessions[0] || null);
      showToast('Deleted rip session.');
    } catch (err) {
      showToast(`Delete failed: ${err.message}`);
    }
  });

  // =========================================================================
  // 7. Master Checklist Importer (#checklists-dialog)
  // =========================================================================
  let checklists = [];
  let activeChecklistId = null;
  let clFilter = 'all';
  let clInventory = [];

  function matchChecklistItemStatus(item, cl) {
    // Check live inventory first so +Own / +Want updates immediately
    const num = String(item.card_number || '').trim().toLowerCase();
    const player = String(item.player || '').trim().toLowerCase();
    const clSet = String(item.set_name || cl.set_name || '').trim().toLowerCase();
    const clSeason = String(item.season || cl.season || '').trim().toLowerCase();

    let bestStatus = null;
    for (const c of clInventory) {
      const cNum = String(c.card_number || '').trim().toLowerCase();
      const cPlayer = String(c.player || '').trim().toLowerCase();
      const cSet = String(c.set_name || '').trim().toLowerCase();
      const cSeason = String(c.season || '').trim().toLowerCase();

      const numMatch = num && cNum && num === cNum;
      const playerMatch = player && cPlayer && (cPlayer.includes(player) || player.includes(cPlayer));
      if (!numMatch && !playerMatch) continue;
      if (num && player && !(numMatch && playerMatch)) continue;
      if (clSet && cSet && !cSet.includes(clSet) && !clSet.includes(cSet)) continue;
      if (clSeason && cSeason && cSeason !== clSeason) continue;

      const st = (c.status || 'Owned').toLowerCase();
      if (st === 'owned') return 'Owned';
      if (st === 'incoming') bestStatus = 'Incoming';
      else if (st === 'want' && !bestStatus) bestStatus = 'Want';
    }
    return bestStatus || item.status || 'Missing';
  }

  function renderChecklistsList() {
    const listEl = $('#cl-list');
    if (!listEl) return;
    if (!checklists.length) {
      listEl.innerHTML = '<span class="muted">No checklists imported yet.</span>';
      return;
    }
    listEl.innerHTML = checklists
      .map((cl) => {
        const total = Array.isArray(cl.items) ? cl.items.length : 0;
        return `
          <button type="button" class="cl-list-btn${cl.id === activeChecklistId ? ' is-active' : ''}" data-select-cl="${escapeHtml(cl.id)}">
            <strong>${escapeHtml(cl.name || 'Checklist')}</strong>
            <span class="muted">${total} cards${cl.season ? ` · ${escapeHtml(cl.season)}` : ''}</span>
          </button>
        `;
      })
      .join('');
  }

  function renderActiveChecklist() {
    const detailEl = $('#cl-detail');
    if (!detailEl) return;
    const cl = checklists.find((x) => x.id === activeChecklistId);
    if (!cl) {
      detailEl.innerHTML = '<p class="muted">Select or import a master checklist to see live Owned / Incoming / Want / Missing progress.</p>';
      return;
    }

    const items = (Array.isArray(cl.items) ? cl.items : []).map((it, idx) => ({
      ...it,
      _idx: idx,
      _status: matchChecklistItemStatus(it, cl)
    }));

    const total = items.length || 1;
    const owned = items.filter((i) => i._status === 'Owned').length;
    const incoming = items.filter((i) => i._status === 'Incoming').length;
    const want = items.filter((i) => i._status === 'Want').length;
    const missing = items.length - owned - incoming - want;

    const pOwned = (owned / total) * 100;
    const pIncoming = (incoming / total) * 100;
    const pWant = (want / total) * 100;

    const visibleItems =
      clFilter === 'all' ? items : items.filter((i) => i._status.toLowerCase() === clFilter);

    detailEl.innerHTML = `
      <div class="cl-detail-head">
        <div>
          <h3>${escapeHtml(cl.name)}</h3>
          <span class="muted">${escapeHtml([cl.season, cl.set_name, cl.player].filter(Boolean).join(' · ') || `${items.length} cards`)}</span>
        </div>
        <button type="button" class="btn btn-danger btn-sm" id="btn-cl-delete">Delete Checklist</button>
      </div>

      <div class="cl-progress-bar" aria-label="Checklist completion progress">
        <div class="cl-seg-owned" style="inline-size:${pOwned}%" title="Owned: ${owned}"></div>
        <div class="cl-seg-incoming" style="inline-size:${pIncoming}%" title="Incoming: ${incoming}"></div>
        <div class="cl-seg-want" style="inline-size:${pWant}%" title="Want: ${want}"></div>
      </div>

      <div class="cl-stats-row">
        <span><strong>${Math.round((owned / total) * 100)}%</strong> Owned (${owned}/${items.length})</span>
        <span class="muted">· Incoming: ${incoming}</span>
        <span class="muted">· Want: ${want}</span>
        <span class="muted">· Missing: ${missing}</span>
      </div>

      <div class="filter-pills" role="group" aria-label="Filter checklist items">
        ${['all', 'missing', 'owned', 'incoming', 'want']
          .map(
            (k) =>
              `<button type="button" class="filter-pill${clFilter === k ? ' is-active' : ''}" data-cl-filter="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`
          )
          .join('')}
      </div>

      <div class="cl-items-list">
        ${
          visibleItems.length
            ? visibleItems
                .map((it) => {
                  const stLower = it._status.toLowerCase();
                  const sub = [it.team, it.subset, it.variant && it.variant !== 'Base' ? it.variant : '']
                    .filter(Boolean)
                    .join(' · ');
                  return `
                    <div class="cl-item-row">
                      <div class="cl-item-main">
                        <span class="cl-status-badge is-${stLower}">${escapeHtml(it._status)}</span>
                        ${it.card_number ? `<span class="card-num-mono">#${escapeHtml(it.card_number)}</span>` : ''}
                        <strong>${escapeHtml(it.player || it.raw || 'Card')}</strong>
                        ${sub ? `<span class="muted">${escapeHtml(sub)}</span>` : ''}
                      </div>
                      ${
                        stLower === 'missing'
                          ? `<div class="row-actions">
                              <button type="button" class="btn btn-primary btn-sm" data-cl-add="Owned" data-cl-idx="${it._idx}">+Own</button>
                              <button type="button" class="btn btn-secondary btn-sm" data-cl-add="Want" data-cl-idx="${it._idx}">+Want</button>
                            </div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')
            : '<span class="muted">No items match this filter.</span>'
        }
      </div>
    `;
  }

  async function openChecklistsDialog() {
    const dlg = $('#checklists-dialog');
    if (!dlg) return;
    dlg.showModal();
    clInventory = await fetchAllInventoryCards();
    try {
      const data = await api('/api/checklists');
      checklists = Array.isArray(data.checklists) ? data.checklists : Array.isArray(data) ? data : [];
      if (checklists.length && !checklists.some((c) => c.id === activeChecklistId)) {
        activeChecklistId = checklists[0].id;
      }
      if (checklists.length && $('#cl-import-details')) {
        $('#cl-import-details').open = false;
      }
      renderChecklistsList();
      renderActiveChecklist();
    } catch (err) {
      showToast(`Could not load checklists: ${err.message}`);
    }
  }

  $('#btn-open-checklists')?.addEventListener('click', openChecklistsDialog);

  $('#cl-parse-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#cl-name')?.value.trim();
    const text = $('#cl-text')?.value.trim();
    if (!name || !text) return;

    const btn = $('#btn-cl-parse');
    const statusEl = $('#cl-parse-status');
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = 'Parsing checklist...';

    try {
      const res = await api('/api/checklists/parse', {
        method: 'POST',
        body: {
          name,
          text,
          player: $('#cl-player')?.value.trim() || undefined,
          season: $('#cl-season')?.value.trim() || undefined,
          set_name: $('#cl-set')?.value.trim() || undefined
        }
      });
      const created = res.checklist || res;
      const data = await api('/api/checklists');
      checklists = Array.isArray(data.checklists) ? data.checklists : Array.isArray(data) ? data : [];
      activeChecklistId = created.id || checklists[0]?.id || null;
      clFilter = 'all';
      clInventory = await fetchAllInventoryCards();
      $('#cl-parse-form')?.reset();
      if ($('#cl-import-details')) $('#cl-import-details').open = false;
      renderChecklistsList();
      renderActiveChecklist();
      showToast(`Imported checklist "${name}" (${created.items?.length || 0} items).`);
      if (statusEl) statusEl.textContent = '';
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(`Checklist parse failed: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $('#cl-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-select-cl]');
    if (!btn) return;
    const rawId = btn.dataset.selectCl;
    activeChecklistId = /^\d+$/.test(rawId) ? Number(rawId) : rawId;
    clFilter = 'all';
    renderChecklistsList();
    renderActiveChecklist();
  });

  $('#cl-detail')?.addEventListener('click', async (e) => {
    const filterBtn = e.target.closest('[data-cl-filter]');
    if (filterBtn) {
      clFilter = filterBtn.dataset.clFilter;
      renderActiveChecklist();
      return;
    }

    if (e.target.closest('#btn-cl-delete')) {
      if (!activeChecklistId) return;
      if (!window.confirm('Delete this saved checklist?')) return;
      try {
        await api(`/api/checklists/${encodeURIComponent(activeChecklistId)}`, { method: 'DELETE' });
        checklists = checklists.filter((c) => c.id !== activeChecklistId);
        activeChecklistId = checklists[0]?.id || null;
        renderChecklistsList();
        renderActiveChecklist();
        showToast('Deleted checklist.');
      } catch (err) {
        showToast(`Delete failed: ${err.message}`);
      }
      return;
    }

    const addBtn = e.target.closest('[data-cl-add]');
    if (addBtn) {
      const cl = checklists.find((c) => c.id === activeChecklistId);
      const idx = Number(addBtn.dataset.clIdx);
      const item = cl?.items?.[idx];
      if (!cl || !item) return;

      const status = addBtn.dataset.clAdd;
      addBtn.disabled = true;
      try {
        await api('/api/cards', {
          method: 'POST',
          body: {
            player: item.player || cl.player || 'Unknown Player',
            card_number: item.card_number || '',
            team: item.team || '',
            season: item.season || cl.season || '',
            set_name: item.set_name || cl.set_name || cl.name || '',
            subset: item.subset || '',
            variant: item.variant || 'Base',
            status,
            qty: 1,
            mergeIfExists: true
          }
        });
        await refreshAll();
        const refreshed = await api('/api/checklists');
        checklists = Array.isArray(refreshed.checklists) ? refreshed.checklists : checklists;
        clInventory = await fetchAllInventoryCards();
        renderChecklistsList();
        renderActiveChecklist();
        showToast(`Added ${item.card_number ? `#${item.card_number} ` : ''}${item.player || 'card'} as ${status}.`);
      } catch (err) {
        showToast(`Add failed: ${err.message}`);
        addBtn.disabled = false;
      }
    }
  });

  // Initial lightweight loads
  loadSmartFolders();

  return {
    loadSmartFolders,
    loadBoxCapacity,
    loadBackupsList
  };
}
