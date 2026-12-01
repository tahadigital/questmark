#!/usr/bin/env bash
set -euo pipefail

# Builds the self-contained Questmark Cloudflare Worker & Pages `_worker.js` bundle
# (Liquid Glass showcase + Privacy Policy + Live Beta Community D1/KV REST API)
# and stages `dist/cloudflare-site/` ready for Cloudflare Pages (`https://questmark.pages.dev`)
# and Cloudflare Workers (`https://questmark.mavie.workers.dev`).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT_DIR/scripts/env.sh"

SITE_DIR="$ROOT_DIR/dist/cloudflare-site"
rm -rf "$SITE_DIR"
mkdir -p "$SITE_DIR"

echo "==> Building single-file ESM worker bundle (cloudflare/worker.js)..."
node "$ROOT_DIR/cloudflare/build-worker.mjs"
node --check "$ROOT_DIR/cloudflare/worker.js"

echo "==> Staging Questmark Cloudflare Pages bundle into $SITE_DIR ..."
cp -R "$ROOT_DIR/publish/landing/." "$SITE_DIR/"
cp "$ROOT_DIR/cloudflare/worker.js" "$SITE_DIR/_worker.js"

echo "==> Staged contents:"
ls -lh "$SITE_DIR"

if command -v wrangler >/dev/null 2>&1; then
  echo "==> Applying D1 schema (questmark-community)..."
  wrangler d1 execute questmark-community --remote --file="$ROOT_DIR/cloudflare/schema.sql"
  echo "==> Deploying Cloudflare Pages (https://questmark.pages.dev)..."
  wrangler pages deploy "$SITE_DIR" --project-name=questmark --branch=main
  echo "==> Done! Live at https://questmark.pages.dev and https://questmark.mavie.workers.dev"
else
  echo "==> Staged bundle ready at:"
  echo "    - Pages dir + _worker.js : $SITE_DIR"
  echo "    - Worker ESM script      : $ROOT_DIR/cloudflare/worker.js"
  echo "    - D1 schema              : $ROOT_DIR/cloudflare/schema.sql"
  echo "    (Install wrangler or deploy via Cloudflare REST API / MCP using account de3f76b7ac483ee34d75f5390142ea95.)"
fi
