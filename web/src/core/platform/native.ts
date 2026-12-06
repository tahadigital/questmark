import { toast } from '../events';
import {
  filesFromIncomingShareEvent,
  type IncomingShareEncodedItem,
  type IncomingShareEventDetail,
} from '../incomingShare';
import type { PlatformAdapter } from './index';
import { createWebPlatform } from './web';

// 512 KiB raw per chunk -> ~683 KiB base64 (safely <= 768 KB both raw and base64)
const CHUNK_RAW_BYTES = 512 * 1024;
const DEFAULT_CALL_TIMEOUT_MS = 60_000;

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface NativeBridgeRuntime {
  resolve(id: string, ok: boolean, payload?: unknown): void;
  dispatchBack(): void;
  dispatchShare(
    itemsOrPayload: IncomingShareEncodedItem[] | IncomingShareEventDetail | string,
  ): void;
}

declare global {
  interface Window {
    __qmNative?: NativeBridgeRuntime;
    __qmPendingShares?: Array<IncomingShareEncodedItem[] | IncomingShareEventDetail | string>;
  }
}

const pendingCalls = new Map<string, PendingCall>();
const backHandlers: Array<() => boolean> = [];
const shareHandlers: Array<(files: File[]) => void> = [];
const bufferedShareBatches: File[][] = [];
let callSeq = 0;
let listenersInstalled = false;

function nextCallId(): string {
  callSeq += 1;
  return `qm_${Date.now().toString(36)}_${callSeq.toString(36)}`;
}

function parsePayload(payload: unknown): unknown {
  if (typeof payload !== 'string') return payload;
  if (payload.length === 0) return {};
  try {
    return JSON.parse(payload);
  } catch {
    return payload;
  }
}

function dispatchBackStack(): boolean {
  // LIFO order so modals/sheets registered on top of Shell consume back presses first
  for (let i = backHandlers.length - 1; i >= 0; i -= 1) {
    try {
      if (backHandlers[i]()) {
        return true;
      }
    } catch (err) {
      console.error('[platform.native] onBack handler threw:', err);
    }
  }
  return false;
}

function normalizeShareDetail(payload: unknown): IncomingShareEventDetail | null {
  const parsed = parsePayload(payload);
  if (!parsed) return null;
  if (Array.isArray(parsed)) {
    return { items: parsed as IncomingShareEncodedItem[] };
  }
  if (typeof parsed === 'object') {
    return parsed as IncomingShareEventDetail;
  }
  return null;
}

function deliverIncomingShareFiles(files: File[]): void {
  if (files.length === 0) return;
  if (shareHandlers.length === 0) {
    bufferedShareBatches.push(files);
    return;
  }
  for (const handler of Array.from(shareHandlers)) {
    try {
      handler(files);
    } catch (err) {
      console.error('[platform.native] onIncomingShare handler threw:', err);
    }
  }
}

