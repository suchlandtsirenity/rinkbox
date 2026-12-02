# RinkBox User Guide

Welcome to **RinkBox**! This guide walks through every workflow so you can keep your interface calm while unlocking deeper tools whenever you need them.

---

## 1. Calm / Simple UI vs. Full Studio UI

RinkBox opens in **Simple UI** mode by default so the screen stays focused:
- **Top Header** has just 3 controls:
  - **`⌘K Jump`** (`Ctrl+K`): Instant search across every player, set, box, binder, and tool.
  - **`Simple UI` / `Full UI`**: Toggles between the streamlined view and full studio controls.
  - **`Tools & Settings ▾`**: Clean grouped menu housing all dialogs (`Stats & Roulette`, `Compare 2`, `Quick-Snap`, `Bulk Paste`, `pt Gauge`, `Defaults & Rules`, `Field Values`, and `Themes & Backup`).
- In **Simple UI**, Quick Stack Entry shows the fast essential fields and tucks stock, thickness, sleeves, tags, and mail fields inside **"More card details..."**. The filter bar shows Search + 5 essential pills (`All`, `Dupes`, `PC`, `♥ Favourites`, `✉ Incoming`) with a **`Filters ▾`** button for extra pills and dropdowns.
- Toggle **Full UI** anytime (or adjust individual columns, Style System quirks, and Finance Mode inside **Themes & Backup**).

---

## 2. Logging Cards & Handling Duplicates

### Quick Stack Entry
1. Set your **Season**, **Brand / Set**, **Subset**, and **Box / Binder** once. Leave **"Keep set, stock & box sticky"** checked so they stay locked while you enter a whole stack.
2. When you enter a set from a product line (like `O-Pee-Chee`, `SP`, or `Upper Deck Series 1`), a **Sibling Set Strip** appears so you can switch between `Normal ↔ Platinum` or `Series 1 ↔ Series 2 ↔ Extended` in one click.
3. For **multi-player cards** (e.g. a Quad Tag), separate names with `/` or `,`:
   `Connor Zary / Nazem Kadri / Jonathan Huberdeau / MacKenzie Weegar`
   RinkBox automatically tags it as `Quad` and links it to every player's PC!
4. Press **Enter** to save. An Undo toast appears for every add or quantity change.

### Duplicate Radar & "Not a Dupe!"
As you type a Card # or Player, **Duplicate Radar** shows existing matches right below the form with their photo thumbnail, box, stock, `pt`, patch, sig, and status (`Owned`, `✉ INCOMING`, or `☆ WANT`):
- **It IS a dupe**: Click **`+1 Dupe`** (or press Enter) to increment quantity.
- **It is NOT a dupe**: Click **`Not a Dupe!`**, pick a quick pill (`Diff. Variant / Foil`, `Diff. Patch`, `Diff. Sig`, `Diff. Condition`, `Photo / SP`, `Check Later`) or write your own note, and click **`Add as Separate Card`**. RinkBox assigns a unique `split_group` so it never merges into the other row and displays a `≠` badge so future-you remembers why both exist.

### Bulk Paste Stack
Open **Tools & Settings → Bulk Paste Stack** to paste one card per line:
```text
462 Connor Zary CGY YG x2
118 Connor Zary CGY Chrome 55pt PC
462 Connor Zary CGY Cyan Plate 1/1 PC
QT-1 Connor Zary / Nazem Kadri / Jonathan Huberdeau / MacKenzie Weegar CGY TAG 180pt 3/5 PC
```
Click **Preview Matches** to see which lines will create new rows vs. merge into existing dupes before importing.

---

## 3. Protection Rules, Thickness (`pt`) Gauge & Supplies

### Composable Two-Layer Protection
Every card tracks **Sleeve** (inner layer) and **Case / Holder** (outer layer) independently — e.g., `Outer Sleeve + Mag-Touch` or `Inner Sleeve + Toploader`.

### Base Defaults & Ordered Auto-Rules
Open **Tools & Settings → Base Defaults & Auto-Sleeve Rules**:
- Set fallback defaults (condition, stock, `pt`, sleeve, case, box).
- Add ordered **Auto-Protection Rules** (first matching rule wins for Sleeve and/or Case). Example setup:
  1. `Connor Zary` + `PC` → Case: `Mag-Touch`
  2. `Chrome` / `Allure` or `55pt+` → Sleeve: `Outer Sleeve`
  3. Fallback → Sleeve: `Inner Sleeve`, Case: `None`
- Click **Flag Mismatches as Needs Case** to populate your **Protection Shopping List** without overwriting what cards are currently sitting in.

