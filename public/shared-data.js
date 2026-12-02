// Shared NHL team, hockey card sets, stock/material, pt thickness, protection, and rules reference data

export const NHL_TEAMS = [
  // Current 32 NHL franchises
  { code: 'ANA', name: 'Anaheim Ducks' },
  { code: 'BOS', name: 'Boston Bruins' },
  { code: 'BUF', name: 'Buffalo Sabres' },
  { code: 'CGY', name: 'Calgary Flames' },
  { code: 'CAR', name: 'Carolina Hurricanes' },
  { code: 'CHI', name: 'Chicago Blackhawks' },
  { code: 'COL', name: 'Colorado Avalanche' },
  { code: 'CBJ', name: 'Columbus Blue Jackets' },
  { code: 'DAL', name: 'Dallas Stars' },
  { code: 'DET', name: 'Detroit Red Wings' },
  { code: 'EDM', name: 'Edmonton Oilers' },
  { code: 'FLA', name: 'Florida Panthers' },
  { code: 'LAK', name: 'Los Angeles Kings' },
  { code: 'MIN', name: 'Minnesota Wild' },
  { code: 'MTL', name: 'Montreal Canadiens' },
  { code: 'NSH', name: 'Nashville Predators' },
  { code: 'NJD', name: 'New Jersey Devils' },
  { code: 'NYI', name: 'New York Islanders' },
  { code: 'NYR', name: 'New York Rangers' },
  { code: 'OTT', name: 'Ottawa Senators' },
  { code: 'PHI', name: 'Philadelphia Flyers' },
  { code: 'PIT', name: 'Pittsburgh Penguins' },
  { code: 'SJS', name: 'San Jose Sharks' },
  { code: 'SEA', name: 'Seattle Kraken' },
  { code: 'STL', name: 'St. Louis Blues' },
  { code: 'TBL', name: 'Tampa Bay Lightning' },
  { code: 'TOR', name: 'Toronto Maple Leafs' },
  { code: 'UTA', name: 'Utah Hockey Club' },
  { code: 'VAN', name: 'Vancouver Canucks' },
  { code: 'VGK', name: 'Vegas Golden Knights' },
  { code: 'WSH', name: 'Washington Capitals' },
  { code: 'WPG', name: 'Winnipeg Jets' },
  // Classic / relocated / special hockey card teams
  { code: 'ARI', name: 'Arizona Coyotes' },
  { code: 'ATL', name: 'Atlanta Thrashers' },
  { code: 'HFD', name: 'Hartford Whalers' },
  { code: 'MNS', name: 'Minnesota North Stars' },
  { code: 'QUE', name: 'Quebec Nordiques' },
  { code: 'PHX', name: 'Phoenix Coyotes' },
  { code: 'CAN', name: 'Team Canada' },
  { code: 'USA', name: 'Team USA' },
  { code: 'ALL', name: 'All-Star / Multi-Team' },
  { code: 'CHK', name: 'Checklist / Team Card' }
];

export const POPULAR_SETS = [
  'Upper Deck Series 1',
  'Upper Deck Series 2',
  'Upper Deck Extended Series',
  'Upper Deck Allure',
  'O-Pee-Chee',
  'O-Pee-Chee Platinum',
  'Tim Hortons',
  'Upper Deck MVP',
  'Upper Deck Artifacts',
  'Upper Deck SP Authentic',
  'Upper Deck SPx',
  'Upper Deck Ice',
  'Upper Deck Synergy',
  'Upper Deck Trilogy',
  'Upper Deck Metal Universe',
  'Upper Deck Credentials',
  'Upper Deck Premier',
  'Upper Deck Stature',
  'Upper Deck Black Diamond',
  'Upper Deck Clear Cut',
  'Upper Deck The Cup',
  'Upper Deck Parkhurst',
  'Parkhurst',
  'Score',
  'Pro Set',
  'Topps',
  'Topps Chrome',
  'Fleer Ultra',
  'Pinnacle',
  'Donruss',
  'Panini Prizm',
  'Panini Certified',
  'Panini Select',
  'Bowman',
  'Pacific'
];

export const CONDITIONS = [
  { value: 'MT', label: 'Mint (MT)' },
  { value: 'NM-MT', label: 'Near Mint-Mint (NM-MT)' },
  { value: 'NM', label: 'Near Mint (NM)' },
  { value: 'EX-MT', label: 'Excellent-Mint (EX-MT)' },
  { value: 'EX', label: 'Excellent (EX)' },
  { value: 'VG', label: 'Very Good (VG)' },
  { value: 'G', label: 'Good (G)' },
  { value: 'P', label: 'Poor (P)' }
];

export const COMMON_VARIANTS = [
  'Base',
  'Young Guns',
  'Young Guns Canvas',
  'UD Canvas',
  'Outburst Silver',
  'Clear Cut',
  'Exclusives',
  'High Gloss',
  'Red Rainbow',
  'Orange Slice',
  'Yellow Taxi',
  'Blue Line',
  'Purple Diamond',
  'Golden Treasures',
  'Silver Foil',
  'Speckled Rainbow',
  'Retro',
  'Rainbow',
  'Red Prism',
  'Seismic Gold',
  'Matte Pink',
  'Quad Tag',
  'Future Watch Auto',
  'Printing Plate 1/1',
  'French',
  'Gold',
  'Silver',
  'Refractor'
];

