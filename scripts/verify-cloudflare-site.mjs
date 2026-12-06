#!/usr/bin/env node
/**
 * End-to-end local verification for the staged Cloudflare Pages bundle (`dist/cloudflare-site/`).
 * Boots a local Node HTTP server backed by the real compiled `cloudflare/worker.js` + local ASSETS
 * filesystem adapter, then verifies:
 *   1. `/api/health`, `/app` -> `/app/` 301 redirect, and strict CSP/security headers (`LANDING_CSP` & `APP_CSP`)
 *   2. Direct binary downloads (`/downloads/Questmark-Android.apk`, `/downloads/Questmark-macOS.dmg`,
 *      `/downloads/SHA256SUMS.txt`) with proper MIME, Content-Disposition, PK magic bytes, and SHA-256 verification
 *   3. Apple/Mavie Landing Page (`/`) in Dark & Light themes across Desktop (1280×900) and Mobile (412×915)
 *      plus `/topluluk`, verifying interactive stage tabs, theme toggle, 0 horizontal overflow, and 0 CSP/console/asset errors
 *   4. Full Questmark v4.0.0 PWA booting at `/app/` under strict `APP_CSP` in headless Chrome (Playwright)
 *      with 0 console.error, 0 pageerror, 0 CSP violations, 0 4xx/5xx asset errors across:
 *      onboarding -> #/review -> #/curriculum -> #/planner -> #/play -> #/tools -> #/books -> #/settings (asserting v4.0.0 / v4.0).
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
const shotsDir = process.env.QM_VERIFY_SHOTS_DIR || path.join(rootDir, 'dist', 'shots');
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

async function attachGuards(context, page, label) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const cspViolations = [];

  await context.addInitScript(() => {
    window.__qmCspViolations = [];
    window.addEventListener('securitypolicyviolation', (ev) => {
      window.__qmCspViolations.push(
        `${ev.effectiveDirective || ev.violatedDirective}: ${ev.blockedURI || 'inline'} (${ev.sourceFile || 'doc'}:${ev.lineNumber || 0})`,
      );
    });
  });

  page.on('console', (m) => {
    if (m.type() === 'error') {
      const txt = m.text();
      consoleErrors.push(`[${label}] ${txt}`);
      if (/Content Security Policy/i.test(txt)) {
        cspViolations.push(`[${label}] console: ${txt}`);
      }
    }
  });
  page.on('pageerror', (e) => pageErrors.push(`[${label}] ${String(e)}`));
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('/api/')) {
      failedRequests.push(`[${label}] ${r.status()} ${r.url()}`);
    }
  });

  return {
    async collectCsp() {
      const pageViolations = await page
        .evaluate(() => (Array.isArray(window.__qmCspViolations) ? window.__qmCspViolations : []))
        .catch(() => []);
      for (const v of pageViolations) {
        cspViolations.push(`[${label}] ${v}`);
      }
    },
    assertClean() {
      assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join('; ')}`);
      assert(pageErrors.length === 0, `Page errors: ${pageErrors.join('; ')}`);
      assert(cspViolations.length === 0, `CSP violations: ${cspViolations.join('; ')}`);
      assert(failedRequests.length === 0, `Failed asset requests: ${failedRequests.join('; ')}`);
    },
  };
}

async function assertNoHorizontalOverflow(page, label) {
  const { docOverflow, bodyOverflow } = await page.evaluate(() => ({
    docOverflow: document.documentElement.scrollWidth - window.innerWidth,
    bodyOverflow: document.body.scrollWidth - window.innerWidth,
  }));
  assert(
    docOverflow <= 2 && bodyOverflow <= 2,
    `[${label}] Horizontal overflow detected: html=+${docOverflow}px body=+${bodyOverflow}px`,
  );
}

async function main() {
  assert(fs.existsSync(path.join(siteDir, '_worker.js')), 'Missing dist/cloudflare-site/_worker.js');
  assert(fs.existsSync(path.join(siteDir, 'app', 'index.html')), 'Missing dist/cloudflare-site/app/index.html');
  fs.mkdirSync(shotsDir, { recursive: true });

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

    // 2. Check /app -> /app/ 301 redirect & strict CSP headers on / and /app/
    const redir = await fetch(`${baseUrl}/app`, { redirect: 'manual' });
    assert(redir.status === 301 && redir.headers.get('location') === '/app/', `/app redirect failed: ${redir.status}`);
    console.log('✓ /app -> 301 /app/');

    const landingRes = await fetch(`${baseUrl}/`);
    assert(landingRes.status === 200, `/ status=${landingRes.status}`);
    const landingCsp = landingRes.headers.get('content-security-policy') || '';
    assert(landingCsp.includes("script-src 'self'"), `Landing CSP missing script-src 'self': ${landingCsp}`);
    assert(!landingCsp.includes("'unsafe-inline'"), `Landing CSP must not allow unsafe-inline: ${landingCsp}`);
    assert(landingRes.headers.get('x-content-type-options') === 'nosniff', 'Landing missing nosniff');
    assert(landingRes.headers.get('x-frame-options') === 'DENY', 'Landing missing X-Frame-Options: DENY');

    const appRes = await fetch(`${baseUrl}/app/`);
    assert(appRes.status === 200, `/app/ status=${appRes.status}`);
    const appCsp = appRes.headers.get('content-security-policy') || '';
    const appScriptDirective = appCsp.split(';').find((d) => d.trim().startsWith('script-src')) || '';
    assert(
      appScriptDirective.includes("'self'") && !appScriptDirective.includes("'unsafe-inline'"),
      `APP_CSP script-src must be strict without unsafe-inline: ${appCsp}`,
    );
    assert(appRes.headers.get('x-content-type-options') === 'nosniff', '/app/ missing nosniff');
    console.log('✓ Strict LANDING_CSP & APP_CSP headers verified (0 unsafe-inline scripts)');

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
    assert(
      (apkRes.headers.get('content-security-policy') || '').includes('sandbox'),
      'APK download missing sandbox CSP',
    );
    const apkBuf = Buffer.from(await apkRes.arrayBuffer());
    assert(apkBuf[0] === 0x50 && apkBuf[1] === 0x4b, 'APK missing ZIP/PK magic bytes');
    assert(sha256(apkBuf) === expectedHashes.get('Questmark-Android.apk'), 'APK SHA-256 mismatch');
    console.log(`✓ /downloads/Questmark-Android.apk (${(apkBuf.length / 1024 / 1024).toFixed(2)} MB, PK magic + SHA-256 verified)`);

    const dmgRes = await fetch(`${baseUrl}/downloads/Questmark-macOS.dmg`);
    assert(dmgRes.status === 200, `DMG status=${dmgRes.status}`);
    assert(dmgRes.headers.get('content-type') === 'application/x-apple-diskimage', `DMG mime=${dmgRes.headers.get('content-type')}`);
    assert(dmgRes.headers.get('content-disposition')?.includes('Questmark-macOS.dmg'), 'DMG missing attachment header');
    assert(
      (dmgRes.headers.get('content-security-policy') || '').includes('sandbox'),
      'DMG download missing sandbox CSP',
    );
    const dmgBuf = Buffer.from(await dmgRes.arrayBuffer());
    assert(dmgBuf.length > 1_000_000, 'DMG unexpectedly small');
    assert(sha256(dmgBuf) === expectedHashes.get('Questmark-macOS.dmg'), 'DMG SHA-256 mismatch');
    console.log(`✓ /downloads/Questmark-macOS.dmg (${(dmgBuf.length / 1024 / 1024).toFixed(2)} MB, SHA-256 verified)`);

    // 4. Headless Chrome verification via Playwright
    const requireFromWeb = createRequire(path.join(rootDir, 'web', 'package.json'));
    const { chromium } = requireFromWeb('@playwright/test');
    const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    const browser = await chromium.launch({
      headless: true,
      executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
    });

    const stubCommunityApi = (page) =>
      page.route('**/api/posts**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json; charset=utf-8',
          body: JSON.stringify({ posts: [], total: 0 }),
        }),
      );

    try {
      // 4A. Desktop (1280x900) Landing Page Dark & Light + Interactive Stage + /topluluk
      {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        const page = await context.newPage();
        const guard = await attachGuards(context, page, 'desktop-site');
        await stubCommunityApi(page);

        await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
        const initialTheme = await page.locator('html').getAttribute('data-theme');
        assert(initialTheme === 'dark', `Expected default dark theme on /, got ${initialTheme}`);
        await assertNoHorizontalOverflow(page, 'landing-desktop-dark');

        const apkHref = await page
          .locator('a[href="https://github.com/tahadigital/questmark/releases/latest/download/Questmark-Android.apk"]')
          .getAttribute('href');
        const dmgHref = await page
          .locator('a[href="https://github.com/tahadigital/questmark/releases/latest/download/Questmark-macOS.dmg"]')
          .getAttribute('href');
        const releasesHref = await page
          .locator('a.release-link[href="https://github.com/tahadigital/questmark/releases/latest"]')
          .getAttribute('href');
        const appHref = await page.locator('.hero-cta a[href="/app/"]').getAttribute('href');
        assert(
          apkHref === 'https://github.com/tahadigital/questmark/releases/latest/download/Questmark-Android.apk',
          'Landing missing GitHub Releases APK download link',
        );
        assert(
          dmgHref === 'https://github.com/tahadigital/questmark/releases/latest/download/Questmark-macOS.dmg',
          'Landing missing GitHub Releases DMG download link',
        );
        assert(
          releasesHref === 'https://github.com/tahadigital/questmark/releases/latest',
          'Landing missing GitHub Releases link',
        );
        assert(appHref === '/app/', 'Landing missing hero /app/ CTA link');

        const bodyText = await page.locator('body').innerText();
        assert(bodyText.includes('Taha Yasin Altaş'), 'Landing missing developer attribution');
        assert(bodyText.includes('v4.0') || bodyText.includes('Questmark 4.0'), 'Landing missing v4.0 release indicator');

        // Verify interactive Apple Studio Stage tabs
        await page.locator('[data-stage-tab="instants"]').click();
        await page.locator('[data-instant-pick="false"]').click();
        const instantFb = await page.locator('#instantsFeedback').innerText();
        assert(instantFb.includes('Doğru!'), `Unexpected Instants feedback: ${instantFb}`);
        await page.locator('[data-stage-tab="tools"]').click();
        const calcOut = await page.locator('#miniTytScore').innerText();
        assert(calcOut.includes('puan'), `Unexpected mini calculator output: ${calcOut}`);
        await page.locator('[data-stage-tab="review"]').click();
        await page.waitForTimeout(350);

        await page.screenshot({ path: path.join(shotsDir, 'cf-landing-desktop-dark.png'), fullPage: true });

        // Toggle Light theme and capture
        await page.locator('#themeToggle').click();
        const lightTheme = await page.locator('html').getAttribute('data-theme');
        assert(lightTheme === 'light', `Expected light theme after toggle, got ${lightTheme}`);
        await page.waitForTimeout(150);
        await assertNoHorizontalOverflow(page, 'landing-desktop-light');
        await page.screenshot({ path: path.join(shotsDir, 'cf-landing-desktop-light.png'), fullPage: true });
        await guard.collectCsp();

        // Check /topluluk page under strict LANDING_CSP
        await page.goto(`${baseUrl}/topluluk`, { waitUntil: 'networkidle' });
        await page.waitForSelector('#composerForm', { timeout: 10_000 });
        await assertNoHorizontalOverflow(page, 'topluluk-desktop');
        await guard.collectCsp();
        guard.assertClean();
        await context.close();
        console.log('✓ Desktop Landing (Dark & Light) + Stage Tabs + /topluluk verified (0 CSP/console/overflow)');
      }

      // 4B. Mobile (412x915) Landing Page Dark & Light
      {
        const context = await browser.newContext({
          viewport: { width: 412, height: 915 },
          isMobile: true,
          hasTouch: true,
        });
        const page = await context.newPage();
        const guard = await attachGuards(context, page, 'mobile-site');
        await stubCommunityApi(page);

        await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
        assert((await page.locator('html').getAttribute('data-theme')) === 'dark', 'Mobile default theme not dark');
        await assertNoHorizontalOverflow(page, 'landing-mobile-dark');
        await page.screenshot({ path: path.join(shotsDir, 'cf-landing-mobile-dark.png'), fullPage: false });

        await page.locator('#themeToggle').click();
        assert((await page.locator('html').getAttribute('data-theme')) === 'light', 'Mobile light theme toggle failed');
        await page.waitForTimeout(150);
        await assertNoHorizontalOverflow(page, 'landing-mobile-light');
        await page.screenshot({ path: path.join(shotsDir, 'cf-landing-mobile-light.png'), fullPage: false });

        await guard.collectCsp();
        guard.assertClean();
        await context.close();
        console.log('✓ Mobile Landing (412×915 Dark & Light) verified (0 CSP/console/overflow)');
      }

      // 4C. Full Questmark v4.0.0 PWA at /app/ under strict APP_CSP
      {
        const context = await browser.newContext({ viewport: { width: 1280, height: 840 } });
        const page = await context.newPage();
        const guard = await attachGuards(context, page, 'app-pwa');
        await stubCommunityApi(page);

        await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
        await page.locator('.hero-cta a[href="/app/"]').click();
        await page.waitForURL('**/app/**');
        await page.waitForSelector("text=Questmark'a Hoş Geldin", { timeout: 15_000 });
        await page.getByRole('button', { name: 'Devam' }).click();
        await page.getByRole('button', { name: 'Devam' }).click();
        await page.getByRole('button', { name: 'Örnek verilerle dene', exact: true }).click();
        await page.getByTestId('preset-due').waitFor({ state: 'visible', timeout: 20_000 });
        await page.waitForTimeout(250);
        await page.screenshot({ path: path.join(shotsDir, 'cf-app-review-desktop.png'), fullPage: false });
        console.log('✓ Landing -> /app/ PWA onboarding + #/review booted cleanly under APP_CSP');

        await page.goto(`${baseUrl}/app/#/curriculum`, { waitUntil: 'networkidle' });
        await page.getByTestId('curriculum-screen').waitFor({ state: 'visible', timeout: 10_000 });
        console.log('✓ /app/#/curriculum rendered (Konular & Testler visible)');

        await page.goto(`${baseUrl}/app/#/planner`, { waitUntil: 'networkidle' });
        await page.getByTestId('planner-screen').waitFor({ state: 'visible', timeout: 10_000 });
        console.log('✓ /app/#/planner rendered (Program & Kronometre visible)');

        await page.goto(`${baseUrl}/app/#/play`, { waitUntil: 'networkidle' });
        await page.waitForSelector('text=YKS Instants', { timeout: 10_000 });
        console.log('✓ /app/#/play rendered (YKS Instants visible)');

        await page.goto(`${baseUrl}/app/#/tools`, { waitUntil: 'networkidle' });
        await page.waitForSelector('text=YKS Araçları', { timeout: 10_000 });
        console.log('✓ /app/#/tools rendered (YKS Araçları visible)');

        await page.goto(`${baseUrl}/app/#/books`, { waitUntil: 'networkidle' });
        await page.waitForSelector('text=Kitap Atölyesi', { timeout: 10_000 });
        console.log('✓ /app/#/books rendered (Kitap Atölyesi visible)');

        await page.goto(`${baseUrl}/app/#/settings`, { waitUntil: 'networkidle' });
        const vBadge = page.getByText('v4.0.0');
        await vBadge.scrollIntoViewIfNeeded();
        await vBadge.waitFor({ state: 'visible', timeout: 10_000 });
        await page.getByText('v4.0', { exact: true }).first().waitFor({ state: 'visible', timeout: 10_000 });
        await page.getByTestId('about-developer-card').waitFor({ state: 'visible', timeout: 10_000 });
        const devText = await page.getByTestId('about-developer-card').innerText();
        assert(devText.includes('Taha Yasin Altaş'), 'Settings About missing developer name');
        assert(devText.includes('tahayasinaltas25@gmail.com'), 'Settings About missing developer email');
        await page.screenshot({ path: path.join(shotsDir, 'cf-app-settings-desktop.png'), fullPage: false });
        console.log('✓ /app/#/settings rendered (v4.0.0, v4.0, developer attribution verified)');

        await guard.collectCsp();
        guard.assertClean();
        await context.close();
        console.log('✓ 0 console.error, 0 pageerror, 0 CSP violations, 0 broken /app/ assets!');
      }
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
