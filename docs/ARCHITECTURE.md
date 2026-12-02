# RinkBox Architecture & API Reference

RinkBox is intentionally built with **zero external runtime dependencies** — pure Node.js 22 (`node:http`, `node:sqlite`, `node:fs`) on the backend and native ES modules + modern CSS on the frontend.

---

## Project Structure

```text
rinkbox/
├── package.json               # Scripts: start, start:lan, test (zero dependencies)
├── src/
│   ├── index.js               # CLI entry point (PORT, HOST / LAN banner)
│   ├── db.js                  # SQLite schema, safe migrations, all queries & transactions
│   ├── server.js              # HTTP static file server + REST JSON/CSV API + local photo storage
│   ├── parser.js              # Quick-line shorthand parser & RFC-4180 CSV export/import
│   └── sample-data.js         # 29 sample hockey cards (OPC, SP, UD Series, Quad Tag, Cyan Plate)
├── public/
│   ├── index.html             # Semantic HTML, native <dialog closedby="any">, FOUC-free theme boot
│   ├── styles.css             # light-dark() palettes, 5 Style Systems, quirks, @media print labels
│   ├── app.js                 # Core inventory, intake, Duplicate Radar, themes, sets, PC & bulk editors
│   ├── studio-modules.js      # Rainbows, Binder Map, Box Labels, Trade Builder, Inspector, Quick-Snap, Wrapped, Ctrl+K
│   ├── canvas-tools.js        # HTML5 Canvas photo rotation/2.5:3.5 cropper & Trade Lot Collage PNG generator
│   ├── tokenforge-bridge.js   # Bidirectional Token Forge JSON ($version 1.0 / $forge) & tokens.css bridge
│   └── shared-data.js         # NHL teams, product families, stock/pt/protection rules, rainbow presets
├── test/
│   └── rinkbox.test.js        # 14 Node built-in test runner unit & HTTP integration tests
├── docs/
│   ├── USER_GUIDE.md
│   └── ARCHITECTURE.md
└── data/                      # Git-ignored local user storage
    ├── rinkbox.db             # SQLite WAL database
    └── photos/                # Local front/back card photos
```

---

## SQLite Schema (`src/db.js`)

Runs in `WAL` mode with automatic, non-destructive `ALTER TABLE` migrations on startup.

| Table | Purpose |
|---|---|
| `cards` | Core card records: identity (`fingerprint`, `season`, `set_family`, `set_name`, `subset`, `card_number`, `player`, `players_json`, `team`, `teams_json`, `card_format`, `variant`, `serial_number`, `split_group`, `distinct_reason`), physical (`material`, `finish`, `patch_type`, `sig_variation`, `thickness_pt`, `is_plate`, `plate_color`, `sleeve`, `holder`, `protection`, `target_protection`), status/grading/finance (`status`, `mail_note`, `condition`, `flaws_json`, `grade_candidate`, `grade_service`, `graded`, `paid_price`, `source`, `est_value`), placement (`location`, `binder_name`, `binder_page`, `binder_slot`), vibes (`is_pc`, `for_trade`, `is_fav`, `is_sentimental`, `is_blah`), and local photos (`photo_front`, `photo_back`). |
| `settings` | Single JSON document (`app_settings`) storing `base_defaults`, ordered `protection_rules`, `pinned_pcs`, `supplies`, `field_lists`, `set_ranges`, `set_stock_memory`, `rainbows`, `binders`, and `box_codes`. |
| `card_history` | Append-only Audit Trail (`card_id`, `summary`, `created_at`) automatically populated on create, merge, qty change, status flip, box move, protection update, binder placement, and trade completion. |
| `trade_sessions` | Named trade/sale lots (`name`, `partner`, `status`, `notes`, `items_json`) with atomic quantity deduction on completion. |

---

## REST API Overview (`src/server.js`)