function ensureRuntimeInstalled(): void {
  if (typeof window === 'undefined') return;

  if (!listenersInstalled) {
    listenersInstalled = true;

    window.addEventListener('qm-back', (event) => {
      if (dispatchBackStack()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    });

    window.addEventListener('qm-incoming-share', (event) => {
      const files = filesFromIncomingShareEvent(event);
      deliverIncomingShareFiles(files);
    });
  }

  if (!window.__qmNative) {
    window.__qmNative = {
      resolve(id: string, ok: boolean, payload?: unknown) {
        const pending = pendingCalls.get(id);
        if (!pending) return;
        pendingCalls.delete(id);
        clearTimeout(pending.timer);
        const parsed = parsePayload(payload);
        if (ok) {
          pending.resolve(parsed);
        } else {
          const message =
            typeof parsed === 'string'
              ? parsed
              : typeof (parsed as { error?: unknown })?.error === 'string'
                ? (parsed as { error: string }).error
                : typeof (parsed as { message?: unknown })?.message === 'string'
                  ? (parsed as { message: string }).message
                  : 'Native bridge call failed';
          pending.reject(new Error(message));
        }
      },
      dispatchBack() {
        dispatchBackStack();
      },
      dispatchShare(itemsOrPayload) {
        const detail = normalizeShareDetail(itemsOrPayload);
        if (!detail) return;
        window.dispatchEvent(new CustomEvent('qm-incoming-share', { detail }));
      },
    };
  }

  // Drain any shares injected by Android/macOS before the ES module finished booting
  if (Array.isArray(window.__qmPendingShares) && window.__qmPendingShares.length > 0) {
    const early = window.__qmPendingShares.splice(0, window.__qmPendingShares.length);
    for (const payload of early) {
      window.__qmNative.dispatchShare(payload);
    }
  }
}

function postRawMessage(kind: 'android' | 'desktop', jsonString: string): void {
  if (typeof window === 'undefined') {
    throw new Error('Native bridge unavailable outside window context');
  }
  if (kind === 'android') {
    if (!window.QuestmarkNative?.postMessage) {
      throw new Error('QuestmarkNative bridge not attached');
    }
    window.QuestmarkNative.postMessage(jsonString);
    return;
  }
  const handler = window.webkit?.messageHandlers?.questmarkNative;
  if (!handler?.postMessage) {
    throw new Error('questmarkNative WKScriptMessageHandler not attached');
  }
  handler.postMessage(jsonString);
}

function callNative<T = Record<string, unknown>>(
  kind: 'android' | 'desktop',
  method: string,
  args: Record<string, unknown> = {},
  opts?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<T> {
  ensureRuntimeInstalled();

  if (opts?.signal?.aborted) {
    return Promise.reject(new DOMException('İstek iptal edildi', 'AbortError'));
  }

  const id = nextCallId();
  const timeoutMs = Math.max(2000, opts?.timeoutMs ?? DEFAULT_CALL_TIMEOUT_MS);

  return new Promise<T>((resolve, reject) => {
    const cleanupAbort = () => {
      opts?.signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      const pending = pendingCalls.get(id);
      if (!pending) return;
      pendingCalls.delete(id);
      clearTimeout(pending.timer);
      cleanupAbort();
      reject(new DOMException('İstek iptal edildi', 'AbortError'));
    };

    const timer = setTimeout(() => {
      pendingCalls.delete(id);
      cleanupAbort();
      reject(new Error(`Native call "${method}" timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    pendingCalls.set(id, {
      resolve: (val) => {
        cleanupAbort();
        resolve(val as T);
      },
      reject: (err) => {
        cleanupAbort();
        reject(err);
      },
      timer,
    });

    opts?.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const payload = JSON.stringify({ id, method, args });
      postRawMessage(kind, payload);
    } catch (err) {
      pendingCalls.delete(id);
      clearTimeout(timer);
      cleanupAbort();
      reject(err);
    }
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  const SLICE = 0x4000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += SLICE) {
    const end = Math.min(bytes.length, i + SLICE);
    const sub = bytes.subarray(i, end);
    let chunkStr = '';
    for (let j = 0; j < sub.length; j += 1) {
      chunkStr += String.fromCharCode(sub[j]);
    }
    binary += chunkStr;
  }
  return btoa(binary);
}

async function blobSliceBytes(blob: Blob, start: number, end: number): Promise<Uint8Array> {
  const slice = blob.slice(start, end);
  if (typeof slice.arrayBuffer === 'function') {
    return new Uint8Array(await slice.arrayBuffer());
  }
  return await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Blob slice read failed'));
    reader.readAsArrayBuffer(slice);
  });
}

async function transferBlobToNative(
  kind: 'android' | 'desktop',
  name: string,
  data: Blob,
  mime: string,
  action: 'save' | 'share',
): Promise<{ ok: boolean; path?: string; canceled?: boolean }> {
  const beginRes = await callNative<{ handle: string }>(
    kind,
    'saveBegin',
    {
      name,
      mime: mime || data.type || 'application/octet-stream',
      totalBytes: data.size,
    },
    { timeoutMs: 30_000 },
  );

  const handle = beginRes?.handle;
  if (!handle) {
    throw new Error('Native saveBegin returned no handle');
  }

  for (let offset = 0; offset < data.size; offset += CHUNK_RAW_BYTES) {
    const end = Math.min(data.size, offset + CHUNK_RAW_BYTES);
    const chunkBytes = await blobSliceBytes(data, offset, end);
    const b64 = uint8ToBase64(chunkBytes);
    await callNative(kind, 'saveChunk', { handle, b64 }, { timeoutMs: 60_000 });
  }

  // Save panel / SAF picker can stay open while user chooses a folder
  return await callNative<{ ok: boolean; path?: string; canceled?: boolean }>(
    kind,
    'saveEnd',
    { handle, action },
    { timeoutMs: 10 * 60_000 },
  );
}

export function createNativePlatform(kind: 'android' | 'desktop'): PlatformAdapter {
  ensureRuntimeInstalled();
  const webFallback = createWebPlatform(kind);

  return {
    kind,

    async saveFile(name: string, data: Blob, mime: string): Promise<{ ok: boolean; path?: string }> {
      try {
        const res = await transferBlobToNative(kind, name, data, mime, 'save');
        if (res?.ok) {
          toast(`Kaydedildi: ${name}`, 'success');
          return { ok: true, path: res.path };
        }
        if (res?.canceled) {
          return { ok: false };
        }
        toast('Dosya kaydedilemedi.', 'error');
        return { ok: false };
      } catch (err) {
        console.error(`[platform.${kind}] saveFile failed:`, err);
        toast('Dosya kaydedilemedi.', 'error');
        return { ok: false };
      }
    },

    async shareFile(name: string, data: Blob, mime: string): Promise<void> {
      try {
        await transferBlobToNative(kind, name, data, mime, 'share');
      } catch (err) {
        console.error(`[platform.${kind}] shareFile failed:`, err);
        toast('Paylaşım başlatılamadı.', 'error');
      }
    },

    // Plain <input type="file"> on all platforms (Android QmWebChromeClient + macOS WKUIDelegate)
    pickFiles(opts: {
      accept: string[];
      multiple: boolean;
      capture?: 'environment';
    }): Promise<File[]> {
      return webFallback.pickFiles(opts);
    },

    haptic(hapticKind: 'light' | 'medium' | 'success' | 'warning'): void {
      if (kind !== 'android') return;
      void callNative(kind, 'haptic', { kind: hapticKind }, { timeoutMs: 3000 }).catch(() => {
        // Ignore haptic failure
      });
    },

    async http(req: {
      url: string;
      method: 'GET' | 'POST';
      headers: Record<string, string>;
      body?: string;
      timeoutMs: number;
      signal?: AbortSignal;
    }): Promise<{ status: number; text: string }> {
      const timeoutMs = Math.max(1000, req.timeoutMs);
      const res = await callNative<{ status: number; text: string }>(
        kind,
        'http',
        {
          url: req.url,
          method: req.method,
          headers: req.headers,
          body: req.body ?? null,
          timeoutMs,
        },
        {
          timeoutMs: timeoutMs + 5000,
          signal: req.signal,
        },
      );
      return {
        status: Number(res?.status ?? 0),
        text: typeof res?.text === 'string' ? res.text : '',
      };
    },

    async openExternal(url: string): Promise<void> {
      let safeUrl: string;
      try {
        const parsed = new URL(url.trim());
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'mailto:') {
          return;
        }
        safeUrl = parsed.toString();
      } catch {
        return;
      }
      try {
        await callNative(kind, 'openExternal', { url: safeUrl }, { timeoutMs: 5000 });
      } catch {
        await webFallback.openExternal(safeUrl);
      }
    },

    setTheme(mode: 'light' | 'dark', bg: string): void {
      webFallback.setTheme(mode, bg);
      void callNative(kind, 'setTheme', { mode, bg }, { timeoutMs: 5000 }).catch(() => {
        // Ignore theme bridge errors during early boot
      });
    },

    onBack(handler: () => boolean): () => void {
      backHandlers.push(handler);
      return () => {
        const idx = backHandlers.lastIndexOf(handler);
        if (idx >= 0) {
          backHandlers.splice(idx, 1);
        }
      };
    },

    exitApp(): void {
      void callNative(kind, 'exitApp', {}, { timeoutMs: 3000 }).catch(() => {
        // Ignore exit errors
      });
    },

    onIncomingShare(cb: (files: File[]) => void): () => void {
      ensureRuntimeInstalled();
      shareHandlers.push(cb);
      if (bufferedShareBatches.length > 0) {
        const pending = bufferedShareBatches.splice(0, bufferedShareBatches.length);
        for (const batch of pending) {
          try {
            cb(batch);
          } catch (err) {
            console.error('[platform.native] buffered onIncomingShare handler threw:', err);
          }
        }
      }
      return () => {
        const idx = shareHandlers.lastIndexOf(cb);
        if (idx >= 0) {
          shareHandlers.splice(idx, 1);
        }
      };
    },

    async requestNotificationPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
      try {
        const res = await callNative<{ status?: string; granted?: boolean }>(
          kind,
          'requestNotificationPermission',
          {},
          { timeoutMs: 15_000 },
        );
        if (res?.status === 'granted' || res?.granted === true) return 'granted';
        if (res?.status === 'denied' || res?.granted === false) return 'denied';
        if (res?.status === 'unsupported') return 'unsupported';
        return 'denied';
      } catch {
        return (await webFallback.requestNotificationPermission?.()) ?? 'unsupported';
      }
    },

    async scheduleStreakReminder(opts: {
      hour: number;
      minute: number;
      title: string;
      body: string;
    }): Promise<boolean> {
      try {
        const res = await callNative<{ ok?: boolean }>(
          kind,
          'scheduleStreakReminder',
          {
            hour: Math.max(0, Math.min(23, Math.floor(opts.hour))),
            minute: Math.max(0, Math.min(59, Math.floor(opts.minute))),
            title: opts.title,
            body: opts.body,
          },
          { timeoutMs: 5000 },
        );
        return res?.ok !== false;
      } catch {
        return false;
      }
    },

    async cancelStreakReminder(): Promise<void> {
      try {
        await callNative(kind, 'cancelStreakReminder', {}, { timeoutMs: 5000 });
      } catch {
        // Ignore if native shell does not implement notification cancellation yet
      }
    },
  };
}
