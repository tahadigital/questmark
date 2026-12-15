import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QuestmarkDB } from '../../../src/core/db/db';
import {
  buildDailyQuests,
  claimDailyQuest,
  computeXpSummary,
  DAILY_QUEST_DEFS,
  getDailyQuestsSnapshot,
  recordXpEvent,
  XP_EVENT_AMOUNTS,
  xpForLevel,
} from '../../../src/core/quests';

describe('v5.5 Daily Quests & XP/Level Engine (quests.ts)', () => {
  let testDb: QuestmarkDB;

  beforeEach(async () => {
    testDb = new QuestmarkDB(`qm-quests-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('computes level thresholds and XP summaries deterministically', () => {
    expect(xpForLevel(1)).toBe(100);
    expect(xpForLevel(2)).toBe(150);
    expect(xpForLevel(3)).toBe(200);
    expect(xpForLevel(0)).toBe(100);

    const fresh = computeXpSummary(0, 0);
    expect(fresh).toEqual({
      todayXp: 0,
      totalXp: 0,
      level: 1,
      levelProgress: 0,
      nextLevelXp: 100,
    });

    // Mid level 1
    const mid1 = computeXpSummary(50, 25);
    expect(mid1.level).toBe(1);
    expect(mid1.todayXp).toBe(25);
    expect(mid1.levelProgress).toBeCloseTo(0.5, 5);
    expect(mid1.nextLevelXp).toBe(50);

    // Exact boundary to level 2 (100 XP)
    const lvl2 = computeXpSummary(100, 100);
    expect(lvl2.level).toBe(2);
    expect(lvl2.levelProgress).toBe(0);
    expect(lvl2.nextLevelXp).toBe(150);

    // Into level 3 (100 + 150 + 50 = 300 XP -> 50/200 in level 3)
    const lvl3 = computeXpSummary(300, 40);
    expect(lvl3.level).toBe(3);
    expect(lvl3.levelProgress).toBeCloseTo(0.25, 5);
    expect(lvl3.nextLevelXp).toBe(150);

    // Clamps negative values safely
    expect(computeXpSummary(-20, -5)).toEqual(fresh);
  });

  it('builds daily quests with clamped progress and claimed flags', () => {
    const quests = buildDailyQuests({ reviews: 12, capture: 0, play: -2 }, ['reviews']);
    expect(quests).toHaveLength(DAILY_QUEST_DEFS.length);

    const qReviews = quests.find((q) => q.id === 'reviews')!;
    expect(qReviews.progress).toBe(5);
    expect(qReviews.target).toBe(5);
    expect(qReviews.xpReward).toBe(30);
    expect(qReviews.claimed).toBe(true);

    const qCapture = quests.find((q) => q.id === 'capture')!;
    expect(qCapture.progress).toBe(0);
    expect(qCapture.claimed).toBe(false);

    const qPlay = quests.find((q) => q.id === 'play')!;
    expect(qPlay.progress).toBe(0);
    expect(qPlay.claimed).toBe(false);
  });

  it('records XP events, tracks level ups, updates quest progress, and claims quests idempotently', async () => {
    const dayKey = '2026-12-15';

    // Claiming an incomplete quest returns 0 XP
    const earlyClaim = await claimDailyQuest('capture', { dayKey, targetDb: testDb });
    expect(earlyClaim.xpGained).toBe(0);

    // Recording a capture event awards capture XP and completes the 1 Soru Ekle quest
    const capRes = await recordXpEvent('capture', undefined, { dayKey, targetDb: testDb });
    expect(capRes.xpGained).toBe(XP_EVENT_AMOUNTS.capture);
    expect(capRes.totalXp).toBe(15);
    expect(capRes.todayXp).toBe(15);
    expect(capRes.level).toBe(1);
    expect(capRes.leveledUp).toBe(false);

    const snap1 = await getDailyQuestsSnapshot(dayKey, testDb);
    const captureQuest = snap1.quests.find((q) => q.id === 'capture')!;
    expect(captureQuest.progress).toBe(1);
    expect(captureQuest.claimed).toBe(false);

    // Claim capture quest (+25 XP -> total 40 XP)
    const claimed = await claimDailyQuest('capture', { dayKey, targetDb: testDb });
    expect(claimed.xpGained).toBe(25);

    // Second claim is idempotent (0 XP)
    const claimedAgain = await claimDailyQuest('capture', { dayKey, targetDb: testDb });
    expect(claimedAgain.xpGained).toBe(0);

    // Record play_round (+15 -> 55 XP) and claim play quest (+20 -> 75 XP)
    await recordXpEvent('play_round', undefined, { dayKey, targetDb: testDb });
    const playClaim = await claimDailyQuest('play', { dayKey, targetDb: testDb });
    expect(playClaim.xpGained).toBe(20);

    // Record 5 review_correct (+50 -> 125 XP) -> crosses level 2 (100 XP)!
    let sawLevelUp = false;
    for (let i = 0; i < 5; i++) {
      const r = await recordXpEvent('review_correct', undefined, { dayKey, targetDb: testDb });
      if (r.leveledUp) sawLevelUp = true;
    }
    expect(sawLevelUp).toBe(true);

    const snap2 = await getDailyQuestsSnapshot(dayKey, testDb);
    expect(snap2.xp.totalXp).toBe(125);
    expect(snap2.xp.todayXp).toBe(125);
    expect(snap2.xp.level).toBe(2);
    expect(snap2.quests.find((q) => q.id === 'reviews')?.progress).toBe(5);
    expect(snap2.quests.find((q) => q.id === 'capture')?.claimed).toBe(true);
    expect(snap2.quests.find((q) => q.id === 'play')?.claimed).toBe(true);
  });
});
