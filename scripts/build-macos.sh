#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=env.sh
source "$SCRIPT_DIR/env.sh"

PREBUILT_WEB=""
CREATE_DMG=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --prebuilt)
      PREBUILT_WEB="$2"
      shift 2
      ;;
    --dmg)
      CREATE_DMG=1
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

DIST_DIR="$QM_ROOT/dist"
APP_BUNDLE="$DIST_DIR/Questmark.app"
STAGE_DIR="/tmp/qm-macos-build"
ICONSET_DIR="$STAGE_DIR/AppIcon.iconset"

mkdir -p "$DIST_DIR" "$STAGE_DIR"
rm -rf "$APP_BUNDLE" "$ICONSET_DIR"

# Select a Swift-compatible macOS SDK (critical: MacOSX27.0.sdk breaks swiftc 6.3.3)
SDK_PATH=""
for cand in \
  "$MACOS_SDK" \
  "/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk" \
  "/Library/Developer/CommandLineTools/SDKs/MacOSX.sdk" \
  /Library/Developer/CommandLineTools/SDKs/MacOSX*.sdk; do
  if [[ -n "$cand" && -d "$cand" ]]; then
    if printf 'import Foundation\n' | swiftc -sdk "$cand" -target arm64-apple-macosx14.0 -typecheck - >/dev/null 2>&1; then
      SDK_PATH="$cand"
      break
    fi
  fi
done

if [[ -z "$SDK_PATH" ]]; then
  echo "ERROR: No compatible macOS SDK found for swiftc." >&2
  exit 1
fi
echo "==> Using macOS SDK: $SDK_PATH"

if [[ -n "$PREBUILT_WEB" ]]; then
  if [[ ! -f "$PREBUILT_WEB/index.html" ]]; then
    echo "ERROR: Prebuilt web directory missing index.html: $PREBUILT_WEB" >&2
    exit 1
  fi
  WEB_OUT="$PREBUILT_WEB"
  echo "==> Using prebuilt web bundle: $WEB_OUT"
else
  echo "==> Building Questmark web bundle..."
  (
    cd "$QM_ROOT/web"
    pnpm install --frozen-lockfile
    pnpm build
  )
  WEB_OUT="$QM_ROOT/web/dist"
fi

APP_VERSION="$(node -e "const p=require('$QM_ROOT/web/package.json'); console.log(p.version || '1.0.0');")"

echo "==> Generating macOS AppIcon.icns..."
python3 "$QM_ROOT/scripts/generate-icons.py" --root "$QM_ROOT" --macos-only --macos-iconset "$ICONSET_DIR"
iconutil -c icns "$ICONSET_DIR" -o "$STAGE_DIR/AppIcon.icns"

echo "==> Assembling Questmark.app bundle..."
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"
cp "$STAGE_DIR/AppIcon.icns" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
cp -R "$WEB_OUT" "$APP_BUNDLE/Contents/Resources/www"
sed "s/__VERSION__/$APP_VERSION/g" "$QM_ROOT/macos/Info.plist.template" > "$APP_BUNDLE/Contents/Info.plist"

echo "==> Compiling Swift WKWebView shell..."
swiftc -O \
  -sdk "$SDK_PATH" \
  -target arm64-apple-macosx14.0 \
  -parse-as-library \
  "$QM_ROOT/macos/LocalServer.swift" \
  "$QM_ROOT/macos/Bridge.swift" \
  "$QM_ROOT/macos/QuestmarkApp.swift" \
  -o "$APP_BUNDLE/Contents/MacOS/Questmark" \
  -framework Cocoa \
  -framework WebKit \
  -framework Network

echo "==> Ad-hoc code signing & verifying Questmark.app..."
codesign --force --deep --sign - "$APP_BUNDLE"
codesign --verify --deep --strict --verbose=2 "$APP_BUNDLE"

if [[ "$CREATE_DMG" -eq 1 ]]; then
  DMG_PATH="$DIST_DIR/Questmark.dmg"
  DMG_STAGE="$STAGE_DIR/dmg"
  rm -rf "$DMG_STAGE" "$DMG_PATH"
  mkdir -p "$DMG_STAGE"
  cp -R "$APP_BUNDLE" "$DMG_STAGE/Questmark.app"
  ln -s /Applications "$DMG_STAGE/Applications"
  hdiutil create -volname "Questmark" -srcfolder "$DMG_STAGE" -ov -format UDZO "$DMG_PATH"
  echo "  DMG: $DMG_PATH ($(du -h "$DMG_PATH" | awk '{print $1}'))"
fi

echo "==> macOS build succeeded: $APP_BUNDLE ($(du -sh "$APP_BUNDLE" | awk '{print $1}'))"
