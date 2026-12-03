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

export const PRODUCT_FAMILIES = [
  {
    family: 'Upper Deck Series',
    short: 'UD Series',
    members: [
      { name: 'Upper Deck Series 1', label: 'Series 1', material: 'Standard', thickness_pt: 35, range: [1, 250] },
      { name: 'Upper Deck Series 2', label: 'Series 2', material: 'Standard', thickness_pt: 35, range: [251, 500] },
      { name: 'Upper Deck Extended Series', label: 'Extended', material: 'Standard', thickness_pt: 35, range: [501, 750] }
    ],
    subsets: ['Base', 'Young Guns', 'UD Canvas', 'Dazzlers', 'UD Portraits', 'OPC Glossy', '1st Round Rookies', 'Honor Roll']
  },
  {
    family: 'O-Pee-Chee (OPC)',
    short: 'OPC',
    members: [
      { name: 'O-Pee-Chee', label: 'Normal (Paper)', material: 'Soft / Vintage', thickness_pt: 35 },
      { name: 'O-Pee-Chee Platinum', label: 'Platinum (Chrome)', material: 'Chrome', thickness_pt: 55 },
      { name: 'O-Pee-Chee Premier', label: 'Premier', material: 'Standard', thickness_pt: 75 },
      { name: 'O-Pee-Chee Glossy', label: 'Glossy', material: 'Foil / Metal', thickness_pt: 35 }
    ],
    subsets: ['Base', 'Marquee Rookies', 'Retro', 'Playing Cards', 'OPC Premier', 'All-Stars']
  },
  {
    family: 'SP',
    short: 'SP',
    members: [
      { name: 'SP', label: 'SP (Base / Retail)', material: 'Standard', thickness_pt: 35 },
      { name: 'SP Authentic', label: 'SP Authentic', material: 'Standard', thickness_pt: 35 },
      { name: 'SP Game Used', label: 'SP Game Used', material: 'Relic / Patch', thickness_pt: 100 },
      { name: 'SPx', label: 'SPx', material: 'Foil / Metal', thickness_pt: 75 },
      { name: 'SP Legends', label: 'SP Legends', material: 'Standard', thickness_pt: 35 }
    ],
    subsets: ['Base', 'Future Watch', 'Future Watch Auto', 'Sign of the Times', 'Authentic Rookies', 'Draft Day Marks', 'Banner Year', 'Shadow Box']
  },
  {
    family: 'Upper Deck Ice',
    short: 'UD Ice',
    members: [
      { name: 'Upper Deck Ice', label: 'Ice', material: 'Acetate', thickness_pt: 55 },
      { name: 'Exquisite Collection', label: 'Exquisite (Bonus)', material: 'Standard', thickness_pt: 130 }
    ],
    subsets: ['Base', 'Ice Premieres', 'Sub Zero', 'Ice Crystals', 'Exquisite Rookies']
  },
  {
    family: 'Upper Deck Allure',
    short: 'Allure',
    members: [
      { name: 'Upper Deck Allure', label: 'Allure (Chrome)', material: 'Chrome', thickness_pt: 55 }
    ],
    subsets: ['Base', 'Rookies', 'Color Flow', 'Iced Out', 'Quartz', 'Lumber Masters', 'Doubloons']
  },
  {
    family: 'Upper Deck Artifacts',
    short: 'Artifacts',
    members: [
      { name: 'Upper Deck Artifacts', label: 'Artifacts', material: 'Standard', thickness_pt: 55 }
    ],
    subsets: ['Base', 'Stars', 'Rookies', 'Rookie Redemptions', 'Frozen Artifacts', 'Tundra Tandems', 'Aurum']
  },
  {
    family: 'Tim Hortons',
    short: 'Tim Hortons',
    members: [
      { name: 'Tim Hortons', label: 'Main Set', material: 'Foil / Metal', thickness_pt: 35 },
      { name: 'Tim Hortons Legends', label: 'Legends', material: 'Foil / Metal', thickness_pt: 35 },
      { name: 'Tim Hortons Greatest Duos', label: 'Greatest Duos', material: 'Foil / Metal', thickness_pt: 35 }
    ],
    subsets: ['Base', 'Red Die-Cut', 'Superstar Showcase', 'InMotion Phenoms', 'Trios', 'Franchise Trios', 'Top Line Talent']
  },
  {
    family: 'Upper Deck High-End',
    short: 'UD High-End',
    members: [
      { name: 'Upper Deck Premier', label: 'Premier', material: 'Relic / Patch', thickness_pt: 130 },
      { name: 'Upper Deck The Cup', label: 'The Cup', material: 'Relic / Patch', thickness_pt: 180 },
      { name: 'Upper Deck Black Diamond', label: 'Black Diamond', material: 'Standard', thickness_pt: 130 },
      { name: 'Upper Deck Stature', label: 'Stature', material: 'Standard', thickness_pt: 75 },
      { name: 'Upper Deck Clear Cut', label: 'Clear Cut', material: 'Acetate', thickness_pt: 55 },
      { name: 'Upper Deck Trilogy', label: 'Trilogy', material: 'Standard', thickness_pt: 55 },
      { name: 'Upper Deck Synergy', label: 'Synergy', material: 'Foil / Metal', thickness_pt: 55 },
      { name: 'Upper Deck Credentials', label: 'Credentials', material: 'Standard', thickness_pt: 55 },
      { name: 'Upper Deck Engrained', label: 'Engrained', material: 'Oddball', thickness_pt: 100 }
    ],
    subsets: ['Base', 'Rookies', 'Mega Patch', 'Quad Tag', 'Rookie Patch Auto', 'Signature Renditions']
  },
  {
    family: 'Upper Deck Value',
    short: 'UD Value',
    members: [
      { name: 'Upper Deck MVP', label: 'MVP', material: 'Standard', thickness_pt: 35 },
      { name: 'Upper Deck Parkhurst', label: 'Parkhurst', material: 'Standard', thickness_pt: 35 },
      { name: 'Parkhurst Champions', label: 'Parkhurst Champions', material: 'Soft / Vintage', thickness_pt: 35 }
    ],
    subsets: ['Base', 'Silver Script', 'Colors & Contours', 'Ice Battles', 'Rookie']
  },
  {
    family: 'Fleer / SkyBox',
    short: 'Fleer / Metal',
    members: [
      { name: 'Upper Deck Metal Universe', label: 'Metal Universe', material: 'Foil / Metal', thickness_pt: 55 },
      { name: 'Fleer Ultra', label: 'Fleer Ultra', material: 'Standard', thickness_pt: 35 },
      { name: 'Fleer Showcase', label: 'Fleer Showcase', material: 'Standard', thickness_pt: 55 },
      { name: 'Fleer', label: 'Fleer', material: 'Soft / Vintage', thickness_pt: 35 }
    ],
    subsets: ['Base', 'Precious Metal Gems (PMG)', 'Jambalaya', 'Retro', 'Hot Prospects']
  },
  {
    family: 'Topps / Bowman',
    short: 'Topps',
    members: [
      { name: 'Topps', label: 'Topps', material: 'Soft / Vintage', thickness_pt: 35 },
      { name: 'Topps Chrome', label: 'Topps Chrome', material: 'Chrome', thickness_pt: 55 },
      { name: 'Topps Heritage', label: 'Topps Heritage', material: 'Soft / Vintage', thickness_pt: 35 },
      { name: 'Bowman', label: 'Bowman', material: 'Standard', thickness_pt: 35 }
    ],
    subsets: ['Base', 'Refractor', 'Rookies']
  },
  {
    family: 'Panini',
    short: 'Panini',
    members: [
      { name: 'Panini Prizm', label: 'Prizm', material: 'Chrome', thickness_pt: 55 },
      { name: 'Panini Select', label: 'Select', material: 'Chrome', thickness_pt: 55 },
      { name: 'Panini Certified', label: 'Certified', material: 'Foil / Metal', thickness_pt: 55 },
      { name: 'Panini Contenders', label: 'Contenders', material: 'Standard', thickness_pt: 35 },
      { name: 'Panini Crown Royale', label: 'Crown Royale', material: 'Standard', thickness_pt: 75 },
      { name: 'Panini Dominion', label: 'Dominion', material: 'Relic / Patch', thickness_pt: 130 },
      { name: 'Panini Score', label: 'Score', material: 'Standard', thickness_pt: 35 },
      { name: 'Panini Pinnacle', label: 'Pinnacle', material: 'Standard', thickness_pt: 35 }
    ],
    subsets: ['Base', 'Rookie Auto', 'Silhouette', 'Mirror', 'Net Cam']
  },
  {
    family: '90s / Classic',
    short: 'Classic',
    members: [
      { name: 'Score', label: 'Score', material: 'Soft / Vintage', thickness_pt: 35 },
      { name: 'Pro Set', label: 'Pro Set', material: 'Soft / Vintage', thickness_pt: 35 },
      { name: 'Pro Set Platinum', label: 'Pro Set Platinum', material: 'Standard', thickness_pt: 35 },
      { name: 'Parkhurst', label: 'Parkhurst', material: 'Soft / Vintage', thickness_pt: 35 },
      { name: 'Pacific', label: 'Pacific', material: 'Standard', thickness_pt: 35 },
      { name: 'Donruss', label: 'Donruss', material: 'Standard', thickness_pt: 35 },
      { name: 'Pinnacle', label: 'Pinnacle', material: 'Standard', thickness_pt: 35 }
    ],
    subsets: ['Base', 'Rookies', 'Inserts']
  }
];

