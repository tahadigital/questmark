import { getBlob } from '../core/db/blobs';
import { AiCache } from '../core/db/repos';
import { blobToBase64, downscale } from '../core/image/imageUtils';
import { getSettings } from '../core/settings';
import type { AiHintPack, AiProviderId, AiSettings, Question } from '../core/types';
import { buildOfflineHintPack } from './offline/hintBank';
import { AiParseError, parseHintPackResponse } from './parser';
import {
  buildHintPackUserPrompt,
  buildStepExplainPrompt,
  JSON_REPAIR_PROMPT,
  SOCRATIC_SYSTEM_PROMPT,
} from './prompts';
import { anthropicProvider } from './providers/anthropic';
import { customProvider } from './providers/custom';
import { geminiProvider } from './providers/gemini';
import { offlineProvider } from './providers/offline';
import { openaiProvider } from './providers/openai';
import { openrouterProvider } from './providers/openrouter';
import type { AiImagePart, AiMessage, AiProvider, HttpTransport, ProviderConfig } from './types';

export const AI_PROVIDERS: Record<AiProviderId, AiProvider> = {
  gemini: geminiProvider,
  openai: openaiProvider,
  anthropic: anthropicProvider,
  openrouter: openrouterProvider,
  custom: customProvider,
  offline: offlineProvider,
};

export const AI_PROVIDER_LIST: AiProvider[] = [
  geminiProvider,
  openaiProvider,
  anthropicProvider,
  openrouterProvider,
  customProvider,
  offlineProvider,
];

export function getProvider(id: AiProviderId): AiProvider {
  return AI_PROVIDERS[id] ?? offlineProvider;
}

export function cacheKeyFor(questionId: string, providerId: AiProviderId, model: string): string {
  return `${questionId}:${providerId}:${model}`;
}

async function prepareQuestionImages(q: Question): Promise<AiImagePart[]> {
  const parts: AiImagePart[] = [];
  for (const blobId of q.imageIds.slice(0, 2)) {
    try {
      const stored = await getBlob(blobId);
      if (!stored) continue;
      let targetBlob = stored.data;
      try {
        targetBlob = await downscale(stored.data, 1280, 0.8, 'image/jpeg');
      } catch {
        // Fallback to raw blob if createImageBitmap / canvas is unavailable (e.g., jsdom tests)
      }
      const base64 = await blobToBase64(targetBlob);
      if (base64) {
        parts.push({
          mime: targetBlob.type || stored.mime || 'image/jpeg',
          base64,
        });
      }
    } catch {
      // Continue without image if reading/encoding fails
    }
  }
  return parts;
}

export interface GetHintPackOptions {
  force?: boolean;
  signal?: AbortSignal;
  /** Optional overrides for testing */
  aiSettings?: AiSettings;
  transport?: HttpTransport;
}

export interface GetHintPackResult {
  pack: AiHintPack;
  offline: boolean;
  fromCache: boolean;
  error?: string;
}

/**
 * Fetches a structured Turkish Socratic AiHintPack for a question (§8.1, §14 A12):
 * 1. Returns cached AiHintPack from IndexedDB (`AiCache`) at $0 cost if available.
 * 2. If offline mode or missing API key for keyed provider -> instant offline hintBank pack.
 * 3. Sends single structured JSON call via active provider (`platform.http`);
 *    retries once with repair prompt on malformed JSON.
 * 4. Caches successful AI pack; falls back gracefully to offline hintBank on any network/parse error.
 */
