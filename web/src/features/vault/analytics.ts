import { ERROR_TYPE_ORDER } from '../../core/taxonomy/labels';
import { DAY_MS, toLocalDayKey } from '../../core/time';
import type {
  Deneme,
  ErrorLogEntry,
  ErrorType,
  Exam,
  Question,
  ReviewLog,
  Understanding,
} from '../../core/types';

export interface SubjectStuckStat {
  subjectId: string;
  stuck: number;
  total: number;
}

export interface TopicStuckStat {
  topicId: string;
  subjectId: string;
  stuck: number;
  total: number;
  lastSeen: number;
}

export interface WeakTopicItem {
  topicId: string;
  subjectId: string;
  stuck: number;
  total: number;
  lapses: number;
  score: number;
  dominantErrorType: ErrorType | null;
  dominantErrorPct: number;
  errorBreakdown: Record<ErrorType, number>;
  lastSeen: number;
}

export interface DenemeGroupStat {
  deneme: Deneme;
  total: number;
  stuck: number;
  errorTypes: Record<ErrorType, number>;
  totalNet: number | null;
  totalD: number;
  totalY: number;
  totalB: number;
}

export interface DenemeTrendPoint {
  denemeId: string;
  name: string;
  date: string;
  net: number;
}

export interface AnalyticsSnapshot {
  totals: {
    questions: number;
    due: number;
    stuckOpen: number;
    mastered: number;
    leeches: number;
    blindSpotChecks: number;
    blindSpotCatches: number;
    blindSpotCatchRate: number;
  };
  stuckBySubject: SubjectStuckStat[];
  stuckByTopic: TopicStuckStat[];
  errorTypeDist: Record<ErrorType, number>;
  errorTypeBySubject: Record<string, Record<ErrorType, number>>;
  understandingDist: Record<Understanding | 'none', number>;
  denemeGroups: DenemeGroupStat[];
  denemeTrends: Record<Exam, DenemeTrendPoint[]>;
  activity: { day: string; reviews: number }[];
  weakTopics: WeakTopicItem[];
}

export function emptyErrorCounts(): Record<ErrorType, number> {
  return {
    kavram: 0,
    islem: 0,
    dikkat: 0,
    yorum: 0,
    kalip: 0,
    sure: 0,
    diger: 0,
  };
}

/**
 * A question is "stuck open" when its last outcome was stuck,
 * OR it was captured as a mistake ('yanlis') and has not yet been mastered ('tam').
 */
export function isStuckOpen(q: Question): boolean {
  return (
    q.mastery.lastOutcome === 'stuck' ||
    (q.intent === 'yanlis' && q.mastery.lastUnderstanding !== 'tam')
  );
}

/**
 * "Kronik Hata" (leech): lapses >= 4 OR stuckCount >= 3 (ARCHITECTURE.md §4 & §14-A5).
 */
export function isLeechQuestion(q: Question): boolean {
  return q.srs.lapses >= 4 || q.stuckCount >= 3;
}

/**
 * True when a mastered card is currently eligible for a Kör Nokta verification check.
 */
export function isBlindSpotEligible(q: Question, now: number = Date.now()): boolean {
  return (
    q.deletedAt === null &&
    q.archived === 0 &&
    q.mastery.lastUnderstanding === 'tam' &&
    q.srs.state === 2 &&
    q.mastery.blindSpotDueAt !== null &&
    q.mastery.blindSpotDueAt <= now
  );
}

/**
 * Standard ÖSYM YKS net calculation: 4 yanlış 1 doğruyu götürür -> D - Y / 4.
 */
export function computeSubjectNet(d: number, y: number): number {
  return Math.round((d - y / 4) * 100) / 100;
}

export function computeDenemeNetSummary(deneme: Deneme): {
  totalNet: number | null;
  totalD: number;
  totalY: number;
  totalB: number;
} {
  if (!deneme.nets) {
    return { totalNet: null, totalD: 0, totalY: 0, totalB: 0 };
  }
  const entries = Object.values(deneme.nets);
  if (entries.length === 0) {
    return { totalNet: null, totalD: 0, totalY: 0, totalB: 0 };
  }
  let totalD = 0;
  let totalY = 0;
  let totalB = 0;
  let hasAnyValue = false;
  for (const e of entries) {
    const d = Number.isFinite(e.d) ? Math.max(0, e.d) : 0;
    const y = Number.isFinite(e.y) ? Math.max(0, e.y) : 0;
    const b = Number.isFinite(e.b) ? Math.max(0, e.b) : 0;
    if (d > 0 || y > 0 || b > 0) hasAnyValue = true;
    totalD += d;
    totalY += y;
    totalB += b;
  }
  if (!hasAnyValue) {
    return { totalNet: null, totalD: 0, totalY: 0, totalB: 0 };
  }
  return {
    totalNet: computeSubjectNet(totalD, totalY),
    totalD,
    totalY,
    totalB,
  };
}

/**
 * Pure analytics computation engine (ARCHITECTURE.md §7.2 & §14-A8/A15).
 */
