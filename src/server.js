import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCardStore, buildFingerprint, sanitizeCardInput } from './db.js';
import { parseQuickLines, cardsToCsv, parseCsv } from './parser.js';
import { getAiStatus, scanCardPhoto, scanBatchFlatLay } from './gemini-scanner.js';
import { parseChecklistText } from './checklist-parser.js';
import { buildPocketHtml } from './pocket-export.js';
import { SAMPLE_CARDS } from './sample-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const DEFAULT_DB_PATH = path.resolve(__dirname, '../data/rinkbox.db');
const DEFAULT_PHOTOS_DIR = path.resolve(__dirname, '../data/photos');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

async function readBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('Invalid JSON body'), { status: 400 });
  }
}

function serveFileFromDir(res, rootDir, relPath) {
  const resolved = path.resolve(rootDir, relPath);
  if (!resolved.startsWith(rootDir + path.sep) && resolved !== rootDir) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  });
}

function saveBase64Photo(photosDir, cardId, side, dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw Object.assign(new Error('Invalid image format. Use PNG, JPEG, or WebP.'), { status: 400 });
  }
  const ext = match[1] === 'image/png' ? '.png' : match[1] === 'image/webp' ? '.webp' : '.jpg';
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) {
    throw Object.assign(new Error('Image exceeds 6MB limit.'), { status: 413 });
  }
  fs.mkdirSync(photosDir, { recursive: true });
  const filename = `card-${cardId}-${side}-${Date.now().toString(36)}${ext}`;
  fs.writeFileSync(path.join(photosDir, filename), buf);
  return filename;
}

const SNAPSHOT_FILE_RE = /^rinkbox-snapshot-[A-Za-z0-9_-]+\.json$/;
const MAX_SNAPSHOTS = 5;

