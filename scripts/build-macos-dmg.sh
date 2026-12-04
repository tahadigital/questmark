#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=env.sh
source "$SCRIPT_DIR/env.sh"

DIST_DIR="$QM_ROOT/dist"
APP_BUNDLE="$DIST_DIR/Questmark.app"
DMG_PATH="$DIST_DIR/Questmark-macOS.dmg"
STAGE_DIR="/tmp/qm-macos-dmg-stage"
BUILD_APP=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --build)
      BUILD_APP=1
      shift
      ;;
    --app)
      APP_BUNDLE="$2"
      shift 2
      ;;
    --out)
      DMG_PATH="$2"
      shift 2
      ;;
    -h|--help)
      cat <<EOF
Usage: $(basename "$0") [--build] [--app <Questmark.app>] [--out <Questmark-macOS.dmg>]

Packages dist/Questmark.app alongside an /Applications symlink into a compressed
UDZO disk image at dist/Questmark-macOS.dmg and verifies it with hdiutil verify.
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ "$BUILD_APP" -eq 1 ]]; then
  "$SCRIPT_DIR/build-macos.sh"
fi

if [[ ! -d "$APP_BUNDLE" ]]; then
  echo "ERROR: Questmark.app not found at $APP_BUNDLE. Run ./scripts/build-macos.sh first (or pass --build)." >&2
  exit 1
fi

echo "==> Verifying Questmark.app signature before packaging DMG..."
codesign --verify --deep --strict "$APP_BUNDLE"

mkdir -p "$(dirname "$DMG_PATH")"
rm -rf "$STAGE_DIR" "$DMG_PATH"
mkdir -p "$STAGE_DIR"

echo "==> Staging Questmark.app + /Applications symlink..."
cp -R "$APP_BUNDLE" "$STAGE_DIR/Questmark.app"
ln -s /Applications "$STAGE_DIR/Applications"

echo "==> Creating compressed DMG at $DMG_PATH..."
DMG_CREATED=0
for attempt in 1 2 3; do
  rm -f "$DMG_PATH"
  if hdiutil create \
    -volname "Questmark" \
    -srcfolder "$STAGE_DIR" \
    -ov \
    -format UDZO \
    -imagekey zlib-level=9 \
    "$DMG_PATH"; then
    DMG_CREATED=1
    break
  fi
  echo "WARN: hdiutil create attempt $attempt failed (transient Resource busy on macOS VM?); retrying in 3s..." >&2
  sleep 3
done
if [[ "$DMG_CREATED" -ne 1 ]]; then
  echo "ERROR: hdiutil create failed after 3 attempts." >&2
  exit 1
fi

rm -rf "$STAGE_DIR"

echo "==> Verifying DMG integrity via hdiutil verify..."
hdiutil verify "$DMG_PATH"

echo "==> macOS DMG ready: $DMG_PATH ($(du -h "$DMG_PATH" | awk '{print $1}'))"
