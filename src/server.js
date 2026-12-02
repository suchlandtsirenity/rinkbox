import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCardStore, buildFingerprint, sanitizeCardInput } from './db.js';
import { parseQuickLines, cardsToCsv, parseCsv } from './parser.js';
import { SAMPLE_CARDS } from './sample-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const DEFAULT_DB_PATH = path.resolve(__dirname, '../data/rinkbox.db');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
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

async function readBody(req, maxBytes = 8 * 1024 * 1024) {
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

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, rel);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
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

export function createAppServer({ dbPath = DEFAULT_DB_PATH } = {}) {
  const store = createCardStore(dbPath);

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

      if (pathname === '/api/sets' && method === 'GET') {
        return sendJson(res, 200, { sets: store.getSetsOverview() });
      }

      if (pathname === '/api/matches' && method === 'GET') {
        const matches = store.findMatches({
          season: searchParams.get('season') || '',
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
          season: searchParams.get('season') || '',
          set_name: searchParams.get('set_name') || '',
          team: searchParams.get('team') || '',
          location: searchParams.get('location') || '',
          sort: searchParams.get('sort') || 'updated',
          dir: searchParams.get('dir') || 'desc',
          limit: searchParams.get('limit') || '500',
          offset: searchParams.get('offset') || '0'
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/cards' && method === 'POST') {
        const body = await readJson(req);
        const mergeIfExists = body.mergeIfExists !== false;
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

      if (pathname === '/api/cards/bulk-delete' && method === 'POST') {
        const body = await readJson(req);
        const deleted = store.bulkDelete(body.ids);
        return sendJson(res, 200, { deleted });
      }

      // Single card routes: /api/cards/:id and /api/cards/:id/qty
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
        const parsed = parseQuickLines(body.text || '', body.defaults || {});
        const preview = parsed.map((item) => {
          const clean = sanitizeCardInput(item);
          const fp = buildFingerprint(clean);
          const existing = store.db.prepare('SELECT id, qty, player, card_number, variant FROM cards WHERE fingerprint = ? LIMIT 1').get(fp);
          return {
            ...item,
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
        const rows = Array.isArray(body.cards) ? body.cards : Array.isArray(body) ? body : [];
        const result = store.importCards(rows, { mergeDupes: body.mergeDupes !== false });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/sample' && method === 'POST') {
        const result = store.importCards(SAMPLE_CARDS, { mergeDupes: true });
        return sendJson(res, 200, result);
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
            exported_at: new Date().toISOString(),
            count: all.length,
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

      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405);
        res.end('Method not allowed');
        return;
      }

      serveStatic(req, res, pathname);
    } catch (err) {
      const status = err.status || 400;
      sendError(res, status, err.message || 'Internal error');
    }
  });

  server.on('close', () => {
    store.close();
  });

  return { server, store };
}

// Direct CLI entry point
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number.parseInt(process.env.PORT || '3480', 10);
  const host = process.env.HOST || '127.0.0.1';
  const dbPath = process.env.RINKBOX_DB || DEFAULT_DB_PATH;
  const { server } = createAppServer({ dbPath });
  server.listen(port, host, () => {
    console.log(`RinkBox running at http://${host}:${port} (DB: ${dbPath})`);
  });
}
