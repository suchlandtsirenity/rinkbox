# RinkBox

**A fast, local-first hockey card inventory, duplicate manager, binder mapper, and PC tracker — built with zero external dependencies.**

RinkBox runs locally on your computer (and optionally on your home Wi-Fi for phone logging) using Node 22's built-in SQLite engine (`node:sqlite`). Your collection, photos, binders, and rules live in a private local `data/` folder that is strictly git-ignored and never sent to any cloud service.

---

## Quick Start

**Requirements:** Node.js **22.5+** (uses native `node:sqlite`, zero `npm install` needed).

```bash
git clone https://github.com/suchlandtsirenity/rinkbox.git
cd rinkbox
npm start
```

Open **http://127.0.0.1:3480** in your browser.

### Phone / Home Wi-Fi Mode
Want to snap card photos or log boxes from your phone while sorting on the couch?
```bash
npm run start:lan
```
RinkBox prints your local Wi-Fi URL (e.g. `http://192.168.1.42:3480`). Photos snapped via **Quick-Snap** save directly to your computer's `data/photos/` folder.

### Install as a Local Desktop App (Linux)
Want RinkBox in your application launcher as a clean, chromeless desktop window?
```bash
./scripts/install-desktop.sh
```
This installs a `.desktop` shortcut pointing to `scripts/rinkbox-app.sh`, which auto-starts the local Node server if needed and opens RinkBox in standalone app mode (`--app=http://127.0.0.1:3480`) with zero Electron bloat.

### Optional: Gemini Photo-to-Card AI Scanner
To enable **Tools & Settings → AI Photo-to-Card Scanner** (Human-in-the-Loop card extraction + Duplicate Radar check):
```bash
GEMINI_API_KEY="your-key-here" npm start
```
RinkBox remains 100% offline and functional without an API key — the AI scanner is strictly opt-in.

### Run Tests
```bash
npm test
```

---

## Highlights & Features

### Fast Entry & Anti-Amnesia Duplicate Protection
- **Quick Stack Entry**: Sticky Season, Set, Subset, Stock, Thickness (`pt`), and Box/Binder fields let you log entire stacks rapidly without retyping.
- **Simple / Calm UI Mode**: Clean, uncluttered interface by default — toggle **Simple UI / Full UI** in the top bar anytime, and access power tools from the grouped **Tools & Settings ▾** menu or `Ctrl+K`.
- **Live Duplicate Radar**: As you type a card number or player, RinkBox checks your collection in real time — displaying thumbnails, specs, and warning if a card is already **Owned**, **✉ Incoming (In the Mail)**, or on your **☆ Want List**.
- **"Not a Dupe!" Workflow**: When a card looks like a duplicate on paper (e.g. different patch, different auto variation, foil tint, or condition), click **Not a Dupe!** with a quick reason pill (`Diff. Patch`, `Diff. Sig`, `Diff. Variant / Foil`, `Check Later`) to keep it permanently separate with a `≠` badge.
- **Bulk Paste Stack**: Paste multi-line shorthand lists (`462 Connor Zary CGY Cyan Plate 1/1 PC`, `QT-1 Zary / Kadri / Huberdeau / Weegar CGY TAG 180pt 3/5`) with live merge preview.

### Hockey-Specific Physical Details & Auto-Sleeving
- **Multi-Player & Booklet Cards**: Type `Player A / Player B / Player C / Player D` — RinkBox auto-detects `Dual`, `Triple`, `Quad`, or `Multi` and links the card to *every* featured player's PC!
- **Card Stock, Surface Finish & Printing Plates**: Track base material (`Standard`, `Chrome`, `Acetate`, `Canvas`, `Soft / Vintage`, `Relic / Patch`, `Printing Plate`) separately from surface finish (`Holo / Rainbow Foil`, `Refractor / Prizm`, `Gold Foil`, `Glitter`, etc.) plus CMYK 1/1 Printing Plates.
- **True-Scale On-Screen `pt` Thickness Visualizer**: Hold your card edge up to your laptop screen (`15.3"` 1080p default, custom diagonal, or `2.5"` physical card calibrator) to measure `20pt` through `360pt`.
- **Two-Layer Composable Protection & Auto-Rules**: Separate **Sleeve** (`Inner Sleeve`, `Outer Sleeve`, `Thick Sleeve`) and **Case / Holder** (`Toploader`, `Mag-Touch`, `Semi-Rigid`, `Graded Slab`). Set ordered top-to-bottom rules (e.g. *Connor Zary PC → Mag-Touch*, *Chrome / Allure / 55pt+ → Outer Sleeve*, *Standard → Inner Sleeve*) and track missing supplies in the **Protection Shopping List**.
- **Nested Set Families**: Automatically groups sub-sets under parent product lines — **Upper Deck Series** (S1 / S2 / Extended), **O-Pee-Chee** (Normal / Platinum / Premier / Glossy), **SP** (SP / SP Authentic / SP Game Used / SPx), **Upper Deck Ice / Exquisite**, and **Tim Hortons** — with manual checklist **End #** ranges and **Compare Over Years**.

