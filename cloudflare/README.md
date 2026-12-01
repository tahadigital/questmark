# Questmark Cloudflare Backend & Liquid Glass Showcase

**Canonical Clean URL (Cloudflare Pages):** `https://questmark.pages.dev`  
**Backup Worker URL (Cloudflare Workers):** `https://questmark.mavie.workers.dev`  
**Developer & Contact:** Taha Yasin Altaş (`tahayasinaltas25@gmail.com`)

---

## Provisioned Cloudflare Resources (Account `de3f76b7ac483ee34d75f5390142ea95`)

| Resource | Binding | Name / Title | ID |
|---|---|---|---|
| Cloudflare Pages | `_worker.js` + `ASSETS` | `questmark` (`questmark.pages.dev`) | `questmark` |
| Cloudflare Worker | `questmark` | `questmark.mavie.workers.dev` | `questmark` |
| Cloudflare D1 | `DB` | `questmark-community` | `f19f9c8c-4fc8-4b6f-9eef-ffd37e127662` |
| Cloudflare KV | `FILES` | `questmark-community-files` | `40d160dc083e49c5b7b7c5af1c9e5c6b` |

> **Why `questmark.pages.dev` instead of `questmark.workers.dev`?**  
> Cloudflare Workers always mandates a two-label `<script>.<account-subdomain>.workers.dev` URL (so this account's Workers always end in `.mavie.workers.dev`). Cloudflare Pages provides a clean, single-label **`https://questmark.pages.dev`** URL without `.mavie.`, running the exact same `cloudflare/worker.js` as `_worker.js` bound to the same shared `DB` (D1) and `FILES` (KV) resources!

---

## Architecture & Build

- `publish/landing/{index.html,topluluk.html,privacy.html,styles.css,community.js,assets/*}` — Single source of truth for the Liquid Glass site and XSS-safe Beta Community client.
- `cloudflare/schema.sql` — D1 schema for `posts` and `comments` with ordered indexes.
- `cloudflare/worker-core.js` — Edge HTTP router, CORS-enabled REST API, magic-byte file validator (`%PDF-`, PNG, JPEG, WebP), SHA-256 delete token auth, KV rate limiting, and idempotent Turkish starter-post seeding.
- `cloudflare/build-worker.mjs` — Compiles `worker-core.js` + `publish/landing/**` into a single self-contained ESM module at `cloudflare/worker.js` suitable for both Workers and Pages `_worker.js`.

```bash
source scripts/env.sh
node cloudflare/build-worker.mjs
```

---

## Live REST API Endpoints (`/api/*` — CORS `*`)

- `GET /api/health` — Service status, version, binding health.
- `GET /api/posts?category=&exam=&q=&limit=&offset=` — Paginated post list (excludes posts with `reports >= 5`, includes `commentCount`).
- `GET /api/posts/:id` — Single post + ordered comments.
- `POST /api/posts` — Account-free creation (`multipart/form-data` with optional `file` attachment OR `application/json`). Validates magic bytes (PDF ≤ 5 MB, PNG/JPEG/WebP ≤ 3 MB) and returns `201 { post, deleteToken }`.
- `GET /api/files/:key` — Serves uploaded PDFs/images from KV with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `inline` for images, and safe `attachment` filename `Content-Disposition` for PDFs.
- `POST /api/posts/:id/comments` — Account-free comment/solution reply.
- `POST /api/posts/:id/like` — Increments like count.
- `POST /api/posts/:id/report` — Per-IP deduplicated abuse report (auto-hides at `>= 5`).
- `DELETE /api/posts/:id` — Verifies `X-Delete-Token` against stored SHA-256 `delete_hash`, deleting the post, its comments, and its KV file.
