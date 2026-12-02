#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
LAUNCHER="$APP_DIR/scripts/rinkbox-app.sh"
ICON="$APP_DIR/public/icon.svg"
DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
DESKTOP_FILE="$DESKTOP_DIR/rinkbox.desktop"

chmod +x "$LAUNCHER"
mkdir -p "$DESKTOP_DIR"

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=RinkBox
GenericName=Hockey Card Inventory
Comment=Local-first Hockey Card Inventory Studio
Exec="${LAUNCHER}"
Icon=${ICON}
Terminal=false
Categories=Utility;Hobby;
StartupNotify=true
StartupWMClass=rinkbox
EOF

chmod 644 "$DESKTOP_FILE"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
fi

echo "Installed RinkBox desktop launcher at: $DESKTOP_FILE"
