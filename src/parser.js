// Quick-paste line parser and RFC-4180 CSV parser/serializer for hockey cards

import { NHL_TEAMS, parseTeamsList } from '../public/shared-data.js';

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
    let is_plate = 0;
    let plate_color = '';
    let serial_number = '';
    let thickness_pt = defaults.thickness_pt || '';
    let material = defaults.material || '';
    let variant = defaults.variant || 'Base';
    let location = defaults.location || '';
    let protection = defaults.protection || 'Auto';
    let notes = '';

    // Extract optional trailing note after " | "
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

    // Extract thickness like 35pt, 55pt, 130pt, 180pt
    const ptMatch = line.match(/(?:^|\s)(\d{2,3})pt(?=\s|$)/i);
    if (ptMatch) {
      thickness_pt = Number.parseInt(ptMatch[1], 10);
      line = line.replace(ptMatch[0], ' ').trim();
    }

    // Extract serial numbering like 42/99, 1/1, or /250
    const serialMatch = line.match(/(?:^|\s)(\d*\/\d+)(?=\s|$)/);
    if (serialMatch) {
      serial_number = serialMatch[1];
      line = line.replace(serialMatch[0], ' ').trim();
    }

    // Extract Printing Plate + optional CMYK color
    const plateMatch = line.match(/(?:^|\s)(?:(cyan|magenta|yellow|black)\s+)?(?:printing\s+plate|plate)(?:\s+(cyan|magenta|yellow|black))?(?=\s|$)/i);
    if (plateMatch) {
      is_plate = 1;
      material = 'Printing Plate';
      const rawColor = plateMatch[1] || plateMatch[2] || '';
      if (rawColor) {
        plate_color = rawColor[0].toUpperCase() + rawColor.slice(1).toLowerCase();
      }
      if (!serial_number) serial_number = '1/1';
      if (variant === 'Base') variant = 'Printing Plate';
      line = line.replace(plateMatch[0], ' ').trim();
    }

    // Material keywords
    const materialMatchers = [
      { re: /(?:^|\s)(acetate|clear\s+cut)(?=\s|$)/i, val: 'Acetate' },
      { re: /(?:^|\s)(chrome|chromium)(?=\s|$)/i, val: 'Chrome' },
      { re: /(?:^|\s)(canvas)(?=\s|$)/i, val: 'Canvas' }
    ];
    for (const { re, val } of materialMatchers) {
      const m = line.match(re);
      if (m) {
        material = val;
        line = line.replace(m[0], ' ').trim();
      }
    }

    // Extract variant/tag keywords
    const tagMatchers = [
      { re: /(?:^|\s)(YG|Young\s+Guns)(?=\s|$)/i, fn: () => { is_rookie = 1; variant = 'Young Guns'; } },
      { re: /(?:^|\s)(RC|Rookie)(?=\s|$)/i, fn: () => { is_rookie = 1; } },
      { re: /(?:^|\s)(AUTO|Autograph)(?=\s|$)/i, fn: () => { is_auto = 1; } },
      { re: /(?:^|\s)(MEM|PATCH|JERSEY|JSY|TAG)(?=\s|$)/i, fn: () => { is_mem = 1; } },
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

    // Check if trailing tokens are 3-letter NHL team codes (supports multi-team like CGY/EDM!)
    let team = defaults.team || '';
    const tokens = line.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2) {
      const lastRaw = tokens[tokens.length - 1].replace(/[(),]/g, '');
      const candidateParts = lastRaw.split('/').map((x) => x.toUpperCase()).filter(Boolean);
      if (candidateParts.length && candidateParts.every((code) => TEAM_CODES.has(code))) {
        team = candidateParts.join(' / ');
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
      is_plate,
      plate_color,
      material,
      thickness_pt,
      protection,
      condition: defaults.condition || '',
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
  'set_family',
  'set_name',
  'subset',
  'card_number',
  'player',
  'team',
  'card_format',
  'variant',
  'serial_number',
  'jersey_number',
  'qty',
  'extras',
  'material',
  'finish',
  'patch_type',
  'sig_variation',
  'thickness_pt',
  'sleeve',
  'holder',
  'protection',
  'target_protection',
  'is_rookie',
  'is_auto',
  'is_mem',
  'is_plate',
  'plate_color',
  'is_insert',
  'is_pc',
  'for_trade',
  'is_fav',
  'is_sentimental',
  'is_blah',
  'status',
  'needs_triage',
  'mail_note',
  'condition',
  'flaws',
  'grade_candidate',
  'grade_service',
  'graded',
  'location',
  'binder_name',
  'binder_page',
  'binder_slot',
  'paid_price',
  'source',
  'est_value',
  'distinct_reason',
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
      if (col === 'flaws') return csvEscape(Array.isArray(c.flaws) ? c.flaws.join('; ') : '');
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
    const player = pick(obj, 'player', 'players', 'player_name', 'name');
    if (!player) continue;

    cards.push({
      season: pick(obj, 'season', 'year'),
      set_family: pick(obj, 'set_family', 'product_line', 'family', 'brand_line'),
      set_name: pick(obj, 'set_name', 'set', 'brand', 'product'),
      subset: pick(obj, 'subset', 'sub_set', 'insert_set'),
      card_number: pick(obj, 'card_number', 'number', 'card_num', 'card_no', '#'),
      player,
      team: parseTeamsList(pick(obj, 'team', 'teams', 'club')).join(' / '),
      card_format: pick(obj, 'card_format', 'format'),
      variant: pick(obj, 'variant', 'parallel', 'insert') || 'Base',
      serial_number: pick(obj, 'serial_number', 'serial', 'numbered', 'print_run'),
      jersey_number: pick(obj, 'jersey_number', 'jersey', 'jersey_num', 'jersey_no').replace(/^#/, ''),
      qty: Number.parseInt(pick(obj, 'qty', 'quantity', 'count') || '1', 10) || 1,
      material: pick(obj, 'material', 'stock', 'card_stock'),
      finish: pick(obj, 'finish', 'surface_finish', 'coating', 'holo_foil'),
      patch_type: pick(obj, 'patch_type', 'patch', 'swatch_type'),
      sig_variation: pick(obj, 'sig_variation', 'sig', 'auto_variation', 'signature'),
      thickness_pt: pick(obj, 'thickness_pt', 'pt', 'thickness'),
      sleeve: pick(obj, 'sleeve', 'sleeved'),
      holder: pick(obj, 'holder', 'case', 'outer_case'),
      protection: pick(obj, 'protection'),
      target_protection: pick(obj, 'target_protection', 'wants_case', 'needs_case'),
      is_rookie: toBool(pick(obj, 'is_rookie', 'rookie', 'rc')),
      is_auto: toBool(pick(obj, 'is_auto', 'auto', 'autograph')),
      is_mem: toBool(pick(obj, 'is_mem', 'mem', 'memorabilia', 'jersey', 'patch')),
      is_plate: toBool(pick(obj, 'is_plate', 'plate', 'printing_plate')),
      plate_color: pick(obj, 'plate_color', 'cmyk'),
      is_insert: toBool(pick(obj, 'is_insert', 'insert_flag')),
      is_pc: toBool(pick(obj, 'is_pc', 'pc', 'personal_collection')),
      for_trade: toBool(pick(obj, 'for_trade', 'trade', 'ft')),
      is_fav: toBool(pick(obj, 'is_fav', 'fav', 'favorite', 'favourite')),
      is_sentimental: toBool(pick(obj, 'is_sentimental', 'sentimental')),
      is_blah: toBool(pick(obj, 'is_blah', 'blah')),
      status: pick(obj, 'status', 'card_status') || 'Owned',
      needs_triage: toBool(pick(obj, 'needs_triage', 'triage', 'sorting_tray')),
      mail_note: pick(obj, 'mail_note', 'tracking', 'mail'),
      condition: pick(obj, 'condition', 'cond'),
      flaws: pick(obj, 'flaws', 'surface_flaws')
        ? pick(obj, 'flaws', 'surface_flaws').split(/[;|]/).map((s) => s.trim()).filter(Boolean)
        : [],
      grade_candidate: toBool(pick(obj, 'grade_candidate', 'to_grade')),
      grade_service: pick(obj, 'grade_service', 'grading_service'),
      graded: pick(obj, 'graded', 'grade', 'slab'),
      location: pick(obj, 'location', 'box', 'binder', 'storage'),
      binder_name: pick(obj, 'binder_name'),
      binder_page: pick(obj, 'binder_page') || null,
      binder_slot: pick(obj, 'binder_slot') || null,
      paid_price: pick(obj, 'paid_price', 'paid', 'cost') || null,
      source: pick(obj, 'source', 'acquired_from'),
      est_value: pick(obj, 'est_value', 'value', 'price') || null,
      distinct_reason: pick(obj, 'distinct_reason', 'not_a_dupe', 'difference'),
      notes: pick(obj, 'notes', 'note', 'comments')
    });
  }

  return cards;
}
