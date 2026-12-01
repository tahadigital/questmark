#!/usr/bin/env bash
set -euo pipefail

# Packages landing site + Privacy Policy + live Web/PWA (/app/) + APK + macOS DMG
# and deploys them to Cloudflare Workers Static Assets (https://questmark.mavie.workers.dev)
# using Cloudflare's official `cf` CLI.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT_DIR/scripts/env.sh"

SITE_DIR="$ROOT_DIR/dist/cloudflare-site"
rm -rf "$SITE_DIR"
mkdir -p "$SITE_DIR/app"

echo "==> Staging Questmark Cloudflare static bundle into $SITE_DIR ..."
cp -R "$ROOT_DIR/publish/landing/." "$SITE_DIR/"

if [ ! -d "$ROOT_DIR/web/dist" ]; then
  echo "==> Building web bundle..."
  (cd "$ROOT_DIR/web" && pnpm build)
fi
cp -R "$ROOT_DIR/web/dist/." "$SITE_DIR/app/"

if [ -f "$ROOT_DIR/dist/Questmark-Android.apk" ]; then
  cp "$ROOT_DIR/dist/Questmark-Android.apk" "$SITE_DIR/Questmark-Android.apk"
fi
if [ -f "$ROOT_DIR/dist/Questmark-macOS.dmg" ]; then
  cp "$ROOT_DIR/dist/Questmark-macOS.dmg" "$SITE_DIR/Questmark.dmg"
fi

echo "==> Staged contents:"
ls -lh "$SITE_DIR"

CF_BIN="$(command -v cf || true)"
run_cf() {
  if [ -n "$CF_BIN" ]; then
    "$CF_BIN" "$@"
  else
    (cd "$ROOT_DIR" && pnpm dlx cf "$@")
  fi
}

if ! run_cf auth whoami >/dev/null 2>&1; then
  echo "==> Signing into Cloudflare CLI (approve in browser)..."
  run_cf auth login
fi

echo "==> Deploying to Cloudflare Workers (questmark.mavie.workers.dev)..."
(cd "$ROOT_DIR" && run_cf deploy "$SITE_DIR" --force "$@")
echo "==> Done! Live at https://questmark.mavie.workers.dev/"
