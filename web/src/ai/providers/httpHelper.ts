import { platform } from '../../core/platform';
import type { HttpRequestSpec, HttpResponseSpec, HttpTransport } from '../types';

export const DEFAULT_HTTP_TIMEOUT_MS = 45_000;
const RETRY_DELAY_MS = 1_500;

export class AiHttpError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string, message?: string) {
    super(message ?? `HTTP ${status}: ${body.slice(0, 200)}`);
    this.name = 'AiHttpError';
    this.status = status;
    this.body = body;
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const id = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Default HTTP transport uses `platform.http` (native CORS-free bridge on Android/macOS,
 * fetch on web). Falls back to global `fetch` if `platform.http` is unavailable.
 */
export async function defaultHttpTransport(req: HttpRequestSpec): Promise<HttpResponseSpec> {
  if (platform && typeof platform.http === 'function') {
    return platform.http(req);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs);
  const onAbort = () => controller.abort();
  req.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      signal: controller.signal,
    });
    const text = await res.text();
    return { status: res.status, text };
  } finally {
    clearTimeout(timer);
    req.signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Sends an HTTP request with 1 automatic retry on 429 or 5xx (1.5 s backoff), abortable (§8.1).
 */
export async function sendHttpWithRetry(
  req: HttpRequestSpec,
  transport: HttpTransport = defaultHttpTransport,
  retryDelayMs: number = RETRY_DELAY_MS,
): Promise<HttpResponseSpec> {
  let attempt = 0;
  while (true) {
    if (req.signal?.aborted) {
      throw new DOMException('İstek iptal edildi', 'AbortError');
    }

    const res = await transport(req);
    if (res.status >= 200 && res.status < 300) {
      return res;
    }

    const retryable = res.status === 429 || (res.status >= 500 && res.status < 600);
    if (retryable && attempt === 0) {
      attempt += 1;
      await sleep(retryDelayMs, req.signal);
      continue;
    }

    throw new AiHttpError(res.status, res.text, formatHttpError(res.status, res.text));
  }
}

function formatHttpError(status: number, text: string): string {
  if (status === 401 || status === 403) {
    return `Kimlik doğrulama hatası (HTTP ${status}). API anahtarını kontrol edin.`;
  }
  if (status === 404) {
    return `Uç nokta veya model bulunamadı (HTTP 404). Model adını ve adresini kontrol edin.`;
  }
  if (status === 429) {
    return `İstek limiti aşıldı (HTTP 429). Kısa süre sonra tekrar deneyin.`;
  }
  let detail = '';
  try {
    const parsed = JSON.parse(text);
    const msg =
      parsed?.error?.message ??
      parsed?.message ??
      (typeof parsed?.error === 'string' ? parsed.error : '');
    if (typeof msg === 'string' && msg.trim()) {
      detail = ` — ${msg.trim().slice(0, 160)}`;
    }
  } catch {
    if (text.trim()) detail = ` — ${text.trim().slice(0, 140)}`;
  }
  return `Sunucu hatası (HTTP ${status})${detail}`;
}
