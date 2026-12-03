import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCardStore } from '../src/db.js';
import { parseQuickLines, cardsToCsv, parseCsv } from '../src/parser.js';
import { createAppServer } from '../src/server.js';
import {
  isTokenForgeJson,
  parseTokenForgeJson,
  parseTokenForgeCss,
  exportToTokenForgeJson
} from '../public/tokenforge-bridge.js';

test('auto-merges identical cards as dupes and keeps variants & plates separate', () => {
  const store = createCardStore(':memory:');
  try {
    const first = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '#462',
      player: 'Connor Zary',
      team: 'Calgary Flames',
      variant: 'Young Guns',
      is_rookie: 1,
      qty: 1
    });
    assert.equal(first.action, 'created');
    assert.equal(first.card.card_number, '462');
    assert.equal(first.card.team, 'CGY');
    assert.equal(first.card.qty, 1);

    const second = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'upper deck series 2',
      card_number: '462',
      player: 'connor zary',
      team: 'CGY',
      variant: 'Young Guns',
      qty: 2
    });
    assert.equal(second.action, 'incremented');
    assert.equal(second.card.qty, 3);

    // Printing plate Cyan 1/1 stays distinct from Magenta 1/1
    const cyanPlate = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '462',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Printing Plate',
      is_plate: 1,
      plate_color: 'Cyan'
    });
    const magentaPlate = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '462',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Printing Plate',
      is_plate: 1,
      plate_color: 'Magenta'
    });
    assert.equal(cyanPlate.card.serial_number, '1/1');
    assert.equal(cyanPlate.card.material, 'Printing Plate');
    assert.equal(cyanPlate.card.sleeve, 'Inner Sleeve');
    assert.equal(cyanPlate.card.holder, 'Mag-Touch');
    assert.equal(cyanPlate.card.protection, 'Inner Sleeve + Mag-Touch');
    assert.notEqual(cyanPlate.card.id, magentaPlate.card.id);
  } finally {
    store.close();
  }
});

test('multi-player quad tag cards link to every featured player PC & CMYK plate shelf', () => {
  const store = createCardStore(':memory:');
  try {
    const quad = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Premier',
      card_number: 'QT-CGY',
      player: 'Connor Zary / Nazem Kadri / Jonathan Huberdeau / MacKenzie Weegar',
      team: 'CGY',
      variant: 'Quad Tag',
      serial_number: '3/5',
      is_mem: 1,
      is_pc: 1,
      material: 'Relic / Patch',
      thickness_pt: 180
    });
    assert.equal(quad.card.card_format, 'Quad');
    assert.equal(quad.card.players.length, 4);
    assert.equal(quad.card.protection, 'Outer Sleeve'); // >= 55pt default rule

    store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '462',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Printing Plate',
      is_plate: 1,
      plate_color: 'Yellow',
      is_pc: 1
    });

    const zaryPc = store.getPlayerPc('Connor Zary');
    assert.equal(zaryPc.stats.unique, 2);
    assert.equal(zaryPc.stats.multi_player, 1);
    assert.equal(zaryPc.stats.plates, 1);
    assert.equal(zaryPc.plates.Yellow.length, 1);

    // Searching by one of the other 3 players also finds the quad!
    const weegarSearch = store.listCards({ q: 'Weegar' });
    assert.equal(weegarSearch.total, 1);
    assert.equal(weegarSearch.items[0].id, quad.card.id);
  } finally {
    store.close();
  }
});

test('base defaults, set stock memory, and ordered auto-protection rules (Zary PC vs Allure vs Base)', () => {
  const store = createCardStore(':memory:');
  try {
    store.updateSettings({
      base_defaults: {
        condition: 'NM-MT',
        material: 'Standard',
        thickness_pt: 35,
        sleeve: 'Inner Sleeve',
        holder: 'None',
        location: 'Sorting Tray'
      },
      protection_rules: [
        {
          id: 'zary-pc',
          enabled: true,
          name: 'Zary PC -> Mag-Touch',
          match: { player: 'Connor Zary', is_pc: true },
          sleeve: '',
          holder: 'Mag-Touch'
        },
        {
          id: 'chrome-outer',
          enabled: true,
          name: 'Chrome -> Outer Sleeve',
          match: { material: 'Chrome' },
          sleeve: 'Outer Sleeve',
          holder: ''
        },
        {
          id: 'chunky-outer',
          enabled: true,
          name: '>= 75pt -> Outer Sleeve',
          match: { min_pt: 75 },
          sleeve: 'Outer Sleeve',
          holder: ''
        }
      ]
    });

    // 1. 35pt Zary PC card -> composes Inner Sleeve (base) + Mag-Touch (Zary PC rule)!
    const zary = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '462',
      player: 'Connor Zary',
      is_pc: 1
    });
    assert.equal(zary.card.sleeve, 'Inner Sleeve');
    assert.equal(zary.card.holder, 'Mag-Touch');
    assert.equal(zary.card.protection, 'Inner Sleeve + Mag-Touch');
    assert.equal(zary.card.location, 'Sorting Tray');
    assert.equal(zary.card.thickness_pt, 35);

    // 1b. 55pt Chrome Allure Zary PC -> composes Outer Sleeve (Chrome rule) + Mag-Touch (Zary PC rule)!
    const zaryAllure = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Allure',
      card_number: '119',
      player: 'Connor Zary',
      is_pc: 1
    });
    assert.equal(zaryAllure.card.sleeve, 'Outer Sleeve');
    assert.equal(zaryAllure.card.holder, 'Mag-Touch');
    assert.equal(zaryAllure.card.protection, 'Outer Sleeve + Mag-Touch');

    // 2. Non-PC Allure card -> uses set_stock_memory (Chrome, 55pt) -> Outer Sleeve only
    const allure = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Allure',
      card_number: '10',
      player: 'Nathan MacKinnon'
    });
    assert.equal(allure.card.material, 'Chrome');
    assert.equal(allure.card.thickness_pt, 55);
    assert.equal(allure.card.sleeve, 'Outer Sleeve');
    assert.equal(allure.card.holder, 'None');
    assert.equal(allure.card.protection, 'Outer Sleeve');

    // 3. Normal 35pt card -> falls back to Base Default (Inner Sleeve, no case)
    const normal = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 1',
      card_number: '1',
      player: 'Connor McDavid'
    });
    assert.equal(normal.card.sleeve, 'Inner Sleeve');
    assert.equal(normal.card.holder, 'None');
    assert.equal(normal.card.protection, 'Inner Sleeve');

    // 4. Out of Mag-Touches: put a Zary PC Allure card in Outer Sleeve + Toploader, then flag rule mismatches!
    const zaryWaiting = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Allure',
      card_number: '118',
      player: 'Connor Zary',
      is_pc: 1,
      sleeve: 'Outer Sleeve',
      holder: 'Toploader'
    });
    assert.equal(zaryWaiting.card.protection, 'Outer Sleeve + Toploader');

    const flagged = store.reapplyProtectionRules({ setAsTargetOnly: true });
    assert.equal(flagged, 1);

    const supplies = store.getNeedsSupplies();
    assert.equal(supplies.total_cards_needing_upgrade, 1);
    assert.equal(supplies.buckets[0].key, 'Mag-Touch · 55pt');
    assert.equal(supplies.buckets[0].cards_count, 1);

    // 5. Upgrading holder to Mag-Touch preserves the card's Outer Sleeve!
    const upgraded = store.updateCard(zaryWaiting.card.id, { holder: 'Mag-Touch', target_protection: '' });
    assert.equal(upgraded.sleeve, 'Outer Sleeve');
    assert.equal(upgraded.holder, 'Mag-Touch');
    assert.equal(upgraded.protection, 'Outer Sleeve + Mag-Touch');
  } finally {
    store.close();
  }
});

