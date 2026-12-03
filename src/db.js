import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_SETTINGS,
  FIELD_LIST_META,
  NHL_TEAMS,
  analyzeSerial,
  evaluateProtectionRules,
  formatProtection,
  getMemberStockDefault,
  inferCardFormat,
  inferSetFamily,
  parseLegacyProtection,
  parsePlayersList,
  parseTeamsList
} from '../public/shared-data.js';
import { parseChecklistText } from './checklist-parser.js';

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
    normalizeKeyPart(card.subset),
    normalizeKeyPart(normalizeCardNumber(card.card_number)),
    normalizeKeyPart(card.player),
    normalizeKeyPart(card.variant || 'Base'),
    normalizeKeyPart(card.serial_number),
    normalizeKeyPart(card.graded),
    normalizeKeyPart(card.plate_color),
    normalizeKeyPart(card.split_group)
  ];
  return parts.join('|');
}

export function hydrateCardRow(row) {
  if (!row) return null;
  let players = [];
  let teams = [];
  try {
    players = JSON.parse(row.players_json || '[]');
  } catch {
    players = [];
  }
  if (!players.length && row.player) {
    players = parsePlayersList(row.player);
  }
  try {
    teams = JSON.parse(row.teams_json || '[]');
  } catch {
    teams = [];
  }
  if (!teams.length && row.team) {
    teams = parseTeamsList(row.team);
  }
  let flaws = [];
  try {
    flaws = JSON.parse(row.flaws_json || '[]');
    if (!Array.isArray(flaws)) flaws = [];
  } catch {
    flaws = [];
  }
  const jersey_number = row.jersey_number || '';
  const serialAnalysis = analyzeSerial(row.serial_number, jersey_number);
  return {
    ...row,
    jersey_number,
    needs_triage: row.needs_triage ? 1 : 0,
    serial_badges: serialAnalysis.badges,
    is_special_serial: serialAnalysis.badges.length > 0,
    players,
    teams,
    flaws,
    status: row.status || 'Owned',
    needs_upgrade: Boolean(
      row.target_protection &&
      row.target_protection !== row.holder &&
      row.target_protection !== row.sleeve &&
      row.target_protection !== row.protection
    )
  };
}

