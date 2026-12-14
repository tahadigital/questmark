import { describe, expect, it } from 'vitest';
import { computeEffectiveStreakSummary, emptyStreakState } from '../../../src/core/streak';
import { DAY_MS, toLocalDayKey } from '../../../src/core/time';
import type {
  DailyActivityRecord,
  FocusSessionRecord,
  Question,
  ReviewLog,
  StudyStopwatchLog,
} from '../../../src/core/types';
import {
  computeActivityStats,
  computeReviewLogStreak,
  formatStudyMinutes,
  type ActivityDataInput,
} from '../../../src/features/account/activityStats';

const NOW = new Date(2026, 4, 15, 14, 0, 0).getTime(); // 2026-05-15 14:00 local

function makeQuestion(id: string, subjectId: string, daysAgo: number, deletedAt: number | null = null): Question {
  const ts = NOW - daysAgo * DAY_MS;
  return {
    id,
    createdAt: ts,
    updatedAt: ts,
    deletedAt,
    exam: 'TYT',
    subjectId,
    topicId: null,
    intent: 'yanlis',
    denemeId: null,
    questionNo: null,
    source: null,
    imageIds: ['img-1'],
    solutionImageIds: [],
    audioNoteId: null,
    correctAnswer: null,
    userAnswer: null,
    note: '',
    aiNote: '',
    tags: [],
    errorTypes: [],
    difficulty: null,
    bookmarked: 0,
    stuckCount: 0,
    favorite: 0,
    archived: 0,
    srs: {
      due: ts,
      stability: 1,
      difficulty: 5,
      elapsedDays: 0,
      scheduledDays: 1,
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
  };
}

function makeReview(
  id: string,
  questionId: string,
  daysAgo: number,
  outcome: ReviewLog['outcome'],
  durationMs = 60_000,
): ReviewLog {
  const at = NOW - daysAgo * DAY_MS;
  return {
    id,
    questionId,
    sessionId: 'sess-1',
    at,
    outcome,
    understanding: outcome === 'solved' ? 'tam' : null,
    rating: outcome === 'solved' ? 3 : outcome === 'stuck' ? 1 : 0,
    durationMs,
    hintLevel: 0,
    isBlindSpot: 0,
    errorType: null,
    prevSrs: {
      due: at,
      stability: 1,
      difficulty: 5,
      elapsedDays: 0,
      scheduledDays: 1,
      reps: 0,
      lapses: 0,
      state: 0,
      lastReview: null,
    },
    prevMastery: {
      lastUnderstanding: null,
      lastOutcome: null,
      tamStreak: 0,
      lastTamAt: null,
      blindSpotDueAt: null,
      blindSpotChecks: 0,
      blindSpotCatches: 0,
      avgDurationMs: null,
    },
  };
}

function makeBaseInput(overrides: Partial<ActivityDataInput> = {}): ActivityDataInput {
  return {
    questions: [],
    reviewLogs: [],
    stopwatchLogs: [],
    focusSessions: [],
    dailyActivity: [],
    streakSummary: computeEffectiveStreakSummary(emptyStreakState(), toLocalDayKey(NOW)),
    ...overrides,
  };
}

describe('activityStats', () => {
  it('returns clean zeroed snapshot when database is empty', () => {
    const snap = computeActivityStats(makeBaseInput(), 'week', NOW);
    expect(snap.questionsAdded).toBe(0);
    expect(snap.totalQuestions).toBe(0);
    expect(snap.reviewsDone).toBe(0);
    expect(snap.accuracyPct).toBeNull();
    expect(snap.studyMinutes).toBe(0);
    expect(snap.activeDays).toBe(0);
    expect(snap.currentStreak).toBe(0);
    expect(snap.chartDays).toHaveLength(7);
    expect(snap.heatmapDays).toHaveLength(84);
    expect(snap.subjects).toHaveLength(0);
  });

  it('filters questions, reviews, accuracy, and study minutes accurately per period', () => {
    const questions = [
      makeQuestion('q1', 'tyt-mat', 0),
      makeQuestion('q2', 'tyt-mat', 3),
      makeQuestion('q3', 'tyt-fiz', 12), // inside month, outside week
      makeQuestion('q4', 'tyt-turkce', 45), // inside all, outside month
      makeQuestion('q-del', 'tyt-mat', 1, NOW), // deleted, ignored
    ];

    const reviewLogs = [
      makeReview('r1', 'q1', 0, 'solved', 120_000), // 2 min
      makeReview('r2', 'q2', 1, 'solved', 60_000), // 1 min
      makeReview('r3', 'q2', 2, 'stuck', 120_000), // 2 min
      makeReview('r4', 'q1', 2, 'skip', 30_000), // skip does not affect accuracy
      makeReview('r5', 'q3', 15, 'stuck', 60_000), // inside month
      makeReview('r6', 'q4', 45, 'solved', 60_000), // inside all
    ];

    const stopwatchLogs: StudyStopwatchLog[] = [
      {
        id: 'sw1',
        date: toLocalDayKey(NOW),
        subjectId: 'tyt-mat',
        durationSec: 1800, // 30 min
        startedAt: NOW - 1800_000,
        endedAt: NOW,
        countedForStreak: true,
      },
      {
        id: 'sw2',
        date: toLocalDayKey(NOW - 10 * DAY_MS),
        subjectId: 'tyt-fiz',
        durationSec: 1200, // 20 min
        startedAt: NOW - 10 * DAY_MS - 1200_000,
        endedAt: NOW - 10 * DAY_MS,
        countedForStreak: true,
      },
    ];

    const focusSessions: FocusSessionRecord[] = [
      {
        id: 'fs1',
        preset: 'pomodoro_25',
        label: 'Odak',
        plannedMin: 25,
        actualSec: 1500, // 25 min today
        subjectId: 'tyt-fiz',
        completed: true,
        completedAt: NOW,
      },
    ];

    // dailyActivity mirrors stopwatch+focus (3300s) — must NOT double-count!
    const dailyActivity: DailyActivityRecord[] = [
      {
        date: toLocalDayKey(NOW),
        activities: ['stopwatch', 'focus'],
        count: 2,
        totalStudySec: 3300,
        firstActivityAt: NOW - 3600_000,
        updatedAt: NOW,
      },
    ];

    const input = makeBaseInput({
      questions,
      reviewLogs,
      stopwatchLogs,
      focusSessions,
      dailyActivity,
    });

    const week = computeActivityStats(input, 'week', NOW);
    expect(week.totalQuestions).toBe(4);
    expect(week.questionsAdded).toBe(2);
    expect(week.reviewsDone).toBe(4);
    expect(week.solvedReviews).toBe(2);
    expect(week.gradedReviews).toBe(3); // excludes 'skip'
    expect(week.accuracyPct).toBe(67); // 2/3 rounded
    // Study minutes in week: 30m stopwatch + 25m focus + (2+1+2+0.5)m review = 60.5 -> 61 dk
    expect(week.studyMinutes).toBe(61);
    expect(week.activeDays).toBe(4); // days 0, 1, 2, 3
    expect(week.chartDays).toHaveLength(7);
    expect(week.subjects.map((s) => s.subjectId)).toEqual(['tyt-mat', 'tyt-fiz']);
    expect(week.subjects[0].studyMinutes).toBe(36); // 30m + 5.5m reviews = 35.5 -> 36
    expect(week.subjects[1].studyMinutes).toBe(25);

    const month = computeActivityStats(input, 'month', NOW);
    expect(month.questionsAdded).toBe(3);
    expect(month.reviewsDone).toBe(5);
    expect(month.accuracyPct).toBe(50); // 2 solved / 4 graded
    expect(month.chartDays).toHaveLength(30);

    const all = computeActivityStats(input, 'all', NOW);
    expect(all.questionsAdded).toBe(4);
    expect(all.reviewsDone).toBe(6);
    expect(all.accuracyPct).toBe(60); // 3 solved / 5 graded
    expect(all.subjects).toHaveLength(3);
  });

  it('computes fallback streak from review logs and merges with streak engine summary', () => {
    const logs = [
      makeReview('r1', 'q1', 0, 'solved'),
      makeReview('r2', 'q1', 1, 'solved'),
      makeReview('r3', 'q1', 2, 'solved'),
      makeReview('r4', 'q1', 5, 'solved'),
    ];
    const fallback = computeReviewLogStreak(logs, toLocalDayKey(NOW));
    expect(fallback.current).toBe(3);
    expect(fallback.longest).toBe(3);

    const snap = computeActivityStats(makeBaseInput({ reviewLogs: logs }), 'week', NOW);
    expect(snap.currentStreak).toBe(3);
    expect(snap.longestStreak).toBe(3);
    expect(snap.activeToday).toBe(true);
  });

  it('formats study minutes cleanly in Turkish', () => {
    expect(formatStudyMinutes(0)).toBe('0 dk');
    expect(formatStudyMinutes(45)).toBe('45 dk');
    expect(formatStudyMinutes(60)).toBe('1 sa');
    expect(formatStudyMinutes(95)).toBe('1 sa 35 dk');
  });
});
