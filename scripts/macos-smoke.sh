#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=env.sh
source "$SCRIPT_DIR/env.sh"

APP_BUNDLE="$QM_ROOT/dist/Questmark.app"
APP_BIN="$APP_BUNDLE/Contents/MacOS/Questmark"
SMOKE_JSON="$QM_ROOT/dist/smoke-macos.json"
PERSIST_JSON="$QM_ROOT/dist/smoke-macos-persist.json"
SHOT_PATH="$QM_ROOT/dist/shots/macos-home.png"

if [[ ! -x "$APP_BIN" ]]; then
  echo "ERROR: Questmark.app not built at $APP_BUNDLE. Run scripts/build-macos.sh first." >&2
  exit 1
fi

echo "==> Verifying codesign..."
codesign --verify --deep --strict "$APP_BUNDLE"

rm -f "$SMOKE_JSON" "$PERSIST_JSON" "$SHOT_PATH"
mkdir -p "$(dirname "$SHOT_PATH")"

run_with_timeout() {
  local timeout_sec="$1"
  shift
  "$@" &
  local pid=$!
  local elapsed=0
  while kill -0 "$pid" 2>/dev/null; do
    if [[ "$elapsed" -ge "$timeout_sec" ]]; then
      kill -9 "$pid" 2>/dev/null || true
      echo "ERROR: Command timed out after ${timeout_sec}s: $*" >&2
      return 1
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done
  wait "$pid"
}

echo "==> Running macOS UI smoke check (--smoke)..."
QM_ROOT="$QM_ROOT" run_with_timeout 25 "$APP_BIN" --smoke --smoke-out "$SMOKE_JSON" --smoke-shot "$SHOT_PATH"

if [[ ! -f "$SMOKE_JSON" ]]; then
  echo "ERROR: Smoke output JSON not created at $SMOKE_JSON" >&2
  exit 1
fi

node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('$SMOKE_JSON', 'utf8'));
console.log('Smoke JSON:', JSON.stringify(data));
if (!data.ok) process.exit(1);
if (!(data.rootChildren > 0)) process.exit(1);
if (!data.hasNativeBridge) process.exit(1);
"

SHOT_SIZE="$(wc -c < "$SHOT_PATH" | tr -d ' ')"
if [[ "$SHOT_SIZE" -lt 5000 ]]; then
  echo "ERROR: macOS screenshot looks empty ($SHOT_SIZE bytes)" >&2
  exit 1
fi

echo "==> Running relaunch IndexedDB persistence check (--smoke-seed x2)..."
QM_ROOT="$QM_ROOT" run_with_timeout 20 "$APP_BIN" --smoke-seed --smoke-out "$PERSIST_JSON"
COUNT1="$(node -e "console.log(JSON.parse(require('fs').readFileSync('$PERSIST_JSON','utf8')).count || 0)")"
QM_ROOT="$QM_ROOT" run_with_timeout 20 "$APP_BIN" --smoke-seed --smoke-out "$PERSIST_JSON"
COUNT2="$(node -e "console.log(JSON.parse(require('fs').readFileSync('$PERSIST_JSON','utf8')).count || 0)")"

echo "  IndexedDB persistence counter: launch1=$COUNT1 -> launch2=$COUNT2"
if [[ "$COUNT2" -le "$COUNT1" ]]; then
  echo "ERROR: IndexedDB state did not persist across macOS relaunches!" >&2
  exit 1
fi

echo "==> macOS smoke test PASSED (screenshot=${SHOT_SIZE}B, IndexedDB persisted across launches)."
