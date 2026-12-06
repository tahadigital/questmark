import { getProvider } from '../../ai/service';
import type { HttpTransport, ProviderConfig } from '../../ai/types';
import type { AiProviderId, AiSettings, Settings } from '../types';
import {
  CURRICULUM_METADATA,
  type CurriculumStage,
  type CurriculumSystem,
  type CurriculumTopic,
} from './maarifCurriculum';
import type { QuizDifficulty, TopicQuizQuestion } from './topicQuizBank';

export type AiSettingsLike = Pick<Settings, 'ai'> | { ai: AiSettings } | null | undefined;

export interface AiQuizTopicInput {
  id: string;
  subjectId: string;
  name: string;
  stage?: CurriculumStage;
  theme?: string;
  maarifNote?: string;
}

export interface GenerateAiQuizParams {
  settings: AiSettingsLike;
  topic: CurriculumTopic | AiQuizTopicInput;
  subjectName: string;
  system: CurriculumSystem;
  difficulty: QuizDifficulty;
  count?: number;
  existingStems?: string[];
  signal?: AbortSignal;
  transport?: HttpTransport;
}

export type AiQuizGenerateFailureReason =
  | 'offline'
  | 'missing_key'
  | 'parse_error'
  | 'network_error'
  | 'aborted';

export type AiQuizGenerateResult =
  | {
      ok: true;
      questions: TopicQuizQuestion[];
      providerId: AiProviderId;
      model: string;
    }
  | {
      ok: false;
      reason: AiQuizGenerateFailureReason;
      message: string;
    };

export class AiQuizParseError extends Error {
  readonly rawText: string;

  constructor(message: string, rawText: string) {
    super(message);
    this.name = 'AiQuizParseError';
    this.rawText = rawText;
  }
}

export interface AiQuizAvailability {
  available: boolean;
  reason?: 'offline' | 'missing_key';
  providerId: AiProviderId;
  providerLabel: string;
  message: string;
}

export function getAiQuizAvailability(settings: AiSettingsLike): AiQuizAvailability {
  const ai = settings?.ai;
  if (!ai || ai.activeProvider === 'offline') {
    return {
      available: false,
      reason: 'offline',
      providerId: 'offline',
      providerLabel: 'Çevrimdışı Rehber',
      message:
        'Çevrimdışı mod aktif. AI ile ek soru üretmek için Ayarlar → AI bölümünden kendi API anahtarınızla (BYOK) bir sağlayıcı bağlayabilirsiniz.',
    };
  }

  const provider = getProvider(ai.activeProvider);
  if (provider.id === 'offline') {
    return {
      available: false,
      reason: 'offline',
      providerId: 'offline',
      providerLabel: provider.label,
      message:
        'Çevrimdışı mod aktif. AI ile ek soru üretmek için Ayarlar → AI bölümünden bir sağlayıcı seçin.',
    };
  }

  const entry = ai.providers?.[ai.activeProvider];
  const apiKey = entry?.apiKey?.trim() ?? '';
  if (provider.needsKey && !apiKey) {
    return {
      available: false,
      reason: 'missing_key',
      providerId: ai.activeProvider,
      providerLabel: provider.label,
      message: `${provider.label} için API anahtarı girilmemiş. Ayarlar → AI bölümünden anahtarınızı ekleyin.`,
    };
  }

  return {
    available: true,
    providerId: ai.activeProvider,
    providerLabel: provider.label,
    message: `${provider.label} (${entry?.model?.trim() || provider.defaultModel}) ile ek soru üretmeye hazır.`,
  };
}

export function canGenerateAiQuiz(settings: AiSettingsLike): boolean {
  return getAiQuizAvailability(settings).available;
}

const QUIZ_SYSTEM_PROMPT = [
  'Sen Türkiye Yüzyılı Maarif Modeli (YKS 2028+) ve ÖSYM YKS soru yazım standartlarına hâkim kıdemli bir Türk lise öğretmenisin.',
  'Sadece geçerli JSON döndür; açıklama veya markdown metni ekleme.',
  'LaTeX ($...$, \\frac vb.) KULLANMA; yalnızca düz metin ve Unicode matematik sembolleri (², ³, √, π, ≤, ≥, ≠, →, ·) kullan.',
  'Her sorunun tek bir tartışmasız doğru cevabı olmalı; hesaplama, birim ve bilimsel doğruluktan %100 emin ol.',
].join(' ');

