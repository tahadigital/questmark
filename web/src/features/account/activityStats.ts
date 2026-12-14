import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db/db';
import {
  computeEffectiveStreakSummary,
  emptyStreakState,
  getEffectiveStreakSummary,
  localDateKey,
  type EffectiveStreakSummary,
} from '../../core/streak';
import { subjectById } from '../../core/taxonomy/subjects';
import { DAY_MS, toLocalDayKey } from '../../core/time';
import type {
  DailyActivityRecord,
  FocusSessionRecord,
  Question,
  ReviewLog,
  StudyStopwatchLog,
} from '../../core/types';

export type ActivityPeriod = 'week' | 'month' | 'all';

export interface ActivityDayPoint {
  date: string; // YYYY-MM-DD
  shortLabel: string; // e.g. 'Pzt', '14'
  questionsAdded: number;
  reviewsDone: number;
  solvedCount: number;
  stuckCount: number;
  studyMinutes: number;
  /** Weighted activity score used for heatmap intensity (0..4) */
  level: 0 | 1 | 2 | 3 | 4;
  totalEvents: number;
}

export interface ActivitySubjectRow {
  subjectId: string;
  name: string;
  short: string;
  color: string;
  questionsAdded: number;
  reviewsDone: number;
  studyMinutes: number;
  accuracyPct: number | null;
  score: number;
}

export interface ActivitySnapshot {
  period: ActivityPeriod;
  questionsAdded: number;
  totalQuestions: number;
  reviewsDone: number;
  solvedReviews: number;
  gradedReviews: number;
  accuracyPct: number | null;
  studyMinutes: number;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
  /** Series for bar chart (7 days for week, 30 days for month, 30 days or 12 weeks for all) */
  chartDays: ActivityDayPoint[];
  /** Last 84 days (12 weeks) for heatmap view */
  heatmapDays: ActivityDayPoint[];
  subjects: ActivitySubjectRow[];
}

export interface ActivityDataInput {
  questions: Question[];
  reviewLogs: ReviewLog[];
  stopwatchLogs: StudyStopwatchLog[];
  focusSessions: FocusSessionRecord[];
  dailyActivity: DailyActivityRecord[];
  streakSummary: EffectiveStreakSummary;
}

const WEEKDAY_SHORT_TR = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'] as const;

function shortDayLabel(dateKey: string, mode: 'weekday' | 'daynum'): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  if (mode === 'daynum') {
    return String(parts[2]);
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return WEEKDAY_SHORT_TR[d.getDay()] ?? String(parts[2]);
}

function heatLevel(events: number, studyMin: number): 0 | 1 | 2 | 3 | 4 {
  const score = events + Math.floor(studyMin / 15);
  if (score <= 0) return 0;
  if (score <= 2) return 1;
  if (score <= 6) return 2;
  if (score <= 14) return 3;
  return 4;
}

/**
 * Computes the fallback streak from raw ReviewLogs (matches StreakBadgesSheet behavior
 * so older users who reviewed before v4 dailyActivity still see their real streak).
 */
