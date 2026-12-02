// Deterministic hockey card checklist parser (Beckett / Cardboard Connection / TCDB formats)

import { NHL_TEAMS } from '../public/shared-data.js';

const TEAM_CODE_SET = new Set(NHL_TEAMS.map((t) => t.code));
const TEAM_LOOKUP = new Map();

for (const t of NHL_TEAMS) {
  TEAM_LOOKUP.set(t.code.toLowerCase(), t.code);
  TEAM_LOOKUP.set(t.name.toLowerCase(), t.code);
  // Also index nickname (last word or last two words for multi-word nicknames)
  const words = t.name.split(/\s+/);
  if (words.length >= 2) {
    const last = words[words.length - 1].toLowerCase();
    if (!['club', 'hockey', 'stars', 'wings', 'leafs', 'jackets', 'knights', 'canadiens'].includes(last)) {
      TEAM_LOOKUP.set(last, t.code);
    }
    const lastTwo = words.slice(-2).join(' ').toLowerCase();
    if (['maple leafs', 'red wings', 'blue jackets', 'golden knights', 'north stars', 'hockey club'].includes(lastTwo)) {
      TEAM_LOOKUP.set(lastTwo, t.code);
    }
  }
}
// Common aliases in Beckett / TCDB checklists
TEAM_LOOKUP.set('montréal canadiens', 'MTL');
TEAM_LOOKUP.set('canadiens', 'MTL');
TEAM_LOOKUP.set('st louis blues', 'STL');
TEAM_LOOKUP.set('utah mammoth', 'UTA');
TEAM_LOOKUP.set('la kings', 'LAK');
TEAM_LOOKUP.set('nj devils', 'NJD');
TEAM_LOOKUP.set('ny islanders', 'NYI');
TEAM_LOOKUP.set('ny rangers', 'NYR');
TEAM_LOOKUP.set('sj sharks', 'SJS');
TEAM_LOOKUP.set('tb lightning', 'TBL');

const VARIANT_PATTERNS = [
  { re: /\b(?:young\s+guns|yg)\b/i, label: 'Young Guns' },
  { re: /\bfuture\s+watch\s+auto(?:graph)?\b/i, label: 'Future Watch Auto' },
  { re: /\bfuture\s+watch\b/i, label: 'Future Watch' },
  { re: /\bmarquee\s+rookies?\b/i, label: 'Marquee Rookies' },
  { re: /\bprinting\s+plate\b/i, label: 'Printing Plate' },
  { re: /\bclear\s+cut\b/i, label: 'Clear Cut' },
  { re: /\boutburst\s+(?:silver|red|gold)\b/i, label: null },
  { re: /\bexclusives?\b/i, label: 'Exclusives' },
  { re: /\bhigh\s+gloss\b/i, label: 'High Gloss' },
  { re: /\bred\s+prism\b/i, label: 'Red Prism' },
  { re: /\bseismic\s+gold\b/i, label: 'Seismic Gold' },
  { re: /\bdeluxe\b/i, label: 'Deluxe' },
  { re: /\bcanvas\b/i, label: 'UD Canvas' },
  { re: /\bdazzlers\b/i, label: 'Dazzlers' },
  { re: /\bauto(?:graph)?\b/i, label: 'Auto' },
  { re: /\bpatch\b/i, label: 'Patch' },
  { re: /\bjersey\b/i, label: 'Jersey' },
  { re: /\brc\b/i, label: 'Rookie' }
];

function cleanStr(val) {
  return String(val ?? '').trim().replace(/\s+/g, ' ');
}

function resolveTeam(raw) {
  const s = cleanStr(raw);
  if (!s) return '';
  const direct = TEAM_LOOKUP.get(s.toLowerCase());
  if (direct) return direct;
  // Multi-team separated by /
  if (s.includes('/')) {
    const parts = s.split('/').map((p) => TEAM_LOOKUP.get(cleanStr(p).toLowerCase()) || '').filter(Boolean);
    if (parts.length) return [...new Set(parts)].join(' / ');
  }
  return '';
}

function extractVariantFromText(text, currentVariant) {
  let working = text;
  let variant = currentVariant;
  for (const { re, label } of VARIANT_PATTERNS) {
    const m = working.match(re);
    if (m) {
      if (!variant || variant === 'Base') {
        variant = label || cleanStr(m[0]);
      }
      working = working.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
    }
  }
  return { text: working, variant };
}