test('split 1 copy, bulk update, and bulk edit by lines work atomically', () => {
  const store = createCardStore(':memory:');
  try {
    const base = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '462',
      player: 'Connor Zary',
      qty: 3,
      protection: 'Inner Sleeve',
      location: 'Trade Box'
    });

    const splitRes = store.splitCardCopy(base.card.id, {
      holder: 'Mag-Touch',
      location: 'Zary PC',
      is_pc: 1
    });
    assert.equal(splitRes.original.qty, 2);
    assert.equal(splitRes.split.qty, 1);
    assert.equal(splitRes.split.sleeve, 'Inner Sleeve');
    assert.equal(splitRes.split.holder, 'Mag-Touch');
    assert.equal(splitRes.split.protection, 'Inner Sleeve + Mag-Touch');
    assert.equal(splitRes.split.location, 'Zary PC');

    // Bulk update thickness & material across both rows
    const updated = store.bulkUpdate([splitRes.original.id, splitRes.split.id], {
      material: 'Chrome',
      thickness_pt: 55
    });
    assert.equal(updated, 2);
    assert.equal(store.getCard(splitRes.original.id).thickness_pt, 55);
    assert.equal(store.getCard(splitRes.split.id).material, 'Chrome');

    // Bulk edit by lines
    const linesSaved = store.bulkEditLines([
      { id: splitRes.original.id, thickness_pt: 35, protection: 'Inner Sleeve' },
      { id: splitRes.split.id, thickness_pt: 130, protection: 'Mag-Touch' }
    ]);
    assert.equal(linesSaved, 2);
    assert.equal(store.getCard(splitRes.original.id).thickness_pt, 35);
    assert.equal(store.getCard(splitRes.split.id).thickness_pt, 130);
  } finally {
    store.close();
  }
});

test('quick-line parser extracts multi-player, pt, materials, plates, teams, and tags', () => {
  const parsed = parseQuickLines(
    [
      '462 Connor Zary CGY Cyan Plate 1/1 PC',
      'QT-1 Connor Zary / Nazem Kadri / Jonathan Huberdeau / MacKenzie Weegar CGY TAG 180pt 3/5 PC',
      '118 Connor Zary CGY Chrome 55pt x2',
      'CC-22 Matthew Coronato CGY Acetate AUTO'
    ].join('\n'),
    { season: '2023-24', set_name: 'Upper Deck Allure' }
  );

  assert.equal(parsed.length, 4);
  assert.equal(parsed[0].is_plate, 1);
  assert.equal(parsed[0].plate_color, 'Cyan');
  assert.equal(parsed[0].material, 'Printing Plate');

  assert.equal(parsed[1].thickness_pt, 180);
  assert.equal(parsed[1].is_mem, 1);
  assert.equal(parsed[1].serial_number, '3/5');
  assert.equal(parsed[1].team, 'CGY');

  assert.equal(parsed[2].material, 'Chrome');
  assert.equal(parsed[2].thickness_pt, 55);
  assert.equal(parsed[2].qty, 2);

  assert.equal(parsed[3].material, 'Acetate');
  assert.equal(parsed[3].is_auto, 1);
});

test('CSV export/import roundtrip preserves v2 fields (material, pt, protection, plates)', () => {
  const store = createCardStore(':memory:');
  try {
    store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Premier',
      card_number: 'QT-CGY',
      player: 'Connor Zary / Nazem Kadri / Jonathan Huberdeau / MacKenzie Weegar',
      team: 'CGY',
      variant: 'Quad Tag',
      material: 'Relic / Patch',
      thickness_pt: 180,
      protection: 'Outer Sleeve',
      target_protection: 'Mag-Touch',
      qty: 2,
      notes: 'Chunky quad, 4 colors'
    });

    const csv = cardsToCsv(store.exportAll());
    const reparsed = parseCsv(csv);
    assert.equal(reparsed.length, 1);
    assert.equal(reparsed[0].card_format, 'Quad');
    assert.equal(reparsed[0].material, 'Relic / Patch');
    assert.equal(Number(reparsed[0].thickness_pt), 180);
    assert.equal(reparsed[0].protection, 'Outer Sleeve');
    assert.equal(reparsed[0].target_protection, 'Mag-Touch');
  } finally {
    store.close();
  }
});

