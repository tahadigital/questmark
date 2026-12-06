import { describe, expect, it } from 'vitest';
import {
  AiQuizParseError,
  CURRICULUM_METADATA,
  CURRICULUM_TOPICS,
  TOPIC_QUIZ_BANK,
  canGenerateAiQuiz,
  generateAiTopicQuestions,
  getAiQuizAvailability,
  getCurriculumSubjects,
  getCurriculumTopicById,
  getCurriculumTopics,
  getQuizBankStats,
  getTopicQuiz,
  getTopicQuizCoverage,
  parseAiQuizResponse,
  resolveCurriculumSystem,
} from '../../../src/core/curriculum';
import { DEFAULT_SETTINGS } from '../../../src/core/settings';
import { SUBJECTS } from '../../../src/core/taxonomy/subjects';
import type { Settings } from '../../../src/core/types';
import type { HttpTransport } from '../../../src/ai/types';

const VALID_SUBJECT_IDS = new Set(SUBJECTS.map((s) => s.id));
const ALL_TYT_SUBJECT_IDS = SUBJECTS.filter((s) => s.exam === 'TYT').map((s) => s.id);

describe('Maarif (YKS 2028+) & Klasik (YKS 2027) Curriculum Catalog', () => {
  it('defines valid metadata, unique topic IDs, and known subject IDs', () => {
    expect(CURRICULUM_METADATA.maarif.title).toContain('Türkiye Yüzyılı Maarif Modeli');
    expect(CURRICULUM_METADATA.maarif.title).toContain('2028');
    expect(CURRICULUM_METADATA.klasik.title).toContain('2027');

    const ids = new Set<string>();
    for (const item of CURRICULUM_TOPICS) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      expect(VALID_SUBJECT_IDS.has(item.subjectId)).toBe(true);
      expect(item.name.trim().length).toBeGreaterThan(2);
      expect(item.fields.length).toBeGreaterThan(0);
    }
  });

  it('resolves curriculum system automatically by YKS year and respects explicit override', () => {
    expect(resolveCurriculumSystem(2027)).toBe('klasik');
    expect(resolveCurriculumSystem(2028)).toBe('maarif');
    expect(resolveCurriculumSystem(2029)).toBe('maarif');
    expect(resolveCurriculumSystem(2027, 'maarif')).toBe('maarif');
    expect(resolveCurriculumSystem(2028, 'klasik')).toBe('klasik');
  });

  it('includes all core 11. sınıf Türkiye Yüzyılı Maarif Modeli topics and themes', () => {
    const maarif11 = getCurriculumTopics({ system: 'maarif', stage: '11' });
    const ids = new Set(maarif11.map((t) => t.id));
    const names = maarif11.map((t) => t.name).join(' | ');
    const themes = maarif11.map((t) => t.theme ?? '').join(' | ');

    // Matematik 11. sınıf Maarif: İstatistiksel Araştırma, Üstel & Logaritmik, Trigonometri, Analitik
    expect(ids.has('maarif-11-mat-istatistik-korelasyon')).toBe(true);
    expect(ids.has('maarif-11-mat-veri-dagilimlari')).toBe(true);
    expect(ids.has('maarif-11-mat-ustel-fonksiyonlar')).toBe(true);
    expect(ids.has('maarif-11-mat-logaritma')).toBe(true);
    expect(themes).toContain('İstatistiksel Araştırma Süreci');
    expect(themes).toContain('Geometrik Şekiller');
    expect(themes).toContain('Nicelikler ve Değişimler');

    const logTopic = getCurriculumTopicById('maarif-11-mat-logaritma', 'maarif');
    expect(logTopic?.maarifNote).toContain('12. sınıftan 11. sınıfa');

    // Fizik 11. sınıf Maarif: Kuvvet ve Hareket, Elektrik ve Manyetizma, Dalga Mekaniği
    expect(themes).toContain('Kuvvet ve Hareket');
    expect(themes).toContain('Elektrik ve Manyetizma');
    expect(themes).toContain('Dalga Mekaniği');
    expect(ids.has('maarif-11-fiz-dalga-mekanigi')).toBe(true);

    // Kimya 11. sınıf Maarif: Modern Atom, Gazlar, Sıvı Çözeltiler
    expect(themes).toContain('Modern Atom Teorisi');
    expect(themes).toContain('Gazlar ve Kimyasal Hesaplamalar');
    expect(themes).toContain('Sıvı Çözeltiler ve Çözünürlük');

    // Biyoloji 11. sınıf Maarif: İnsan Fizyolojisi, Komünite ve Popülasyon Ekolojisi
    expect(themes).toContain('İnsan Fizyolojisi');
    expect(themes).toContain('Komünite ve Popülasyon Ekolojisi');

    // Sözel & EA 11. sınıf dersleri (Edebiyat, Tarih, Coğrafya, Felsefe, Din)
    expect(names).toContain('Tanzimat');
    expect(names).toContain('Osmanlı');
    expect(names).toContain('Biyoçeşitlilik');
    expect(names).toContain('MÖ 6. yy');
    expect(names).toContain('Dünya ve Ahiret');
  });

  it('covers all 10 TYT subjects in both Maarif and Klasik curricula', () => {
    const maarifTytSubjects = getCurriculumSubjects('maarif', 'tyt');
    const klasikTytSubjects = getCurriculumSubjects('klasik', 'tyt');

    expect(maarifTytSubjects).toHaveLength(10);
    expect(klasikTytSubjects).toHaveLength(10);
    for (const id of ALL_TYT_SUBJECT_IDS) {
      expect(maarifTytSubjects).toContain(id);
      expect(klasikTytSubjects).toContain(id);
    }
  });

  it('differentiates Klasik YKS 2027 (İntegral, Karmaşık Sayılar, Çember Analitiği) from Maarif YKS 2028+', () => {
    const klasikIds = new Set(getCurriculumTopics({ system: 'klasik' }).map((t) => t.id));
    const maarifIds = new Set(getCurriculumTopics({ system: 'maarif' }).map((t) => t.id));

    // Klasik-only topics
    expect(klasikIds.has('klasik-12-mat-integral')).toBe(true);
    expect(klasikIds.has('klasik-11-mat-karmasik-sayilar')).toBe(true);
    expect(klasikIds.has('klasik-12-geo-cember-analitik')).toBe(true);
    expect(klasikIds.has('klasik-11-mat-fonksiyon-uygulamalari')).toBe(true);
    expect(klasikIds.has('klasik-11-mat-esitsizlik-sistemleri')).toBe(true);

    expect(maarifIds.has('klasik-12-mat-integral')).toBe(false);
    expect(maarifIds.has('klasik-11-mat-karmasik-sayilar')).toBe(false);
    expect(maarifIds.has('klasik-12-geo-cember-analitik')).toBe(false);

    // Maarif-only topics
    expect(maarifIds.has('maarif-11-mat-logaritma')).toBe(true);
    expect(maarifIds.has('maarif-11-mat-istatistik-korelasyon')).toBe(true);
    expect(maarifIds.has('tyt-mat-algoritma-kumeler')).toBe(true);
    expect(klasikIds.has('maarif-11-mat-logaritma')).toBe(false);

    // 12. sınıf Türev exists in Maarif with note explaining integral removal
    const turev = getCurriculumTopicById('ayt-mat-12-turev', 'maarif');
    expect(turev).toBeDefined();
    expect(turev?.maarifNote).toContain('İntegral');
  });

  it('filters subjects accurately by YKS field (SAY / EA / SOZ / DIL)', () => {
    const saySubjects = getCurriculumSubjects('maarif', 'all', 'SAY');
    expect(saySubjects).toContain('ayt-mat');
    expect(saySubjects).toContain('ayt-fiz');
    expect(saySubjects).toContain('ayt-kim');
    expect(saySubjects).toContain('ayt-bio');
    expect(saySubjects).not.toContain('ayt-edb');
    expect(saySubjects).not.toContain('ydt-ing');

    const eaSubjects = getCurriculumSubjects('maarif', 'all', 'EA');
    expect(eaSubjects).toContain('ayt-mat');
    expect(eaSubjects).toContain('ayt-edb');
    expect(eaSubjects).toContain('ayt-tar1');
    expect(eaSubjects).toContain('ayt-cog1');
    expect(eaSubjects).not.toContain('ayt-fiz');
    expect(eaSubjects).not.toContain('ayt-tar2');

    const sozSubjects = getCurriculumSubjects('maarif', 'all', 'SOZ');
    expect(sozSubjects).toContain('ayt-edb');
    expect(sozSubjects).toContain('ayt-tar2');
    expect(sozSubjects).toContain('ayt-fel');
    expect(sozSubjects).toContain('ayt-din');
    expect(sozSubjects).not.toContain('ayt-mat');

    const dilSubjects = getCurriculumSubjects('maarif', 'all', 'DIL');
    expect(dilSubjects).toContain('ydt-ing');
    expect(dilSubjects).toContain('tyt-turkce');
    expect(dilSubjects).not.toContain('ayt-mat');
  });
});

