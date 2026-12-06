import { db, type QuestmarkDB } from '../db/db';
import { emit } from '../events';
import type {
  DailyActivityRecord,
  StreakActivityKind,
  StreakBadgeTier,
  StreakState,
  StreakUpgradeEvent,
} from '../types';

export const STREAK_STATE_KV_KEY = 'streakState';
export const MIN_TIMED_STREAK_SEC = 300; // 5 minutes for stopwatch & focus
export const STREAK_MILESTONES = [10, 30, 50, 100, 150, 200] as const;

export const STREAK_TIERS: readonly StreakBadgeTier[] = [
  {
    milestone: 0,
    id: 'starter',
    title: 'Başlangıç',
    subtitle: 'İlk adımını at, serini başlat',
    gradientFrom: '#64748B',
    gradientTo: '#94A3B8',
    accent: '#64748B',
    iconKey: 'spark',
  },
  {
    milestone: 1,
    id: 'spark',
    title: 'Kıvılcım',
    subtitle: '1–9 gün · İlk ateş yandı',
    gradientFrom: '#F97316',
    gradientTo: '#F59E0B',
    accent: '#EA580C',
    iconKey: 'spark',
  },
  {
    milestone: 10,
    id: 'bronze',
    title: 'Bronz Alev',
    subtitle: '10–29 gün · Alışkanlık yerleşiyor',
    gradientFrom: '#B45309',
    gradientTo: '#D97706',
    accent: '#B45309',
    iconKey: 'bronze',
  },
  {
    milestone: 30,
    id: 'silver',
    title: 'Gümüş Pusula',
    subtitle: '30–49 gün · İstikrarlı yürüyüş',
    gradientFrom: '#475569',
    gradientTo: '#94A3B8',
    accent: '#64748B',
    iconKey: 'silver',
  },
  {
    milestone: 50,
    id: 'gold',
    title: 'Altın Kıvılcım',
    subtitle: '50–99 gün · Güçlü tempo',
    gradientFrom: '#CA8A04',
    gradientTo: '#FACC15',
    accent: '#CA8A04',
    iconKey: 'gold',
  },
  {
    milestone: 100,
    id: 'emerald',
    title: 'Zümrüt Usta',
    subtitle: '100–149 gün · Üç haneli disiplin',
    gradientFrom: '#047857',
    gradientTo: '#10B981',
    accent: '#059669',
    iconKey: 'emerald',
  },
  {
    milestone: 150,
    id: 'sapphire',
    title: 'Safir Efsane',
    subtitle: '150–199 gün · Sarsılmaz irade',
    gradientFrom: '#1D4ED8',
    gradientTo: '#38BDF8',
    accent: '#2563EB',
    iconKey: 'sapphire',
  },
  {
    milestone: 200,
    id: 'diamond',
    title: 'Elmas Şampiyon',
    subtitle: '200+ gün · Zirvede süreklilik',
    gradientFrom: '#6D28D9',
    gradientTo: '#38BDF8',
    accent: '#7C3AED',
    iconKey: 'diamond',
  },
] as const;

const DAY_MS_UTC = 86_400_000;

export function localDateKey(input: number | Date = Date.now()): string {
  const d = input instanceof Date ? input : new Date(input);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKeyUtc(dateKey: string): number {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return NaN;
  }
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

export function diffCalendarDays(fromDateKey: string, toDateKey: string): number {
  const a = parseDateKeyUtc(fromDateKey);
  const b = parseDateKeyUtc(toDateKey);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / DAY_MS_UTC);
}

