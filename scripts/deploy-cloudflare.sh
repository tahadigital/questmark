#!/usr/bin/env bash
set -euo pipefail

# Builds the full Questmark v3.0 Cloudflare Pages bundle into `dist/cloudflare-site/`:
#   - `/`           Liquid Glass showcase + interactive previews + direct download links
#   - `/topluluk`   Live account-free Beta Community (D1 + KV)
#   - `/privacy.html` Bilingual TR/EN Privacy Policy
#   - `/app/`       Full playable Questmark v3.0.0 offline-first PWA (`web/dist`)
#   - `/downloads/` Direct Android APK (`Questmark-Android.apk`), macOS DMG (`Questmark-macOS.dmg`), and `SHA256SUMS.txt`
#   - `_worker.js`  Self-contained ESM Pages Worker with D1 (`DB`), KV (`FILES`), and Pages `ASSETS`
#
# Usage:
#   bash scripts/deploy-cloudflare.sh                # Stage dist/cloudflare-site/ (deploy if wrangler is logged in)
#   bash scripts/deploy-cloudflare.sh --rebuild-web  # Also rebuild web/dist before staging
#   bash scripts/deploy-cloudflare.sh --deploy       # Stage + force deploy via wrangler (or pnpm dlx wrangler)
#   bash scripts/deploy-cloudflare.sh --stage-only   # Stage only, do not attempt remote deploy

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT_DIR/scripts/env.sh"

REBUILD_WEB=0
FORCE_DEPLOY=0
STAGE_ONLY=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --rebuild-web)
      REBUILD_WEB=1
      shift
      ;;
    --deploy)
      FORCE_DEPLOY=1
      shift
      ;;
    --stage-only)
      STAGE_ONLY=1
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

SITE_DIR="$ROOT_DIR/dist/cloudflare-site"
WEB_DIST="$ROOT_DIR/web/dist"
APK_PATH="$ROOT_DIR/dist/Questmark-Android.apk"
DMG_PATH="$ROOT_DIR/dist/Questmark-macOS.dmg"

if [[ "$REBUILD_WEB" -eq 1 ]] || [[ ! -f "$WEB_DIST/index.html" ]]; then
  echo "==> Building Questmark v3.0 web PWA bundle..."
  (cd "$ROOT_DIR/web" && pnpm build)
fi

echo "==> Building ESM worker bundles (cloudflare/worker.js & worker-slim.js)..."
node "$ROOT_DIR/cloudflare/build-worker.mjs"
node --check "$ROOT_DIR/cloudflare/worker.js"
node --check "$ROOT_DIR/cloudflare/worker-slim.js"

echo "==> Staging full Cloudflare Pages site into $SITE_DIR ..."
rm -rf "$SITE_DIR"
mkdir -p "$SITE_DIR/app" "$SITE_DIR/downloads"

# 1. Landing site & Beta Community static pages
cp -R "$ROOT_DIR/publish/landing/." "$SITE_DIR/"

# 2. Full playable Questmark v3.0 PWA at /app/
cp -R "$WEB_DIST/." "$SITE_DIR/app/"

# 3. Direct Android APK & macOS DMG downloads + SHA256SUMS.txt
DOWNLOAD_FILES=()
if [[ -f "$APK_PATH" ]]; then
  cp "$APK_PATH" "$SITE_DIR/downloads/Questmark-Android.apk"
  DOWNLOAD_FILES+=("Questmark-Android.apk")
else
  echo "WARN: $APK_PATH not found — run scripts/build-android.sh to include APK download." >&2
fi

if [[ -f "$DMG_PATH" ]]; then
  cp "$DMG_PATH" "$SITE_DIR/downloads/Questmark-macOS.dmg"
  DOWNLOAD_FILES+=("Questmark-macOS.dmg")
else
  echo "WARN: $DMG_PATH not found — run scripts/build-macos.sh && scripts/build-macos-dmg.sh to include DMG download." >&2
fi

if [[ ${#DOWNLOAD_FILES[@]} -gt 0 ]]; then
  (
    cd "$SITE_DIR/downloads"
    if command -v sha256sum >/dev/null 2>&1; then
      sha256sum "${DOWNLOAD_FILES[@]}" > SHA256SUMS.txt
    else
      shasum -a 256 "${DOWNLOAD_FILES[@]}" > SHA256SUMS.txt
    fi
  )
fi

# 4. Cloudflare Pages _worker.js
cp "$ROOT_DIR/cloudflare/worker.js" "$SITE_DIR/_worker.js"

echo "==> Staged Cloudflare Pages output:"
du -sh "$SITE_DIR" "$SITE_DIR/app" "$SITE_DIR/downloads"
ls -lh "$SITE_DIR" "$SITE_DIR/downloads"

if [[ "$STAGE_ONLY" -eq 1 ]]; then
  echo "==> Stage-only complete: $SITE_DIR"
  exit 0
fi

# Resolve wrangler runner (global wrangler or pnpm dlx wrangler)
WRANGLER_CMD=()
if command -v wrangler >/dev/null 2>&1; then
  WRANGLER_CMD=(wrangler)
elif [[ "$FORCE_DEPLOY" -eq 1 ]]; then
  WRANGLER_CMD=(pnpm dlx wrangler@latest)
fi

if [[ ${#WRANGLER_CMD[@]} -gt 0 ]]; then
  echo "==> Checking Cloudflare authentication via ${WRANGLER_CMD[*]} whoami ..."
  if ! "${WRANGLER_CMD[@]}" whoami >/dev/null 2>&1; then
    echo "ERROR: Cloudflare hesabına giriş yapılmamış." >&2
    echo "Lütfen önce şu komutu çalıştırın:" >&2
    echo "  source scripts/env.sh && pnpm dlx wrangler@latest login" >&2
    echo "Ardından tekrar yayınlayın:" >&2
    echo "  bash scripts/deploy-cloudflare.sh --deploy" >&2
    exit 1
  fi

  echo "==> Applying D1 schema (questmark-community)..."
  "${WRANGLER_CMD[@]}" d1 execute questmark-community --remote --file="$ROOT_DIR/cloudflare/schema.sql"

  echo "==> Deploying full site (/app/ + /downloads/ + /topluluk) to https://questmark.pages.dev ..."
  (
    cd "$ROOT_DIR"
    "${WRANGLER_CMD[@]}" pages deploy "$SITE_DIR" --project-name=questmark --branch=main
  )
  echo "==> Done! Live at:"
  echo "    - Ana Sayfa   : https://questmark.pages.dev/"
  echo "    - Web App PWA : https://questmark.pages.dev/app/"
  echo "    - Topluluk    : https://questmark.pages.dev/topluluk"
  echo "    - Android APK : https://questmark.pages.dev/downloads/Questmark-Android.apk"
  echo "    - macOS DMG   : https://questmark.pages.dev/downloads/Questmark-macOS.dmg"
else
  echo ""
  echo "==> Full Pages bundle staged cleanly at $SITE_DIR"
  echo "    To publish live to https://questmark.pages.dev (1-time Cloudflare login + deploy):"
  echo "      source scripts/env.sh && pnpm dlx wrangler@latest login"
  echo "      bash scripts/deploy-cloudflare.sh --deploy"
fi
