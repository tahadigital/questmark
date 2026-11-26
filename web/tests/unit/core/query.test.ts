import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../src/core/db/db';
import {
  decodeDeckOptions,
  decodeFilter,
  defaultPriorityOf,
  encodeDeckOptions,
  encodeFilter,
  matchesFilter,
  norm,
  queryQuestions,
} from '../../../src/core/db/query';
import { Denemeler, emptyMastery, newSrs, Questions } from '../../../src/core/db/repos';
import { DAY_MS } from '../../../src/core/time';
import type { DeckFilter, DeckOptions, Question } from '../../../src/core/types';

function makeQuestion(overrides: Partial<Question> = {}): Question {
  const now = 1_760_000_000_000;
  return {
    id: overrides.id ?? 'q-1',
    createdAt: now - 3 * DAY_MS,
    updatedAt: now,
    deletedAt: null,
    exam: 'TYT',
    subjectId: 'tyt-fiz',
    topicId: 'tyt-fiz-optik',
    intent: 'yanlis',
    denemeId: 'deneme-1',
    questionNo: 7,
    source: 'Özdebir TYT TG-3',
    imageIds: ['blob-a'],
    solutionImageIds: [],
    audioNoteId: null,
    correctAnswer: 'C',
    userAnswer: 'B',
    note: 'Işık kırılması ve gölge boyu hesabı',
    aiNote: 'Çeldirici: frekans değişmez',
    tags: ['ışık', 'optik'],
    errorTypes: ['kavram', 'dikkat'],
    difficulty: 3,
    bookmarked: 1,
    stuckCount: 3,
    favorite: 1,
    archived: 0,
    srs: {
      ...newSrs(now),
      due: now - 4 * DAY_MS,
      stability: 2,
      lapses: 4,
      state: 2,
      lastReview: now - 6 * DAY_MS,
    },
    mastery: {
      ...emptyMastery(),
      lastUnderstanding: 'ezber',
      lastOutcome: 'stuck',
    },
    ...overrides,
  };
}