export const POPULAR_SETS = PRODUCT_FAMILIES.flatMap((f) => f.members.map((m) => m.name));

export function findProductFamily(setName) {
  const s = String(setName || '').trim().toLowerCase();
  if (!s) return null;

  // 1. Exact member match
  for (const fam of PRODUCT_FAMILIES) {
    if (fam.members.some((m) => m.name.toLowerCase() === s)) return fam;
  }

  // 2. Smart prefix / keyword matching for common abbreviations (OPC, SP, UD S1/S2/Extended)
  if (/^(upper\s+deck\s+)?(series\s*[12]|s[12]\b|extended|flagship)/.test(s) || s === 'upper deck') {
    return PRODUCT_FAMILIES.find((f) => f.family === 'Upper Deck Series');
  }
  if (/^(o-?pee-?chee|opc)\b/.test(s)) {
    return PRODUCT_FAMILIES.find((f) => f.family === 'O-Pee-Chee (OPC)');
  }
  if (/^(upper\s+deck\s+)?sp(\s|$|x|gu|a)/.test(s)) {
    return PRODUCT_FAMILIES.find((f) => f.family === 'SP');
  }
  if (/tim\s+hortons/.test(s)) {
    return PRODUCT_FAMILIES.find((f) => f.family === 'Tim Hortons');
  }
  if (/exquisite|upper\s+deck\s+ice|\bice\b/.test(s)) {
    return PRODUCT_FAMILIES.find((f) => f.family === 'Upper Deck Ice');
  }
  if (/allure/.test(s)) return PRODUCT_FAMILIES.find((f) => f.family === 'Upper Deck Allure');
  if (/artifacts/.test(s)) return PRODUCT_FAMILIES.find((f) => f.family === 'Upper Deck Artifacts');
  if (/metal\s+universe|fleer|skybox/.test(s)) return PRODUCT_FAMILIES.find((f) => f.family === 'Fleer / SkyBox');
  if (/topps|bowman/.test(s)) return PRODUCT_FAMILIES.find((f) => f.family === 'Topps / Bowman');
  if (/panini|prizm|dominion|contenders/.test(s)) return PRODUCT_FAMILIES.find((f) => f.family === 'Panini');
  if (/pro\s+set|score|parkhurst|pacific|donruss|pinnacle/.test(s)) {
    return PRODUCT_FAMILIES.find((f) => f.family === '90s / Classic');
  }

  return null;
}