export async function getHintPack(
  q: Question,
  opts: GetHintPackOptions = {},
): Promise<GetHintPackResult> {
  const aiSettings = opts.aiSettings ?? (await getSettings()).ai;
  const activeId = aiSettings.activeProvider;

  if (activeId === 'offline') {
    return {
      pack: buildOfflineHintPack(q),
      offline: true,
      fromCache: false,
    };
  }

  const provider = getProvider(activeId);
  const entry = aiSettings.providers[activeId];
  const cfg: ProviderConfig = {
    apiKey: entry?.apiKey ?? '',
    model: entry?.model?.trim() || provider.defaultModel,
    baseUrl: entry?.baseUrl?.trim() || provider.defaultBaseUrl,
  };

  if (provider.needsKey && !cfg.apiKey.trim()) {
    return {
      pack: buildOfflineHintPack(q),
      offline: true,
      fromCache: false,
      error: `${provider.label} için API anahtarı girilmemiş — çevrimdışı rehber kullanılıyor.`,
    };
  }

  const key = cacheKeyFor(q.id, activeId, cfg.model);
  if (!opts.force) {
    const cached = await AiCache.get(key);
    if (cached) {
      return {
        pack: cached,
        offline: false,
        fromCache: true,
      };
    }
  }

  try {
    const images =
      aiSettings.sendImages && provider.supportsVision ? await prepareQuestionImages(q) : [];

    const userMessage: AiMessage = {
      role: 'user',
      text: buildHintPackUserPrompt(q),
      images: images.length > 0 ? images : undefined,
    };

    const firstRes = await provider.complete(
      {
        system: SOCRATIC_SYSTEM_PROMPT,
        messages: [userMessage],
        json: true,
        maxTokens: 1400,
        temperature: aiSettings.temperature ?? 0.3,
        signal: opts.signal,
      },
      cfg,
      opts.transport,
    );

    let pack: AiHintPack;
    try {
      pack = parseHintPackResponse(firstRes.text, {
        questionId: q.id,
        providerId: activeId,
        model: cfg.model,
      });
    } catch (parseErr) {
      if (!(parseErr instanceof AiParseError)) throw parseErr;

      // §8.2: retry once with explicit JSON repair prompt
      const retryRes = await provider.complete(
        {
          system: SOCRATIC_SYSTEM_PROMPT,
          messages: [
            userMessage,
            { role: 'assistant', text: firstRes.text || '{}' },
            { role: 'user', text: JSON_REPAIR_PROMPT },
          ],
          json: true,
          maxTokens: 1400,
          temperature: 0.1,
          signal: opts.signal,
        },
        cfg,
        opts.transport,
      );

      pack = parseHintPackResponse(retryRes.text, {
        questionId: q.id,
        providerId: activeId,
        model: cfg.model,
      });
    }

    await AiCache.put(pack);
    return {
      pack,
      offline: false,
      fromCache: false,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'AI bağlantısı kurulamadı';
    return {
      pack: buildOfflineHintPack(q),
      offline: true,
      fromCache: false,
      error: `${reason} — çevrimdışı rehbere geçildi.`,
    };
  }
}

/**
 * Optional follow-up explanation on a specific step (§8.1).
 */
export async function explainStep(
  q: Question,
  pack: AiHintPack,
  stepIndex: number,
  userQuestion: string,
  opts?: { aiSettings?: AiSettings; transport?: HttpTransport; signal?: AbortSignal },
): Promise<string> {
  const aiSettings = opts?.aiSettings ?? (await getSettings()).ai;
  const activeId = aiSettings.activeProvider;
  const step = pack.steps[stepIndex];

  if (activeId === 'offline') {
    return step
      ? `Çevrimdışı özet (${step.title}): ${step.body} Bu adımı kendi kaleminle tekrar yazıp ara değerleri kontrol et.`
      : 'Çevrimdışı modda ek soru yanıtı kullanılamıyor; Ayarlar → AI Çözüm Rehberi bölümünden bir sağlayıcı bağlayabilirsin.';
  }

  const provider = getProvider(activeId);
  const entry = aiSettings.providers[activeId];
  const cfg: ProviderConfig = {
    apiKey: entry?.apiKey ?? '',
    model: entry?.model?.trim() || provider.defaultModel,
    baseUrl: entry?.baseUrl?.trim() || provider.defaultBaseUrl,
  };

  if (provider.needsKey && !cfg.apiKey.trim()) {
    return step
      ? `${step.title}: ${step.body}`
      : 'API anahtarı eksik olduğu için ek açıklama alınamadı.';
  }

  const res = await provider.complete(
    {
      system:
        'Sen YKS öğrencisine yardım eden sabırlı bir öğretmensin. LaTeX kullanma, Unicode matematik sembolleri kullan, kısa ve net Türkçe açıkla.',
      messages: [
        {
          role: 'user',
          text: buildStepExplainPrompt(q, pack, stepIndex, userQuestion),
        },
      ],
      json: false,
      maxTokens: 350,
      temperature: aiSettings.temperature ?? 0.3,
      signal: opts?.signal,
    },
    cfg,
    opts?.transport,
  );

  return res.text.trim();
}
