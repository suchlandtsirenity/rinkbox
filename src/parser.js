// Quick-paste line parser and RFC-4180 CSV parser/serializer for hockey cards

import { NHL_TEAMS, normalizeTeam } from '../public/shared-data.js';

const TEAM_CODES = new Set(NHL_TEAMS.map((t) => t.code));

export function parseQuickLines(text, defaults = {}) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'));

  const results = [];

  for (const rawLine of lines) {
    let line = rawLine;
    let qty = 1;
    let is_rookie = 0;
    let is_auto = 0;
    let is_mem = 0;
    let is_insert = 0;
    let is_pc = 0;
    let for_trade = 0;
    let serial_number = '';
    let variant = defaults.variant || 'Base';
    let location = defaults.location || '';
    let notes = '';

    // Extract optional trailing note after " - " or " | "
    const pipeParts = line.split(/\s+\|\s+/);
    if (pipeParts.length > 1) {
      line = pipeParts[0].trim();
      notes = pipeParts.slice(1).join(' | ').trim();
    }

    // Extract quantity multiplier like x3, X2, (x4), qty:3, *3
    const qtyMatch = line.match(/(?:^|\s)(?:\(?[xX*](\d+)\)?|qty[:=](\d+))(?=\s|$)/);
    if (qtyMatch) {
      qty = Math.max(1, Number.parseInt(qtyMatch[1] || qtyMatch[2], 10) || 1);
      line = line.replace(qtyMatch[0], ' ').trim();
    }

    // Extract serial numbering like 42/99 or /250
    const serialMatch = line.match(/(?:^|\s)(\d*\/\d+)(?=\s|$)/);
    if (serialMatch) {
      serial_number = serialMatch[1];
      line = line.replace(serialMatch[0], ' ').trim();
    }

    // Extract variant/tag keywords
    const tagMatchers = [
      { re: /(?:^|\s)(YG|Young\s+Guns)(?=\s|$)/i, fn: () => { is_rookie = 1; variant = 'Young Guns'; } },
      { re: /(?:^|\s)(RC|Rookie)(?=\s|$)/i, fn: () => { is_rookie = 1; } },
      { re: /(?:^|\s)(AUTO|Autograph)(?=\s|$)/i, fn: () => { is_auto = 1; } },
      { re: /(?:^|\s)(MEM|PATCH|JERSEY|JSY)(?=\s|$)/i, fn: () => { is_mem = 1; } },
      { re: /(?:^|\s)(INSERT)(?=\s|$)/i, fn: () => { is_insert = 1; } },
      { re: /(?:^|\s)(PC)(?=\s|$)/i, fn: () => { is_pc = 1; } },
      { re: /(?:^|\s)(FT|TRADE)(?=\s|$)/i, fn: () => { for_trade = 1; } }
    ];

    for (const { re, fn } of tagMatchers) {
      const m = line.match(re);
      if (m) {
        fn();
        line = line.replace(m[0], ' ').trim();
      }
    }

    // Extract optional leading card number (#201, 201, YG-201, C14)
    let card_number = '';
    const numMatch = line.match(/^#?([A-Za-z]{0,4}-?\d+[A-Za-z]?)\s+(.+)$/);
    if (numMatch) {
      card_number = numMatch[1];
      line = numMatch[2].trim();
    }

    // Check if last token is a 3-letter NHL team code
    let team = defaults.team || '';
    const tokens = line.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2) {
      const lastUpper = tokens[tokens.length - 1].replace(/[(),]/g, '').toUpperCase();
      if (TEAM_CODES.has(lastUpper)) {
        team = lastUpper;
        tokens.pop();
      }
    }

    const player = tokens.join(' ').trim();
    if (!player) continue;

    results.push({
      season: defaults.season || '',
      set_name: defaults.set_name || '',
      card_number,
      player,
      team,
      variant,
      serial_number,
      qty,
      is_rookie,
      is_auto,
      is_mem,
      is_insert,
      is_pc,
      for_trade,
      condition: defaults.condition || 'NM-MT',
      graded: '',
      location,
      est_value: null,
      notes
    });
  }

  return results;
}

export function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const CSV_COLUMNS = [
  'season',
  'set_name',
  'card_number',
  'player',
  'team',
  'variant',
  'serial_number',
  'qty',
  'extras',
  'is_rookie',
  'is_auto',
  'is_mem',
  'is_insert',
  'is_pc',
  'for_trade',
  'condition',
  'graded',
  'location',
  'est_value',
  'notes'
];

export function cardsToCsv(cards, { dupesOnly = false } = {}) {
  const header = CSV_COLUMNS.join(',');
  const lines = [header];
  for (const c of cards) {
    const extras = Math.max(0, (c.qty || 1) - 1);
    if (dupesOnly && extras <= 0 && !c.for_trade) continue;
    const row = CSV_COLUMNS.map((col) => {
      if (col === 'extras') return csvEscape(extras);
      return csvEscape(c[col]);
    });
    lines.push(row.join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const input = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));

  const pick = (obj, ...aliases) => {
    for (const a of aliases) {
      if (obj[a] !== undefined && obj[a] !== '') return obj[a];
    }
    return '';
  };

  const toBool = (v) => ['1', 'true', 'yes', 'y', 'x'].includes(String(v).trim().toLowerCase()) ? 1 : 0;

  const cards = [];
  for (let r = 1; r < rows.length; r++) {
    const vals = rows[r];
    if (vals.every((v) => !String(v).trim())) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = vals[c] ?? '';
    }
    const player = pick(obj, 'player', 'player_name', 'name');
    if (!player) continue;

    cards.push({
      season: pick(obj, 'season', 'year'),
      set_name: pick(obj, 'set_name', 'set', 'brand', 'product'),
      card_number: pick(obj, 'card_number', 'number', 'card_num', 'card_no', '#'),
      player,
      team: normalizeTeam(pick(obj, 'team', 'club')),
      variant: pick(obj, 'variant', 'parallel', 'subset', 'insert') || 'Base',
      serial_number: pick(obj, 'serial_number', 'serial', 'numbered', 'print_run'),
      qty: Number.parseInt(pick(obj, 'qty', 'quantity', 'count') || '1', 10) || 1,
      is_rookie: toBool(pick(obj, 'is_rookie', 'rookie', 'rc')),
      is_auto: toBool(pick(obj, 'is_auto', 'auto', 'autograph')),
      is_mem: toBool(pick(obj, 'is_mem', 'mem', 'memorabilia', 'jersey', 'patch')),
      is_insert: toBool(pick(obj, 'is_insert', 'insert_flag')),
      is_pc: toBool(pick(obj, 'is_pc', 'pc', 'personal_collection')),
      for_trade: toBool(pick(obj, 'for_trade', 'trade', 'ft')),
      condition: pick(obj, 'condition', 'cond') || 'NM-MT',
      graded: pick(obj, 'graded', 'grade', 'slab'),
      location: pick(obj, 'location', 'box', 'binder', 'storage'),
      est_value: pick(obj, 'est_value', 'value', 'price') || null,
      notes: pick(obj, 'notes', 'note', 'comments')
    });
  }

  return cards;
}
