# RinkBox — Hockey Card Inventory

A fast, zero-dependency, local-first web app for taking inventory of large hockey card collections, managing duplicates, tracking multi-player hits and printing plates, measuring `pt` card thickness on screen, and automating your sleeving/casing rules.

## Highlights

- **Quick Stack Entry & Live Duplicate Radar**: Keeps Season, Brand/Set, Stock, Thickness, and Box sticky while you log a stack. Typing a card `#` or player you already own triggers an instant `+1 Dupe` action with one-click Undo.
- **Multi-Player Cards (Duals / Triples / Quad Tags / Booklets)**: Enter players separated by `/` or `,` — RinkBox tracks each featured player individually so searches and Player PC views include multi-player hits automatically.
- **Card Stock / Material & Printing Plates (CMYK 1/1)**: Track `Standard`, `Soft / Vintage`, `Chrome / Chromium` *(Allure, OPC Platinum)*, `Acetate / Clear Cut`, `Foil / Metal`, `Canvas`, `Relic / Patch`, and `Printing Plate` with `Cyan / Magenta / Yellow / Black` 1/1 badges.
- **True-Scale On-Screen `pt` Thickness Visualizer**: Built-in gauge from `20pt` to `360pt` with laptop display presets (`13.3"`–`24"` 1080p) plus a hold-a-card-to-screen `2.5"` (63.5 mm) calibrator so you can measure card edges directly against your screen and click to assign the `pt` size.
- **Base Setup & Auto-Protection Rules**: Set baseline defaults assumed whenever fields are left blank, plus ordered rules (e.g., *Player PC → Mag-Touch*, *Chrome / Allure → Outer Sleeve*, *Chunky ≥ 55pt → Outer Sleeve*, *Fallback → Inner Sleeve*).
- **Protection Shopping List & Supplies**: Flag cards waiting for an upgrade (`Current: Outer Sleeve → Needs: Mag-Touch 180pt`) to get an automatic shopping list grouped by exact `pt` size, with on-hand stock counters and 1-click **Mark Cased**.
- **Power Bulk Edit & Edit by Lines**: Select rows or click **Bulk Edit Set** on any set to batch-update `pt`, material, sleeves, boxes, or re-apply protection rules — or switch to the spreadsheet-style **Edit by Lines** editor to tweak individual cards rapidly.
- **Split 1 Copy & Dupes / Trade Pile**: Split 1 PC copy into its own Mag-Touch row while keeping extra copies in your Trade Pile, copy formatted trade lists grouped by set, and export full or dupes-only CSVs.
- **Player PCs, Rainbows & Local Photos**: Pin favorite PC players to view all singles, multi-player cards, rainbows, and a 4-slot CMYK printing plate shelf — plus attach front/back photos stored locally in `data/photos/` (git-ignored).
- **Local SQLite & Optional Phone Mode**: Uses Node 22's built-in `node:sqlite` (`data/rinkbox.db`) with zero npm dependencies.

## Quick Start

Requires Node.js >= 22.5.

```bash
git clone https://github.com/suchlandtsirenity/rinkbox.git
cd rinkbox
npm start
```

Then open **http://127.0.0.1:3480**.

### Phone / Local Wi-Fi Mode

To log cards from your phone while sorting boxes on your home Wi-Fi:

```bash
npm run start:lan
```

### Run Tests

```bash
npm test
```