export function inferSetFamily(setName, explicitFamily = '') {
  const exp = String(explicitFamily || '').trim();
  if (exp) return exp;
  const fam = findProductFamily(setName);
  if (fam) return fam.family;
  return String(setName || '').trim();
}

export function getMemberStockDefault(setName) {
  const s = String(setName || '').trim().toLowerCase();
  if (!s) return null;
  for (const fam of PRODUCT_FAMILIES) {
    const member = fam.members.find((m) => m.name.toLowerCase() === s);
    if (member) return { material: member.material, thickness_pt: member.thickness_pt };
  }
  return null;
}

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

export const SLEEVE_TYPES = [
  'Inner Sleeve',
  'Outer Sleeve',
  'Inner + Outer',
  'None'
];

export const HOLDER_TYPES = [
  'None',
  'Toploader',
  'Mag-Touch',
  'Semi-Rigid',
  'Binder Page',
  'Graded Slab'
];

export const PROTECTION_TYPES = [
  'Mag-Touch',
  'Toploader',
  'Semi-Rigid',
  'Binder Page',
  'Outer Sleeve',
  'Inner Sleeve',
  'Inner + Outer',
  'Graded Slab'
];

export function formatProtection(sleeve, holder) {
  const s = String(sleeve || '').trim();
  const h = String(holder || '').trim();
  const hasSleeve = s && s !== 'None' && s !== 'Raw / Unsleeved';
  const hasHolder = h && h !== 'None';
  if (h === 'Graded Slab') return 'Graded Slab';
  if (hasSleeve && hasHolder) return `${s} + ${h}`;
  if (hasHolder) return h;
  if (hasSleeve) return s;
  return 'Raw / Unsleeved';
}

