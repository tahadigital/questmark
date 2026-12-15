import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { IconName } from '../ui/Icon';
import { db, type QuestmarkDB } from './db/db';
import { DAY_MS, todayIso } from './time';

export type DailyQuestId = 'reviews' | 'capture' | 'play';

export interface DailyQuest {
  id: DailyQuestId;
  label: string; // 2 words max
  icon: IconName;
  progress: number;
  target: number;
  xpReward: number;
  claimed: boolean;
}

export interface XpSummary {
  todayXp: number;
  totalXp: number;
  level: number;
  levelProgress: number; // 0..1 within current level
  nextLevelXp: number;
}

export type XpEventKind =
  | 'review_correct'
  | 'review_done'
  | 'capture'
  | 'play_round'
  | 'quest_claim';

export interface XpStateStored {
  totalXp: number;
  dailyXp: Record<string, number>;
}

export interface DailyQuestDayStored {
  claimed: DailyQuestId[];
  playRounds: number;
  reviewBonus?: number;
  captureBonus?: number;
}

export const XP_EVENT_AMOUNTS: Record<XpEventKind, number> = {
  review_correct: 10,
  review_done: 5,
  capture: 15,
  play_round: 15,
  quest_claim: 0,
};

export const DAILY_QUEST_DEFS: ReadonlyArray<{
  id: DailyQuestId;
  label: string;
  icon: IconName;
  target: number;
  xpReward: number;
}> = [
  { id: 'reviews', label: '5 Tekrar', icon: 'repeat', target: 5, xpReward: 30 },
  { id: 'capture', label: '1 Soru Ekle', icon: 'camera', target: 1, xpReward: 25 },
  { id: 'play', label: '1 Oyun', icon: 'gamepad', target: 1, xpReward: 20 },
];

const XP_STATE_KEY = 'xp_state';
const QUEST_EVENT_NAME = 'qm-quests-changed';

export function dailyQuestKvKey(dayKey: string): string {
  return `daily_quests:${dayKey}`;
}

/**
 * XP required to advance from `level` to `level + 1`.
 * Level 1 -> 100 XP, Level 2 -> 150 XP, Level 3 -> 200 XP, etc.
 */
export function xpForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return 100 + (safeLevel - 1) * 50;
}

/**
 * Pure XP & level computation (safe for unit tests).
 */
export function computeXpSummary(totalXp: number, todayXp: number): XpSummary {
  const safeTotal = Math.max(0, Math.floor(totalXp));
  const safeToday = Math.max(0, Math.floor(todayXp));
  let level = 1;
  let remaining = safeTotal;
  let need = xpForLevel(level);

  while (remaining >= need) {
    remaining -= need;
    level += 1;
    need = xpForLevel(level);
  }

  return {
    todayXp: safeToday,
    totalXp: safeTotal,
    level,
    levelProgress: need > 0 ? Math.min(1, Math.max(0, remaining / need)) : 0,
    nextLevelXp: need - remaining,
  };
}

/**
 * Pure daily quests builder from raw activity counts + claimed quest ids.
 */
export function buildDailyQuests(
  counts: { reviews: number; capture: number; play: number },
  claimedIds: Iterable<DailyQuestId> = [],
): DailyQuest[] {
  const claimedSet = new Set<DailyQuestId>(claimedIds);
  return DAILY_QUEST_DEFS.map((def) => {
    const rawCount =
      def.id === 'reviews'
        ? counts.reviews
        : def.id === 'capture'
          ? counts.capture
          : counts.play;
    const progress = Math.min(def.target, Math.max(0, Math.floor(rawCount)));
    return {
      id: def.id,
      label: def.label,
      icon: def.icon,
      progress,
      target: def.target,
      xpReward: def.xpReward,
      claimed: claimedSet.has(def.id),
    };
  });
}

function dayBoundsMs(dayKey: string): { start: number; end: number } {
  const [y, m, d] = dayKey.split('-').map(Number);
  const start = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0).getTime();
  return { start, end: start + DAY_MS };
}

function notifyQuestsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(QUEST_EVENT_NAME));
  }
}

async function readXpState(targetDb: QuestmarkDB = db): Promise<XpStateStored> {
  const entry = await targetDb.kv.get(XP_STATE_KEY);
  const raw = entry?.value as Partial<XpStateStored> | undefined;
  return {
    totalXp: typeof raw?.totalXp === 'number' && Number.isFinite(raw.totalXp) ? raw.totalXp : 0,
    dailyXp: raw?.dailyXp && typeof raw.dailyXp === 'object' ? { ...raw.dailyXp } : {},
  };
}

async function readDayQuestState(
  dayKey: string,
  targetDb: QuestmarkDB = db,
): Promise<DailyQuestDayStored> {
  const entry = await targetDb.kv.get(dailyQuestKvKey(dayKey));
  const raw = entry?.value as Partial<DailyQuestDayStored> | undefined;
  return {
    claimed: Array.isArray(raw?.claimed) ? [...raw.claimed] : [],
    playRounds:
      typeof raw?.playRounds === 'number' && Number.isFinite(raw.playRounds) ? raw.playRounds : 0,
    reviewBonus:
      typeof raw?.reviewBonus === 'number' && Number.isFinite(raw.reviewBonus)
        ? raw.reviewBonus
        : 0,
    captureBonus:
      typeof raw?.captureBonus === 'number' && Number.isFinite(raw.captureBonus)
        ? raw.captureBonus
        : 0,
  };
}

function pruneOldDailyXp(dailyXp: Record<string, number>): Record<string, number> {
  const keys = Object.keys(dailyXp).sort();
  if (keys.length <= 35) return dailyXp;
  const keep = keys.slice(-35);
  const next: Record<string, number> = {};
  for (const k of keep) {
    next[k] = dailyXp[k];
  }
  return next;
}

