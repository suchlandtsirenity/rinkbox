import test from 'node:test';
import assert from 'node:assert/strict';
import { createCardStore } from '../src/db.js';
import { parseQuickLines, cardsToCsv, parseCsv } from '../src/parser.js';
import { createAppServer } from '../src/server.js';

test('auto-merges identical cards as dupes and keeps variants separate', () => {
  const store = createCardStore(':memory:');
  try {
    const first = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '#451',
      player: 'Connor Bedard',
      team: 'Chicago Blackhawks',
      variant: 'Young Guns',
      is_rookie: 1,
      qty: 1
    });
    assert.equal(first.action, 'created');
    assert.equal(first.card.card_number, '451');
    assert.equal(first.card.team, 'CHI');
    assert.equal(first.card.qty, 1);

    // Same card entered again -> increments qty automatically
    const second = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'upper deck series 2',
      card_number: '451',
      player: 'connor bedard',
      team: 'CHI',
      variant: 'Young Guns',
      qty: 2
    });
    assert.equal(second.action, 'incremented');
    assert.equal(second.previousQty, 1);
    assert.equal(second.card.id, first.card.id);
    assert.equal(second.card.qty, 3);

    // Different variant of the same card stays separate
    const canvas = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '451',
      player: 'Connor Bedard',
      team: 'CHI',
      variant: 'Outburst Silver',
      is_rookie: 1,
      qty: 1
    });
    assert.equal(canvas.action, 'created');
    assert.notEqual(canvas.card.id, first.card.id);

    const summary = store.getSummary();
    assert.equal(summary.stats.unique_cards, 2);
    assert.equal(summary.stats.total_cards, 4);
    assert.equal(summary.stats.dupe_unique_cards, 1);
    assert.equal(summary.stats.extra_copies, 2);
  } finally {
    store.close();
  }
});

test('live duplicate radar matches by card number inside active set', () => {
  const store = createCardStore(':memory:');
  try {
    store.addOrIncrementCard({
      season: '2024-25',
      set_name: 'Upper Deck Series 1',
      card_number: '215',
      player: 'Lane Hutson',
      team: 'MTL',
      variant: 'Young Guns',
      qty: 2
    });

    const matches = store.findMatches({
      season: '2024-25',
      set_name: 'Upper Deck Series 1',
      card_number: '#215',
      player: '',
      variant: 'Young Guns'
    });

    assert.equal(matches.length, 1);
    assert.equal(matches[0].player, 'Lane Hutson');
    assert.equal(matches[0].match_score, 100);
  } finally {
    store.close();
  }
});

test('quick-line parser extracts numbers, teams, quantities, tags, serials, and notes', () => {
  const parsed = parseQuickLines(
    [
      '201 Connor Bedard CHI YG x2',
      '#87 Sidney Crosby PIT AUTO 12/25 | Toploader',
      '1 Connor McDavid EDM x5',
      '99 Wayne Gretzky LAK PC'
    ].join('\n'),
    { season: '2023-24', set_name: 'Upper Deck Series 1', location: 'Box A' }
  );

  assert.equal(parsed.length, 4);

  assert.equal(parsed[0].card_number, '201');
  assert.equal(parsed[0].player, 'Connor Bedard');
  assert.equal(parsed[0].team, 'CHI');
  assert.equal(parsed[0].variant, 'Young Guns');
  assert.equal(parsed[0].is_rookie, 1);
  assert.equal(parsed[0].qty, 2);

  assert.equal(parsed[1].card_number, '87');
  assert.equal(parsed[1].player, 'Sidney Crosby');
  assert.equal(parsed[1].team, 'PIT');
  assert.equal(parsed[1].is_auto, 1);
  assert.equal(parsed[1].serial_number, '12/25');
  assert.equal(parsed[1].notes, 'Toploader');

  assert.equal(parsed[2].qty, 5);
  assert.equal(parsed[3].is_pc, 1);
});

test('CSV export and re-import roundtrip preserves dupes and escapes commas', () => {
  const store = createCardStore(':memory:');
  try {
    store.addOrIncrementCard({
      season: '1990-91',
      set_name: 'O-Pee-Chee',
      card_number: '120',
      player: 'Wayne Gretzky',
      team: 'LAK',
      qty: 4,
      notes: 'Clean edges, sharp corners'
    });
    store.addOrIncrementCard({
      season: '2024-25',
      set_name: 'Tim Hortons',
      card_number: '1',
      player: 'Connor McDavid',
      team: 'EDM',
      qty: 1
    });

    const fullCsv = cardsToCsv(store.exportAll());
    const dupesCsv = cardsToCsv(store.exportAll(), { dupesOnly: true });

    const reparsedFull = parseCsv(fullCsv);
    const reparsedDupes = parseCsv(dupesCsv);

    assert.equal(reparsedFull.length, 2);
    assert.equal(reparsedDupes.length, 1);
    assert.equal(reparsedDupes[0].player, 'Wayne Gretzky');
    assert.equal(reparsedDupes[0].qty, 4);
    assert.equal(reparsedDupes[0].notes, 'Clean edges, sharp corners');
  } finally {
    store.close();
  }
});

test('HTTP server CRUD, qty stepping, restore undo, sets view, and CSV download', async () => {
  const { server } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Load sample cards
    const sampleRes = await fetch(`${base}/api/sample`, { method: 'POST' });
    assert.equal(sampleRes.status, 200);
    const sampleData = await sampleRes.json();
    assert.equal(sampleData.created, 24);

    // Query dupes view
    const dupesRes = await fetch(`${base}/api/cards?view=dupes`);
    assert.equal(dupesRes.status, 200);
    const dupesData = await dupesRes.json();
    assert.ok(dupesData.total > 10);
    assert.ok(dupesData.items.every((c) => c.qty > 1));

    // Increment qty on first dupe
    const target = dupesData.items[0];
    const incRes = await fetch(`${base}/api/cards/${target.id}/qty`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delta: 1 })
    });
    const incData = await incRes.json();
    assert.equal(incData.card.qty, target.qty + 1);

    // Delete & restore (Undo flow)
    const delRes = await fetch(`${base}/api/cards/${target.id}`, { method: 'DELETE' });
    const delData = await delRes.json();
    assert.equal(delData.deleted.id, target.id);

    const restoreRes = await fetch(`${base}/api/cards/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot: delData.deleted })
    });
    assert.equal(restoreRes.status, 201);

    // Sets checklist endpoint
    const setsRes = await fetch(`${base}/api/sets`);
    const setsData = await setsRes.json();
    assert.ok(setsData.sets.length >= 5);

    // CSV export
    const csvRes = await fetch(`${base}/api/export/csv?dupes=1`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type'), /text\/csv/);
    const csvText = await csvRes.text();
    assert.match(csvText, /Connor Bedard/);

    // Static index.html
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /RinkBox/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