export function parseLegacyProtection(prot, fallbackSleeve = 'Inner Sleeve') {
  const raw = String(prot || '').trim();
  if (!raw || raw.toLowerCase() === 'auto') return { sleeve: '', holder: '' };
  if (raw === 'Raw / Unsleeved' || raw === 'Raw' || raw === 'None') {
    return { sleeve: 'None', holder: 'None' };
  }
  if (raw === 'Graded Slab') return { sleeve: 'None', holder: 'Graded Slab' };

  // Handle combined forms like "Inner Sleeve + Mag-Touch" or "Outer Sleeve + Toploader"
  if (raw.includes(' + ')) {
    const parts = raw.split(' + ').map((p) => p.trim());
    const last = parts[parts.length - 1];
    if (HOLDER_TYPES.includes(last)) {
      const first = parts.slice(0, -1).join(' + ');
      return {
        sleeve: first === 'Penny Sleeve' ? 'Outer Sleeve' : first || fallbackSleeve,
        holder: last
      };
    }
  }

  if (raw === 'Thick Toploader' || raw === 'Toploader') {
    return { sleeve: fallbackSleeve, holder: 'Toploader' };
  }
  if (raw === 'Mag-Touch' || raw === 'Semi-Rigid' || raw === 'Binder Page') {
    return { sleeve: fallbackSleeve, holder: raw };
  }
  if (raw === 'Inner + Outer Sleeve') {
    return { sleeve: 'Inner + Outer', holder: 'None' };
  }
  if (SLEEVE_TYPES.includes(raw)) {
    return { sleeve: raw, holder: 'None' };
  }
  return { sleeve: raw, holder: 'None' };
}

export const CARD_FINISHES = [
  'None / Matte',
  'Glossy',
  'Foil',
  'Holo / Rainbow Foil',
  'Refractor / Prizm',
  'Gold Foil',
  'Silver Foil',
  'Cracked Ice / Shimmer',
  'Etched / Textured',
  'Die-Cut',
  'Clear / Translucent',
  'Lenticular'
];

export const PATCH_TYPES = [
  '1-Color / Solo',
  '2-Color Patch',
  '3-Color Patch',
  '4+ Color / Logo Patch',
  'Jersey Swatch',
  'Laundry Tag',
  'Fight Strap',
  'Stick / Tape',
  'Glove / Pad',
  'Net / Puck',
  'Manufactured Patch'
];

export const DEFAULT_SIG_VARIATIONS = [
  'On-Card Auto',
  'Sticker Auto',
  'Full Sig + Jersey #',
  'No Jersey #',
  'Pre-NHL / Junior Sig',
  'Short / Initials Sig',
  'Inscribed',
  'Red / Special Ink'
];

export const PLATE_COLORS = ['Cyan', 'Magenta', 'Yellow', 'Black'];

export const CARD_FORMATS = ['Single', 'Dual', 'Triple', 'Quad', 'Multi', 'Booklet'];

export const FIELD_LIST_META = {
  card_formats: { label: 'Card Types / Formats', column: 'card_format', defaults: CARD_FORMATS },
  materials: { label: 'Base Materials', column: 'material', defaults: CARD_MATERIALS.map((m) => m.value) },
  finishes: { label: 'Surface Finishes', column: 'finish', defaults: CARD_FINISHES },
  patch_types: { label: 'Patch / Mem Types', column: 'patch_type', defaults: PATCH_TYPES },
  sig_variations: { label: 'Sig Variations', column: 'sig_variation', defaults: DEFAULT_SIG_VARIATIONS },
  sleeves: { label: 'Sleeve Types', column: 'sleeve', defaults: SLEEVE_TYPES },
  holders: { label: 'Case / Holder Types', column: 'holder', defaults: HOLDER_TYPES }
};

