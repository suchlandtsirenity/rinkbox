// Realistic starter sample hockey cards (only loaded if the user clicks "Load sample cards")

export const SAMPLE_CARDS = [
  { season: '2023-24', set_name: 'Upper Deck Series 2', card_number: '451', player: 'Connor Bedard', team: 'CHI', variant: 'Young Guns', qty: 2, is_rookie: 1, is_pc: 1, condition: 'MT', location: 'Toploader Box 1', est_value: 280 },
  { season: '2023-24', set_name: 'Upper Deck Series 2', card_number: '466', player: 'Leo Carlsson', team: 'ANA', variant: 'Young Guns', qty: 3, is_rookie: 1, condition: 'NM-MT', location: 'Binder 1', est_value: 22 },
  { season: '2023-24', set_name: 'Upper Deck Series 2', card_number: '475', player: 'Adam Fantilli', team: 'CBJ', variant: 'Young Guns', qty: 1, is_rookie: 1, is_pc: 1, condition: 'MT', location: 'Toploader Box 1', est_value: 35 },
  { season: '2023-24', set_name: 'Upper Deck Series 1', card_number: '201', player: 'Matthew Knies', team: 'TOR', variant: 'Young Guns', qty: 2, is_rookie: 1, condition: 'NM-MT', location: 'Binder 1', est_value: 18 },
  { season: '2023-24', set_name: 'Upper Deck Series 1', card_number: '222', player: 'Luke Hughes', team: 'NJD', variant: 'Young Guns', qty: 4, is_rookie: 1, condition: 'NM-MT', location: 'Binder 1', est_value: 16 },
  { season: '2023-24', set_name: 'Upper Deck Series 1', card_number: '1', player: 'Connor McDavid', team: 'EDM', variant: 'Base', qty: 5, is_pc: 1, condition: 'NM-MT', location: 'Box A - Base', est_value: 2.5 },
  { season: '2023-24', set_name: 'Upper Deck Series 1', card_number: '2', player: 'Leon Draisaitl', team: 'EDM', variant: 'Base', qty: 3, condition: 'NM-MT', location: 'Box A - Base', est_value: 1.5 },
  { season: '2023-24', set_name: 'Upper Deck Series 1', card_number: '3', player: 'Auston Matthews', team: 'TOR', variant: 'Base', qty: 6, condition: 'NM-MT', location: 'Box A - Base', est_value: 2 },
  { season: '2023-24', set_name: 'Upper Deck Series 1', card_number: '4', player: 'Nathan MacKinnon', team: 'COL', variant: 'Base', qty: 2, condition: 'NM-MT', location: 'Box A - Base', est_value: 1.5 },
  { season: '2023-24', set_name: 'Upper Deck Series 1', card_number: '5', player: 'Cale Makar', team: 'COL', variant: 'Base', qty: 1, condition: 'NM-MT', location: 'Box A - Base', est_value: 1.5 },
  { season: '2023-24', set_name: 'Upper Deck Series 1', card_number: '12', player: 'Sidney Crosby', team: 'PIT', variant: 'UD Canvas', qty: 2, is_insert: 1, condition: 'MT', location: 'Binder 1', est_value: 8 },
  { season: '2024-25', set_name: 'Upper Deck Series 1', card_number: '201', player: 'Logan Stankoven', team: 'DAL', variant: 'Young Guns', qty: 2, is_rookie: 1, condition: 'MT', location: 'Binder 2', est_value: 24 },
  { season: '2024-25', set_name: 'Upper Deck Series 1', card_number: '215', player: 'Lane Hutson', team: 'MTL', variant: 'Young Guns', qty: 1, is_rookie: 1, is_pc: 1, condition: 'MT', location: 'Toploader Box 1', est_value: 65 },
  { season: '2024-25', set_name: 'Tim Hortons', card_number: '1', player: 'Connor McDavid', team: 'EDM', variant: 'Base', qty: 7, condition: 'NM-MT', location: 'Tim Hortons Tin', est_value: 1 },
  { season: '2024-25', set_name: 'Tim Hortons', card_number: '8', player: 'Alex Ovechkin', team: 'WSH', variant: 'Base', qty: 4, condition: 'NM-MT', location: 'Tim Hortons Tin', est_value: 1 },
  { season: '2024-25', set_name: 'Tim Hortons', card_number: '87', player: 'Sidney Crosby', team: 'PIT', variant: 'Base', qty: 5, condition: 'NM-MT', location: 'Tim Hortons Tin', est_value: 1.5 },
  { season: '2024-25', set_name: 'Tim Hortons', card_number: '97', player: 'Connor Bedard', team: 'CHI', variant: 'Base', qty: 3, condition: 'NM-MT', location: 'Tim Hortons Tin', est_value: 3 },
  { season: '2015-16', set_name: 'Upper Deck Series 1', card_number: '201', player: 'Connor McDavid', team: 'EDM', variant: 'Young Guns', qty: 1, is_rookie: 1, is_pc: 1, condition: 'MT', graded: 'PSA 9', location: 'Slab Case', est_value: 1450 },
  { season: '2022-23', set_name: 'Upper Deck SP Authentic', card_number: '142', player: 'Wyatt Johnston', team: 'DAL', variant: 'Future Watch Auto', serial_number: '312/999', qty: 1, is_rookie: 1, is_auto: 1, is_pc: 1, condition: 'MT', location: 'Toploader Box 1', est_value: 195 },
  { season: '2022-23', set_name: 'Upper Deck Artifacts', card_number: '88', player: 'Kirill Kaprizov', team: 'MIN', variant: 'Dual Jersey', serial_number: '44/125', qty: 1, is_mem: 1, for_trade: 1, condition: 'NM-MT', location: 'Trade Box', est_value: 28 },
  { season: '1990-91', set_name: 'O-Pee-Chee', card_number: '120', player: 'Wayne Gretzky', team: 'LAK', variant: 'Base', qty: 4, condition: 'EX-MT', location: 'Vintage Box 90s', est_value: 4 },
  { season: '1990-91', set_name: 'Score', card_number: '428', player: 'Jaromir Jagr', team: 'PIT', variant: 'Base', qty: 3, is_rookie: 1, condition: 'NM', location: 'Vintage Box 90s', est_value: 6 },
  { season: '1990-91', set_name: 'Upper Deck', card_number: '356', player: 'Jaromir Jagr', team: 'PIT', variant: 'Base', qty: 2, is_rookie: 1, condition: 'NM-MT', location: 'Vintage Box 90s', est_value: 10 },
  { season: '1990-91', set_name: 'Pro Set', card_number: '102', player: 'Joe Sakic', team: 'QUE', variant: 'Base', qty: 5, condition: 'EX-MT', location: 'Vintage Box 90s', est_value: 1 }
];