export function computeAnalytics(
  qs: Question[],
  logs: ReviewLog[],
  errs: ErrorLogEntry[],
  denemeler: Deneme[],
  now: number = Date.now(),
): AnalyticsSnapshot {
  const activeQs = qs.filter((q) => q.deletedAt === null && q.archived === 0);
  const activeQById = new Map<string, Question>(activeQs.map((q) => [q.id, q]));
  const activeErrs = errs.filter((e) => e.deletedAt === null && activeQById.has(e.questionId));
  const activeDenemeler = denemeler
    .filter((d) => d.deletedAt === null)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  let due = 0;
  let stuckOpen = 0;
  let mastered = 0;
  let leeches = 0;
  let blindSpotChecks = 0;
  let blindSpotCatches = 0;

  const subjectMap = new Map<string, { stuck: number; total: number }>();
  const topicMap = new Map<
    string,
    {
      topicId: string;
      subjectId: string;
      stuck: number;
      total: number;
      lapses: number;
      stuckCountSum: number;
      lastSeen: number;
      errors: Record<ErrorType, number>;
    }
  >();

  const understandingDist: Record<Understanding | 'none', number> = {
    tam: 0,
    kismen: 0,
    ezber: 0,
    none: 0,
  };

  // Track which error types each question already has in ErrorLog to avoid double-counting
  const loggedTypesByQ = new Map<string, Set<ErrorType>>();
  const errorTypeDist = emptyErrorCounts();
  const errorTypeBySubject: Record<string, Record<ErrorType, number>> = {};

  const addErrorCount = (q: Question, errType: ErrorType) => {
    errorTypeDist[errType] += 1;
    if (!errorTypeBySubject[q.subjectId]) {
      errorTypeBySubject[q.subjectId] = emptyErrorCounts();
    }
    errorTypeBySubject[q.subjectId][errType] += 1;
    if (q.topicId) {
      const tEntry = topicMap.get(q.topicId);
      if (tEntry) tEntry.errors[errType] += 1;
    }
  };

  for (const q of activeQs) {
    if (q.srs.due <= now) due += 1;
    const stuck = isStuckOpen(q);
    if (stuck) stuckOpen += 1;
    if (q.mastery.lastUnderstanding === 'tam') mastered += 1;
    if (isLeechQuestion(q)) leeches += 1;
    blindSpotChecks += q.mastery.blindSpotChecks;
    blindSpotCatches += q.mastery.blindSpotCatches;

    const uKey = q.mastery.lastUnderstanding ?? 'none';
    understandingDist[uKey] += 1;

    const sEntry = subjectMap.get(q.subjectId) ?? { stuck: 0, total: 0 };
    sEntry.total += 1;
    if (stuck) sEntry.stuck += 1;
    subjectMap.set(q.subjectId, sEntry);

    if (q.topicId) {
      const tEntry = topicMap.get(q.topicId) ?? {
        topicId: q.topicId,
        subjectId: q.subjectId,
        stuck: 0,
        total: 0,
        lapses: 0,
        stuckCountSum: 0,
        lastSeen: 0,
        errors: emptyErrorCounts(),
      };
      tEntry.total += 1;
      if (stuck) tEntry.stuck += 1;
      tEntry.lapses += q.srs.lapses;
      tEntry.stuckCountSum += q.stuckCount;
      const seenAt = Math.max(q.updatedAt, q.srs.lastReview ?? q.createdAt);
      if (seenAt > tEntry.lastSeen) tEntry.lastSeen = seenAt;
      topicMap.set(q.topicId, tEntry);
    }
  }

  // Error logs first (preserves frequency across multiple failed attempts)
  for (const e of activeErrs) {
    const q = activeQById.get(e.questionId);
    if (!q) continue;
    addErrorCount(q, e.errorType);
    let set = loggedTypesByQ.get(q.id);
    if (!set) {
      set = new Set<ErrorType>();
      loggedTypesByQ.set(q.id, set);
    }
    set.add(e.errorType);
  }

  // Manual/seed error types stored on question.errorTypes not present in ErrorLog
  for (const q of activeQs) {
    const logged = loggedTypesByQ.get(q.id);
    const seenOnQ = new Set<ErrorType>();
    for (const et of q.errorTypes) {
      if (seenOnQ.has(et)) continue;
      seenOnQ.add(et);
      if (!logged || !logged.has(et)) {
        addErrorCount(q, et);
      }
    }
  }

  const stuckBySubject: SubjectStuckStat[] = Array.from(subjectMap.entries())
    .map(([subjectId, v]) => ({ subjectId, stuck: v.stuck, total: v.total }))
    .sort((a, b) => b.stuck - a.stuck || b.total - a.total || a.subjectId.localeCompare(b.subjectId));

  const stuckByTopic: TopicStuckStat[] = Array.from(topicMap.values())
    .map((t) => ({
      topicId: t.topicId,
      subjectId: t.subjectId,
      stuck: t.stuck,
      total: t.total,
      lastSeen: t.lastSeen,
    }))
    .sort((a, b) => b.stuck - a.stuck || b.total - a.total || b.lastSeen - a.lastSeen)
    .slice(0, 15);

  // Weak-Link Matrix ranking (§7.2 & §14-A8): stuck ratio × recency × lapses/volume
  const weakTopics: WeakTopicItem[] = Array.from(topicMap.values())
    .filter((t) => t.stuck > 0 || t.lapses > 0 || t.stuckCountSum > 0)
    .map((t) => {
      const stuckRatio = t.total > 0 ? t.stuck / t.total : 0;
      const daysAgo = Math.max(0, (now - t.lastSeen) / DAY_MS);
      const recency = 1 / (1 + daysAgo / 30); // recent mistakes weigh higher
      const lapseBoost = 1 + 0.3 * (t.lapses + t.stuckCountSum);
      const volumeBoost = Math.log2(t.stuck + 1) + 0.35;
      const score = Math.round((stuckRatio + 0.15) * recency * lapseBoost * volumeBoost * 1000) / 1000;

      let dominantErrorType: ErrorType | null = null;
      let maxErrCount = 0;
      let totalErrs = 0;
      for (const et of ERROR_TYPE_ORDER) {
        const c = t.errors[et];
        totalErrs += c;
        if (c > maxErrCount) {
          maxErrCount = c;
          dominantErrorType = et;
        }
      }
      const dominantErrorPct = totalErrs > 0 ? Math.round((maxErrCount / totalErrs) * 100) : 0;

      return {
        topicId: t.topicId,
        subjectId: t.subjectId,
        stuck: t.stuck,
        total: t.total,
        lapses: t.lapses,
        score,
        dominantErrorType,
        dominantErrorPct,
        errorBreakdown: t.errors,
        lastSeen: t.lastSeen,
      };
    })
    .sort((a, b) => b.score - a.score || b.stuck - a.stuck || a.topicId.localeCompare(b.topicId));

  // Deneme groups + per-exam net trends
  const questionsByDeneme = new Map<string, Question[]>();
  for (const q of activeQs) {
    if (!q.denemeId) continue;
    const list = questionsByDeneme.get(q.denemeId) ?? [];
    list.push(q);
    questionsByDeneme.set(q.denemeId, list);
  }

  const denemeGroups: DenemeGroupStat[] = activeDenemeler.map((deneme) => {
    const dQs = questionsByDeneme.get(deneme.id) ?? [];
    const errCounts = emptyErrorCounts();
    let dStuck = 0;
    for (const q of dQs) {
      if (isStuckOpen(q)) dStuck += 1;
      const logged = loggedTypesByQ.get(q.id);
      const qErrs = activeErrs.filter((e) => e.questionId === q.id);
      for (const e of qErrs) errCounts[e.errorType] += 1;
      const seen = new Set<ErrorType>();
      for (const et of q.errorTypes) {
        if (seen.has(et)) continue;
        seen.add(et);
        if (!logged || !logged.has(et)) errCounts[et] += 1;
      }
    }
    const netSummary = computeDenemeNetSummary(deneme);
    return {
      deneme,
      total: dQs.length,
      stuck: dStuck,
      errorTypes: errCounts,
      ...netSummary,
    };
  });

  const denemeTrends: Record<Exam, DenemeTrendPoint[]> = { TYT: [], AYT: [], YDT: [] };
  const chronological = [...denemeGroups].sort(
    (a, b) => a.deneme.date.localeCompare(b.deneme.date) || a.deneme.createdAt - b.deneme.createdAt,
  );
  for (const g of chronological) {
    if (g.totalNet !== null) {
      denemeTrends[g.deneme.exam].push({
        denemeId: g.deneme.id,
        name: g.deneme.name,
        date: g.deneme.date,
        net: g.totalNet,
      });
    }
  }

  // Activity heatmap (last 120 days)
  const reviewsByDay = new Map<string, number>();
  const cutoff = now - 120 * DAY_MS;
  for (const log of logs) {
    if (log.at < cutoff || log.at > now + DAY_MS) continue;
    const dayKey = toLocalDayKey(log.at);
    reviewsByDay.set(dayKey, (reviewsByDay.get(dayKey) ?? 0) + 1);
  }
  const activity: { day: string; reviews: number }[] = [];
  for (let i = 119; i >= 0; i--) {
    const day = toLocalDayKey(now - i * DAY_MS);
    activity.push({ day, reviews: reviewsByDay.get(day) ?? 0 });
  }

  return {
    totals: {
      questions: activeQs.length,
      due,
      stuckOpen,
      mastered,
      leeches,
      blindSpotChecks,
      blindSpotCatches,
      blindSpotCatchRate:
        blindSpotChecks > 0 ? Math.round((blindSpotCatches / blindSpotChecks) * 1000) / 1000 : 0,
    },
    stuckBySubject,
    stuckByTopic,
    errorTypeDist,
    errorTypeBySubject,
    understandingDist,
    denemeGroups,
    denemeTrends,
    activity,
    weakTopics,
  };
}