export const CARD_MATERIALS = [
  { value: 'Standard', label: 'Standard Cardboard', note: 'Typical glossy paper stock (UD S1/S2, MVP)' },
  { value: 'Soft / Vintage', label: 'Soft / Vintage Cardboard', note: 'Softer paperboard (OPC, 80s-90s vintage, Retro)' },
  { value: 'Chrome', label: 'Chrome / Chromium (Allure, OPC Plat)', note: 'Glossy/curved chromium — tends to stick in tight inner sleeves' },
  { value: 'Acetate', label: 'Acetate / Clear Cut', note: 'Clear plastic stock (UD Ice, Clear Cut, Clear Cut Foundations)' },
  { value: 'Foil / Metal', label: 'Foil / Metal', note: 'Metal Universe, Synergy, heavy foil surfaces' },
  { value: 'Canvas', label: 'Canvas / Textured', note: 'UD Canvas, matte textured stock' },
  { value: 'Relic / Patch', label: 'Relic / Thick Patch', note: 'Jersey, patch, tag, stick, or fight strap stock' },
  { value: 'Printing Plate', label: 'Printing Plate (Metal 1/1)', note: 'Actual press metal plate (Cyan, Magenta, Yellow, Black)' },
  { value: 'Oddball', label: 'Wood / Cloth / Oddball', note: 'Lenticular, wood, mini, die-cut, or specialty' }
];

export const PT_SIZES = [
  { pt: 20, mm: 0.51, label: '20pt', examples: 'Thin vintage / paper / some printing plates', sleeveTip: 'Inner sleeve or standard 35pt' },
  { pt: 35, mm: 0.89, label: '35pt', examples: 'Standard Upper Deck, Young Guns, OPC, Tim Hortons', sleeveTip: 'Inner sleeve / standard 35pt toploader or Mag-Touch' },
  { pt: 55, mm: 1.40, label: '55pt', examples: 'Allure, OPC Platinum, Prizm, thicker chrome/foil', sleeveTip: 'Outer/thick sleeve (Allure hates tight inner sleeves!) or 55pt Mag-Touch' },
  { pt: 75, mm: 1.91, label: '75pt', examples: 'Stature, thick inserts, thin jersey relics', sleeveTip: 'Thick outer sleeve / 75pt toploader or Mag-Touch' },
  { pt: 100, mm: 2.54, label: '100pt', examples: 'Artifacts jersey, thin dual relics, Black Diamond', sleeveTip: 'Thick outer sleeve / 100pt toploader or Mag-Touch' },
  { pt: 130, mm: 3.30, label: '130pt', examples: 'Standard patch / memorabilia, SP Authentic RPA, Premier', sleeveTip: '130pt outer sleeve / 130pt Mag-Touch' },
  { pt: 180, mm: 4.57, label: '180pt', examples: 'Chunky patches, Quad Tags, The Cup RPAs, fight straps', sleeveTip: '180pt outer sleeve / 180pt Mag-Touch' },
  { pt: 260, mm: 6.60, label: '260pt', examples: 'Super-thick shadowbox, mega patches, puck/net relics', sleeveTip: '260pt Mag-Touch / extra-thick sleeve' },
  { pt: 360, mm: 9.14, label: '360pt', examples: 'Ultra-thick encased relics / massive multi-layer hits', sleeveTip: '360pt Mag-Touch / hinged snap case' }
];

export const PROTECTION_TYPES = [
  'Inner Sleeve',
  'Outer Sleeve',
  'Inner + Outer Sleeve',
  'Penny Sleeve + Toploader',
  'Thick Toploader',
  'Mag-Touch',
  'Semi-Rigid',
  'Binder Page',
  'Graded Slab',
  'Raw / Unsleeved'
];

export const PLATE_COLORS = ['Cyan', 'Magenta', 'Yellow', 'Black'];

export const CARD_FORMATS = ['Single', 'Dual', 'Triple', 'Quad', 'Multi', 'Booklet'];