export async function getDailyQuestsSnapshot(
  dayKey: string = todayIso(),
  targetDb: QuestmarkDB = db,
): Promise<{ quests: DailyQuest[]; xp: XpSummary }> {
  const { start, end } = dayBoundsMs(dayKey);
  const [xpState, dayState, reviewCount, captureCount, gameScoreCount] = await Promise.all([
    readXpState(targetDb),
    readDayQuestState(dayKey, targetDb),
    targetDb.reviewLogs.where('at').between(start, end, true, false).count(),
    targetDb.questions
      .where('createdAt')
      .between(start, end, true, false)
      .filter((q) => q.deletedAt === null)
      .count(),
    targetDb.gameScores.where('createdAt').between(start, end, true, false).count(),
  ]);

  const counts = {
    reviews: Math.max(reviewCount, dayState.reviewBonus ?? 0),
    capture: Math.max(captureCount, dayState.captureBonus ?? 0),
    play: Math.max(gameScoreCount, dayState.playRounds ?? 0),
  };

  const quests = buildDailyQuests(counts, dayState.claimed);
  const xp = computeXpSummary(xpState.totalXp, xpState.dailyXp[dayKey] ?? 0);
  return { quests, xp };
}

export async function recordXpEvent(
  kind: XpEventKind,
  amount?: number,
  opts?: { dayKey?: string; targetDb?: QuestmarkDB },
): Promise<{
  xpGained: number;
  totalXp: number;
  todayXp: number;
  level: number;
  leveledUp: boolean;
}> {
  const targetDb = opts?.targetDb ?? db;
  const dayKey = opts?.dayKey ?? todayIso();
  const xpGained = Math.max(0, Math.floor(amount ?? XP_EVENT_AMOUNTS[kind] ?? 0));

  const xpState = await readXpState(targetDb);
  const prevLevel = computeXpSummary(xpState.totalXp, xpState.dailyXp[dayKey] ?? 0).level;

  const totalXp = xpState.totalXp + xpGained;
  const todayXp = (xpState.dailyXp[dayKey] ?? 0) + xpGained;
  const dailyXp = pruneOldDailyXp({ ...xpState.dailyXp, [dayKey]: todayXp });

  await targetDb.kv.put({
    key: XP_STATE_KEY,
    value: { totalXp, dailyXp } satisfies XpStateStored,
  });

  if (
    kind === 'play_round' ||
    kind === 'review_correct' ||
    kind === 'review_done' ||
    kind === 'capture'
  ) {
    const dayState = await readDayQuestState(dayKey, targetDb);
    const nextDay: DailyQuestDayStored = {
      ...dayState,
      playRounds: dayState.playRounds + (kind === 'play_round' ? 1 : 0),
      reviewBonus:
        (dayState.reviewBonus ?? 0) + (kind === 'review_correct' || kind === 'review_done' ? 1 : 0),
      captureBonus: (dayState.captureBonus ?? 0) + (kind === 'capture' ? 1 : 0),
    };
    await targetDb.kv.put({
      key: dailyQuestKvKey(dayKey),
      value: nextDay,
    });
  }

  const nextLevel = computeXpSummary(totalXp, todayXp).level;
  notifyQuestsChanged();

  return {
    xpGained,
    totalXp,
    todayXp,
    level: nextLevel,
    leveledUp: nextLevel > prevLevel,
  };
}

export async function claimDailyQuest(
  id: DailyQuestId,
  opts?: { dayKey?: string; targetDb?: QuestmarkDB },
): Promise<{ xpGained: number }> {
  const targetDb = opts?.targetDb ?? db;
  const dayKey = opts?.dayKey ?? todayIso();

  const snapshot = await getDailyQuestsSnapshot(dayKey, targetDb);
  const quest = snapshot.quests.find((q) => q.id === id);
  if (!quest || quest.claimed || quest.progress < quest.target) {
    return { xpGained: 0 };
  }

  const dayState = await readDayQuestState(dayKey, targetDb);
  if (dayState.claimed.includes(id)) {
    return { xpGained: 0 };
  }

  const nextDay: DailyQuestDayStored = {
    ...dayState,
    claimed: [...dayState.claimed, id],
  };
  await targetDb.kv.put({
    key: dailyQuestKvKey(dayKey),
    value: nextDay,
  });

  await recordXpEvent('quest_claim', quest.xpReward, { dayKey, targetDb });
  return { xpGained: quest.xpReward };
}

const DEFAULT_SNAPSHOT: { quests: DailyQuest[]; xp: XpSummary } = {
  quests: buildDailyQuests({ reviews: 0, capture: 0, play: 0 }),
  xp: computeXpSummary(0, 0),
};

export function useDailyQuests(): {
  quests: DailyQuest[];
  xp: XpSummary;
  claim: (id: DailyQuestId) => Promise<number>;
  refresh: () => void;
} {
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onChanged = () => setTick((n) => n + 1);
    window.addEventListener(QUEST_EVENT_NAME, onChanged);
    return () => window.removeEventListener(QUEST_EVENT_NAME, onChanged);
  }, []);

  const data = useLiveQuery(
    async () => getDailyQuestsSnapshot(todayIso(), db),
    [tick],
    DEFAULT_SNAPSHOT,
  );

  const claim = useCallback(async (id: DailyQuestId): Promise<number> => {
    const res = await claimDailyQuest(id);
    setTick((n) => n + 1);
    return res.xpGained;
  }, []);

  return {
    quests: data?.quests ?? DEFAULT_SNAPSHOT.quests,
    xp: data?.xp ?? DEFAULT_SNAPSHOT.xp,
    claim,
    refresh,
  };
}
