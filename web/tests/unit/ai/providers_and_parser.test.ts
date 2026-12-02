import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AiParseError,
  anthropicProvider,
  buildAnthropicRequest,
  buildCustomRequest,
  buildGeminiRequest,
  buildOfflineHintPack,
  buildOpenAiRequest,
  buildOpenRouterRequest,
  customProvider,
  geminiProvider,
  getHintPack,
  OLLAMA_DEFAULT_BASE,
  openaiProvider,
  openrouterProvider,
  parseHintPackResponse,
  SUBJECT_HINT_BANK,
  type AiRequest,
  type HttpTransport,
} from '../../../src/ai';
import { db } from '../../../src/core/db/db';
import { DEFAULT_SETTINGS } from '../../../src/core/settings';
import { SUBJECTS } from '../../../src/core/taxonomy/subjects';
import type { AiSettings, Question } from '../../../src/core/types';

const SAMPLE_REQ: AiRequest = {
  system: 'Sokratik sistem istemi',
  messages: [
    {
      role: 'user',
      text: 'Bu TYT Matematik sorusu için ipucu ver.',
      images: [{ mime: 'image/jpeg', base64: 'QUJDRA==' }],
    },
  ],
  json: true,
  maxTokens: 900,
  temperature: 0.3,
};

const VALID_PACK_JSON = JSON.stringify({
  microHint: 'Kalan miktarı baştaki bütünden değil, son adımdan al.',
  strategy: 'Paydaların ortak katını bütüne vererek kesirsiz ilerle.',
  steps: [
    { title: 'Adım 1: Bütüne 20x de', body: '4 ve 5 ortak katı 20x seçilir.' },
    { title: 'Adım 2: Kullanılanı çıkar', body: '15x kalır, 2/5 gidince 9x kalır.' },
    { title: 'Adım 3: Denklemi çöz', body: '9x = 27 ⇒ x = 3 ⇒ 20x = 60.' },
  ],
  finalAnswer: 'C) 60',
  distractorNote: 'B) 54 şıkkı, 2/5 oranını başlangıç bütününden çıkarınca oluşan tuzaktır.',
  takeaway: '"Kalanın" ifadesini her adımda güncel miktar üzerinden hesapla.',
  likelyErrorTypes: ['dikkat', 'islem'],
  concepts: ['Kesir problemleri'],
});

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: overrides.id ?? 'ai-q-1',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: 'tyt-mat-sayi-kesir-problemleri',
    intent: 'yanlis',
    denemeId: null,
    questionNo: 14,
    source: 'Özdebir',
    imageIds: [],
    solutionImageIds: [],
    audioNoteId: null,
    correctAnswer: 'C',
    userAnswer: 'B',
    note: '',
    aiNote: '',
    tags: [],
    errorTypes: [],
    difficulty: 3,
    bookmarked: 0,
    stuckCount: 1,
    favorite: 0,
    archived: 0,
    srs: {
      due: Date.now(),
      stability: 0,
      difficulty: 5,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      state: 0,
      lastReview: null,
    },
    mastery: {
      lastUnderstanding: null,
      lastOutcome: null,
      tamStreak: 0,
      lastTamAt: null,
      blindSpotDueAt: null,
      blindSpotChecks: 0,
      blindSpotCatches: 0,
      avgDurationMs: null,
    },
    ...overrides,
  };
}