export function buildAiQuizPrompts(params: {
  topic: CurriculumTopic | AiQuizTopicInput;
  subjectName: string;
  system: CurriculumSystem;
  difficulty: QuizDifficulty;
  count: number;
  existingStems?: string[];
}): { system: string; user: string } {
  const { topic, subjectName, system, difficulty, count, existingStems = [] } = params;
  const curriculumTitle = CURRICULUM_METADATA[system].title;
  const difficultyGuide =
    difficulty === 'easy'
      ? 'BASİT TEKRAR seviyesi: Temel kavram, tanım ve tek/iki adımlı doğrudan uygulama soruları.'
      : 'ZOR / ÖSYM-MAARİF seviyesi: Çok adımlı yorum, bağlam/senaryo temelli analiz, güçlü çeldiriciler ve her soruda net bir "trapNote" (sık yapılan tuzak uyarısı).';

  const avoidBlock =
    existingStems.length > 0
      ? `\nAşağıdaki mevcut soru köklerini veya çok benzerlerini TEKRARLAMA:\n${existingStems
          .slice(0, 8)
          .map((s, i) => `${i + 1}. ${s.slice(0, 140)}`)
          .join('\n')}`
      : '';

  const themeLine = topic.theme ? `Tema / Ünite: ${topic.theme}` : '';
  const noteLine = topic.maarifNote ? `Müfredat Notu: ${topic.maarifNote}` : '';
  const langLine =
    topic.subjectId === 'ydt-ing'
      ? 'YDT İngilizce için soru kökü ve şıkları ÖSYM YDT formatında İngilizce (çeviri sorusu değilse), "explanation" ve "trapNote" alanlarını kısa ve net Türkçe/İngilizce açıkla.'
      : 'Tüm soru kökleri, şıklar, çözümler ve tuzak notları duru ve hatasız Türkçe olsun.';

  const user = [
    `Müfredat: ${curriculumTitle}`,
    `Ders: ${subjectName}`,
    `Konu: ${topic.name}`,
    themeLine,
    noteLine,
    `Seviye: ${difficultyGuide}`,
    `Soru Sayısı: Tam olarak ${count} adet özgün 5 şıklı (A-E) soru üret.`,
    langLine,
    avoidBlock,
    '',
    'ÇIKTI FORMATI (yalnızca bu JSON nesnesini döndür):',
    '{',
    '  "questions": [',
    '    {',
    '      "stem": "Soru kökü",',
    '      "choices": ["A şıkkı metni", "B şıkkı metni", "C şıkkı metni", "D şıkkı metni", "E şıkkı metni"],',
    '      "correctIndex": 0,',
    '      "explanation": "Kısa ve net çözüm açıklaması",',
    '      "trapNote": "Opsiyonel tuzak uyarısı (zor sorularda zorunlu)"',
    '    }',
    '  ]',
    '}',
    'Not: choices dizisi tam 5 boş olmayan metinden oluşmalı, şıkların başına "A)" gibi harf koyma; correctIndex 0 ile 4 arasında tam sayı olmalı.',
  ]
    .filter(Boolean)
    .join('\n');

  return { system: QUIZ_SYSTEM_PROMPT, user };
}

const QUIZ_JSON_REPAIR_PROMPT =
  'Önceki yanıtın geçerli JSON değildi veya şemaya uymuyordu. Yalnızca {"questions":[{"stem":"...","choices":["...","...","...","...","..."],"correctIndex":0,"explanation":"...","trapNote":"..."}]} formatında geçerli JSON döndür.';

/**
 * Extracts the first balanced JSON array `[...]` or object `{...}` from raw LLM output,
 * stripping optional markdown code fences (` ```json ... ``` `).
 */
