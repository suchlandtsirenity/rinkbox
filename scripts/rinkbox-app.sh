#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-3480}"
URL="http://${HOST}:${PORT}"
HEALTH_URL="${URL}/api/health"
LOG_FILE="/tmp/rinkbox.log"

is_healthy() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 1 "$HEALTH_URL" >/dev/null 2>&1
    return $?
  fi
  node -e "fetch('${HEALTH_URL}').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" >/dev/null 2>&1
}

if ! is_healthy; then
  echo "[$(date -Iseconds)] Starting RinkBox server on ${URL}..." >> "$LOG_FILE"
  (
    cd "$APP_DIR"
    nohup env HOST="$HOST" PORT="$PORT" node --experimental-sqlite "$APP_DIR/src/server.js" >> "$LOG_FILE" 2>&1 &
  )

  for _ in $(seq 1 30); do
    if is_healthy; then
      break
    fi
    sleep 0.2
  done
fi

if ! is_healthy; then
  echo "RinkBox failed to become healthy at ${HEALTH_URL}. Check ${LOG_FILE}." >&2
  exit 1
fi

for browser in chromium chromium-browser google-chrome google-chrome-stable brave-browser microsoft-edge microsoft-edge-stable; do
  if command -v "$browser" >/dev/null 2>&1; then
    nohup "$browser" --app="$URL" --class=rinkbox >/dev/null 2>&1 &
    exit 0
  fi
done

if command -v xdg-open >/dev/null 2>&1; then
  nohup xdg-open "$URL" >/dev/null 2>&1 &
  exit 0
fi

echo "RinkBox is running at ${URL}"
