import { describe, expect, it } from 'vitest';
import { DAY_MS } from '../../../src/core/time';
import type { Deneme, ErrorLogEntry, Question, ReviewLog } from '../../../src/core/types';
import { BOOK_RECIPES, slugifyFilename } from '../../../src/features/books/recipes';
import {
  computeAnalytics,
  computeDenemeNetSummary,
  computeSubjectNet,
  isBlindSpotEligible,
  isLeechQuestion,
  isStuckOpen,
} from '../../../src/features/vault/analytics';

const NOW = new Date('2026-11-26T12:00:00Z').getTime();

function makeQuestion(overrides: Partial<Question> & { id: string }): Question {
  return {
    createdAt: NOW - 5 * DAY_MS,
    updatedAt: NOW - 1 * DAY_MS,
    deletedAt: null,
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: 'tyt-mat-sayi-kesir-problemleri',
    intent: 'yanlis',
    denemeId: null,
    questionNo: null,
    source: null,
    imageIds: ['blob-1'],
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
    stuckCount: 0,
    favorite: 0,
    archived: 0,
    srs: {
      due: NOW - DAY_MS,
      stability: 2,
      difficulty: 5,
      elapsedDays: 2,
      scheduledDays: 2,
      reps: 1,
      lapses: 0,
      state: 2,
      lastReview: NOW - 2 * DAY_MS,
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

describe('Vault analytics engine', () => {
  it('computes exact subject nets and deneme net summaries (D - Y/4)', () => {
    expect(computeSubjectNet(32, 6)).toBe(30.5);
    expect(computeSubjectNet(24, 3)).toBe(23.25);
    expect(computeSubjectNet(0, 4)).toBe(-1);

    const deneme: Deneme = {
      id: 'd-1',
      createdAt: NOW - 10 * DAY_MS,
      updatedAt: NOW - 10 * DAY_MS,
      deletedAt: null,
      name: 'Özdebir TYT TG-3',
      publisher: 'Özdebir',
      date: '2026-11-16',
      exam: 'TYT',
      nets: {
        'tyt-turkce': { d: 32, y: 6, b: 2 }, // 30.5
        'tyt-mat': { d: 24, y: 4, b: 2 }, // 23.0
      },
      note: '',
    };

    const summary = computeDenemeNetSummary(deneme);
    expect(summary.totalD).toBe(56);
    expect(summary.totalY).toBe(10);
    expect(summary.totalB).toBe(4);
    expect(summary.totalNet).toBe(53.5);
  });

  it('identifies leeches, stuckOpen, and blindSpot eligibility accurately', () => {
    const leechByStuck = makeQuestion({ id: 'l1', stuckCount: 3 });
    const leechByLapses = makeQuestion({
      id: 'l2',
      srs: {
        due: NOW,
        stability: 1,
        difficulty: 8,
        elapsedDays: 1,
        scheduledDays: 1,
        reps: 5,
        lapses: 4,
        state: 3,
        lastReview: NOW - DAY_MS,
      },
    });
    const normal = makeQuestion({ id: 'n1', stuckCount: 1 });
    expect(isLeechQuestion(leechByStuck)).toBe(true);
    expect(isLeechQuestion(leechByLapses)).toBe(true);
    expect(isLeechQuestion(normal)).toBe(false);

    const mastered = makeQuestion({
      id: 'm1',
      intent: 'yanlis',
      mastery: {
        lastUnderstanding: 'tam',
        lastOutcome: 'solved',
        tamStreak: 2,
        lastTamAt: NOW - 35 * DAY_MS,
        blindSpotDueAt: NOW - 5 * DAY_MS,
        blindSpotChecks: 1,
        blindSpotCatches: 0,
        avgDurationMs: 45000,
      },
      srs: {
        due: NOW + 20 * DAY_MS,
        stability: 30,
        difficulty: 4,
        elapsedDays: 10,
        scheduledDays: 40,
        reps: 4,
        lapses: 0,
        state: 2,
        lastReview: NOW - 35 * DAY_MS,
      },
    });
    expect(isStuckOpen(mastered)).toBe(false);
    expect(isBlindSpotEligible(mastered, NOW)).toBe(true);
  });

  it('computes exact totals, subject/topic counts, error distribution, weak topics, deneme groups & trends', () => {
    const denemeler: Deneme[] = [
      {
        id: 'd-tyt-1',
        createdAt: NOW - 14 * DAY_MS,
        updatedAt: NOW - 14 * DAY_MS,
        deletedAt: null,
        name: 'Özdebir TYT-1',
        publisher: 'Özdebir',
        date: '2026-11-12',
        exam: 'TYT',
        nets: { 'tyt-mat': { d: 20, y: 4, b: 6 } }, // 19 net
        note: '',
      },
      {
        id: 'd-tyt-2',
        createdAt: NOW - 4 * DAY_MS,
        updatedAt: NOW - 4 * DAY_MS,
        deletedAt: null,
        name: 'Orijinal TYT-2',
        publisher: 'Orijinal',
        date: '2026-11-22',
        exam: 'TYT',
        nets: { 'tyt-mat': { d: 26, y: 4, b: 0 } }, // 25 net
        note: '',
      },
      {
        id: 'd-ayt-1',
        createdAt: NOW - 6 * DAY_MS,
        updatedAt: NOW - 6 * DAY_MS,
        deletedAt: null,
        name: '3D AYT-1',
        publisher: '3D Yayınları',
        date: '2026-11-20',
        exam: 'AYT',
        nets: { 'ayt-mat': { d: 24, y: 4, b: 2 } }, // 23 net
        note: '',
      },
    ];

    const qs: Question[] = [
      // Q1: TYT Mat Problemler — leech, stuck, kavram + islem
      makeQuestion({
        id: 'q1',
        exam: 'TYT',
        subjectId: 'tyt-mat',
        topicId: 'tyt-mat-sayi-kesir-problemleri',
        intent: 'yanlis',
        denemeId: 'd-tyt-1',
        stuckCount: 4,
        errorTypes: ['kavram', 'islem'],
        updatedAt: NOW - DAY_MS,
        srs: {
          due: NOW - 2 * DAY_MS,
          stability: 1,
          difficulty: 8,
          elapsedDays: 1,
          scheduledDays: 1,
          reps: 5,
          lapses: 4,
          state: 3,
          lastReview: NOW - DAY_MS,
        },
        mastery: {
          lastUnderstanding: 'ezber',
          lastOutcome: 'stuck',
          tamStreak: 0,
          lastTamAt: null,
          blindSpotDueAt: null,
          blindSpotChecks: 2,
          blindSpotCatches: 1,
          avgDurationMs: 70000,
        },
      }),
      // Q2: TYT Mat Problemler — stuck, kavram
      makeQuestion({
        id: 'q2',
        exam: 'TYT',
        subjectId: 'tyt-mat',
        topicId: 'tyt-mat-sayi-kesir-problemleri',
        intent: 'yanlis',
        denemeId: 'd-tyt-2',
        stuckCount: 2,
        errorTypes: ['kavram'],
        updatedAt: NOW - 2 * DAY_MS,
        mastery: {
          lastUnderstanding: 'kismen',
          lastOutcome: 'stuck',
          tamStreak: 0,
          lastTamAt: null,
          blindSpotDueAt: null,
          blindSpotChecks: 0,
          blindSpotCatches: 0,
          avgDurationMs: null,
        },
      }),
      // Q3: TYT Türkçe Paragraf — mastered, not due, not stuck
      makeQuestion({
        id: 'q3',
        exam: 'TYT',
        subjectId: 'tyt-turkce',
        topicId: 'tyt-turkce-paragrafta-anlam',
        intent: 'yanlis',
        denemeId: 'd-tyt-2',
        stuckCount: 0,
        errorTypes: ['dikkat'],
        bookmarked: 1,
        srs: {
          due: NOW + 15 * DAY_MS,
          stability: 24,
          difficulty: 4,
          elapsedDays: 6,
          scheduledDays: 24,
          reps: 3,
          lapses: 0,
          state: 2,
          lastReview: NOW - 3 * DAY_MS,
        },
        mastery: {
          lastUnderstanding: 'tam',
          lastOutcome: 'solved',
          tamStreak: 3,
          lastTamAt: NOW - 3 * DAY_MS,
          blindSpotDueAt: NOW + 10 * DAY_MS,
          blindSpotChecks: 2,
          blindSpotCatches: 0,
          avgDurationMs: 42000,
        },
      }),
      // Q4: AYT Mat Türev — stuck once, older
      makeQuestion({
        id: 'q4',
        exam: 'AYT',
        subjectId: 'ayt-mat',
        topicId: 'ayt-mat-turev',
        intent: 'kalip_tuzak',
        denemeId: 'd-ayt-1',
        stuckCount: 1,
        errorTypes: ['kalip'],
        updatedAt: NOW - 20 * DAY_MS,
        srs: {
          due: NOW - DAY_MS,
          stability: 3,
          difficulty: 6,
          elapsedDays: 4,
          scheduledDays: 3,
          reps: 2,
          lapses: 1,
          state: 2,
          lastReview: NOW - 20 * DAY_MS,
        },
        mastery: {
          lastUnderstanding: 'kismen',
          lastOutcome: 'stuck',
          tamStreak: 0,
          lastTamAt: null,
          blindSpotDueAt: null,
          blindSpotChecks: 0,
          blindSpotCatches: 0,
          avgDurationMs: null,
        },
      }),
      // Q5: Soft-deleted (must be ignored!)
      makeQuestion({ id: 'q-del', deletedAt: NOW - DAY_MS, subjectId: 'tyt-fiz', stuckCount: 9 }),
      // Q6: Archived (must be ignored!)
      makeQuestion({ id: 'q-arch', archived: 1, subjectId: 'tyt-kim', stuckCount: 7 }),
    ];

    const errs: ErrorLogEntry[] = [
      // q1 already has 'kavram' in ErrorLog twice — should count 2 for kavram and 1 manual for 'islem' (no double count!)
      { id: 'e1', questionId: 'q1', at: NOW - 3 * DAY_MS, errorType: 'kavram', note: 'n1', source: 'ai', deletedAt: null },
      { id: 'e2', questionId: 'q1', at: NOW - DAY_MS, errorType: 'kavram', note: 'n2', source: 'manual', deletedAt: null },
      // Deleted error entry must be ignored
      { id: 'e-del', questionId: 'q2', at: NOW - DAY_MS, errorType: 'sure', note: '', source: 'manual', deletedAt: NOW },
    ];

    const logs: ReviewLog[] = [
      {
        id: 'r1',
        questionId: 'q1',
        sessionId: 's1',
        at: NOW - DAY_MS,
        outcome: 'stuck',
        understanding: 'ezber',
        rating: 1,
        durationMs: 60000,
        hintLevel: 2,
        isBlindSpot: 0,
        errorType: 'kavram',
        prevSrs: qs[0].srs,
        prevMastery: qs[0].mastery,
      },
      {
        id: 'r2',
        questionId: 'q3',
        sessionId: 's1',
        at: NOW,
        outcome: 'solved',
        understanding: 'tam',
        rating: 3,
        durationMs: 40000,
        hintLevel: 0,
        isBlindSpot: 0,
        errorType: null,
        prevSrs: qs[2].srs,
        prevMastery: qs[2].mastery,
      },
    ];

    const snap = computeAnalytics(qs, logs, errs, denemeler, NOW);

    // Exact totals
    expect(snap.totals.questions).toBe(4);
    expect(snap.totals.due).toBe(3); // q1, q2, q4
    expect(snap.totals.stuckOpen).toBe(3); // q1, q2, q4
    expect(snap.totals.mastered).toBe(1); // q3
    expect(snap.totals.leeches).toBe(1); // q1
    expect(snap.totals.blindSpotChecks).toBe(4);
    expect(snap.totals.blindSpotCatches).toBe(1);
    expect(snap.totals.blindSpotCatchRate).toBe(0.25);

    // Subject breakdown sorted by stuck desc
    expect(snap.stuckBySubject[0]).toEqual({ subjectId: 'tyt-mat', stuck: 2, total: 2 });
    expect(snap.stuckBySubject.find((s) => s.subjectId === 'tyt-turkce')).toEqual({
      subjectId: 'tyt-turkce',
      stuck: 0,
      total: 1,
    });
    expect(snap.stuckBySubject.find((s) => s.subjectId === 'ayt-mat')).toEqual({
      subjectId: 'ayt-mat',
      stuck: 1,
      total: 1,
    });

    // Error type counts: q1(2 kavram from log + 1 islem manual) + q2(1 kavram manual) + q3(1 dikkat manual) + q4(1 kalip manual)
    expect(snap.errorTypeDist.kavram).toBe(3);
    expect(snap.errorTypeDist.islem).toBe(1);
    expect(snap.errorTypeDist.dikkat).toBe(1);
    expect(snap.errorTypeDist.kalip).toBe(1);
    expect(snap.errorTypeDist.sure).toBe(0);

    // Weak topic ordering: tyt-mat-sayi-kesir-problemleri (2 stuck, recent, 4 lapses) MUST be #1 over ayt-mat-turev
    expect(snap.weakTopics.length).toBe(2);
    expect(snap.weakTopics[0].topicId).toBe('tyt-mat-sayi-kesir-problemleri');
    expect(snap.weakTopics[0].dominantErrorType).toBe('kavram');
    expect(snap.weakTopics[0].dominantErrorPct).toBe(75); // 3 kavram out of 4 total errors (3 kavram + 1 islem)
    expect(snap.weakTopics[1].topicId).toBe('ayt-mat-turev');
    expect(snap.weakTopics[0].score).toBeGreaterThan(snap.weakTopics[1].score);

    // Deneme groups (desc by date) and TYT trend (asc chronological)
    expect(snap.denemeGroups.map((g) => g.deneme.id)).toEqual(['d-tyt-2', 'd-ayt-1', 'd-tyt-1']);
    expect(snap.denemeTrends.TYT.map((p) => p.net)).toEqual([19, 25]);
    expect(snap.denemeTrends.AYT.map((p) => p.net)).toEqual([23]);

    // Activity heatmap: 120 days, total 2 reviews
    expect(snap.activity).toHaveLength(120);
    expect(snap.activity.reduce((s, d) => s + d.reviews, 0)).toBe(2);
  });

  it('evaluates Smart Recipes and Turkish filename slugifier cleanly', () => {
    const qs = [
      makeQuestion({ id: 'b1', bookmarked: 1, stuckCount: 3, intent: 'yanlis' }),
      makeQuestion({ id: 'b2', bookmarked: 0, stuckCount: 0, intent: 'kalip_tuzak' }),
    ];

    const kitapSeckim = BOOK_RECIPES.find((r) => r.id === 'kitap_seckim')!;
    expect(kitapSeckim.selectQuestions(qs, NOW).map((q) => q.id)).toEqual(['b1']);

    const son48 = BOOK_RECIPES.find((r) => r.id === 'son_48_saat')!;
    expect(son48.selectQuestions(qs, NOW).map((q) => q.id)).toContain('b2');

    expect(slugifyFilename('Çalışma Kitabı — ğüşıİöç', NOW)).toBe('calisma-kitabi-gusiioc-20261126.pdf');
  });
});