export function extractJsonPayload(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AiQuizParseError('Yapay zekâdan boş yanıt alındı.', raw);
  }

  const fenceMatch = trimmed.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstObj = candidate.indexOf('{');
  const firstArr = candidate.indexOf('[');
  let start = -1;
  let openCh: '{' | '[' = '{';
  let closeCh: '}' | ']' = '}';

  if (firstArr !== -1 && (firstObj === -1 || firstArr < firstObj)) {
    start = firstArr;
    openCh = '[';
    closeCh = ']';
  } else if (firstObj !== -1) {
    start = firstObj;
    openCh = '{';
    closeCh = '}';
  } else {
    throw new AiQuizParseError('Yanıtta geçerli bir JSON verisi bulunamadı.', raw);
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === openCh) {
      depth += 1;
    } else if (ch === closeCh) {
      depth -= 1;
      if (depth === 0) {
        return candidate.slice(start, i + 1);
      }
    }
  }

  throw new AiQuizParseError('JSON yanıtı eksik veya kesik (kapanış parantezi bulunamadı).', raw);
}

export interface ParseAiQuizMeta {
  subjectId: string;
  topicId: string;
  difficulty: QuizDifficulty;
  idPrefix?: string;
}

function cleanChoicePrefix(choices: string[]): [string, string, string, string, string] {
  const letters = ['A', 'B', 'C', 'D', 'E'];
  const allPrefixed = choices.every((c, idx) =>
    new RegExp(`^${letters[idx]}\\s*[\\)\\.\\-:]\\s*\\S`, 'i').test(c),
  );
  if (!allPrefixed) {
    return choices as [string, string, string, string, string];
  }
  return choices.map((c, idx) =>
    c.replace(new RegExp(`^${letters[idx]}\\s*[\\)\\.\\-:]\\s*`, 'i'), '').trim(),
  ) as [string, string, string, string, string];
}

/**
 * Strictly parses and validates an AI-generated quiz payload into `TopicQuizQuestion[]`.
 * Accepts either a top-level JSON array `[...]` or an object `{ questions: [...] }`
 * (with or without markdown ```json fences). Throws `AiQuizParseError` on malformed data.
 */
export function parseAiQuizResponse(raw: string, meta: ParseAiQuizMeta): TopicQuizQuestion[] {
  const slice = extractJsonPayload(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(slice);
  } catch (err) {
    throw new AiQuizParseError(
      `JSON ayrıştırma hatası: ${err instanceof Error ? err.message : String(err)}`,
      raw,
    );
  }

  let items: unknown;
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    items = rec.questions ?? rec.items;
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new AiQuizParseError('Yanıtta geçerli soru listesi (dizi) bulunamadı.', raw);
  }

  const stamp = meta.idPrefix ?? `ai-${meta.topicId}-${Date.now()}`;
  const out: TopicQuizQuestion[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new AiQuizParseError(`${i + 1}. soru nesnesi geçersiz biçimde.`, raw);
    }

    const rec = item as Record<string, unknown>;
    const stem = typeof rec.stem === 'string' ? rec.stem.trim() : '';
    const explanation = typeof rec.explanation === 'string' ? rec.explanation.trim() : '';
    const trapNote = typeof rec.trapNote === 'string' ? rec.trapNote.trim() : '';

    if (!stem) {
      throw new AiQuizParseError(`${i + 1}. sorunun kökü (stem) boş.`, raw);
    }
    if (!explanation) {
      throw new AiQuizParseError(`${i + 1}. sorunun açıklaması (explanation) boş.`, raw);
    }

    if (!Array.isArray(rec.choices) || rec.choices.length !== 5) {
      throw new AiQuizParseError(`${i + 1}. soruda tam olarak 5 şık (A–E) bulunmalıdır.`, raw);
    }

    const cleanedChoices = rec.choices.map((c) => (typeof c === 'string' ? c.trim() : ''));
    if (cleanedChoices.some((c) => !c)) {
      throw new AiQuizParseError(`${i + 1}. soruda boş veya metin dışı şık bulundu.`, raw);
    }

    const idx = rec.correctIndex;
    if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx > 4) {
      throw new AiQuizParseError(
        `${i + 1}. sorunun doğru şık indeksi (correctIndex) 0 ile 4 arasında tam sayı olmalıdır.`,
        raw,
      );
    }

    const finalChoices = cleanChoicePrefix(cleanedChoices);

    out.push({
      id: `${stamp}-${i + 1}`,
      subjectId: meta.subjectId,
      topicIds: [meta.topicId],
      difficulty: meta.difficulty,
      stem,
      choices: finalChoices,
      correctIndex: idx as 0 | 1 | 2 | 3 | 4,
      explanation,
      ...(trapNote ? { trapNote } : {}),
      source: 'ai',
    });
  }

  return out;
}

