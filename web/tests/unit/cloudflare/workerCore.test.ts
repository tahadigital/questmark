import { describe, it, expect } from 'vitest';
// @ts-expect-error ESM JS module outside web/src
import { createWorkerHandler } from '../../../../cloudflare/worker-core.js';

function createMockAssets(files: Record<string, { body: string | Uint8Array<ArrayBuffer>; type?: string }>) {
  return {
    async fetch(request: Request) {
      const url = new URL(request.url);
      let key = url.pathname;
      if (key === '/app/') key = '/app/index.html';
      const hit = files[key];
      if (!hit) {
        return new Response('Not Found', { status: 404 });
      }
      return new Response(hit.body, {
        status: 200,
        headers: {
          'Content-Type': hit.type || 'application/octet-stream',
        },
      });
    },
  };
}

describe('Cloudflare worker-core routing (/app/, /downloads/, /api/health)', () => {
  const worker = createWorkerHandler({
    '/index.html': {
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'public, max-age=180',
      encoding: 'utf8',
      body: '<!doctype html><html><body>Landing</body></html>',
    },
  });

  const envWithAssets = {
    DB: {},
    FILES: {},
    ASSETS: createMockAssets({
      '/app/index.html': { body: '<!doctype html><html><body>PWA App</body></html>', type: 'text/html; charset=utf-8' },
      '/app/sw.js': { body: 'self.skipWaiting();', type: 'application/javascript; charset=utf-8' },
      '/app/assets/main-abc.js': { body: 'console.log("ok");', type: 'application/javascript; charset=utf-8' },
      '/downloads/Questmark-Android.apk': { body: new Uint8Array([0x50, 0x4b, 0x03, 0x04]), type: 'application/octet-stream' },
      '/downloads/Questmark-macOS.dmg': { body: new Uint8Array([0x78, 0x01, 0x73, 0x0d]), type: 'application/octet-stream' },
      '/downloads/SHA256SUMS.txt': { body: 'abc123  Questmark-Android.apk\n', type: 'text/plain' },
    }),
  };

  it('reports assetsBound and appUrl in /api/health', async () => {
    const res = await worker.fetch(new Request('https://questmark.pages.dev/api/health'), envWithAssets);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.appUrl).toBe('https://questmark.pages.dev/app/');
    expect(json.assetsBound).toBe(true);
    expect(json.contact).toBe('tahayasinaltas25@gmail.com');
  });

  it('redirects /app to /app/ with 301 preserving query string', async () => {
    const res = await worker.fetch(new Request('https://questmark.pages.dev/app?demo=1'), envWithAssets);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('/app/?demo=1');
  });

  it('serves /app/, immutable assets, sw.js header, and SPA fallback via env.ASSETS', async () => {
    const home = await worker.fetch(new Request('https://questmark.pages.dev/app/'), envWithAssets);
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('PWA App');
    expect(home.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const sw = await worker.fetch(new Request('https://questmark.pages.dev/app/sw.js'), envWithAssets);
    expect(sw.status).toBe(200);
    expect(sw.headers.get('Service-Worker-Allowed')).toBe('/app/');
    expect(sw.headers.get('Cache-Control')).toBe('no-cache');

    const bundle = await worker.fetch(new Request('https://questmark.pages.dev/app/assets/main-abc.js'), envWithAssets);
    expect(bundle.status).toBe(200);
    expect(bundle.headers.get('Cache-Control')).toContain('immutable');

    const spa = await worker.fetch(new Request('https://questmark.pages.dev/app/review'), envWithAssets);
    expect(spa.status).toBe(200);
    expect(await spa.text()).toContain('PWA App');

    const missingAsset = await worker.fetch(new Request('https://questmark.pages.dev/app/assets/missing.js'), envWithAssets);
    expect(missingAsset.status).toBe(404);
  });

  it('serves APK, DMG, and SHA256SUMS with safe download headers', async () => {
    const apk = await worker.fetch(new Request('https://questmark.pages.dev/downloads/Questmark-Android.apk'), envWithAssets);
    expect(apk.status).toBe(200);
    expect(apk.headers.get('Content-Type')).toBe('application/vnd.android.package-archive');
    expect(apk.headers.get('Content-Disposition')).toBe('attachment; filename="Questmark-Android.apk"');
    expect(apk.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const dmg = await worker.fetch(new Request('https://questmark.pages.dev/downloads/Questmark-macOS.dmg'), envWithAssets);
    expect(dmg.status).toBe(200);
    expect(dmg.headers.get('Content-Type')).toBe('application/x-apple-diskimage');
    expect(dmg.headers.get('Content-Disposition')).toBe('attachment; filename="Questmark-macOS.dmg"');

    const sums = await worker.fetch(new Request('https://questmark.pages.dev/downloads/SHA256SUMS.txt'), envWithAssets);
    expect(sums.status).toBe(200);
    expect(sums.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
  });

  it('redirects backup worker /app/* and /downloads/* cleanly to questmark.pages.dev when ASSETS is absent', async () => {
    const slimEnv = { DB: {}, FILES: {} };

    const appRes = await worker.fetch(new Request('https://questmark.mavie.workers.dev/app/'), slimEnv);
    expect(appRes.status).toBe(302);
    expect(appRes.headers.get('Location')).toBe('https://questmark.pages.dev/app/');

    const apkRes = await worker.fetch(
      new Request('https://questmark.mavie.workers.dev/downloads/Questmark-Android.apk'),
      slimEnv,
    );
    expect(apkRes.status).toBe(302);
    expect(apkRes.headers.get('Location')).toBe('https://questmark.pages.dev/downloads/Questmark-Android.apk');
  });
});
