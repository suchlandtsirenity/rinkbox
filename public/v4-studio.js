// RinkBox v4 Studio — Value Sparklines, Ask My Collection, Rapid Checker,
// Sorting Tray Triage, Grail Display Shelf + PNG Export, Card Lineup Roster,
// PC Career Museum Timeline, Want-List Matcher, Batch Flat-Lay AI Scanner,
// and Color-Sorted Rainbow Gallery.

export function initV4Studio(ctx) {
  const {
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
    ensureGalleryLayout,
    rerenderGallery
  } = ctx;

  // =========================================================================
  // Shared Helpers
  // =========================================================================
  async function copyTextToClipboard(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(successMsg);
    }
  }

  async function fetchAllCards() {
    try {
      const data = await api('/api/cards?limit=2000');
      return Array.isArray(data.items) ? data.items : state.cards || [];
    } catch {
      return state.cards || [];
    }
  }

  function cardOptionLabel(c) {
    return [
      c.player,
      c.season,
      c.set_name,
      c.card_number ? `#${c.card_number}` : '',
      c.variant && c.variant !== 'Base' ? `(${c.variant})` : '',
      c.serial_number ? `[${c.serial_number}]` : ''
    ]
      .filter(Boolean)
      .join(' · ');
  }

  function renderSerialBadges(c) {
    const badges = Array.isArray(c?.serial_badges) ? c.serial_badges : [];
    return badges
      .map((b) => `<span class="badge badge-serial-special">★ ${escapeHtml(b)}</span>`)
      .join('');
  }

  function loadImageEl(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = src;
    });
  }

  function resizeImageFile(file, maxDim = 1600) {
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

  // =========================================================================
  // 1. Value Check-In Sparkline (inside #edit-dialog)
  // =========================================================================
  function renderValueSparkline(history) {
    const sparkEl = $('#ed-value-sparkline');
    const listEl = $('#ed-value-history-list');
    if (!sparkEl || !listEl) return;

    const entries = Array.isArray(history) ? history : [];
    if (!entries.length) {
      sparkEl.innerHTML = '<div class="value-sparkline-empty muted">No value check-ins yet — log a comp below to start tracking price history.</div>';
      listEl.innerHTML = '';
      return;
    }

    // Chronological order for sparkline
    const chrono = [...entries].sort((a, b) =>
      String(a.recorded_at || '').localeCompare(String(b.recorded_at || ''))
    );
    const vals = chrono.map((e) => Number(e.value)).filter((n) => Number.isFinite(n));
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const latest = vals[vals.length - 1];
    const first = vals[0];
    const delta = vals.length > 1 ? latest - first : 0;
    const deltaSign = delta > 0 ? '+' : '';
    const deltaCls = delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : '';

    const W = 360;
    const H = 84;
    const padX = 14;
    const padY = 12;
    const spanY = max - min || 1;
    const points = chrono.map((e, i) => {
      const x = chrono.length === 1
        ? W / 2
        : padX + (i / (chrono.length - 1)) * (W - padX * 2);
      const y = H - padY - ((Number(e.value) - min) / spanY) * (H - padY * 2);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), v: Number(e.value), dt: e.recorded_at };
    });

    const polyPts = points.map((p) => `${p.x},${p.y}`).join(' ');
    const areaPts = points.length > 1
      ? `${points[0].x},${H - padY} ${polyPts} ${points[points.length - 1].x},${H - padY}`
      : '';

    sparkEl.innerHTML = `
      <div class="value-sparkline-meta">
        <span>Latest: <strong>${escapeHtml(formatMoney(latest))}</strong></span>
        ${vals.length > 1 ? `<span class="value-delta ${deltaCls}">${deltaSign}${escapeHtml(formatMoney(delta))}</span>` : ''}
        <span class="muted">Low ${escapeHtml(formatMoney(min))} · High ${escapeHtml(formatMoney(max))} (${vals.length} pt${vals.length === 1 ? '' : 's'})</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" class="value-sparkline-svg" role="img" aria-label="Value history sparkline">
        ${areaPts ? `<polygon points="${areaPts}" class="spark-area"></polygon>` : ''}
        ${points.length > 1 ? `<polyline points="${polyPts}" class="spark-line"></polyline>` : ''}
        ${points.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3.4" class="spark-dot"><title>${escapeHtml(formatMoney(p.v))} (${escapeHtml(String(p.dt || '').slice(0, 10))})</title></circle>`).join('')}
      </svg>
    `;

    listEl.innerHTML = [...chrono]
      .reverse()
      .map(
        (h) => `
        <div class="history-item">
          <span><strong>${escapeHtml(formatMoney(h.value))}</strong>${h.note ? ` · ${escapeHtml(h.note)}` : ''}</span>
          <time class="muted">${escapeHtml(String(h.recorded_at || '').slice(0, 16).replace('T', ' '))}</time>
        </div>
      `
      )
      .join('');
  }

  async function loadValueHistory(cardId) {
    const sparkEl = $('#ed-value-sparkline');
    const listEl = $('#ed-value-history-list');
    if (!sparkEl || !cardId) return;
    sparkEl.innerHTML = '<span class="muted">Loading value history...</span>';
    if (listEl) listEl.innerHTML = '';
    if ($('#ed-val-checkin')) $('#ed-val-checkin').value = '';
    if ($('#ed-val-note')) $('#ed-val-note').value = '';
    try {
      const { history } = await api(`/api/cards/${Number(cardId)}/value-history`);
      renderValueSparkline(history);
    } catch {
      sparkEl.innerHTML = '<span class="muted">Could not load value history.</span>';
    }
  }

  $('#btn-add-val-checkin')?.addEventListener('click', async () => {
    const id = Number($('#ed-id')?.value);
    const rawVal = $('#ed-val-checkin')?.value;
    const value = Number.parseFloat(rawVal);
    if (!id || !Number.isFinite(value) || value < 0) {
      showToast('Enter a valid non-negative dollar amount first.');
      $('#ed-val-checkin')?.focus();
      return;
    }
    const note = ($('#ed-val-note')?.value || '').trim();
    try {
      const res = await api(`/api/cards/${id}/value-history`, {
        method: 'POST',
        body: { value, note }
      });
      renderValueSparkline(res.history || []);
      if ($('#ed-val-checkin')) $('#ed-val-checkin').value = '';
      if ($('#ed-val-note')) $('#ed-val-note').value = '';
      if ($('#ed-value') && res.card && res.card.est_value !== undefined && res.card.est_value !== null) {
        $('#ed-value').value = res.card.est_value;
      }
      await refreshAll();
      showToast(`Logged value check-in: ${formatMoney(value)}`);
    } catch (err) {
      showToast(`Value check-in failed: ${err.message}`);
    }
  });

  // =========================================================================
  // 2. Ask My Collection (Natural-Language Q&A)
  // =========================================================================
  async function runAskQuery(question) {
    const q = String(question || '').trim();
    if (!q) return;
    const answerBox = $('#ask-answer-box');
    const filtersBar = $('#ask-filters-bar');
    const resultsEl = $('#ask-results-list');
    answerBox.hidden = false;
    answerBox.textContent = 'Searching your collection...';
    filtersBar.hidden = true;
    resultsEl.innerHTML = '';

    try {
      const data = await api('/api/ask', { method: 'POST', body: { question: q } });
      answerBox.textContent = data.answer || `Found ${data.total ?? (data.cards || []).length} matching cards.`;
      const pf = data.parsedFilters || {};
      const filterChips = Object.entries(pf)
        .filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false)
        .map(([k, v]) => `<span class="badge badge-neutral">${escapeHtml(k)}: ${escapeHtml(String(v))}</span>`);
      if (filterChips.length) {
        filtersBar.hidden = false;
        filtersBar.innerHTML = filterChips.join('');
      }
      const cards = Array.isArray(data.cards) ? data.cards : [];
      if (!cards.length) {
        resultsEl.innerHTML = '<p class="muted">No matching cards found for that question.</p>';
        return;
      }
      resultsEl.innerHTML = cards
        .slice(0, 60)
        .map(
          (c) => `
          <button type="button" class="ask-result-row" data-ask-open-card="${c.id}">
            <div class="ask-result-main">
              ${c.photo_front ? `<img src="/photos/${encodeURIComponent(c.photo_front)}" alt="" class="dupe-match-thumb">` : ''}
              <div>
                <div class="ask-result-title">
                  <strong>${escapeHtml(c.player)}</strong>
                  ${c.card_number ? `<span class="card-num-mono">#${escapeHtml(c.card_number)}</span>` : ''}
                  ${c.team ? `<span class="team-code">${escapeHtml(c.team)}</span>` : ''}
                  ${renderSerialBadges(c)}
                </div>
                <div class="muted" style="font-size:0.78rem;">
                  ${escapeHtml([c.season, c.set_name, c.subset, c.variant !== 'Base' ? c.variant : '', c.serial_number, c.location ? `Box: ${c.location}` : ''].filter(Boolean).join(' · '))}
                </div>
              </div>
            </div>
            <div class="ask-result-right">
              <span class="badge badge-neutral">×${c.qty || 1}</span>
              ${c.est_value !== null && c.est_value !== undefined ? `<span class="muted">${escapeHtml(formatMoney(c.est_value))}</span>` : ''}
            </div>
          </button>
        `
        )
        .join('');
    } catch (err) {
      answerBox.textContent = `Could not answer: ${err.message}`;
    }
  }

  $('#btn-open-ask')?.addEventListener('click', () => {
    $('#ask-dialog')?.showModal();
    $('#ask-input')?.focus();
  });

  $('#ask-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    runAskQuery($('#ask-input')?.value);
  });

  $('#ask-dialog')?.addEventListener('click', (e) => {
    const ex = e.target.closest('[data-ask-example]');
    if (ex) {
      const q = ex.dataset.askExample;
      if ($('#ask-input')) $('#ask-input').value = q;
      runAskQuery(q);
      return;
    }
    const cardBtn = e.target.closest('[data-ask-open-card]');
    if (cardBtn) {
      const id = Number(cardBtn.dataset.askOpenCard);
      $('#ask-dialog')?.close();
      openEditDialog(id);
    }
  });

  // =========================================================================
  // 3. Rapid "Do I Already Have This?" Checker
  // =========================================================================
  let rapidState = { query: '', matches: [], status: 'idle' };
  let rapidTimer = null;

  function parseRapidQuery(raw) {
    const trimmed = String(raw || '').trim();
    const cleaned = trimmed.replace(/^#/, '');
    const looksLikeNum = /^\d+[a-z]?$/i.test(cleaned) || /^[A-Z]{1,4}-\d+[a-z]?$/i.test(cleaned);
    return looksLikeNum ? { card_number: cleaned, player: '' } : { card_number: '', player: trimmed };
  }

  async function runRapidCheck() {
    const raw = ($('#rc-query')?.value || '').trim();
    const season = ($('#rc-season')?.value || '').trim();
    const set_name = ($('#rc-set')?.value || '').trim();
    const banner = $('#rc-banner');
    const listEl = $('#rc-matches-list');
    if (!banner || !listEl) return;

    if (!raw) {
      rapidState = { query: '', matches: [], status: 'idle' };
      banner.className = 'rapid-banner is-idle';
      banner.innerHTML = `
        <div class="rapid-banner-status">Type a card # or player above to check instantly</div>
        <div class="rapid-banner-sub">Checks Owned, Incoming Mail, and Want List in real time.</div>
      `;
      listEl.innerHTML = '';
      return;
    }

    const { card_number, player } = parseRapidQuery(raw);
    try {
      const params = new URLSearchParams({ season, set_name, card_number, player });
      const res = await api(`/api/matches?${params.toString()}`);
      let matches = Array.isArray(res.matches) ? res.matches : [];
      if (!matches.length) {
        const fallback = await api(`/api/cards?q=${encodeURIComponent(raw)}&limit=15${season ? `&season=${encodeURIComponent(season)}` : ''}${set_name ? `&set_name=${encodeURIComponent(set_name)}` : ''}`);
        matches = Array.isArray(fallback.items) ? fallback.items : [];
      }

      const owned = matches.filter((m) => !m.status || m.status === 'Owned');
      const incoming = matches.filter((m) => m.status === 'Incoming');
      const want = matches.filter((m) => m.status === 'Want');

      if (owned.length) {
        const totalQty = owned.reduce((sum, c) => sum + (Number(c.qty) || 1), 0);
        rapidState = { query: raw, matches, status: 'owned' };
        banner.className = 'rapid-banner is-owned';
        banner.innerHTML = `
          <div class="rapid-banner-status">✅ OWNED (${totalQty} cop${totalQty === 1 ? 'y' : 'ies'} across ${owned.length} row${owned.length === 1 ? '' : 's'})</div>
          <div class="rapid-banner-sub">${escapeHtml(cardOptionLabel(owned[0]))}</div>
        `;
      } else if (incoming.length) {
        rapidState = { query: raw, matches, status: 'incoming' };
        banner.className = 'rapid-banner is-incoming';
        banner.innerHTML = `
          <div class="rapid-banner-status">✉ IN THE MAIL (${incoming.length} incoming)</div>
          <div class="rapid-banner-sub">${escapeHtml(cardOptionLabel(incoming[0]))}${incoming[0].mail_note ? ` · ${escapeHtml(incoming[0].mail_note)}` : ''}</div>
        `;
      } else if (want.length) {
        rapidState = { query: raw, matches, status: 'want' };
        banner.className = 'rapid-banner is-want';
        banner.innerHTML = `
          <div class="rapid-banner-status">☆ ON YOUR WANT LIST</div>
          <div class="rapid-banner-sub">${escapeHtml(cardOptionLabel(want[0]))}</div>
        `;
      } else {
        rapidState = { query: raw, matches: [], status: 'new' };
        banner.className = 'rapid-banner is-new';
        banner.innerHTML = `
          <div class="rapid-banner-status">🆕 NEW — Press Enter to Add!</div>
          <div class="rapid-banner-sub">Not found in Owned, Incoming, or Want List${set_name ? ` for ${escapeHtml(set_name)}` : ''}.</div>
        `;
      }

      listEl.innerHTML = matches
        .slice(0, 12)
        .map(
          (m) => `
          <div class="ask-result-row is-static">
            <div class="ask-result-main">
              ${m.photo_front ? `<img src="/photos/${encodeURIComponent(m.photo_front)}" alt="" class="dupe-match-thumb">` : ''}
              <div>
                <div class="ask-result-title">
                  <strong>${escapeHtml(m.player)}</strong>
                  ${m.card_number ? `<span class="card-num-mono">#${escapeHtml(m.card_number)}</span>` : ''}
                  <span class="badge ${m.status === 'Incoming' ? 'badge-incoming' : m.status === 'Want' ? 'badge-want' : 'badge-pc'}">${escapeHtml(m.status || 'Owned')} ×${m.qty || 1}</span>
                </div>
                <div class="muted" style="font-size:0.78rem;">${escapeHtml([m.season, m.set_name, m.variant !== 'Base' ? m.variant : '', m.location ? `Box: ${m.location}` : ''].filter(Boolean).join(' · '))}</div>
              </div>
            </div>
            <div class="ask-result-right">
              <button type="button" class="btn btn-sm btn-dupe" data-rc-inc="${m.id}">+1 Dupe</button>
              <button type="button" class="btn btn-sm btn-secondary" data-rc-edit="${m.id}">Edit</button>
            </div>
          </div>
        `
        )
        .join('');
    } catch (err) {
      banner.className = 'rapid-banner is-idle';
      banner.innerHTML = `<div class="rapid-banner-status">Check failed: ${escapeHtml(err.message)}</div>`;
    }
  }

  $('#btn-open-rapid-check')?.addEventListener('click', () => {
    if ($('#rc-season') && !$('#rc-season').value && $('#in-season')?.value) {
      $('#rc-season').value = $('#in-season').value;
    }
    if ($('#rc-set') && !$('#rc-set').value && $('#in-set')?.value) {
      $('#rc-set').value = $('#in-set').value;
    }
    $('#rapid-check-dialog')?.showModal();
    $('#rc-query')?.focus();
    $('#rc-query')?.select();
  });

  for (const id of ['#rc-query', '#rc-season', '#rc-set']) {
    $(id)?.addEventListener('input', () => {
      clearTimeout(rapidTimer);
      rapidTimer = setTimeout(runRapidCheck, 100);
    });
  }

  $('#rc-query')?.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const raw = ($('#rc-query')?.value || '').trim();
    if (!raw) return;
    if (rapidState.status === 'new') {
      const { card_number, player } = parseRapidQuery(raw);
      const season = ($('#rc-season')?.value || '').trim();
      const set_name = ($('#rc-set')?.value || '').trim();
      try {
        const res = await api('/api/cards', {
          method: 'POST',
          body: {
            season,
            set_name,
            card_number,
            player: player || `Card #${card_number}`,
            variant: 'Base',
            qty: 1,
            needs_triage: 1
          }
        });
        await refreshAll();
        showToast(`Added ${res.card?.player || raw} (flagged for Triage)!`);
        if ($('#rc-query')) {
          $('#rc-query').value = '';
          $('#rc-query').focus();
        }
        await runRapidCheck();
      } catch (err) {
        showToast(`Quick add failed: ${err.message}`);
      }
    }
  });

  $('#rapid-check-dialog')?.addEventListener('click', async (e) => {
    const incBtn = e.target.closest('[data-rc-inc]');
    if (incBtn) {
      const id = Number(incBtn.dataset.rcInc);
      try {
        await api(`/api/cards/${id}/qty`, { method: 'POST', body: { delta: 1 } });
        await refreshAll();
        await runRapidCheck();
        showToast('Added +1 duplicate copy!');
      } catch (err) {
        showToast(`Update failed: ${err.message}`);
      }
      return;
    }
    const editBtn = e.target.closest('[data-rc-edit]');
    if (editBtn) {
      const id = Number(editBtn.dataset.rcEdit);
      $('#rapid-check-dialog')?.close();
      openEditDialog(id);
    }
  });

  // =========================================================================
  // 4. Sorting Tray Triage Queue
  // =========================================================================
  let triageQueue = [];
  let triageIdx = 0;

  function renderTriageStage() {
    const stage = $('#triage-stage');
    const prog = $('#triage-progress');
    if (!stage || !prog) return;

    if (!triageQueue.length) {
      prog.textContent = '0 cards remaining';
      stage.innerHTML = `
        <div class="empty-state" style="padding:1.75rem 1rem;">
          <h3>Sorting tray is clear!</h3>
          <p>All cards have been triaged, sleeved, and assigned to a box or binder.</p>
        </div>
      `;
      return;
    }

    if (triageIdx >= triageQueue.length) triageIdx = 0;
    const c = triageQueue[triageIdx];
    prog.textContent = `Card ${triageIdx + 1} of ${triageQueue.length} in queue`;

    const sleeves = getFieldList ? getFieldList('sleeves') : ['None', 'Inner Sleeve', 'Penny Sleeve', 'Thick Sleeve'];
    const holders = getFieldList ? getFieldList('holders') : ['None', 'Toploader', 'Mag-Touch', 'Card Saver', 'Binder Page'];

    stage.innerHTML = `
      <div class="triage-card">
        <div class="triage-card-preview">
          ${
            c.photo_front
              ? `<img src="/photos/${encodeURIComponent(c.photo_front)}" alt="${escapeHtml(c.player)}" class="triage-photo">`
              : `<div class="triage-photo-placeholder"><strong>${c.card_number ? '#' + escapeHtml(c.card_number) : 'Card'}</strong><span>${escapeHtml(c.team || c.season || '')}</span></div>`
          }
          <div class="triage-card-info">
            <h3>${escapeHtml(c.player)} ${c.card_number ? `<span class="card-num-mono">#${escapeHtml(c.card_number)}</span>` : ''}</h3>
            <div class="muted">${escapeHtml([c.season, c.set_name, c.subset, c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' · '))}</div>
            <div class="tag-row" style="margin-top:0.4rem;">
              <span class="pt-pill">${c.thickness_pt || 35}pt</span>
              <span class="badge badge-neutral">${escapeHtml(c.material || 'Standard')}</span>
              ${c.needs_triage ? '<span class="badge badge-dupe">Needs Triage</span>' : '<span class="badge badge-neutral">Missing Box</span>'}
              ${renderSerialBadges(c)}
            </div>
          </div>
        </div>

        <form id="triage-card-form" class="dialog-grid" style="margin-top:0.85rem;">
          <div class="field">
            <label for="tr-sleeve">Sleeve</label>
            <select id="tr-sleeve">
              ${sleeves.map((s) => `<option value="${escapeHtml(s)}"${s === (c.sleeve || 'Inner Sleeve') ? ' selected' : ''}>${escapeHtml(s)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="tr-holder">Case / Holder</label>
            <select id="tr-holder">
              ${holders.map((h) => `<option value="${escapeHtml(h)}"${h === (c.holder || 'None') ? ' selected' : ''}>${escapeHtml(h)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="tr-location">Box / Binder</label>
            <input id="tr-location" list="dl-locations" value="${escapeHtml(c.location || '')}" placeholder="e.g. Box A, PC Binder 1">
          </div>
          <div class="field field-span-2">
            <label for="tr-notes">Notes</label>
            <input id="tr-notes" value="${escapeHtml(c.notes || '')}" placeholder="Condition, patch details, shelf spot...">
          </div>
          <div class="field" style="align-self:end;">
            <div class="tools-btn-row">
              <button type="submit" class="btn btn-primary" id="btn-triage-save-next">Save &amp; Next →</button>
              <button type="button" class="btn btn-secondary" id="btn-triage-skip">Skip</button>
            </div>
          </div>
        </form>
      </div>
    `;

    $('#triage-card-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/api/cards/${c.id}/triage-done`, {
          method: 'POST',
          body: {
            sleeve: $('#tr-sleeve')?.value || '',
            holder: $('#tr-holder')?.value || '',
            location: ($('#tr-location')?.value || '').trim(),
            notes: ($('#tr-notes')?.value || '').trim()
          }
        });
        triageQueue.splice(triageIdx, 1);
        if (triageIdx >= triageQueue.length) triageIdx = 0;
        renderTriageStage();
        await refreshAll();
        showToast(`Triaged ${c.player}!`);
      } catch (err) {
        showToast(`Triage save failed: ${err.message}`);
      }
    });

    $('#btn-triage-skip')?.addEventListener('click', () => {
      if (triageQueue.length > 1) {
        triageIdx = (triageIdx + 1) % triageQueue.length;
        renderTriageStage();
      }
    });
  }

  async function loadTriageQueue() {
    const inc = $('#triage-include-incomplete')?.checked ? '1' : '0';
    try {
      const data = await api(`/api/triage?includeIncomplete=${inc}`);
      triageQueue = Array.isArray(data.items) ? data.items : [];
      triageIdx = 0;
      renderTriageStage();
    } catch (err) {
      if ($('#triage-stage')) {
        $('#triage-stage').innerHTML = `<p class="muted">Could not load triage queue: ${escapeHtml(err.message)}</p>`;
      }
    }
  }

  $('#btn-open-triage')?.addEventListener('click', async () => {
    $('#triage-dialog')?.showModal();
    await loadTriageQueue();
  });

  $('#triage-include-incomplete')?.addEventListener('change', loadTriageQueue);

  // =========================================================================
  // 5. Grail Display Shelf + PNG Export & My Card Roster
  // =========================================================================
  let curatedData = {
    grail_shelf: { theme: 'wood', title: 'My Top Grails', slots: [] },
    card_roster: { name: 'Starting Six', slots: { LW: null, C: null, RW: null, LD: null, RD: null, G: null } },
    cards: {}
  };
  let curatedAllCards = [];

  function setCuratedTab(tab) {
    for (const btn of $$('[data-curated-tab]')) {
      const active = btn.dataset.curatedTab === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    if ($('#curated-shelf-panel')) $('#curated-shelf-panel').hidden = tab !== 'shelf';
    if ($('#curated-roster-panel')) $('#curated-roster-panel').hidden = tab !== 'roster';
  }

  function resolveCuratedCard(id) {
    if (!id) return null;
    const numId = Number(id);
    return curatedData.cards?.[numId] || curatedData.cards?.[String(numId)] || curatedAllCards.find((c) => Number(c.id) === numId) || null;
  }

  function renderGrailShelf() {
    const stage = $('#grail-shelf-stage');
    if (!stage) return;
    const shelf = curatedData.grail_shelf || { theme: 'wood', title: 'My Top Grails', slots: [] };
    stage.dataset.shelfTheme = shelf.theme || 'wood';
    if ($('#shelf-title-input')) $('#shelf-title-input').value = shelf.title || '';
    if ($('#shelf-theme-select')) $('#shelf-theme-select').value = shelf.theme || 'wood';

    const slots = Array.isArray(shelf.slots) ? shelf.slots.slice(0, 12) : [];
    const cardsHtml = [];
    for (let i = 0; i < 12; i++) {
      const cardId = slots[i] ? Number(slots[i]) : null;
      const c = cardId ? resolveCuratedCard(cardId) : null;
      if (c) {
        cardsHtml.push(`
          <div class="grail-slot is-filled" data-shelf-idx="${i}">
            <div class="grail-slot-frame">
              ${
                c.photo_front
                  ? `<img src="/photos/${encodeURIComponent(c.photo_front)}" alt="${escapeHtml(c.player)}" loading="lazy">`
                  : `<div class="grail-slot-placeholder"><strong>${c.card_number ? '#' + escapeHtml(c.card_number) : 'GRAIL'}</strong><span>${escapeHtml(c.team || c.season || '')}</span></div>`
              }
            </div>
            <div class="grail-slot-caption">
              <strong>${escapeHtml(c.player)}</strong>
              <span>${escapeHtml([c.season, c.set_name].filter(Boolean).join(' '))}</span>
              ${c.serial_number ? `<span class="badge badge-serial-special">${escapeHtml(c.serial_number)}</span>` : ''}
            </div>
            <div class="grail-slot-controls">
              <button type="button" class="btn btn-ghost btn-sm" data-shelf-move-left="${i}" ${i === 0 ? 'disabled' : ''} title="Move left">‹</button>
              <button type="button" class="btn btn-ghost btn-sm" data-shelf-move-right="${i}" ${i >= slots.length - 1 ? 'disabled' : ''} title="Move right">›</button>
              <button type="button" class="btn btn-danger btn-sm" data-shelf-remove="${i}" title="Remove from shelf">&times;</button>
            </div>
          </div>
        `);
      } else {
        cardsHtml.push(`
          <div class="grail-slot is-empty">
            <span class="muted">Slot ${i + 1}</span>
            <span class="muted" style="font-size:0.72rem;">Empty</span>
          </div>
        `);
      }
    }
    stage.innerHTML = `
      <div class="grail-shelf-heading">${escapeHtml(shelf.title || 'My Top Grails')}</div>
      <div class="grail-shelf-grid">${cardsHtml.join('')}</div>
    `;
  }

  function renderCardRoster() {
    const rink = $('#roster-rink');
    if (!rink) return;
    const roster = curatedData.card_roster || { name: 'Starting Six', slots: {} };
    if ($('#roster-name-input')) $('#roster-name-input').value = roster.name || '';
    const slots = roster.slots || {};
    const optionsHtml =
      '<option value="">— Empty Position —</option>' +
      curatedAllCards
        .map((c) => `<option value="${c.id}">${escapeHtml(cardOptionLabel(c))}</option>`)
        .join('');

    const posSlot = (pos, label) => {
      const cardId = slots[pos] ? Number(slots[pos]) : null;
      const c = cardId ? resolveCuratedCard(cardId) : null;
      return `
        <div class="roster-pos-card" data-roster-pos="${pos}">
          <div class="roster-pos-badge">${pos} · ${escapeHtml(label)}</div>
          <div class="roster-pos-visual">
            ${
              c?.photo_front
                ? `<img src="/photos/${encodeURIComponent(c.photo_front)}" alt="${escapeHtml(c.player)}">`
                : `<div class="roster-pos-empty">${c ? `<strong>${escapeHtml(c.player)}</strong><span>${escapeHtml(c.team || c.season || '')}</span>` : '<span>Select a card</span>'}</div>`
            }
          </div>
          ${c ? `<div class="roster-pos-name">${escapeHtml(c.player)}</div>` : ''}
          <select class="roster-pos-select" data-roster-select="${pos}" aria-label="Choose card for ${label}">
            ${optionsHtml}
          </select>
        </div>
      `;
    };

    rink.innerHTML = `
      <div class="rink-zone-label">FORWARDS</div>
      <div class="rink-row rink-forwards">
        ${posSlot('LW', 'Left Wing')}
        ${posSlot('C', 'Center')}
        ${posSlot('RW', 'Right Wing')}
      </div>
      <div class="rink-blue-line" aria-hidden="true"></div>
      <div class="rink-zone-label">DEFENSE</div>
      <div class="rink-row rink-defense">
        ${posSlot('LD', 'Left Defense')}
        ${posSlot('RD', 'Right Defense')}
      </div>
      <div class="rink-zone-label">GOALIE</div>
      <div class="rink-row rink-goalie">
        ${posSlot('G', 'Goaltender')}
      </div>
    `;

    for (const pos of ['LW', 'C', 'RW', 'LD', 'RD', 'G']) {
      const sel = rink.querySelector(`[data-roster-select="${pos}"]`);
      if (sel && slots[pos]) sel.value = String(slots[pos]);
    }
  }

  async function exportGrailShelfPng() {
    const shelf = curatedData.grail_shelf || { theme: 'wood', title: 'My Top Grails', slots: [] };
    const themeColors = {
      wood: { bg1: '#3b2414', bg2: '#23140a', shelf: '#5c381f', text: '#fef3c7', cardBg: '#1c120a', border: '#a16207' },
      velvet: { bg1: '#3b0764', bg2: '#1e0436', shelf: '#581c87', text: '#f5d0fe', cardBg: '#19052b', border: '#c084fc' },
      ice: { bg1: '#e0f2fe', bg2: '#bae6fd', shelf: '#7dd3fc', text: '#0c4a6e', cardBg: '#ffffff', border: '#0284c7' },
      acrylic: { bg1: '#f8fafc', bg2: '#e2e8f0', shelf: '#cbd5e1', text: '#0f172a', cardBg: '#ffffff', border: '#64748b' }
    };
    const pal = themeColors[shelf.theme] || themeColors.wood;

    const W = 1200;
    const H = 840;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');

    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, pal.bg1);
    grad.addColorStop(1, pal.bg2);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // Header
    g.fillStyle = pal.text;
    g.font = 'bold 34px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center';
    g.fillText(shelf.title || 'My Top Grails', W / 2, 54);
    g.font = '14px system-ui, sans-serif';
    g.globalAlpha = 0.72;
    g.fillText('RinkBox Grail Display Shelf', W / 2, 78);
    g.globalAlpha = 1;

    const cols = 6;
    const rows = 2;
    const padX = 48;
    const startY = 110;
    const gapX = 24;
    const gapY = 44;
    const cellW = (W - padX * 2 - gapX * (cols - 1)) / cols;
    const cellH = 310;
    const imgH = 225;
    const slots = (shelf.slots || []).slice(0, 12);

    for (let i = 0; i < 12; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (cellW + gapX);
      const y = startY + row * (cellH + gapY);

      // Shelf ledge bar under each row
      if (col === 0) {
        g.fillStyle = pal.shelf;
        g.fillRect(padX - 14, y + cellH + 6, W - (padX - 14) * 2, 12);
      }

      const c = slots[i] ? resolveCuratedCard(slots[i]) : null;
      g.fillStyle = pal.cardBg;
      g.strokeStyle = pal.border;
      g.lineWidth = 2;
      g.fillRect(x, y, cellW, cellH);
      g.strokeRect(x, y, cellW, cellH);

      if (!c) {
        g.fillStyle = pal.text;
        g.globalAlpha = 0.35;
        g.font = '14px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText(`Slot ${i + 1}`, x + cellW / 2, y + cellH / 2);
        g.globalAlpha = 1;
        continue;
      }

      let drewImg = false;
      if (c.photo_front) {
        try {
          const img = await loadImageEl(`/photos/${encodeURIComponent(c.photo_front)}`);
          const ratio = Math.min((cellW - 12) / img.width, (imgH - 12) / img.height);
          const dw = img.width * ratio;
          const dh = img.height * ratio;
          g.drawImage(img, x + (cellW - dw) / 2, y + 8 + (imgH - 12 - dh) / 2, dw, dh);
          drewImg = true;
        } catch {}
      }
      if (!drewImg) {
        g.fillStyle = pal.shelf;
        g.fillRect(x + 10, y + 10, cellW - 20, imgH - 16);
        g.fillStyle = pal.text;
        g.font = 'bold 20px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText(c.card_number ? `#${c.card_number}` : 'GRAIL', x + cellW / 2, y + 105);
        g.font = '14px system-ui, sans-serif';
        g.fillText(c.team || c.season || '', x + cellW / 2, y + 132);
      }

      g.fillStyle = pal.text;
      g.textAlign = 'center';
      g.font = 'bold 14px system-ui, sans-serif';
      g.fillText(String(c.player || '').slice(0, 20), x + cellW / 2, y + imgH + 22);
      g.font = '12px system-ui, sans-serif';
      g.globalAlpha = 0.8;
      g.fillText([c.season, c.set_name].filter(Boolean).join(' ').slice(0, 24), x + cellW / 2, y + imgH + 42);
      if (c.serial_number) {
        g.fillText(String(c.serial_number), x + cellW / 2, y + imgH + 60);
      }
      g.globalAlpha = 1;
    }

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `rinkbox-grail-shelf-${shelf.theme || 'wood'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Exported Grail Display Shelf PNG!');
  }

  async function openCuratedDialog() {
    $('#curated-dialog')?.showModal();
    try {
      const [curated, cards] = await Promise.all([api('/api/showcase-curated'), fetchAllCards()]);
      curatedAllCards = cards;
      curatedData = {
        grail_shelf: curated.grail_shelf || { theme: 'wood', title: 'My Top Grails', slots: [] },
        card_roster: curated.card_roster || { name: 'Starting Six', slots: { LW: null, C: null, RW: null, LD: null, RD: null, G: null } },
        cards: curated.cards || {}
      };
      const pick = $('#shelf-card-pick');
      if (pick) {
        pick.innerHTML =
          '<option value="">Pick a card to add...</option>' +
          curatedAllCards.map((c) => `<option value="${c.id}">${escapeHtml(cardOptionLabel(c))}</option>`).join('');
      }
      renderGrailShelf();
      renderCardRoster();
    } catch (err) {
      showToast(`Could not load curated showcase: ${err.message}`);
    }
  }

  $('#btn-open-curated')?.addEventListener('click', openCuratedDialog);

  for (const btn of $$('[data-curated-tab]')) {
    btn.addEventListener('click', () => setCuratedTab(btn.dataset.curatedTab));
  }

  $('#shelf-theme-select')?.addEventListener('change', (e) => {
    curatedData.grail_shelf.theme = e.target.value;
    renderGrailShelf();
  });

  $('#shelf-title-input')?.addEventListener('input', (e) => {
    curatedData.grail_shelf.title = e.target.value;
    const h = $('#grail-shelf-stage .grail-shelf-heading');
    if (h) h.textContent = e.target.value || 'My Top Grails';
  });

  $('#btn-shelf-add-card')?.addEventListener('click', () => {
    const id = Number($('#shelf-card-pick')?.value);
    if (!id) return;
    const slots = Array.isArray(curatedData.grail_shelf.slots) ? [...curatedData.grail_shelf.slots] : [];
    if (slots.includes(id)) {
      showToast('That card is already on your Grail Shelf.');
      return;
    }
    if (slots.length >= 12) {
      showToast('Grail Shelf is full (12 slots max). Remove a card first.');
      return;
    }
    slots.push(id);
    curatedData.grail_shelf.slots = slots;
    renderGrailShelf();
  });

  $('#grail-shelf-stage')?.addEventListener('click', (e) => {
    const slots = [...(curatedData.grail_shelf.slots || [])];
    const rem = e.target.closest('[data-shelf-remove]');
    if (rem) {
      slots.splice(Number(rem.dataset.shelfRemove), 1);
      curatedData.grail_shelf.slots = slots;
      renderGrailShelf();
      return;
    }
    const left = e.target.closest('[data-shelf-move-left]');
    if (left) {
      const i = Number(left.dataset.shelfMoveLeft);
      if (i > 0) {
        [slots[i - 1], slots[i]] = [slots[i], slots[i - 1]];
        curatedData.grail_shelf.slots = slots;
        renderGrailShelf();
      }
      return;
    }
    const right = e.target.closest('[data-shelf-move-right]');
    if (right) {
      const i = Number(right.dataset.shelfMoveRight);
      if (i < slots.length - 1) {
        [slots[i], slots[i + 1]] = [slots[i + 1], slots[i]];
        curatedData.grail_shelf.slots = slots;
        renderGrailShelf();
      }
    }
  });

  $('#btn-shelf-save')?.addEventListener('click', async () => {
    try {
      const res = await api('/api/showcase-curated', {
        method: 'PUT',
        body: {
          grail_shelf: {
            theme: $('#shelf-theme-select')?.value || 'wood',
            title: ($('#shelf-title-input')?.value || '').trim() || 'My Top Grails',
            slots: curatedData.grail_shelf.slots || []
          }
        }
      });
      if (res.grail_shelf) curatedData.grail_shelf = res.grail_shelf;
      if (res.cards) curatedData.cards = res.cards;
      showToast('Saved Grail Display Shelf!');
    } catch (err) {
      showToast(`Save failed: ${err.message}`);
    }
  });

  $('#btn-shelf-export-png')?.addEventListener('click', exportGrailShelfPng);

  $('#roster-rink')?.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-roster-select]');
    if (!sel) return;
    const pos = sel.dataset.rosterSelect;
    curatedData.card_roster.slots = {
      ...(curatedData.card_roster.slots || {}),
      [pos]: sel.value ? Number(sel.value) : null
    };
    renderCardRoster();
  });

  $('#btn-roster-save')?.addEventListener('click', async () => {
    try {
      const res = await api('/api/showcase-curated', {
        method: 'PUT',
        body: {
          card_roster: {
            name: ($('#roster-name-input')?.value || '').trim() || 'Starting Six',
            slots: curatedData.card_roster.slots || {}
          }
        }
      });
      if (res.card_roster) curatedData.card_roster = res.card_roster;
      if (res.cards) curatedData.cards = res.cards;
      showToast('Saved My Card Roster lineup!');
    } catch (err) {
      showToast(`Save failed: ${err.message}`);
    }
  });

  // =========================================================================
  // 6. PC Career Museum Timeline
  // =========================================================================
  async function loadCareerTimeline(playerName) {
    const p = String(playerName || '').trim();
    const track = $('#timeline-track');
    const summary = $('#timeline-summary');
    if (!p || !track) return;
    track.innerHTML = '<p class="muted">Loading career timeline...</p>';
    try {
      const data = await api(`/api/career-timeline?player=${encodeURIComponent(p)}`);
      const seasons = Array.isArray(data.seasons) ? data.seasons : [];
      if (summary) {
        summary.textContent = `${data.total || 0} card${data.total === 1 ? '' : 's'} across ${seasons.length} season${seasons.length === 1 ? '' : 's'}`;
      }
      if (!seasons.length) {
        track.innerHTML = `<p class="muted">No cards found for <strong>${escapeHtml(p)}</strong>.</p>`;
        return;
      }
      track.innerHTML = seasons
        .map(
          (s) => `
          <section class="timeline-season-col">
            <header class="timeline-season-head">
              <h3>${escapeHtml(s.season || 'Unspecified')}</h3>
              <div class="tag-row">
                ${(s.teams || []).map((t) => `<span class="team-code">${escapeHtml(t)}</span>`).join('')}
                ${(s.sig_variations || []).map((sv) => `<span class="badge badge-hit">Sig: ${escapeHtml(sv)}</span>`).join('')}
              </div>
            </header>
            <div class="timeline-cards">
              ${(s.cards || [])
                .map(
                  (c) => `
                  <button type="button" class="timeline-card-btn" data-timeline-edit="${c.id}">
                    ${
                      c.photo_front
                        ? `<img src="/photos/${encodeURIComponent(c.photo_front)}" alt="${escapeHtml(c.player)}" class="timeline-card-img" loading="lazy">`
                        : `<div class="timeline-card-placeholder"><strong>${c.card_number ? '#' + escapeHtml(c.card_number) : 'Card'}</strong><span>${escapeHtml(c.set_name || '')}</span></div>`
                    }
                    <div class="timeline-card-meta">
                      <strong>${escapeHtml(c.set_name || 'Card')}</strong>
                      <span>${escapeHtml([c.card_number ? `#${c.card_number}` : '', c.variant !== 'Base' ? c.variant : ''].filter(Boolean).join(' · '))}</span>
                      ${renderSerialBadges(c)}
                    </div>
                  </button>
                `
                )
                .join('')}
            </div>
          </section>
        `
        )
        .join('');
    } catch (err) {
      track.innerHTML = `<p class="muted">Could not load timeline: ${escapeHtml(err.message)}</p>`;
    }
  }

  $('#btn-open-timeline')?.addEventListener('click', () => {
    const input = $('#timeline-player-input');
    const defaultPlayer = state.activePcPlayer || state.settings?.pinned_pcs?.[0] || '';
    if (input && !input.value && defaultPlayer) input.value = defaultPlayer;
    $('#timeline-dialog')?.showModal();
    if (input?.value) loadCareerTimeline(input.value);
    else input?.focus();
  });

  $('#timeline-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadCareerTimeline($('#timeline-player-input')?.value);
  });

  $('#timeline-track')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-timeline-edit]');
    if (!btn) return;
    const id = Number(btn.dataset.timelineEdit);
    $('#timeline-dialog')?.close();
    openEditDialog(id);
  });

  // =========================================================================
  // 7. Match Trading Partner's Want List
  // =========================================================================
  let lastWantReplyText = '';

  function openWantMatcher() {
    $('#want-matcher-dialog')?.showModal();
    $('#wm-input')?.focus();
  }

  $('#btn-open-want-matcher')?.addEventListener('click', openWantMatcher);
  $('#btn-dupes-want-matcher')?.addEventListener('click', openWantMatcher);

  $('#btn-wm-match')?.addEventListener('click', async () => {
    const text = ($('#wm-input')?.value || '').trim();
    const includeAllOwned = Boolean($('#wm-include-all')?.checked);
    const resultsEl = $('#wm-results');
    const copyBtn = $('#btn-wm-copy-reply');
    if (!text) {
      showToast('Paste at least one wanted card first.');
      return;
    }
    resultsEl.innerHTML = '<p class="muted">Matching against your inventory...</p>';
    try {
      const data = await api('/api/trades/match-wants', {
        method: 'POST',
        body: { text, includeAllOwned }
      });
      const matched = Array.isArray(data.matched) ? data.matched : [];
      const unmatched = Array.isArray(data.unmatched) ? data.unmatched : [];
      lastWantReplyText = data.replyText || '';
      if (copyBtn) copyBtn.disabled = !lastWantReplyText;

      const formatWant = (w) =>
        typeof w === 'string' ? w : w?.raw || cardOptionLabel(w || {});

      resultsEl.innerHTML = `
        <div class="wm-summary">
          <span class="badge badge-pc">${matched.length} Matched</span>
          <span class="badge badge-neutral">${unmatched.length} Unmatched</span>
        </div>
        ${
          matched.length
            ? `<div class="wm-matched-list">
                ${matched
                  .map(
                    (m) => `
                    <div class="wm-match-group">
                      <div class="wm-want-line">Want: <strong>${escapeHtml(formatWant(m.want))}</strong></div>
                      ${(m.cards || [])
                        .map(
                          (c) => `
                          <div class="wm-card-hit">
                            <span>${escapeHtml(cardOptionLabel(c))} <span class="badge badge-dupe">×${c.qty || 1}</span>${c.location ? ` <span class="muted">(${escapeHtml(c.location)})</span>` : ''}</span>
                            <button type="button" class="btn btn-ghost btn-sm" data-wm-edit="${c.id}">Edit</button>
                          </div>
                        `
                        )
                        .join('')}
                    </div>
                  `
                  )
                  .join('')}
              </div>`
            : '<p class="muted">No matching cards found in your selected pool.</p>'
        }
        ${
          unmatched.length
            ? `<details class="tools-details" style="margin-top:0.5rem;">
                <summary>Unmatched Wants (${unmatched.length})</summary>
                <ul class="wm-unmatched-list">${unmatched.map((u) => `<li>${escapeHtml(formatWant(u))}</li>`).join('')}</ul>
              </details>`
            : ''
        }
        ${
          lastWantReplyText
            ? `<div class="field" style="margin-top:0.65rem;">
                <label>Generated Trade Reply Preview</label>
                <textarea rows="4" readonly>${escapeHtml(lastWantReplyText)}</textarea>
              </div>`
            : ''
        }
      `;
    } catch (err) {
      resultsEl.innerHTML = `<p class="muted">Match failed: ${escapeHtml(err.message)}</p>`;
    }
  });

  $('#btn-wm-copy-reply')?.addEventListener('click', () => {
    if (!lastWantReplyText) return;
    copyTextToClipboard(lastWantReplyText, 'Copied trade reply to clipboard!');
  });

  $('#wm-results')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wm-edit]');
    if (!btn) return;
    const id = Number(btn.dataset.wmEdit);
    $('#want-matcher-dialog')?.close();
    openEditDialog(id);
  });

  // =========================================================================
  // 8. Batch Flat-Lay AI Photo Scanner
  // =========================================================================
  let batchSourceDataUrl = '';
  let batchDetectedItems = [];

  async function cropBoxFromDataUrl(dataUrl, box2d) {
    if (!dataUrl || !Array.isArray(box2d) || box2d.length !== 4) return '';
    try {
      const img = await loadImageEl(dataUrl);
      let [ymin, xmin, ymax, xmax] = box2d.map(Number);
      if (![ymin, xmin, ymax, xmax].every(Number.isFinite)) return '';
      // Support both 0..1000 Gemini normalized coords and 0..1 ratios
      const scale = Math.max(ymin, xmin, ymax, xmax) <= 1 ? 1 : 1000;
      const sx = Math.max(0, Math.round((xmin / scale) * img.width));
      const sy = Math.max(0, Math.round((ymin / scale) * img.height));
      const sw = Math.max(10, Math.round(((xmax - xmin) / scale) * img.width));
      const sh = Math.max(10, Math.round(((ymax - ymin) / scale) * img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(sw, 600);
      canvas.height = Math.round((canvas.width / sw) * sh);
      const g = canvas.getContext('2d');
      g.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.88);
    } catch {
      return '';
    }
  }

  function renderBatchCropGrid() {
    const grid = $('#batch-crop-grid');
    const saveBtn = $('#btn-batch-save-all');
    if (!grid) return;
    if (!batchDetectedItems.length) {
      grid.innerHTML = '';
      if (saveBtn) saveBtn.disabled = true;
      return;
    }
    if (saveBtn) saveBtn.disabled = false;
    grid.innerHTML = batchDetectedItems
      .map(
        (item, idx) => `
        <article class="batch-crop-card" data-batch-idx="${idx}">
          <div class="batch-crop-head">
            <label class="lock-toggle">
              <input type="checkbox" data-batch-sel="${idx}" checked>
              <strong>Card ${idx + 1}</strong>
            </label>
            ${item.matches?.length ? `<span class="badge badge-dupe">Possible Dupe (${item.matches.length})</span>` : '<span class="badge badge-pc">New</span>'}
          </div>
          ${item.cropDataUrl ? `<img src="${item.cropDataUrl}" alt="Detected card ${idx + 1}" class="batch-crop-img">` : ''}
          <div class="batch-crop-fields">
            <input data-bf="player" value="${escapeHtml(item.player || '')}" placeholder="Player *">
            <div class="batch-crop-row">
              <input data-bf="team" value="${escapeHtml(item.team || '')}" placeholder="Team">
              <input data-bf="card_number" value="${escapeHtml(item.card_number || '')}" placeholder="Card #">
            </div>
            <div class="batch-crop-row">
              <input data-bf="season" value="${escapeHtml(item.season || '')}" placeholder="Season">
              <input data-bf="serial_number" value="${escapeHtml(item.serial_number || '')}" placeholder="Serial #">
            </div>
            <input data-bf="set_name" value="${escapeHtml(item.set_name || '')}" placeholder="Brand / Set">
            <input data-bf="variant" value="${escapeHtml(item.variant || 'Base')}" placeholder="Variant">
            ${item.cropDataUrl ? `<label class="lock-toggle" style="font-size:0.76rem;"><input type="checkbox" data-bf="attach_photo" checked><span>Attach cropped photo as Front</span></label>` : ''}
          </div>
        </article>
      `
      )
      .join('');
  }

  $('#btn-open-batch-scan')?.addEventListener('click', async () => {
    $('#batch-scan-dialog')?.showModal();
    const banner = $('#batch-ai-status-banner');
    if (!banner) return;
    try {
      const st = await api('/api/ai/status');
      if (st.configured) {
        banner.className = 'ai-status-banner is-ok';
        banner.textContent = `AI Batch Scanner ready (${st.model || 'Gemini'}). Upload a flat-lay photo of 4–9 cards.`;
      } else {
        banner.className = 'ai-status-banner is-warn';
        banner.textContent = 'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in your environment and restart RinkBox to enable AI flat-lay scanning.';
      }
    } catch {
      banner.className = 'ai-status-banner';
      banner.textContent = 'Upload a flat-lay photo of 4–9 cards spread on a desk to detect, crop, and review them all at once.';
    }
  });

  $('#batch-scan-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      batchSourceDataUrl = await resizeImageFile(file, 1600);
      if ($('#batch-scan-preview')) $('#batch-scan-preview').src = batchSourceDataUrl;
      if ($('#batch-preview-wrap')) $('#batch-preview-wrap').hidden = false;
      if ($('#btn-batch-run-scan')) $('#btn-batch-run-scan').disabled = false;
      if ($('#batch-scan-status')) $('#batch-scan-status').textContent = 'Photo ready — click Detect & Crop Cards (AI).';
    } catch (err) {
      showToast(`Could not read photo: ${err.message}`);
    }
  });

  $('#btn-batch-run-scan')?.addEventListener('click', async () => {
    if (!batchSourceDataUrl) return;
    const statusEl = $('#batch-scan-status');
    const banner = $('#batch-ai-status-banner');
    const runBtn = $('#btn-batch-run-scan');
    if (statusEl) statusEl.textContent = 'Scanning flat-lay photo with AI...';
    if (runBtn) runBtn.disabled = true;

    try {
      const data = await api('/api/ai/scan-batch', {
        method: 'POST',
        body: { dataUrl: batchSourceDataUrl }
      });
      const cards = Array.isArray(data.cards) ? data.cards : [];
      batchDetectedItems = [];
      for (const c of cards) {
        const cropDataUrl = await cropBoxFromDataUrl(batchSourceDataUrl, c.box_2d);
        batchDetectedItems.push({ ...c, cropDataUrl });
      }
      renderBatchCropGrid();
      if (statusEl) statusEl.textContent = `Detected ${batchDetectedItems.length} card${batchDetectedItems.length === 1 ? '' : 's'}${data.model ? ` (${data.model})` : ''}. Review and save below.`;
    } catch (err) {
      if (banner) {
        banner.className = 'ai-status-banner is-warn';
        banner.textContent = /GEMINI_API_KEY|503|configured/i.test(err.message)
          ? 'AI Batch Scanner requires GEMINI_API_KEY to be set on the server. Add GEMINI_API_KEY and restart RinkBox.'
          : `Batch scan failed: ${err.message}`;
      }
      if (statusEl) statusEl.textContent = '';
    } finally {
      if (runBtn) runBtn.disabled = false;
    }
  });

  $('#btn-batch-save-all')?.addEventListener('click', async () => {
    const cardsEls = $$('#batch-crop-grid .batch-crop-card');
    let savedCount = 0;
    const saveBtn = $('#btn-batch-save-all');
    if (saveBtn) saveBtn.disabled = true;

    try {
      for (const el of cardsEls) {
        const idx = Number(el.dataset.batchIdx);
        const sel = el.querySelector(`[data-batch-sel="${idx}"]`);
        if (!sel?.checked) continue;
        const orig = batchDetectedItems[idx] || {};
        const player = (el.querySelector('[data-bf="player"]')?.value || '').trim();
        if (!player) continue;
        const payload = {
          player,
          team: (el.querySelector('[data-bf="team"]')?.value || '').trim(),
          season: (el.querySelector('[data-bf="season"]')?.value || '').trim(),
          set_name: (el.querySelector('[data-bf="set_name"]')?.value || '').trim(),
          card_number: (el.querySelector('[data-bf="card_number"]')?.value || '').trim(),
          variant: (el.querySelector('[data-bf="variant"]')?.value || '').trim() || 'Base',
          serial_number: (el.querySelector('[data-bf="serial_number"]')?.value || '').trim(),
          material: orig.material || '',
          finish: orig.finish || '',
          thickness_pt: orig.thickness_pt || '',
          notes: orig.notes || '',
          is_rookie: orig.is_rookie ? 1 : 0,
          is_auto: orig.is_auto ? 1 : 0,
          is_mem: orig.is_mem ? 1 : 0,
          qty: 1,
          mergeIfExists: true
        };
        const res = await api('/api/cards', { method: 'POST', body: payload });
        const attach = el.querySelector('[data-bf="attach_photo"]')?.checked;
        if (attach && orig.cropDataUrl && res.card?.id) {
          await api(`/api/cards/${res.card.id}/photo`, {
            method: 'POST',
            body: { side: 'front', dataUrl: orig.cropDataUrl }
          }).catch(() => {});
        }
        savedCount++;
      }
      await refreshAll();
      showToast(`Saved ${savedCount} card${savedCount === 1 ? '' : 's'} from flat-lay scan!`);
      if (savedCount > 0) {
        batchDetectedItems = [];
        renderBatchCropGrid();
        $('#batch-scan-dialog')?.close();
      }
    } catch (err) {
      showToast(`Batch save error: ${err.message}`);
    } finally {
      if (saveBtn) saveBtn.disabled = batchDetectedItems.length === 0;
    }
  });

  // =========================================================================
  // 9. Color-Sorted Rainbow Gallery (Zero-Dep Canvas Hue Sampling)
  // =========================================================================
  const HUE_CACHE_KEY = 'rinkbox-hue-cache-v1';
  let rainbowSortActive = false;
  let hueCache = {};
  try {
    hueCache = JSON.parse(localStorage.getItem(HUE_CACHE_KEY) || '{}') || {};
  } catch {
    hueCache = {};
  }

  function saveHueCache() {
    try {
      localStorage.setItem(HUE_CACHE_KEY, JSON.stringify(hueCache));
    } catch {}
  }

  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: h * 60, s, l };
  }

  async function samplePhotoHue(filename) {
    if (!filename) return 999;
    if (typeof hueCache[filename] === 'number') return hueCache[filename];
    try {
      const img = await loadImageEl(`/photos/${encodeURIComponent(filename)}`);
      const w = 24;
      const h = 34;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx2d = canvas.getContext('2d', { willReadFrequently: true });
      ctx2d.drawImage(img, 0, 0, w, h);
      const data = ctx2d.getImageData(0, 0, w, h).data;

      // Weighted circular hue mean prioritizing saturated pixels
      let sinSum = 0;
      let cosSum = 0;
      let weightSum = 0;
      for (let i = 0; i < data.length; i += 4) {
        const hsl = rgbToHsl(data[i], data[i + 1], data[i + 2]);
        if (hsl.l < 0.08 || hsl.l > 0.94) continue;
        const weight = Math.pow(hsl.s, 1.5);
        if (weight < 0.04) continue;
        const rad = (hsl.h * Math.PI) / 180;
        sinSum += Math.sin(rad) * weight;
        cosSum += Math.cos(rad) * weight;
        weightSum += weight;
      }
      const hue = weightSum > 0.05
        ? ((Math.atan2(sinSum / weightSum, cosSum / weightSum) * 180) / Math.PI + 360) % 360
        : 500; // Neutral/monochrome cards sort neatly after the rainbow
      hueCache[filename] = Math.round(hue * 10) / 10;
      saveHueCache();
      return hueCache[filename];
    } catch {
      return 999;
    }
  }

  async function sortCardsByColor(cards) {
    const list = Array.isArray(cards) ? [...cards] : [];
    const keyed = await Promise.all(
      list.map(async (c, idx) => ({
        card: c,
        idx,
        hue: await samplePhotoHue(c.photo_front || c.photo_back || '')
      }))
    );
    keyed.sort((a, b) => (a.hue - b.hue) || (a.idx - b.idx));
    return keyed.map((k) => k.card);
  }

  const rainbowBtn = $('#btn-gallery-color-sort');
  rainbowBtn?.addEventListener('click', async () => {
    rainbowSortActive = !rainbowSortActive;
    rainbowBtn.setAttribute('aria-pressed', String(rainbowSortActive));
    rainbowBtn.classList.toggle('is-active', rainbowSortActive);
    if (rainbowSortActive && ensureGalleryLayout) {
      ensureGalleryLayout();
    }
    if (rerenderGallery) {
      await rerenderGallery();
    }
    showToast(rainbowSortActive ? 'Rainbow Sort enabled — Gallery ordered by dominant color hue!' : 'Rainbow Sort disabled.');
  });

  return {
    loadValueHistory,
    isRainbowSortActive: () => rainbowSortActive,
    sortCardsByColor
  };
}