export async function generateAiTopicQuestions(
  params: GenerateAiQuizParams,
): Promise<AiQuizGenerateResult> {
  const availability = getAiQuizAvailability(params.settings);
  if (!availability.available) {
    return {
      ok: false,
      reason: availability.reason ?? 'offline',
      message: availability.message,
    };
  }

  const ai = params.settings!.ai;
  const activeId = ai.activeProvider;
  const provider = getProvider(activeId);
  const entry = activeId === 'offline' ? undefined : ai.providers[activeId];

  const cfg: ProviderConfig = {
    apiKey: entry?.apiKey ?? '',
    model: entry?.model?.trim() || provider.defaultModel,
    baseUrl: entry?.baseUrl?.trim() || provider.defaultBaseUrl,
  };

  const safeCount = Math.min(10, Math.max(1, Math.floor(params.count ?? 3)));
  const prompts = buildAiQuizPrompts({
    topic: params.topic,
    subjectName: params.subjectName,
    system: params.system,
    difficulty: params.difficulty,
    count: safeCount,
    existingStems: params.existingStems,
  });

  const maxTokens = Math.min(3200, Math.max(1000, safeCount * 480));
  const temperature = Math.min(0.8, Math.max(0.2, ai.temperature ?? 0.4));

  try {
    const firstRes = await provider.complete(
      {
        system: prompts.system,
        messages: [{ role: 'user', text: prompts.user }],
        json: true,
        maxTokens,
        temperature,
        signal: params.signal,
      },
      cfg,
      params.transport,
    );

    const parseMeta: ParseAiQuizMeta = {
      subjectId: params.topic.subjectId,
      topicId: params.topic.id,
      difficulty: params.difficulty,
    };

    try {
      const questions = parseAiQuizResponse(firstRes.text, parseMeta).slice(0, safeCount);
      return {
        ok: true,
        questions,
        providerId: activeId,
        model: cfg.model,
      };
    } catch (parseErr) {
      if (!(parseErr instanceof AiQuizParseError)) throw parseErr;

      // Retry once with explicit JSON repair prompt
      const retryRes = await provider.complete(
        {
          system: prompts.system,
          messages: [
            { role: 'user', text: prompts.user },
            { role: 'assistant', text: firstRes.text || '{}' },
            { role: 'user', text: QUIZ_JSON_REPAIR_PROMPT },
          ],
          json: true,
          maxTokens,
          temperature: 0.1,
          signal: params.signal,
        },
        cfg,
        params.transport,
      );

      try {
        const questions = parseAiQuizResponse(retryRes.text, parseMeta).slice(0, safeCount);
        return {
          ok: true,
          questions,
          providerId: activeId,
          model: cfg.model,
        };
      } catch (retryParseErr) {
        return {
          ok: false,
          reason: 'parse_error',
          message:
            retryParseErr instanceof Error
              ? `Yapay zekâ soru formatı doğrulanamadı: ${retryParseErr.message}`
              : 'Yapay zekâ yanıtı geçerli soru formatında ayrıştırılamadı.',
        };
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        reason: 'aborted',
        message: 'Ek soru üretimi iptal edildi.',
      };
    }
    return {
      ok: false,
      reason: 'network_error',
      message:
        err instanceof Error
          ? `AI sağlayıcı hatası: ${err.message}`
          : 'AI sağlayıcıya ulaşılamadı. İnternet bağlantınızı ve API anahtarınızı kontrol edin.',
    };
  }
}