export function sanitizeCardInput(raw, settings = DEFAULT_SETTINGS, { isUpdate = false } = {}) {
  const base = settings?.base_defaults || DEFAULT_SETTINGS.base_defaults;
  const players = parsePlayersList(raw.players?.length ? raw.players : raw.player);
  if (!players.length) {
    throw new Error('Player name is required.');
  }
  const player = players.join(' / ');
  const teams = parseTeamsList(raw.teams?.length ? raw.teams : raw.team);
  const team = teams.join(' / ');

  const season = normalizeText(raw.season);
  const set_name = normalizeText(raw.set_name);
  const set_family = inferSetFamily(set_name, raw.set_family);
  const subset = normalizeText(raw.subset);
  const card_number = normalizeCardNumber(raw.card_number);
  const card_number_num = extractCardNumInt(card_number);
  const variant = normalizeText(raw.variant) || 'Base';
  const is_plate = raw.is_plate ? 1 : 0;
  const plate_color = is_plate ? normalizeText(raw.plate_color) : '';
  const finish = normalizeText(raw.finish);
  const patch_type = normalizeText(raw.patch_type);
  const sig_variation = normalizeText(raw.sig_variation);
  let serial_number = normalizeText(raw.serial_number);
  if (is_plate && !serial_number) {
    serial_number = '1/1';
  }
  const jersey_number = normalizeText(raw.jersey_number).replace(/^#/, '');
  const needs_triage = raw.needs_triage ? 1 : 0;
  const graded = normalizeText(raw.graded);

  const setMemory =
    settings?.set_stock_memory?.[set_name.toLowerCase()] || getMemberStockDefault(set_name);

  let material = normalizeText(raw.material);
  if (!material && !isUpdate) {
    if (is_plate) material = 'Printing Plate';
    else if (setMemory?.material) material = setMemory.material;
    else material = base.material || 'Standard';
  } else if (!material) {
    material = is_plate ? 'Printing Plate' : base.material || 'Standard';
  }

  let thickness_pt = Number.parseInt(raw.thickness_pt, 10);
  if (!Number.isFinite(thickness_pt) || thickness_pt <= 0) {
    if (!isUpdate && setMemory?.thickness_pt) thickness_pt = Number(setMemory.thickness_pt);
    else thickness_pt = Number(base.thickness_pt) || 35;
  }

  const condition = normalizeText(raw.condition) || base.condition || 'NM-MT';
  const location =
    raw.location !== undefined && raw.location !== null && String(raw.location).trim() !== ''
      ? normalizeText(raw.location)
      : !isUpdate
        ? normalizeText(base.location)
        : '';
  const notes = normalizeText(raw.notes);
  const card_format = inferCardFormat(players, normalizeText(raw.card_format));
  const distinct_reason = normalizeText(raw.distinct_reason);
  let split_group = normalizeText(raw.split_group);
  if (raw.forceSeparate && !split_group) {
    split_group = `distinct-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }
  const photo_front = normalizeText(raw.photo_front);
  const photo_back = normalizeText(raw.photo_back);

  const qtyRaw = Number.parseInt(raw.qty ?? 1, 10);
  const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;

  let est_value = null;
  if (raw.est_value !== '' && raw.est_value !== null && raw.est_value !== undefined) {
    const parsed = Number.parseFloat(String(raw.est_value).replace(/[$,]/g, ''));
    if (Number.isFinite(parsed) && parsed >= 0) {
      est_value = Math.round(parsed * 100) / 100;
    }
  }

  let paid_price = null;
  if (raw.paid_price !== '' && raw.paid_price !== null && raw.paid_price !== undefined) {
    const parsed = Number.parseFloat(String(raw.paid_price).replace(/[$,]/g, ''));
    if (Number.isFinite(parsed) && parsed >= 0) {
      paid_price = Math.round(parsed * 100) / 100;
    }
  }

  const rawStatus = normalizeText(raw.status);
  const status = ['Owned', 'Incoming', 'Want'].includes(rawStatus) ? rawStatus : 'Owned';
  const mail_note = normalizeText(raw.mail_note);
  const rawFlaws = Array.isArray(raw.flaws)
    ? raw.flaws
    : typeof raw.flaws_json === 'string'
      ? (() => {
          try {
            const p = JSON.parse(raw.flaws_json);
            return Array.isArray(p) ? p : [];
          } catch {
            return [];
          }
        })()
      : [];
  const flawsList = [...new Set(rawFlaws.map(normalizeText).filter(Boolean))];
  const flaws_json = JSON.stringify(flawsList);
  const grade_candidate = raw.grade_candidate ? 1 : 0;
  const grade_service = normalizeText(raw.grade_service);
  const source = normalizeText(raw.source);
  const binder_name = normalizeText(raw.binder_name);
  const bpNum = Number.parseInt(raw.binder_page, 10);
  const binder_page = binder_name && Number.isFinite(bpNum) && bpNum > 0 ? bpNum : null;
  const bsNum = Number.parseInt(raw.binder_slot, 10);
  const binder_slot = binder_name && binder_page && Number.isFinite(bsNum) && bsNum > 0 ? bsNum : null;

  const card = {
    season,
    set_name,
    set_family,
    subset,
    card_number,
    card_number_num,
    player,
    players_json: JSON.stringify(players),
    team,
    teams_json: JSON.stringify(teams),
    card_format,
    variant,
    serial_number,
    jersey_number,
    needs_triage,
    qty,
    is_rookie: raw.is_rookie ? 1 : 0,
    is_auto: raw.is_auto ? 1 : 0,
    is_mem: raw.is_mem ? 1 : 0,
    is_insert: raw.is_insert ? 1 : 0,
    is_pc: raw.is_pc ? 1 : 0,
    for_trade: raw.for_trade ? 1 : 0,
    is_fav: raw.is_fav ? 1 : 0,
    is_sentimental: raw.is_sentimental ? 1 : 0,
    is_blah: raw.is_blah ? 1 : 0,
    is_plate,
    plate_color,
    material,
    finish,
    patch_type,
    sig_variation,
    thickness_pt,
    condition,
    graded,
    location,
    est_value,
    notes,
    sleeve: '',
    holder: '',
    protection: '',
    target_protection: normalizeText(raw.target_protection),
    photo_front,
    photo_back,
    split_group,
    distinct_reason,
    status,
    mail_note,
    flaws_json,
    grade_candidate,
    grade_service,
    paid_price,
    source,
    binder_name,
    binder_page,
    binder_slot
  };

  // Resolve two-layer protection (Sleeve + Case/Holder) via composable Auto rules
  const evaluated = evaluateProtectionRules({ ...card, players }, settings);
  const rawSleeve = normalizeText(raw.sleeve);
  const rawHolder = normalizeText(raw.holder);
  const rawProt = normalizeText(raw.protection);

  if (rawSleeve || rawHolder) {
    card.sleeve = !rawSleeve || rawSleeve.toLowerCase() === 'auto' ? evaluated.sleeve : rawSleeve;
    card.holder = !rawHolder || rawHolder.toLowerCase() === 'auto' ? evaluated.holder : rawHolder;
  } else if (rawProt && rawProt.toLowerCase() !== 'auto') {
    const parsed = parseLegacyProtection(rawProt, evaluated.sleeve);
    card.sleeve = parsed.sleeve || evaluated.sleeve;
    card.holder = parsed.holder || 'None';
  } else {
    card.sleeve = evaluated.sleeve;
    card.holder = evaluated.holder;
  }

  if (graded && !rawHolder && (!rawProt || rawProt.toLowerCase() === 'auto')) {
    card.sleeve = 'None';
    card.holder = 'Graded Slab';
  }

  card.protection = formatProtection(card.sleeve, card.holder);

  if (raw.needs_upgrade && !card.target_protection) {
    if (evaluated.holder && evaluated.holder !== 'None' && evaluated.holder !== card.holder) {
      card.target_protection = evaluated.holder;
    } else if (evaluated.sleeve && evaluated.sleeve !== card.sleeve) {
      card.target_protection = evaluated.sleeve;
    }
  }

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
      set_family TEXT NOT NULL DEFAULT '',
      subset TEXT NOT NULL DEFAULT '',
      card_number TEXT NOT NULL DEFAULT '',
      card_number_num INTEGER,
      player TEXT NOT NULL,
      players_json TEXT NOT NULL DEFAULT '[]',
      team TEXT NOT NULL DEFAULT '',
      teams_json TEXT NOT NULL DEFAULT '[]',
      card_format TEXT NOT NULL DEFAULT 'Single',
      variant TEXT NOT NULL DEFAULT 'Base',
      serial_number TEXT NOT NULL DEFAULT '',
      jersey_number TEXT NOT NULL DEFAULT '',
      needs_triage INTEGER NOT NULL DEFAULT 0,
      qty INTEGER NOT NULL DEFAULT 1 CHECK (qty >= 1),
      is_rookie INTEGER NOT NULL DEFAULT 0,
      is_auto INTEGER NOT NULL DEFAULT 0,
      is_mem INTEGER NOT NULL DEFAULT 0,
      is_insert INTEGER NOT NULL DEFAULT 0,
      is_pc INTEGER NOT NULL DEFAULT 0,
      for_trade INTEGER NOT NULL DEFAULT 0,
      is_fav INTEGER NOT NULL DEFAULT 0,
      is_sentimental INTEGER NOT NULL DEFAULT 0,
      is_blah INTEGER NOT NULL DEFAULT 0,
      is_plate INTEGER NOT NULL DEFAULT 0,
      plate_color TEXT NOT NULL DEFAULT '',
      material TEXT NOT NULL DEFAULT 'Standard',
      finish TEXT NOT NULL DEFAULT '',
      patch_type TEXT NOT NULL DEFAULT '',
      sig_variation TEXT NOT NULL DEFAULT '',
      thickness_pt INTEGER NOT NULL DEFAULT 35,
      condition TEXT NOT NULL DEFAULT 'NM-MT',
      graded TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      est_value REAL,
      notes TEXT NOT NULL DEFAULT '',
      sleeve TEXT NOT NULL DEFAULT 'Inner Sleeve',
      holder TEXT NOT NULL DEFAULT 'None',
      protection TEXT NOT NULL DEFAULT 'Inner Sleeve',
      target_protection TEXT NOT NULL DEFAULT '',
      photo_front TEXT NOT NULL DEFAULT '',
      photo_back TEXT NOT NULL DEFAULT '',
      split_group TEXT NOT NULL DEFAULT '',
      distinct_reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Owned',
      mail_note TEXT NOT NULL DEFAULT '',
      flaws_json TEXT NOT NULL DEFAULT '[]',
      grade_candidate INTEGER NOT NULL DEFAULT 0,
      grade_service TEXT NOT NULL DEFAULT '',
      paid_price REAL,
      source TEXT NOT NULL DEFAULT '',
      binder_name TEXT NOT NULL DEFAULT '',
      binder_page INTEGER,
      binder_slot INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS card_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id INTEGER NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS card_value_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id INTEGER NOT NULL,
      value REAL NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trade_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      partner TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Draft',
      notes TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rip_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      product TEXT NOT NULL DEFAULT '',
      cost REAL,
      date TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      card_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS checklists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      player TEXT NOT NULL DEFAULT '',
      season TEXT NOT NULL DEFAULT '',
      set_name TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Safe non-destructive migration for existing v1 databases
  const existingCols = new Set(db.prepare('PRAGMA table_info(cards)').all().map((c) => c.name));
  const migrations = [
    ['set_family', "TEXT NOT NULL DEFAULT ''"],
    ['subset', "TEXT NOT NULL DEFAULT ''"],
    ['players_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['teams_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['card_format', "TEXT NOT NULL DEFAULT 'Single'"],
    ['is_plate', 'INTEGER NOT NULL DEFAULT 0'],
    ['plate_color', "TEXT NOT NULL DEFAULT ''"],
    ['material', "TEXT NOT NULL DEFAULT 'Standard'"],
    ['finish', "TEXT NOT NULL DEFAULT ''"],
    ['patch_type', "TEXT NOT NULL DEFAULT ''"],
    ['sig_variation', "TEXT NOT NULL DEFAULT ''"],
    ['is_fav', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_sentimental', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_blah', 'INTEGER NOT NULL DEFAULT 0'],
    ['thickness_pt', 'INTEGER NOT NULL DEFAULT 35'],
    ['sleeve', "TEXT NOT NULL DEFAULT ''"],
    ['holder', "TEXT NOT NULL DEFAULT ''"],
    ['protection', "TEXT NOT NULL DEFAULT 'Inner Sleeve'"],
    ['target_protection', "TEXT NOT NULL DEFAULT ''"],
    ['photo_front', "TEXT NOT NULL DEFAULT ''"],
    ['photo_back', "TEXT NOT NULL DEFAULT ''"],
    ['split_group', "TEXT NOT NULL DEFAULT ''"],
    ['distinct_reason', "TEXT NOT NULL DEFAULT ''"],
    ['status', "TEXT NOT NULL DEFAULT 'Owned'"],
    ['mail_note', "TEXT NOT NULL DEFAULT ''"],
    ['flaws_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['grade_candidate', 'INTEGER NOT NULL DEFAULT 0'],
    ['grade_service', "TEXT NOT NULL DEFAULT ''"],
    ['paid_price', 'REAL'],
    ['source', "TEXT NOT NULL DEFAULT ''"],
    ['binder_name', "TEXT NOT NULL DEFAULT ''"],
    ['binder_page', 'INTEGER'],
    ['binder_slot', 'INTEGER'],
    ['jersey_number', "TEXT NOT NULL DEFAULT ''"],
    ['needs_triage', 'INTEGER NOT NULL DEFAULT 0']
  ];
  for (const [col, def] of migrations) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE cards ADD COLUMN ${col} ${def}`);
    }
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_cards_fingerprint ON cards(fingerprint);
    CREATE INDEX IF NOT EXISTS idx_cards_set ON cards(season, set_name, card_number_num, card_number);
    CREATE INDEX IF NOT EXISTS idx_cards_family ON cards(season, set_family, set_name);
    CREATE INDEX IF NOT EXISTS idx_cards_player ON cards(player);
    CREATE INDEX IF NOT EXISTS idx_cards_team ON cards(team);
    CREATE INDEX IF NOT EXISTS idx_cards_qty ON cards(qty);
    CREATE INDEX IF NOT EXISTS idx_cards_location ON cards(location);
    CREATE INDEX IF NOT EXISTS idx_cards_material ON cards(material);
    CREATE INDEX IF NOT EXISTS idx_cards_pt ON cards(thickness_pt);
    CREATE INDEX IF NOT EXISTS idx_cards_status ON cards(status);
    CREATE INDEX IF NOT EXISTS idx_cards_binder ON cards(binder_name, binder_page, binder_slot);
    CREATE INDEX IF NOT EXISTS idx_cards_updated ON cards(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cards_triage ON cards(needs_triage);
    CREATE INDEX IF NOT EXISTS idx_history_card ON card_history(card_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_value_history_card ON card_value_history(card_id, recorded_at ASC, id ASC);
  `);

  // Backfill set_family for any pre-existing rows
  const missingFam = db
    .prepare("SELECT id, set_name FROM cards WHERE set_family = '' AND set_name != ''")
    .all();
  if (missingFam.length) {
    const backfillStmt = db.prepare('UPDATE cards SET set_family = ? WHERE id = ?');
    db.exec('BEGIN');
    try {
      for (const r of missingFam) {
        backfillStmt.run(inferSetFamily(r.set_name), r.id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // Backfill sleeve & holder for any pre-existing rows
  const missingProt = db
    .prepare("SELECT id, protection, material, thickness_pt FROM cards WHERE sleeve = '' AND holder = ''")
    .all();
  if (missingProt.length) {
    const backfillProtStmt = db.prepare('UPDATE cards SET sleeve = ?, holder = ?, protection = ? WHERE id = ?');
    db.exec('BEGIN');
    try {
      for (const r of missingProt) {
        const defaultSleeve = r.material === 'Chrome' || (r.thickness_pt || 35) >= 55 ? 'Outer Sleeve' : 'Inner Sleeve';
        const parsed = parseLegacyProtection(r.protection, defaultSleeve);
        const s = parsed.sleeve || defaultSleeve;
        const h = parsed.holder || 'None';
        backfillProtStmt.run(s, h, formatProtection(s, h), r.id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // Settings helpers
  const getSettingStmt = db.prepare('SELECT value FROM settings WHERE key = ?');
  const setSettingStmt = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  const DEFAULT_GRAIL_SHELF = { theme: 'wood', title: 'My Grail Shelf', slots: [] };
  const DEFAULT_CARD_ROSTER = {
    name: 'My Card Roster',
    slots: { LW: null, C: null, RW: null, LD: null, RD: null, G: null }
  };

  function sanitizeGrailShelf(raw, fallback = DEFAULT_GRAIL_SHELF) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const theme = normalizeText(src.theme) || fallback.theme || 'wood';
    const title = normalizeText(src.title) || fallback.title || 'My Grail Shelf';
    const rawSlots = Array.isArray(src.slots) ? src.slots : fallback.slots || [];
    const slots = [
      ...new Set(
        rawSlots
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0)
      )
    ].slice(0, 12);
    return { theme, title, slots };
  }

  function sanitizeCardRoster(raw, fallback = DEFAULT_CARD_ROSTER) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const name = normalizeText(src.name) || fallback.name || 'My Card Roster';
    const rawSlots = src.slots && typeof src.slots === 'object' ? src.slots : fallback.slots || {};
    const slots = {};
    for (const pos of ['LW', 'C', 'RW', 'LD', 'RD', 'G']) {
      const val = rawSlots[pos];
      if (val === null || val === undefined || val === '') {
        slots[pos] = null;
      } else {
        const n = Number(val);
        slots[pos] = Number.isInteger(n) && n > 0 ? n : null;
      }
    }
    return { name, slots };
  }

  function getSettings() {
    const row = getSettingStmt.get('app_settings');
    if (!row) {
      return {
        ...structuredClone(DEFAULT_SETTINGS),
        smart_folders: [],
        box_capacities: {},
        grail_shelf: structuredClone(DEFAULT_GRAIL_SHELF),
        card_roster: structuredClone(DEFAULT_CARD_ROSTER)
      };
    }
    try {
      const parsed = JSON.parse(row.value);
      const rawFieldLists = parsed.field_lists && typeof parsed.field_lists === 'object' ? parsed.field_lists : {};
      const field_lists = {};
      for (const [k, meta] of Object.entries(FIELD_LIST_META)) {
        if (Array.isArray(rawFieldLists[k])) {
          field_lists[k] = rawFieldLists[k];
        } else if (k === 'sig_variations' && Array.isArray(parsed.sig_variations)) {
          field_lists[k] = [...new Set([...meta.defaults, ...parsed.sig_variations])];
        } else {
          field_lists[k] = [...meta.defaults];
        }
      }
      return {
        base_defaults: { ...DEFAULT_SETTINGS.base_defaults, ...(parsed.base_defaults || {}) },
        protection_rules: Array.isArray(parsed.protection_rules)
          ? parsed.protection_rules
          : structuredClone(DEFAULT_SETTINGS.protection_rules),
        pinned_pcs: Array.isArray(parsed.pinned_pcs) ? parsed.pinned_pcs : [],
        supplies: parsed.supplies && typeof parsed.supplies === 'object' ? parsed.supplies : {},
        sig_variations: field_lists.sig_variations,
        field_lists,
        set_ranges: parsed.set_ranges && typeof parsed.set_ranges === 'object' ? parsed.set_ranges : {},
        rainbows: Array.isArray(parsed.rainbows) ? parsed.rainbows : [],
        binders: Array.isArray(parsed.binders) ? parsed.binders : [],
        box_codes: parsed.box_codes && typeof parsed.box_codes === 'object' ? parsed.box_codes : {},
        smart_folders: Array.isArray(parsed.smart_folders) ? parsed.smart_folders : [],
        box_capacities: parsed.box_capacities && typeof parsed.box_capacities === 'object' ? parsed.box_capacities : {},
        grail_shelf: sanitizeGrailShelf(parsed.grail_shelf),
        card_roster: sanitizeCardRoster(parsed.card_roster),
        set_stock_memory: {
          ...DEFAULT_SETTINGS.set_stock_memory,
          ...(parsed.set_stock_memory || {})
        }
      };
    } catch {
      return {
        ...structuredClone(DEFAULT_SETTINGS),
        smart_folders: [],
        box_capacities: {},
        grail_shelf: structuredClone(DEFAULT_GRAIL_SHELF),
        card_roster: structuredClone(DEFAULT_CARD_ROSTER)
      };
    }
  }

  function updateSettings(patch) {
    const current = getSettings();
    const nextFieldLists = { ...current.field_lists };
    if (patch.field_lists && typeof patch.field_lists === 'object') {
      for (const k of Object.keys(FIELD_LIST_META)) {
        if (Array.isArray(patch.field_lists[k])) {
          nextFieldLists[k] = [...new Set(patch.field_lists[k].map(normalizeText).filter(Boolean))];
        }
      }
    }
    if (Array.isArray(patch.sig_variations)) {
      nextFieldLists.sig_variations = [...new Set(patch.sig_variations.map(normalizeText).filter(Boolean))];
    }
    const nextBoxCaps =
      patch.box_capacities && typeof patch.box_capacities === 'object'
        ? { ...(current.box_capacities || {}) }
        : current.box_capacities || {};
    if (patch.box_capacities && typeof patch.box_capacities === 'object') {
      for (const [loc, rawCap] of Object.entries(patch.box_capacities)) {
        const cleanLoc = normalizeText(loc);
        if (!cleanLoc) continue;
        const capNum = Number.parseInt(rawCap, 10);
        if (Number.isFinite(capNum) && capNum > 0) {
          nextBoxCaps[cleanLoc] = capNum;
        }
      }
    }
    const next = {
      base_defaults: patch.base_defaults
        ? { ...current.base_defaults, ...patch.base_defaults }
        : current.base_defaults,
      protection_rules: Array.isArray(patch.protection_rules)
        ? patch.protection_rules
        : current.protection_rules,
      pinned_pcs: Array.isArray(patch.pinned_pcs)
        ? [...new Set(patch.pinned_pcs.map(normalizeText).filter(Boolean))]
        : current.pinned_pcs,
      supplies: patch.supplies && typeof patch.supplies === 'object' ? patch.supplies : current.supplies,
      sig_variations: nextFieldLists.sig_variations,
      field_lists: nextFieldLists,
      set_ranges:
        patch.set_ranges && typeof patch.set_ranges === 'object'
          ? { ...current.set_ranges, ...patch.set_ranges }
          : current.set_ranges,
      rainbows: Array.isArray(patch.rainbows) ? patch.rainbows : current.rainbows || [],
      binders: Array.isArray(patch.binders) ? patch.binders : current.binders || [],
      box_codes:
        patch.box_codes && typeof patch.box_codes === 'object'
          ? { ...(current.box_codes || {}), ...patch.box_codes }
          : current.box_codes || {},
      smart_folders: Array.isArray(patch.smart_folders) ? patch.smart_folders : current.smart_folders || [],
      box_capacities: nextBoxCaps,
      grail_shelf:
        patch.grail_shelf && typeof patch.grail_shelf === 'object'
          ? sanitizeGrailShelf(patch.grail_shelf, current.grail_shelf)
          : current.grail_shelf || structuredClone(DEFAULT_GRAIL_SHELF),
      card_roster:
        patch.card_roster && typeof patch.card_roster === 'object'
          ? sanitizeCardRoster(patch.card_roster, current.card_roster)
          : current.card_roster || structuredClone(DEFAULT_CARD_ROSTER),
      set_stock_memory:
        patch.set_stock_memory && typeof patch.set_stock_memory === 'object'
          ? { ...current.set_stock_memory, ...patch.set_stock_memory }
          : current.set_stock_memory
    };
    setSettingStmt.run('app_settings', JSON.stringify(next));
    return next;
  }

  function rememberSigVariation(sig) {
    const clean = normalizeText(sig);
    if (!clean) return;
    const current = getSettings();
    const list = current.field_lists.sig_variations || [];
    if (!list.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      list.push(clean);
      current.field_lists.sig_variations = list;
      current.sig_variations = list;
      setSettingStmt.run('app_settings', JSON.stringify(current));
    }
  }

  function countFieldValueUsage(listKey, value, settings) {
    const meta = FIELD_LIST_META[listKey];
    if (!meta) {
      throw Object.assign(new Error(`Unknown field list: ${listKey}`), { status: 400 });
    }
    const needle = normalizeKeyPart(value);
    const col = meta.column;
    let cardCount = db
      .prepare(`SELECT COUNT(*) AS c FROM cards WHERE lower(${col}) = ?`)
      .get(needle).c;

    if (listKey === 'sleeves' || listKey === 'holders') {
      const targetCount = db
        .prepare('SELECT COUNT(*) AS c FROM cards WHERE lower(target_protection) = ?')
        .get(needle).c;
      cardCount += targetCount;
    }

    let ruleRefs = 0;
    const base = settings.base_defaults || {};
    if (listKey === 'materials' && normalizeKeyPart(base.material) === needle) ruleRefs++;
    if (listKey === 'sleeves' && normalizeKeyPart(base.sleeve) === needle) ruleRefs++;
    if (listKey === 'holders' && normalizeKeyPart(base.holder) === needle) ruleRefs++;

    for (const r of settings.protection_rules || []) {
      if (listKey === 'materials' && normalizeKeyPart(r.match?.material) === needle) ruleRefs++;
      if (listKey === 'sleeves' && normalizeKeyPart(r.sleeve) === needle) ruleRefs++;
      if (listKey === 'holders' && normalizeKeyPart(r.holder) === needle) ruleRefs++;
    }

    return { usage_count: cardCount, rule_refs: ruleRefs };
  }

  function getFieldListsWithUsage() {
    const settings = getSettings();
    const result = {};
    for (const [listKey, meta] of Object.entries(FIELD_LIST_META)) {
      const configured = settings.field_lists[listKey] || [...meta.defaults];
      // Also surface any values already present on cards so nothing is ever hidden/orphaned
      const inDb = db
        .prepare(`SELECT DISTINCT ${meta.column} AS val FROM cards WHERE ${meta.column} != ''`)
        .all()
        .map((r) => r.val);
      const merged = [...configured];
      for (const v of inDb) {
        if (!merged.some((x) => normalizeKeyPart(x) === normalizeKeyPart(v))) {
          merged.push(v);
        }
      }

      const requiredMinOne = ['card_formats', 'materials', 'sleeves', 'holders'].includes(listKey);
      result[listKey] = {
        key: listKey,
        label: meta.label,
        column: meta.column,
        items: merged.map((val) => {
          const { usage_count, rule_refs } = countFieldValueUsage(listKey, val, settings);
          const isLastRequired = requiredMinOne && merged.length <= 1;
          return {
            value: val,
            usage_count,
            rule_refs,
            can_delete: usage_count === 0 && rule_refs === 0 && !isLastRequired
          };
        })
      };
    }
    return result;
  }

  function addFieldListValue(listKey, rawValue) {
    const meta = FIELD_LIST_META[listKey];
    if (!meta) throw Object.assign(new Error(`Unknown field list: ${listKey}`), { status: 400 });
    const clean = normalizeText(rawValue);
    if (!clean) throw Object.assign(new Error('Value cannot be empty.'), { status: 400 });

    const settings = getSettings();
    const list = [...(settings.field_lists[listKey] || meta.defaults)];
    if (list.some((x) => normalizeKeyPart(x) === normalizeKeyPart(clean))) {
      throw Object.assign(new Error(`"${clean}" already exists in ${meta.label}.`), { status: 409 });
    }
    list.push(clean);
    updateSettings({ field_lists: { ...settings.field_lists, [listKey]: list } });
    return { value: clean, lists: getFieldListsWithUsage() };
  }

  function deleteFieldListValue(listKey, rawValue) {
    const meta = FIELD_LIST_META[listKey];
    if (!meta) throw Object.assign(new Error(`Unknown field list: ${listKey}`), { status: 400 });
    const clean = normalizeText(rawValue);
    if (!clean) throw Object.assign(new Error('Value is required.'), { status: 400 });

    const settings = getSettings();
    const { usage_count, rule_refs } = countFieldValueUsage(listKey, clean, settings);
    if (usage_count > 0) {
      throw Object.assign(
        new Error(
          `Cannot delete "${clean}": ${usage_count} card${usage_count === 1 ? '' : 's'} currently use it. Reassign or rename it first to prevent orphan data.`
        ),
        { status: 409 }
      );
    }
    if (rule_refs > 0) {
      throw Object.assign(
        new Error(
          `Cannot delete "${clean}": it is referenced by your Base Defaults or Auto-Protection Rules. Update those rules first.`
        ),
        { status: 409 }
      );
    }

    const list = [...(settings.field_lists[listKey] || meta.defaults)];
    const requiredMinOne = ['card_formats', 'materials', 'sleeves', 'holders'].includes(listKey);
    const nextList = list.filter((x) => normalizeKeyPart(x) !== normalizeKeyPart(clean));
    if (requiredMinOne && nextList.length < 1) {
      throw Object.assign(new Error(`${meta.label} must keep at least one option.`), { status: 409 });
    }
    updateSettings({ field_lists: { ...settings.field_lists, [listKey]: nextList } });
    return { deleted: clean, lists: getFieldListsWithUsage() };
  }

  function renameFieldListValue(listKey, rawOld, rawNew) {
    const meta = FIELD_LIST_META[listKey];
    if (!meta) throw Object.assign(new Error(`Unknown field list: ${listKey}`), { status: 400 });
    const oldVal = normalizeText(rawOld);
    const newVal = normalizeText(rawNew);
    if (!oldVal || !newVal) {
      throw Object.assign(new Error('Both old and new values are required.'), { status: 400 });
    }
    if (oldVal === newVal) {
      return { renamed: 0, lists: getFieldListsWithUsage() };
    }

    const settings = getSettings();
    const col = meta.column;
    const now = new Date().toISOString();
    let updatedCards = 0;

    db.exec('BEGIN');
    try {
      const info = db
        .prepare(`UPDATE cards SET ${col} = ?, updated_at = ? WHERE lower(${col}) = ?`)
        .run(newVal, now, normalizeKeyPart(oldVal));
      updatedCards = info.changes;

      if (listKey === 'sleeves' || listKey === 'holders') {
        db.prepare('UPDATE cards SET target_protection = ?, updated_at = ? WHERE lower(target_protection) = ?')
          .run(newVal, now, normalizeKeyPart(oldVal));
        const affected = db
          .prepare(`SELECT id, sleeve, holder FROM cards WHERE lower(${col}) = ?`)
          .all(normalizeKeyPart(newVal));
        const syncProt = db.prepare('UPDATE cards SET protection = ? WHERE id = ?');
        for (const r of affected) {
          syncProt.run(formatProtection(r.sleeve, r.holder), r.id);
        }
      }

      // Update list & any matching base_defaults / protection_rules
      const list = [...(settings.field_lists[listKey] || meta.defaults)];
      const nextList = [];
      for (const item of list) {
        const replaced = normalizeKeyPart(item) === normalizeKeyPart(oldVal) ? newVal : item;
        if (!nextList.some((x) => normalizeKeyPart(x) === normalizeKeyPart(replaced))) {
          nextList.push(replaced);
        }
      }
      if (!nextList.some((x) => normalizeKeyPart(x) === normalizeKeyPart(newVal))) {
        nextList.push(newVal);
      }

      const nextBase = { ...settings.base_defaults };
      if (listKey === 'materials' && normalizeKeyPart(nextBase.material) === normalizeKeyPart(oldVal)) {
        nextBase.material = newVal;
      }
      if (listKey === 'sleeves' && normalizeKeyPart(nextBase.sleeve) === normalizeKeyPart(oldVal)) {
        nextBase.sleeve = newVal;
      }
      if (listKey === 'holders' && normalizeKeyPart(nextBase.holder) === normalizeKeyPart(oldVal)) {
        nextBase.holder = newVal;
      }

      const nextRules = (settings.protection_rules || []).map((r) => {
        const copy = structuredClone(r);
        if (listKey === 'materials' && normalizeKeyPart(copy.match?.material) === normalizeKeyPart(oldVal)) {
          copy.match.material = newVal;
        }
        if (listKey === 'sleeves' && normalizeKeyPart(copy.sleeve) === normalizeKeyPart(oldVal)) {
          copy.sleeve = newVal;
        }
        if (listKey === 'holders' && normalizeKeyPart(copy.holder) === normalizeKeyPart(oldVal)) {
          copy.holder = newVal;
        }
        return copy;
      });

      updateSettings({
        base_defaults: nextBase,
        protection_rules: nextRules,
        field_lists: { ...settings.field_lists, [listKey]: nextList }
      });

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return { renamed: updatedCards, from: oldVal, to: newVal, lists: getFieldListsWithUsage() };
  }

  function rememberSetStock(setName, material, thicknessPt) {
    const key = normalizeKeyPart(setName);
    if (!key || material === 'Printing Plate' || material === 'Relic / Patch') return;
    const current = getSettings();
    current.set_stock_memory[key] = {
      material: material || 'Standard',
      thickness_pt: Number(thicknessPt) || 35
    };
    setSettingStmt.run('app_settings', JSON.stringify(current));
  }

  const stmts = {
    getById: db.prepare('SELECT * FROM cards WHERE id = ?'),
    getByFingerprint: db.prepare('SELECT * FROM cards WHERE fingerprint = ? LIMIT 1'),
    insertHistory: db.prepare('INSERT INTO card_history (card_id, summary, created_at) VALUES (?, ?, ?)'),
    getHistory: db.prepare('SELECT id, card_id, summary, created_at FROM card_history WHERE card_id = ? ORDER BY id DESC LIMIT 40'),
    insertValueHistory: db.prepare(
      'INSERT INTO card_value_history (card_id, value, note, recorded_at) VALUES (?, ?, ?, ?)'
    ),
    getValueHistory: db.prepare(
      'SELECT id, card_id, value, note, recorded_at FROM card_value_history WHERE card_id = ? ORDER BY recorded_at ASC, id ASC'
    ),
    insert: db.prepare(`
      INSERT INTO cards (
        fingerprint, season, set_name, set_family, subset, card_number, card_number_num,
        player, players_json, team, teams_json, card_format,
        variant, serial_number, jersey_number, needs_triage, qty,
        is_rookie, is_auto, is_mem, is_insert, is_pc, for_trade,
        is_fav, is_sentimental, is_blah,
        is_plate, plate_color, material, finish, patch_type, sig_variation, thickness_pt,
        condition, graded, location, est_value, notes,
        sleeve, holder, protection, target_protection, photo_front, photo_back, split_group, distinct_reason,
        status, mail_note, flaws_json, grade_candidate, grade_service, paid_price, source,
        binder_name, binder_page, binder_slot,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?
      )
    `),
    incrementQty: db.prepare('UPDATE cards SET qty = qty + ?, updated_at = ? WHERE id = ?'),
    setQty: db.prepare('UPDATE cards SET qty = ?, updated_at = ? WHERE id = ?'),
    deleteById: db.prepare('DELETE FROM cards WHERE id = ?'),
    updateFull: db.prepare(`
      UPDATE cards SET
        fingerprint = ?, season = ?, set_name = ?, set_family = ?, subset = ?, card_number = ?, card_number_num = ?,
        player = ?, players_json = ?, team = ?, teams_json = ?, card_format = ?,
        variant = ?, serial_number = ?, jersey_number = ?, needs_triage = ?, qty = ?,
        is_rookie = ?, is_auto = ?, is_mem = ?, is_insert = ?, is_pc = ?, for_trade = ?,
        is_fav = ?, is_sentimental = ?, is_blah = ?,
        is_plate = ?, plate_color = ?, material = ?, finish = ?, patch_type = ?, sig_variation = ?, thickness_pt = ?,
        condition = ?, graded = ?, location = ?, est_value = ?, notes = ?,
        sleeve = ?, holder = ?, protection = ?, target_protection = ?, photo_front = ?, photo_back = ?, split_group = ?, distinct_reason = ?,
        status = ?, mail_note = ?, flaws_json = ?, grade_candidate = ?, grade_service = ?, paid_price = ?, source = ?,
        binder_name = ?, binder_page = ?, binder_slot = ?,
        updated_at = ?
      WHERE id = ?
    `)
  };

  function addCardHistory(cardId, summary, timestamp = new Date().toISOString()) {
    if (!cardId || !summary) return;
    stmts.insertHistory.run(Number(cardId), String(summary), timestamp);
  }

  function getCardHistory(cardId) {
    return stmts.getHistory.all(Number(cardId));
  }

  function getCard(id) {
    return hydrateCardRow(stmts.getById.get(Number(id)));
  }

  function addOrIncrementCard(raw, { mergeIfExists = true } = {}) {
    const settings = getSettings();
    const clean = sanitizeCardInput(raw, settings, { isUpdate: false });
    const now = new Date().toISOString();

    if (mergeIfExists && !clean.split_group && !raw.forceSeparate) {
      const existing = stmts.getByFingerprint.get(clean.fingerprint);
      if (existing) {
        const previousQty = existing.qty;
        stmts.incrementQty.run(clean.qty, now, existing.id);
        addCardHistory(existing.id, `Merged +${clean.qty} copy (${previousQty} → ${previousQty + clean.qty})`, now);
        return {
          action: 'incremented',
          previousQty,
          delta: clean.qty,
          card: hydrateCardRow(stmts.getById.get(existing.id))
        };
      }
    }

    const res = stmts.insert.run(
      clean.fingerprint,
      clean.season,
      clean.set_name,
      clean.set_family,
      clean.subset,
      clean.card_number,
      clean.card_number_num,
      clean.player,
      clean.players_json,
      clean.team,
      clean.teams_json,
      clean.card_format,
      clean.variant,
      clean.serial_number,
      clean.jersey_number,
      clean.needs_triage,
      clean.qty,
      clean.is_rookie,
      clean.is_auto,
      clean.is_mem,
      clean.is_insert,
      clean.is_pc,
      clean.for_trade,
      clean.is_fav,
      clean.is_sentimental,
      clean.is_blah,
      clean.is_plate,
      clean.plate_color,
      clean.material,
      clean.finish,
      clean.patch_type,
      clean.sig_variation,
      clean.thickness_pt,
      clean.condition,
      clean.graded,
      clean.location,
      clean.est_value,
      clean.notes,
      clean.sleeve,
      clean.holder,
      clean.protection,
      clean.target_protection,
      clean.photo_front,
      clean.photo_back,
      clean.split_group,
      clean.distinct_reason,
      clean.status,
      clean.mail_note,
      clean.flaws_json,
      clean.grade_candidate,
      clean.grade_service,
      clean.paid_price,
      clean.source,
      clean.binder_name,
      clean.binder_page,
      clean.binder_slot,
      now,
      now
    );

    const newId = Number(res.lastInsertRowid);
    const createdParts = [`Logged as ${clean.status} (×${clean.qty})`];
    if (clean.protection) createdParts.push(clean.protection);
    if (clean.location) createdParts.push(`in ${clean.location}`);
    if (clean.distinct_reason) createdParts.push(`Not a Dupe: ${clean.distinct_reason}`);
    addCardHistory(newId, createdParts.join(' · '), now);

    if (raw.material || raw.thickness_pt) {
      rememberSetStock(clean.set_name, clean.material, clean.thickness_pt);
    }
    if (clean.sig_variation) {
      rememberSigVariation(clean.sig_variation);
    }

    return {
      action: 'created',
      previousQty: 0,
      delta: clean.qty,
      card: hydrateCardRow(stmts.getById.get(newId))
    };
  }

  function updateCard(id, raw) {
    const existing = stmts.getById.get(Number(id));
    if (!existing) return null;
    const settings = getSettings();
    const merged = { ...existing, ...raw };
    if (raw.set_name !== undefined && raw.set_family === undefined && raw.set_name !== existing.set_name) {
      merged.set_family = '';
    }
    if (raw.protection !== undefined && raw.sleeve === undefined && raw.holder === undefined) {
      merged.sleeve = '';
      merged.holder = '';
    }
    const clean = sanitizeCardInput(merged, settings, { isUpdate: true });
    const now = new Date().toISOString();
    stmts.updateFull.run(
      clean.fingerprint,
      clean.season,
      clean.set_name,
      clean.set_family,
      clean.subset,
      clean.card_number,
      clean.card_number_num,
      clean.player,
      clean.players_json,
      clean.team,
      clean.teams_json,
      clean.card_format,
      clean.variant,
      clean.serial_number,
      clean.jersey_number,
      clean.needs_triage,
      clean.qty,
      clean.is_rookie,
      clean.is_auto,
      clean.is_mem,
      clean.is_insert,
      clean.is_pc,
      clean.for_trade,
      clean.is_fav,
      clean.is_sentimental,
      clean.is_blah,
      clean.is_plate,
      clean.plate_color,
      clean.material,
      clean.finish,
      clean.patch_type,
      clean.sig_variation,
      clean.thickness_pt,
      clean.condition,
      clean.graded,
      clean.location,
      clean.est_value,
      clean.notes,
      clean.sleeve,
      clean.holder,
      clean.protection,
      clean.target_protection,
      clean.photo_front,
      clean.photo_back,
      clean.split_group,
      clean.distinct_reason,
      clean.status,
      clean.mail_note,
      clean.flaws_json,
      clean.grade_candidate,
      clean.grade_service,
      clean.paid_price,
      clean.source,
      clean.binder_name,
      clean.binder_page,
      clean.binder_slot,
      now,
      existing.id
    );

    // Record meaningful audit trail diffs
    const diffs = [];
    if ((existing.status || 'Owned') !== clean.status) {
      diffs.push(`Status: ${existing.status || 'Owned'} → ${clean.status}`);
    }
    if ((existing.location || '') !== clean.location) {
      diffs.push(`Moved: ${existing.location || 'Unassigned'} → ${clean.location || 'Unassigned'}`);
    }
    if ((existing.protection || '') !== clean.protection) {
      diffs.push(`Protection: ${existing.protection || 'None'} → ${clean.protection || 'None'}`);
    }
    if (existing.qty !== clean.qty) {
      diffs.push(`Qty: ×${existing.qty} → ×${clean.qty}`);
    }
    if ((existing.binder_name || '') !== clean.binder_name || existing.binder_page !== clean.binder_page || existing.binder_slot !== clean.binder_slot) {
      const dest = clean.binder_name ? `${clean.binder_name} Pg ${clean.binder_page} Slot ${clean.binder_slot}` : 'Removed from binder';
      diffs.push(`Binder: ${dest}`);
    }
    if (existing.grade_candidate !== clean.grade_candidate) {
      diffs.push(clean.grade_candidate ? `Flagged as Grade Candidate (${clean.grade_service || 'Any'})` : 'Unflagged Grade Candidate');
    }
    if (diffs.length) {
      addCardHistory(existing.id, diffs.join(' · '), now);
    }

    if (clean.sig_variation) {
      rememberSigVariation(clean.sig_variation);
    }
    return hydrateCardRow(stmts.getById.get(existing.id));
  }

  function toggleCardFlags(id, patch = {}) {
    const existing = stmts.getById.get(Number(id));
    if (!existing) return null;
    const allowed = ['is_fav', 'is_sentimental', 'is_blah', 'is_pc', 'for_trade', 'needs_triage'];
    const sets = [];
    const vals = [];
    for (const k of allowed) {
      if (patch[k] !== undefined) {
        sets.push(`${k} = ?`);
        vals.push(patch[k] ? 1 : 0);
      }
    }
    if (!sets.length) return hydrateCardRow(existing);
    const now = new Date().toISOString();
    db.prepare(`UPDATE cards SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...vals, now, existing.id);
    return hydrateCardRow(stmts.getById.get(existing.id));
  }

  function splitCardCopy(id, overrides = {}) {
    const existing = stmts.getById.get(Number(id));
    if (!existing) return null;
    if (existing.qty <= 1) {
      throw new Error('Card must have quantity > 1 to split a copy.');
    }
    const now = new Date().toISOString();
    const splitTag = `split-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    db.exec('BEGIN');
    try {
      stmts.setQty.run(existing.qty - 1, now, existing.id);
      const copyPayload = {
        ...existing,
        ...overrides,
        qty: 1,
        split_group: splitTag
      };
      const created = addOrIncrementCard(copyPayload, { mergeIfExists: false });
      db.exec('COMMIT');
      return {
        original: hydrateCardRow(stmts.getById.get(existing.id)),
        split: created.card
      };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function keepBestCopy(id) {
    const existing = stmts.getById.get(Number(id));
    if (!existing) return null;
    if (existing.qty <= 1) {
      throw Object.assign(new Error('Card must have quantity > 1 to keep best copy.'), { status: 400 });
    }
    const now = new Date().toISOString();
    const splitTag = `pc-keeper-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const remainingQty = existing.qty - 1;

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE cards SET qty = ?, for_trade = 1, updated_at = ? WHERE id = ?').run(
        remainingQty,
        now,
        existing.id
      );
      addCardHistory(
        existing.id,
        `Keep Best Copy: split 1 PC keeper; remaining ×${remainingQty} marked For Trade`,
        now
      );

      const keeperPayload = {
        ...existing,
        qty: 1,
        is_pc: 1,
        for_trade: 0,
        distinct_reason: 'PC Keeper (Best Copy)',
        split_group: splitTag
      };
      const created = addOrIncrementCard(keeperPayload, { mergeIfExists: false });
      addCardHistory(
        created.card.id,
        `Keep Best Copy: split from card #${existing.id} as PC Keeper (Best Copy)`,
        now
      );

      db.exec('COMMIT');
      return {
        keeper: hydrateCardRow(stmts.getById.get(created.card.id)),
        tradeCopy: hydrateCardRow(stmts.getById.get(existing.id))
      };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function adjustQty(id, delta, { allowDelete = false } = {}) {
    const existing = stmts.getById.get(Number(id));
    if (!existing) return null;
    const nextQty = existing.qty + Number(delta);
    const now = new Date().toISOString();
    if (nextQty <= 0) {
      if (!allowDelete) {
        stmts.setQty.run(1, now, existing.id);
        return {
          deleted: false,
          previous: hydrateCardRow(existing),
          card: hydrateCardRow(stmts.getById.get(existing.id))
        };
      }
      stmts.deleteById.run(existing.id);
      return { deleted: true, previous: hydrateCardRow(existing), card: null };
    }
    stmts.setQty.run(nextQty, now, existing.id);
    addCardHistory(existing.id, `Qty adjusted: ×${existing.qty} → ×${nextQty}`, now);
    return {
      deleted: false,
      previous: hydrateCardRow(existing),
      card: hydrateCardRow(stmts.getById.get(existing.id))
    };
  }

  function setCardStatus(id, status, mailNote) {
    const existing = stmts.getById.get(Number(id));
    if (!existing) return null;
    const nextStatus = ['Owned', 'Incoming', 'Want'].includes(status) ? status : 'Owned';
    const nextMailNote = mailNote !== undefined ? normalizeText(mailNote) : existing.mail_note || '';
    const now = new Date().toISOString();
    db.prepare('UPDATE cards SET status = ?, mail_note = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      nextMailNote,
      now,
      existing.id
    );
    addCardHistory(
      existing.id,
      `Status: ${existing.status || 'Owned'} → ${nextStatus}${nextMailNote ? ` (${nextMailNote})` : ''}`,
      now
    );
    return hydrateCardRow(stmts.getById.get(existing.id));
  }

  function deleteCard(id) {
    const existing = stmts.getById.get(Number(id));
    if (!existing) return null;
    stmts.deleteById.run(existing.id);
    return hydrateCardRow(existing);
  }

  function restoreCard(snapshot) {
    if (!snapshot || !snapshot.player) {
      throw new Error('Invalid card snapshot');
    }
    const settings = getSettings();
    const clean = sanitizeCardInput(snapshot, settings, { isUpdate: true });
    const now = new Date().toISOString();
    const res = stmts.insert.run(
      clean.fingerprint,
      clean.season,
      clean.set_name,
      clean.set_family,
      clean.subset,
      clean.card_number,
      clean.card_number_num,
      clean.player,
      clean.players_json,
      clean.team,
      clean.teams_json,
      clean.card_format,
      clean.variant,
      clean.serial_number,
      clean.jersey_number,
      clean.needs_triage,
      clean.qty,
      clean.is_rookie,
      clean.is_auto,
      clean.is_mem,
      clean.is_insert,
      clean.is_pc,
      clean.for_trade,
      clean.is_fav,
      clean.is_sentimental,
      clean.is_blah,
      clean.is_plate,
      clean.plate_color,
      clean.material,
      clean.finish,
      clean.patch_type,
      clean.sig_variation,
      clean.thickness_pt,
      clean.condition,
      clean.graded,
      clean.location,
      clean.est_value,
      clean.notes,
      clean.sleeve,
      clean.holder,
      clean.protection,
      clean.target_protection,
      clean.photo_front,
      clean.photo_back,
      clean.split_group,
      clean.distinct_reason,
      clean.status,
      clean.mail_note,
      clean.flaws_json,
      clean.grade_candidate,
      clean.grade_service,
      clean.paid_price,
      clean.source,
      clean.binder_name,
      clean.binder_page,
      clean.binder_slot,
      snapshot.created_at || now,
      now
    );
    return hydrateCardRow(stmts.getById.get(Number(res.lastInsertRowid)));
  }

  function findMatches({ season = '', set_name = '', card_number = '', player = '', variant = '' }) {
    const s = normalizeKeyPart(season);
    const sn = normalizeKeyPart(set_name);
    const cn = normalizeKeyPart(normalizeCardNumber(card_number));
    const p = normalizeKeyPart(player);
    const v = normalizeKeyPart(variant || 'Base');

    if (!cn && !p) return [];

    const candidates = new Map();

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
          ...hydrateCardRow(row),
          match_score: sameVariant ? 100 : 85,
          match_reason: sameVariant ? 'exact' : 'same_number_other_variant'
        });
      }
    }

    if (p.length >= 2 && (s || sn)) {
      const sql = `
        SELECT * FROM cards
        WHERE (lower(player) LIKE ? OR lower(players_json) LIKE ?)
          ${s ? 'AND lower(season) = ?' : ''}
          ${sn ? 'AND lower(set_name) = ?' : ''}
        ORDER BY updated_at DESC
        LIMIT 6
      `;
      const params = [`%${p}%`, `%${p}%`];
      if (s) params.push(s);
      if (sn) params.push(sn);
      for (const row of db.prepare(sql).all(...params)) {
        if (!candidates.has(row.id)) {
          const exactPlayer = normalizeKeyPart(row.player) === p;
          const sameVariant = normalizeKeyPart(row.variant) === v;
          candidates.set(row.id, {
            ...hydrateCardRow(row),
            match_score: exactPlayer && sameVariant ? 92 : 70,
            match_reason: exactPlayer ? 'same_set_player' : 'similar_player_in_set'
          });
        }
      }
    }

    if (!s && !sn && p.length >= 2) {
      const rows = db
        .prepare('SELECT * FROM cards WHERE lower(player) LIKE ? OR lower(players_json) LIKE ? ORDER BY updated_at DESC LIMIT 5')
        .all(`%${p}%`, `%${p}%`);
      for (const row of rows) {
        if (!candidates.has(row.id)) {
          candidates.set(row.id, {
            ...hydrateCardRow(row),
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
      where.push("(is_auto = 1 OR is_mem = 1 OR is_plate = 1 OR serial_number != '')");
    } else if (view === 'plates') {
      where.push("(is_plate = 1 OR lower(material) = 'printing plate')");
    } else if (view === 'multi') {
      where.push("card_format != 'Single'");
    } else if (view === 'needs_case') {
      where.push("(target_protection != '' AND target_protection != holder AND target_protection != sleeve AND target_protection != protection)");
    } else if (view === 'pc') {
      where.push('is_pc = 1');
    } else if (view === 'fav') {
      where.push('is_fav = 1');
    } else if (view === 'sentimental') {
      where.push('is_sentimental = 1');
    } else if (view === 'blah') {
      where.push('is_blah = 1');
    } else if (view === 'incoming') {
      where.push("status = 'Incoming'");
    } else if (view === 'want') {
      where.push("status = 'Want'");
    } else if (view === 'grade_candidates') {
      where.push('grade_candidate = 1');
    } else if (view === 'special_serials') {
      where.push("serial_number != ''");
    }

    if (filters.status) {
      where.push('status = ?');
      params.push(filters.status);
    }

    if (filters.season) {
      where.push('season = ?');
      params.push(filters.season);
    }
    if (filters.set_family) {
      where.push('set_family = ?');
      params.push(filters.set_family);
    }
    if (filters.set_name) {
      where.push('set_name = ?');
      params.push(filters.set_name);
    }
    if (filters.team) {
      where.push('(team = ? OR teams_json LIKE ?)');
      params.push(filters.team, `%"${filters.team}"%`);
    }
    if (filters.location) {
      where.push('location = ?');
      params.push(filters.location);
    }
    if (filters.material) {
      where.push('material = ?');
      params.push(filters.material);
    }
    if (filters.thickness_pt) {
      where.push('thickness_pt = ?');
      params.push(Number(filters.thickness_pt));
    }
    if (filters.protection) {
      where.push('protection = ?');
      params.push(filters.protection);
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
          OR lower(players_json) LIKE ?
          OR lower(card_number) LIKE ?
          OR lower(set_name) LIKE ?
          OR lower(set_family) LIKE ?
          OR lower(subset) LIKE ?
          OR lower(season) LIKE ?
          OR lower(team) LIKE ?
          OR lower(teams_json) LIKE ?
          OR lower(variant) LIKE ?
          OR lower(location) LIKE ?
          OR lower(notes) LIKE ?
          OR lower(graded) LIKE ?
          OR lower(serial_number) LIKE ?
          OR lower(jersey_number) LIKE ?
          OR lower(material) LIKE ?
          OR lower(finish) LIKE ?
          OR lower(patch_type) LIKE ?
          OR lower(sig_variation) LIKE ?
          OR lower(protection) LIKE ?
          OR lower(plate_color) LIKE ?
          OR lower(card_format) LIKE ?
          OR (CAST(thickness_pt AS TEXT) || 'pt') LIKE ?
        )`);
        const like = `%${cleanTok}%`;
        params.push(
          like, like, like, like, like, like, like, like, like, like, like, like, like, like, like, like, like, like, like, like, like, like, like
        );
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
      pt: 'thickness_pt',
      value: 'COALESCE(est_value, -1)',
      location: 'lower(location)'
    };
    const sortCol = sortMap[filters.sort] || 'updated_at';
    const dir = filters.dir === 'asc' ? 'ASC' : 'DESC';

    const limit = Math.min(Math.max(Number.parseInt(filters.limit ?? 500, 10) || 500, 1), 2000);
    const offset = Math.max(Number.parseInt(filters.offset ?? 0, 10) || 0, 0);

    if (view === 'special_serials') {
      const allMatching = db
        .prepare(`SELECT * FROM cards ${whereSql} ORDER BY ${sortCol} ${dir}, id DESC`)
        .all(...params)
        .map(hydrateCardRow)
        .filter((c) => c.is_special_serial);
      const total_qty = allMatching.reduce((sum, c) => sum + (c.qty || 1), 0);
      const extras = allMatching.reduce((sum, c) => sum + Math.max(0, (c.qty || 1) - 1), 0);
      return {
        items: allMatching.slice(offset, offset + limit),
        total: allMatching.length,
        total_qty,
        extras,
        limit,
        offset
      };
    }

    const totalRow = db
      .prepare(
        `SELECT COUNT(*) AS count, COALESCE(SUM(qty), 0) AS total_qty, COALESCE(SUM(CASE WHEN qty > 1 THEN qty - 1 ELSE 0 END), 0) AS extras FROM cards ${whereSql}`
      )
      .get(...params);

    const items = db
      .prepare(`SELECT * FROM cards ${whereSql} ORDER BY ${sortCol} ${dir}, id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset)
      .map(hydrateCardRow);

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
          SUM(CASE WHEN is_auto = 1 OR is_mem = 1 OR is_plate = 1 OR serial_number != '' THEN 1 ELSE 0 END) AS hits,
          SUM(CASE WHEN is_plate = 1 OR lower(material) = 'printing plate' THEN 1 ELSE 0 END) AS plates,
          SUM(CASE WHEN card_format != 'Single' THEN 1 ELSE 0 END) AS multi_player,
          SUM(CASE WHEN target_protection != '' AND target_protection != holder AND target_protection != sleeve AND target_protection != protection THEN 1 ELSE 0 END) AS needs_upgrade,
          SUM(CASE WHEN is_pc = 1 THEN 1 ELSE 0 END) AS pc_cards,
          SUM(CASE WHEN for_trade = 1 OR qty > 1 THEN 1 ELSE 0 END) AS trade_eligible,
          SUM(CASE WHEN status = 'Incoming' THEN 1 ELSE 0 END) AS incoming_count,
          SUM(CASE WHEN status = 'Want' THEN 1 ELSE 0 END) AS want_count,
          SUM(CASE WHEN grade_candidate = 1 THEN 1 ELSE 0 END) AS grade_candidates,
          COALESCE(SUM(COALESCE(est_value, 0) * qty), 0) AS total_value,
          COALESCE(SUM(COALESCE(paid_price, 0) * qty), 0) AS total_paid,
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

    const set_families = db
      .prepare("SELECT DISTINCT set_family FROM cards WHERE set_family != '' ORDER BY set_family ASC")
      .all()
      .map((r) => r.set_family);

    const subsets = db
      .prepare("SELECT DISTINCT subset FROM cards WHERE subset != '' ORDER BY subset ASC")
      .all()
      .map((r) => r.subset);

    const locations = db
      .prepare("SELECT DISTINCT location FROM cards WHERE location != '' ORDER BY location ASC")
      .all()
      .map((r) => r.location);

    const materials = db
      .prepare("SELECT DISTINCT material FROM cards WHERE material != '' ORDER BY material ASC")
      .all()
      .map((r) => r.material);

    const protections = db
      .prepare("SELECT DISTINCT protection FROM cards WHERE protection != '' ORDER BY protection ASC")
      .all()
      .map((r) => r.protection);

    const variants = db
      .prepare("SELECT DISTINCT variant FROM cards WHERE variant != '' ORDER BY variant ASC")
      .all()
      .map((r) => r.variant);

    // Build distinct individual player & team facets (handles multi-player cards too!)
    const allPlayerRows = db
      .prepare('SELECT player, players_json, team, teams_json, updated_at FROM cards ORDER BY updated_at DESC LIMIT 2000')
      .all();

    const teamSet = new Set();
    const playerMap = new Map();
    for (const r of allPlayerRows) {
      const ps = parsePlayersList(r.players_json ? JSON.parse(r.players_json || '[]') : r.player);
      const ts = parseTeamsList(r.teams_json ? JSON.parse(r.teams_json || '[]') : r.team);
      for (const t of ts) teamSet.add(t);
      const defaultTeam = ts.length === 1 ? ts[0] : '';
      for (const p of ps) {
        const key = p.toLowerCase();
        if (!playerMap.has(key)) {
          playerMap.set(key, { player: p, team: defaultTeam });
        }
      }
    }

    const recent = db
      .prepare('SELECT * FROM cards ORDER BY updated_at DESC LIMIT 6')
      .all()
      .map(hydrateCardRow);

    return {
      stats: {
        unique_cards: stats.unique_cards || 0,
        total_cards: stats.total_cards || 0,
        dupe_unique_cards: stats.dupe_unique_cards || 0,
        extra_copies: stats.extra_copies || 0,
        rookies: stats.rookies || 0,
        hits: stats.hits || 0,
        plates: stats.plates || 0,
        multi_player: stats.multi_player || 0,
        needs_upgrade: stats.needs_upgrade || 0,
        pc_cards: stats.pc_cards || 0,
        trade_eligible: stats.trade_eligible || 0,
        incoming_count: stats.incoming_count || 0,
        want_count: stats.want_count || 0,
        grade_candidates: stats.grade_candidates || 0,
        sets_count: setsCount || 0,
        total_value: Math.round((stats.total_value || 0) * 100) / 100,
        total_paid: Math.round((stats.total_paid || 0) * 100) / 100,
        extras_value: Math.round((stats.extras_value || 0) * 100) / 100
      },
      facets: {
        seasons,
        sets,
        set_families,
        subsets,
        locations,
        teams: [...teamSet].sort(),
        materials,
        protections,
        variants,
        players: [...playerMap.values()].slice(0, 600)
      },
      recent,
      settings: getSettings()
    };
  }

  function getSetsOverview() {
    const groups = db
      .prepare(`
        SELECT
          season,
          set_family,
          set_name,
          COUNT(*) AS unique_cards,
          COALESCE(SUM(qty), 0) AS total_cards,
          COALESCE(SUM(CASE WHEN qty > 1 THEN qty - 1 ELSE 0 END), 0) AS extra_copies,
          SUM(CASE WHEN qty > 1 THEN 1 ELSE 0 END) AS dupe_unique_cards,
          SUM(CASE WHEN is_rookie = 1 THEN 1 ELSE 0 END) AS rookies,
          SUM(CASE WHEN is_plate = 1 THEN 1 ELSE 0 END) AS plates,
          MAX(card_number_num) AS max_card_num
        FROM cards
        GROUP BY season, set_family, set_name
        ORDER BY season DESC, set_family ASC, set_name ASC
      `)
      .all();

    const cardsBySetStmt = db.prepare(`
      SELECT id, card_number, card_number_num, player, team, subset, variant, qty,
             is_rookie, is_auto, is_mem, is_plate, plate_color, is_fav, is_sentimental, is_blah,
             material, finish, patch_type, sig_variation, thickness_pt, sleeve, holder, protection,
             photo_front, photo_back
      FROM cards
      WHERE season = ? AND set_name = ?
      ORDER BY COALESCE(card_number_num, 9999999), lower(card_number), lower(player)
    `);

    const settings = getSettings();
    const setRanges = settings.set_ranges || {};

    const flatSets = groups.map((g) => {
      const rangeKey = `${g.season}||${g.set_name}`;
      return {
        ...g,
        set_family: g.set_family || inferSetFamily(g.set_name),
        custom_range: setRanges[rangeKey] || null,
        cards: cardsBySetStmt.all(g.season, g.set_name)
      };
    });

    // Group releases into parent Season + Product Family buckets (e.g. OPC -> Normal + Platinum, SP -> SP/SPA/SPGU/SPx, UD Series -> S1/S2/Extended)
    const familyMap = new Map();
    for (const s of flatSets) {
      const famName = s.set_family || s.set_name || 'Other Sets';
      const key = `${s.season}||${famName}`;
      if (!familyMap.has(key)) {
        familyMap.set(key, {
          season: s.season,
          set_family: famName,
          unique_cards: 0,
          total_cards: 0,
          extra_copies: 0,
          dupe_unique_cards: 0,
          rookies: 0,
          plates: 0,
          releases: []
        });
      }
      const fam = familyMap.get(key);
      fam.unique_cards += s.unique_cards;
      fam.total_cards += s.total_cards;
      fam.extra_copies += s.extra_copies;
      fam.dupe_unique_cards += s.dupe_unique_cards;
      fam.rookies += s.rookies;
      fam.plates += s.plates;
      fam.releases.push(s);
    }

    return {
      sets: flatSets,
      families: [...familyMap.values()]
    };
  }

  function compareSetOverYears({ set_name = '', set_family = '' } = {}) {
    const sn = normalizeText(set_name);
    const sf = normalizeText(set_family);
    let rows = [];
    if (sn) {
      rows = db
        .prepare(`
          SELECT * FROM cards
          WHERE lower(set_name) = lower(?)
          ORDER BY season ASC, CASE WHEN photo_front != '' THEN 0 ELSE 1 END, is_fav DESC, COALESCE(card_number_num, 9999999)
        `)
        .all(sn)
        .map(hydrateCardRow);
    } else if (sf) {
      rows = db
        .prepare(`
          SELECT * FROM cards
          WHERE lower(set_family) = lower(?)
          ORDER BY season ASC, CASE WHEN photo_front != '' THEN 0 ELSE 1 END, is_fav DESC, COALESCE(card_number_num, 9999999)
        `)
        .all(sf)
        .map(hydrateCardRow);
    }

    const bySeason = new Map();
    for (const c of rows) {
      const s = c.season || 'Unspecified';
      if (!bySeason.has(s)) {
        bySeason.set(s, {
          season: s,
          total_unique: 0,
          with_photos: 0,
          materials: new Set(),
          finishes: new Set(),
          pts: new Set(),
          cards: []
        });
      }
      const bucket = bySeason.get(s);
      bucket.total_unique++;
      if (c.photo_front || c.photo_back) bucket.with_photos++;
      if (c.material) bucket.materials.add(c.material);
      if (c.finish) bucket.finishes.add(c.finish);
      if (c.thickness_pt) bucket.pts.add(`${c.thickness_pt}pt`);
      bucket.cards.push(c);
    }

    return {
      query: sn || sf,
      seasons: [...bySeason.values()].map((b) => ({
        season: b.season,
        total_unique: b.total_unique,
        with_photos: b.with_photos,
        materials: [...b.materials],
        finishes: [...b.finishes],
        pts: [...b.pts],
        cards: b.cards
      }))
    };
  }

  function getPlayerPc(playerName) {
    const needle = normalizeKeyPart(playerName);
    if (!needle) return { player: '', cards: [], plates: {}, rainbows: [], stats: {} };

    const rows = db
      .prepare(`
        SELECT * FROM cards
        WHERE lower(player) LIKE ? OR lower(players_json) LIKE ?
        ORDER BY season DESC, set_name ASC, COALESCE(card_number_num, 9999999), lower(variant)
      `)
      .all(`%${needle}%`, `%${needle}%`)
      .map(hydrateCardRow);

    const plateMap = { Cyan: [], Magenta: [], Yellow: [], Black: [], Unspecified: [] };
    const rainbowGroups = new Map();
    let totalPhysical = 0;
    let multiCount = 0;
    let needsUpgrade = 0;

    for (const c of rows) {
      totalPhysical += c.qty;
      if (c.card_format !== 'Single') multiCount++;
      if (c.needs_upgrade) needsUpgrade++;
      if (c.is_plate || c.material === 'Printing Plate') {
        const key = ['Cyan', 'Magenta', 'Yellow', 'Black'].includes(c.plate_color)
          ? c.plate_color
          : 'Unspecified';
        plateMap[key].push(c);
      }
      const rKey = `${c.season || '—'} · ${c.set_name || 'Other'} · #${c.card_number || '—'}`;
      if (!rainbowGroups.has(rKey)) {
        rainbowGroups.set(rKey, {
          key: rKey,
          season: c.season,
          set_name: c.set_name,
          card_number: c.card_number,
          cards: []
        });
      }
      rainbowGroups.get(rKey).cards.push(c);
    }

    return {
      player: normalizeText(playerName),
      stats: {
        unique: rows.length,
        total: totalPhysical,
        multi_player: multiCount,
        plates:
          plateMap.Cyan.length +
          plateMap.Magenta.length +
          plateMap.Yellow.length +
          plateMap.Black.length +
          plateMap.Unspecified.length,
        needs_upgrade: needsUpgrade
      },
      plates: plateMap,
      rainbows: [...rainbowGroups.values()],
      cards: rows
    };
  }

  function getNeedsSupplies() {
    const settings = getSettings();
    const rows = db
      .prepare(`
        SELECT * FROM cards
        WHERE target_protection != ''
          AND target_protection != holder
          AND target_protection != sleeve
          AND target_protection != protection
        ORDER BY target_protection ASC, thickness_pt ASC, player ASC
      `)
      .all()
      .map(hydrateCardRow);

    const buckets = new Map();
    for (const c of rows) {
      const key = `${c.target_protection} · ${c.thickness_pt}pt`;
      if (!buckets.has(key)) {
        buckets.set(key, {
          key,
          protection: c.target_protection,
          thickness_pt: c.thickness_pt,
          cards_count: 0,
          on_hand: Number(settings.supplies?.[key] || 0),
          cards: []
        });
      }
      const b = buckets.get(key);
      b.cards_count += 1;
      b.cards.push({
        id: c.id,
        player: c.player,
        season: c.season,
        set_name: c.set_name,
        card_number: c.card_number,
        variant: c.variant,
        protection: c.protection,
        target_protection: c.target_protection,
        thickness_pt: c.thickness_pt
      });
    }

    return {
      total_cards_needing_upgrade: rows.length,
      buckets: [...buckets.values()].map((b) => ({
        ...b,
        shortfall: Math.max(0, b.cards_count - b.on_hand)
      })),
      supplies: settings.supplies || {}
    };
  }

  function bulkUpdate(ids, patch = {}) {
    const validIds = (ids || []).map((x) => Number(x)).filter(Number.isInteger);
    if (!validIds.length) return 0;

    const settings = getSettings();
    let updatedCount = 0;

    db.exec('BEGIN');
    try {
      for (const id of validIds) {
        const existing = stmts.getById.get(id);
        if (!existing) continue;
        const next = { ...existing };

        if (patch.season !== undefined) next.season = patch.season;
        if (patch.set_name !== undefined) {
          next.set_name = patch.set_name;
          if (patch.set_family === undefined) next.set_family = '';
        }
        if (patch.set_family !== undefined) next.set_family = patch.set_family;
        if (patch.subset !== undefined) next.subset = patch.subset;
        if (patch.location !== undefined) next.location = patch.location;
        if (patch.condition !== undefined && patch.condition !== '') next.condition = patch.condition;
        if (patch.material !== undefined && patch.material !== '') next.material = patch.material;
        if (patch.finish !== undefined && patch.finish !== '__unchanged__') next.finish = patch.finish;
        if (patch.patch_type !== undefined && patch.patch_type !== '__unchanged__') next.patch_type = patch.patch_type;
        if (patch.sig_variation !== undefined && patch.sig_variation !== '__unchanged__') next.sig_variation = patch.sig_variation;
        if (patch.thickness_pt !== undefined && patch.thickness_pt !== '') {
          next.thickness_pt = Number(patch.thickness_pt);
        }
        if (patch.card_format !== undefined && patch.card_format !== '') {
          next.card_format = patch.card_format;
        }
        if (patch.is_pc !== undefined) next.is_pc = patch.is_pc ? 1 : 0;
        if (patch.for_trade !== undefined) next.for_trade = patch.for_trade ? 1 : 0;
        if (patch.is_fav !== undefined) next.is_fav = patch.is_fav ? 1 : 0;
        if (patch.is_sentimental !== undefined) next.is_sentimental = patch.is_sentimental ? 1 : 0;
        if (patch.is_blah !== undefined) next.is_blah = patch.is_blah ? 1 : 0;
        if (patch.is_plate !== undefined) next.is_plate = patch.is_plate ? 1 : 0;
        if (patch.plate_color !== undefined) next.plate_color = patch.plate_color;
        if (patch.jersey_number !== undefined) next.jersey_number = patch.jersey_number;
        if (patch.needs_triage !== undefined) next.needs_triage = patch.needs_triage ? 1 : 0;
        if (patch.target_protection !== undefined) next.target_protection = patch.target_protection;

        if (patch.apply_auto_rules) {
          const evaluated = evaluateProtectionRules(
            { ...next, players: parsePlayersList(next.player) },
            settings
          );
          next.sleeve = evaluated.sleeve;
          next.holder = evaluated.holder;
          next.protection = evaluated.protection;
        } else {
          if (patch.sleeve !== undefined && patch.sleeve !== '') next.sleeve = patch.sleeve;
          if (patch.holder !== undefined && patch.holder !== '') next.holder = patch.holder;
          if (patch.protection !== undefined && patch.protection !== '' && !patch.sleeve && !patch.holder) {
            next.protection = patch.protection;
            next.sleeve = '';
            next.holder = '';
          }
        }

        updateCard(id, next);
        updatedCount++;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return updatedCount;
  }

  function bulkEditLines(edits = []) {
    if (!Array.isArray(edits) || !edits.length) return 0;
    let count = 0;
    db.exec('BEGIN');
    try {
      for (const edit of edits) {
        if (!edit || !edit.id) continue;
        const res = updateCard(Number(edit.id), edit);
        if (res) count++;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return count;
  }

  function reapplyProtectionRules({ ids = null, setAsTargetOnly = false } = {}) {
    const settings = getSettings();
    const targetRows =
      Array.isArray(ids) && ids.length
        ? db
            .prepare(`SELECT * FROM cards WHERE id IN (${ids.map(() => '?').join(',')})`)
            .all(...ids.map(Number))
        : db.prepare('SELECT * FROM cards').all();

    let updated = 0;
    const now = new Date().toISOString();
    const stmtActual = db.prepare('UPDATE cards SET sleeve = ?, holder = ?, protection = ?, updated_at = ? WHERE id = ?');
    const stmtTarget = db.prepare('UPDATE cards SET target_protection = ?, updated_at = ? WHERE id = ?');

    db.exec('BEGIN');
    try {
      for (const row of targetRows) {
        const hydrated = hydrateCardRow(row);
        const evaluated = evaluateProtectionRules(hydrated, settings);
        if (setAsTargetOnly) {
          let targetVal = '';
          if (evaluated.holder && evaluated.holder !== 'None' && evaluated.holder !== hydrated.holder) {
            targetVal = evaluated.holder;
          } else if (evaluated.sleeve && evaluated.sleeve !== hydrated.sleeve) {
            targetVal = evaluated.sleeve;
          }
          if (targetVal !== hydrated.target_protection) {
            stmtTarget.run(targetVal, now, hydrated.id);
            updated++;
          }
        } else if (
          evaluated.sleeve !== hydrated.sleeve ||
          evaluated.holder !== hydrated.holder ||
          evaluated.protection !== hydrated.protection
        ) {
          stmtActual.run(evaluated.sleeve, evaluated.holder, evaluated.protection, now, hydrated.id);
          updated++;
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return updated;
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
      .prepare(
        'SELECT * FROM cards ORDER BY season DESC, set_name ASC, COALESCE(card_number_num, 9999999), lower(card_number), lower(player)'
      )
      .all()
      .map(hydrateCardRow);
  }

  // --- Visual Binder Page Map ---
  function getBindersOverview() {
    const settings = getSettings();
    const configured = Array.isArray(settings.binders) ? settings.binders : [];
    const binderMap = new Map();
    for (const b of configured) {
      if (!b || !b.name) continue;
      binderMap.set(b.name, {
        id: b.id || `binder-${normalizeKeyPart(b.name).replace(/[^a-z0-9]+/g, '-')}`,
        name: normalizeText(b.name),
        layout: b.layout === '2x2' ? '2x2' : '3x3',
        pages: Math.max(1, Math.min(200, Number.parseInt(b.pages, 10) || 10)),
        placeholders: b.placeholders && typeof b.placeholders === 'object' ? { ...b.placeholders } : {},
        cards: []
      });
    }

    const assignedCards = db
      .prepare("SELECT * FROM cards WHERE binder_name != '' ORDER BY binder_name ASC, binder_page ASC, binder_slot ASC")
      .all()
      .map(hydrateCardRow);

    for (const c of assignedCards) {
      if (!binderMap.has(c.binder_name)) {
        binderMap.set(c.binder_name, {
          id: `binder-${normalizeKeyPart(c.binder_name).replace(/[^a-z0-9]+/g, '-')}`,
          name: c.binder_name,
          layout: '3x3',
          pages: Math.max(10, c.binder_page || 1),
          placeholders: {},
          cards: []
        });
      }
      const b = binderMap.get(c.binder_name);
      if (c.binder_page && c.binder_page > b.pages) b.pages = c.binder_page;
      b.cards.push(c);
    }

    return { binders: [...binderMap.values()] };
  }

  function saveBinders(binders) {
    const clean = (Array.isArray(binders) ? binders : [])
      .filter((b) => b && normalizeText(b.name))
      .map((b) => ({
        id: b.id || `binder-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: normalizeText(b.name),
        layout: b.layout === '2x2' ? '2x2' : '3x3',
        pages: Math.max(1, Math.min(200, Number.parseInt(b.pages, 10) || 10)),
        placeholders: b.placeholders && typeof b.placeholders === 'object' ? b.placeholders : {}
      }));
    updateSettings({ binders: clean });
    return getBindersOverview();
  }

  function assignBinderSlot(cardId, { binder_name = '', binder_page = null, binder_slot = null, swap = true } = {}) {
    const existing = stmts.getById.get(Number(cardId));
    if (!existing) return null;
    const cleanBinder = normalizeText(binder_name);
    const pageNum = cleanBinder ? Math.max(1, Number.parseInt(binder_page, 10) || 1) : null;
    const slotNum = cleanBinder ? Math.max(1, Number.parseInt(binder_slot, 10) || 1) : null;
    const now = new Date().toISOString();

    db.exec('BEGIN');
    try {
      if (cleanBinder && pageNum && slotNum) {
        const occupant = db
          .prepare('SELECT * FROM cards WHERE binder_name = ? AND binder_page = ? AND binder_slot = ? AND id != ? LIMIT 1')
          .get(cleanBinder, pageNum, slotNum, existing.id);
        if (occupant) {
          if (swap && existing.binder_name && existing.binder_page && existing.binder_slot) {
            db.prepare('UPDATE cards SET binder_name = ?, binder_page = ?, binder_slot = ?, updated_at = ? WHERE id = ?').run(
              existing.binder_name,
              existing.binder_page,
              existing.binder_slot,
              now,
              occupant.id
            );
            addCardHistory(occupant.id, `Swapped in binder → ${existing.binder_name} Pg ${existing.binder_page} Slot ${existing.binder_slot}`, now);
          } else {
            db.prepare("UPDATE cards SET binder_name = '', binder_page = NULL, binder_slot = NULL, updated_at = ? WHERE id = ?").run(
              now,
              occupant.id
            );
            addCardHistory(occupant.id, `Unassigned from ${cleanBinder} Pg ${pageNum} Slot ${slotNum}`, now);
          }
        }
      }

      const nextLoc = cleanBinder ? (existing.location || cleanBinder) : existing.location;
      db.prepare('UPDATE cards SET binder_name = ?, binder_page = ?, binder_slot = ?, location = ?, updated_at = ? WHERE id = ?').run(
        cleanBinder,
        pageNum,
        slotNum,
        nextLoc,
        now,
        existing.id
      );
      addCardHistory(
        existing.id,
        cleanBinder ? `Placed in ${cleanBinder} · Pg ${pageNum}, Slot ${slotNum}` : 'Removed from binder slot',
        now
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return hydrateCardRow(stmts.getById.get(existing.id));
  }

  // --- Printable Physical Box / Shelf Labels ---
  function getBoxLabels() {
    const settings = getSettings();
    const boxCodes = settings.box_codes || {};
    const rows = db
      .prepare(`
        SELECT
          location,
          COUNT(*) AS unique_cards,
          COALESCE(SUM(qty), 0) AS total_cards,
          COALESCE(SUM(CASE WHEN qty > 1 THEN qty - 1 ELSE 0 END), 0) AS extra_dupes,
          SUM(CASE WHEN is_pc = 1 THEN 1 ELSE 0 END) AS pc_cards,
          MIN(card_number_num) AS min_num,
          MAX(card_number_num) AS max_num
        FROM cards
        WHERE location != ''
        GROUP BY location
        ORDER BY location ASC
      `)
      .all();

    const setsByLocStmt = db.prepare(`
      SELECT season, set_name, COUNT(*) AS cnt
      FROM cards
      WHERE location = ? AND set_name != ''
      GROUP BY season, set_name
      ORDER BY cnt DESC
      LIMIT 4
    `);

    const labels = rows.map((r, idx) => {
      const slug = r.location
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 10);
      const code = boxCodes[r.location] || `RB-${slug || String(idx + 1).padStart(2, '0')}`;
      const topSets = setsByLocStmt.all(r.location).map((s) => [s.season, s.set_name].filter(Boolean).join(' '));
      return {
        location: r.location,
        code,
        unique_cards: r.unique_cards,
        total_cards: r.total_cards,
        extra_dupes: r.extra_dupes,
        pc_cards: r.pc_cards,
        num_range: r.min_num && r.max_num ? `#${r.min_num}–#${r.max_num}` : '',
        top_sets: topSets
      };
    });

    return { labels };
  }

  // --- PC Rainbow & Want List Checklist Builder ---
  function getRainbowsOverview() {
    const settings = getSettings();
    const rainbows = Array.isArray(settings.rainbows) ? settings.rainbows : [];
    const allCards = db.prepare('SELECT * FROM cards').all().map(hydrateCardRow);

    const enriched = rainbows.map((rb) => {
      const pNeedle = normalizeKeyPart(rb.player);
      const sNeedle = normalizeKeyPart(rb.season);
      const setNeedle = normalizeKeyPart(rb.set_name);
      const numNeedle = normalizeKeyPart(normalizeCardNumber(rb.card_number));
      const parallels = Array.isArray(rb.parallels) ? rb.parallels : [];

      const matchingBase = allCards.filter((c) => {
        const playerMatch =
          !pNeedle ||
          normalizeKeyPart(c.player).includes(pNeedle) ||
          (c.players || []).some((p) => normalizeKeyPart(p).includes(pNeedle));
        if (!playerMatch) return false;
        if (sNeedle && normalizeKeyPart(c.season) !== sNeedle) return false;
        if (setNeedle && !normalizeKeyPart(c.set_name).includes(setNeedle)) return false;
        if (numNeedle && normalizeKeyPart(normalizeCardNumber(c.card_number)) !== numNeedle) return false;
        return true;
      });

      const slots = parallels.map((parName) => {
        const parKey = normalizeKeyPart(parName).replace(/\s*\/\d+$/, '').trim();
        const found = matchingBase.find((c) => {
          const vKey = normalizeKeyPart(c.variant || 'Base').replace(/\s*\/\d+$/, '').trim();
          const subKey = normalizeKeyPart(c.subset || '');
          return vKey === parKey || (parKey === 'base' && vKey === 'base') || subKey === parKey || vKey.includes(parKey);
        });
        return {
          parallel: parName,
          status: found ? found.status || 'Owned' : 'Missing',
          card: found || null
        };
      });

      const owned = slots.filter((s) => s.status === 'Owned').length;
      const incoming = slots.filter((s) => s.status === 'Incoming').length;
      const want = slots.filter((s) => s.status === 'Want').length;

      return {
        ...rb,
        slots,
        stats: {
          total: slots.length,
          owned,
          incoming,
          want,
          missing: Math.max(0, slots.length - owned - incoming - want),
          pct: slots.length ? Math.round((owned / slots.length) * 100) : 0
        }
      };
    });

    return { rainbows: enriched };
  }

  function saveRainbows(rainbows) {
    const clean = (Array.isArray(rainbows) ? rainbows : [])
      .filter((r) => r && normalizeText(r.player))
      .map((r) => ({
        id: r.id || `rb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        player: normalizeText(r.player),
        season: normalizeText(r.season),
        set_name: normalizeText(r.set_name),
        card_number: normalizeCardNumber(r.card_number),
        preset: normalizeText(r.preset),
        parallels: [...new Set((Array.isArray(r.parallels) ? r.parallels : []).map(normalizeText).filter(Boolean))]
      }));
    updateSettings({ rainbows: clean });
    return getRainbowsOverview();
  }

  // --- Trade / Sale Session Builder ---
  function hydrateTradeRow(row) {
    if (!row) return null;
    let items = [];
    try {
      items = JSON.parse(row.items_json || '[]');
      if (!Array.isArray(items)) items = [];
    } catch {
      items = [];
    }
    const hydratedItems = items.map((it) => {
      const card = stmts.getById.get(Number(it.card_id));
      return {
        card_id: Number(it.card_id),
        qty: Math.max(1, Number.parseInt(it.qty, 10) || 1),
        card: card ? hydrateCardRow(card) : null
      };
    });
    return {
      id: row.id,
      name: row.name,
      partner: row.partner,
      status: row.status,
      notes: row.notes,
      items: hydratedItems,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  function listTradeSessions() {
    const rows = db.prepare('SELECT * FROM trade_sessions ORDER BY updated_at DESC, id DESC').all();
    return { sessions: rows.map(hydrateTradeRow) };
  }

  function saveTradeSession(raw) {
    const name = normalizeText(raw.name) || `Trade Lot (${new Date().toISOString().slice(0, 10)})`;
    const partner = normalizeText(raw.partner);
    const status = ['Draft', 'Pending', 'Completed'].includes(raw.status) ? raw.status : 'Draft';
    const notes = normalizeText(raw.notes);
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .map((it) => ({
        card_id: Number(it.card_id),
        qty: Math.max(1, Number.parseInt(it.qty, 10) || 1)
      }))
      .filter((it) => Number.isInteger(it.card_id) && it.card_id > 0);
    const items_json = JSON.stringify(items);
    const now = new Date().toISOString();

    if (raw.id) {
      const existing = db.prepare('SELECT * FROM trade_sessions WHERE id = ?').get(Number(raw.id));
      if (!existing) return null;
      db.prepare('UPDATE trade_sessions SET name = ?, partner = ?, status = ?, notes = ?, items_json = ?, updated_at = ? WHERE id = ?').run(
        name,
        partner,
        status,
        notes,
        items_json,
        now,
        existing.id
      );
      return hydrateTradeRow(db.prepare('SELECT * FROM trade_sessions WHERE id = ?').get(existing.id));
    }

    const res = db
      .prepare('INSERT INTO trade_sessions (name, partner, status, notes, items_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(name, partner, status, notes, items_json, now, now);
    return hydrateTradeRow(db.prepare('SELECT * FROM trade_sessions WHERE id = ?').get(Number(res.lastInsertRowid)));
  }

  function deleteTradeSession(id) {
    const existing = db.prepare('SELECT * FROM trade_sessions WHERE id = ?').get(Number(id));
    if (!existing) return null;
    db.prepare('DELETE FROM trade_sessions WHERE id = ?').run(existing.id);
    return hydrateTradeRow(existing);
  }

  function completeTradeSession(id) {
    const row = db.prepare('SELECT * FROM trade_sessions WHERE id = ?').get(Number(id));
    if (!row) return null;
    if (row.status === 'Completed') {
      throw Object.assign(new Error('This trade session is already marked Completed.'), { status: 409 });
    }
    const items = JSON.parse(row.items_json || '[]');
    const now = new Date().toISOString();
    let updatedCards = 0;
    let deletedCards = 0;

    db.exec('BEGIN');
    try {
      for (const it of items) {
        const card = stmts.getById.get(Number(it.card_id));
        if (!card) continue;
        const deduct = Math.max(1, Number.parseInt(it.qty, 10) || 1);
        const nextQty = card.qty - deduct;
        if (nextQty <= 0) {
          stmts.deleteById.run(card.id);
          deletedCards++;
        } else {
          stmts.setQty.run(nextQty, now, card.id);
          addCardHistory(card.id, `Traded/Sold −${deduct} via "${row.name}" (now ×${nextQty})`, now);
          updatedCards++;
        }
      }
      db.prepare("UPDATE trade_sessions SET status = 'Completed', updated_at = ? WHERE id = ?").run(now, row.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return {
      session: hydrateTradeRow(db.prepare('SELECT * FROM trade_sessions WHERE id = ?').get(row.id)),
      updatedCards,
      deletedCards
    };
  }

  // --- Collection Wrapped / Stats Dashboard & Binder Roulette ---
  function getCollectionWrapped() {
    const all = db.prepare('SELECT * FROM cards').all().map(hydrateCardRow);
    const owned = all.filter((c) => (c.status || 'Owned') === 'Owned');

    const playerCounts = new Map();
    const teamCounts = new Map();
    const materialCounts = new Map();
    const ptCounts = new Map();
    const sourceCounts = new Map();

    let totalPhysical = 0;
    let totalExtras = 0;
    let autos = 0;
    let mems = 0;
    let plates = 0;
    let rookies = 0;
    let favs = 0;
    let sentimental = 0;
    let blah = 0;
    let evilAllureChrome = 0;
    let totalPaid = 0;
    let totalEst = 0;

    for (const c of owned) {
      const q = c.qty || 1;
      totalPhysical += q;
      if (q > 1) totalExtras += q - 1;
      if (c.is_auto) autos++;
      if (c.is_mem) mems++;
      if (c.is_plate || c.material === 'Printing Plate') plates++;
      if (c.is_rookie) rookies++;
      if (c.is_fav) favs++;
      if (c.is_sentimental) sentimental++;
      if (c.is_blah) blah++;
      if (normalizeKeyPart(c.set_name).includes('allure') || normalizeKeyPart(c.material) === 'chrome') {
        evilAllureChrome += q;
      }
      if (c.paid_price !== null && c.paid_price !== undefined) totalPaid += Number(c.paid_price) * q;
      if (c.est_value !== null && c.est_value !== undefined) totalEst += Number(c.est_value) * q;

      for (const p of c.players || [c.player]) {
        if (!p) continue;
        playerCounts.set(p, (playerCounts.get(p) || 0) + q);
      }
      for (const t of c.teams || (c.team ? [c.team] : [])) {
        if (!t) continue;
        teamCounts.set(t, (teamCounts.get(t) || 0) + q);
      }
      const mat = c.material || 'Standard';
      materialCounts.set(mat, (materialCounts.get(mat) || 0) + q);
      const ptKey = `${c.thickness_pt || 35}pt`;
      ptCounts.set(ptKey, (ptCounts.get(ptKey) || 0) + q);
      if (c.source) sourceCounts.set(c.source, (sourceCounts.get(c.source) || 0) + q);
    }

    const sortEntries = (map, limit = 10) =>
      [...map.entries()]
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, limit);

    const mostDuped = owned
      .filter((c) => c.qty > 1)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 8)
      .map((c) => ({
        id: c.id,
        player: c.player,
        season: c.season,
        set_name: c.set_name,
        card_number: c.card_number,
        variant: c.variant,
        qty: c.qty,
        extras: c.qty - 1
      }));

    return {
      totals: {
        unique_owned: owned.length,
        physical_owned: totalPhysical,
        extra_dupes: totalExtras,
        incoming: all.filter((c) => c.status === 'Incoming').length,
        want: all.filter((c) => c.status === 'Want').length,
        grade_candidates: all.filter((c) => c.grade_candidate).length,
        autos,
        mems,
        plates,
        rookies,
        favs,
        sentimental,
        blah,
        evil_allure_chrome: evilAllureChrome
      },
      finance: {
        total_paid: Math.round(totalPaid * 100) / 100,
        total_est: Math.round(totalEst * 100) / 100,
        net_delta: Math.round((totalEst - totalPaid) * 100) / 100
      },
      top_players: sortEntries(playerCounts, 10),
      top_teams: sortEntries(teamCounts, 12),
      materials: sortEntries(materialCounts, 10),
      thickness_pt: [...ptCounts.entries()]
        .map(([label, count]) => ({ label, count, pt: Number.parseInt(label, 10) || 35 }))
        .sort((a, b) => a.pt - b.pt),
      sources: sortEntries(sourceCounts, 10),
      most_duped: mostDuped
    };
  }

  function getRandomCard({ pool = 'all', excludeId = null } = {}) {
    const where = ["status = 'Owned'"];
    const params = [];
    if (pool === 'fav') where.push('is_fav = 1');
    else if (pool === 'sentimental') where.push('is_sentimental = 1');
    else if (pool === 'blah') where.push('is_blah = 1');
    else if (pool === 'pc') where.push('is_pc = 1');
    else if (pool === 'hits') where.push("(is_auto = 1 OR is_mem = 1 OR is_plate = 1 OR serial_number != '')");
    if (excludeId && Number.isInteger(Number(excludeId))) {
      where.push('id != ?');
      params.push(Number(excludeId));
    }
    let row = db.prepare(`SELECT * FROM cards WHERE ${where.join(' AND ')} ORDER BY RANDOM() LIMIT 1`).get(...params);
    if (!row && excludeId) {
      // Fallback if only 1 card exists in the pool
      row = db.prepare(`SELECT * FROM cards WHERE ${where.slice(0, -1).join(' AND ')} ORDER BY RANDOM() LIMIT 1`).get();
    }
    return hydrateCardRow(row);
  }

  // --- Box Capacity Overview (35pt Equivalents) ---
  function getBoxCapacityOverview() {
    const settings = getSettings();
    const capacities = settings.box_capacities || {};
    const rows = db
      .prepare("SELECT location, qty, thickness_pt FROM cards WHERE location != '' ORDER BY location ASC")
      .all();

    const byLoc = new Map();
    for (const r of rows) {
      const loc = r.location;
      if (!byLoc.has(loc)) {
        byLoc.set(loc, {
          location: loc,
          card_count: 0,
          total_qty: 0,
          used_35pt_equiv: 0,
          thick_cards: 0
        });
      }
      const b = byLoc.get(loc);
      const qty = Number(r.qty) || 1;
      const pt = Number(r.thickness_pt) || 35;
      b.card_count += 1;
      b.total_qty += qty;
      b.used_35pt_equiv += qty * Math.max(1, pt / 35);
      if (pt >= 55) b.thick_cards += 1;
    }

    const boxes = [...byLoc.values()].map((b) => {
      const rawCap = Number(capacities[b.location]);
      const capacity_35pt = Number.isFinite(rawCap) && rawCap > 0 ? rawCap : 400;
      const used_35pt_equiv = Math.round(b.used_35pt_equiv * 10) / 10;
      const pct_full = capacity_35pt > 0 ? Math.round((used_35pt_equiv / capacity_35pt) * 100) : 0;
      return {
        location: b.location,
        card_count: b.card_count,
        total_qty: b.total_qty,
        used_35pt_equiv,
        thick_cards: b.thick_cards,
        capacity_35pt,
        pct_full
      };
    });

    return { boxes, box_capacities: capacities };
  }

  // --- Rip Sessions ---
  function hydrateRipSessionRow(row) {
    if (!row) return null;
    let cardIds = [];
    try {
      const parsed = JSON.parse(row.card_ids_json || '[]');
      if (Array.isArray(parsed)) {
        cardIds = parsed.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0);
      }
    } catch {
      cardIds = [];
    }

    const cards = [];
    for (const cid of cardIds) {
      const c = stmts.getById.get(cid);
      if (c) cards.push(hydrateCardRow(c));
    }

    const total_pulled = cards.length;
    const dupes = cards.filter((c) => (c.qty || 1) > 1).length;
    const pc_hits = cards.filter((c) => Boolean(c.is_pc)).length;
    const hits_count = cards.filter(
      (c) => Boolean(c.is_auto || c.is_mem || c.is_plate || (c.serial_number && c.serial_number.trim() !== ''))
    ).length;
    const est_total = Math.round(cards.reduce((sum, c) => sum + (Number(c.est_value) || 0), 0) * 100) / 100;

    return {
      id: row.id,
      name: row.name,
      product: row.product,
      cost: row.cost,
      date: row.date,
      notes: row.notes,
      card_ids: cardIds,
      cards,
      stats: {
        total_pulled,
        dupes,
        pc_hits,
        hits_count,
        est_total
      },
      total_pulled,
      dupes,
      pc_hits,
      hits_count,
      est_total,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  function listRipSessions() {
    const rows = db.prepare('SELECT * FROM rip_sessions ORDER BY date DESC, updated_at DESC, id DESC').all();
    return { sessions: rows.map(hydrateRipSessionRow) };
  }

  function saveRipSession(raw = {}) {
    const today = new Date().toISOString().slice(0, 10);
    const name = normalizeText(raw.name) || `Rip Session (${today})`;
    const product = normalizeText(raw.product);
    const date = normalizeText(raw.date) || today;
    const notes = normalizeText(raw.notes);
    let cost = null;
    if (raw.cost !== '' && raw.cost !== null && raw.cost !== undefined) {
      const parsed = Number.parseFloat(String(raw.cost).replace(/[$,]/g, ''));
      if (Number.isFinite(parsed) && parsed >= 0) {
        cost = Math.round(parsed * 100) / 100;
      }
    }
    const cardIds = [
      ...new Set(
        (Array.isArray(raw.card_ids) ? raw.card_ids : [])
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n > 0)
      )
    ];
    const card_ids_json = JSON.stringify(cardIds);
    const now = new Date().toISOString();

    if (raw.id) {
      const existing = db.prepare('SELECT * FROM rip_sessions WHERE id = ?').get(Number(raw.id));
      if (!existing) return null;
      db.prepare(
        'UPDATE rip_sessions SET name = ?, product = ?, cost = ?, date = ?, notes = ?, card_ids_json = ?, updated_at = ? WHERE id = ?'
      ).run(name, product, cost, date, notes, card_ids_json, now, existing.id);
      return hydrateRipSessionRow(db.prepare('SELECT * FROM rip_sessions WHERE id = ?').get(existing.id));
    }

    const res = db
      .prepare(
        'INSERT INTO rip_sessions (name, product, cost, date, notes, card_ids_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(name, product, cost, date, notes, card_ids_json, now, now);
    return hydrateRipSessionRow(db.prepare('SELECT * FROM rip_sessions WHERE id = ?').get(Number(res.lastInsertRowid)));
  }

  function deleteRipSession(id) {
    const existing = db.prepare('SELECT * FROM rip_sessions WHERE id = ?').get(Number(id));
    if (!existing) return null;
    db.prepare('DELETE FROM rip_sessions WHERE id = ?').run(existing.id);
    return hydrateRipSessionRow(existing);
  }

  // --- Checklists (Live DB Match & Completion %) ---
  function matchChecklistItemToCards(item, checklist, allCards) {
    const effSeason = normalizeKeyPart(item.season || checklist.season);
    const effSet = normalizeKeyPart(item.set_name || checklist.set_name);
    const effPlayer = normalizeKeyPart(item.player || checklist.player);
    const effNum = normalizeKeyPart(normalizeCardNumber(item.card_number));
    const effVariant = normalizeKeyPart(item.variant || 'Base');

    if (!effPlayer && !effNum) return null;

    const statusRank = { Owned: 3, Incoming: 2, Want: 1 };
    let best = null;
    let bestScore = -1;

    for (const c of allCards) {
      if (effSeason && c.season && normalizeKeyPart(c.season) !== effSeason) continue;
      if (effSet && c.set_name) {
        const cSet = normalizeKeyPart(c.set_name);
        if (cSet !== effSet && !cSet.includes(effSet) && !effSet.includes(cSet)) continue;
      }

      const cNum = normalizeKeyPart(normalizeCardNumber(c.card_number));
      const numMatch = Boolean(effNum && cNum && cNum === effNum);
      if (effNum && !numMatch) continue;

      const cPlayer = normalizeKeyPart(c.player);
      const playerMatch =
        !effPlayer ||
        cPlayer === effPlayer ||
        cPlayer.includes(effPlayer) ||
        effPlayer.includes(cPlayer) ||
        (c.players || []).some((p) => {
          const pk = normalizeKeyPart(p);
          return pk === effPlayer || pk.includes(effPlayer) || effPlayer.includes(pk);
        });
      if (!playerMatch) continue;

      const cVar = normalizeKeyPart(c.variant || 'Base');
      const cSub = normalizeKeyPart(c.subset || '');
      let variantScore = 0;
      if (effVariant && effVariant !== 'base') {
        if (cVar === effVariant || cSub === effVariant) {
          variantScore = 30;
        } else if (cVar.includes(effVariant) || cSub.includes(effVariant)) {
          variantScore = 20;
        } else if (effVariant === 'young guns' && c.is_rookie && (cVar.includes('yg') || cSub.includes('young guns'))) {
          variantScore = 25;
        } else if (effVariant === 'rookie' && c.is_rookie) {
          variantScore = 15;
        } else {
          continue;
        }
      } else {
        variantScore = cVar === 'base' ? 20 : 5;
      }

      const rank = statusRank[c.status || 'Owned'] || 1;
      const score = rank * 100 + variantScore + (numMatch ? 10 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }

    return best;
  }

  function hydrateChecklistRow(row, allCards = null) {
    if (!row) return null;
    const cards = allCards || db.prepare('SELECT * FROM cards').all().map(hydrateCardRow);
    let rawItems = [];
    try {
      const parsed = JSON.parse(row.items_json || '[]');
      if (Array.isArray(parsed)) rawItems = parsed;
    } catch {
      rawItems = [];
    }

    const items = rawItems.map((it) => {
      const matched = matchChecklistItemToCards(it, row, cards);
      return {
        ...it,
        status: matched ? matched.status || 'Owned' : 'Missing',
        card: matched || null
      };
    });

    const total = items.length;
    const owned = items.filter((i) => i.status === 'Owned').length;
    const incoming = items.filter((i) => i.status === 'Incoming').length;
    const want = items.filter((i) => i.status === 'Want').length;
    const missing = Math.max(0, total - owned - incoming - want);
    const completion_pct = total ? Math.round((owned / total) * 100) : 0;

    return {
      id: row.id,
      name: row.name,
      player: row.player,
      season: row.season,
      set_name: row.set_name,
      items,
      stats: {
        total,
        owned,
        incoming,
        want,
        missing,
        pct: completion_pct,
        completion_pct
      },
      completion_pct,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  function listChecklists() {
    const rows = db.prepare('SELECT * FROM checklists ORDER BY updated_at DESC, id DESC').all();
    const allCards = rows.length ? db.prepare('SELECT * FROM cards').all().map(hydrateCardRow) : [];
    return { checklists: rows.map((r) => hydrateChecklistRow(r, allCards)) };
  }

  function saveChecklist({ id, name = '', player = '', season = '', set_name = '', items = [] } = {}) {
    const cleanName = normalizeText(name) || normalizeText([season, set_name, player].filter(Boolean).join(' ')) || 'Checklist';
    const cleanPlayer = normalizeText(player);
    const cleanSeason = normalizeText(season);
    const cleanSetName = normalizeText(set_name);
    const cleanItems = (Array.isArray(items) ? items : [])
      .filter((it) => it && (normalizeText(it.player) || normalizeCardNumber(it.card_number)))
      .map((it) => ({
        card_number: normalizeCardNumber(it.card_number),
        player: normalizeText(it.player),
        team: normalizeText(it.team),
        season: normalizeText(it.season),
        set_name: normalizeText(it.set_name),
        variant: normalizeText(it.variant) || 'Base',
        raw: normalizeText(it.raw)
      }));
    const items_json = JSON.stringify(cleanItems);
    const now = new Date().toISOString();

    if (id) {
      const existing = db.prepare('SELECT * FROM checklists WHERE id = ?').get(Number(id));
      if (!existing) return null;
      db.prepare(
        'UPDATE checklists SET name = ?, player = ?, season = ?, set_name = ?, items_json = ?, updated_at = ? WHERE id = ?'
      ).run(cleanName, cleanPlayer, cleanSeason, cleanSetName, items_json, now, existing.id);
      return hydrateChecklistRow(db.prepare('SELECT * FROM checklists WHERE id = ?').get(existing.id));
    }

    const res = db
      .prepare(
        'INSERT INTO checklists (name, player, season, set_name, items_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(cleanName, cleanPlayer, cleanSeason, cleanSetName, items_json, now, now);
    return hydrateChecklistRow(db.prepare('SELECT * FROM checklists WHERE id = ?').get(Number(res.lastInsertRowid)));
  }

  function deleteChecklist(id) {
    const existing = db.prepare('SELECT * FROM checklists WHERE id = ?').get(Number(id));
    if (!existing) return null;
    db.prepare('DELETE FROM checklists WHERE id = ?').run(existing.id);
    return hydrateChecklistRow(existing);
  }

  // --- Value Check-In Sparklines ---
  function getCardValueHistory(cardId) {
    return stmts.getValueHistory.all(Number(cardId));
  }

  function addCardValuePoint(cardId, { value, note = '', recorded_at = null } = {}) {
    const existing = stmts.getById.get(Number(cardId));
    if (!existing) return null;

    const parsed = Number.parseFloat(String(value ?? '').replace(/[$,]/g, ''));
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw Object.assign(new Error('Valid non-negative numeric value is required.'), { status: 400 });
    }
    const rounded = Math.round(parsed * 100) / 100;
    const cleanNote = normalizeText(note);
    const now = new Date().toISOString();
    const recordedAt = normalizeText(recorded_at) || now;

    const info = stmts.insertValueHistory.run(existing.id, rounded, cleanNote, recordedAt);
    const entryId = Number(info.lastInsertRowid);

    db.prepare('UPDATE cards SET est_value = ?, updated_at = ? WHERE id = ?').run(rounded, now, existing.id);

    const prevStr =
      existing.est_value !== null && existing.est_value !== undefined
        ? `$${Number(existing.est_value).toFixed(2)}`
        : 'Unset';
    addCardHistory(
      existing.id,
      `Value check-in: ${prevStr} → $${rounded.toFixed(2)}${cleanNote ? ` (${cleanNote})` : ''}`,
      now
    );

    const entry = db
      .prepare('SELECT id, card_id, value, note, recorded_at FROM card_value_history WHERE id = ?')
      .get(entryId);
    const history = getCardValueHistory(existing.id);
    const card = hydrateCardRow(stmts.getById.get(existing.id));

    return { entry, history, card };
  }

  // --- Sorting Tray Triage Queue ---
  function getTriageQueue({ includeIncomplete = false } = {}) {
    const sql = includeIncomplete
      ? `SELECT * FROM cards
         WHERE needs_triage = 1 OR (status = 'Owned' AND (location = '' OR photo_front = ''))
         ORDER BY needs_triage DESC, updated_at DESC, id DESC`
      : `SELECT * FROM cards
         WHERE needs_triage = 1
         ORDER BY updated_at DESC, id DESC`;
    const items = db.prepare(sql).all().map(hydrateCardRow);
    return { items };
  }

  function completeTriage(id, body = {}) {
    const existing = stmts.getById.get(Number(id));
    if (!existing) return null;

    const patch = { needs_triage: 0 };
    for (const key of ['sleeve', 'holder', 'location', 'binder_name', 'binder_page', 'binder_slot', 'notes']) {
      if (body[key] !== undefined) {
        patch[key] = body[key];
      }
    }

    const updated = updateCard(existing.id, patch);
    const now = new Date().toISOString();
    const summaryParts = ['Triage complete'];
    if (updated.protection) summaryParts.push(updated.protection);
    if (updated.location) summaryParts.push(`in ${updated.location}`);
    if (updated.binder_name) {
      summaryParts.push(`Binder: ${updated.binder_name}${updated.binder_page ? ` Pg ${updated.binder_page}` : ''}`);
    }
    addCardHistory(existing.id, summaryParts.join(' · '), now);

    return updated;
  }

  // --- Trade Want-List Matcher ---
  function matchTradeWants(text, { includeAllOwned = false } = {}) {
    const wants = parseChecklistText(text || '');
    const poolSql = includeAllOwned
      ? "SELECT * FROM cards WHERE status = 'Owned' ORDER BY updated_at DESC, id DESC"
      : "SELECT * FROM cards WHERE status = 'Owned' AND (qty > 1 OR for_trade = 1) ORDER BY updated_at DESC, id DESC";
    const pool = db.prepare(poolSql).all().map(hydrateCardRow);

    const matched = [];
    const unmatched = [];

    for (const want of wants) {
      const wSeason = normalizeKeyPart(want.season);
      const wSet = normalizeKeyPart(want.set_name);
      const wNum = normalizeKeyPart(normalizeCardNumber(want.card_number));
      const wPlayer = normalizeKeyPart(want.player);
      const wTeam = normalizeKeyPart(want.team);
      const wVariant = normalizeKeyPart(want.variant || 'Base');
      const wPlayerWords = wPlayer ? wPlayer.split(/\s+/).filter((w) => w.length >= 2) : [];

      const hits = pool.filter((c) => {
        if (wSeason && c.season && normalizeKeyPart(c.season) !== wSeason) return false;
        if (wSet) {
          const cSet = normalizeKeyPart(c.set_name);
          const cFam = normalizeKeyPart(c.set_family);
          const setOk =
            (cSet && (cSet === wSet || cSet.includes(wSet) || wSet.includes(cSet))) ||
            (cFam && (cFam === wSet || cFam.includes(wSet) || wSet.includes(cFam)));
          if (!setOk) return false;
        }
        if (wNum) {
          const cNum = normalizeKeyPart(normalizeCardNumber(c.card_number));
          if (!cNum || cNum !== wNum) return false;
        }
        if (wPlayer) {
          const cPlayer = normalizeKeyPart(c.player);
          const cPlayers = (c.players || []).map(normalizeKeyPart);
          const directMatch =
            cPlayer === wPlayer ||
            cPlayer.includes(wPlayer) ||
            wPlayer.includes(cPlayer) ||
            cPlayers.some((p) => p === wPlayer || p.includes(wPlayer) || wPlayer.includes(p));
          const wordsMatch =
            wPlayerWords.length > 0 && wPlayerWords.every((word) => cPlayer.includes(word));
          if (!directMatch && !wordsMatch) return false;
        } else if (wTeam) {
          const cTeam = normalizeKeyPart(c.team);
          const cTeams = (c.teams || []).map(normalizeKeyPart);
          if (cTeam !== wTeam && !cTeams.includes(wTeam)) return false;
        }

        if (wVariant && wVariant !== 'base') {
          const cVar = normalizeKeyPart(c.variant || 'Base');
          const cSub = normalizeKeyPart(c.subset || '');
          const variantOk =
            cVar === wVariant ||
            cSub === wVariant ||
            cVar.includes(wVariant) ||
            cSub.includes(wVariant) ||
            (wVariant === 'young guns' && c.is_rookie && (cVar.includes('yg') || cSub.includes('young guns'))) ||
            (wVariant === 'rookie' && c.is_rookie) ||
            (wVariant === 'auto' && c.is_auto) ||
            ((wVariant === 'patch' || wVariant === 'jersey') && c.is_mem) ||
            (wVariant === 'printing plate' && c.is_plate);
          if (!variantOk) return false;
        }

        return true;
      });

      if (hits.length) {
        matched.push({ want, cards: hits });
      } else {
        unmatched.push(want);
      }
    }

    let replyText = '';
    if (!matched.length) {
      replyText = "Checked my trade box — didn't find any matches for your want list right now.";
    } else {
      const lines = [
        `Hey! I found ${matched.length} match${matched.length === 1 ? '' : 'es'} from your want list:`
      ];
      for (const m of matched) {
        for (const c of m.cards) {
          const desc = [
            c.season,
            c.set_name,
            c.card_number ? `#${c.card_number}` : '',
            c.player,
            c.variant && c.variant !== 'Base' ? `(${c.variant})` : '',
            c.serial_number ? `[${c.serial_number}]` : ''
          ]
            .filter(Boolean)
            .join(' ');
          const extras = Math.max(0, (c.qty || 1) - 1);
          const qtyNote = extras > 0 ? `×${c.qty} (${extras} extra)` : c.for_trade ? 'FT' : `×${c.qty}`;
          const locNote = c.location ? ` · ${c.location}` : '';
          lines.push(`- ${desc} [${qtyNote}${locNote}]`);
        }
      }
      lines.push('Let me know which ones you still need and we can work out a deal!');
      replyText = lines.join('\n');
    }

    return { matched, unmatched, replyText };
  }

  // --- Grail Display Shelf & Card Roster Lineup ---
  function getCuratedShowcase() {
    const settings = getSettings();
    const grail_shelf = sanitizeGrailShelf(settings.grail_shelf);
    const card_roster = sanitizeCardRoster(settings.card_roster);

    const idSet = new Set();
    for (const id of grail_shelf.slots) {
      if (Number.isInteger(id) && id > 0) idSet.add(id);
    }
    for (const id of Object.values(card_roster.slots)) {
      if (Number.isInteger(id) && id > 0) idSet.add(id);
    }

    const cards = {};
    for (const id of idSet) {
      const row = stmts.getById.get(id);
      if (row) {
        cards[id] = hydrateCardRow(row);
      }
    }

    return { grail_shelf, card_roster, cards };
  }

  function saveCuratedShowcase({ grail_shelf, card_roster } = {}) {
    const patch = {};
    if (grail_shelf && typeof grail_shelf === 'object') {
      patch.grail_shelf = grail_shelf;
    }
    if (card_roster && typeof card_roster === 'object') {
      patch.card_roster = card_roster;
    }
    if (Object.keys(patch).length) {
      updateSettings(patch);
    }
    return getCuratedShowcase();
  }

  // --- Career Museum Timeline ---
  function getCareerTimeline(playerName) {
    const cleanName = normalizeText(playerName);
    const needle = normalizeKeyPart(cleanName);
    if (!needle) {
      return { player: '', total: 0, seasons: [] };
    }

    const rows = db
      .prepare(`
        SELECT * FROM cards
        WHERE lower(player) LIKE ? OR lower(players_json) LIKE ?
        ORDER BY set_name ASC, COALESCE(card_number_num, 9999999), lower(card_number), lower(variant)
      `)
      .all(`%${needle}%`, `%${needle}%`)
      .map(hydrateCardRow);

    const bucketMap = new Map();
    for (const c of rows) {
      const seasonKey = c.season || 'Pre-NHL';
      if (!bucketMap.has(seasonKey)) {
        bucketMap.set(seasonKey, {
          season: seasonKey,
          teams: new Set(),
          sig_variations: new Set(),
          cards: []
        });
      }
      const bucket = bucketMap.get(seasonKey);
      for (const t of c.teams || (c.team ? [c.team] : [])) {
        if (t) bucket.teams.add(t);
      }
      if (c.sig_variation) {
        bucket.sig_variations.add(c.sig_variation);
      }
      bucket.cards.push(c);
    }

    const seasonSortKey = (s) => {
      const str = String(s || '').trim();
      if (!str || /^pre[-\s]?nhl/i.test(str) || /^unspecified$/i.test(str)) return 0;
      const m = str.match(/((?:19|20)\d{2})/);
      return m ? Number.parseInt(m[1], 10) : 1;
    };

    const seasons = [...bucketMap.values()]
      .sort((a, b) => seasonSortKey(a.season) - seasonSortKey(b.season) || a.season.localeCompare(b.season))
      .map((b) => ({
        season: b.season,
        teams: [...b.teams],
        sig_variations: [...b.sig_variations],
        cards: b.cards
      }));

    return {
      player: cleanName,
      total: rows.length,
      seasons
    };
  }

  // --- "Ask My Collection" Deterministic Offline NL Q&A ---
  function askCollection(question) {
    const rawQ = normalizeText(question);
    if (!rawQ) {
      return {
        answer: 'Ask a question about your collection (e.g., "show me chunky Flames autos" or "which cards need a mag-touch?").',
        cards: [],
        total: 0,
        parsedFilters: {}
      };
    }

    const lowerQ = rawQ.toLowerCase();
    const parsedFilters = {};

    // 1. Status
    if (/\b(?:incoming|in\s+the\s+mail|mailday|mail|on\s+the\s+way)\b/i.test(lowerQ)) {
      parsedFilters.status = 'Incoming';
    } else if (/\b(?:want\s*list|wants?|looking\s+for)\b/i.test(lowerQ)) {
      parsedFilters.status = 'Want';
    }

    // 2. Flags & special serials
    if (/\b(?:autos?|autographs?|signed|sigs?)\b/i.test(lowerQ)) parsedFilters.is_auto = true;
    if (/\b(?:patch(?:es)?|mems?|memorabilia|jerseys?(?!\s*(?:match|#|number))|relics?|swatch(?:es)?|fight\s+strap)\b/i.test(lowerQ)) {
      parsedFilters.is_mem = true;
    }
    if (/\b(?:rookies?|rcs?|ygs?|young\s+guns|future\s+watch)\b/i.test(lowerQ)) parsedFilters.is_rookie = true;
    if (/\b(?:dupes?|duplicates?|extras?)\b/i.test(lowerQ)) parsedFilters.dupes = true;
    if (/\b(?:for\s+trade|traders?|tradeable|\bft\b)\b/i.test(lowerQ)) parsedFilters.for_trade = true;
    if (/\b(?:pc|personal\s+collection)\b/i.test(lowerQ)) parsedFilters.is_pc = true;
    if (/\b(?:favs?|favorites?|favourites?|grails?)\b/i.test(lowerQ)) parsedFilters.is_fav = true;
    if (/\b(?:sentimental|memories)\b/i.test(lowerQ)) parsedFilters.is_sentimental = true;
    if (/\b(?:blah|meh)\b/i.test(lowerQ)) parsedFilters.is_blah = true;
    if (/\b(?:grade\s*candidates?|to\s+grade|grading|grade)\b/i.test(lowerQ)) parsedFilters.grade_candidate = true;
    if (/(?:1\/1|\bone\s+of\s+one\b|\b1\s+of\s+1\b)/i.test(lowerQ)) parsedFilters.is_one_of_one = true;
    if (/\b(?:bookends?|first\s+print|last\s+print)\b/i.test(lowerQ)) parsedFilters.is_bookend = true;
    if (/\b(?:jersey\s+match(?:es)?|jersey\s*#|jersey\s+number\s+match)\b/i.test(lowerQ)) {
      parsedFilters.is_jersey_match = true;
    }
    if (/\b(?:special\s+serials?)\b/i.test(lowerQ)) parsedFilters.is_special_serial = true;
    if (/\b(?:triage|sorting\s+tray|unsorted)\b/i.test(lowerQ)) parsedFilters.needs_triage = true;

    // 3. Thickness
    const minPtMatch = lowerQ.match(/(?:(\d{2,3})\s*pt\s*\+|(?:at\s+least|over|>=?)\s*(\d{2,3})\s*pt)/i);
    if (minPtMatch) {
      parsedFilters.min_pt = Number.parseInt(minPtMatch[1] || minPtMatch[2], 10);
    } else {
      const exactPtMatch = lowerQ.match(/\b(\d{2,3})\s*pt\b/i);
      if (exactPtMatch) {
        parsedFilters.thickness_pt = Number.parseInt(exactPtMatch[1], 10);
      } else if (/\b(?:chunky|thick|thicc)\b/i.test(lowerQ)) {
        parsedFilters.min_pt = 55;
      }
    }

    // 4. Material
    if (/\b(?:printing\s+plates?|plates?)\b/i.test(lowerQ)) {
      parsedFilters.material = 'Printing Plate';
      parsedFilters.is_plate = true;
    } else if (/\b(?:chrome|chromium)\b/i.test(lowerQ)) {
      parsedFilters.material = 'Chrome';
    } else if (/\b(?:acetate|clear\s+cut)\b/i.test(lowerQ)) {
      parsedFilters.material = 'Acetate';
    } else if (/\bcanvas\b/i.test(lowerQ)) {
      parsedFilters.material = 'Canvas';
    } else if (/\b(?:foil|metal)\b/i.test(lowerQ)) {
      parsedFilters.material = 'Foil / Metal';
    } else if (/\b(?:vintage|soft\s+cardboard)\b/i.test(lowerQ)) {
      parsedFilters.material = 'Soft / Vintage';
    }

    // 5. Protection / Needs
    if (/\b(?:needs?\s+(?:a\s+)?(?:case|cases|mag(?:-?touch)?|sleeve|toploader|upgrade)|unprotected|needs?\s+protection)\b/i.test(lowerQ)) {
      parsedFilters.needs_upgrade = true;
    }
    if (/\b(?:mag[-\s]?touch(?:es)?|one[-\s]?touch(?:es)?|magnetic)\b/i.test(lowerQ)) {
      parsedFilters.protection = 'Mag-Touch';
    } else if (/\b(?:top\s*loaders?)\b/i.test(lowerQ)) {
      parsedFilters.protection = 'Toploader';
    } else if (/\b(?:inner\s+sleeves?)\b/i.test(lowerQ)) {
      parsedFilters.protection = 'Inner Sleeve';
    } else if (/\b(?:outer\s+sleeves?)\b/i.test(lowerQ)) {
      parsedFilters.protection = 'Outer Sleeve';
    } else if (/\b(?:graded\s+slabs?|slabs?)\b/i.test(lowerQ)) {
      parsedFilters.protection = 'Graded Slab';
    } else if (/\b(?:binder\s+pages?)\b/i.test(lowerQ)) {
      parsedFilters.protection = 'Binder Page';
    }

    // 6. Season
    const seasonMatch = rawQ.match(/\b((?:19|20)\d{2}-\d{2})\b/);
    if (seasonMatch) {
      parsedFilters.season = seasonMatch[1];
    }

    // 7. Team matching (NHL_TEAMS names, nicknames, and unambiguous codes)
    const AMBIGUOUS_CODES = new Set(['ALL', 'CAN', 'USA', 'CAR', 'SEA', 'VAN', 'COL', 'MIN', 'ANA', 'PIT', 'CHK']);
    const TEAM_ALIASES = {
      habs: 'MTL',
      canadiens: 'MTL',
      leafs: 'TOR',
      'maple leafs': 'TOR',
      wings: 'DET',
      'red wings': 'DET',
      hawks: 'CHI',
      blackhawks: 'CHI',
      avs: 'COL',
      avalanche: 'COL',
      bolts: 'TBL',
      lightning: 'TBL',
      pens: 'PIT',
      penguins: 'PIT',
      caps: 'WSH',
      capitals: 'WSH',
      nucks: 'VAN',
      canucks: 'VAN',
      sens: 'OTT',
      senators: 'OTT',
      isles: 'NYI',
      islanders: 'NYI',
      rags: 'NYR',
      rangers: 'NYR',
      preds: 'NSH',
      predators: 'NSH',
      jackets: 'CBJ',
      'blue jackets': 'CBJ',
      knights: 'VGK',
      'golden knights': 'VGK',
      canes: 'CAR',
      hurricanes: 'CAR',
      yotes: 'ARI',
      coyotes: 'ARI',
      nordiques: 'QUE',
      whalers: 'HFD'
    };

    for (const [alias, code] of Object.entries(TEAM_ALIASES)) {
      const re = new RegExp(`\\b${alias.replace(/\s+/g, '\\s+')}\\b`, 'i');
      if (re.test(lowerQ)) {
        parsedFilters.team = code;
        break;
      }
    }
    if (!parsedFilters.team) {
      for (const t of NHL_TEAMS) {
        const fullRe = new RegExp(`\\b${t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (fullRe.test(lowerQ)) {
          parsedFilters.team = t.code;
          break;
        }
        const words = t.name.split(/\s+/);
        const nick = words[words.length - 1];
        if (nick.length >= 4 && !['Club', 'Hockey', 'Stars', 'Team', 'Card'].includes(nick)) {
          const nickRe = new RegExp(`\\b${nick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
          if (nickRe.test(lowerQ)) {
            parsedFilters.team = t.code;
            break;
          }
        }
        const codeRe = AMBIGUOUS_CODES.has(t.code)
          ? new RegExp(`\\b${t.code}\\b`)
          : new RegExp(`\\b${t.code}\\b`, 'i');
        if (codeRe.test(rawQ)) {
          parsedFilters.team = t.code;
          break;
        }
      }
    }

    // 8. Data-driven matching from collection (locations, sets, players)
    const allCards = db.prepare('SELECT * FROM cards ORDER BY updated_at DESC, id DESC').all().map(hydrateCardRow);

    const distinctLocations = [...new Set(allCards.map((c) => c.location).filter(Boolean))].sort(
      (a, b) => b.length - a.length
    );
    for (const loc of distinctLocations) {
      const escaped = loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(lowerQ)) {
        parsedFilters.location = loc;
        break;
      }
    }

    const SET_KEYWORDS = [
      'allure',
      'o-pee-chee platinum',
      'opc platinum',
      'o-pee-chee',
      'series 1',
      'series 2',
      'extended',
      'sp authentic',
      'sp game used',
      'the cup',
      'artifacts',
      'tim hortons',
      'black diamond',
      'stature',
      'clear cut',
      'trilogy',
      'synergy',
      'metal universe',
      'premier',
      'mvp',
      'parkhurst',
      'prizm',
      'upper deck ice'
    ];
    for (const sk of SET_KEYWORDS) {
      if (new RegExp(`\\b${sk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lowerQ)) {
        parsedFilters.set_keyword = sk === 'opc platinum' ? 'o-pee-chee platinum' : sk;
        break;
      }
    }
    if (!parsedFilters.set_keyword) {
      const distinctSets = [...new Set(allCards.map((c) => c.set_name).filter(Boolean))].sort(
        (a, b) => b.length - a.length
      );
      for (const s of distinctSets) {
        const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${escaped}\\b`, 'i').test(lowerQ)) {
          parsedFilters.set_keyword = s;
          break;
        }
      }
    }

    const STOP_WORDS = new Set([
      'the', 'and', 'for', 'with', 'from', 'that', 'this', 'have', 'what', 'which', 'show', 'find',
      'list', 'all', 'cards', 'card', 'many', 'how', 'much', 'worth', 'value', 'total', 'box', 'binder',
      'auto', 'autos', 'patch', 'rookie', 'rookies', 'dupe', 'dupes', 'want', 'wants', 'mail', 'incoming',
      'chrome', 'allure', 'acetate', 'plate', 'plates', 'chunky', 'thick', 'needs', 'need', 'case',
      'sleeve', 'inner', 'outer', 'mag', 'touch', 'grade', 'bookend', 'jersey', 'match', 'fav', 'blah',
      'sentimental', 'trade', 'special', 'serial', 'serials'
    ]);

    const playerSet = new Set();
    for (const c of allCards) {
      for (const p of c.players || [c.player]) {
        if (p) playerSet.add(p);
      }
    }
    const sortedPlayers = [...playerSet].sort((a, b) => b.length - a.length);
    for (const p of sortedPlayers) {
      const escapedFull = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escapedFull}\\b`, 'i').test(lowerQ)) {
        parsedFilters.player = p;
        break;
      }
    }
    if (!parsedFilters.player) {
      for (const p of sortedPlayers) {
        const parts = p.split(/\s+/);
        const last = parts[parts.length - 1];
        if (last && last.length >= 3 && !STOP_WORDS.has(last.toLowerCase())) {
          const escapedLast = last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          if (new RegExp(`\\b${escapedLast}\\b`, 'i').test(lowerQ)) {
            parsedFilters.player = p;
            break;
          }
        }
      }
    }

    // Filter cards using parsedFilters
    const hasAnyFilter = Object.keys(parsedFilters).length > 0;
    const matchedCards = allCards.filter((c) => {
      if (parsedFilters.status && (c.status || 'Owned') !== parsedFilters.status) return false;
      if (parsedFilters.is_auto && !c.is_auto) return false;
      if (parsedFilters.is_mem && !c.is_mem) return false;
      if (parsedFilters.is_rookie && !c.is_rookie) return false;
      if (parsedFilters.dupes && (c.qty || 1) <= 1) return false;
      if (parsedFilters.for_trade && !c.for_trade && (c.qty || 1) <= 1) return false;
      if (parsedFilters.is_pc && !c.is_pc) return false;
      if (parsedFilters.is_fav && !c.is_fav) return false;
      if (parsedFilters.is_sentimental && !c.is_sentimental) return false;
      if (parsedFilters.is_blah && !c.is_blah) return false;
      if (parsedFilters.grade_candidate && !c.grade_candidate) return false;
      if (parsedFilters.needs_triage && !c.needs_triage) return false;
      if (parsedFilters.needs_upgrade && !c.needs_upgrade) return false;

      if (parsedFilters.is_one_of_one || parsedFilters.is_bookend || parsedFilters.is_jersey_match || parsedFilters.is_special_serial) {
        const sInfo = analyzeSerial(c.serial_number, c.jersey_number);
        if (parsedFilters.is_one_of_one && !sInfo.is_one_of_one) return false;
        if (parsedFilters.is_bookend && !sInfo.is_bookend) return false;
        if (parsedFilters.is_jersey_match && !sInfo.is_jersey_match) return false;
        if (parsedFilters.is_special_serial && !c.is_special_serial) return false;
      }

      if (parsedFilters.min_pt && (Number(c.thickness_pt) || 35) < parsedFilters.min_pt) return false;
      if (parsedFilters.thickness_pt && (Number(c.thickness_pt) || 35) !== parsedFilters.thickness_pt) return false;

      if (parsedFilters.material) {
        const matMatch = normalizeKeyPart(c.material) === normalizeKeyPart(parsedFilters.material);
        const plateMatch = parsedFilters.is_plate && Boolean(c.is_plate);
        if (!matMatch && !plateMatch) return false;
      }

      if (parsedFilters.protection) {
        const pNeedle = normalizeKeyPart(parsedFilters.protection);
        const matchesProt =
          normalizeKeyPart(c.protection).includes(pNeedle) ||
          normalizeKeyPart(c.holder).includes(pNeedle) ||
          normalizeKeyPart(c.sleeve).includes(pNeedle) ||
          normalizeKeyPart(c.target_protection).includes(pNeedle);
        if (!matchesProt) return false;
      }

      if (parsedFilters.season && normalizeKeyPart(c.season) !== normalizeKeyPart(parsedFilters.season)) {
        return false;
      }

      if (parsedFilters.team) {
        const tCode = parsedFilters.team;
        if (c.team !== tCode && !(c.teams || []).includes(tCode)) return false;
      }

      if (parsedFilters.location && normalizeKeyPart(c.location) !== normalizeKeyPart(parsedFilters.location)) {
        return false;
      }

      if (parsedFilters.set_keyword) {
        const sk = normalizeKeyPart(parsedFilters.set_keyword);
        const inSet =
          normalizeKeyPart(c.set_name).includes(sk) ||
          normalizeKeyPart(c.set_family).includes(sk) ||
          normalizeKeyPart(c.subset).includes(sk);
        if (!inSet) return false;
      }

      if (parsedFilters.player) {
        const pNeedle = normalizeKeyPart(parsedFilters.player);
        const inPlayer =
          normalizeKeyPart(c.player).includes(pNeedle) ||
          (c.players || []).some((p) => normalizeKeyPart(p).includes(pNeedle));
        if (!inPlayer) return false;
      }

      // Fallback keyword search if no structured filter matched
      if (!hasAnyFilter) {
        const tokens = lowerQ.split(/\s+/).filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
        if (!tokens.length) return true;
        const hay = [
          c.player, c.team, c.season, c.set_name, c.subset, c.variant,
          c.card_number, c.location, c.material, c.protection, c.notes
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      }

      return true;
    });

    const totalQty = matchedCards.reduce((sum, c) => sum + (c.qty || 1), 0);
    const totalValue = Math.round(
      matchedCards.reduce((sum, c) => sum + (Number(c.est_value) || 0) * (c.qty || 1), 0) * 100
    ) / 100;

    const filterSummary = Object.entries(parsedFilters)
      .map(([k, v]) => (v === true ? k.replace(/^is_/, '').replace(/_/g, ' ') : `${k.replace(/_/g, ' ')}: ${v}`))
      .join(', ');

    let answer;
    if (!matchedCards.length) {
      answer = `No cards matched${filterSummary ? ` (${filterSummary})` : ` "${rawQ}"`}.`;
    } else {
      const valuePart = totalValue > 0 ? ` · Est. value $${totalValue.toFixed(2)}` : '';
      const qtyPart = totalQty !== matchedCards.length ? ` (${totalQty} physical copies)` : '';
      answer = `Found ${matchedCards.length} card${matchedCards.length === 1 ? '' : 's'}${qtyPart}${valuePart}${filterSummary ? ` matching ${filterSummary}` : ''}.`;
    }

    return {
      answer,
      cards: matchedCards,
      total: matchedCards.length,
      parsedFilters
    };
  }

  function close() {
    db.close();
  }

  return {
    db,
    getSettings,
    updateSettings,
    getFieldListsWithUsage,
    addFieldListValue,
    deleteFieldListValue,
    renameFieldListValue,
    getCard,
    getCardHistory,
    getCardValueHistory,
    addCardValuePoint,
    getTriageQueue,
    completeTriage,
    matchTradeWants,
    getCuratedShowcase,
    saveCuratedShowcase,
    getCareerTimeline,
    askCollection,
    addOrIncrementCard,
    updateCard,
    setCardStatus,
    toggleCardFlags,
    splitCardCopy,
    keepBestCopy,
    adjustQty,
    deleteCard,
    restoreCard,
    findMatches,
    listCards,
    getSummary,
    getSetsOverview,
    compareSetOverYears,
    getPlayerPc,
    getNeedsSupplies,
    getBindersOverview,
    saveBinders,
    assignBinderSlot,
    getBoxLabels,
    getBoxCapacityOverview,
    getRainbowsOverview,
    saveRainbows,
    listTradeSessions,
    saveTradeSession,
    deleteTradeSession,
    completeTradeSession,
    listRipSessions,
    saveRipSession,
    deleteRipSession,
    listChecklists,
    saveChecklist,
    deleteChecklist,
    getCollectionWrapped,
    getRandomCard,
    bulkUpdate,
    bulkEditLines,
    reapplyProtectionRules,
    bulkDelete,
    importCards,
    exportAll,
    close
  };
}
