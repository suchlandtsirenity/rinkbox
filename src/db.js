import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeTeam } from '../public/shared-data.js';

export function normalizeText(val) {
  return String(val ?? '').trim().replace(/\s+/g, ' ');
}

export function normalizeKeyPart(val) {
  return normalizeText(val).toLowerCase();
}

export function normalizeCardNumber(val) {
  return normalizeText(val).replace(/^#/, '');
}

export function extractCardNumInt(cardNumber) {
  const cleaned = normalizeCardNumber(cardNumber);
  if (!cleaned) return null;
  const exact = cleaned.match(/^\d+$/);
  if (exact) return Number.parseInt(exact[0], 10);
  const trailing = cleaned.match(/(\d+)$/);
  if (trailing) return Number.parseInt(trailing[1], 10);
  return null;
}

export function buildFingerprint(card) {
  const parts = [
    normalizeKeyPart(card.season),
    normalizeKeyPart(card.set_name),
    normalizeKeyPart(normalizeCardNumber(card.card_number)),
    normalizeKeyPart(card.player),
    normalizeKeyPart(card.variant || 'Base'),
    normalizeKeyPart(card.serial_number),
    normalizeKeyPart(card.graded)
  ];
  return parts.join('|');
}

export function sanitizeCardInput(raw) {
  const player = normalizeText(raw.player);
  if (!player) {
    throw new Error('Player name is required.');
  }
  const season = normalizeText(raw.season);
  const set_name = normalizeText(raw.set_name);
  const card_number = normalizeCardNumber(raw.card_number);
  const card_number_num = extractCardNumInt(card_number);
  const team = normalizeTeam(raw.team);
  const variant = normalizeText(raw.variant) || 'Base';
  const serial_number = normalizeText(raw.serial_number);
  const graded = normalizeText(raw.graded);
  const condition = normalizeText(raw.condition) || 'NM-MT';
  const location = normalizeText(raw.location);
  const notes = normalizeText(raw.notes);
  const qtyRaw = Number.parseInt(raw.qty ?? 1, 10);
  const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;

  let est_value = null;
  if (raw.est_value !== '' && raw.est_value !== null && raw.est_value !== undefined) {
    const parsed = Number.parseFloat(String(raw.est_value).replace(/[$,]/g, ''));
    if (Number.isFinite(parsed) && parsed >= 0) {
      est_value = Math.round(parsed * 100) / 100;
    }
  }

  const card = {
    season,
    set_name,
    card_number,
    card_number_num,
    player,
    team,
    variant,
    serial_number,
    qty,
    is_rookie: raw.is_rookie ? 1 : 0,
    is_auto: raw.is_auto ? 1 : 0,
    is_mem: raw.is_mem ? 1 : 0,
    is_insert: raw.is_insert ? 1 : 0,
    is_pc: raw.is_pc ? 1 : 0,
    for_trade: raw.for_trade ? 1 : 0,
    condition,
    graded,
    location,
    est_value,
    notes
  };
  card.fingerprint = buildFingerprint(card);
  return card;
}

export function createCardStore(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fingerprint TEXT NOT NULL,
      season TEXT NOT NULL DEFAULT '',
      set_name TEXT NOT NULL DEFAULT '',
      card_number TEXT NOT NULL DEFAULT '',
      card_number_num INTEGER,
      player TEXT NOT NULL,
      team TEXT NOT NULL DEFAULT '',
      variant TEXT NOT NULL DEFAULT 'Base',
      serial_number TEXT NOT NULL DEFAULT '',
      qty INTEGER NOT NULL DEFAULT 1 CHECK (qty >= 1),
      is_rookie INTEGER NOT NULL DEFAULT 0,
      is_auto INTEGER NOT NULL DEFAULT 0,
      is_mem INTEGER NOT NULL DEFAULT 0,
      is_insert INTEGER NOT NULL DEFAULT 0,
      is_pc INTEGER NOT NULL DEFAULT 0,
      for_trade INTEGER NOT NULL DEFAULT 0,
      condition TEXT NOT NULL DEFAULT 'NM-MT',
      graded TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      est_value REAL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_cards_fingerprint ON cards(fingerprint);
    CREATE INDEX IF NOT EXISTS idx_cards_set ON cards(season, set_name, card_number_num, card_number);
    CREATE INDEX IF NOT EXISTS idx_cards_player ON cards(player);
    CREATE INDEX IF NOT EXISTS idx_cards_team ON cards(team);
    CREATE INDEX IF NOT EXISTS idx_cards_qty ON cards(qty);
    CREATE INDEX IF NOT EXISTS idx_cards_location ON cards(location);
    CREATE INDEX IF NOT EXISTS idx_cards_updated ON cards(updated_at DESC);
  `);

  const stmts = {
    getById: db.prepare('SELECT * FROM cards WHERE id = ?'),
    getByFingerprint: db.prepare('SELECT * FROM cards WHERE fingerprint = ? LIMIT 1'),
    insert: db.prepare(`
      INSERT INTO cards (
        fingerprint, season, set_name, card_number, card_number_num,
        player, team, variant, serial_number, qty,
        is_rookie, is_auto, is_mem, is_insert, is_pc, for_trade,
        condition, graded, location, est_value, notes, created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?
      )
    `),
    incrementQty: db.prepare('UPDATE cards SET qty = qty + ?, updated_at = ? WHERE id = ?'),
    setQty: db.prepare('UPDATE cards SET qty = ?, updated_at = ? WHERE id = ?'),
    deleteById: db.prepare('DELETE FROM cards WHERE id = ?'),
    updateFull: db.prepare(`
      UPDATE cards SET
        fingerprint = ?, season = ?, set_name = ?, card_number = ?, card_number_num = ?,
        player = ?, team = ?, variant = ?, serial_number = ?, qty = ?,
        is_rookie = ?, is_auto = ?, is_mem = ?, is_insert = ?, is_pc = ?, for_trade = ?,
        condition = ?, graded = ?, location = ?, est_value = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `)
  };

  function getCard(id) {
    return stmts.getById.get(Number(id)) || null;
  }

  function addOrIncrementCard(raw, { mergeIfExists = true } = {}) {
    const clean = sanitizeCardInput(raw);
    const now = new Date().toISOString();

    if (mergeIfExists) {
      const existing = stmts.getByFingerprint.get(clean.fingerprint);
      if (existing) {
        const previousQty = existing.qty;
        stmts.incrementQty.run(clean.qty, now, existing.id);
        return {
          action: 'incremented',
          previousQty,
          delta: clean.qty,
          card: stmts.getById.get(existing.id)
        };
      }
    }

    const res = stmts.insert.run(
      clean.fingerprint,
      clean.season,
      clean.set_name,
      clean.card_number,
      clean.card_number_num,
      clean.player,
      clean.team,
      clean.variant,
      clean.serial_number,
      clean.qty,
      clean.is_rookie,
      clean.is_auto,
      clean.is_mem,
      clean.is_insert,
      clean.is_pc,
      clean.for_trade,
      clean.condition,
      clean.graded,
      clean.location,
      clean.est_value,
      clean.notes,
      now,
      now
    );

    return {
      action: 'created',
      previousQty: 0,
      delta: clean.qty,
      card: stmts.getById.get(Number(res.lastInsertRowid))
    };
  }

  function updateCard(id, raw) {
    const existing = getCard(id);
    if (!existing) return null;
    const merged = { ...existing, ...raw };
    const clean = sanitizeCardInput(merged);
    const now = new Date().toISOString();
    stmts.updateFull.run(
      clean.fingerprint,
      clean.season,
      clean.set_name,
      clean.card_number,
      clean.card_number_num,
      clean.player,
      clean.team,
      clean.variant,
      clean.serial_number,
      clean.qty,
      clean.is_rookie,
      clean.is_auto,
      clean.is_mem,
      clean.is_insert,
      clean.is_pc,
      clean.for_trade,
      clean.condition,
      clean.graded,
      clean.location,
      clean.est_value,
      clean.notes,
      now,
      existing.id
    );
    return stmts.getById.get(existing.id);
  }

  function adjustQty(id, delta, { allowDelete = false } = {}) {
    const existing = getCard(id);
    if (!existing) return null;
    const nextQty = existing.qty + Number(delta);
    const now = new Date().toISOString();
    if (nextQty <= 0) {
      if (!allowDelete) {
        stmts.setQty.run(1, now, existing.id);
        return { deleted: false, previous: existing, card: stmts.getById.get(existing.id) };
      }
      stmts.deleteById.run(existing.id);
      return { deleted: true, previous: existing, card: null };
    }
    stmts.setQty.run(nextQty, now, existing.id);
    return { deleted: false, previous: existing, card: stmts.getById.get(existing.id) };
  }

  function deleteCard(id) {
    const existing = getCard(id);
    if (!existing) return null;
    stmts.deleteById.run(existing.id);
    return existing;
  }

  function restoreCard(snapshot) {
    if (!snapshot || !snapshot.player) {
      throw new Error('Invalid card snapshot');
    }
    const clean = sanitizeCardInput(snapshot);
    const now = new Date().toISOString();
    const res = stmts.insert.run(
      clean.fingerprint,
      clean.season,
      clean.set_name,
      clean.card_number,
      clean.card_number_num,
      clean.player,
      clean.team,
      clean.variant,
      clean.serial_number,
      clean.qty,
      clean.is_rookie,
      clean.is_auto,
      clean.is_mem,
      clean.is_insert,
      clean.is_pc,
      clean.for_trade,
      clean.condition,
      clean.graded,
      clean.location,
      clean.est_value,
      clean.notes,
      snapshot.created_at || now,
      now
    );
    return stmts.getById.get(Number(res.lastInsertRowid));
  }

  function findMatches({ season = '', set_name = '', card_number = '', player = '', variant = '' }) {
    const s = normalizeKeyPart(season);
    const sn = normalizeKeyPart(set_name);
    const cn = normalizeKeyPart(normalizeCardNumber(card_number));
    const p = normalizeKeyPart(player);
    const v = normalizeKeyPart(variant || 'Base');

    if (!cn && !p) return [];

    const candidates = new Map();

    // 1. Exact card number match inside the active season + set (highest confidence!)
    if (cn && (s || sn)) {
      const sql = `
        SELECT * FROM cards
        WHERE lower(card_number) = ?
          ${s ? 'AND lower(season) = ?' : ''}
          ${sn ? 'AND lower(set_name) = ?' : ''}
        ORDER BY updated_at DESC
        LIMIT 6
      `;
      const params = [cn];
      if (s) params.push(s);
      if (sn) params.push(sn);
      for (const row of db.prepare(sql).all(...params)) {
        const sameVariant = normalizeKeyPart(row.variant) === v;
        candidates.set(row.id, {
          ...row,
          match_score: sameVariant ? 100 : 85,
          match_reason: sameVariant ? 'exact' : 'same_number_other_variant'
        });
      }
    }

    // 2. Player match inside active season + set
    if (p.length >= 2 && (s || sn)) {
      const sql = `
        SELECT * FROM cards
        WHERE lower(player) LIKE ?
          ${s ? 'AND lower(season) = ?' : ''}
          ${sn ? 'AND lower(set_name) = ?' : ''}
        ORDER BY updated_at DESC
        LIMIT 6
      `;
      const params = [`%${p}%`];
      if (s) params.push(s);
      if (sn) params.push(sn);
      for (const row of db.prepare(sql).all(...params)) {
        if (!candidates.has(row.id)) {
          const exactPlayer = normalizeKeyPart(row.player) === p;
          const sameVariant = normalizeKeyPart(row.variant) === v;
          candidates.set(row.id, {
            ...row,
            match_score: exactPlayer && sameVariant ? 92 : 70,
            match_reason: exactPlayer ? 'same_set_player' : 'similar_player_in_set'
          });
        }
      }
    }

    // 3. Fallback: exact card number + player across any set when season/set is blank
    if (!s && !sn && p.length >= 2) {
      const rows = db
        .prepare('SELECT * FROM cards WHERE lower(player) LIKE ? ORDER BY updated_at DESC LIMIT 5')
        .all(`%${p}%`);
      for (const row of rows) {
        if (!candidates.has(row.id)) {
          candidates.set(row.id, {
            ...row,
            match_score: 50,
            match_reason: 'player_other_set'
          });
        }
      }
    }

    return [...candidates.values()]
      .sort((a, b) => b.match_score - a.match_score)
      .slice(0, 5);
  }

  function listCards(filters = {}) {
    const where = [];
    const params = [];

    const view = filters.view || 'all';
    if (view === 'dupes') {
      where.push('qty > 1');
    } else if (view === 'trade') {
      where.push('(qty > 1 OR for_trade = 1)');
    } else if (view === 'rookies') {
      where.push('is_rookie = 1');
    } else if (view === 'hits') {
      where.push('(is_auto = 1 OR is_mem = 1 OR serial_number != \'\')');
    } else if (view === 'pc') {
      where.push('is_pc = 1');
    }

    if (filters.season) {
      where.push('season = ?');
      params.push(filters.season);
    }
    if (filters.set_name) {
      where.push('set_name = ?');
      params.push(filters.set_name);
    }
    if (filters.team) {
      where.push('team = ?');
      params.push(filters.team);
    }
    if (filters.location) {
      where.push('location = ?');
      params.push(filters.location);
    }

    if (filters.q) {
      const tokens = normalizeText(filters.q)
        .toLowerCase()
        .split(' ')
        .filter(Boolean);
      for (const token of tokens) {
        const cleanTok = token.replace(/^#/, '');
        where.push(`(
          lower(player) LIKE ?
          OR lower(card_number) LIKE ?
          OR lower(set_name) LIKE ?
          OR lower(season) LIKE ?
          OR lower(team) LIKE ?
          OR lower(variant) LIKE ?
          OR lower(location) LIKE ?
          OR lower(notes) LIKE ?
          OR lower(graded) LIKE ?
          OR lower(serial_number) LIKE ?
        )`);
        const like = `%${cleanTok}%`;
        params.push(like, like, like, like, like, like, like, like, like, like);
      }
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const sortMap = {
      updated: 'updated_at',
      player: 'lower(player)',
      season: 'season',
      set: 'lower(set_name)',
      number: 'COALESCE(card_number_num, 9999999), lower(card_number)',
      team: 'team',
      qty: 'qty',
      value: 'COALESCE(est_value, -1)',
      location: 'lower(location)'
    };
    const sortCol = sortMap[filters.sort] || 'updated_at';
    const dir = filters.dir === 'asc' ? 'ASC' : 'DESC';

    const limit = Math.min(Math.max(Number.parseInt(filters.limit ?? 500, 10) || 500, 1), 2000);
    const offset = Math.max(Number.parseInt(filters.offset ?? 0, 10) || 0, 0);

    const totalRow = db
      .prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(qty), 0) AS total_qty, COALESCE(SUM(CASE WHEN qty > 1 THEN qty - 1 ELSE 0 END), 0) AS extras FROM cards ${whereSql}`)
      .get(...params);

    const items = db
      .prepare(`SELECT * FROM cards ${whereSql} ORDER BY ${sortCol} ${dir}, id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);

    return {
      items,
      total: totalRow.count,
      total_qty: totalRow.total_qty,
      extras: totalRow.extras,
      limit,
      offset
    };
  }

  function getSummary() {
    const stats = db
      .prepare(`
        SELECT
          COUNT(*) AS unique_cards,
          COALESCE(SUM(qty), 0) AS total_cards,
          SUM(CASE WHEN qty > 1 THEN 1 ELSE 0 END) AS dupe_unique_cards,
          COALESCE(SUM(CASE WHEN qty > 1 THEN qty - 1 ELSE 0 END), 0) AS extra_copies,
          SUM(CASE WHEN is_rookie = 1 THEN 1 ELSE 0 END) AS rookies,
          SUM(CASE WHEN is_auto = 1 OR is_mem = 1 OR serial_number != '' THEN 1 ELSE 0 END) AS hits,
          SUM(CASE WHEN is_pc = 1 THEN 1 ELSE 0 END) AS pc_cards,
          SUM(CASE WHEN for_trade = 1 OR qty > 1 THEN 1 ELSE 0 END) AS trade_eligible,
          COALESCE(SUM(COALESCE(est_value, 0) * qty), 0) AS total_value,
          COALESCE(SUM(CASE WHEN qty > 1 THEN COALESCE(est_value, 0) * (qty - 1) ELSE 0 END), 0) AS extras_value
        FROM cards
      `)
      .get();

    const setsCount = db
      .prepare("SELECT COUNT(DISTINCT season || '|' || set_name) AS c FROM cards WHERE set_name != ''")
      .get().c;

    const seasons = db
      .prepare("SELECT DISTINCT season FROM cards WHERE season != '' ORDER BY season DESC")
      .all()
      .map((r) => r.season);

    const sets = db
      .prepare("SELECT DISTINCT set_name FROM cards WHERE set_name != '' ORDER BY set_name ASC")
      .all()
      .map((r) => r.set_name);

    const locations = db
      .prepare("SELECT DISTINCT location FROM cards WHERE location != '' ORDER BY location ASC")
      .all()
      .map((r) => r.location);

    const teams = db
      .prepare("SELECT DISTINCT team FROM cards WHERE team != '' ORDER BY team ASC")
      .all()
      .map((r) => r.team);

    const variants = db
      .prepare("SELECT DISTINCT variant FROM cards WHERE variant != '' ORDER BY variant ASC")
      .all()
      .map((r) => r.variant);

    // Recent player->team map for smart autofill while typing
    const players = db
      .prepare(`
        SELECT player, team, MAX(updated_at) AS last_used
        FROM cards
        GROUP BY lower(player)
        ORDER BY last_used DESC
        LIMIT 500
      `)
      .all()
      .map((r) => ({ player: r.player, team: r.team }));

    const recent = db
      .prepare('SELECT * FROM cards ORDER BY updated_at DESC LIMIT 6')
      .all();

    return {
      stats: {
        unique_cards: stats.unique_cards || 0,
        total_cards: stats.total_cards || 0,
        dupe_unique_cards: stats.dupe_unique_cards || 0,
        extra_copies: stats.extra_copies || 0,
        rookies: stats.rookies || 0,
        hits: stats.hits || 0,
        pc_cards: stats.pc_cards || 0,
        trade_eligible: stats.trade_eligible || 0,
        sets_count: setsCount || 0,
        total_value: Math.round((stats.total_value || 0) * 100) / 100,
        extras_value: Math.round((stats.extras_value || 0) * 100) / 100
      },
      facets: { seasons, sets, locations, teams, variants, players },
      recent
    };
  }

  function getSetsOverview() {
    const groups = db
      .prepare(`
        SELECT
          season,
          set_name,
          COUNT(*) AS unique_cards,
          COALESCE(SUM(qty), 0) AS total_cards,
          COALESCE(SUM(CASE WHEN qty > 1 THEN qty - 1 ELSE 0 END), 0) AS extra_copies,
          SUM(CASE WHEN qty > 1 THEN 1 ELSE 0 END) AS dupe_unique_cards,
          SUM(CASE WHEN is_rookie = 1 THEN 1 ELSE 0 END) AS rookies,
          MAX(card_number_num) AS max_card_num
        FROM cards
        GROUP BY season, set_name
        ORDER BY season DESC, set_name ASC
      `)
      .all();

    const cardsBySetStmt = db.prepare(`
      SELECT id, card_number, card_number_num, player, team, variant, qty, is_rookie
      FROM cards
      WHERE season = ? AND set_name = ?
      ORDER BY COALESCE(card_number_num, 9999999), lower(card_number), lower(player)
    `);

    return groups.map((g) => ({
      ...g,
      cards: cardsBySetStmt.all(g.season, g.set_name)
    }));
  }

  function bulkUpdate(ids, patch) {
    const validIds = (ids || []).map((x) => Number(x)).filter(Number.isInteger);
    if (!validIds.length) return 0;

    const allowed = {};
    if (typeof patch.location === 'string') allowed.location = normalizeText(patch.location);
    if (typeof patch.condition === 'string' && patch.condition) allowed.condition = normalizeText(patch.condition);
    if (typeof patch.is_pc === 'boolean' || patch.is_pc === 0 || patch.is_pc === 1) {
      allowed.is_pc = patch.is_pc ? 1 : 0;
    }
    if (typeof patch.for_trade === 'boolean' || patch.for_trade === 0 || patch.for_trade === 1) {
      allowed.for_trade = patch.for_trade ? 1 : 0;
    }

    const keys = Object.keys(allowed);
    if (!keys.length) return 0;

    const now = new Date().toISOString();
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    const vals = keys.map((k) => allowed[k]);
    const placeholders = validIds.map(() => '?').join(',');

    const stmt = db.prepare(`UPDATE cards SET ${sets}, updated_at = ? WHERE id IN (${placeholders})`);
    const info = stmt.run(...vals, now, ...validIds);
    return info.changes;
  }

  function bulkDelete(ids) {
    const validIds = (ids || []).map((x) => Number(x)).filter(Number.isInteger);
    if (!validIds.length) return 0;
    const placeholders = validIds.map(() => '?').join(',');
    const info = db.prepare(`DELETE FROM cards WHERE id IN (${placeholders})`).run(...validIds);
    return info.changes;
  }

  function importCards(rows, { mergeDupes = true } = {}) {
    let created = 0;
    let incremented = 0;
    let skipped = 0;
    const errors = [];

    db.exec('BEGIN');
    try {
      for (let i = 0; i < rows.length; i++) {
        try {
          const result = addOrIncrementCard(rows[i], { mergeIfExists: mergeDupes });
          if (result.action === 'created') created++;
          else incremented++;
        } catch (err) {
          skipped++;
          errors.push({ row: i + 1, message: err.message });
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return { created, incremented, skipped, errors };
  }

  function exportAll() {
    return db
      .prepare('SELECT * FROM cards ORDER BY season DESC, set_name ASC, COALESCE(card_number_num, 9999999), lower(card_number), lower(player)')
      .all();
  }

  function close() {
    db.close();
  }

  return {
    db,
    getCard,
    addOrIncrementCard,
    updateCard,
    adjustQty,
    deleteCard,
    restoreCard,
    findMatches,
    listCards,
    getSummary,
    getSetsOverview,
    bulkUpdate,
    bulkDelete,
    importCards,
    exportAll,
    close
  };
}
