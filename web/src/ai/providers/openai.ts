import type { AiMessage, AiProvider, AiRequest, AiResponse, HttpRequestSpec, HttpTransport, ProviderConfig } from '../types';
import { DEFAULT_HTTP_TIMEOUT_MS, sendHttpWithRetry } from './httpHelper';

const DEFAULT_BASE = 'https://api.openai.com/v1';

export function toOpenAiMessages(system: string, messages: AiMessage[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  if (system.trim()) {
    out.push({ role: 'system', content: system });
  }
  for (const m of messages) {
    if (m.images && m.images.length > 0) {
      const content: Record<string, unknown>[] = [];
      if (m.text) {
        content.push({ type: 'text', text: m.text });
      }
      for (const img of m.images) {
        content.push({
          type: 'image_url',
          image_url: {
            url: `data:${img.mime};base64,${img.base64}`,
          },
        });
      }
      out.push({ role: m.role, content });
    } else {
      out.push({ role: m.role, content: m.text });
    }
  }
  return out;
}

export function buildOpenAiRequest(
  req: AiRequest,
  cfg: ProviderConfig,
  opts?: { defaultBase?: string; extraHeaders?: Record<string, string>; includeJsonFormat?: boolean },
): HttpRequestSpec {
  const base = (cfg.baseUrl?.trim() || opts?.defaultBase || DEFAULT_BASE).replace(/\/+$/, '');
  const url = `${base}/chat/completions`;

  const payload: Record<string, unknown> = {
    model: cfg.model?.trim() || 'gpt-4o-mini',
    messages: toOpenAiMessages(req.system, req.messages),
    temperature: req.temperature,
    max_tokens: req.maxTokens,
  };

  if (req.json && opts?.includeJsonFormat !== false) {
    payload.response_format = { type: 'json_object' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts?.extraHeaders ?? {}),
  };
  if (cfg.apiKey.trim()) {
    headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
  }

  return {
    url,
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    signal: req.signal,
  };
}

export function parseOpenAiResponse(text: string): AiResponse {
  const parsed = JSON.parse(text);
  const content = parsed?.choices?.[0]?.message?.content;
  let outText = '';
  if (typeof content === 'string') {
    outText = content.trim();
  } else if (Array.isArray(content)) {
    outText = content
      .map((part: { text?: unknown }) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  const usage = parsed?.usage;
  return {
    text: outText,
    usage: usage
      ? {
          input: Number(usage.prompt_tokens ?? 0),
          output: Number(usage.completion_tokens ?? 0),
        }
      : undefined,
  };
}

export async function listOpenAiStyleModels(
  base: string,
  apiKey: string,
  extraHeaders?: Record<string, string>,
  transport?: HttpTransport,
): Promise<string[]> {
  const cleanBase = base.replace(/\/+$/, '');
  const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
  if (apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  const res = await sendHttpWithRetry(
    {
      url: `${cleanBase}/models`,
      method: 'GET',
      headers,
      timeoutMs: 15_000,
    },
    transport,
  );
  const parsed = JSON.parse(res.text);
  const data: unknown[] = Array.isArray(parsed?.data) ? parsed.data : [];
  return data
    .map((m) => (m && typeof (m as { id?: unknown }).id === 'string' ? (m as { id: string }).id : ''))
    .filter(Boolean)
    .sort()
    .slice(0, 60);
}

export const openaiProvider: AiProvider = {
  id: 'openai',
  label: 'OpenAI',
  shortDesc: 'GPT-4o / GPT-4.1 ailesi ile görsel destekli çözüm rehberi',
  supportsVision: true,
  needsKey: true,
  defaultModel: 'gpt-4o-mini',
  suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
  defaultBaseUrl: DEFAULT_BASE,

  async complete(req: AiRequest, cfg: ProviderConfig, transport?: HttpTransport): Promise<AiResponse> {
    const httpReq = buildOpenAiRequest(req, cfg);
    const res = await sendHttpWithRetry(httpReq, transport);
    return parseOpenAiResponse(res.text);
  },

  async listModels(cfg: ProviderConfig, transport?: HttpTransport): Promise<string[]> {
    const all = await listOpenAiStyleModels(
      cfg.baseUrl?.trim() || DEFAULT_BASE,
      cfg.apiKey,
      undefined,
      transport,
    );
    const filtered = all.filter((id) => /^(gpt-|o1|o3|o4|chatgpt)/i.test(id));
    return filtered.length > 0 ? filtered : all;
  },

  async test(cfg: ProviderConfig, transport?: HttpTransport) {
    if (!cfg.apiKey.trim()) {
      return { ok: false, message: 'OpenAI API anahtarı girilmedi.' };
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