export const DEFAULT_SETTINGS = {
  base_defaults: {
    condition: 'NM-MT',
    material: 'Standard',
    thickness_pt: 35,
    protection: 'Inner Sleeve',
    location: ''
  },
  protection_rules: [
    {
      id: 'rule-plate',
      enabled: true,
      name: 'Printing Plates → Mag-Touch',
      match: { is_plate: true },
      protection: 'Mag-Touch'
    },
    {
      id: 'rule-chrome',
      enabled: true,
      name: 'Chrome / Allure stock → Outer Sleeve',
      match: { material: 'Chrome' },
      protection: 'Outer Sleeve'
    },
    {
      id: 'rule-chunky',
      enabled: true,
      name: 'Chunky cards (≥ 55pt) → Outer Sleeve',
      match: { min_pt: 55 },
      protection: 'Outer Sleeve'
    }
  ],
  pinned_pcs: [],
  supplies: {},
  set_stock_memory: {
    'upper deck allure': { material: 'Chrome', thickness_pt: 55 },
    'o-pee-chee platinum': { material: 'Chrome', thickness_pt: 55 },
    'upper deck clear cut': { material: 'Acetate', thickness_pt: 55 },
    'upper deck ice': { material: 'Acetate', thickness_pt: 55 },
    'upper deck stature': { material: 'Standard', thickness_pt: 75 },
    'upper deck artifacts': { material: 'Standard', thickness_pt: 55 },
    'upper deck the cup': { material: 'Relic / Patch', thickness_pt: 180 },
    'o-pee-chee': { material: 'Soft / Vintage', thickness_pt: 35 }
  }
};

export function normalizeTeam(input) {
  if (!input) return '';
  const trimmed = String(input).trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase();
  const byCode = NHL_TEAMS.find((t) => t.code === upper);
  if (byCode) return byCode.code;
  const lower = trimmed.toLowerCase();
  const byName = NHL_TEAMS.find(
    (t) => t.name.toLowerCase() === lower || t.name.toLowerCase().includes(lower)
  );
  return byName ? byName.code : trimmed;
}

export function parsePlayersList(input) {
  if (Array.isArray(input)) {
    return input.map((p) => String(p ?? '').trim().replace(/\s+/g, ' ')).filter(Boolean);
  }
  return String(input ?? '')
    .split(/\s*(?:\/|,|;|\band\b|\&)\s*/i)
    .map((p) => p.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

export function parseTeamsList(input) {
  if (Array.isArray(input)) {
    return [...new Set(input.map(normalizeTeam).filter(Boolean))];
  }
  return [
    ...new Set(
      String(input ?? '')
        .split(/\s*(?:\/|,|;)\s*/)
        .map(normalizeTeam)
        .filter(Boolean)
    )
  ];
}

export function inferCardFormat(players, explicitFormat = '') {
  if (explicitFormat && CARD_FORMATS.includes(explicitFormat)) return explicitFormat;
  const count = Array.isArray(players) ? players.length : 1;
  if (count <= 1) return 'Single';
  if (count === 2) return 'Dual';
  if (count === 3) return 'Triple';
  if (count === 4) return 'Quad';
  return 'Multi';
}

export function evaluateProtectionRules(card, settings = DEFAULT_SETTINGS) {
  const rules = Array.isArray(settings?.protection_rules) ? settings.protection_rules : [];
  const baseProt = settings?.base_defaults?.protection || 'Inner Sleeve';
  const playersLower = parsePlayersList(card.players || card.player).map((p) => p.toLowerCase());
  const fullPlayerStr = String(card.player || '').toLowerCase();
  const setLower = String(card.set_name || '').toLowerCase();
  const materialLower = String(card.material || '').toLowerCase();
  const pt = Number(card.thickness_pt) || Number(settings?.base_defaults?.thickness_pt) || 35;

  for (const rule of rules) {
    if (!rule || rule.enabled === false || !rule.protection) continue;
    const m = rule.match || {};
    let matches = true;

    if (m.player) {
      const needle = String(m.player).trim().toLowerCase();
      if (needle && !fullPlayerStr.includes(needle) && !playersLower.some((p) => p.includes(needle))) {
        matches = false;
      }
    }
    if (matches && m.set_contains) {
      const needle = String(m.set_contains).trim().toLowerCase();
      if (needle && !setLower.includes(needle)) matches = false;
    }
    if (matches && m.material) {
      if (materialLower !== String(m.material).trim().toLowerCase()) matches = false;
    }
    if (matches && m.min_pt !== undefined && m.min_pt !== '' && m.min_pt !== null) {
      if (pt < Number(m.min_pt)) matches = false;
    }
    if (matches && m.max_pt !== undefined && m.max_pt !== '' && m.max_pt !== null) {
      if (pt > Number(m.max_pt)) matches = false;
    }
    if (matches && m.is_pc) {
      if (!card.is_pc) matches = false;
    }
    if (matches && m.is_plate) {
      if (!card.is_plate && materialLower !== 'printing plate') matches = false;
    }
    if (matches && m.is_auto) {
      if (!card.is_auto) matches = false;
    }
    if (matches && m.is_mem) {
      if (!card.is_mem) matches = false;
    }
    if (matches && m.is_rookie) {
      if (!card.is_rookie) matches = false;
    }

    if (matches) {
      return { protection: rule.protection, matchedRule: rule.name || rule.id };
    }
  }

  return { protection: baseProt, matchedRule: 'Base default' };
}

export function generateSeasons(startYear = 1951, endYear = 2026) {
  const seasons = [];
  for (let y = endYear; y >= startYear; y--) {
    const next = String((y + 1) % 100).padStart(2, '0');
    seasons.push(`${y}-${next}`);
  }
  return seasons;
}
