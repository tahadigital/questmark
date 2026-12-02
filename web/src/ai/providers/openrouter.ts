import type { AiProvider, AiRequest, AiResponse, HttpRequestSpec, HttpTransport, ProviderConfig } from '../types';
import { AiHttpError, sendHttpWithRetry } from './httpHelper';
import { buildOpenAiRequest, listOpenAiStyleModels, parseOpenAiResponse } from './openai';

const DEFAULT_BASE = 'https://openrouter.ai/api/v1';
const EXTRA_HEADERS = {
  'HTTP-Referer': 'https://questmark.pages.dev',
  'X-Title': 'Questmark',
};

export function buildOpenRouterRequest(
  req: AiRequest,
  cfg: ProviderConfig,
  includeJsonFormat = true,
): HttpRequestSpec {
  return buildOpenAiRequest(req, {
    ...cfg,
    model: cfg.model?.trim() || 'google/gemini-2.5-flash',
    baseUrl: cfg.baseUrl?.trim() || DEFAULT_BASE,
  }, {
    defaultBase: DEFAULT_BASE,
    extraHeaders: EXTRA_HEADERS,
    includeJsonFormat,
  });
}

export const openrouterProvider: AiProvider = {
  id: 'openrouter',
  label: 'OpenRouter',
  shortDesc: 'Tek anahtarla Gemini, Claude, GPT ve açık modellere erişim',
  supportsVision: true,
  needsKey: true,
  defaultModel: 'google/gemini-2.5-flash',
  suggestedModels: [
    'google/gemini-2.5-flash',
    'openai/gpt-4o-mini',
    'anthropic/claude-haiku-4.5',
    'qwen/qwen2.5-vl-72b-instruct',
  ],
  defaultBaseUrl: DEFAULT_BASE,

  async complete(req: AiRequest, cfg: ProviderConfig, transport?: HttpTransport): Promise<AiResponse> {
    const httpReq = buildOpenRouterRequest(req, cfg, true);
    try {
      const res = await sendHttpWithRetry(httpReq, transport);
      return parseOpenAiResponse(res.text);
    } catch (err) {
      // Some OpenRouter models reject response_format: json_object -> retry once without it
      if (req.json && err instanceof AiHttpError && (err.status === 400 || err.status === 422)) {
        const fallbackReq = buildOpenRouterRequest(req, cfg, false);
        const res = await sendHttpWithRetry(fallbackReq, transport);
        return parseOpenAiResponse(res.text);
      }
      throw err;
    }
  },

  async listModels(cfg: ProviderConfig, transport?: HttpTransport): Promise<string[]> {
    return listOpenAiStyleModels(
      cfg.baseUrl?.trim() || DEFAULT_BASE,
      cfg.apiKey,
      EXTRA_HEADERS,
      transport,
    );
  },

  async test(cfg: ProviderConfig, transport?: HttpTransport) {
    if (!cfg.apiKey.trim()) {
      return { ok: false, message: 'OpenRouter API anahtarı girilmedi.' };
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
