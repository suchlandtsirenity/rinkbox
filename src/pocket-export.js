// Self-contained, offline-ready mobile Card Show / LCS Pocket HTML generator (zero external links)

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeKey(prefix, parts) {
  const slug = parts
    .map((p) => String(p ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'))
    .filter(Boolean)
    .join('_');
  return `rb_pocket_${prefix}_${slug || 'item'}`;
}

export function buildPocketHtml({
  wantCards = [],
  incomingCards = [],
  missingRainbowSlots = [],
  supplyBuckets = []
} = {}) {
  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const wants = Array.isArray(wantCards) ? wantCards : [];
  const incoming = Array.isArray(incomingCards) ? incomingCards : [];
  const rainbowMissing = Array.isArray(missingRainbowSlots) ? missingRainbowSlots : [];
  const supplies = Array.isArray(supplyBuckets) ? supplyBuckets : [];

  const renderWantItems = wants.length
    ? wants
        .map((c, idx) => {
          const key = makeKey('want', [c.id || idx, c.player, c.season, c.set_name, c.card_number, c.variant]);
          const title = escapeHtml(c.player || 'Unknown Player');
          const metaParts = [
            c.season,
            c.set_name,
            c.card_number ? `#${c.card_number}` : '',
            c.variant && c.variant !== 'Base' ? c.variant : '',
            c.serial_number ? `/${c.serial_number.replace(/^\//, '')}` : '',
            c.team
          ].filter(Boolean);
          const sub = escapeHtml(metaParts.join(' · '));
          const extra = [
            c.est_value !== null && c.est_value !== undefined ? `Target ~$${Number(c.est_value).toFixed(2)}` : '',
            c.notes
          ]
            .filter(Boolean)
            .join(' — ');
          return `<label class="item" data-search="${escapeHtml(`${c.player} ${metaParts.join(' ')} ${extra}`.toLowerCase())}">
  <input type="checkbox" data-key="${escapeHtml(key)}">
  <span class="box" aria-hidden="true"></span>
  <span class="body">
    <span class="title">${title}</span>
    ${sub ? `<span class="meta">${sub}</span>` : ''}
    ${extra ? `<span class="note">${escapeHtml(extra)}</span>` : ''}
  </span>
</label>`;
        })
        .join('\n')
    : '<p class="empty">No cards currently on your Want List.</p>';

  const renderRainbowItems = rainbowMissing.length
    ? rainbowMissing
        .map((slot, idx) => {
          const key = makeKey('rb', [idx, slot.player, slot.season, slot.set_name, slot.card_number, slot.parallel]);
          const title = escapeHtml(`${slot.player || 'Player'} — ${slot.parallel || 'Parallel'}`);
          const meta = escapeHtml(
            [slot.season, slot.set_name, slot.card_number ? `#${slot.card_number}` : ''].filter(Boolean).join(' · ')
          );
          return `<label class="item" data-search="${escapeHtml(`${slot.player} ${slot.parallel} ${slot.season} ${slot.set_name} ${slot.card_number}`.toLowerCase())}">
  <input type="checkbox" data-key="${escapeHtml(key)}">
  <span class="box" aria-hidden="true"></span>
  <span class="body">
    <span class="title">${title}</span>
    ${meta ? `<span class="meta">${meta}</span>` : ''}
  </span>
</label>`;
        })
        .join('\n')
    : '<p class="empty">No missing rainbow parallels tracked.</p>';

  const renderSupplyItems = supplies.length
    ? supplies
        .map((b, idx) => {
          const key = makeKey('sup', [idx, b.key || `${b.protection}_${b.thickness_pt}`]);
          const label = escapeHtml(b.key || `${b.protection || 'Case'} · ${b.thickness_pt || 35}pt`);
          const shortfall = b.shortfall !== undefined ? b.shortfall : Math.max(0, (b.cards_count || 0) - (b.on_hand || 0));
          const detail = escapeHtml(
            `Need ${b.cards_count || 0} · On hand ${b.on_hand || 0} · Buy ${shortfall}`
          );
          return `<label class="item" data-search="${escapeHtml(`${label} ${detail}`.toLowerCase())}">
  <input type="checkbox" data-key="${escapeHtml(key)}">
  <span class="box" aria-hidden="true"></span>
  <span class="body">
    <span class="title">${label}</span>
    <span class="meta">${detail}</span>
  </span>
</label>`;
        })
        .join('\n')
    : '<p class="empty">All cards are protected — no supplies needed!</p>';

  const renderIncomingItems = incoming.length
    ? incoming
        .map((c, idx) => {
          const key = makeKey('inc', [c.id || idx, c.player, c.season, c.set_name, c.card_number, c.variant]);
          const title = escapeHtml(c.player || 'Unknown Player');
          const metaParts = [
            c.season,
            c.set_name,
            c.card_number ? `#${c.card_number}` : '',
            c.variant && c.variant !== 'Base' ? c.variant : '',
            c.team
          ].filter(Boolean);
          const sub = escapeHtml(metaParts.join(' · '));
          const mailNote = c.mail_note ? `<span class="note">Mail: ${escapeHtml(c.mail_note)}</span>` : '';
          return `<label class="item incoming" data-search="${escapeHtml(`${c.player} ${metaParts.join(' ')} ${c.mail_note || ''}`.toLowerCase())}">
  <input type="checkbox" data-key="${escapeHtml(key)}">
  <span class="box" aria-hidden="true"></span>
  <span class="body">
    <span class="title">${title}</span>
    ${sub ? `<span class="meta">${sub}</span>` : ''}
    ${mailNote}
  </span>
</label>`;
        })
        .join('\n')
    : '<p class="empty">No incoming mailday cards right now.</p>';

  const totalCheckable = wants.length + rainbowMissing.length + supplies.length + incoming.length;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>RinkBox Card Show Pocket Guide</title>
<style>
  :root {
    --bg: #0b1220;
    --card: #131d31;
    --border: #263654;
    --text: #f8fafc;
    --muted: #9fb0cb;
    --accent: #38bdf8;
    --good: #22c55e;
    --warn: #f59e0b;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0 0 48px;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    line-height: 1.4;
    -webkit-font-smoothing: antialiased;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 10;
    background: #0f172a;
    border-bottom: 2px solid var(--border);
    padding: 12px 14px;
  }
  .top-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  h1 {
    margin: 0;
    font-size: 1.15rem;
    letter-spacing: 0.01em;
  }
  .stamp {
    font-size: 0.75rem;
    color: var(--muted);
  }
  .controls {
    display: flex;
    gap: 8px;
    margin-top: 10px;
  }
  #filterInput {
    flex: 1;
    min-width: 0;
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    font-size: 1rem;
  }
  #resetBtn {
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--text);
    font-weight: 600;
    font-size: 0.85rem;
    cursor: pointer;
    white-space: nowrap;
  }
  .progress {
    margin-top: 8px;
    font-size: 0.82rem;
    color: var(--accent);
    font-weight: 600;
  }
  main {
    max-width: 720px;
    margin: 0 auto;
    padding: 12px 14px;
  }
  section {
    margin-bottom: 22px;
  }
  h2 {
    margin: 0 0 10px;
    font-size: 1rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid var(--border);
    padding-bottom: 6px;
  }
  .badge {
    font-size: 0.78rem;
    background: var(--card);
    border: 1px solid var(--border);
    color: var(--text);
    padding: 2px 8px;
    border-radius: 999px;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .item {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 10px;
    cursor: pointer;
    user-select: none;
  }
  .item.incoming {
    border-left: 4px solid var(--warn);
  }
  .item input[type="checkbox"] {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .box {
    flex: 0 0 24px;
    width: 24px;
    height: 24px;
    margin-top: 2px;
    border-radius: 6px;
    border: 2px solid var(--muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--bg);
  }
  .item.checked {
    opacity: 0.58;
    border-color: var(--good);
  }
  .item.checked .box {
    background: var(--good);
    border-color: var(--good);
  }
  .item.checked .box::after {
    content: "\\2713";
    color: #052e16;
    font-weight: 800;
    font-size: 1rem;
  }
  .item.checked .title {
    text-decoration: line-through;
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .title {
    font-size: 1rem;
    font-weight: 700;
    color: var(--text);
    word-break: break-word;
  }
  .meta {
    font-size: 0.85rem;
    color: var(--muted);
    word-break: break-word;
  }
  .note {
    font-size: 0.8rem;
    color: var(--warn);
  }
  .empty {
    margin: 0;
    padding: 12px;
    background: var(--card);
    border: 1px dashed var(--border);
    border-radius: 10px;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .hidden { display: none !important; }
</style>
</head>
<body>
<header>
  <div class="top-row">
    <h1>RinkBox Card Show Pocket</h1>
    <span class="stamp">Exported ${escapeHtml(generatedAt)}</span>
  </div>
  <div class="controls">
    <input id="filterInput" type="search" placeholder="Filter player, set, parallel, supply..." autocomplete="off">
    <button id="resetBtn" type="button">Reset</button>
  </div>
  <div class="progress" id="progressText">0 / ${totalCheckable} checked off</div>
</header>
<main>
  <section>
    <h2>Want List <span class="badge">${wants.length}</span></h2>
    <div class="list">${renderWantItems}</div>
  </section>

  <section>
    <h2>Missing Rainbow Parallels <span class="badge">${rainbowMissing.length}</span></h2>
    <div class="list">${renderRainbowItems}</div>
  </section>

  <section>
    <h2>Supplies Needed <span class="badge">${supplies.length}</span></h2>
    <div class="list">${renderSupplyItems}</div>
  </section>

  <section>
    <h2>Incoming Mailday (Do Not Double-Buy!) <span class="badge">${incoming.length}</span></h2>
    <div class="list">${renderIncomingItems}</div>
  </section>
</main>
<script>
(function () {
  var STORAGE_KEY = 'rinkbox_pocket_checks_v1';
  var state = {};
  try {
    state = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch (e) {
    state = {};
  }
  var boxes = Array.prototype.slice.call(document.querySelectorAll('input[type="checkbox"][data-key]'));
  var progressEl = document.getElementById('progressText');
  var filterEl = document.getElementById('filterInput');
  var resetBtn = document.getElementById('resetBtn');

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function updateProgress() {
    var done = 0;
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].checked) done++;
    }
    if (progressEl) {
      progressEl.textContent = done + ' / ' + boxes.length + ' checked off';
    }
  }

  boxes.forEach(function (cb) {
    var key = cb.getAttribute('data-key');
    if (state[key]) {
      cb.checked = true;
      cb.parentElement.classList.add('checked');
    }
    cb.addEventListener('change', function () {
      if (cb.checked) {
        state[key] = 1;
        cb.parentElement.classList.add('checked');
      } else {
        delete state[key];
        cb.parentElement.classList.remove('checked');
      }
      save();
      updateProgress();
    });
  });

  if (filterEl) {
    filterEl.addEventListener('input', function () {
      var q = filterEl.value.trim().toLowerCase();
      var items = document.querySelectorAll('.item');
      for (var i = 0; i < items.length; i++) {
        var hay = items[i].getAttribute('data-search') || '';
        if (!q || hay.indexOf(q) !== -1) {
          items[i].classList.remove('hidden');
        } else {
          items[i].classList.add('hidden');
        }
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      state = {};
      save();
      boxes.forEach(function (cb) {
        cb.checked = false;
        cb.parentElement.classList.remove('checked');
      });
      updateProgress();
    });
  }

  updateProgress();
})();
</script>
</body>
</html>
`;
}