describe('Query engine, Turkish normalization & filter encoding', () => {
  beforeEach(async () => {
    await db.questions.clear();
    await db.denemeler.clear();
  });

  it('normalizes Turkish characters accurately: ışık ≈ ISIK ≈ isik', () => {
    expect(norm('ışık')).toBe('isik');
    expect(norm('ISIK')).toBe('isik');
    expect(norm('isik')).toBe('isik');
    expect(norm('IŞIK')).toBe('isik');
    expect(norm('İSTANBUL')).toBe('istanbul');
    expect(norm('İstanbul')).toBe('istanbul');
    expect(norm('Çalışma Kitabı — ğüşıİöç ĞÜŞIÖÇ')).toBe('calisma kitabi — gusiioc gusioc');
  });

  it('filters every single DeckFilter field accurately', () => {
    const now = 1_760_000_000_000;
    const q = makeQuestion();
    const ctx = {
      now,
      priorityOf: (card: Question) => defaultPriorityOf(card, now),
      denemeNameById: new Map([['deneme-1', 'Özdebir TYT TG-3']]),
    };

    // Positive match for every field simultaneously
    const fullFilter: DeckFilter = {
      exams: ['TYT'],
      subjectIds: ['tyt-fiz'],
      topicIds: ['tyt-fiz-optik'],
      topicIdsExcl: ['tyt-fiz-dalgalar'],
      intents: ['yanlis'],
      errorTypes: ['dikkat'],
      priorities: ['acil'],
      understandings: ['ezber'],
      denemeIds: ['deneme-1'],
      bookmarkedOnly: true,
      favoritesOnly: true,
      addedWithinDays: 5,
      minLapses: 3,
      text: 'ISIK kirilmasi ozdebir',
      includeArchived: false,
    };
    expect(matchesFilter(q, fullFilter, ctx)).toBe(true);

    // Individual negative checks for every single DeckFilter field
    expect(matchesFilter(q, { exams: ['AYT'] }, ctx)).toBe(false);
    expect(matchesFilter(q, { subjectIds: ['tyt-mat'] }, ctx)).toBe(false);
    expect(matchesFilter(q, { topicIds: ['tyt-fiz-dalgalar'] }, ctx)).toBe(false);
    expect(matchesFilter(q, { topicIdsExcl: ['tyt-fiz-optik'] }, ctx)).toBe(false);
    expect(matchesFilter(q, { intents: ['sevdim'] }, ctx)).toBe(false);
    expect(matchesFilter(q, { errorTypes: ['sure'] }, ctx)).toBe(false);
    expect(matchesFilter(q, { priorities: ['dusuk'] }, ctx)).toBe(false);
    expect(matchesFilter(q, { understandings: ['tam'] }, ctx)).toBe(false);
    expect(matchesFilter(q, { denemeIds: ['deneme-other'] }, ctx)).toBe(false);
    expect(matchesFilter(makeQuestion({ bookmarked: 0 }), { bookmarkedOnly: true }, ctx)).toBe(false);
    expect(matchesFilter(makeQuestion({ favorite: 0 }), { favoritesOnly: true }, ctx)).toBe(false);
    expect(matchesFilter(q, { addedWithinDays: 1 }, ctx)).toBe(false);
    expect(
      matchesFilter(makeQuestion({ stuckCount: 1, srs: { ...newSrs(now), lapses: 1 } }), { minLapses: 3 }, ctx),
    ).toBe(false);
    expect(matchesFilter(q, { text: 'bambaska kelime' }, ctx)).toBe(false);

    // Archived and deleted handling
    const archivedQ = makeQuestion({ archived: 1 });
    expect(matchesFilter(archivedQ, {}, ctx)).toBe(false);
    expect(matchesFilter(archivedQ, { includeArchived: true }, ctx)).toBe(true);
    expect(matchesFilter(makeQuestion({ deletedAt: now }), { includeArchived: true }, ctx)).toBe(false);
  });

  it('executes Turkish-insensitive search via queryQuestions across note, topic, and deneme name', async () => {
    const deneme = await Denemeler.create({
      name: 'Özdebir Işık Özel Denemesi',
      publisher: 'Özdebir',
      date: '2026-11-20',
      exam: 'TYT',
    });

    const q = await Questions.create({
      exam: 'TYT',
      subjectId: 'tyt-fiz',
      topicId: 'tyt-fiz-optik',
      intent: 'yanlis',
      denemeId: deneme.id,
      imageIds: ['b1'],
      note: 'Işık mercekten geçerken kırılır.',
    });

    expect((await queryQuestions({ text: 'ışık' })).map((x) => x.id)).toEqual([q.id]);
    expect((await queryQuestions({ text: 'ISIK' })).map((x) => x.id)).toEqual([q.id]);
    expect((await queryQuestions({ text: 'isik' })).map((x) => x.id)).toEqual([q.id]);
    expect((await queryQuestions({ text: 'ozdebir' })).map((x) => x.id)).toEqual([q.id]);
    expect((await queryQuestions({ text: 'ayna' })).map((x) => x.id)).toEqual([q.id]); // topic alias
  });

  it('round-trips encodeFilter/decodeFilter and encodeDeckOptions/decodeDeckOptions with Turkish text', () => {
    const filter: DeckFilter = {
      exams: ['TYT', 'AYT'],
      subjectIds: ['tyt-fiz', 'ayt-mat'],
      intents: ['yanlis', 'kalip_tuzak'],
      errorTypes: ['kavram', 'kalip'],
      bookmarkedOnly: true,
      minLapses: 3,
      addedWithinDays: 7,
      text: 'Çalışma — ğüşıİöç IŞIK',
    };

    const encoded = encodeFilter(filter);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeFilter(encoded)).toEqual(filter);
    expect(decodeFilter('')).toEqual({});
    expect(decodeFilter('!!!corrupted!!!')).toEqual({});

    const opts: DeckOptions = {
      mode: 'leech',
      filter,
      limit: 25,
      shuffle: true,
      blindSpotInjection: false,
      timer: 'pressure',
    };
    const encOpts = encodeDeckOptions(opts);
    expect(decodeDeckOptions(encOpts)).toEqual(opts);
    expect(decodeDeckOptions('invalid')).toBeNull();
  });
});
