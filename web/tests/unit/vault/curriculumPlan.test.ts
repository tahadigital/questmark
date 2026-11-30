import { describe, expect, it } from 'vitest';
import { SUBJECTS } from '../../../src/core/taxonomy/subjects';
import { TOPICS } from '../../../src/core/taxonomy/topics';
import { DAY_MS } from '../../../src/core/time';
import type { Deneme, Question, ReviewLog, Settings } from '../../../src/core/types';
import { BOOK_RECIPES } from '../../../src/features/books/recipes';
import {
  computeCurriculumMastery,
  computeTargetGap,
  generateWeeklyStudyPlan,
} from '../../../src/features/vault/curriculumPlan';
import { shareCardFilename } from '../../../src/features/vault/shareCard';

const NOW = new Date('2026-11-30T10:00:00Z').getTime();

function makeQuestion(overrides: Partial<Question> & { id: string }): Question {
  return {
    createdAt: NOW - 10 * DAY_MS,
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
      stability: 3,
      difficulty: 5,
      elapsedDays: 2,
      scheduledDays: 3,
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

describe('YKS Curriculum Mastery, Target Net Gap & 7-Day Smart Study Plan', () => {
  it('covers all 23 ÖSYM subjects and all built-in topics with accurate mastery classification', () => {
    const qs: Question[] = [
      // Mastered topic: tyt-turkce / paragrafta-anlam
      makeQuestion({
        id: 'q-mastered-1',
        exam: 'TYT',
        subjectId: 'tyt-turkce',
        topicId: 'tyt-turkce-paragrafta-anlam',
        intent: 'yanlis',
        srs: {
          due: NOW + 15 * DAY_MS,
          stability: 24,
          difficulty: 4,
          elapsedDays: 5,
          scheduledDays: 20,
          reps: 4,
          lapses: 0,
          state: 2,
          lastReview: NOW - 3 * DAY_MS,
        },
        mastery: {
          lastUnderstanding: 'tam',
          lastOutcome: 'solved',
          tamStreak: 2,
          lastTamAt: NOW - 3 * DAY_MS,
          blindSpotDueAt: NOW - 1 * DAY_MS,
          blindSpotChecks: 1,
          blindSpotCatches: 0,
          avgDurationMs: 40000,
        },
      }),
      // Weak topic: tyt-mat / sayi-kesir-problemleri (stuck + lapses)
      makeQuestion({
        id: 'q-weak-1',
        exam: 'TYT',
        subjectId: 'tyt-mat',
        topicId: 'tyt-mat-sayi-kesir-problemleri',
        intent: 'yanlis',
        stuckCount: 3,
        srs: {
          due: NOW - 2 * DAY_MS,
          stability: 1,
          difficulty: 8,
          elapsedDays: 1,
          scheduledDays: 1,
          reps: 4,
          lapses: 3,
          state: 3,
          lastReview: NOW - DAY_MS,
        },
        mastery: {
          lastUnderstanding: 'ezber',
          lastOutcome: 'stuck',
          tamStreak: 0,
          lastTamAt: null,
          blindSpotDueAt: null,
          blindSpotChecks: 0,
          blindSpotCatches: 0,
          avgDurationMs: 65000,
        },
      }),
      // Learning topic: ayt-mat / turev (kismen, solved, no lapses)
      makeQuestion({
        id: 'q-learning-1',
        exam: 'AYT',
        subjectId: 'ayt-mat',
        topicId: 'ayt-mat-turev',
        intent: 'kalip_tuzak',
        stuckCount: 0,
        mastery: {
          lastUnderstanding: 'kismen',
          lastOutcome: 'solved',
          tamStreak: 0,
          lastTamAt: null,
          blindSpotDueAt: null,
          blindSpotChecks: 0,
          blindSpotCatches: 0,
          avgDurationMs: 50000,
        },
      }),
      // Soft-deleted & archived should be excluded
      makeQuestion({
        id: 'q-deleted',
        deletedAt: NOW - DAY_MS,
        subjectId: 'ydt-ing',
        topicId: 'ydt-ing-vocabulary',
      }),
      makeQuestion({
        id: 'q-archived',
        archived: 1,
        subjectId: 'tyt-fiz',
        topicId: 'tyt-fiz-optik',
      }),
    ];

    const logs: ReviewLog[] = [
      {
        id: 'rl-1',
        questionId: 'q-weak-1',
        sessionId: 's1',
        at: NOW - DAY_MS,
        outcome: 'stuck',
        understanding: 'ezber',
        rating: 1,
        durationMs: 65000,
        hintLevel: 2,
        isBlindSpot: 0,
        errorType: 'kavram',
        prevSrs: qs[1].srs,
        prevMastery: qs[1].mastery,
      },
    ];

    const report = computeCurriculumMastery(qs, logs, NOW);

    // Must cover ALL 23 ÖSYM subjects (10 TYT + 12 AYT + 1 YDT)
    expect(SUBJECTS).toHaveLength(23);
    expect(report.subjects).toHaveLength(23);
    expect(report.totals.subjectCount).toBe(23);
    expect(report.byExam.TYT.subjectCount).toBe(10);
    expect(report.byExam.AYT.subjectCount).toBe(12);
    expect(report.byExam.YDT.subjectCount).toBe(1);
    expect(report.totals.totalTopics).toBe(TOPICS.length);
    expect(report.totals.totalQuestions).toBe(3);

    // Verify exact topic classifications
    const turkce = report.subjects.find((s) => s.subject.id === 'tyt-turkce')!;
    const paragraf = turkce.topics.find((t) => t.topicId === 'tyt-turkce-paragrafta-anlam')!;
    expect(paragraf.status).toBe('mastered');
    expect(paragraf.masteryPct).toBe(100);
    expect(paragraf.blindSpotCount).toBe(1);
    expect(turkce.masteryPct).toBe(100);

    const mat = report.subjects.find((s) => s.subject.id === 'tyt-mat')!;
    const prob = mat.topics.find((t) => t.topicId === 'tyt-mat-sayi-kesir-problemleri')!;
    expect(prob.status).toBe('weak');
    expect(prob.masteryPct).toBe(0);
    expect(prob.reviewCount).toBe(1);

    const aytMat = report.subjects.find((s) => s.subject.id === 'ayt-mat')!;
    const turev = aytMat.topics.find((t) => t.topicId === 'ayt-mat-turev')!;
    expect(turev.status).toBe('learning');
    expect(turev.masteryPct).toBe(45);

    // Excluded deleted/archived topics remain untouched
    const ydt = report.subjects.find((s) => s.subject.id === 'ydt-ing')!;
    expect(ydt.totalQuestions).toBe(0);
    expect(ydt.untouchedTopics).toBe(ydt.totalTopics);
    expect(ydt.topics.every((t) => t.status === 'untouched')).toBe(true);
  });

  it('computes TYT & AYT target net gaps, trend deltas, defaults, and days remaining', () => {
    const denemeler: Deneme[] = [
      {
        id: 'd-tyt-old',
        createdAt: NOW - 14 * DAY_MS,
        updatedAt: NOW - 14 * DAY_MS,
        deletedAt: null,
        name: 'Özdebir TYT 1',
        publisher: 'Özdebir',
        date: '2026-11-10',
        exam: 'TYT',
        nets: {
          'tyt-turkce': { d: 30, y: 8, b: 2 }, // 28
          'tyt-mat': { d: 28, y: 4, b: 8 }, // 27 -> total 55
        },
        note: '',
      },
      {
        id: 'd-tyt-new',
        createdAt: NOW - 2 * DAY_MS,
        updatedAt: NOW - 2 * DAY_MS,
        deletedAt: null,
        name: '3D TYT 2',
        publisher: '3D',
        date: '2026-11-28',
        exam: 'TYT',
        nets: {
          'tyt-turkce': { d: 34, y: 4, b: 2 }, // 33
          'tyt-mat': { d: 33, y: 4, b: 3 }, // 32 -> total 65
        },
        note: '',
      },
      {
        id: 'd-ayt-1',
        createdAt: NOW - 5 * DAY_MS,
        updatedAt: NOW - 5 * DAY_MS,
        deletedAt: null,
        name: 'Orijinal AYT 1',
        publisher: 'Orijinal',
        date: '2026-11-25',
        exam: 'AYT',
        nets: {
          'ayt-mat': { d: 32, y: 4, b: 4 }, // 31
          'ayt-fiz': { d: 12, y: 0, b: 2 }, // 12
          'ayt-kim': { d: 13, y: 0, b: 0 }, // 13 -> total 56 (above default 55!)
        },
        note: '',
      },
    ];

    const settings: Partial<Settings> = {
      examDate: '2027-06-19',
      targetTytNet: 90,
      targetAytNet: 55,
      dailyStudyMinutes: 120,
    };

    const gap = computeTargetGap(denemeler, settings, NOW);
    expect(gap.tyt.currentNet).toBe(65);
    expect(gap.tyt.targetNet).toBe(90);
    expect(gap.tyt.gap).toBe(25);
    expect(gap.tyt.trendDelta).toBe(10);
    expect(gap.tyt.latestDenemeName).toBe('3D TYT 2');
    expect(gap.tyt.progressPct).toBe(72);

    expect(gap.ayt.currentNet).toBe(56);
    expect(gap.ayt.targetNet).toBe(55);
    expect(gap.ayt.gap).toBe(-1); // exceeded goal by 1 net
    expect(gap.ayt.progressPct).toBe(100);

    expect(gap.daysRemaining).toBeGreaterThan(150);
    expect(gap.dailyStudyMinutes).toBe(120);

    // Defaults when optional v2 fields omitted
    const fallbackGap = computeTargetGap([], {}, NOW);
    expect(fallbackGap.tyt.targetNet).toBe(85);
    expect(fallbackGap.ayt.targetNet).toBe(55);
    expect(fallbackGap.dailyStudyMinutes).toBe(90);
    expect(fallbackGap.tyt.currentNet).toBeNull();
  });

  it('generates a deterministic 7-day prioritized study plan honoring dailyStudyMinutes and deep-links', () => {
    const qs: Question[] = [
      makeQuestion({
        id: 'w1',
        exam: 'TYT',
        subjectId: 'tyt-mat',
        topicId: 'tyt-mat-sayi-kesir-problemleri',
        stuckCount: 4,
        srs: {
          due: NOW - 2 * DAY_MS,
          stability: 1,
          difficulty: 8,
          elapsedDays: 1,
          scheduledDays: 1,
          reps: 4,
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
          blindSpotChecks: 0,
          blindSpotCatches: 0,
          avgDurationMs: null,
        },
      }),
      makeQuestion({
        id: 'w2',
        exam: 'AYT',
        subjectId: 'ayt-fiz',
        topicId: 'ayt-fiz-atislar',
        stuckCount: 2,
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
      makeQuestion({
        id: 'bs1',
        exam: 'TYT',
        subjectId: 'tyt-turkce',
        topicId: 'tyt-turkce-paragrafta-anlam',
        srs: {
          due: NOW + 15 * DAY_MS,
          stability: 20,
          difficulty: 4,
          elapsedDays: 10,
          scheduledDays: 20,
          reps: 4,
          lapses: 0,
          state: 2,
          lastReview: NOW - 10 * DAY_MS,
        },
        mastery: {
          lastUnderstanding: 'tam',
          lastOutcome: 'solved',
          tamStreak: 2,
          lastTamAt: NOW - 10 * DAY_MS,
          blindSpotDueAt: NOW - DAY_MS,
          blindSpotChecks: 0,
          blindSpotCatches: 0,
          avgDurationMs: null,
        },
      }),
    ];

    const mastery = computeCurriculumMastery(qs, [], NOW);
    const settings: Partial<Settings> = { dailyStudyMinutes: 105 };

    const planA = generateWeeklyStudyPlan(mastery, qs, settings, NOW);
    const planB = generateWeeklyStudyPlan(mastery, qs, settings, NOW);

    expect(planA).toHaveLength(7);
    expect(JSON.stringify(planA)).toBe(JSON.stringify(planB));

    // Day 0 starts with weakest topic (tyt-mat-sayi-kesir-problemleri)
    expect(planA[0].dayLabel).toContain('Bugün');
    expect(planA[0].blocks[0].kind).toBe('weak_topic');
    expect(planA[0].blocks[0].topicId).toBe('tyt-mat-sayi-kesir-problemleri');

    // Every single day matches dailyStudyMinutes budget & valid deep-links
    for (const day of planA) {
      expect(day.totalMinutes).toBe(105);
      expect(day.blocks.reduce((s, b) => s + b.minutes, 0)).toBe(105);
      for (const b of day.blocks) {
        expect(
          b.href.startsWith('#/review/session?o=') || b.href.startsWith('#/review/exam?exam='),
        ).toBe(true);
      }
    }

    // Must schedule at least one blind_spot block & one mini_exam block across the week
    const allKinds = new Set(planA.flatMap((d) => d.blocks.map((b) => b.kind)));
    expect(allKinds.has('weak_topic')).toBe(true);
    expect(allKinds.has('due_review')).toBe(true);
    expect(allKinds.has('blind_spot')).toBe(true);
    expect(allKinds.has('mini_exam')).toBe(true);

    // Compact 30-min budget & empty vault still work cleanly
    const emptyMastery = computeCurriculumMastery([], [], NOW);
    const compactPlan = generateWeeklyStudyPlan(emptyMastery, [], { dailyStudyMinutes: 30 }, NOW);
    expect(compactPlan).toHaveLength(7);
    for (const day of compactPlan) {
      expect(day.totalMinutes).toBe(30);
      expect(day.blocks.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('includes the Son 48 Saat Cep Özet (Altın Kurallar) recipe and generates clean PNG filenames', () => {
    const pocketRecipe = BOOK_RECIPES.find((r) => r.id === 'son_48_saat_cep_ozet');
    expect(pocketRecipe).toBeDefined();
    expect(pocketRecipe!.configPatch.presetKind).toBe('pocket_rules');

    const qRule = makeQuestion({
      id: 'qr1',
      exam: 'TYT',
      subjectId: 'tyt-fiz',
      goldenRule: 'Işık yoğun ortamdan az yoğun ortama geçerken normalden uzaklaşır.',
    });
    const qNoRule = makeQuestion({ id: 'qr2', note: '' });
    expect(pocketRecipe!.selectQuestions([qRule, qNoRule], NOW).map((q) => q.id)).toEqual(['qr1']);

    expect(shareCardFilename(qRule)).toBe('questmark-tyt-fizik-kart.png');
  });
});
