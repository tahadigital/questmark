import type { AiProvider, AiRequest, AiResponse, HttpRequestSpec, HttpTransport, ProviderConfig } from '../types';
import { AiHttpError, sendHttpWithRetry } from './httpHelper';
import { buildOpenAiRequest, listOpenAiStyleModels, parseOpenAiResponse } from './openai';

export const OLLAMA_DEFAULT_BASE = 'http://127.0.0.1:11434/v1';
export const LM_STUDIO_DEFAULT_BASE = 'http://127.0.0.1:1234/v1';

export function buildCustomRequest(
  req: AiRequest,
  cfg: ProviderConfig,
  includeJsonFormat = true,
): HttpRequestSpec {
  return buildOpenAiRequest(
    req,
    {
      ...cfg,
      model: cfg.model?.trim() || 'qwen2.5vl',
      baseUrl: cfg.baseUrl?.trim() || OLLAMA_DEFAULT_BASE,
    },
    {
      defaultBase: OLLAMA_DEFAULT_BASE,
      includeJsonFormat,
    },
  );
}

export const customProvider: AiProvider = {
  id: 'custom',
  label: 'Özel Uç Nokta (Ollama / OpenAI Uyumlu)',
  shortDesc: 'Yerel Ollama, LM Studio veya kendi OpenAI-uyumlu sunucun',
  supportsVision: true,
  needsKey: false,
  defaultModel: 'qwen2.5vl',
  suggestedModels: ['qwen2.5vl', 'gemma3:12b', 'llama3.2-vision', 'mistral'],
  defaultBaseUrl: OLLAMA_DEFAULT_BASE,

  async complete(req: AiRequest, cfg: ProviderConfig, transport?: HttpTransport): Promise<AiResponse> {
    const httpReq = buildCustomRequest(req, cfg, true);
    try {
      const res = await sendHttpWithRetry(httpReq, transport);
      return parseOpenAiResponse(res.text);
    } catch (err) {
      // Many local OpenAI-compatible servers don't support response_format: json_object
      if (req.json && err instanceof AiHttpError && (err.status === 400 || err.status === 422)) {
        const fallbackReq = buildCustomRequest(req, cfg, false);
        const res = await sendHttpWithRetry(fallbackReq, transport);
        return parseOpenAiResponse(res.text);
      }
      throw err;
    }
  },

  async listModels(cfg: ProviderConfig, transport?: HttpTransport): Promise<string[]> {
    return listOpenAiStyleModels(
      cfg.baseUrl?.trim() || OLLAMA_DEFAULT_BASE,
      cfg.apiKey,
      undefined,
      transport,
    );
  },

  async test(cfg: ProviderConfig, transport?: HttpTransport) {
    const base = cfg.baseUrl?.trim() || OLLAMA_DEFAULT_BASE;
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
        { ...cfg, baseUrl: base },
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
        message: err instanceof Error ? err.message : 'Özel uç noktaya bağlanılamadı.',
      };
    }
  },
};