describe('Offline Basit/Zor Topic Quiz Bank', () => {
  it('contains a large, structurally valid, deduplicated bank covering all 23 subjects', () => {
    const stats = getQuizBankStats();
    expect(stats.total).toBeGreaterThanOrEqual(200);
    expect(stats.easy).toBeGreaterThanOrEqual(100);
    expect(stats.hard).toBeGreaterThanOrEqual(100);

    const seenIds = new Set<string>();
    for (const item of TOPIC_QUIZ_BANK) {
      expect(seenIds.has(item.id)).toBe(false);
      seenIds.add(item.id);
      expect(VALID_SUBJECT_IDS.has(item.subjectId)).toBe(true);
      expect(item.topicIds.length).toBeGreaterThan(0);
      expect(['easy', 'hard']).toContain(item.difficulty);
      expect(item.stem.trim().length).toBeGreaterThan(10);
      expect(item.explanation.trim().length).toBeGreaterThan(10);
      expect(item.choices).toHaveLength(5);
      for (const choice of item.choices) {
        expect(choice.trim().length).toBeGreaterThan(0);
      }
      expect(new Set(item.choices.map((c) => c.trim())).size).toBe(5);
      expect(Number.isInteger(item.correctIndex)).toBe(true);
      expect(item.correctIndex).toBeGreaterThanOrEqual(0);
      expect(item.correctIndex).toBeLessThanOrEqual(4);
      expect(item.source).toBe('builtin');
    }

    // Every one of the 23 subjects has at least 4 easy and 4 hard questions
    for (const subject of SUBJECTS) {
      const entry = stats.bySubject[subject.id];
      expect(entry, `Missing quiz questions for subject ${subject.id}`).toBeDefined();
      expect(entry.easy, `Subject ${subject.id} easy count`).toBeGreaterThanOrEqual(4);
      expect(entry.hard, `Subject ${subject.id} hard count`).toBeGreaterThanOrEqual(4);
    }
  });

  it('GUARANTEE: returns >= 3 valid non-duplicate easy AND hard questions for EVERY Maarif and Klasik topic', () => {
    const maarifTopics = getCurriculumTopics({ system: 'maarif' });
    const klasikTopics = getCurriculumTopics({ system: 'klasik' });
    const allTopics = [...maarifTopics, ...klasikTopics];

    expect(maarifTopics.length).toBeGreaterThan(80);
    expect(klasikTopics.length).toBeGreaterThan(80);

    for (const topic of allTopics) {
      for (const difficulty of ['easy', 'hard'] as const) {
        const quiz = getTopicQuiz(topic.id, topic.subjectId, difficulty, 5);
        expect(
          quiz.length,
          `${topic.id} (${topic.subjectId}, ${difficulty}) returned < 3 questions`,
        ).toBeGreaterThanOrEqual(3);
        expect(quiz.length).toBeLessThanOrEqual(5);

        const ids = new Set<string>();
        for (const item of quiz) {
          expect(ids.has(item.id)).toBe(false);
          ids.add(item.id);
          expect(item.subjectId).toBe(topic.subjectId);
          expect(item.difficulty).toBe(difficulty);
          expect(item.choices).toHaveLength(5);
          expect(item.correctIndex).toBeGreaterThanOrEqual(0);
          expect(item.correctIndex).toBeLessThanOrEqual(4);
          expect(item.stem.trim().length).toBeGreaterThan(0);
          expect(item.explanation.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('prioritizes exact topic matches first and supports deterministic seeded shuffling', () => {
    const logQuiz = getTopicQuiz('maarif-11-mat-logaritma', 'ayt-mat', 'hard', 5);
    expect(logQuiz[0].topicIds).toContain('maarif-11-mat-logaritma');

    const cov = getTopicQuizCoverage('maarif-11-mat-logaritma', 'ayt-mat');
    expect(cov.exactEasy).toBeGreaterThanOrEqual(1);
    expect(cov.exactHard).toBeGreaterThanOrEqual(1);

    const s1 = getTopicQuiz('ayt-fiz-11-atislar', 'ayt-fiz', 'hard', 5, { shuffle: true, seed: 42 });
    const s2 = getTopicQuiz('ayt-fiz-11-atislar', 'ayt-fiz', 'hard', 5, { shuffle: true, seed: 42 });
    expect(s1.map((x) => x.id)).toEqual(s2.map((x) => x.id));
  });
});

describe('Optional BYOK AI Quiz Generator', () => {
  const sampleQuestionJson = {
    stem: 'log₂(8) + log₃(27) toplamı kaçtır?',
    choices: ['A) 3', 'B) 4', 'C) 5', 'D) 6', 'E) 7'],
    correctIndex: 3,
    explanation: 'log₂(8) = 3 ve log₃(27) = 3 olduğundan toplam 6 bulunur.',
    trapNote: 'Taban ve üs dönüşümünü karıştırma.',
  };

  it('reports availability accurately for offline, missing key, and configured providers', () => {
    expect(canGenerateAiQuiz(DEFAULT_SETTINGS)).toBe(false);
    expect(getAiQuizAvailability(DEFAULT_SETTINGS).reason).toBe('offline');

    const geminiNoKey: Settings = {
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_SETTINGS.ai, activeProvider: 'gemini' },
    };
    expect(canGenerateAiQuiz(geminiNoKey)).toBe(false);
    expect(getAiQuizAvailability(geminiNoKey).reason).toBe('missing_key');

    const geminiWithKey: Settings = {
      ...DEFAULT_SETTINGS,
      ai: {
        ...DEFAULT_SETTINGS.ai,
        activeProvider: 'gemini',
        providers: {
          ...DEFAULT_SETTINGS.ai.providers,
          gemini: { apiKey: 'test-key-123', model: 'gemini-2.5-flash', enabled: true },
        },
      },
    };
    expect(canGenerateAiQuiz(geminiWithKey)).toBe(true);

    // Custom OpenAI-compatible (e.g. local Ollama) does not require a key
    const customLocal: Settings = {
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_SETTINGS.ai, activeProvider: 'custom' },
    };
    expect(canGenerateAiQuiz(customLocal)).toBe(true);
  });

  it('parses valid bare JSON array, wrapped {questions} object, and markdown-fenced JSON', () => {
    const meta = {
      subjectId: 'ayt-mat',
      topicId: 'maarif-11-mat-logaritma',
      difficulty: 'easy' as const,
      idPrefix: 'test-ai',
    };

    // 1. Bare JSON array
    const fromArray = parseAiQuizResponse(JSON.stringify([sampleQuestionJson]), meta);
    expect(fromArray).toHaveLength(1);
    expect(fromArray[0].source).toBe('ai');
    expect(fromArray[0].correctIndex).toBe(3);
    expect(fromArray[0].choices).toEqual(['3', '4', '5', '6', '7']); // clean prefix strip

    // 2. Wrapped object { questions: [...] }
    const fromObj = parseAiQuizResponse(JSON.stringify({ questions: [sampleQuestionJson] }), meta);
    expect(fromObj).toHaveLength(1);
    expect(fromObj[0].stem).toBe(sampleQuestionJson.stem);

    // 3. Markdown-fenced JSON with prose around it
    const fenced = `İşte istediğiniz sorular:\n\`\`\`json\n${JSON.stringify({
      questions: [sampleQuestionJson],
    })}\n\`\`\`\nİyi çalışmalar!`;
    const fromFenced = parseAiQuizResponse(fenced, meta);
    expect(fromFenced).toHaveLength(1);
    expect(fromFenced[0].trapNote).toBe(sampleQuestionJson.trapNote);
  });

  it('strictly rejects malformed JSON and invalid question items with AiQuizParseError', () => {
    const meta = {
      subjectId: 'ayt-mat',
      topicId: 'maarif-11-mat-logaritma',
      difficulty: 'hard' as const,
    };

    const badInputs = [
      '',
      'not json at all',
      '{}',
      '{"questions": []}',
      // Only 4 choices
      JSON.stringify([{ ...sampleQuestionJson, choices: ['1', '2', '3', '4'] }]),
      // Empty choice string
      JSON.stringify([{ ...sampleQuestionJson, choices: ['1', '2', '', '4', '5'] }]),
      // correctIndex out of range
      JSON.stringify([{ ...sampleQuestionJson, correctIndex: 5 }]),
      JSON.stringify([{ ...sampleQuestionJson, correctIndex: -1 }]),
      JSON.stringify([{ ...sampleQuestionJson, correctIndex: 1.5 }]),
      // Empty stem or explanation
      JSON.stringify([{ ...sampleQuestionJson, stem: '   ' }]),
      JSON.stringify([{ ...sampleQuestionJson, explanation: '' }]),
    ];

    for (const raw of badInputs) {
      expect(() => parseAiQuizResponse(raw, meta)).toThrow(AiQuizParseError);
    }
  });

  it('handles offline mode gracefully without throwing and integrates cleanly with provider adapters', async () => {
    const topic = getCurriculumTopicById('maarif-11-mat-logaritma', 'maarif')!;

    // 1. Offline mode
    const offlineRes = await generateAiTopicQuestions({
      settings: DEFAULT_SETTINGS,
      topic,
      subjectName: 'AYT Matematik',
      system: 'maarif',
      difficulty: 'hard',
      count: 2,
    });
    expect(offlineRes.ok).toBe(false);
    if (!offlineRes.ok) {
      expect(offlineRes.reason).toBe('offline');
      expect(offlineRes.message.length).toBeGreaterThan(10);
    }

    // 2. Mocked Gemini provider with 1st parse failure -> 2nd repair success
    let calls = 0;
    const repairTransport: HttpTransport = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          status: 200,
          text: JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'bozuk json yanıtı' }] } }],
          }),
        };
      }
      return {
        status: 200,
        text: JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ questions: [sampleQuestionJson] }) }],
              },
            },
          ],
        }),
      };
    };

    const geminiSettings: Settings = {
      ...DEFAULT_SETTINGS,
      ai: {
        ...DEFAULT_SETTINGS.ai,
        activeProvider: 'gemini',
        providers: {
          ...DEFAULT_SETTINGS.ai.providers,
          gemini: { apiKey: 'demo-key', model: 'gemini-2.5-flash', enabled: true },
        },
      },
    };

    const okRes = await generateAiTopicQuestions({
      settings: geminiSettings,
      topic,
      subjectName: 'AYT Matematik',
      system: 'maarif',
      difficulty: 'easy',
      count: 1,
      existingStems: ['Mevcut soru kökü'],
      transport: repairTransport,
    });

    expect(calls).toBe(2);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.questions).toHaveLength(1);
      expect(okRes.questions[0].source).toBe('ai');
      expect(okRes.providerId).toBe('gemini');
    }

    // 3. HTTP auth error returns structured network_error without throwing
    const errorTransport: HttpTransport = async () => ({
      status: 401,
      text: JSON.stringify({ error: { message: 'Invalid API key' } }),
    });
    const errRes = await generateAiTopicQuestions({
      settings: geminiSettings,
      topic,
      subjectName: 'AYT Matematik',
      system: 'maarif',
      difficulty: 'hard',
      count: 2,
      transport: errorTransport,
    });
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.reason).toBe('network_error');
      expect(errRes.message).toContain('401');
    }
  });
});