test('set families group OPC, SP, and Upper Deck Series cleanly with per-release stock defaults & subsets', () => {
  const store = createCardStore(':memory:');
  try {
    const opcPaper = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'O-Pee-Chee',
      subset: 'Marquee Rookies',
      card_number: '558',
      player: 'Connor Zary',
      team: 'CGY'
    });
    const opcPlat = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'O-Pee-Chee Platinum',
      subset: 'Marquee Rookies',
      card_number: '214',
      player: 'Connor Zary',
      team: 'CGY'
    });
    const spBase = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'SP',
      card_number: '10',
      player: 'Connor Zary',
      team: 'CGY'
    });
    const spAuth = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'SP Authentic',
      subset: 'Future Watch',
      card_number: '148',
      player: 'Connor Zary',
      team: 'CGY'
    });
    const spgu = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'SP Game Used',
      card_number: '122',
      player: 'Connor Zary',
      team: 'CGY'
    });
    const spx = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'SPx',
      card_number: '55',
      player: 'Connor Zary',
      team: 'CGY'
    });

    assert.equal(opcPaper.card.set_family, 'O-Pee-Chee (OPC)');
    assert.equal(opcPaper.card.material, 'Soft / Vintage');
    assert.equal(opcPaper.card.thickness_pt, 35);

    assert.equal(opcPlat.card.set_family, 'O-Pee-Chee (OPC)');
    assert.equal(opcPlat.card.material, 'Chrome');
    assert.equal(opcPlat.card.thickness_pt, 55);
    assert.equal(opcPlat.card.protection, 'Outer Sleeve');

    assert.equal(spBase.card.set_family, 'SP');
    assert.equal(spAuth.card.set_family, 'SP');
    assert.equal(spgu.card.set_family, 'SP');
    assert.equal(spgu.card.thickness_pt, 100);
    assert.equal(spx.card.set_family, 'SP');
    assert.equal(spx.card.thickness_pt, 75);

    // Filter entire SP product line at once
    const spLine = store.listCards({ set_family: 'SP' });
    assert.equal(spLine.total, 4);

    // Nested Sets overview groups releases under each family
    const overview = store.getSetsOverview();
    const spFam = overview.families.find((f) => f.set_family === 'SP');
    const opcFam = overview.families.find((f) => f.set_family === 'O-Pee-Chee (OPC)');
    assert.equal(spFam.releases.length, 4);
    assert.equal(opcFam.releases.length, 2);
  } finally {
    store.close();
  }
});