export const DEFAULT_SETTINGS = {
  base_defaults: {
    condition: 'NM-MT',
    material: 'Standard',
    thickness_pt: 35,
    sleeve: 'Inner Sleeve',
    holder: 'None',
    protection: 'Inner Sleeve',
    location: ''
  },
  protection_rules: [
    {
      id: 'rule-plate',
      enabled: true,
      name: 'Printing Plates → Mag-Touch',
      match: { is_plate: true },
      sleeve: '',
      holder: 'Mag-Touch'
    },
    {
      id: 'rule-chrome',
      enabled: true,
      name: 'Chrome / Allure stock → Outer Sleeve',
      match: { material: 'Chrome' },
      sleeve: 'Outer Sleeve',
      holder: ''
    },
    {
      id: 'rule-chunky',
      enabled: true,
      name: 'Chunky cards (≥ 55pt) → Outer Sleeve',
      match: { min_pt: 55 },
      sleeve: 'Outer Sleeve',
      holder: ''
    }
  ],
  pinned_pcs: [],
  supplies: {},
  sig_variations: [...DEFAULT_SIG_VARIATIONS],
  field_lists: {
    card_formats: [...CARD_FORMATS],
    materials: CARD_MATERIALS.map((m) => m.value),
    finishes: [...CARD_FINISHES],
    patch_types: [...PATCH_TYPES],
    sig_variations: [...DEFAULT_SIG_VARIATIONS],
    sleeves: [...SLEEVE_TYPES],
    holders: [...HOLDER_TYPES]
  },
  set_ranges: {},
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
  const clean = String(explicitFormat || '').trim();
  if (clean) return clean;
  const count = Array.isArray(players) ? players.length : 1;
  if (count <= 1) return 'Single';
  if (count === 2) return 'Dual';
  if (count === 3) return 'Triple';
  if (count === 4) return 'Quad';
  return 'Multi';
}

export function evaluateProtectionRules(card, settings = DEFAULT_SETTINGS) {
  const rules = Array.isArray(settings?.protection_rules) ? settings.protection_rules : [];
  const baseDefaults = settings?.base_defaults || DEFAULT_SETTINGS.base_defaults;
  const baseSleeve = baseDefaults.sleeve || 'Inner Sleeve';
  const baseHolder = baseDefaults.holder || 'None';

  const playersLower = parsePlayersList(card.players || card.player).map((p) => p.toLowerCase());
  const fullPlayerStr = String(card.player || '').toLowerCase();
  const setLower = [card.set_name, card.set_family, card.subset].filter(Boolean).join(' ').toLowerCase();
  const materialLower = String(card.material || '').toLowerCase();
  const pt = Number(card.thickness_pt) || Number(baseDefaults.thickness_pt) || 35;

  let resolvedSleeve = '';
  let resolvedHolder = '';
  const matchedRules = [];

  for (const rule of rules) {
    if (!rule || rule.enabled === false) continue;

    // Support both new two-layer (sleeve / holder) and legacy single `protection` rule formats
    let ruleSleeve = String(rule.sleeve || '').trim();
    let ruleHolder = String(rule.holder || '').trim();
    if (!ruleSleeve && !ruleHolder && rule.protection) {
      const legacy = parseLegacyProtection(rule.protection, '');
      ruleSleeve = legacy.sleeve;
      ruleHolder = legacy.holder === 'None' ? '' : legacy.holder;
    }
    if (!ruleSleeve && !ruleHolder) continue;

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
    if (matches && m.is_pc && !card.is_pc) matches = false;
    if (matches && m.is_plate && !card.is_plate && materialLower !== 'printing plate') matches = false;
    if (matches && m.is_auto && !card.is_auto) matches = false;
    if (matches && m.is_mem && !card.is_mem) matches = false;
    if (matches && m.is_rookie && !card.is_rookie) matches = false;

    if (matches) {
      let used = false;
      if (ruleSleeve && !resolvedSleeve) {
        resolvedSleeve = ruleSleeve;
        used = true;
      }
      if (ruleHolder && !resolvedHolder) {
        resolvedHolder = ruleHolder;
        used = true;
      }
      if (used) matchedRules.push(rule.name || rule.id);
      if (resolvedSleeve && resolvedHolder) break;
    }
  }

  const finalSleeve = card.graded ? 'None' : resolvedSleeve || baseSleeve;
  const finalHolder = card.graded ? 'Graded Slab' : resolvedHolder || baseHolder;
  return {
    sleeve: finalSleeve,
    holder: finalHolder,
    protection: formatProtection(finalSleeve, finalHolder),
    matchedRule: matchedRules.join(' + ') || 'Base default'
  };
}

