#!/usr/bin/env node
/**
 * End-to-end local verification for the staged Cloudflare Pages bundle (`dist/cloudflare-site/`).
 * Boots a local Node HTTP server backed by the real compiled `cloudflare/worker.js` + local ASSETS
 * filesystem adapter, then verifies:
 *   1. Landing page (`/`) links & interactive controls
 *   2. `/app` -> `/app/` 301 redirect
 *   3. Full Questmark v3.0 PWA booting at `/app/` in headless Chromium (Playwright)
 *      with 0 console.error, 0 pageerror, 0 4xx/5xx asset errors across #/review, #/play, #/tools, #/books
 *   4. Direct binary downloads (`/downloads/Questmark-Android.apk`, `/downloads/Questmark-macOS.dmg`,
 *      `/downloads/SHA256SUMS.txt`) with proper MIME, Content-Disposition, magic bytes, and SHA-256 verification.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const siteDir = path.join(rootDir, 'dist', 'cloudflare-site');
const workerUrl = pathToFileURL(path.join(siteDir, '_worker.js')).href;

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.apk': 'application/octet-stream',
  '.dmg': 'application/octet-stream',
};

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function createLocalAssetsBinding(baseDir) {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      let rel = decodeURIComponent(url.pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const safePath = path.resolve(baseDir, '.' + rel);
      if (!safePath.startsWith(baseDir + path.sep) && safePath !== baseDir) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
        return new Response('Not Found', { status: 404 });
      }
      const ext = path.extname(safePath).toLowerCase();
      const buf = fs.readFileSync(safePath);
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
          'Content-Length': String(buf.length),
        },
      });
    },
  };
}

async function main() {
  assert(fs.existsSync(path.join(siteDir, '_worker.js')), 'Missing dist/cloudflare-site/_worker.js');
  assert(fs.existsSync(path.join(siteDir, 'app', 'index.html')), 'Missing dist/cloudflare-site/app/index.html');

  const { default: worker } = await import(workerUrl);
  const env = {
    ASSETS: createLocalAssetsBinding(siteDir),
    DB: null,
    FILES: null,
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = `http://127.0.0.1:${server.address().port}${req.url || '/'}`;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
      }
      const request = new Request(url, { method: req.method, headers });
      const workerRes = await worker.fetch(request, env);
      const outHeaders = {};
      workerRes.headers.forEach((v, k) => {
        outHeaders[k] = v;
      });
      res.writeHead(workerRes.status, outHeaders);
      if (req.method === 'HEAD' || !workerRes.body) {
        res.end();
      } else {
        const buf = Buffer.from(await workerRes.arrayBuffer());
        res.end(buf);
      }
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(String(err));
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`==> Local Cloudflare Pages preview listening on ${baseUrl}`);

  try {
    // 1. Check /api/health
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert(health.ok === true && health.assetsBound === true, `Unexpected health: ${JSON.stringify(health)}`);
    console.log('✓ /api/health ok (assetsBound=true)');

    // 2. Check /app -> /app/ 301 redirect
    const redir = await fetch(`${baseUrl}/app`, { redirect: 'manual' });
    assert(redir.status === 301 && redir.headers.get('location') === '/app/', `/app redirect failed: ${redir.status}`);
    console.log('✓ /app -> 301 /app/');

    // 3. Check downloads + SHA256SUMS.txt
    const sumsRes = await fetch(`${baseUrl}/downloads/SHA256SUMS.txt`);
    assert(sumsRes.status === 200, `SHA256SUMS status=${sumsRes.status}`);
    const sumsText = await sumsRes.text();
    const expectedHashes = new Map();
    for (const line of sumsText.trim().split(/\r?\n/)) {
      const m = line.match(/^([a-f0-9]{64})\s+(.+)$/);
      if (m) expectedHashes.set(m[2].trim(), m[1]);
    }
    assert(expectedHashes.has('Questmark-Android.apk'), 'SHA256SUMS missing Questmark-Android.apk');
    assert(expectedHashes.has('Questmark-macOS.dmg'), 'SHA256SUMS missing Questmark-macOS.dmg');

    const apkRes = await fetch(`${baseUrl}/downloads/Questmark-Android.apk`);
    assert(apkRes.status === 200, `APK status=${apkRes.status}`);
    assert(apkRes.headers.get('content-type') === 'application/vnd.android.package-archive', `APK mime=${apkRes.headers.get('content-type')}`);
    assert(apkRes.headers.get('content-disposition')?.includes('Questmark-Android.apk'), 'APK missing attachment header');
    const apkBuf = Buffer.from(await apkRes.arrayBuffer());
    assert(apkBuf[0] === 0x50 && apkBuf[1] === 0x4b, 'APK missing ZIP/PK magic bytes');
    assert(sha256(apkBuf) === expectedHashes.get('Questmark-Android.apk'), 'APK SHA-256 mismatch');
    console.log(`✓ /downloads/Questmark-Android.apk (${(apkBuf.length / 1024 / 1024).toFixed(2)} MB, SHA-256 verified)`);

    const dmgRes = await fetch(`${baseUrl}/downloads/Questmark-macOS.dmg`);
    assert(dmgRes.status === 200, `DMG status=${dmgRes.status}`);
    assert(dmgRes.headers.get('content-type') === 'application/x-apple-diskimage', `DMG mime=${dmgRes.headers.get('content-type')}`);
    assert(dmgRes.headers.get('content-disposition')?.includes('Questmark-macOS.dmg'), 'DMG missing attachment header');
    const dmgBuf = Buffer.from(await dmgRes.arrayBuffer());
    assert(dmgBuf.length > 1_000_000, 'DMG unexpectedly small');
    assert(sha256(dmgBuf) === expectedHashes.get('Questmark-macOS.dmg'), 'DMG SHA-256 mismatch');
    console.log(`✓ /downloads/Questmark-macOS.dmg (${(dmgBuf.length / 1024 / 1024).toFixed(2)} MB, SHA-256 verified)`);

    // 4. Headless Chromium verification via Playwright
    const requireFromWeb = createRequire(path.join(rootDir, 'web', 'package.json'));
    const { chromium } = requireFromWeb('@playwright/test');
    const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    const browser = await chromium.launch({
      headless: true,
      executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
    });

    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 840 } });
      const page = await context.newPage();

      // Stub live /api/posts for offline hermetic check on landing page
      await page.route('**/api/posts**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ posts: [], total: 0 }),
        }),
      );

      const consoleErrors = [];
      const pageErrors = [];
      const failedRequests = [];
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
      });
      page.on('pageerror', (e) => pageErrors.push(String(e)));
      page.on('response', (r) => {
        if (r.status() >= 400 && !r.url().includes('/api/')) {
          failedRequests.push(`${r.status()} ${r.url()}`);
        }
      });

      // Landing page -> capture screenshot -> click "Web Uygulamasını Aç" -> /app/
      await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
      const apkHref = await page.locator('a[href="/downloads/Questmark-Android.apk"]').getAttribute('href');
      const dmgHref = await page.locator('a[href="/downloads/Questmark-macOS.dmg"]').getAttribute('href');
      assert(apkHref === '/downloads/Questmark-Android.apk', 'Landing missing APK download link');
      assert(dmgHref === '/downloads/Questmark-macOS.dmg', 'Landing missing DMG download link');
      await page.screenshot({ path: path.join(rootDir, 'dist', 'shots', 'cf-landing-desktop.png'), fullPage: true });

      await page.locator('.hero-cta a[href="/app/"]').click();
      await page.waitForURL('**/app/**');
      await page.waitForSelector("text=Questmark'a Hoş Geldin", { timeout: 15000 });
      await page.getByRole('button', { name: 'Devam' }).click();
      await page.getByRole('button', { name: 'Devam' }).click();
      await page.getByRole('button', { name: 'Örnek verilerle dene', exact: true }).click();
      await page.getByTestId('preset-due').waitFor({ state: 'visible', timeout: 20000 });
      console.log('✓ Landing -> /app/ PWA onboarding + Tekrar Stüdyosu booted cleanly');

      // Verify v3 routes work cleanly under /app/ subpath
      await page.goto(`${baseUrl}/app/#/play`, { waitUntil: 'networkidle' });
      await page.waitForSelector('text=YKS Instants', { timeout: 10000 });
      console.log('✓ /app/#/play rendered (YKS Instants visible)');

      await page.goto(`${baseUrl}/app/#/tools`, { waitUntil: 'networkidle' });
      await page.waitForSelector('text=YKS Araçları', { timeout: 10000 });
      console.log('✓ /app/#/tools rendered (YKS Araçları visible)');

      await page.goto(`${baseUrl}/app/#/books`, { waitUntil: 'networkidle' });
      await page.waitForSelector('text=Kitap Atölyesi', { timeout: 10000 });
      console.log('✓ /app/#/books rendered (Kitap Atölyesi visible)');

      assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join('; ')}`);
      assert(pageErrors.length === 0, `Page errors: ${pageErrors.join('; ')}`);
      assert(failedRequests.length === 0, `Failed asset requests: ${failedRequests.join('; ')}`);
      console.log('✓ 0 console.error, 0 pageerror, 0 broken /app/ assets!');
    } finally {
      await browser.close();
    }
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