test('finish, patch types, extensible sig variations, vibes (fav/sentimental/blah), manual set end, and compare-years', async () => {
  const { server, store } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Card with base material + Holo finish + 3-color patch + brand new custom sig variation
    const created = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 1',
      card_number: '12',
      player: 'Connor Zary',
      team: 'CGY',
      material: 'Chrome',
      finish: 'Holo / Rainbow Foil',
      is_mem: 1,
      patch_type: '3-Color Patch',
      is_auto: 1,
      sig_variation: 'Zary Pre-NHL No #47',
      is_fav: 1,
      is_sentimental: 1
    });
    assert.equal(created.card.finish, 'Holo / Rainbow Foil');
    assert.equal(created.card.patch_type, '3-Color Patch');
    assert.equal(created.card.sig_variation, 'Zary Pre-NHL No #47');
    assert.equal(created.card.is_fav, 1);
    assert.equal(created.card.is_sentimental, 1);

    // Custom sig variation was automatically remembered in settings!
    assert.ok(store.getSettings().sig_variations.includes('Zary Pre-NHL No #47'));

    // 2. Same set in another season for Compare Over Years
    const nextYr = store.addOrIncrementCard({
      season: '2024-25',
      set_name: 'Upper Deck Series 1',
      card_number: '12',
      player: 'Connor Zary',
      team: 'CGY',
      material: 'Standard',
      finish: 'Foil',
      is_blah: 1
    });

    // 3. Toggle flags via HTTP API
    const flagRes = await fetch(`${base}/api/cards/${nextYr.card.id}/flags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_fav: 1, is_blah: 0 })
    });
    assert.equal(flagRes.status, 200);
    const flagData = await flagRes.json();
    assert.equal(flagData.card.is_fav, 1);
    assert.equal(flagData.card.is_blah, 0);

    // Filter by fav & sentimental
    assert.equal(store.listCards({ view: 'fav' }).total, 2);
    assert.equal(store.listCards({ view: 'sentimental' }).total, 1);

    // 4. Save manual End # range for a custom set
    store.updateSettings({
      set_ranges: { '2024-25||Upper Deck Series 1': { start: 1, end: 250 } }
    });
    const setsRes = await fetch(`${base}/api/sets`);
    const setsData = await setsRes.json();
    const s24 = setsData.sets.find((s) => s.season === '2024-25' && s.set_name === 'Upper Deck Series 1');
    assert.deepEqual(s24.custom_range, { start: 1, end: 250 });

    // 5. Compare Over Years endpoint returns chronological seasons
    const cmpRes = await fetch(`${base}/api/compare-years?set_name=Upper%20Deck%20Series%201`);
    assert.equal(cmpRes.status, 200);
    const cmpData = await cmpRes.json();
    assert.equal(cmpData.seasons.length, 2);
    assert.equal(cmpData.seasons[0].season, '2023-24');
    assert.equal(cmpData.seasons[1].season, '2024-25');
    assert.ok(cmpData.seasons[0].finishes.includes('Holo / Rainbow Foil'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('guarded field lists allow adding values, block deleting in-use or rule-referenced values (409), and rename atomically', async () => {
  const { server, store } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Add a new custom card type "Tallboy"
    const addRes = await fetch(`${base}/api/field-lists/card_formats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 'Tallboy' })
    });
    assert.equal(addRes.status, 201);

    // 2. Duplicate (case-insensitive) is rejected with 409
    const dupRes = await fetch(`${base}/api/field-lists/card_formats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 'tallboy' })
    });
    assert.equal(dupRes.status, 409);

    // 3. Create a card using "Tallboy"
    const card = store.addOrIncrementCard({
      season: '1964-65',
      set_name: 'Topps',
      card_number: '1',
      player: 'Gordie Howe',
      team: 'DET',
      card_format: 'Tallboy'
    }).card;
    assert.equal(card.card_format, 'Tallboy');

    // 4. Attempting to delete "Tallboy" while in use is BLOCKED (409) and card is untouched
    const blockedRes = await fetch(`${base}/api/field-lists/card_formats`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 'Tallboy' })
    });
    assert.equal(blockedRes.status, 409);
    const blockedBody = await blockedRes.json();
    assert.match(blockedBody.error, /1 card/);
    assert.equal(store.getCard(card.id).card_format, 'Tallboy');

    // 5. Rule-referenced value ("Chrome" in default Chrome -> Outer Sleeve rule) is also blocked (409)
    const ruleBlockedRes = await fetch(`${base}/api/field-lists/materials`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 'Chrome' })
    });
    assert.equal(ruleBlockedRes.status, 409);

    // 6. Rename "Tallboy" -> "Oversized Tallboy" migrates card atomically (no orphans)
    const renRes = await fetch(`${base}/api/field-lists/card_formats/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldValue: 'Tallboy', newValue: 'Oversized Tallboy' })
    });
    assert.equal(renRes.status, 200);
    const renBody = await renRes.json();
    assert.equal(renBody.renamed, 1);
    assert.equal(store.getCard(card.id).card_format, 'Oversized Tallboy');

    // 7. Reassign card to "Single" -> now "Oversized Tallboy" has 0 cards and can be safely deleted
    store.updateCard(card.id, { card_format: 'Single' });
    const delOkRes = await fetch(`${base}/api/field-lists/card_formats`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 'Oversized Tallboy' })
    });
    assert.equal(delOkRes.status, 200);
    assert.ok(store.getCard(card.id)); // Card still exists!
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('HTTP server v2 endpoints (settings, split, bulk-lines, pc, supplies, photo upload)', async () => {
  const tmpPhotos = fs.mkdtempSync(path.join(os.tmpdir(), 'rinkbox-photos-'));
  const { server } = createAppServer({ dbPath: ':memory:', photosDir: tmpPhotos });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const sampleRes = await fetch(`${base}/api/sample`, { method: 'POST' });
    assert.equal(sampleRes.status, 200);
    const sampleData = await sampleRes.json();
    assert.equal(sampleData.created, 29);

    // PC endpoint pulls Connor Zary singles + quad + Cyan plate + OPC/SP cards
    const pcRes = await fetch(`${base}/api/pc?player=Connor%20Zary`);
    assert.equal(pcRes.status, 200);
    const pcData = await pcRes.json();
    assert.equal(pcData.stats.unique, 9);
    assert.equal(pcData.stats.plates, 1);
    assert.equal(pcData.stats.multi_player, 1);

    // Supplies needed endpoint
    const supRes = await fetch(`${base}/api/supplies-needed`);
    assert.equal(supRes.status, 200);
    const supData = await supRes.json();
    assert.equal(supData.total_cards_needing_upgrade, 5);

    // Nested sets endpoint
    const setsRes = await fetch(`${base}/api/sets`);
    assert.equal(setsRes.status, 200);
    const setsData = await setsRes.json();
    assert.ok(setsData.families.some((f) => f.set_family === 'Upper Deck Series' && f.releases.length === 3));
    assert.ok(setsData.families.some((f) => f.set_family === 'O-Pee-Chee (OPC)' && f.releases.length === 2));
    assert.ok(setsData.families.some((f) => f.set_family === 'SP' && f.releases.length === 2));

    // Settings update
    const setRes = await fetch(`${base}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned_pcs: ['Connor Zary'] })
    });
    assert.equal(setRes.status, 200);
    const setData = await setRes.json();
    assert.deepEqual(setData.settings.pinned_pcs, ['Connor Zary']);

    // Local photo upload (1x1 transparent PNG)
    const targetCardId = pcData.cards[0].id;
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const photoRes = await fetch(`${base}/api/cards/${targetCardId}/photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ side: 'front', dataUrl: tinyPng })
    });
    assert.equal(photoRes.status, 200);
    const photoData = await photoRes.json();
    assert.ok(photoData.filename.endsWith('.png'));

    const fetchImg = await fetch(`${base}/photos/${photoData.filename}`);
    assert.equal(fetchImg.status, 200);
    assert.equal(fetchImg.headers.get('content-type'), 'image/png');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpPhotos, { recursive: true, force: true });
  }
});