export const CARD_STATUSES = ['Owned', 'Incoming', 'Want'];

export const SURFACE_FLAWS = [
  'Soft corner',
  'Print line',
  'Roller mark',
  'Chrome curl',
  'Off-center',
  'Chipped edge',
  'Surface scratch',
  'Dimple / Indentation'
];

export const GRADING_SERVICES = ['PSA', 'BGS', 'TAG', 'KSA', 'SGC', 'CGC'];

export const ACQUISITION_SOURCES = [
  'Hobby Box',
  'Retail Blaster',
  'eBay',
  'COMC',
  'LCS',
  'Trade',
  'Gift',
  'Card Show',
  'Break',
  'ePack'
];

export const RAINBOW_PRESETS = [
  {
    id: 'opc-platinum',
    label: 'O-Pee-Chee Platinum',
    parallels: [
      'Base',
      'Rainbow',
      'Sunset',
      'Matte Pink',
      'Violet Pixels',
      'Red Prism /199',
      'Arctic Freeze /99',
      'Cosmic /65',
      'Seismic Gold /50',
      'Orange Checkers /25',
      'Emerald Surge /10',
      'Golden Treasures 1/1'
    ]
  },
  {
    id: 'ud-series',
    label: 'Upper Deck Series (Base / YG)',
    parallels: [
      'Base',
      'Young Guns',
      'UD Canvas',
      'Clear Cut',
      'Outburst Silver',
      'Exclusives /100',
      'Outburst Red /25',
      'High Gloss /10',
      'Outburst Gold 1/1'
    ]
  },
  {
    id: 'allure',
    label: 'Upper Deck Allure',
    parallels: [
      'Base',
      'Black Rainbow',
      'Red Rainbow',
      'Orange Slice',
      'Confetti',
      'Blue Line /35',
      'Purple Diamond /10',
      'Golden Treasures 1/1'
    ]
  },
  {
    id: 'sp-authentic',
    label: 'SP Authentic',
    parallels: [
      'Base',
      'Limited Red',
      'Future Watch /999',
      'Future Watch Auto /999',
      'Future Watch Patch Auto /100',
      'Black 1/1'
    ]
  },
  {
    id: 'artifacts',
    label: 'Upper Deck Artifacts',
    parallels: [
      'Base',
      'Ruby /499',
      'Emerald /99',
      'Aqua /45',
      'Purple /20',
      'Black Auto /5',
      'Black 1/1'
    ]
  }
];

export function generateSeasons(startYear = 1951, endYear = 2026) {
  const seasons = [];
  for (let y = endYear; y >= startYear; y--) {
    const next = String((y + 1) % 100).padStart(2, '0');
    seasons.push(`${y}-${next}`);
  }
  return seasons;
}

export function analyzeSerial(serialNumber, jerseyNumber) {
  const raw = String(serialNumber ?? '').trim();
  const match = raw.match(/^#?0*(\d+)\s*\/\s*0*(\d+)$/);
  if (!match) {
    return {
      is_one_of_one: false,
      is_bookend: false,
      is_jersey_match: false,
      badges: []
    };
  }
  const num = Number.parseInt(match[1], 10);
  const denom = Number.parseInt(match[2], 10);
  if (!Number.isFinite(num) || !Number.isFinite(denom) || num <= 0 || denom <= 0) {
    return {
      is_one_of_one: false,
      is_bookend: false,
      is_jersey_match: false,
      badges: []
    };
  }

  const is_one_of_one = num === 1 && denom === 1;
  const is_bookend = !is_one_of_one && (num === 1 || num === denom);

  const jRaw = String(jerseyNumber ?? '').trim();
  const jMatch = jRaw.match(/^#?0*(\d+)$/);
  const jNum = jMatch ? Number.parseInt(jMatch[1], 10) : null;
  const is_jersey_match = jNum !== null && jNum > 0 && num === jNum;

  const badges = [];
  if (is_one_of_one) badges.push('1/1');
  if (is_bookend) badges.push('Bookend');
  if (is_jersey_match) badges.push(`Jersey #${jNum}`);

  return {
    is_one_of_one,
    is_bookend,
    is_jersey_match,
    badges
  };
}
