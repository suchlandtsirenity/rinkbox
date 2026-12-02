// Shared NHL team and hockey card set reference data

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
  'O-Pee-Chee',
  'O-Pee-Chee Platinum',
  'Tim Hortons',
  'Upper Deck MVP',
  'Upper Deck Artifacts',
  'Upper Deck SP Authentic',
  'Upper Deck Ice',
  'Upper Deck Synergy',
  'Upper Deck Allure',
  'Upper Deck Trilogy',
  'Upper Deck Metal Universe',
  'Upper Deck Credentials',
  'Upper Deck Premier',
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
  'Silver Foil',
  'Speckled Rainbow',
  'Retro',
  'Rainbow',
  'Red Prism',
  'Seismic Gold',
  'Matte Pink',
  'French',
  'Gold',
  'Silver',
  'Refractor'
];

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

export function generateSeasons(startYear = 1951, endYear = 2026) {
  const seasons = [];
  for (let y = endYear; y >= startYear; y--) {
    const next = String((y + 1) % 100).padStart(2, '0');
    seasons.push(`${y}-${next}`);
  }
  return seasons;
}
