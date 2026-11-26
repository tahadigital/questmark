import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../src/core/settings';
import { DAY_MS } from '../../../src/core/time';
import type { Question, SrsState } from '../../../src/core/types';
import {
  applyReviewOutcome,
  effectiveRetention,
  examCapDays,
  examDateEpochMs,
  resolveRating,
  scheduleSrs,
} from '../../../src/scheduler';

const NOW = new Date(2026, 10, 26, 12, 0, 0).getTime(); // 2026-11-26 12:00 local

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: overrides.id ?? 'q-1',
    createdAt: NOW - 10 * DAY_MS,
    updatedAt: NOW - 10 * DAY_MS,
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
      stability: 12,
      difficulty: 5,
      elapsedDays: 12,
      scheduledDays: 12,
      reps: 3,
      lapses: 0,
      state: 2, // Review
      lastReview: NOW - 12 * DAY_MS,
    },
    mastery: {
      lastUnderstanding: 'kismen',
      lastOutcome: 'solved',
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

describe('Scheduler §5.5 Rating Table & Anti-Illusion Guardrail', () => {
  const pressure = DEFAULT_SETTINGS.pressureSecondsPerQuestion; // TYT 75s, AYT 90s, YDT 60s

  it('row 1a: right + tam + fast Review (<= 0.6 * target) -> Easy (4)', () => {
    const decision = resolveRating({
      outcome: 'solved',
      understanding: 'tam',
      hintLevel: 0,
      durationMs: 40_000, // <= 75_000 * 0.6 = 45_000
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(decision.rating).toBe(4);
    expect(decision.effectiveUnderstanding).toBe('tam');
    expect(decision.guardrailApplied).toBe(false);
  });

  it('row 1b: right + tam + slow Review OR New card -> Good (3)', () => {
    const slow = resolveRating({
      outcome: 'solved',
      understanding: 'tam',
      hintLevel: 0,
      durationMs: 60_000, // > 45_000
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(slow.rating).toBe(3);

    const newCardFast = resolveRating({
      outcome: 'solved',
      understanding: 'tam',
      hintLevel: 0,
      durationMs: 20_000,
      srsState: 0, // New -> never Easy jump on first rep
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(newCardFast.rating).toBe(3);
  });

  it('row 2: right + kismen -> Hard (2), no interval cap', () => {
    const decision = resolveRating({
      outcome: 'solved',
      understanding: 'kismen',
      hintLevel: 0,
      durationMs: 30_000,
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(decision.rating).toBe(2);
    expect(decision.intervalCapDays).toBeUndefined();
    expect(decision.effectiveUnderstanding).toBe('kismen');
  });

  it('row 3: right + ezber -> Hard (2) + interval cap 3 days ("fragile")', () => {
    const decision = resolveRating({
      outcome: 'solved',
      understanding: 'ezber',
      hintLevel: 0,
      durationMs: 30_000,
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(decision.rating).toBe(2);
    expect(decision.intervalCapDays).toBe(3);
    expect(decision.effectiveUnderstanding).toBe('ezber');
  });

  it('row 4: left (stuck) + hint <= 1 + solvedAfterHint -> Hard (2) + cap 2 days + forces understanding >= kismen', () => {
    const decision = resolveRating({
      outcome: 'stuck',
      understanding: 'tam', // even if student taps 'tam'
      hintLevel: 1,
      solvedAfterHint: true,
      durationMs: 25_000,
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(decision.rating).toBe(2);
    expect(decision.intervalCapDays).toBe(2);
    expect(decision.effectiveUnderstanding).toBe('kismen');
    expect(decision.guardrailApplied).toBe(true);
  });

  it('row 5: left (stuck) + hint >= 2 or !solvedAfterHint -> Again (1)', () => {
    const deepHint = resolveRating({
      outcome: 'stuck',
      understanding: 'tam',
      hintLevel: 2,
      solvedAfterHint: true,
      durationMs: 50_000,
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(deepHint.rating).toBe(1);

    const notSolved = resolveRating({
      outcome: 'stuck',
      understanding: 'kismen',
      hintLevel: 1,
      solvedAfterHint: false,
      durationMs: 50_000,
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(notSolved.rating).toBe(1);
  });

  it('row 6: up (bookmark) / down (skip) -> rating 0 (no SRS change)', () => {
    const up = resolveRating({
      outcome: 'bookmark',
      understanding: null,
      hintLevel: 0,
      durationMs: 1000,
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    const down = resolveRating({
      outcome: 'skip',
      understanding: null,
      hintLevel: 0,
      durationMs: 1000,
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(up.rating).toBe(0);
    expect(down.rating).toBe(0);
  });

  it('anti-illusion guardrail (A11): hint/solution-assisted right solve NEVER gets Good (3) or Easy (4)', () => {
    const hintedRight = resolveRating({
      outcome: 'solved',
      understanding: 'tam',
      hintLevel: 1,
      durationMs: 15_000,
      srsState: 2,
      exam: 'TYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(hintedRight.rating).toBe(2);
    expect(hintedRight.intervalCapDays).toBe(2);
    expect(hintedRight.effectiveUnderstanding).toBe('kismen');
    expect(hintedRight.guardrailApplied).toBe(true);

    const solutionRight = resolveRating({
      outcome: 'solved',
      understanding: 'tam',
      hintLevel: 0,
      solutionAssisted: true,
      durationMs: 15_000,
      srsState: 2,
      exam: 'AYT',
      pressureSecondsPerQuestion: pressure,
    });
    expect(solutionRight.rating).toBe(2);
    expect(solutionRight.effectiveUnderstanding).toBe('kismen');
    expect(solutionRight.guardrailApplied).toBe(true);
  });
});

describe('Exam-Date Cap, Interval Caps & Retention Boost', () => {
  it('never schedules any card on or after YKS examDate', () => {
    // Exam is 10 days from NOW: 2026-12-06
    const examDate = '2026-12-06';
    const examMs = examDateEpochMs(examDate)!;
    const highStabilitySrs: SrsState = {
      due: NOW - DAY_MS,
      stability: 80,
      difficulty: 3,
      elapsedDays: 60,
      scheduledDays: 80,
      reps: 8,
      lapses: 0,
      state: 2,
      lastReview: NOW - 60 * DAY_MS,
    };

    const nextEasy = scheduleSrs(
      highStabilitySrs,
      4,
      { desiredRetention: 0.9, examDate },
      NOW,
    );
    expect(nextEasy.due).toBeLessThan(examMs);
    expect(examCapDays(examDate, NOW)).toBe(9);
  });

  it('raises desired retention to at least 0.93 within last 14 days before YKS', () => {
    expect(effectiveRetention(0.88, '2026-12-06', NOW)).toBe(0.93);
    expect(effectiveRetention(0.95, '2026-12-06', NOW)).toBe(0.95);
    expect(effectiveRetention(0.88, '2027-06-19', NOW)).toBe(0.88);
  });

  it('enforces 3-day fragile cap for ezber and 2-day cap for hint-assisted solves', () => {
    const q = makeQuestion({
      srs: {
        due: NOW - DAY_MS,
        stability: 45,
        difficulty: 4,
        elapsedDays: 30,
        scheduledDays: 45,
        reps: 5,
        lapses: 0,
        state: 2,
        lastReview: NOW - 30 * DAY_MS,
      },
    });

    const ezber = applyReviewOutcome(
      q,
      {
        sessionId: 's1',
        outcome: 'solved',
        understanding: 'ezber',
        hintLevel: 0,
        durationMs: 40_000,
        isBlindSpot: false,
        errorType: null,
      },
      DEFAULT_SETTINGS,
      NOW,
    );
    expect(ezber.nextSrs.due).toBeLessThanOrEqual(NOW + 3 * DAY_MS);
    expect(ezber.nextMastery.tamStreak).toBe(0);

    const hinted = applyReviewOutcome(
      q,
      {
        sessionId: 's1',
        outcome: 'stuck',
        understanding: 'tam',
        hintLevel: 1,
        solvedAfterHint: true,
        durationMs: 40_000,
        isBlindSpot: false,
        errorType: 'kavram',
      },
      DEFAULT_SETTINGS,
      NOW,
    );
    expect(hinted.nextSrs.due).toBeLessThanOrEqual(NOW + 2 * DAY_MS);
    expect(hinted.nextMastery.lastUnderstanding).toBe('kismen');
    expect(hinted.nextStuckCount).toBe(1);
    expect(hinted.nextErrorTypes[0]).toBe('kavram');
  });
});