function isLikelyHeaderLine(line) {
  if (/^#?\d/.test(line)) return false;
  if (/\b(?:19|20)\d{2}-\d{2}\b/.test(line) && /#\S+/.test(line)) return false;
  if (/^\d+\s+cards?$/i.test(line)) return true;
  if (/^(?:base\s+set|checklist|set\s+checklist|inserts?|parallels?|rookies?|autographs?|memorabilia)$/i.test(line)) {
    return true;
  }
  return false;
}

export function parseChecklistText(text, defaults = {}) {
  const defaultSeason = cleanStr(defaults.season);
  const defaultSetName = cleanStr(defaults.set_name);
  const defaultVariant = cleanStr(defaults.variant) || 'Base';
  const defaultTeam = resolveTeam(defaults.team) || cleanStr(defaults.team);

  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'));

  const entries = [];

  for (const rawLine of lines) {
    if (isLikelyHeaderLine(rawLine)) continue;

    let season = defaultSeason;
    let set_name = defaultSetName;
    let variant = defaultVariant;
    let team = defaultTeam;
    let card_number = '';
    let player = '';

    // 1. Tab-separated format (TCDB / spreadsheet paste)
    if (rawLine.includes('\t')) {
      const cols = rawLine.split('\t').map((c) => cleanStr(c)).filter(Boolean);
      if (cols.length >= 2) {
        let idx = 0;
        if (/^(?:19|20)\d{2}-\d{2}$/.test(cols[idx])) {
          season = cols[idx++];
        }
        if (cols[idx] && /^#?[A-Za-z]{0,4}-?\d+[A-Za-z]?$/.test(cols[idx])) {
          card_number = cols[idx++].replace(/^#/, '');
        }
        if (cols[idx]) {
          player = cols[idx++];
        }
        for (let i = idx; i < cols.length; i++) {
          const maybeTeam = resolveTeam(cols[i]);
          if (maybeTeam && !team) {
            team = maybeTeam;
          } else if (cols[i] && (!variant || variant === 'Base')) {
            const v = extractVariantFromText(cols[i], variant);
            variant = v.variant;
          }
        }
        if (player) {
          entries.push({
            card_number,
            player,
            team,
            season,
            set_name,
            variant: variant || 'Base',
            raw: rawLine
          });
          continue;
        }
      }
    }

    let line = rawLine;

    // 2. Full line with Season + Set Name + #CardNumber + Player (+ optional Team/Variant)
    // e.g. "2023-24 Upper Deck Series 2 #462 Connor Zary YG"
    const fullMatch = line.match(/^((?:19|20)\d{2}-\d{2})\s+(.+?)\s+#([A-Za-z]{0,5}-?\d+[A-Za-z]?)\s+(.+)$/);
    if (fullMatch) {
      season = fullMatch[1];
      set_name = cleanStr(fullMatch[2]);
      card_number = fullMatch[3];
      line = cleanStr(fullMatch[4]);
    } else {
      // Optional leading season without #number
      const seasonPrefix = line.match(/^((?:19|20)\d{2}-\d{2})\s+(.+)$/);
      if (seasonPrefix) {
        season = seasonPrefix[1];
        line = cleanStr(seasonPrefix[2]);
      }

      // Optional leading card number: "#214 ...", "201 ...", "YG-201 ...", "12. ..."
      const numPrefix = line.match(/^#?([A-Za-z]{0,5}-?\d+[A-Za-z]?)\.?\s+(.+)$/);
      if (numPrefix) {
        card_number = numPrefix[1];
        line = cleanStr(numPrefix[2]);
      }
    }

    // 3. Extract parenthetical metadata at end or inline: (CGY), (Calgary Flames), (RC), (YG), (/99)
    line = line.replace(/\(([^)]+)\)/g, (full, inner) => {
      const val = cleanStr(inner);
      if (!val) return ' ';
      const maybeTeam = resolveTeam(val);
      if (maybeTeam) {
        team = maybeTeam;
        return ' ';
      }
      if (/^(?:rc|rookie|yg|young guns|sp|ssp|auto|autograph|patch|jersey|var|variation)$/i.test(val)) {
        const extracted = extractVariantFromText(val, variant);
        variant = extracted.variant;
        return ' ';
      }
      if (/^\/?\d+$/.test(val)) {
        return ' ';
      }
      return ' ';
    });
    line = cleanStr(line);

    // 4. Split trailing team / metadata after " - ", " – ", " — ", " | ", or ", "
    const dashMatch = line.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
    if (dashMatch) {
      const left = cleanStr(dashMatch[1]);
      const right = cleanStr(dashMatch[2]);
      const rightTeam = resolveTeam(right);
      if (rightTeam) {
        team = rightTeam;
        line = left;
      } else {
        // Check if right side has team + variant (e.g. "Calgary Flames YG")
        const vCheck = extractVariantFromText(right, variant);
        const rightTeamAfter = resolveTeam(vCheck.text);
        if (rightTeamAfter) {
          team = rightTeamAfter;
          variant = vCheck.variant;
          line = left;
        } else {
          // Might be "Player - Variant" or "Player - Unrecognized Team"
          line = left;
          if (!team && /^[A-Za-z .'-]+$/.test(right) && right.length <= 32) {
            team = right;
          }
        }
      }
    } else if (line.includes(',')) {
      const commaParts = line.split(',').map((p) => cleanStr(p)).filter(Boolean);
      if (commaParts.length >= 2) {
        const lastPart = commaParts[commaParts.length - 1];
        const maybeTeam = resolveTeam(lastPart);
        if (maybeTeam) {
          team = maybeTeam;
          line = commaParts.slice(0, -1).join(', ');
        } else {
          const vCheck = extractVariantFromText(lastPart, variant);
          const maybeTeamAfter = resolveTeam(vCheck.text);
          if (maybeTeamAfter) {
            team = maybeTeamAfter;
            variant = vCheck.variant;
            line = commaParts.slice(0, -1).join(', ');
          }
        }
      }
    }

    // 5. Extract trailing variant/rookie keywords from remaining player text
    const afterVariant = extractVariantFromText(line, variant);
    line = afterVariant.text;
    variant = afterVariant.variant;

    // 6. Check if last token is a bare 3-letter team code (e.g. "Connor Zary CGY")
    const tokens = line.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2 && !team) {
      const lastUpper = tokens[tokens.length - 1].toUpperCase();
      if (TEAM_CODE_SET.has(lastUpper)) {
        team = lastUpper;
        tokens.pop();
        line = tokens.join(' ');
      }
    }

    player = cleanStr(line).replace(/^[-–—,:;]+|[-–—,:;]+$/g, '').trim();
    if (!player && !card_number) continue;

    entries.push({
      card_number,
      player,
      team,
      season,
      set_name,
      variant: variant || 'Base',
      raw: rawLine
    });
  }

  return entries;
}