### On-Screen True-Scale `pt` Gauge
Open **Tools & Settings → pt Thickness Gauge Visualizer** (or click **Gauge** next to any Thickness dropdown). It defaults to a `15.3"` 1080p screen and includes a physical `2.5"` card width calibrator so you can hold a card edge directly up to the screen and click the exact `pt` size (`20pt`–`360pt`).

---

## 4. Mail Tracker, Want List, Audit Trail & Grading Prep

- **Status (`Owned` / `Incoming` / `Want`)**: Log incoming eBay/COMC cards as `Incoming` with a mail note so Duplicate Radar warns you before buying a second copy. When it arrives, click **`Arrived!`** on the card row to flip it to `Owned`.
- **Audit Trail ("Last Touched")**: Open any card's **Edit Card** dialog and expand **Audit Trail** to see a timestamped log of status flips, box moves, protection swaps, binder placements, and quantity changes.
- **Surface Flaws & Grade Prep**: Inside **Edit Card**, check any flaws (`Soft corner`, `Print line`, `Roller mark`, `Chrome curl`, `Off-center`, `Chipped edge`, `Surface scratch`, `Dimple`) and toggle **`⬡ Grade?`** with your target service (`PSA`, `BGS`, `TAG`, `KSA`, `SGC`, `CGC`). Filter all candidates via the **⬡ Grade Prep** pill.
- **Finance Mode (Optional)**: Hidden by default. Turn on **Finance Mode** in **Themes & Backup** to show `Paid $`, `Acquired From` (`Hobby Box`, `eBay`, `COMC`, `LCS`, `Trade`, etc.), and Net P/L inside **Collection Wrapped**.

---

## 5. Sets, PCs, Rainbows, Binders & Trades

- **Sets & Checklists**: Switch between **Number Tiles** and **Gallery Set View** (with blank missing card frames), set a manual **End #** for sets where you haven't logged the final card yet, and click **Compare Over Years** to view the same set design across seasons.
- **PC & Supplies + Rainbow Builder**: Pin PC players to view all singles, multi-player cards, and a 4-slot **CMYK Printing Plate** shelf. Below that, create **Rainbow Checklists** using presets (`OPC Platinum`, `UD Series`, `Allure`, `SP Authentic`, `Artifacts`) or custom parallels — RinkBox automatically highlights `Owned`, `Incoming`, `Want`, and `Missing` slots.
- **Binders & Boxes**:
  - **Binder Page Map**: Create `3×3` (9-pocket) or `2×2` (4-pocket) binders, drag cards (or click Pick → pocket) to place or swap cards into exact pages & slots, and drop blank placeholders for cards you're hunting.
  - **Box / Shelf Labels**: View auto-generated box codes (`RB-BOX-A`) and click **Print Box Labels** for clean cut-out physical divider tabs.
- **Dupes & Trade → Trade / Sale Session Builder**: Bundle dupes into named trade lots, copy formatted Reddit/Discord/FB text, download a local **Photo Collage PNG**, and click **Complete Trade (−Qty)** to deduct all quantities atomically.

---

## 6. Visual Tools: Inspector, Quick-Snap, Stats & Roulette

- **Spot the Difference (Compare 2)**: Pick any two cards to compare front/back photos with `1.75×` zoom and an auto-highlighted spec diff table.
- **Quick-Snap Camera & Crop**: Snap or pick photos (great on phone LAN mode), rotate `±90°`, auto-crop to `2.5×3.5"` card ratio, and save straight to `data/photos/` with automatic `Front → Back → Next Card` advance.
- **Collection Wrapped & Binder Roulette** (`R`): View Top 10 Players, NHL Team bars, Stock/Material & `pt` charts, Evil Chrome/Allure counter, Most Duped Hall of Shame, and spin a random card filtered by vibe (`♥ Fav`, `✦ Sentimental`, `★ PC`, `Hits`, `~ Blah`).

---

## 7. Themes, Style Systems, Field Values & Token Forge

- **Style Systems**: Mix any of the 5 structural layouts (*Rink Ledger*, *90s Card Shop*, *Arena Glass*, *Vintage Binder*, *Pro Grader*) with any of the 7 color palettes or custom colors.
- **Token Forge Integration**: Import Token Forge `.json` or `tokens.css` (file upload or paste box) — RinkBox applies colors (Hex & OKLCH), fonts, radii, shadows, and infers the matching Style System. Click **Export Token Forge JSON** to bring your RinkBox theme back into Token Forge.
- **Field Values Manager**: Add custom options to Card Types, Materials, Finishes, Patch Types, Sig Variations, Sleeves, and Cases. Values in use by any card or rule are protected from deletion (`409`) — use **Rename / Merge** to safely migrate existing cards without orphan data.