describe('AI Provider Request Builders (§8.1, §13)', () => {
  it('builds Gemini request with x-goog-api-key, inline_data image, and JSON responseMimeType', async () => {
    const spec = buildGeminiRequest(SAMPLE_REQ, { apiKey: 'gem-key', model: 'gemini-2.5-flash' });
    expect(spec.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(spec.headers['x-goog-api-key']).toBe('gem-key');
    const body = JSON.parse(spec.body!);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.contents[0].parts[1]).toEqual({
      inline_data: { mime_type: 'image/jpeg', data: 'QUJDRA==' },
    });

    const transport: HttpTransport = vi.fn().mockResolvedValue({
      status: 200,
      text: JSON.stringify({
        candidates: [{ content: { parts: [{ text: VALID_PACK_JSON }] } }],
      }),
    });
    const res = await geminiProvider.complete(
      SAMPLE_REQ,
      { apiKey: 'gem-key', model: 'gemini-2.5-flash' },
      transport,
    );
    expect(transport).toHaveBeenCalledTimes(1);
    expect(res.text).toBe(VALID_PACK_JSON);
  });

  it('builds OpenAI request with Bearer auth, data URL image_url, and response_format json_object', async () => {
    const spec = buildOpenAiRequest(SAMPLE_REQ, { apiKey: 'sk-test', model: 'gpt-4o-mini' });
    expect(spec.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(spec.headers.Authorization).toBe('Bearer sk-test');
    const body = JSON.parse(spec.body!);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages[1].content[1]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/jpeg;base64,QUJDRA==' },
    });

    const transport: HttpTransport = vi.fn().mockResolvedValue({
      status: 200,
      text: JSON.stringify({ choices: [{ message: { content: VALID_PACK_JSON } }] }),
    });
    const res = await openaiProvider.complete(
      SAMPLE_REQ,
      { apiKey: 'sk-test', model: 'gpt-4o-mini' },
      transport,
    );
    expect(res.text).toBe(VALID_PACK_JSON);
  });

  it('builds Anthropic request with x-api-key, anthropic-version, browser header, and base64 image block', async () => {
    const spec = buildAnthropicRequest(SAMPLE_REQ, {
      apiKey: 'ant-key',
      model: 'claude-haiku-4-5-20251001',
    });
    expect(spec.url).toBe('https://api.anthropic.com/v1/messages');
    expect(spec.headers['x-api-key']).toBe('ant-key');
    expect(spec.headers['anthropic-version']).toBe('2023-06-01');
    expect(spec.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    const body = JSON.parse(spec.body!);
    expect(body.messages[0].content[0]).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJDRA==' },
    });

    const transport: HttpTransport = vi.fn().mockResolvedValue({
      status: 200,
      text: JSON.stringify({ content: [{ type: 'text', text: VALID_PACK_JSON }] }),
    });
    const res = await anthropicProvider.complete(
      SAMPLE_REQ,
      { apiKey: 'ant-key', model: 'claude-haiku-4-5-20251001' },
      transport,
    );
    expect(res.text).toBe(VALID_PACK_JSON);
  });

  it('builds OpenRouter request with Referer + X-Title headers', async () => {
    const spec = buildOpenRouterRequest(SAMPLE_REQ, {
      apiKey: 'or-key',
      model: 'google/gemini-2.5-flash',
    });
    expect(spec.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(spec.headers.Authorization).toBe('Bearer or-key');
    expect(spec.headers['HTTP-Referer']).toBe('https://questmark.pages.dev');
    expect(spec.headers['X-Title']).toBe('Questmark');

    const transport: HttpTransport = vi.fn().mockResolvedValue({
      status: 200,
      text: JSON.stringify({ choices: [{ message: { content: VALID_PACK_JSON } }] }),
    });
    const res = await openrouterProvider.complete(
      SAMPLE_REQ,
      { apiKey: 'or-key', model: 'google/gemini-2.5-flash' },
      transport,
    );
    expect(res.text).toBe(VALID_PACK_JSON);
  });

  it('builds Custom / Ollama request with optional Bearer and falls back on 400 response_format rejection', async () => {
    const spec = buildCustomRequest(SAMPLE_REQ, {
      apiKey: '',
      model: 'qwen2.5vl',
      baseUrl: OLLAMA_DEFAULT_BASE,
    });
    expect(spec.url).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect(spec.headers.Authorization).toBeUndefined();

    const transport: HttpTransport = vi
      .fn()
      .mockResolvedValueOnce({ status: 400, text: '{"error":"response_format unsupported"}' })
      .mockResolvedValueOnce({
        status: 200,
        text: JSON.stringify({ choices: [{ message: { content: VALID_PACK_JSON } }] }),
      });

    const res = await customProvider.complete(
      SAMPLE_REQ,
      { apiKey: '', model: 'qwen2.5vl', baseUrl: OLLAMA_DEFAULT_BASE },
      transport,
    );
    expect(transport).toHaveBeenCalledTimes(2);
    expect(res.text).toBe(VALID_PACK_JSON);
  });
});

