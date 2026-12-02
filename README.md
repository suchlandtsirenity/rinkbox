# RinkBox — Hockey Card Inventory

A fast, zero-dependency, local-first web app for taking inventory of large hockey card collections and managing duplicates.

## Highlights

- **Quick Stack Entry**: Keeps Season, Brand/Set, Box/Binder, and Condition sticky while you log a stack of cards.
- **Live Duplicate Radar**: Detects cards you already own as you type a card `#` or player name. Hit `Enter` to instantly increment `+1` instead of creating duplicate rows.
- **Dupes & Trade Pile**: Automatically separates extra copies (`qty - 1`) and `For Trade` cards, with one-click **Copy Trade List** (formatted by set for Reddit/Discord/FB) and **Dupes CSV** export.
- **Sets & Number Checklists**: Visual grid per set showing owned cards, duplicates (`×N`), and missing gaps — click owned tiles for `+1` or missing tiles to log them immediately.
- **Bulk Paste & CSV/JSON Backup**: Paste messy lists (`201 Connor Bedard CHI YG x2`), preview which lines merge as dupes, or import/export CSV & JSON backups.
- **Local SQLite Storage**: Uses Node 22's built-in `node:sqlite` (`data/rinkbox.db`) with zero npm dependencies.

## Quick Start

Requires Node.js >= 22.5.

```bash
git clone https://github.com/suchlandtsirenity/rinkbox.git
cd rinkbox
npm start
```

Then open [http://127.0.0.1:3480](http://127.0.0.1:3480).

### Run Tests

```bash
npm test
```