test('Not a Dupe workflow keeps distinct cards separate with reason and survives CSV roundtrip', async () => {
  const { server, store } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Add initial card
    const r1 = await fetch(`${base}/api/cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        season: '2023-24',
        set_name: 'SP Authentic',
        card_number: '148',
        player: 'Connor Zary',
        team: 'CGY',
        variant: 'Future Watch Patch Auto',
        is_auto: 1,
        is_mem: 1,
        patch_type: '2-Color Patch',
        qty: 1
      })
    });
    assert.equal(r1.status, 201);
    const c1 = (await r1.json()).card;

    // 2. Add identical-key card marked Not a Dupe (forceSeparate: true)
    const r2 = await fetch(`${base}/api/cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        season: '2023-24',
        set_name: 'SP Authentic',
        card_number: '148',
        player: 'Connor Zary',
        team: 'CGY',
        variant: 'Future Watch Patch Auto',
        is_auto: 1,
        is_mem: 1,
        patch_type: '3-Color Patch',
        qty: 1,
        forceSeparate: true,
        distinct_reason: '3-Color Patch vs 2-Color'
      })
    });
    assert.equal(r2.status, 201);
    const d2 = await r2.json();
    assert.equal(d2.action, 'created');
    assert.notEqual(d2.card.id, c1.id);
    assert.equal(d2.card.distinct_reason, '3-Color Patch vs 2-Color');
    assert.ok(d2.card.split_group.startsWith('distinct-'));

    // 3. Original card was NOT incremented
    const list = store.listCards({ q: 'Connor Zary' });
    assert.equal(list.total, 2);
    assert.equal(store.getCard(c1.id).qty, 1);
    assert.equal(store.getCard(d2.card.id).qty, 1);

    // 4. Subsequent normal dupe add merges into c1 (the base non-split row), not d2
    const r3 = await fetch(`${base}/api/cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        season: '2023-24',
        set_name: 'SP Authentic',
        card_number: '148',
        player: 'Connor Zary',
        team: 'CGY',
        variant: 'Future Watch Patch Auto',
        qty: 1
      })
    });
    const d3 = await r3.json();
    assert.equal(d3.action, 'incremented');
    assert.equal(d3.card.id, c1.id);
    assert.equal(d3.card.qty, 2);
    assert.equal(store.getCard(d2.card.id).qty, 1);

    // 5. CSV roundtrip preserves distinct_reason
    const csv = cardsToCsv(store.exportAll());
    const parsed = parseCsv(csv);
    const distinctRow = parsed.find((x) => x.distinct_reason);
    assert.ok(distinctRow);
    assert.equal(distinctRow.distinct_reason, '3-Color Patch vs 2-Color');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Token Forge bridge supports bidirectional JSON & CSS import/export with style inference', () => {
  // 1. Export from RinkBox to Token Forge JSON
  const exported = exportToTokenForgeJson({
    colors: {
      '--bg': '#1a1412',
      '--surface': '#261d19',
      '--surface-subtle': '#30241f',
      '--text': '#f9f4f0',
      '--text-muted': '#b8a99f',
      '--border-strong': '#5b463d',
      '--accent': '#e11d48',
      '--accent-text': '#ffffff',
      '--accent-soft': '#3a1a22',
      '--dupe-border': '#f59e0b',
      '--danger': '#f87171',
      '--pc-text': '#4ade80'
    },
    styleSystem: 'brutalist',
    colorMode: 'dark',
    radiusCard: '2px',
    radiusBtn: '2px',
    shadowCard: '4px 4px 0 #5b463d',
    fontDisplay: 'Impact, sans-serif',
    fontBody: 'system-ui, sans-serif',
    fontMono: 'ui-monospace, monospace'
  });

  assert.equal(isTokenForgeJson(exported), true);
  assert.equal(exported.$version, '1.0');
  assert.equal(exported.mode, 'dark');
  assert.equal(exported.$forge.bw, 3);
  assert.equal(exported.$forge.shadow, 'hard');
  assert.equal(exported.color.accent.$value, '#e11d48');

  // 2. Re-import exported Token Forge JSON back into RinkBox
  const imported = parseTokenForgeJson(exported);
  assert.equal(imported.colorMode, 'dark');
  assert.equal(imported.styleSystem, 'brutalist');
  assert.equal(imported.customColors['--bg'], '#1a1412');
  assert.equal(imported.customColors['--accent'], '#e11d48');
  assert.equal(imported.customTokens['--font-display'], 'Impact, sans-serif');
  assert.equal(imported.customTokens['--radius'], '2px');

  // 3. Parse Token Forge CSS export (including OKLCH & frosted glass inference)
  const cssSample = `
:root {
  color-scheme: dark;
  --color-bg: oklch(0.18 0.02 250);
  --color-surface: oklch(0.24 0.02 250);
  --color-fg: oklch(0.95 0.01 250);
  --color-accent: oklch(0.68 0.19 200);
  --font-display: 'Space Grotesk', sans-serif;
  --radius-card: 18px;
  --card-blur: 14px;
}
`;
  const parsedCss = parseTokenForgeCss(cssSample);
  assert.equal(parsedCss.colorMode, 'dark');
  assert.equal(parsedCss.styleSystem, 'glass');
  assert.equal(parsedCss.customColors['--bg'], 'oklch(0.18 0.02 250)');
  assert.equal(parsedCss.customColors['--accent'], 'oklch(0.68 0.19 200)');
  assert.equal(parsedCss.customTokens['--font-display'], "'Space Grotesk', sans-serif");
  assert.equal(parsedCss.customTokens['--radius'], '18px');
});

test('Status/Mail tracker, Audit Trail, Flaws/Grading Prep, Finance, and CSV roundtrip', async () => {
  const { server, store } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Add an Incoming Mail card with flaws, grading prep, and finance fields
    const r1 = await fetch(`${base}/api/cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        season: '2023-24',
        set_name: 'O-Pee-Chee Platinum',
        card_number: '214',
        player: 'Connor Zary',
        team: 'CGY',
        variant: 'Arctic Freeze',
        serial_number: '12/99',
        status: 'Incoming',
        mail_note: 'COMC Shipment #44',
        flaws: ['Chrome curl', 'Off-center'],
        grade_candidate: 1,
        grade_service: 'TAG',
        paid_price: 24.5,
        est_value: 45,
        source: 'COMC',
        location: 'Sorting Tray',
        is_pc: 1
      })
    });
    assert.equal(r1.status, 201);
    const c1 = (await r1.json()).card;
    assert.equal(c1.status, 'Incoming');
    assert.equal(c1.mail_note, 'COMC Shipment #44');
    assert.deepEqual(c1.flaws, ['Chrome curl', 'Off-center']);
    assert.equal(c1.grade_candidate, 1);
    assert.equal(c1.grade_service, 'TAG');
    assert.equal(c1.paid_price, 24.5);
    assert.equal(c1.source, 'COMC');

    // Filter by incoming & grade_candidates views
    const incList = store.listCards({ view: 'incoming' });
    assert.equal(incList.total, 1);
    const gradeList = store.listCards({ view: 'grade_candidates' });
    assert.equal(gradeList.total, 1);

    // 2. Flip Incoming -> Owned and move box to trigger Audit Trail entries
    const stRes = await fetch(`${base}/api/cards/${c1.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Owned' })
    });
    assert.equal(stRes.status, 200);
    assert.equal((await stRes.json()).card.status, 'Owned');

    await fetch(`${base}/api/cards/${c1.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ location: 'Zary PC Box', holder: 'Mag-Touch' })
    });

    const histRes = await fetch(`${base}/api/cards/${c1.id}/history`);
    assert.equal(histRes.status, 200);
    const { history } = await histRes.json();
    assert.ok(history.length >= 3);
    assert.ok(history.some((h) => h.summary.includes('Incoming → Owned')));
    assert.ok(history.some((h) => h.summary.includes('Moved: Sorting Tray → Zary PC Box')));

    // 3. CSV roundtrip preserves status, flaws, grade_candidate, paid_price, source
    const csv = cardsToCsv(store.exportAll());
    const parsed = parseCsv(csv);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].status, 'Owned');
    assert.deepEqual(parsed[0].flaws, ['Chrome curl', 'Off-center']);
    assert.equal(parsed[0].grade_candidate, 1);
    assert.equal(parsed[0].grade_service, 'TAG');
    assert.equal(Number(parsed[0].paid_price), 24.5);
    assert.equal(parsed[0].source, 'COMC');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Rainbows, Visual Binder Map (with swap), Box Labels, Trade Sessions, Wrapped Stats & Roulette', async () => {
  const { server, store } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Seed 3 cards
    const cBase = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'O-Pee-Chee Platinum',
      card_number: '214',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Base',
      material: 'Chrome',
      thickness_pt: 55,
      qty: 3,
      paid_price: 5,
      est_value: 10,
      is_pc: 1,
      is_fav: 1,
      location: 'Zary PC Box'
    }).card;

    const cRainbow = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'O-Pee-Chee Platinum',
      card_number: '214',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Rainbow',
      status: 'Incoming',
      is_pc: 1,
      location: 'Zary PC Box'
    }).card;

    const cGold = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'O-Pee-Chee Platinum',
      card_number: '214',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Seismic Gold',
      serial_number: '/50',
      status: 'Want',
      is_pc: 1
    }).card;

    // 1. Rainbow Checklist Builder matches Owned / Incoming / Want / Missing
    const rbPut = await fetch(`${base}/api/rainbows`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rainbows: [
          {
            id: 'rb-zary',
            player: 'Connor Zary',
            season: '2023-24',
            set_name: 'O-Pee-Chee Platinum',
            card_number: '214',
            parallels: ['Base', 'Rainbow', 'Seismic Gold /50', 'Golden Treasures 1/1']
          }
        ]
      })
    });
    assert.equal(rbPut.status, 200);
    const rbData = await rbPut.json();
    assert.equal(rbData.rainbows.length, 1);
    const rb = rbData.rainbows[0];
    assert.equal(rb.stats.owned, 1);
    assert.equal(rb.stats.incoming, 1);
    assert.equal(rb.stats.want, 1);
    assert.equal(rb.stats.missing, 1);
    assert.equal(rb.stats.pct, 25);

    // 2. Visual Binder Page Map placement & swap
    await fetch(`${base}/api/binders`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        binders: [{ id: 'b1', name: 'Zary Binder', layout: '3x3', pages: 5, placeholders: { '1-3': 'Hunting Gold /50' } }]
      })
    });
    await fetch(`${base}/api/cards/${cBase.id}/binder-slot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ binder_name: 'Zary Binder', binder_page: 1, binder_slot: 1 })
    });
    await fetch(`${base}/api/cards/${cRainbow.id}/binder-slot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ binder_name: 'Zary Binder', binder_page: 1, binder_slot: 2 })
    });
    // Swap cRainbow into slot 1 -> cBase moves to slot 2!
    await fetch(`${base}/api/cards/${cRainbow.id}/binder-slot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ binder_name: 'Zary Binder', binder_page: 1, binder_slot: 1, swap: true })
    });
    assert.equal(store.getCard(cRainbow.id).binder_slot, 1);
    assert.equal(store.getCard(cBase.id).binder_slot, 2);

    // 3. Printable Box Labels
    const boxRes = await fetch(`${base}/api/box-labels`);
    assert.equal(boxRes.status, 200);
    const { labels } = await boxRes.json();
    const zaryBox = labels.find((l) => l.location === 'Zary PC Box');
    assert.ok(zaryBox);
    assert.equal(zaryBox.code, 'RB-ZARY-PC-BO');
    assert.equal(zaryBox.extra_dupes, 2);

    // 4. Trade Session Builder + atomic completion
    const trCreate = await fetch(`${base}/api/trades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Trade w/ Alex',
        partner: 'Reddit',
        items: [{ card_id: cBase.id, qty: 2 }]
      })
    });
    assert.equal(trCreate.status, 201);
    const { session } = await trCreate.json();

    const trDone = await fetch(`${base}/api/trades/${session.id}/complete`, { method: 'POST' });
    assert.equal(trDone.status, 200);
    assert.equal(store.getCard(cBase.id).qty, 1); // 3 - 2 = 1

    // Double complete rejected with 409
    const trAgain = await fetch(`${base}/api/trades/${session.id}/complete`, { method: 'POST' });
    assert.equal(trAgain.status, 409);

    // 5. Collection Wrapped Stats & Binder Roulette
    const wrapRes = await fetch(`${base}/api/stats/wrapped`);
    assert.equal(wrapRes.status, 200);
    const wrapped = await wrapRes.json();
    assert.equal(wrapped.totals.unique_owned, 1);
    assert.equal(wrapped.totals.evil_allure_chrome, 1);
    assert.equal(wrapped.totals.incoming, 1);
    assert.equal(wrapped.totals.want, 1);
    assert.equal(wrapped.finance.total_paid, 5);
    assert.equal(wrapped.finance.total_est, 10);
    assert.equal(wrapped.finance.net_delta, 5);

    const roulRes = await fetch(`${base}/api/cards/random?pool=fav`);
    assert.equal(roulRes.status, 200);
    const { card: roulCard } = await roulRes.json();
    assert.equal(roulCard.id, cBase.id);
    assert.ok(cGold.id > 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('v3 features: Keep Best Copy, Box Capacity, Smart Folders, Rip Sessions, Checklist Parser, AI status & Rolling Backups', async () => {
  const tmpBackups = fs.mkdtempSync(path.join(os.tmpdir(), 'rinkbox-backups-'));
  const { server, store } = createAppServer({ dbPath: ':memory:', backupsDir: tmpBackups });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. AI status endpoint (graceful 503 when GEMINI_API_KEY is unset)
    const aiStat = await fetch(`${base}/api/ai/status`);
    assert.equal(aiStat.status, 200);
    const aiStatJson = await aiStat.json();
    assert.equal(typeof aiStatJson.configured, 'boolean');
    assert.ok(aiStatJson.model);

    if (!aiStatJson.configured) {
      const scanNoKey = await fetch(`${base}/api/ai/scan-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl: 'data:image/png;base64,iVBORw0KGgo=' })
      });
      assert.equal(scanNoKey.status, 503);
    }

    // 2. Seed cards for Keep Best Copy, Box Capacity, Rip Sessions, and Checklist Matching
    const cDupe = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Series 2',
      card_number: '462',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Young Guns',
      thickness_pt: 35,
      qty: 3,
      est_value: 25,
      location: 'Box A'
    }).card;

    const cThick = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'Upper Deck Premier',
      card_number: 'QT-1',
      player: 'Connor Zary / Nazem Kadri',
      team: 'CGY',
      variant: 'Quad Tag',
      thickness_pt: 180,
      is_mem: 1,
      is_pc: 1,
      qty: 1,
      est_value: 150,
      location: 'Box A'
    }).card;

    // 3. Keep Best Copy splits 1 PC Keeper & marks remainder For Trade
    const kbRes = await fetch(`${base}/api/cards/${cDupe.id}/keep-best`, { method: 'POST' });
    assert.equal(kbRes.status, 201);
    const kbData = await kbRes.json();
    assert.equal(kbData.keeper.qty, 1);
    assert.equal(kbData.keeper.is_pc, 1);
    assert.equal(kbData.keeper.for_trade, 0);
    assert.equal(kbData.tradeCopy.qty, 2);
    assert.equal(kbData.tradeCopy.for_trade, 1);

    // Calling Keep Best Copy on qty=1 returns 400
    const kbErr = await fetch(`${base}/api/cards/${kbData.keeper.id}/keep-best`, { method: 'POST' });
    assert.equal(kbErr.status, 400);

    // 4. pt-weighted Box Capacity Tracker
    const capPut = await fetch(`${base}/api/box-capacity`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ capacities: { 'Box A': 100 } })
    });
    assert.equal(capPut.status, 200);
    const capGet = await (await fetch(`${base}/api/box-capacity`)).json();
    const boxA = capGet.boxes.find((b) => b.location === 'Box A');
    assert.ok(boxA);
    assert.equal(boxA.capacity_35pt, 100);
    assert.equal(boxA.thick_cards, 1);
    assert.ok(boxA.used_35pt_equiv >= 8); // 3x 35pt (3) + 1x 180pt (~5.14)

    // 5. Smart Folders save & read
    const sfPut = await fetch(`${base}/api/smart-folders`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folders: [{ id: 'sf-1', name: 'Zary PC', filters: { q: 'Connor Zary', view: 'pc' } }]
      })
    });
    assert.equal(sfPut.status, 200);
    const sfGet = await (await fetch(`${base}/api/smart-folders`)).json();
    assert.equal(sfGet.folders.length, 1);
    assert.equal(sfGet.folders[0].name, 'Zary PC');

    // 6. Box Break / Rip Session Logger
    const ripRes = await fetch(`${base}/api/rip-sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '23-24 UD S2 Hobby Box #1',
        product: 'Upper Deck Series 2 Hobby',
        cost: 145,
        date: '2026-12-02',
        card_ids: [kbData.keeper.id, cThick.id]
      })
    });
    assert.equal(ripRes.status, 201);
    const ripList = await (await fetch(`${base}/api/rip-sessions`)).json();
    assert.equal(ripList.sessions.length, 1);
    assert.equal(ripList.sessions[0].stats.pc_hits, 2);

    // 7. Master Checklist Importer (parse + live Owned/Missing matching)
    const chkRes = await fetch(`${base}/api/checklists/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '23-24 UD S2 Young Guns Mini',
        season: '2023-24',
        set_name: 'Upper Deck Series 2',
        text: [
          '462 Connor Zary - Calgary Flames',
          '451 Connor Bedard - Chicago Blackhawks'
        ].join('\n')
      })
    });
    assert.equal(chkRes.status, 201);
    const { checklist } = await chkRes.json();
    assert.equal(checklist.stats.total, 2);
    assert.equal(checklist.stats.owned, 1);
    assert.equal(checklist.stats.missing, 1);

    // 8. Rolling Auto-Snapshots (creates up to 6, prunes to 5, and restores cleanly)
    let latestFilename = '';
    for (let i = 0; i < 6; i++) {
      const bRes = await fetch(`${base}/api/backups`, { method: 'POST' });
      assert.equal(bRes.status, 201);
      const bJson = await bRes.json();
      latestFilename = bJson.backup.filename;
      await new Promise((r) => setTimeout(r, 5));
    }
    const bList = await (await fetch(`${base}/api/backups`)).json();
    assert.equal(bList.backups.length, 5);

    // Wipe cards and restore from snapshot
    store.bulkDelete(store.exportAll().map((c) => c.id));
    assert.equal(store.exportAll().length, 0);
    const restRes = await fetch(`${base}/api/backups/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: latestFilename })
    });
    assert.equal(restRes.status, 200);
    assert.equal(store.exportAll().length, 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpBackups, { recursive: true, force: true });
  }
});