### Collecting, Organizing & Trading
- **Status Tracker & Audit Trail**: Track `Owned`, `Incoming (In the Mail)`, and `Want List` cards with 1-click **Arrived! → Owned** and automatic **Last Touched** move/change history.
- **PC & Rainbow Checklist Builder**: Pin PC players, track CMYK 1/1 plates, and build parallel rainbow checklists (`OPC Platinum`, `UD Series`, `Allure`, `SP Authentic`, `Artifacts`, or custom) with live completion progress.
- **Visual Binder Page Map (`3×3` / `2×2`) & Printable Box Labels**: Drag-and-drop cards into exact binder pages and slots (`R2·C3`), add wanted placeholders, and print cut-out physical divider labels with box codes.
- **Trade / Sale Session Builder**: Bundle dupes into named trade lots, copy formatted Reddit/Discord/FB posts, download a **Photo Collage PNG** (generated locally on Canvas), and complete trades with atomic quantity deduction.
- **Views & Visual Tools**: Switch between **Table**, **Gallery**, and **Showcase** (horizontal filmstrip with bottom info dock), compare any 2 cards in **Spot the Difference**, snap/rotate/auto-crop photos in **Quick-Snap**, and explore **Collection Wrapped Stats & Binder Roulette**.
- **Condition Flaws, Grading Prep & Optional Finance Mode**: Track surface flaws, flag grading candidates (`PSA`, `BGS`, `TAG`, `KSA`, `SGC`, `CGC`), and optionally enable **Finance Mode** (`Paid $`, `Source`, Net P/L) in Themes & Options.
- **Guarded Field Values Manager**: Add custom Card Types, Materials, Finishes, Patch Types, Signature Variations, Sleeves, or Cases — with `409` delete protection against orphan data and atomic Rename/Merge.
- **Smart Folders, Keep Best Copy & Box Capacity Tracker**: Save custom filter combos as 1-click Smart Folders, split out 1 PC Keeper copy while flagging extra dupes For Trade, and monitor `pt`-weighted box capacity (`400`/`800`/`3200`-ct).
- **Box Break / Rip Session Logger & Master Checklist Importer**: Log hobby box / blaster rip sessions with hit recaps, and paste raw Beckett/TCDB/Cardboard Connection checklists to track Owned vs Missing across sets.
- **Rolling Auto-Backups (`data/backups/`)**: Create rolling JSON snapshots (automatically keeping the latest 5) with 1-click restore.
- **Tactile 3D Holographic Foil Tilt**: Subtle pointer-reactive 3D foil tilt on Holo/Refractor/Chrome cards in Gallery & Showcase (automatically disabled when `prefers-reduced-motion` is enabled).
- **Special Serial # Detector & Value Sparklines**: Automatically badges `1/1`, **Bookends** (`01/99`, `99/99`), and **Jersey # Matches** (e.g. `47/99` for `#47`), plus manual value check-in sparklines inside Edit Card.
- **Memory & Card Show Suite**: **Card Show Offline Pocket Export** (single-file mobile HTML with offline checkboxes), **Sorting Tray Triage Queue**, **Rapid "Do I Have This?" Checker**, and **Partner Want-List Trade Matcher**.
- **Curated Showcases & AI Suite**: **Grail Display Shelf** (Wood / Velvet / Arena Ice / Acrylic + PNG wallpaper export), **My Card Roster** hockey rink lineup builder, **PC Career Museum Timeline**, **Color-Sorted Rainbow Gallery**, **Offline "Ask My Collection" Natural Search**, and opt-in **Gemini 4 Multi-Card Flat-Lay Batch Scanner**.

### Style Systems & Token Forge Compatibility
- **5 Whole Style Systems** (independent of color palette): *Rink Ledger*, *90s Card Shop*, *Arena Glass*, *Vintage Binder*, and *Pro Grader*, each with optional signature layout quirks (retro corner stickers, 3-ring binder holes, slab headers, foil sheen).
- **7 Built-In Palettes + Direct Color Editor**: Light/Dark/System support + live color pickers + standalone color or full-theme export/import.
- **Bidirectional Token Forge Support**: Import Token Forge `.json` or `tokens.css` (OKLCH, Hex, fonts, radii, shadows, and auto-inferred Style System) or export your RinkBox theme back to Token Forge JSON.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+K` / `Cmd+K` | Open Command Palette (jump to any player, set, box, binder, or tool) |
| `N` | Jump to Quick Stack Entry (Card #) |
| `/` | Jump to Inventory Search |
| `R` | Spin **Binder Roulette** (random owned card spotlight) |
| `←` / `→` | Navigate cards in Showcase (Horizontal Filmstrip) view |
| `Esc` | Close active dialog or Command Palette |

---

## Privacy & Local Data

All personal collection data is stored strictly inside `data/` (which is listed in `.gitignore`):
- `data/rinkbox.db` — SQLite database (cards, settings, audit history, trade sessions)
- `data/photos/` — Local front/back card photos

Use **Tools & Settings → Themes, Style Systems & Backup** anytime to export full CSV, Dupes CSV, or complete JSON backups (including your rules, rainbows, and binders).

---

## Documentation

- **[User Guide](docs/USER_GUIDE.md)** — Walkthrough of every tab, workflow, auto-sleeving rule, binder mapping, trade collage, and Token Forge theming.
- **[Architecture & API Reference](docs/ARCHITECTURE.md)** — Zero-dependency stack, SQLite schema, REST API endpoints, and project file map.