function createBackupManager(store, initialDir) {
  let dir = initialDir || null;
  let tempDirCreated = false;

  function ensureDir() {
    if (!dir) {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rinkbox-backups-'));
      tempDirCreated = true;
    }
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function listSnapshots() {
    if (!dir || !fs.existsSync(dir)) return [];
    const files = fs
      .readdirSync(dir)
      .filter((f) => SNAPSHOT_FILE_RE.test(f))
      .map((filename) => {
        const full = path.join(dir, filename);
        const stat = fs.statSync(full);
        let cardCount = null;
        let createdAt = stat.mtime.toISOString();
        try {
          const parsed = JSON.parse(fs.readFileSync(full, 'utf-8'));
          if (typeof parsed.count === 'number') cardCount = parsed.count;
          else if (Array.isArray(parsed.cards)) cardCount = parsed.cards.length;
          if (parsed.created_at) createdAt = parsed.created_at;
        } catch {
          // ignore malformed metadata
        }
        return {
          filename,
          created_at: createdAt,
          size_bytes: stat.size,
          card_count: cardCount,
          _mtimeMs: stat.mtimeMs
        };
      })
      .sort((a, b) => b._mtimeMs - a._mtimeMs || b.filename.localeCompare(a.filename));

    return files.map(({ _mtimeMs, ...meta }) => meta);
  }

  function createSnapshot() {
    const targetDir = ensureDir();
    const now = new Date();
    const iso = now.toISOString();
    const stamp = iso.replace(/[:.]/g, '-');
    let filename = `rinkbox-snapshot-${stamp}.json`;
    let fullPath = path.join(targetDir, filename);
    if (fs.existsSync(fullPath)) {
      filename = `rinkbox-snapshot-${stamp}-${Math.random().toString(36).slice(2, 6)}.json`;
      fullPath = path.join(targetDir, filename);
    }

    const cards = store.exportAll();
    const settings = store.getSettings();
    const payload = JSON.stringify(
      {
        app: 'RinkBox',
        version: 2,
        created_at: iso,
        count: cards.length,
        settings,
        cards
      },
      null,
      2
    );

    fs.writeFileSync(fullPath, payload, 'utf-8');
    const stat = fs.statSync(fullPath);

    // Prune older snapshots, keeping latest MAX_SNAPSHOTS (5)
    const allFiles = fs
      .readdirSync(targetDir)
      .filter((f) => SNAPSHOT_FILE_RE.test(f))
      .map((f) => ({ f, mtimeMs: fs.statSync(path.join(targetDir, f)).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.f.localeCompare(a.f));

    for (const old of allFiles.slice(MAX_SNAPSHOTS)) {
      try {
        fs.unlinkSync(path.join(targetDir, old.f));
      } catch {
        // ignore cleanup error
      }
    }

    return {
      filename,
      created_at: iso,
      size_bytes: stat.size,
      card_count: cards.length
    };
  }

  function restoreSnapshot(rawFilename, { merge = false } = {}) {
    const filename = path.basename(String(rawFilename || '').trim());
    if (!SNAPSHOT_FILE_RE.test(filename)) {
      throw Object.assign(new Error('Invalid snapshot filename.'), { status: 400 });
    }
    if (!dir) {
      throw Object.assign(new Error('Snapshot not found.'), { status: 404 });
    }
    const fullPath = path.join(dir, filename);
    if (!fs.existsSync(fullPath)) {
      throw Object.assign(new Error('Snapshot not found.'), { status: 404 });
    }

    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
    } catch {
      throw Object.assign(new Error('Snapshot file is corrupted JSON.'), { status: 400 });
    }

    let settingsRestored = false;
    if (parsed.settings && typeof parsed.settings === 'object') {
      store.updateSettings(parsed.settings);
      settingsRestored = true;
    }

    const cards = Array.isArray(parsed.cards) ? parsed.cards : [];
    let restored = 0;

    if (merge) {
      const res = store.importCards(cards, { mergeDupes: true });
      restored = res.created + res.incremented;
    } else {
      store.db.exec('BEGIN');
      try {
        store.db.prepare('DELETE FROM cards').run();
        for (const c of cards) {
          if (c && c.player) {
            store.restoreCard(c);
            restored++;
          }
        }
        store.db.exec('COMMIT');
      } catch (err) {
        store.db.exec('ROLLBACK');
        throw err;
      }
    }

    return { restored, settingsRestored, filename };
  }

  function cleanup() {
    if (tempDirCreated && dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  return { listSnapshots, createSnapshot, restoreSnapshot, cleanup };
}

export function createAppServer({ dbPath = DEFAULT_DB_PATH, photosDir = DEFAULT_PHOTOS_DIR, backupsDir = null } = {}) {
  const store = createCardStore(dbPath);
  const resolvedBackupsDir = backupsDir || (dbPath !== ':memory:' ? path.join(path.dirname(dbPath), 'backups') : null);
  const backupManager = createBackupManager(store, resolvedBackupsDir);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const { pathname, searchParams } = url;
      const method = req.method || 'GET';

      // --- API routes ---
      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/summary' && method === 'GET') {
        return sendJson(res, 200, store.getSummary());
      }

      if (pathname === '/api/settings') {
        if (method === 'GET') {
          return sendJson(res, 200, { settings: store.getSettings() });
        }
        if (method === 'PUT' || method === 'PATCH') {
          const body = await readJson(req);
          const settings = store.updateSettings(body.settings || body);
          return sendJson(res, 200, { settings });
        }
      }

      if (pathname === '/api/field-lists' && method === 'GET') {
        return sendJson(res, 200, { lists: store.getFieldListsWithUsage() });
      }

      const listRenameMatch = pathname.match(/^\/api\/field-lists\/([a-z_]+)\/rename$/);
      if (listRenameMatch && method === 'POST') {
        const body = await readJson(req);
        const result = store.renameFieldListValue(listRenameMatch[1], body.oldValue, body.newValue);
        return sendJson(res, 200, result);
      }

      const listMatch = pathname.match(/^\/api\/field-lists\/([a-z_]+)$/);
      if (listMatch) {
        const listKey = listMatch[1];
        if (method === 'POST') {
          const body = await readJson(req);
          const result = store.addFieldListValue(listKey, body.value);
          return sendJson(res, 201, result);
        }
        if (method === 'DELETE') {
          const body = await readJson(req);
          const val = body.value || searchParams.get('value') || '';
          const result = store.deleteFieldListValue(listKey, val);
          return sendJson(res, 200, result);
        }
      }

      if (pathname === '/api/sets' && method === 'GET') {
        return sendJson(res, 200, store.getSetsOverview());
      }

      if (pathname === '/api/compare-years' && method === 'GET') {
        return sendJson(
          res,
          200,
          store.compareSetOverYears({
            set_name: searchParams.get('set_name') || '',
            set_family: searchParams.get('set_family') || ''
          })
        );
      }

      if (pathname === '/api/pc' && method === 'GET') {
        const player = searchParams.get('player') || '';
        return sendJson(res, 200, store.getPlayerPc(player));
      }

      if (pathname === '/api/supplies-needed' && method === 'GET') {
        return sendJson(res, 200, store.getNeedsSupplies());
      }

      if (pathname === '/api/binders' && method === 'GET') {
        return sendJson(res, 200, store.getBindersOverview());
      }

      if (pathname === '/api/binders' && method === 'PUT') {
        const body = await readJson(req);
        return sendJson(res, 200, store.saveBinders(body.binders || body));
      }

      if (pathname === '/api/box-labels' && method === 'GET') {
        return sendJson(res, 200, store.getBoxLabels());
      }

      if (pathname === '/api/box-capacity' && method === 'GET') {
        return sendJson(res, 200, store.getBoxCapacityOverview());
      }

      if (pathname === '/api/box-capacity' && method === 'PUT') {
        const body = await readJson(req);
        let patchCaps = {};
        if (body.capacities && typeof body.capacities === 'object') {
          patchCaps = body.capacities;
        } else if (body.box_capacities && typeof body.box_capacities === 'object') {
          patchCaps = body.box_capacities;
        } else if (body.location && body.capacity_35pt !== undefined) {
          patchCaps = { [body.location]: body.capacity_35pt };
        } else if (body && typeof body === 'object' && !Array.isArray(body)) {
          patchCaps = body;
        }
        store.updateSettings({ box_capacities: patchCaps });
        return sendJson(res, 200, store.getBoxCapacityOverview());
      }

      if (pathname === '/api/smart-folders' && method === 'GET') {
        const settings = store.getSettings();
        return sendJson(res, 200, { folders: settings.smart_folders || [] });
      }

      if (pathname === '/api/smart-folders' && method === 'PUT') {
        const body = await readJson(req);
        const folders = Array.isArray(body.folders) ? body.folders : Array.isArray(body) ? body : [];
        const settings = store.updateSettings({ smart_folders: folders });
        return sendJson(res, 200, { folders: settings.smart_folders || [] });
      }

      if (pathname === '/api/ai/status' && method === 'GET') {
        return sendJson(res, 200, getAiStatus());
      }

      if (pathname === '/api/ai/scan-card' && method === 'POST') {
        const body = await readJson(req);
        const result = await scanCardPhoto(body.dataUrl || body.image || '');
        const matches = store.findMatches(result.card);
        return sendJson(res, 200, {
          card: result.card,
          model: result.model,
          matches
        });
      }

      if (pathname === '/api/ai/scan-batch' && method === 'POST') {
        const body = await readJson(req);
        const result = await scanBatchFlatLay(body.dataUrl || body.image || '');
        const cards = result.cards.map((c) => ({
          ...c,
          matches: store.findMatches(c)
        }));
        return sendJson(res, 200, {
          cards,
          model: result.model
        });
      }

      if (pathname === '/api/ask' && method === 'POST') {
        const body = await readJson(req);
        return sendJson(res, 200, store.askCollection(body.question || ''));
      }

      if (pathname === '/api/triage' && method === 'GET') {
        const includeIncomplete =
          searchParams.get('includeIncomplete') === '1' ||
          searchParams.get('includeIncomplete') === 'true';
        return sendJson(res, 200, store.getTriageQueue({ includeIncomplete }));
      }

      if (pathname === '/api/showcase-curated') {
        if (method === 'GET') {
          return sendJson(res, 200, store.getCuratedShowcase());
        }
        if (method === 'PUT') {
          const body = await readJson(req);
          return sendJson(res, 200, store.saveCuratedShowcase(body || {}));
        }
      }

      if (pathname === '/api/career-timeline' && method === 'GET') {
        const player = searchParams.get('player') || '';
        return sendJson(res, 200, store.getCareerTimeline(player));
      }

      if (pathname === '/api/backups' && method === 'GET') {
        return sendJson(res, 200, { backups: backupManager.listSnapshots() });
      }

      if (pathname === '/api/backups' && method === 'POST') {
        const backup = backupManager.createSnapshot();
        return sendJson(res, 201, { backup });
      }

      if (pathname === '/api/backups/restore' && method === 'POST') {
        const body = await readJson(req);
        const result = backupManager.restoreSnapshot(body.filename, { merge: Boolean(body.merge) });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/rip-sessions' && method === 'GET') {
        return sendJson(res, 200, store.listRipSessions());
      }

      if (pathname === '/api/rip-sessions' && method === 'POST') {
        const body = await readJson(req);
        const session = store.saveRipSession(body);
        if (!session) return sendError(res, 404, 'Rip session not found.');
        return sendJson(res, body.id ? 200 : 201, { session });
      }

      const ripSessionMatch = pathname.match(/^\/api\/rip-sessions\/(\d+)$/);
      if (ripSessionMatch && method === 'DELETE') {
        const deleted = store.deleteRipSession(Number(ripSessionMatch[1]));
        if (!deleted) return sendError(res, 404, 'Rip session not found.');
        return sendJson(res, 200, { deleted });
      }

      if (pathname === '/api/checklists' && method === 'GET') {
        return sendJson(res, 200, store.listChecklists());
      }

      if (pathname === '/api/checklists/parse' && method === 'POST') {
        const body = await readJson(req);
        const parsed =
          typeof body.text === 'string' && body.text.trim()
            ? parseChecklistText(body.text, {
                season: body.season || '',
                set_name: body.set_name || '',
                variant: body.variant || 'Base',
                team: body.team || ''
              })
            : Array.isArray(body.items)
              ? body.items
              : [];

        if (body.preview === true || body.save === false) {
          return sendJson(res, 200, { items: parsed });
        }

        const checklist = store.saveChecklist({
          id: body.id,
          name: body.name || '',
          player: body.player || '',
          season: body.season || '',
          set_name: body.set_name || '',
          items: parsed
        });
        if (!checklist) return sendError(res, 404, 'Checklist not found.');
        return sendJson(res, body.id ? 200 : 201, { checklist, items: parsed });
      }

      const checklistMatch = pathname.match(/^\/api\/checklists\/(\d+)$/);
      if (checklistMatch && method === 'DELETE') {
        const deleted = store.deleteChecklist(Number(checklistMatch[1]));
        if (!deleted) return sendError(res, 404, 'Checklist not found.');
        return sendJson(res, 200, { deleted });
      }

      if (pathname === '/api/rainbows' && method === 'GET') {
        return sendJson(res, 200, store.getRainbowsOverview());
      }

      if (pathname === '/api/rainbows' && method === 'PUT') {
        const body = await readJson(req);
        return sendJson(res, 200, store.saveRainbows(body.rainbows || body));
      }

      if (pathname === '/api/trades' && method === 'GET') {
        return sendJson(res, 200, store.listTradeSessions());
      }

      if (pathname === '/api/trades' && method === 'POST') {
        const body = await readJson(req);
        const session = store.saveTradeSession(body);
        if (!session) return sendError(res, 404, 'Trade session not found.');
        return sendJson(res, body.id ? 200 : 201, { session });
      }

      if (pathname === '/api/trades/match-wants' && method === 'POST') {
        const body = await readJson(req);
        const result = store.matchTradeWants(body.text || '', {
          includeAllOwned: Boolean(body.includeAllOwned)
        });
        return sendJson(res, 200, result);
      }

      const tradeCompleteMatch = pathname.match(/^\/api\/trades\/(\d+)\/complete$/);
      if (tradeCompleteMatch && method === 'POST') {
        try {
          const result = store.completeTradeSession(Number(tradeCompleteMatch[1]));
          if (!result) return sendError(res, 404, 'Trade session not found.');
          return sendJson(res, 200, result);
        } catch (err) {
          return sendError(res, err.status || 400, err.message);
        }
      }

      const tradeMatch = pathname.match(/^\/api\/trades\/(\d+)$/);
      if (tradeMatch && method === 'DELETE') {
        const deleted = store.deleteTradeSession(Number(tradeMatch[1]));
        if (!deleted) return sendError(res, 404, 'Trade session not found.');
        return sendJson(res, 200, { deleted });
      }

      if (pathname === '/api/stats/wrapped' && method === 'GET') {
        return sendJson(res, 200, store.getCollectionWrapped());
      }

      if (pathname === '/api/cards/random' && method === 'GET') {
        const card = store.getRandomCard({
          pool: searchParams.get('pool') || 'all',
          excludeId: searchParams.get('excludeId') || null
        });
        return sendJson(res, 200, { card: card || null });
      }

      if (pathname === '/api/matches' && method === 'GET') {
        const matches = store.findMatches({
          season: searchParams.get('season') || '',
          set_family: searchParams.get('set_family') || '',
          set_name: searchParams.get('set_name') || '',
          card_number: searchParams.get('card_number') || '',
          player: searchParams.get('player') || '',
          variant: searchParams.get('variant') || ''
        });
        return sendJson(res, 200, { matches });
      }

      if (pathname === '/api/cards' && method === 'GET') {
        const result = store.listCards({
          q: searchParams.get('q') || '',
          view: searchParams.get('view') || 'all',
          status: searchParams.get('status') || '',
          season: searchParams.get('season') || '',
          set_family: searchParams.get('set_family') || '',
          set_name: searchParams.get('set_name') || '',
          team: searchParams.get('team') || '',
          location: searchParams.get('location') || '',
          material: searchParams.get('material') || '',
          thickness_pt: searchParams.get('thickness_pt') || '',
          protection: searchParams.get('protection') || '',
          sort: searchParams.get('sort') || 'updated',
          dir: searchParams.get('dir') || 'desc',
          limit: searchParams.get('limit') || '500',
          offset: searchParams.get('offset') || '0'
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/cards' && method === 'POST') {
        const body = await readJson(req);
        const mergeIfExists = body.mergeIfExists !== false && !body.forceSeparate;
        const result = store.addOrIncrementCard(body, { mergeIfExists });
        return sendJson(res, result.action === 'created' ? 201 : 200, result);
      }

      if (pathname === '/api/cards/restore' && method === 'POST') {
        const body = await readJson(req);
        const card = store.restoreCard(body.snapshot || body);
        return sendJson(res, 201, { card });
      }

      if (pathname === '/api/cards/bulk-update' && method === 'POST') {
        const body = await readJson(req);
        const updated = store.bulkUpdate(body.ids, body.patch || {});
        return sendJson(res, 200, { updated });
      }

      if (pathname === '/api/cards/bulk-lines' && method === 'POST') {
        const body = await readJson(req);
        const updated = store.bulkEditLines(body.edits || []);
        return sendJson(res, 200, { updated });
      }

      if (pathname === '/api/cards/reapply-rules' && method === 'POST') {
        const body = await readJson(req);
        const updated = store.reapplyProtectionRules({
          ids: body.ids || null,
          setAsTargetOnly: Boolean(body.setAsTargetOnly)
        });
        return sendJson(res, 200, { updated });
      }

      if (pathname === '/api/cards/bulk-delete' && method === 'POST') {
        const body = await readJson(req);
        const deleted = store.bulkDelete(body.ids);
        return sendJson(res, 200, { deleted });
      }

      // Single card sub-routes
      const qtyMatch = pathname.match(/^\/api\/cards\/(\d+)\/qty$/);
      if (qtyMatch && method === 'POST') {
        const id = Number(qtyMatch[1]);
        const body = await readJson(req);
        const delta = Number(body.delta);
        if (!Number.isFinite(delta) || delta === 0) {
          return sendError(res, 400, 'Non-zero numeric delta is required.');
        }
        const result = store.adjustQty(id, delta, { allowDelete: Boolean(body.allowDelete) });
        if (!result) return sendError(res, 404, 'Card not found.');
        return sendJson(res, 200, result);
      }

      const flagsMatch = pathname.match(/^\/api\/cards\/(\d+)\/flags$/);
      if (flagsMatch && method === 'POST') {
        const id = Number(flagsMatch[1]);
        const body = await readJson(req);
        const card = store.toggleCardFlags(id, body);
        if (!card) return sendError(res, 404, 'Card not found.');
        return sendJson(res, 200, { card });
      }

      const historyMatch = pathname.match(/^\/api\/cards\/(\d+)\/history$/);
      if (historyMatch && method === 'GET') {
        const id = Number(historyMatch[1]);
        return sendJson(res, 200, { history: store.getCardHistory(id) });
      }

      const valueHistoryMatch = pathname.match(/^\/api\/cards\/(\d+)\/value-history$/);
      if (valueHistoryMatch) {
        const id = Number(valueHistoryMatch[1]);
        if (method === 'GET') {
          return sendJson(res, 200, { history: store.getCardValueHistory(id) });
        }
        if (method === 'POST') {
          const body = await readJson(req);
          const result = store.addCardValuePoint(id, body || {});
          if (!result) return sendError(res, 404, 'Card not found.');
          return sendJson(res, 201, result);
        }
      }

      const triageDoneMatch = pathname.match(/^\/api\/cards\/(\d+)\/triage-done$/);
      if (triageDoneMatch && method === 'POST') {
        const id = Number(triageDoneMatch[1]);
        const body = await readJson(req);
        const card = store.completeTriage(id, body || {});
        if (!card) return sendError(res, 404, 'Card not found.');
        return sendJson(res, 200, { card });
      }

      const statusMatch = pathname.match(/^\/api\/cards\/(\d+)\/status$/);
      if (statusMatch && method === 'POST') {
        const id = Number(statusMatch[1]);
        const body = await readJson(req);
        const card = store.setCardStatus(id, body.status || 'Owned', body.mail_note);
        if (!card) return sendError(res, 404, 'Card not found.');
        return sendJson(res, 200, { card });
      }

      const binderSlotMatch = pathname.match(/^\/api\/cards\/(\d+)\/binder-slot$/);
      if (binderSlotMatch && method === 'POST') {
        const id = Number(binderSlotMatch[1]);
        const body = await readJson(req);
        const card = store.assignBinderSlot(id, body || {});
        if (!card) return sendError(res, 404, 'Card not found.');
        return sendJson(res, 200, { card });
      }

      const splitMatch = pathname.match(/^\/api\/cards\/(\d+)\/split$/);
      if (splitMatch && method === 'POST') {
        const id = Number(splitMatch[1]);
        const body = await readJson(req);
        const result = store.splitCardCopy(id, body.overrides || body || {});
        if (!result) return sendError(res, 404, 'Card not found.');
        return sendJson(res, 201, result);
      }

      const keepBestMatch = pathname.match(/^\/api\/cards\/(\d+)\/keep-best$/);
      if (keepBestMatch && method === 'POST') {
        const id = Number(keepBestMatch[1]);
        const result = store.keepBestCopy(id);
        if (!result) return sendError(res, 404, 'Card not found.');
        return sendJson(res, 201, result);
      }

      const photoMatch = pathname.match(/^\/api\/cards\/(\d+)\/photo$/);
      if (photoMatch && method === 'POST') {
        const id = Number(photoMatch[1]);
        const card = store.getCard(id);
        if (!card) return sendError(res, 404, 'Card not found.');
        const body = await readJson(req);
        const side = body.side === 'back' ? 'back' : 'front';
        if (body.clear) {
          const updated = store.updateCard(id, side === 'back' ? { photo_back: '' } : { photo_front: '' });
          return sendJson(res, 200, { card: updated });
        }
        const filename = saveBase64Photo(photosDir, id, side, body.dataUrl);
        const updated = store.updateCard(
          id,
          side === 'back' ? { photo_back: filename } : { photo_front: filename }
        );
        return sendJson(res, 200, { card: updated, filename });
      }

      const cardMatch = pathname.match(/^\/api\/cards\/(\d+)$/);
      if (cardMatch) {
        const id = Number(cardMatch[1]);
        if (method === 'GET') {
          const card = store.getCard(id);
          if (!card) return sendError(res, 404, 'Card not found.');
          return sendJson(res, 200, { card });
        }
        if (method === 'PATCH' || method === 'PUT') {
          const body = await readJson(req);
          const card = store.updateCard(id, body);
          if (!card) return sendError(res, 404, 'Card not found.');
          return sendJson(res, 200, { card });
        }
        if (method === 'DELETE') {
          const deleted = store.deleteCard(id);
          if (!deleted) return sendError(res, 404, 'Card not found.');
          return sendJson(res, 200, { deleted });
        }
      }

      // Bulk paste preview & import
      if (pathname === '/api/parse-lines' && method === 'POST') {
        const body = await readJson(req);
        const settings = store.getSettings();
        const parsed = parseQuickLines(body.text || '', body.defaults || {});
        const preview = parsed.map((item) => {
          const clean = sanitizeCardInput(item, settings, { isUpdate: false });
          const fp = buildFingerprint(clean);
          const existing = store.db
            .prepare('SELECT id, qty, player, card_number, variant FROM cards WHERE fingerprint = ? LIMIT 1')
            .get(fp);
          return {
            ...clean,
            will_merge: Boolean(existing),
            existing_qty: existing ? existing.qty : 0
          };
        });
        return sendJson(res, 200, { items: preview });
      }

      if (pathname === '/api/import/lines' && method === 'POST') {
        const body = await readJson(req);
        const parsed = parseQuickLines(body.text || '', body.defaults || {});
        const result = store.importCards(parsed, { mergeDupes: body.mergeDupes !== false });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/import/csv' && method === 'POST') {
        const body = await readJson(req);
        const rows = parseCsv(body.csv || '');
        const result = store.importCards(rows, { mergeDupes: body.mergeDupes !== false });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/import/json' && method === 'POST') {
        const body = await readJson(req);
        if (body.settings && typeof body.settings === 'object') {
          store.updateSettings(body.settings);
        }
        const rows = Array.isArray(body.cards) ? body.cards : Array.isArray(body) ? body : [];
        const result = store.importCards(rows, { mergeDupes: body.mergeDupes !== false });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/sample' && method === 'POST') {
        const result = store.importCards(SAMPLE_CARDS, { mergeDupes: true });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/export/pocket-html' && method === 'GET') {
        const wantCards = store.listCards({ view: 'want', limit: 2000 }).items;
        const incomingCards = store.listCards({ view: 'incoming', limit: 2000 }).items;
        const rainbows = store.getRainbowsOverview().rainbows || [];
        const missingRainbowSlots = [];
        for (const rb of rainbows) {
          for (const slot of rb.slots || []) {
            if (slot.status === 'Missing') {
              missingRainbowSlots.push({
                player: rb.player,
                season: rb.season,
                set_name: rb.set_name,
                card_number: rb.card_number,
                parallel: slot.parallel
              });
            }
          }
        }
        const supplyBuckets = store.getNeedsSupplies().buckets || [];
        const html = buildPocketHtml({
          wantCards,
          incomingCards,
          missingRainbowSlots,
          supplyBuckets
        });
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': 'attachment; filename="rinkbox-card-show-pocket.html"',
          'Cache-Control': 'no-store'
        });
        res.end(html);
        return;
      }

      if (pathname === '/api/export/csv' && method === 'GET') {
        const dupesOnly = searchParams.get('dupes') === '1';
        const all = store.exportAll();
        const csv = cardsToCsv(all, { dupesOnly });
        const filename = dupesOnly ? 'rinkbox-hockey-dupes.csv' : 'rinkbox-hockey-inventory.csv';
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store'
        });
        res.end(csv);
        return;
      }

      if (pathname === '/api/export/json' && method === 'GET') {
        const all = store.exportAll();
        const payload = JSON.stringify(
          {
            app: 'RinkBox',
            version: 2,
            exported_at: new Date().toISOString(),
            count: all.length,
            settings: store.getSettings(),
            cards: all
          },
          null,
          2
        );
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="rinkbox-backup.json"',
          'Cache-Control': 'no-store'
        });
        res.end(payload);
        return;
      }

      if (pathname.startsWith('/api/')) {
        return sendError(res, 404, 'API endpoint not found.');
      }

      if (pathname.startsWith('/photos/') && (method === 'GET' || method === 'HEAD')) {
        const filename = path.basename(pathname.slice('/photos/'.length));
        serveFileFromDir(res, photosDir, filename);
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405);
        res.end('Method not allowed');
        return;
      }

      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      serveFileFromDir(res, PUBLIC_DIR, rel);
    } catch (err) {
      const status = err.status || 400;
      sendError(res, status, err.message || 'Internal error');
    }
  });

  server.on('close', () => {
    backupManager.cleanup();
    store.close();
  });

  return { server, store };
}

function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const addrs = [];
  for (const list of Object.values(ifaces)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        addrs.push(info.address);
      }
    }
  }
  return addrs;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number.parseInt(process.env.PORT || '3480', 10);
  const host = process.env.HOST || '127.0.0.1';
  const dbPath = process.env.RINKBOX_DB || DEFAULT_DB_PATH;
  const { server } = createAppServer({ dbPath });
  server.listen(port, host, () => {
    console.log(`RinkBox running at http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port} (DB: ${dbPath})`);
    if (host === '0.0.0.0') {
      for (const ip of getLanAddresses()) {
        console.log(`  Phone / LAN access: http://${ip}:${port}`);
      }
    }
  });
}
