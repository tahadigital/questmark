import type { AiProvider, AiRequest, AiResponse, HttpRequestSpec, HttpTransport, ProviderConfig } from '../types';
import { DEFAULT_HTTP_TIMEOUT_MS, sendHttpWithRetry } from './httpHelper';

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com';

export function buildGeminiRequest(req: AiRequest, cfg: ProviderConfig): HttpRequestSpec {
  const base = (cfg.baseUrl?.trim() || DEFAULT_BASE).replace(/\/+$/, '');
  const model = (cfg.model?.trim() || 'gemini-2.5-flash').replace(/^models\//, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const contents = req.messages.map((m) => {
    const parts: Record<string, unknown>[] = [];
    if (m.text) {
      parts.push({ text: m.text });
    }
    if (m.images?.length) {
      for (const img of m.images) {
        parts.push({
          inline_data: {
            mime_type: img.mime,
            data: img.base64,
          },
        });
      }
    }
    return {
      role: m.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });

  const generationConfig: Record<string, unknown> = {
    temperature: req.temperature,
    maxOutputTokens: req.maxTokens,
  };
  if (req.json) {
    generationConfig.responseMimeType = 'application/json';
  }

  const payload: Record<string, unknown> = {
    contents,
    generationConfig,
  };
  if (req.system.trim()) {
    payload.system_instruction = {
      parts: [{ text: req.system }],
    };
  }

  return {
    url,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cfg.apiKey.trim(),
    },
    body: JSON.stringify(payload),
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    signal: req.signal,
  };
}

function parseGeminiResponse(text: string): AiResponse {
  const parsed = JSON.parse(text);
  const parts = parsed?.candidates?.[0]?.content?.parts;
  const outText = Array.isArray(parts)
    ? parts
        .map((p: { text?: unknown }) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim()
    : '';
  const usageMeta = parsed?.usageMetadata;
  return {
    text: outText,
    usage: usageMeta
      ? {
          input: Number(usageMeta.promptTokenCount ?? 0),
          output: Number(usageMeta.candidatesTokenCount ?? 0),
        }
      : undefined,
  };
}

export const geminiProvider: AiProvider = {
  id: 'gemini',
  label: 'Google Gemini',
  shortDesc: 'Hızlı görsel anlama ve düşük maliyetli Sokratik rehber',
  supportsVision: true,
  needsKey: true,
  defaultModel: 'gemini-2.5-flash',
  suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  defaultBaseUrl: DEFAULT_BASE,

  async complete(req: AiRequest, cfg: ProviderConfig, transport?: HttpTransport): Promise<AiResponse> {
    const httpReq = buildGeminiRequest(req, cfg);
    const res = await sendHttpWithRetry(httpReq, transport);
    return parseGeminiResponse(res.text);
  },

  async listModels(cfg: ProviderConfig, transport?: HttpTransport): Promise<string[]> {
    const base = (cfg.baseUrl?.trim() || DEFAULT_BASE).replace(/\/+$/, '');
    const res = await sendHttpWithRetry(
      {
        url: `${base}/v1beta/models`,
        method: 'GET',
        headers: {
          'x-goog-api-key': cfg.apiKey.trim(),
        },
        timeoutMs: 15_000,
      },
      transport,
    );
    const parsed = JSON.parse(res.text);
    const list: unknown[] = Array.isArray(parsed?.models) ? parsed.models : [];
    return list
      .filter((m): m is { name: string; supportedGenerationMethods?: string[] } =>
        Boolean(m && typeof (m as { name?: unknown }).name === 'string'),
      )
      .filter(
        (m) =>
          !m.supportedGenerationMethods ||
          m.supportedGenerationMethods.includes('generateContent'),
      )
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((name) => name.includes('gemini'))
      .slice(0, 30);
  },

  async test(cfg: ProviderConfig, transport?: HttpTransport) {
    if (!cfg.apiKey.trim()) {
      return { ok: false, message: 'Gemini API anahtarı girilmedi.' };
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
