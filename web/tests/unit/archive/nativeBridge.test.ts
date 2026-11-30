import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNativePlatform } from '../../../src/core/platform/native';

afterEach(() => {
  delete window.QuestmarkNative;
  delete window.webkit;
});

describe('Native Platform Bridge (Android & macOS)', () => {
  it('chunks large files <= 768 KB base64 over Android QuestmarkNative and reassembles byte-for-byte', async () => {
    const calls: Array<{ id: string; method: string; args: Record<string, unknown> }> = [];
    const chunksByHandle = new Map<string, Uint8Array[]>();

    window.QuestmarkNative = {
      postMessage(jsonString: string) {
        const msg = JSON.parse(jsonString) as {
          id: string;
          method: string;
          args: Record<string, unknown>;
        };
        calls.push(msg);

        queueMicrotask(() => {
          if (msg.method === 'saveBegin') {
            chunksByHandle.set('h-1', []);
            window.__qmNative?.resolve(msg.id, true, JSON.stringify({ handle: 'h-1' }));
          } else if (msg.method === 'saveChunk') {
            const b64 = String(msg.args.b64);
            // Assert base64 chunk size <= 768 KB
            expect(b64.length).toBeLessThanOrEqual(768 * 1024);
            const rawStr = atob(b64);
            const bytes = new Uint8Array(rawStr.length);
            for (let i = 0; i < rawStr.length; i += 1) bytes[i] = rawStr.charCodeAt(i);
            chunksByHandle.get(String(msg.args.handle))?.push(bytes);
            window.__qmNative?.resolve(msg.id, true, '{}');
          } else if (msg.method === 'saveEnd') {
            window.__qmNative?.resolve(
              msg.id,
              true,
              JSON.stringify({ ok: true, path: 'content://docs/test.qmark' }),
            );
          }
        });
      },
    };

    const adapter = createNativePlatform('android');
    // 1.25 MB deterministic payload -> forces 3 chunks
    const source = new Uint8Array(1_250_000);
    for (let i = 0; i < source.length; i += 1) source[i] = (i * 31) & 0xff;
    const blob = new Blob([source], { type: 'application/vnd.questmark+zip' });

    const res = await adapter.saveFile('yedek.qmark', blob, 'application/vnd.questmark+zip');
    expect(res).toEqual({ ok: true, path: 'content://docs/test.qmark' });

    const chunkCalls = calls.filter((c) => c.method === 'saveChunk');
    expect(chunkCalls.length).toBe(3);

    const pieces = chunksByHandle.get('h-1') ?? [];
    const totalLen = pieces.reduce((sum, p) => sum + p.byteLength, 0);
    expect(totalLen).toBe(source.byteLength);
    const reassembled = new Uint8Array(totalLen);
    let offset = 0;
    for (const p of pieces) {
      reassembled.set(p, offset);
      offset += p.byteLength;
    }
    expect(reassembled).toEqual(source);
  });

  it('routes CORS-free http calls through macOS WKScriptMessageHandler and supports AbortSignal', async () => {
    const postSpy = vi.fn((raw: unknown) => {
      const msg = JSON.parse(String(raw)) as {
        id: string;
        method: string;
        args: Record<string, unknown>;
      };
      if (msg.method === 'http' && String(msg.args.url).includes('ollama')) {
        queueMicrotask(() => {
          window.__qmNative?.resolve(
            msg.id,
            true,
            JSON.stringify({ status: 200, text: '{"ok":true}' }),
          );
        });
      }
      // Deliberately never resolve abort test call
    });

    window.webkit = {
      messageHandlers: {
        questmarkNative: { postMessage: postSpy },
      },
    };

    const adapter = createNativePlatform('desktop');
    const res = await adapter.http({
      url: 'http://127.0.0.1:11434/v1/ollama',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"hello":1}',
      timeoutMs: 10_000,
    });
    expect(res).toEqual({ status: 200, text: '{"ok":true}' });

    // Abortable call
    const controller = new AbortController();
    const pending = adapter.http({
      url: 'https://example.invalid/hang',
      method: 'GET',
      headers: {},
      timeoutMs: 10_000,
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toThrow(/iptal/i);
  });

  it('dispatches qm-back handlers in LIFO order so topmost modal closes before Shell', () => {
    window.QuestmarkNative = { postMessage: vi.fn() };
    const adapter = createNativePlatform('android');
    const order: string[] = [];

    const offShell = adapter.onBack(() => {
      order.push('shell');
      return true;
    });
    const offModal = adapter.onBack(() => {
      order.push('modal');
      return true;
    });

    window.dispatchEvent(new Event('qm-back'));
    expect(order).toEqual(['modal']);

    offModal();
    window.dispatchEvent(new Event('qm-back'));
    expect(order).toEqual(['modal', 'shell']);

    offShell();
  });

  it('delivers base64 items via window.__qmNative.dispatchShare to onIncomingShare subscribers', async () => {
    window.QuestmarkNative = { postMessage: vi.fn() };
    const adapter = createNativePlatform('android');
    const received: File[][] = [];

    const unsubscribe = adapter.onIncomingShare!((files) => {
      received.push(files);
    });

    const pdfBytes = '%PDF-1.4\n';
    const imgBytes = 'IMGDATA';
    window.__qmNative?.dispatchShare([
      { name: 'tyt-deneme.pdf', mime: 'application/pdf', b64: btoa(pdfBytes) },
      { name: 'soru.jpg', mime: 'image/jpeg', b64: btoa(imgBytes) },
    ]);

    expect(received).toHaveLength(1);
    expect(received[0]).toHaveLength(2);
    expect(received[0][0].name).toBe('tyt-deneme.pdf');
    expect(received[0][0].type).toBe('application/pdf');
    expect(received[0][0].size).toBe(pdfBytes.length);
    expect(received[0][1].name).toBe('soru.jpg');
    expect(received[0][1].type).toBe('image/jpeg');

    unsubscribe();

    // After unsubscribe, future shares are buffered instead of invoking the detached handler
    window.__qmNative?.dispatchShare([
      { name: 'sonraki.png', mime: 'image/png', b64: btoa('PNG') },
    ]);
    expect(received).toHaveLength(1);

    // Drain buffered batch so it does not leak to subsequent tests
    const drained: File[][] = [];
    const offDrain = adapter.onIncomingShare!((files) => drained.push(files));
    expect(drained).toHaveLength(1);
    expect(drained[0][0].name).toBe('sonraki.png');
    offDrain();
  });

  it('buffers cold-start shares received before any onIncomingShare subscriber attaches (including __qmPendingShares)', () => {
    // Simulate Android injecting share payload even before JS bridge module initializes
    window.__qmPendingShares = [
      [{ name: 'cold-start-pdf.pdf', mime: 'application/pdf', b64: btoa('%PDF-1.7') }],
    ];
    window.QuestmarkNative = { postMessage: vi.fn() };
    const adapter = createNativePlatform('android');

    // Also dispatch another share while React Shell has not yet mounted
    window.__qmNative?.dispatchShare(
      JSON.stringify([{ name: 'cold-start-img.jpg', mime: 'image/jpeg', b64: btoa('JPG') }]),
    );

    const firstBatches: File[][] = [];
    const off1 = adapter.onIncomingShare!((files) => firstBatches.push(files));

    expect(firstBatches).toHaveLength(2);
    expect(firstBatches[0][0].name).toBe('cold-start-pdf.pdf');
    expect(firstBatches[1][0].name).toBe('cold-start-img.jpg');

    // A second subscriber attaching later must NOT receive already-flushed cold-start shares
    const secondBatches: File[][] = [];
    const off2 = adapter.onIncomingShare!((files) => secondBatches.push(files));
    expect(secondBatches).toHaveLength(0);

    off1();
    off2();
  });
});