export function computeReviewLogStreak(
  reviewLogs: ReviewLog[],
  todayKey: string,
): { current: number; longest: number } {
  const daySet = new Set<string>();
  for (const log of reviewLogs) {
    if (Number.isFinite(log.at)) {
      daySet.add(toLocalDayKey(log.at));
    }
  }
  if (daySet.size === 0) return { current: 0, longest: 0 };

  const sorted = Array.from(daySet).sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(`${sorted[i - 1]}T00:00:00Z`);
    const cur = Date.parse(`${sorted[i]}T00:00:00Z`);
    const diff = Math.round((cur - prev) / DAY_MS);
    if (diff === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else if (diff > 1) {
      run = 1;
    }
  }

  // Current streak ending today or yesterday
  const todayUtc = Date.parse(`${todayKey}T00:00:00Z`);
  let cursorUtc = todayUtc;
  let current = 0;
  const formatUtc = (ms: number): string => {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate(),
    ).padStart(2, '0')}`;
  };

  if (!daySet.has(formatUtc(cursorUtc))) {
    cursorUtc -= DAY_MS;
  }
  while (daySet.has(formatUtc(cursorUtc))) {
    current += 1;
    cursorUtc -= DAY_MS;
  }

  return { current, longest: Math.max(longest, current) };
}

export function formatStudyMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} dk`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h} sa` : `${h} sa ${m} dk`;
}

/**
 * Pure, deterministic computation of all Aktivite screen metrics from local DB rows.
 */
export function computeActivityStats(
  input: ActivityDataInput,
  period: ActivityPeriod,
  now: number = Date.now(),
): ActivitySnapshot {
  const todayKey = toLocalDayKey(now);
  const periodDays = period === 'week' ? 7 : period === 'month' ? 30 : null;
  const startDateKey =
    periodDays !== null ? toLocalDayKey(now - (periodDays - 1) * DAY_MS) : null;

  const inPeriodDate = (dayKey: string): boolean => {
    if (dayKey > todayKey) return false;
    if (startDateKey !== null && dayKey < startDateKey) return false;
    return true;
  };

  const activeQuestions = input.questions.filter((q) => q.deletedAt === null);
  const questionById = new Map<string, Question>(activeQuestions.map((q) => [q.id, q]));

  // Per-day accumulators (keyed by YYYY-MM-DD)
  interface DayAcc {
    questionsAdded: number;
    reviewsDone: number;
    solvedCount: number;
    stuckCount: number;
    timedSec: number;
    dailyActivitySec: number;
    reviewSec: number;
  }
  const dayMap = new Map<string, DayAcc>();
  const getDay = (date: string): DayAcc => {
    let acc = dayMap.get(date);
    if (!acc) {
      acc = {
        questionsAdded: 0,
        reviewsDone: 0,
        solvedCount: 0,
        stuckCount: 0,
        timedSec: 0,
        dailyActivitySec: 0,
        reviewSec: 0,
      };
      dayMap.set(date, acc);
    }
    return acc;
  };

  // Per-subject accumulators (filtered by period)
  interface SubjAcc {
    questionsAdded: number;
    reviewsDone: number;
    solved: number;
    graded: number;
    studySec: number;
  }
  const subjMap = new Map<string, SubjAcc>();
  const getSubj = (subjectId: string): SubjAcc => {
    let acc = subjMap.get(subjectId);
    if (!acc) {
      acc = { questionsAdded: 0, reviewsDone: 0, solved: 0, graded: 0, studySec: 0 };
      subjMap.set(subjectId, acc);
    }
    return acc;
  };

  let questionsAdded = 0;
  for (const q of activeQuestions) {
    if (!Number.isFinite(q.createdAt)) continue;
    const dayKey = toLocalDayKey(q.createdAt);
    getDay(dayKey).questionsAdded += 1;
    if (inPeriodDate(dayKey)) {
      questionsAdded += 1;
      if (q.subjectId) {
        getSubj(q.subjectId).questionsAdded += 1;
      }
    }
  }

  let reviewsDone = 0;
  let solvedReviews = 0;
  let gradedReviews = 0;

  for (const log of input.reviewLogs) {
    if (!Number.isFinite(log.at)) continue;
    const dayKey = toLocalDayKey(log.at);
    const dAcc = getDay(dayKey);
    dAcc.reviewsDone += 1;

    const isSolved = log.outcome === 'solved';
    const isStuck = log.outcome === 'stuck';
    if (isSolved) dAcc.solvedCount += 1;
    if (isStuck) dAcc.stuckCount += 1;

    const durSec =
      Number.isFinite(log.durationMs) && log.durationMs > 0
        ? Math.min(1800, log.durationMs / 1000)
        : 0;
    dAcc.reviewSec += durSec;

    if (inPeriodDate(dayKey)) {
      reviewsDone += 1;
      if (isSolved || isStuck) {
        gradedReviews += 1;
        if (isSolved) solvedReviews += 1;
      }
      const q = questionById.get(log.questionId);
      if (q?.subjectId) {
        const sAcc = getSubj(q.subjectId);
        sAcc.reviewsDone += 1;
        if (isSolved || isStuck) {
          sAcc.graded += 1;
          if (isSolved) sAcc.solved += 1;
        }
        sAcc.studySec += durSec;
      }
    }
  }

  for (const sw of input.stopwatchLogs) {
    if (!sw.date) continue;
    const sec = Number.isFinite(sw.durationSec) ? Math.max(0, sw.durationSec) : 0;
    getDay(sw.date).timedSec += sec;
    if (inPeriodDate(sw.date) && sw.subjectId) {
      getSubj(sw.subjectId).studySec += sec;
    }
  }

  for (const fs of input.focusSessions) {
    if (!Number.isFinite(fs.completedAt)) continue;
    const dayKey = toLocalDayKey(fs.completedAt);
    const sec = Number.isFinite(fs.actualSec) ? Math.max(0, fs.actualSec) : 0;
    getDay(dayKey).timedSec += sec;
    if (inPeriodDate(dayKey) && fs.subjectId) {
      getSubj(fs.subjectId).studySec += sec;
    }
  }

  for (const da of input.dailyActivity) {
    if (!da.date) continue;
    const sec = Number.isFinite(da.totalStudySec) ? Math.max(0, da.totalStudySec) : 0;
    const dAcc = getDay(da.date);
    dAcc.dailyActivitySec = Math.max(dAcc.dailyActivitySec, sec);
  }

  // Total study minutes & active days in period
  let totalPeriodStudySec = 0;
  let activeDays = 0;

  for (const [dateKey, dAcc] of dayMap.entries()) {
    if (!inPeriodDate(dateKey)) continue;
    const dayStudySec = Math.max(dAcc.timedSec, dAcc.dailyActivitySec) + dAcc.reviewSec;
    totalPeriodStudySec += dayStudySec;
    const hasActivity =
      dAcc.questionsAdded > 0 || dAcc.reviewsDone > 0 || dayStudySec >= 60;
    if (hasActivity) activeDays += 1;
  }

  const buildDayPoint = (dateKey: string, labelMode: 'weekday' | 'daynum'): ActivityDayPoint => {
    const dAcc = dayMap.get(dateKey);
    if (!dAcc) {
      return {
        date: dateKey,
        shortLabel: shortDayLabel(dateKey, labelMode),
        questionsAdded: 0,
        reviewsDone: 0,
        solvedCount: 0,
        stuckCount: 0,
        studyMinutes: 0,
        level: 0,
        totalEvents: 0,
      };
    }
    const sec = Math.max(dAcc.timedSec, dAcc.dailyActivitySec) + dAcc.reviewSec;
    const studyMinutes = Math.round(sec / 60);
    const totalEvents = dAcc.reviewsDone + dAcc.questionsAdded;
    return {
      date: dateKey,
      shortLabel: shortDayLabel(dateKey, labelMode),
      questionsAdded: dAcc.questionsAdded,
      reviewsDone: dAcc.reviewsDone,
      solvedCount: dAcc.solvedCount,
      stuckCount: dAcc.stuckCount,
      studyMinutes,
      level: heatLevel(totalEvents, studyMinutes),
      totalEvents,
    };
  };

  // Bar chart days: 7 days for week, 14 or 30 days for month/all
  const chartSpan = period === 'week' ? 7 : period === 'month' ? 30 : 30;
  const labelMode = period === 'week' ? 'weekday' : 'daynum';
  const chartDays: ActivityDayPoint[] = [];
  for (let i = chartSpan - 1; i >= 0; i--) {
    chartDays.push(buildDayPoint(toLocalDayKey(now - i * DAY_MS), labelMode));
  }

  // 84-day (12-week) heatmap
  const heatmapDays: ActivityDayPoint[] = [];
  for (let i = 83; i >= 0; i--) {
    heatmapDays.push(buildDayPoint(toLocalDayKey(now - i * DAY_MS), 'daynum'));
  }

  // Subject breakdown sorted by total engagement
  const subjects: ActivitySubjectRow[] = Array.from(subjMap.entries())
    .map(([subjectId, acc]) => {
      const meta = subjectById(subjectId);
      const studyMinutes = Math.round(acc.studySec / 60);
      const accuracyPct =
        acc.graded > 0 ? Math.round((acc.solved / acc.graded) * 100) : null;
      const score = acc.reviewsDone * 2 + acc.questionsAdded * 3 + Math.round(studyMinutes / 5);
      return {
        subjectId,
        name: meta?.name ?? subjectId,
        short: meta?.short ?? subjectId,
        color: meta?.color ?? '#64748B',
        questionsAdded: acc.questionsAdded,
        reviewsDone: acc.reviewsDone,
        studyMinutes,
        accuracyPct,
        score,
      };
    })
    .filter((row) => row.questionsAdded > 0 || row.reviewsDone > 0 || row.studyMinutes > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.reviewsDone - a.reviewsDone ||
        b.studyMinutes - a.studyMinutes ||
        a.name.localeCompare(b.name, 'tr'),
    );

  // Streak combining v4 streak summary and fallback review logs
  const reviewFallback = computeReviewLogStreak(input.reviewLogs, todayKey);
  const currentStreak = Math.max(input.streakSummary.displayStreak, reviewFallback.current);
  const longestStreak = Math.max(
    input.streakSummary.longestStreak,
    reviewFallback.longest,
    currentStreak,
  );
  const todayAcc = dayMap.get(todayKey);
  const activeToday =
    input.streakSummary.activeToday ||
    Boolean(
      todayAcc &&
        (todayAcc.reviewsDone > 0 ||
          todayAcc.questionsAdded > 0 ||
          Math.max(todayAcc.timedSec, todayAcc.dailyActivitySec) >= 300),
    );

  const accuracyPct =
    gradedReviews > 0 ? Math.round((solvedReviews / gradedReviews) * 100) : null;

  return {
    period,
    questionsAdded,
    totalQuestions: activeQuestions.length,
    reviewsDone,
    solvedReviews,
    gradedReviews,
    accuracyPct,
    studyMinutes: Math.round(totalPeriodStudySec / 60),
    activeDays,
    currentStreak,
    longestStreak,
    activeToday,
    chartDays,
    heatmapDays,
    subjects,
  };
}

export async function fetchActivityStats(
  period: ActivityPeriod,
  now: number = Date.now(),
): Promise<ActivitySnapshot> {
  const [questions, reviewLogs, stopwatchLogs, focusSessions, dailyActivity, streakSummary] =
    await Promise.all([
      db.questions.toArray(),
      db.reviewLogs.toArray(),
      db.studyStopwatchLogs.toArray(),
      db.focusSessions.toArray(),
      db.dailyActivity.toArray(),
      getEffectiveStreakSummary(localDateKey(now)),
    ]);

  return computeActivityStats(
    { questions, reviewLogs, stopwatchLogs, focusSessions, dailyActivity, streakSummary },
    period,
    now,
  );
}

const EMPTY_SNAPSHOT: ActivitySnapshot = computeActivityStats(
  {
    questions: [],
    reviewLogs: [],
    stopwatchLogs: [],
    focusSessions: [],
    dailyActivity: [],
    streakSummary: computeEffectiveStreakSummary(emptyStreakState()),
  },
  'week',
);

export function useActivityStats(period: ActivityPeriod): ActivitySnapshot {
  const data = useLiveQuery(() => fetchActivityStats(period), [period]);
  return data ?? { ...EMPTY_SNAPSHOT, period };
}
