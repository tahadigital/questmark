import type { AiProvider, AiRequest, AiResponse, HttpRequestSpec, HttpTransport, ProviderConfig } from '../types';
import { DEFAULT_HTTP_TIMEOUT_MS, sendHttpWithRetry } from './httpHelper';

const DEFAULT_BASE = 'https://api.anthropic.com';
const ANTHROPIC_VERSION = '2023-06-01';

export function buildAnthropicRequest(req: AiRequest, cfg: ProviderConfig): HttpRequestSpec {
  const base = (cfg.baseUrl?.trim() || DEFAULT_BASE).replace(/\/+$/, '');
  const url = `${base}/v1/messages`;

  const messages = req.messages.map((m) => {
    const content: Record<string, unknown>[] = [];
    if (m.images?.length) {
      for (const img of m.images) {
        content.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: img.mime,
            data: img.base64,
          },
        });
      }
    }
    if (m.text) {
      content.push({ type: 'text', text: m.text });
    }
    return {
      role: m.role,
      content: content.length === 1 && !m.images?.length ? m.text : content,
    };
  });

  const payload: Record<string, unknown> = {
    model: cfg.model?.trim() || 'claude-haiku-4-5-20251001',
    max_tokens: req.maxTokens,
    temperature: req.temperature,
    messages,
  };
  if (req.system.trim()) {
    payload.system = req.system;
  }

  return {
    url,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': cfg.apiKey.trim(),
      'anthropic-version': ANTHROPIC_VERSION,
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(payload),
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    signal: req.signal,
  };
}

function parseAnthropicResponse(text: string): AiResponse {
  const parsed = JSON.parse(text);
  const blocks = parsed?.content;
  const outText = Array.isArray(blocks)
    ? blocks
        .filter((b: { type?: unknown }) => b?.type === 'text')
        .map((b: { text?: unknown }) => (typeof b?.text === 'string' ? b.text : ''))
        .join('')
        .trim()
    : '';
  const usage = parsed?.usage;
  return {
    text: outText,
    usage: usage
      ? {
          input: Number(usage.input_tokens ?? 0),
          output: Number(usage.output_tokens ?? 0),
        }
      : undefined,
  };
}

export const anthropicProvider: AiProvider = {
  id: 'anthropic',
  label: 'Anthropic Claude',
  shortDesc: 'Güçlü Türkçe açıklama ve adım adım akıl yürütme',
  supportsVision: true,
  needsKey: true,
  defaultModel: 'claude-haiku-4-5-20251001',
  suggestedModels: ['claude-haiku-4-5-20251001', 'claude-sonnet-4-20250514'],
  defaultBaseUrl: DEFAULT_BASE,

  async complete(req: AiRequest, cfg: ProviderConfig, transport?: HttpTransport): Promise<AiResponse> {
    const httpReq = buildAnthropicRequest(req, cfg);
    const res = await sendHttpWithRetry(httpReq, transport);
    return parseAnthropicResponse(res.text);
  },

  async listModels(cfg: ProviderConfig, transport?: HttpTransport): Promise<string[]> {
    const base = (cfg.baseUrl?.trim() || DEFAULT_BASE).replace(/\/+$/, '');
    const res = await sendHttpWithRetry(
      {
        url: `${base}/v1/models`,
        method: 'GET',
        headers: {
          'x-api-key': cfg.apiKey.trim(),
          'anthropic-version': ANTHROPIC_VERSION,
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        timeoutMs: 15_000,
      },
      transport,
    );
    const parsed = JSON.parse(res.text);
    const data: unknown[] = Array.isArray(parsed?.data) ? parsed.data : [];
    return data
      .map((m) => (m && typeof (m as { id?: unknown }).id === 'string' ? (m as { id: string }).id : ''))
      .filter(Boolean)
      .slice(0, 30);
  },

  async test(cfg: ProviderConfig, transport?: HttpTransport) {
    if (!cfg.apiKey.trim()) {
      return { ok: false, message: 'Anthropic API anahtarı girilmedi.' };
    }
    const start = Date.now();
    try {
      const res = await this.complete(
        {
          system: 'Kısa yanıt ver.',
          messages: [{ role: 'user', text: 'Sadece "Tamam" yaz.' }],
          json: false,
          maxTokens: 16,
          temperature: 0,
        },
        cfg,
        transport,
      );
      const latencyMs = Date.now() - start;
      return {
        ok: true,
        latencyMs,
        message: `Bağlantı başarılı (${latencyMs} ms) — ${cfg.model || this.defaultModel}: "${res.text.slice(0, 40)}"`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Bağlantı başarısız.',
      };
    }
  },
};
