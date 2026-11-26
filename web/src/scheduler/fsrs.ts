import {
  createEmptyCard,
  forgetting_curve,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import { DAY_MS, daysUntil } from '../core/time';
import type { FsrsRating, Settings, SrsState } from '../core/types';

export const MAX_DAYS_FALLBACK = 36500;

/**
 * Maximum interval (days) allowed so that no card is scheduled on or after YKS examDate.
 * ARCHITECTURE.md §5.5: maximumInterval = max(1, daysUntil(examDate) - 1)
 */
export function examCapDays(examDate: string | undefined, now: number = Date.now()): number | null {
  if (!examDate) return null;
  const remaining = daysUntil(examDate, now);
  if (!Number.isFinite(remaining)) return null;
  return Math.max(1, remaining - 1);
}

/**
 * Computes effective desired retention:
 * Within the last 14 days before YKS examDate, raise retention to max(setting, 0.93).
 */
export function effectiveRetention(
  desiredRetention: number,
  examDate: string | undefined,
  now: number = Date.now(),
): number {
  const clamped = Math.max(0.8, Math.min(0.95, desiredRetention || 0.9));
  if (!examDate) return clamped;
  const remaining = daysUntil(examDate, now);
  if (remaining > 0 && remaining <= 14) {
    return Math.max(clamped, 0.93);
  }
  return clamped;
}

/**
 * Exam midnight epoch ms (local start of exam day) for hard due-date clamping.
 */
export function examDateEpochMs(examDate: string | undefined): number | null {
  if (!examDate) return null;
  const parts = examDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime();
}

export function srsToCard(srs: SrsState): Card {
  if (srs.state === 0 && srs.reps === 0 && srs.lastReview === null) {
    return createEmptyCard(new Date(srs.due));
  }
  return {
    due: new Date(srs.due),
    stability: Math.max(0, srs.stability),
    difficulty: Math.max(1, Math.min(10, srs.difficulty || 5)),
    elapsed_days: Math.max(0, srs.elapsedDays),
    scheduled_days: Math.max(0, srs.scheduledDays),
    reps: Math.max(0, srs.reps),
    lapses: Math.max(0, srs.lapses),
    state: srs.state as State,
    last_review: srs.lastReview != null ? new Date(srs.lastReview) : undefined,
  };
}

export function cardToSrs(card: Card): SrsState {
  const stateNum = Number(card.state);
  const clampedState = (stateNum >= 0 && stateNum <= 3 ? stateNum : 0) as 0 | 1 | 2 | 3;
  return {
    due: card.due.getTime(),
    stability: Number(card.stability.toFixed(4)),
    difficulty: Number(card.difficulty.toFixed(4)),
    elapsedDays: Math.max(0, Math.round(card.elapsed_days)),
    scheduledDays: Math.max(0, Math.round(card.scheduled_days)),
    reps: card.reps,
    lapses: card.lapses,
    state: clampedState,
    lastReview: card.last_review ? card.last_review.getTime() : null,
  };
}

export function computeRetrievability(srs: SrsState, now: number = Date.now()): number {
  if (srs.state === 0 || srs.lastReview === null || srs.stability <= 0) {
    return 0;
  }
  const elapsedDays = Math.max(0, (now - srs.lastReview) / DAY_MS);
  const r = forgetting_curve(elapsedDays, Math.max(0.01, srs.stability));
  return Math.max(0, Math.min(1, r));
}

export interface FsrsScheduleParams {
  desiredRetention?: number;
  examDate?: string;
  intervalCapDays?: number;
}

export function createFsrs(params: FsrsScheduleParams = {}, now: number = Date.now()) {
  const retention = effectiveRetention(params.desiredRetention ?? 0.9, params.examDate, now);
  const examCap = examCapDays(params.examDate, now);
  let maxInterval = MAX_DAYS_FALLBACK;
  if (examCap !== null) {
    maxInterval = Math.min(maxInterval, examCap);
  }
  if (params.intervalCapDays !== undefined && params.intervalCapDays > 0) {
    maxInterval = Math.min(maxInterval, Math.max(1, params.intervalCapDays));
  }

  return fsrs(
    generatorParameters({
      request_retention: retention,
      maximum_interval: Math.max(1, Math.floor(maxInterval)),
      enable_fuzz: false,
      enable_short_term: true,
    }),
  );
}

/**
 * Schedules the next SrsState using ts-fsrs, then enforces hard caps:
 * 1) Optional intervalCapDays (e.g., 3d for fragile/ezber, 2d for hint-assisted)
 * 2) Exam-date cap so due is strictly before examDate (when examDate is in the future)
 */
export function scheduleSrs(
  prev: SrsState,
  rating: FsrsRating,
  settings: Pick<Settings, 'desiredRetention' | 'examDate'>,
  now: number = Date.now(),
  intervalCapDays?: number,
): SrsState {
  const engine = createFsrs(
    {
      desiredRetention: settings.desiredRetention,
      examDate: settings.examDate,
      intervalCapDays,
    },
    now,
  );
  const card = srsToCard(prev);
  const grade = rating as Grade;
  const result = engine.repeat(card, new Date(now))[grade];
  const next = cardToSrs(result.card);

  // Enforce explicit interval cap in milliseconds (handles short-term or edge intervals)
  if (intervalCapDays !== undefined && intervalCapDays > 0) {
    const maxDueByCap = now + intervalCapDays * DAY_MS;
    if (next.due > maxDueByCap) {
      next.due = maxDueByCap;
      next.scheduledDays = Math.min(next.scheduledDays, intervalCapDays);
    }
  }

  // Hard exam-date cap: never schedule at or after examDate (if examDate is in the future)
  const examMs = examDateEpochMs(settings.examDate);
  if (examMs !== null && examMs > now) {
    // Cap strictly before exam day (at most examMs - 1 day, or now if exam is tomorrow)
    const latestAllowed = Math.max(now, examMs - DAY_MS);
    if (next.due >= examMs) {
      next.due = latestAllowed;
      next.scheduledDays = Math.max(0, Math.floor((next.due - now) / DAY_MS));
    }
  }

  return next;
}

export { Rating, State };