test('v4 features: Special Serials, Value Sparklines, Triage, Pocket HTML, Want Matcher, Grail/Roster, Career Timeline, Batch AI & Ask', async () => {
  const { server, store } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Special Serial # Detector (Jersey Match #47 + Bookend + 1/1) & needs_triage
    const cJersey = store.addOrIncrementCard({
      season: '2023-24',
      set_name: 'O-Pee-Chee Platinum',
      card_number: '214',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Arctic Freeze',
      serial_number: '47/99',
      jersey_number: '47',
      material: 'Chrome',
      thickness_pt: 55,
      is_pc: 1,
      needs_triage: 1,
      est_value: 45,
      qty: 1
    }).card;
    assert.ok(cJersey.is_special_serial);
    assert.ok(cJersey.serial_badges.includes('Jersey #47'));

    const cBookend = store.addOrIncrementCard({
      season: '2024-25',
      set_name: 'Upper Deck Series 1',
      card_number: '12',
      player: 'Connor Zary',
      team: 'CGY',
      variant: 'Exclusives',
      serial_number: '01/100',
      qty: 2,
      for_trade: 1,
      location: 'Box A'
    }).card;
    assert.ok(cBookend.serial_badges.includes('Bookend'));

    const specialList = store.listCards({ view: 'special_serials' });
    assert.equal(specialList.total, 2);

    // 2. Value Check-In Sparklines
    const v1 = await fetch(`${base}/api/cards/${cJersey.id}/value-history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 55, note: 'eBay comp' })
    });
    assert.equal(v1.status, 201);
    const v2 = await fetch(`${base}/api/cards/${cJersey.id}/value-history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 72, note: 'Card show' })
    });
    assert.equal(v2.status, 201);
    const vhGet = await (await fetch(`${base}/api/cards/${cJersey.id}/value-history`)).json();
    assert.equal(vhGet.history.length, 2);
    assert.equal(store.getCard(cJersey.id).est_value, 72);

    // 3. Sorting Tray Triage Queue + Complete
    const triGet = await (await fetch(`${base}/api/triage`)).json();
    assert.equal(triGet.items.length, 1);
    assert.equal(triGet.items[0].id, cJersey.id);

    const triDone = await fetch(`${base}/api/cards/${cJersey.id}/triage-done`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ location: 'Zary PC Box', holder: 'Mag-Touch' })
    });
    assert.equal(triDone.status, 200);
    assert.equal((await triDone.json()).card.needs_triage, 0);

    // 4. Offline Card Show Pocket HTML Export
    const pocketRes = await fetch(`${base}/api/export/pocket-html`);
    assert.equal(pocketRes.status, 200);
    assert.ok(pocketRes.headers.get('content-type').includes('text/html'));
    const pocketHtml = await pocketRes.text();
    assert.ok(pocketHtml.includes('<!doctype html>') || pocketHtml.includes('<!DOCTYPE html>'));
    assert.ok(pocketHtml.includes('RinkBox'));

    // 5. Partner Want-List Trade Matcher
    const matchRes = await fetch(`${base}/api/trades/match-wants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: '12 Connor Zary - Calgary Flames\n999 Wayne Gretzky - Edmonton Oilers',
        includeAllOwned: false
      })
    });
    assert.equal(matchRes.status, 200);
    const matchData = await matchRes.json();
    assert.equal(matchData.matched.length, 1);
    assert.equal(matchData.unmatched.length, 1);
    assert.ok(matchData.replyText.includes('Connor Zary'));

    // 6. Grail Display Shelf & Card Roster Lineup
    const curPut = await fetch(`${base}/api/showcase-curated`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grail_shelf: { theme: 'velvet', title: 'Zary Grails', slots: [cJersey.id] },
        card_roster: { name: 'Flames Line 1', slots: { LW: cJersey.id, C: cBookend.id, RW: null, LD: null, RD: null, G: null } }
      })
    });
    assert.equal(curPut.status, 200);
    const curData = await curPut.json();
    assert.equal(curData.grail_shelf.theme, 'velvet');
    assert.equal(curData.card_roster.slots.LW, cJersey.id);
    assert.ok(curData.cards[cJersey.id]);

    // 7. PC Career Museum Timeline
    const tlRes = await fetch(`${base}/api/career-timeline?player=Connor%20Zary`);
    assert.equal(tlRes.status, 200);
    const tlData = await tlRes.json();
    assert.equal(tlData.total, 2);
    assert.equal(tlData.seasons.length, 2);
    assert.equal(tlData.seasons[0].season, '2023-24');
    assert.equal(tlData.seasons[1].season, '2024-25');

    // 8. Offline "Ask My Collection" NL Query
    const askRes = await fetch(`${base}/api/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Show me Connor Zary Chrome cards with jersey match' })
    });
    assert.equal(askRes.status, 200);
    const askData = await askRes.json();
    assert.equal(askData.total, 1);
    assert.equal(askData.cards[0].id, cJersey.id);

    // 9. Batch Flat-Lay AI Scanner 503 guard when GEMINI_API_KEY unset
    if (!process.env.GEMINI_API_KEY) {
      const batchRes = await fetch(`${base}/api/ai/scan-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl: 'data:image/png;base64,iVBORw0KGgo=' })
      });
      assert.equal(batchRes.status, 503);
    }

    // 10. CSV roundtrip preserves jersey_number
    const csv = cardsToCsv(store.exportAll());
    const reparsed = parseCsv(csv);
    assert.ok(reparsed.some((r) => r.jersey_number === '47'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