### Cards & Inventory
- `GET /api/cards` — Filter by `q`, `view` (`all`, `dupes`, `trade`, `rookies`, `hits`, `plates`, `multi`, `needs_case`, `pc`, `fav`, `sentimental`, `blah`, `incoming`, `want`, `grade_candidates`), `status`, `season`, `set_family`, `set_name`, `team`, `location`, `material`, `thickness_pt`, `protection`, `sort`, `dir`, `limit`, `offset`.
- `POST /api/cards` — Create card or merge duplicate (`mergeIfExists`, `forceSeparate`, `distinct_reason`). Returns `201` on create, `200` on merge.
- `GET / PATCH / DELETE /api/cards/:id` — Read, update, or delete a card.
- `POST /api/cards/:id/qty` — Adjust quantity (`{ delta }`).
- `POST /api/cards/:id/flags` — Toggle quick flags (`is_fav`, `is_sentimental`, `is_blah`, `is_pc`, `for_trade`).
- `POST /api/cards/:id/status` — Update `status` (`Owned`, `Incoming`, `Want`) and `mail_note` with Audit Trail entry.
- `POST /api/cards/:id/split` — Split 1 copy into an independent row (`split_group`).
- `POST /api/cards/:id/photo` — Save or clear base64 `front`/`back` photo in `data/photos/` (served at `/photos/:filename`).
- `GET /api/cards/:id/history` — Fetch Audit Trail entries for a card.
- `POST /api/cards/:id/binder-slot` — Place, swap, or remove card from `(binder_name, binder_page, binder_slot)`.
- `GET /api/cards/random` — Return a random owned card (`?pool=all|fav|sentimental|blah|pc|hits&excludeId=...`).
- `POST /api/cards/restore` — Restore a deleted card snapshot (Undo).
- `POST /api/cards/bulk-update` · `POST /api/cards/bulk-lines` · `POST /api/cards/bulk-delete` · `POST /api/cards/reapply-rules`

### Radar, Sets, PC, Binders, Trades & Stats
- `GET /api/summary` — Collection KPIs, facets, recent tape, and settings.
- `GET /api/matches` — Live Duplicate Radar matching.
- `GET /api/sets` · `GET /api/compare-years` — Nested product families, checklists, and cross-year comparisons.
- `GET /api/pc?player=...` · `GET /api/supplies-needed` — Player PC rainbows/plates & protection shopping list.
- `GET / PUT /api/rainbows` — PC Rainbow checklists matched live against card statuses.
- `GET / PUT /api/binders` · `GET /api/box-labels` — Visual binder pages & printable box label summaries.
- `GET / POST /api/trades` · `DELETE /api/trades/:id` · `POST /api/trades/:id/complete` — Trade/sale lots & atomic qty deduction.
- `GET /api/stats/wrapped` — Aggregated Collection Wrapped analytics.

### Guarded Field Lists, Settings & Import/Export
- `GET / PUT /api/settings`
- `GET /api/field-lists` · `POST /api/field-lists/:key` · `DELETE /api/field-lists/:key` (`409` if in use) · `POST /api/field-lists/:key/rename` (atomic card + rule migration)
- `POST /api/parse-lines` · `POST /api/import/lines` · `POST /api/import/csv` · `POST /api/import/json` · `POST /api/sample`
- `GET /api/export/csv` (`?dupes=1`) · `GET /api/export/json`

---

## Token Forge Bridge (`public/tokenforge-bridge.js`)

Pure ES module (unit-tested in Node) supporting:
- **Import JSON**: Reads Token Forge `$version: "1.0"` exports (`color.*.$value`, `font.*.$value`, `radius.*.$value`, `shadow.*.$value`, `mode`, `$forge`) and infers the matching RinkBox Style System (`glass`, `brutalist`, `terminal`, `vintage`, `ledger`).
- **Import CSS**: Parses `:root { color-scheme: ...; --color-*: ...; --font-*: ...; --radius-*: ...; --card-blur: ...; --texture-pattern: ...; }` including `oklch(...)` values.
- **Export JSON**: Generates a full Token Forge `$version: "1.0"` + `$forge` JSON file that re-imports cleanly into Token Forge.