describe('Resilient JSON Parser (§8.2, §13)', () => {
  const meta = { questionId: 'q1', providerId: 'openai' as const, model: 'gpt-4o-mini' };

  it('parses fenced markdown JSON cleanly', () => {
    const fenced = `İşte rehberin:\n\`\`\`json\n${VALID_PACK_JSON}\n\`\`\``;
    const pack = parseHintPackResponse(fenced, meta);
    expect(pack.microHint).toContain('Kalan miktarı');
    expect(pack.steps).toHaveLength(3);
    expect(pack.finalAnswer).toBe('C) 60');
    expect(pack.distractorNote).toContain('54');
    expect(pack.takeaway).toContain('Kalanın');
    expect(pack.likelyErrorTypes).toEqual(['dikkat', 'islem']);
  });

  it('parses prose-wrapped JSON with nested braces inside strings', () => {
    const wrapped = `Merhaba öğrenci! İşte JSON çıktısı: ${VALID_PACK_JSON} Başarılar dilerim.`;
    const pack = parseHintPackResponse(wrapped, meta);
    expect(pack.id).toBe('q1:openai:gpt-4o-mini');
    expect(pack.steps[0].title).toBe('Adım 1: Bütüne 20x de');
  });

  it('throws AiParseError on truncated / invalid JSON', () => {
    expect(() => parseHintPackResponse('{"microHint": "yarım kaldı', meta)).toThrow(AiParseError);
    expect(() => parseHintPackResponse('Sadece düz metin, JSON yok.', meta)).toThrow(AiParseError);
  });
});

describe('getHintPack: Repair Retry, Caching, Offline Fallback & 23-Subject HintBank', () => {
  beforeEach(async () => {
    await db.aiCache.clear();
  });

  it('retries once with JSON repair prompt when first LLM response is truncated, then caches result', async () => {
    const q = makeQuestion({ id: 'q-retry' });
    const aiSettings: AiSettings = {
      ...DEFAULT_SETTINGS.ai,
      activeProvider: 'openai',
      sendImages: false,
      providers: {
        ...DEFAULT_SETTINGS.ai.providers,
        openai: { apiKey: 'sk-ok', model: 'gpt-4o-mini', enabled: true },
      },
    };

    const transport: HttpTransport = vi
      .fn()
      .mockResolvedValueOnce({
        status: 200,
        text: JSON.stringify({ choices: [{ message: { content: '{"microHint": "kesik json...' } }] }),
      })
      .mockResolvedValueOnce({
        status: 200,
        text: JSON.stringify({ choices: [{ message: { content: VALID_PACK_JSON } }] }),
      });

    const first = await getHintPack(q, { aiSettings, transport });
    expect(first.offline).toBe(false);
    expect(first.fromCache).toBe(false);
    expect(first.pack.finalAnswer).toBe('C) 60');
    expect(transport).toHaveBeenCalledTimes(2);

    // Second call must hit IndexedDB AiCache at $0 cost (no extra network call!)
    const second = await getHintPack(q, { aiSettings, transport });
    expect(second.offline).toBe(false);
    expect(second.fromCache).toBe(true);
    expect(second.pack.microHint).toBe(first.pack.microHint);
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it('gracefully falls back to offline hintBank on network error', async () => {
    const q = makeQuestion({ id: 'q-neterr' });
    const aiSettings: AiSettings = {
      ...DEFAULT_SETTINGS.ai,
      activeProvider: 'gemini',
      sendImages: false,
      providers: {
        ...DEFAULT_SETTINGS.ai.providers,
        gemini: { apiKey: 'gem-key', model: 'gemini-2.5-flash', enabled: true },
      },
    };

    const failingTransport: HttpTransport = vi.fn().mockRejectedValue(new Error('Ağ bağlantısı koptu'));
    const res = await getHintPack(q, { aiSettings, transport: failingTransport });
    expect(res.offline).toBe(true);
    expect(res.error).toContain('çevrimdışı rehbere geçildi');
    expect(res.pack.providerId).toBe('offline');
    expect(res.pack.microHint.length).toBeGreaterThan(10);
    expect(res.pack.steps.length).toBeGreaterThanOrEqual(3);
  });

  it('covers all 23 YKS subjects in offline hintBank', () => {
    expect(SUBJECTS).toHaveLength(23);
    for (const subj of SUBJECTS) {
      const entry = SUBJECT_HINT_BANK[subj.id];
      expect(entry, `Missing offline hintBank entry for ${subj.id}`).toBeDefined();
      expect(entry.microHint.length).toBeGreaterThan(15);
      expect(entry.strategy.length).toBeGreaterThan(15);
      expect(entry.steps.length).toBeGreaterThanOrEqual(3);
      expect(entry.takeaway.length).toBeGreaterThan(10);

      const pack = buildOfflineHintPack(makeQuestion({ subjectId: subj.id, topicId: null }));
      expect(pack.microHint).toBeTruthy();
      expect(pack.steps.length).toBeGreaterThanOrEqual(3);
    }
  });
});