export function addCalendarDays(dateKey: string, deltaDays: number): string {
  const utcMs = parseDateKeyUtc(dateKey);
  if (!Number.isFinite(utcMs)) return dateKey;
  const d = new Date(utcMs + deltaDays * DAY_MS_UTC);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * ISO-8601 week key (`YYYY-Www`), where weeks start on Monday.
 * Used to reset the 1x weekly streak shield cleanly every Monday.
 */
export function isoWeekKey(dateKey: string): string {
  const utcMs = parseDateKeyUtc(dateKey);
  if (!Number.isFinite(utcMs)) return '1970-W01';
  const d = new Date(utcMs);
  const dayNum = d.getUTCDay() || 7; // Mon=1..Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // Nearest Thursday determines ISO year
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const weekNo = Math.ceil(((d.getTime() - yearStart) / DAY_MS_UTC + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function emptyStreakState(): StreakState {
  return {
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: null,
    lastCelebratedDate: null,
    unlockedMilestones: [],
    shieldWeekKey: null,
    shieldUsedThisWeek: false,
    shieldUsedDates: [],
    totalActiveDays: 0,
  };
}

export function normalizeStreakState(raw: Partial<StreakState> | null | undefined): StreakState {
  const base = emptyStreakState();
  if (!raw || typeof raw !== 'object') return base;
  const currentStreak =
    typeof raw.currentStreak === 'number' && Number.isFinite(raw.currentStreak)
      ? Math.max(0, Math.floor(raw.currentStreak))
      : 0;
  const longestStreak =
    typeof raw.longestStreak === 'number' && Number.isFinite(raw.longestStreak)
      ? Math.max(currentStreak, Math.floor(raw.longestStreak))
      : currentStreak;
  const unlockedMilestones = Array.isArray(raw.unlockedMilestones)
    ? Array.from(
        new Set(
          raw.unlockedMilestones
            .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
            .map((n) => Math.floor(n)),
        ),
      ).sort((a, b) => a - b)
    : [];
  const shieldUsedDates = Array.isArray(raw.shieldUsedDates)
    ? Array.from(
        new Set(raw.shieldUsedDates.filter((d): d is string => typeof d === 'string' && d.length === 10)),
      ).sort()
    : [];

  return {
    currentStreak,
    longestStreak,
    lastActiveDate: typeof raw.lastActiveDate === 'string' ? raw.lastActiveDate : null,
    lastCelebratedDate: typeof raw.lastCelebratedDate === 'string' ? raw.lastCelebratedDate : null,
    unlockedMilestones,
    shieldWeekKey: typeof raw.shieldWeekKey === 'string' ? raw.shieldWeekKey : null,
    shieldUsedThisWeek: Boolean(raw.shieldUsedThisWeek),
    shieldUsedDates,
    totalActiveDays:
      typeof raw.totalActiveDays === 'number' && Number.isFinite(raw.totalActiveDays)
        ? Math.max(0, Math.floor(raw.totalActiveDays))
        : 0,
  };
}

export function getTierForStreak(streak: number): StreakBadgeTier {
  const safe = Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0;
  let current = STREAK_TIERS[0];
  for (const tier of STREAK_TIERS) {
    if (safe >= tier.milestone) {
      current = tier;
    }
  }
  return current;
}

export function getNextMilestone(streak: number): StreakBadgeTier | null {
  const safe = Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0;
  for (const milestone of STREAK_MILESTONES) {
    if (safe < milestone) {
      return STREAK_TIERS.find((t) => t.milestone === milestone) ?? null;
    }
  }
  return null;
}

export function doesActivityQualifyForStreak(
  kind: StreakActivityKind,
  durationSec?: number,
): boolean {
  if (kind === 'stopwatch' || kind === 'focus') {
    return typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec >= MIN_TIMED_STREAK_SEC;
  }
  return true;
}

export interface StreakTransitionResult {
  nextState: StreakState;
  event: StreakUpgradeEvent | null;
  shieldedDate: string | null;
}

/**
 * Pure deterministic streak transition evaluator.
 * - Same calendar day (`gapDays <= 0`): no increment, returns `event: null`.
 * - Next calendar day (`gapDays === 1`): increments streak by 1.
 * - Missed 1 calendar day (`gapDays === 2`): consumes weekly 1-shield if available for current ISO week
 *   to keep the streak unbroken (`nextStreak = prevStreak + 1`); otherwise restarts streak at 1.
 * - Missed 2+ calendar days (`gapDays >= 3`): restarts streak at 1.
 */
export function evaluateStreakTransition(
  state: StreakState,
  todayDateKey: string,
  activityKind: StreakActivityKind,
): StreakTransitionResult {
  const current = normalizeStreakState(state);
  const currentWeek = isoWeekKey(todayDateKey);
  const shieldAlreadyUsedThisWeek =
    current.shieldWeekKey === currentWeek ? current.shieldUsedThisWeek : false;

  let prevStreak = 0;
  let nextStreak = 1;
  let shieldSavedStreak = false;
  let shieldedDate: string | null = null;

  if (current.lastActiveDate !== null) {
    const gapDays = diffCalendarDays(current.lastActiveDate, todayDateKey);
    if (gapDays <= 0) {
      return {
        nextState: current,
        event: null,
        shieldedDate: null,
      };
    }

    if (gapDays === 1) {
      prevStreak = current.currentStreak;
      nextStreak = prevStreak + 1;
    } else if (gapDays === 2 && current.currentStreak > 0 && !shieldAlreadyUsedThisWeek) {
      prevStreak = current.currentStreak;
      nextStreak = prevStreak + 1;
      shieldSavedStreak = true;
      shieldedDate = addCalendarDays(current.lastActiveDate, 1);
    } else {
      // Missed 2+ days or weekly shield already exhausted -> reset streak cleanly to 1
      prevStreak = 0;
      nextStreak = 1;
    }
  }

  let crossedMilestone: StreakBadgeTier | null = null;
  for (const milestone of STREAK_MILESTONES) {
    if (prevStreak < milestone && nextStreak >= milestone) {
      crossedMilestone = STREAK_TIERS.find((t) => t.milestone === milestone) ?? null;
    }
  }

  const unlockedSet = new Set<number>(current.unlockedMilestones);
  for (const milestone of STREAK_MILESTONES) {
    if (nextStreak >= milestone) {
      unlockedSet.add(milestone);
    }
  }

  const shieldUsedDates = shieldedDate
    ? Array.from(new Set([...current.shieldUsedDates, shieldedDate])).sort()
    : [...current.shieldUsedDates];

  const nextState: StreakState = {
    currentStreak: nextStreak,
    longestStreak: Math.max(current.longestStreak, nextStreak),
    lastActiveDate: todayDateKey,
    lastCelebratedDate: todayDateKey,
    unlockedMilestones: Array.from(unlockedSet).sort((a, b) => a - b),
    shieldWeekKey: currentWeek,
    shieldUsedThisWeek: shieldSavedStreak ? true : shieldAlreadyUsedThisWeek,
    shieldUsedDates,
    totalActiveDays: current.totalActiveDays + 1,
  };

  const event: StreakUpgradeEvent = {
    prevStreak,
    nextStreak,
    isFirstActivityToday: true,
    crossedMilestone,
    prevTier: getTierForStreak(prevStreak),
    nextTier: getTierForStreak(nextStreak),
    shieldSavedStreak,
    activityKind,
    date: todayDateKey,
  };

  return {
    nextState,
    event,
    shieldedDate,
  };
}

export interface EffectiveStreakSummary {
  displayStreak: number;
  longestStreak: number;
  activeToday: boolean;
  atRiskToday: boolean;
  shieldAvailableThisWeek: boolean;
  shieldWouldSaveToday: boolean;
  tier: StreakBadgeTier;
  nextMilestone: StreakBadgeTier | null;
  daysToNextMilestone: number;
  unlockedMilestones: number[];
  totalActiveDays: number;
  lastActiveDate: string | null;
  state: StreakState;
}

export function computeEffectiveStreakSummary(
  rawState: StreakState,
  todayDateKey: string = localDateKey(),
): EffectiveStreakSummary {
  const state = normalizeStreakState(rawState);
  const currentWeek = isoWeekKey(todayDateKey);
  const shieldAvailableThisWeek =
    state.shieldWeekKey === currentWeek ? !state.shieldUsedThisWeek : true;

  let displayStreak = 0;
  let activeToday = false;
  let atRiskToday = false;
  let shieldWouldSaveToday = false;

  if (state.lastActiveDate !== null && state.currentStreak > 0) {
    const gapDays = diffCalendarDays(state.lastActiveDate, todayDateKey);
    if (gapDays <= 0) {
      displayStreak = state.currentStreak;
      activeToday = true;
    } else if (gapDays === 1) {
      displayStreak = state.currentStreak;
      atRiskToday = true;
    } else if (gapDays === 2 && shieldAvailableThisWeek) {
      displayStreak = state.currentStreak;
      atRiskToday = true;
      shieldWouldSaveToday = true;
    } else {
      displayStreak = 0;
    }
  }

  const tier = getTierForStreak(displayStreak);
  const nextMilestone = getNextMilestone(displayStreak);
  const daysToNextMilestone = nextMilestone ? Math.max(0, nextMilestone.milestone - displayStreak) : 0;

  return {
    displayStreak,
    longestStreak: state.longestStreak,
    activeToday,
    atRiskToday,
    shieldAvailableThisWeek,
    shieldWouldSaveToday,
    tier,
    nextMilestone,
    daysToNextMilestone,
    unlockedMilestones: state.unlockedMilestones,
    totalActiveDays: state.totalActiveDays,
    lastActiveDate: state.lastActiveDate,
    state,
  };
}

export async function getStreakState(targetDb: QuestmarkDB = db): Promise<StreakState> {
  const entry = await targetDb.kv.get(STREAK_STATE_KV_KEY);
  return normalizeStreakState(entry?.value as Partial<StreakState> | undefined);
}

export async function setStreakState(
  state: StreakState,
  targetDb: QuestmarkDB = db,
): Promise<StreakState> {
  const normalized = normalizeStreakState(state);
  await targetDb.kv.put({ key: STREAK_STATE_KV_KEY, value: normalized });
  return normalized;
}

export async function getEffectiveStreakSummary(
  dateKey: string = localDateKey(),
  targetDb: QuestmarkDB = db,
): Promise<EffectiveStreakSummary> {
  const state = await getStreakState(targetDb);
  return computeEffectiveStreakSummary(state, dateKey);
}

export async function recordStreakActivity(
  kind: StreakActivityKind,
  opts?: {
    durationSec?: number;
    dateKey?: string;
    silent?: boolean;
    targetDb?: QuestmarkDB;
  },
): Promise<StreakUpgradeEvent | null> {
  const targetDb = opts?.targetDb ?? db;
  const dateKey = opts?.dateKey ?? localDateKey();
  const durationSec = Math.max(0, Math.round(opts?.durationSec ?? 0));
  const now = Date.now();
  const qualifies = doesActivityQualifyForStreak(kind, durationSec);

  if (!qualifies) {
    // Still log study seconds to dailyActivity without incrementing streak or firing upgrade
    if (durationSec > 0) {
      await targetDb.transaction('rw', targetDb.dailyActivity, async () => {
        const existing = await targetDb.dailyActivity.get(dateKey);
        const updated: DailyActivityRecord = {
          date: dateKey,
          activities: existing ? [...existing.activities] : [],
          count: existing?.count ?? 0,
          totalStudySec: (existing?.totalStudySec ?? 0) + durationSec,
          ...(existing?.shieldUsed ? { shieldUsed: true } : {}),
          firstActivityAt: existing ? Math.min(existing.firstActivityAt, now) : now,
          updatedAt: now,
        };
        await targetDb.dailyActivity.put(updated);
      });
    }
    return null;
  }

  const emittedEvent = await targetDb.transaction(
    'rw',
    [targetDb.kv, targetDb.dailyActivity],
    async () => {
      const existingEntry = await targetDb.kv.get(STREAK_STATE_KV_KEY);
      const currentState = normalizeStreakState(existingEntry?.value as Partial<StreakState> | undefined);
      const { nextState, event, shieldedDate } = evaluateStreakTransition(currentState, dateKey, kind);

      const existingDay = await targetDb.dailyActivity.get(dateKey);
      const activities = existingDay ? [...existingDay.activities] : [];
      if (!activities.includes(kind)) {
        activities.push(kind);
      }

      const nextDay: DailyActivityRecord = {
        date: dateKey,
        activities,
        count: (existingDay?.count ?? 0) + 1,
        totalStudySec: (existingDay?.totalStudySec ?? 0) + durationSec,
        ...(existingDay?.shieldUsed ? { shieldUsed: true } : {}),
        firstActivityAt: existingDay ? Math.min(existingDay.firstActivityAt, now) : now,
        updatedAt: now,
      };
      await targetDb.dailyActivity.put(nextDay);

      if (shieldedDate) {
        const missedDay = await targetDb.dailyActivity.get(shieldedDate);
        const shieldedDay: DailyActivityRecord = {
          date: shieldedDate,
          activities: missedDay ? [...missedDay.activities] : [],
          count: missedDay?.count ?? 0,
          totalStudySec: missedDay?.totalStudySec ?? 0,
          shieldUsed: true,
          firstActivityAt: missedDay?.firstActivityAt ?? now,
          updatedAt: now,
        };
        await targetDb.dailyActivity.put(shieldedDay);
      }

      if (event) {
        await targetDb.kv.put({ key: STREAK_STATE_KV_KEY, value: nextState });
      }

      return event;
    },
  );

  if (emittedEvent && !opts?.silent && targetDb === db) {
    emit('streak:upgraded', emittedEvent);
  }

  return emittedEvent;
}
