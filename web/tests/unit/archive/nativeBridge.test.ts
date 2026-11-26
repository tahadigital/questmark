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
});
