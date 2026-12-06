import Dexie from 'dexie';
import { unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_VERSION,
  OPTIONAL_DATA_FILES,
  applyArchiveImport,
  exportArchive,
  importArchive,
  inspectArchive,
} from '../../../src/archive';
import { db, QuestmarkDB, SCHEMA_VERSION } from '../../../src/core/db/db';
import {
  DailyActivity,
  FocusSessions,
  StudyPlanLogs,
  StudyPlans,
  StudyStopwatchLogs,
  TopicProgress,
  aggregateStudySecondsBySubject,
  emptyMastery,
  newSrs,
} from '../../../src/core/db/repos';
import { on } from '../../../src/core/events';
import { createNativePlatform } from '../../../src/core/platform/native';
import { createWebPlatform } from '../../../src/core/platform/web';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STREAK_REMINDERS,
  defaultExamDateForYksYear,
  detectCurriculumSystem,
  getSettings,
  isAppTourDone,
  isCommunityBannerDismissed,
  setAppTourDone,
  setCommunityBannerDismissed,
  updateSettings,
} from '../../../src/core/settings';
import {
  MIN_TIMED_STREAK_SEC,
  STREAK_MILESTONES,
  STREAK_STATE_KV_KEY,
  STREAK_TIERS,
  addCalendarDays,
  computeEffectiveStreakSummary,
  emptyStreakState,
  evaluateStreakTransition,
  formatStreakReminderMessage,
  getEffectiveStreakSummary,
  getNextMilestone,
  getStreakState,
  getTierForStreak,
  isoWeekKey,
  parseReminderTime,
  recordStreakActivity,
  setStreakState,
  stopWebStreakReminderTimer,
  syncStreakReminderSchedule,
} from '../../../src/core/streak';
import type {
  DailyActivityRecord,
  StreakState,
  StreakUpgradeEvent,
  StudyPlanBlock,
  StudyPlanLog,
  StudyStopwatchLog,
  TopicProgressRecord,
} from '../../../src/core/types';
import { QUESTMARK_RELEASE_LABEL, QUESTMARK_VERSION } from '../../../src/core/version';
import { Icon, type IconName } from '../../../src/ui/Icon';

const tempDbs: Dexie[] = [];

async function blobToUint8(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Blob read failed'));
    reader.readAsArrayBuffer(blob);
  });
}

function createTempQuestmarkDb(suffix: string): QuestmarkDB {
  const inst = new QuestmarkDB(`qm-v4-test-${suffix}-${Math.random().toString(36).slice(2)}`);
  tempDbs.push(inst);
  return inst;
}

async function clearV4Tables() {
  await Promise.all([
    db.questions.clear(),
    db.focusSessions.clear(),
    db.gameScores.clear(),
    db.miniExams.clear(),
    db.dailyActivity.clear(),
    db.topicProgress.clear(),
    db.studyPlans.clear(),
    db.studyPlanLogs.clear(),
    db.studyStopwatchLogs.clear(),
    db.kv.clear(),
  ]);
}

describe('Questmark v4.0.0 Core Data Layer, Streak Engine, Curriculum Detection, Notifications & Archive v4', () => {
  beforeEach(async () => {
    await clearV4Tables();
    stopWebStreakReminderTimer();
  });

  afterEach(async () => {
    stopWebStreakReminderTimer();
    delete window.QuestmarkNative;
    delete window.webkit;
    while (tempDbs.length > 0) {
      const inst = tempDbs.pop()!;
      inst.close();
      await inst.delete();
    }
  });

  it('exports v4.0.0 version metadata, SCHEMA_VERSION = 4, and all v4 UI icons', () => {
    expect(QUESTMARK_VERSION).toBe('4.0.0');
    expect(QUESTMARK_RELEASE_LABEL).toBe('v4.0');
    expect(APP_VERSION).toBe('4.0.0');
    expect(SCHEMA_VERSION).toBe(4);
    expect(STREAK_MILESTONES).toEqual([10, 30, 50, 100, 150, 200]);
    expect(STREAK_TIERS.map((t) => t.milestone)).toEqual([0, 1, 10, 30, 50, 100, 150, 200]);

    const requiredIcons: IconName[] = [
      'trophy',
      'calendar',
      'timer',
      'play',
      'pause',
      'rotate-ccw',
      'bell',
      'bell-off',
      'shield',
      'sparkles',
      'compass',
      'help-circle',
      'check-circle',
      'book-open',
      'zap',
      'target',
      'flame',
      'layers',
      'chevron-right',
    ];
    for (const name of requiredIcons) {
      const el = Icon({ name });
      expect(el).toBeTruthy();
      expect((el.props as { children?: { props?: { d?: string } } }).children?.props?.d).toBeTruthy();
    }
  });

  it('cleanly upgrades a v3 IndexedDB to v4 preserving all v1/v2/v3 rows and enabling v4 tables', async () => {
    const dbName = `qm-v3-to-v4-upgrade-${Math.random().toString(36).slice(2)}`;

    const v3 = new Dexie(dbName);
    v3.version(1).stores({
      questions:
        'id, exam, subjectId, topicId, intent, denemeId, createdAt, updatedAt, srs.due, srs.state, bookmarked, favorite, archived, mastery.lastUnderstanding, mastery.blindSpotDueAt, *errorTypes, *tags, deletedAt',
      reviewLogs: 'id, questionId, sessionId, at, [questionId+at]',
      denemeler: 'id, date, exam, updatedAt, deletedAt',
      blobs: 'id, sha256, kind',
      scanDocs: 'id, updatedAt, deletedAt',
      books: 'id, updatedAt, deletedAt',
      errorLog: 'id, questionId, at, errorType',
      aiCache: 'id, questionId',
      sessions: 'id, startedAt',
      kv: 'key',
    });
    v3.version(2).stores({
      miniExams: 'id, examType, createdAt, updatedAt, deletedAt',
    });
    v3.version(3).stores({
      gameScores: 'id, mode, createdAt',
      focusSessions: 'id, preset, completedAt',
    });

    await v3.open();
    await v3.table('questions').put({
      id: 'v3-q-1',
      createdAt: 1_740_000_000_000,
      updatedAt: 1_740_000_000_000,
      deletedAt: null,
      exam: 'TYT',
      subjectId: 'tyt-mat',
      topicId: 'tyt-mat-fonksiyonlar',
      intent: 'yanlis',
      denemeId: null,
      questionNo: 10,
      source: 'Bilgi Sarmal',
      imageIds: ['blob-1'],
      solutionImageIds: [],
      audioNoteId: null,
      correctAnswer: 'A',
      userAnswer: 'C',
      note: 'v3 kaydı v4 geçişinde korunmalı',
      aiNote: '',
      tags: ['v3'],
      errorTypes: ['kavram'],
      difficulty: 3,
      bookmarked: 0,
      stuckCount: 1,
      favorite: 0,
      archived: 0,
      srs: newSrs(1_740_000_000_000),
      mastery: emptyMastery(),
    });
    await v3.table('focusSessions').put({
      id: 'v3-fs-1',
      preset: 'deep_50',
      label: 'AYT Fizik',
      plannedMin: 50,
      actualSec: 3000,
      subjectId: 'ayt-fiz',
      completed: true,
      completedAt: 1_740_000_100_000,
    });
    v3.close();

    const v4 = new QuestmarkDB(dbName);
    tempDbs.push(v4);
    await v4.open();

    expect(v4.verno).toBe(4);
    expect((await v4.questions.get('v3-q-1'))?.note).toBe('v3 kaydı v4 geçişinde korunmalı');
    expect((await v4.focusSessions.get('v3-fs-1'))?.actualSec).toBe(3000);

    // All 5 new v4 tables work immediately
    await v4.topicProgress.put({
      id: 'maarif:ayt-mat-logaritma',
      system: 'maarif',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      status: 'calisiliyor',
      easyBestPct: 80,
      hardBestPct: null,
      quizAttempts: 1,
      updatedAt: Date.now(),
    });
    await v4.dailyActivity.put({
      date: '2026-12-01',
      activities: ['review'],
      count: 1,
      totalStudySec: 600,
      firstActivityAt: 1_740_000_200_000,
      updatedAt: 1_740_000_200_000,
    });
    expect((await v4.topicProgress.get('maarif:ayt-mat-logaritma'))?.status).toBe('calisiliyor');
    expect((await v4.dailyActivity.get('2026-12-01'))?.count).toBe(1);
  });

  it('detects Maarif vs Klasik curriculum accurately for YKS 2027/2028/2029 and respects manual override', async () => {
    expect(detectCurriculumSystem(2027, 'auto')).toBe('klasik');
    expect(detectCurriculumSystem(2028, 'auto')).toBe('maarif');
    expect(detectCurriculumSystem(2029, 'auto')).toBe('maarif');
    expect(detectCurriculumSystem(undefined, 'auto')).toBe('klasik');

    expect(detectCurriculumSystem(2027, 'maarif')).toBe('maarif');
    expect(detectCurriculumSystem(2028, 'klasik')).toBe('klasik');
    expect(detectCurriculumSystem(2029, 'klasik')).toBe('klasik');

    expect(defaultExamDateForYksYear(2027)).toBe('2027-06-19');
    expect(defaultExamDateForYksYear(2028)).toBe('2028-06-17');
    expect(defaultExamDateForYksYear(2029)).toBe('2029-06-16');

    // KV helpers
    expect(await isAppTourDone()).toBe(false);
    await setAppTourDone(true);
    expect(await isAppTourDone()).toBe(true);

    expect(await isCommunityBannerDismissed()).toBe(false);
    await setCommunityBannerDismissed(true);
    expect(await isCommunityBannerDismissed()).toBe(true);

    // Settings merge preserves streakReminders defaults when migrating legacy settings
    await db.kv.put({ key: 'settings', value: { theme: 'dark', dailyGoal: 25 } });
    const loaded = await getSettings();
    expect(loaded.yksYear).toBe(DEFAULT_SETTINGS.yksYear);
    expect(loaded.curriculumOverride).toBe('auto');
    expect(loaded.streakReminders).toEqual(DEFAULT_STREAK_REMINDERS);

    const updated = await updateSettings({
      yksYear: 2028,
      yksField: 'SAY',
      gradeLevel: '11',
      streakReminders: {
        ...DEFAULT_STREAK_REMINDERS,
        enabled: true,
        reminderTime: '20:15',
        motivationalTone: 'energetic',
      },
    });
    expect(updated.yksYear).toBe(2028);
    expect(updated.streakReminders?.enabled).toBe(true);
    expect(updated.streakReminders?.reminderTime).toBe('20:15');
    expect(updated.streakReminders?.motivationalTone).toBe('energetic');
  });

  it('evaluates ALL streak milestone transitions cleanly (0→1, 9→10, 29→30, 49→50, 99→100, 149→150, 199→200)', () => {
    const cases: Array<{
      prev: number;
      next: number;
      expectedCrossedMilestone: number | null;
      expectedPrevTierId: string;
      expectedNextTierId: string;
      expectedNextTitle: string;
      expectedNextMilestoneAfter: number | null;
    }> = [
      {
        prev: 0,
        next: 1,
        expectedCrossedMilestone: null,
        expectedPrevTierId: 'starter',
        expectedNextTierId: 'spark',
        expectedNextTitle: 'Kıvılcım',
        expectedNextMilestoneAfter: 10,
      },
      {
        prev: 9,
        next: 10,
        expectedCrossedMilestone: 10,
        expectedPrevTierId: 'spark',
        expectedNextTierId: 'bronze',
        expectedNextTitle: 'Bronz Alev',
        expectedNextMilestoneAfter: 30,
      },
      {
        prev: 29,
        next: 30,
        expectedCrossedMilestone: 30,
        expectedPrevTierId: 'bronze',
        expectedNextTierId: 'silver',
        expectedNextTitle: 'Gümüş Pusula',
        expectedNextMilestoneAfter: 50,
      },
      {
        prev: 49,
        next: 50,
        expectedCrossedMilestone: 50,
        expectedPrevTierId: 'silver',
        expectedNextTierId: 'gold',
        expectedNextTitle: 'Altın Kıvılcım',
        expectedNextMilestoneAfter: 100,
      },
      {
        prev: 99,
        next: 100,
        expectedCrossedMilestone: 100,
        expectedPrevTierId: 'gold',
        expectedNextTierId: 'emerald',
        expectedNextTitle: 'Zümrüt Usta',
        expectedNextMilestoneAfter: 150,
      },
      {
        prev: 149,
        next: 150,
        expectedCrossedMilestone: 150,
        expectedPrevTierId: 'emerald',
        expectedNextTierId: 'sapphire',
        expectedNextTitle: 'Safir Efsane',
        expectedNextMilestoneAfter: 200,
      },
      {
        prev: 199,
        next: 200,
        expectedCrossedMilestone: 200,
        expectedPrevTierId: 'sapphire',
        expectedNextTierId: 'diamond',
        expectedNextTitle: 'Elmas Şampiyon',
        expectedNextMilestoneAfter: null,
      },
    ];

    for (const c of cases) {
      const baseState: StreakState =
        c.prev === 0
          ? emptyStreakState()
          : {
              ...emptyStreakState(),
              currentStreak: c.prev,
              longestStreak: c.prev,
              lastActiveDate: '2026-12-01',
              lastCelebratedDate: '2026-12-01',
              totalActiveDays: c.prev,
            };

      const { nextState, event, shieldedDate } = evaluateStreakTransition(
        baseState,
        '2026-12-02',
        'review',
      );

      expect(shieldedDate).toBeNull();
      expect(event).not.toBeNull();
      expect(event!.prevStreak).toBe(c.prev);
      expect(event!.nextStreak).toBe(c.next);
      expect(event!.isFirstActivityToday).toBe(true);
      expect(event!.prevTier.id).toBe(c.expectedPrevTierId);
      expect(event!.nextTier.id).toBe(c.expectedNextTierId);
      expect(event!.nextTier.title).toBe(c.expectedNextTitle);
      expect(event!.shieldSavedStreak).toBe(false);

      if (c.expectedCrossedMilestone === null) {
        expect(event!.crossedMilestone).toBeNull();
      } else {
        expect(event!.crossedMilestone?.milestone).toBe(c.expectedCrossedMilestone);
        expect(event!.crossedMilestone?.id).toBe(c.expectedNextTierId);
        expect(nextState.unlockedMilestones).toContain(c.expectedCrossedMilestone);
      }

      expect(getTierForStreak(c.next).id).toBe(c.expectedNextTierId);
      expect(getNextMilestone(c.next)?.milestone ?? null).toBe(c.expectedNextMilestoneAfter);
    }
  });

  it('deduplicates same-day activities so only the FIRST qualifying activity triggers upgrade modal & event', async () => {
    const events: StreakUpgradeEvent[] = [];
    const off = on('streak:upgraded', (evt) => events.push(evt));

    const first = await recordStreakActivity('review', { dateKey: '2026-12-05' });
    const second = await recordStreakActivity('topic_quiz', { dateKey: '2026-12-05' });
    const third = await recordStreakActivity('game', { dateKey: '2026-12-05' });

    off();

    expect(first).not.toBeNull();
    expect(first!.prevStreak).toBe(0);
    expect(first!.nextStreak).toBe(1);
    expect(first!.isFirstActivityToday).toBe(true);
    expect(second).toBeNull();
    expect(third).toBeNull();
    expect(events).toHaveLength(1);

    const state = await getStreakState();
    expect(state.currentStreak).toBe(1);
    expect(state.totalActiveDays).toBe(1);
    expect(state.lastActiveDate).toBe('2026-12-05');
    expect(state.lastCelebratedDate).toBe('2026-12-05');

    const dayRec = await DailyActivity.get('2026-12-05');
    expect(dayRec?.count).toBe(3);
    expect(dayRec?.activities).toEqual(['review', 'topic_quiz', 'game']);
  });

  it('gates stopwatch & focus streak credit on >= 300s while still logging study seconds below 300s', async () => {
    expect(MIN_TIMED_STREAK_SEC).toBe(300);

    const events: StreakUpgradeEvent[] = [];
    const off = on('streak:upgraded', (evt) => events.push(evt));

    // < 300s stopwatch: no streak increment, but logs study seconds
    const shortSw = await recordStreakActivity('stopwatch', {
      durationSec: 299,
      dateKey: '2026-12-05',
    });
    expect(shortSw).toBeNull();
    expect(events).toHaveLength(0);
    expect((await getStreakState()).currentStreak).toBe(0);
    expect((await DailyActivity.get('2026-12-05'))?.totalStudySec).toBe(299);
    expect((await DailyActivity.get('2026-12-05'))?.count).toBe(0);

    // < 300s focus: still no streak increment, accumulates study seconds
    const shortFocus = await recordStreakActivity('focus', {
      durationSec: 180,
      dateKey: '2026-12-05',
    });
    expect(shortFocus).toBeNull();
    expect((await DailyActivity.get('2026-12-05'))?.totalStudySec).toBe(479);

    // >= 300s stopwatch: qualifies immediately!
    const validSw = await recordStreakActivity('stopwatch', {
      durationSec: 300,
      dateKey: '2026-12-05',
    });
    expect(validSw).not.toBeNull();
    expect(validSw!.nextStreak).toBe(1);
    expect(validSw!.activityKind).toBe('stopwatch');
    expect(events).toHaveLength(1);
    expect((await DailyActivity.get('2026-12-05'))?.totalStudySec).toBe(779);
    expect((await DailyActivity.get('2026-12-05'))?.activities).toEqual(['stopwatch']);

    // Next day >= 300s focus qualifies as day 2
    const validFocus = await recordStreakActivity('focus', {
      durationSec: 1500,
      dateKey: '2026-12-06',
    });
    expect(validFocus?.prevStreak).toBe(1);
    expect(validFocus?.nextStreak).toBe(2);

    // Next day plan_block qualifies immediately without durationSec
    const planEvt = await recordStreakActivity('plan_block', { dateKey: '2026-12-07' });
    expect(planEvt?.nextStreak).toBe(3);

    off();
  });

  it('protects streak with weekly 1-shield on a 1-day miss, exhausts it for that ISO week, and resets next ISO week', async () => {
    // ISO week 2026-W50: Mon 2026-12-07 .. Sun 2026-12-13
    expect(isoWeekKey('2026-12-07')).toBe('2026-W50');
    expect(isoWeekKey('2026-12-13')).toBe('2026-W50');
    expect(isoWeekKey('2026-12-14')).toBe('2026-W51');

    // Seed a 9-day streak ending Monday 2026-12-07
    await setStreakState({
      currentStreak: 9,
      longestStreak: 9,
      lastActiveDate: '2026-12-07',
      lastCelebratedDate: '2026-12-07',
      unlockedMilestones: [],
      shieldWeekKey: '2026-W50',
      shieldUsedThisWeek: false,
      shieldUsedDates: [],
      totalActiveDays: 9,
    });

    // Miss Tuesday 2026-12-08, check live summary on Wednesday 2026-12-09
    const summaryBefore = await getEffectiveStreakSummary('2026-12-09');
    expect(summaryBefore.displayStreak).toBe(9);
    expect(summaryBefore.atRiskToday).toBe(true);
    expect(summaryBefore.shieldAvailableThisWeek).toBe(true);
    expect(summaryBefore.shieldWouldSaveToday).toBe(true);

    // Active Wednesday 2026-12-09 -> weekly shield saves streak AND crosses 9->10 Bronz Alev!
    const savedEvt = await recordStreakActivity('mini_exam', { dateKey: '2026-12-09' });
    expect(savedEvt).not.toBeNull();
    expect(savedEvt!.prevStreak).toBe(9);
    expect(savedEvt!.nextStreak).toBe(10);
    expect(savedEvt!.shieldSavedStreak).toBe(true);
    expect(savedEvt!.crossedMilestone?.milestone).toBe(10);

    const afterShield = await getStreakState();
    expect(afterShield.shieldUsedThisWeek).toBe(true);
    expect(afterShield.shieldWeekKey).toBe('2026-W50');
    expect(afterShield.shieldUsedDates).toEqual(['2026-12-08']);
    expect((await DailyActivity.get('2026-12-08'))?.shieldUsed).toBe(true);

    // Miss Thursday 2026-12-10, check live summary on Friday 2026-12-11 (same ISO week -> shield exhausted!)
    const exhaustedSummary = await getEffectiveStreakSummary('2026-12-11');
    expect(exhaustedSummary.shieldAvailableThisWeek).toBe(false);
    expect(exhaustedSummary.shieldWouldSaveToday).toBe(false);
    expect(exhaustedSummary.displayStreak).toBe(0);

    // Active Friday 2026-12-11 -> streak resets to 1 because weekly shield was already used
    const brokenEvt = await recordStreakActivity('review', { dateKey: '2026-12-11' });
    expect(brokenEvt).not.toBeNull();
    expect(brokenEvt!.prevStreak).toBe(0);
    expect(brokenEvt!.nextStreak).toBe(1);
    expect(brokenEvt!.shieldSavedStreak).toBe(false);

    // Active Saturday 2026-12-12 -> streak becomes 2
    const satEvt = await recordStreakActivity('review', { dateKey: '2026-12-12' });
    expect(satEvt?.nextStreak).toBe(2);

    // Miss Sunday 2026-12-13, active Monday 2026-12-14 (NEW ISO week 2026-W51 -> shield resets!)
    const nextWeekEvt = await recordStreakActivity('review', { dateKey: '2026-12-14' });
    expect(nextWeekEvt).not.toBeNull();
    expect(nextWeekEvt!.prevStreak).toBe(2);
    expect(nextWeekEvt!.nextStreak).toBe(3);
    expect(nextWeekEvt!.shieldSavedStreak).toBe(true);
    expect((await getStreakState()).shieldUsedDates).toEqual(['2026-12-08', '2026-12-13']);

    // Gap >= 3 days breaks streak even when shield is available in a fresh week
    const longGapSummary = computeEffectiveStreakSummary(
      await getStreakState(),
      addCalendarDays('2026-12-14', 3),
    );
    expect(longGapSummary.displayStreak).toBe(0);
    const afterLongGap = await recordStreakActivity('review', { dateKey: '2026-12-22' });
    expect(afterLongGap?.prevStreak).toBe(0);
    expect(afterLongGap?.nextStreak).toBe(1);
    expect(afterLongGap?.shieldSavedStreak).toBe(false);
  });

  it('formats Turkish streak notifications cleanly and bridges notification methods on web & native', async () => {
    const calm = formatStreakReminderMessage('calm', 14, 0);
    expect(calm.title).toContain('14');
    expect(calm.body).toContain('14');

    const energetic = formatStreakReminderMessage('energetic', 30, 1);
    expect(energetic.title).toContain('30');
    expect(energetic.body).toContain('30');

    const zeroMsg = formatStreakReminderMessage('calm', 0, 0);
    expect(zeroMsg.body).not.toContain('{streak}');
    expect(zeroMsg.body).not.toContain('0 günlük');

    expect(parseReminderTime('08:05')).toEqual({ hour: 8, minute: 5 });
    expect(parseReminderTime('invalid')).toEqual({ hour: 19, minute: 30 });

    // Disabled reminder cancels cleanly
    const disabledSettings = await updateSettings({
      streakReminders: { ...DEFAULT_STREAK_REMINDERS, enabled: false },
    });
    expect(await syncStreakReminderSchedule(disabledSettings)).toBe(false);

    // Web platform notification methods degrade gracefully when Notification API unavailable
    const webAdapter = createWebPlatform('web');
    const perm = await webAdapter.requestNotificationPermission!();
    expect(['granted', 'denied', 'unsupported']).toContain(perm);
    await webAdapter.cancelStreakReminder!();

    // Native Android bridge forwards requestNotificationPermission, scheduleStreakReminder, cancelStreakReminder
    const calls: Array<{ method: string; args: Record<string, unknown> }> = [];
    window.QuestmarkNative = {
      postMessage(raw: string) {
        const msg = JSON.parse(raw) as { id: string; method: string; args: Record<string, unknown> };
        calls.push({ method: msg.method, args: msg.args });
        queueMicrotask(() => {
          if (msg.method === 'requestNotificationPermission') {
            window.__qmNative?.resolve(msg.id, true, JSON.stringify({ status: 'granted' }));
          } else if (msg.method === 'scheduleStreakReminder') {
            window.__qmNative?.resolve(msg.id, true, JSON.stringify({ ok: true }));
          } else if (msg.method === 'cancelStreakReminder') {
            window.__qmNative?.resolve(msg.id, true, '{}');
          }
        });
      },
    };
    const nativeAdapter = createNativePlatform('android');
    expect(await nativeAdapter.requestNotificationPermission!()).toBe('granted');
    expect(
      await nativeAdapter.scheduleStreakReminder!({
        hour: 19,
        minute: 30,
        title: 'Questmark',
        body: '10 günlük serini koru!',
      }),
    ).toBe(true);
    await nativeAdapter.cancelStreakReminder!();
    expect(calls.map((c) => c.method)).toEqual([
      'requestNotificationPermission',
      'scheduleStreakReminder',
      'cancelStreakReminder',
    ]);

    // Graceful fallback if native throws
    window.QuestmarkNative = {
      postMessage: vi.fn(() => {
        throw new Error('bridge error');
      }),
    };
    expect(
      await nativeAdapter.scheduleStreakReminder!({
        hour: 20,
        minute: 0,
        title: 'T',
        body: 'B',
      }),
    ).toBe(false);
    await expect(nativeAdapter.cancelStreakReminder!()).resolves.toBeUndefined();
  });

  it('supports v4 DB CRUD for TopicProgress, StudyPlans, StudyPlanLogs, StudyStopwatchLogs & merged subject study seconds', async () => {
    // 1. TopicProgress
    const tp1 = await TopicProgress.upsert({
      system: 'maarif',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      status: 'calisiliyor',
      notes: 'Taban değiştirme formüllerini tekrar et',
    });
    expect(tp1.id).toBe('maarif:ayt-mat-logaritma');
    expect(tp1.easyBestPct).toBeNull();

    const tpAfterEasy = await TopicProgress.recordQuizResult({
      system: 'maarif',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      difficulty: 'easy',
      pct: 85,
    });
    expect(tpAfterEasy.easyBestPct).toBe(85);
    expect(tpAfterEasy.quizAttempts).toBe(1);
    expect(tpAfterEasy.status).toBe('tamamlandi');
    expect(tpAfterEasy.notes).toBe('Taban değiştirme formüllerini tekrar et');

    const tpAfterHard = await TopicProgress.recordQuizResult({
      system: 'maarif',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      difficulty: 'hard',
      pct: 70,
    });
    expect(tpAfterHard.easyBestPct).toBe(85);
    expect(tpAfterHard.hardBestPct).toBe(70);
    expect(tpAfterHard.quizAttempts).toBe(2);
    expect((await TopicProgress.listBySubject('maarif', 'ayt-mat'))).toHaveLength(1);
    expect((await TopicProgress.listBySystem('klasik'))).toHaveLength(0);

    // 2. StudyPlans & StudyPlanLogs
    const dailyBlock = await StudyPlans.create({
      dayOfWeek: -1, // Her Gün
      startTime: '08:30',
      durationMin: 30,
      subjectId: 'tyt-turkce',
      title: 'Sabah Paragraf',
    });
    const monBlock = await StudyPlans.create({
      dayOfWeek: 0, // Pazartesi
      startTime: '17:00',
      durationMin: 60,
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      title: '11. Sınıf Logaritma',
    });
    const tueBlock = await StudyPlans.create({
      dayOfWeek: 1, // Salı
      startTime: '18:00',
      durationMin: 45,
      subjectId: 'ayt-fiz',
      title: 'Atışlar Tekrar',
    });

    const mondayBlocks = await StudyPlans.listForDay(0);
    expect(mondayBlocks.map((b) => b.id)).toEqual([dailyBlock.id, monBlock.id]);

    const logDone = await StudyPlanLogs.mark({
      date: '2026-12-07',
      blockId: monBlock.id,
      status: 'done',
      actualMin: 58,
    });
    expect(logDone.id).toBe(`2026-12-07:${monBlock.id}`);
    expect((await StudyPlanLogs.listByDate('2026-12-07'))).toHaveLength(1);

    await StudyPlans.softDelete(tueBlock.id);
    expect((await StudyPlans.list()).map((b) => b.id)).toEqual([dailyBlock.id, monBlock.id]);
    expect((await StudyPlans.get(tueBlock.id))?.deletedAt).not.toBeNull();

    // 3. StudyStopwatchLogs + FocusSessions subject aggregation
    const monNoon = new Date(2026, 11, 7, 12, 0, 0, 0).getTime(); // Mon 2026-12-07
    const wedNoon = new Date(2026, 11, 9, 12, 0, 0, 0).getTime(); // Wed 2026-12-09
    const prevSunNoon = new Date(2026, 11, 6, 12, 0, 0, 0).getTime(); // Sun 2026-12-06 (previous week!)

    const sw1 = await StudyStopwatchLogs.record({
      date: '2026-12-07',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      label: 'Logaritma soru çözümü',
      durationSec: 1800,
      startedAt: monNoon - 1_800_000,
      endedAt: monNoon,
    });
    expect(sw1.countedForStreak).toBe(true);

    const swShort = await StudyStopwatchLogs.record({
      date: '2026-12-07',
      subjectId: 'ayt-fiz',
      durationSec: 240,
      startedAt: monNoon - 240_000,
      endedAt: monNoon,
    });
    expect(swShort.countedForStreak).toBe(false);

    await StudyStopwatchLogs.record({
      date: '2026-12-09',
      subjectId: 'ayt-mat',
      durationSec: 1200,
      startedAt: wedNoon - 1_200_000,
      endedAt: wedNoon,
    });

    await FocusSessions.record({
      preset: 'pomodoro_25',
      label: 'Matematik Odak',
      plannedMin: 25,
      actualSec: 1500,
      subjectId: 'ayt-mat',
      completed: true,
      completedAt: monNoon,
    });
    await FocusSessions.record({
      preset: 'pomodoro_25',
      label: 'Geçen Hafta',
      plannedMin: 25,
      actualSec: 1500,
      subjectId: 'ayt-mat',
      completed: true,
      completedAt: prevSunNoon,
    });

    const todayBySub = await StudyStopwatchLogs.todaySecondsBySubject(monNoon);
    expect(todayBySub['ayt-mat']).toBe(1800 + 1500);
    expect(todayBySub['ayt-fiz']).toBe(240);

    const weekBySub = await StudyStopwatchLogs.weekSecondsBySubject(wedNoon);
    // Mon (1800 sw + 1500 focus) + Wed (1200 sw) = 4500; prevSun (1500) excluded!
    expect(weekBySub['ayt-mat']).toBe(4500);
    expect(weekBySub['ayt-fiz']).toBe(240);

    // Pure aggregator check
    const pureAgg = aggregateStudySecondsBySubject([sw1, swShort], [], { date: '2026-12-07' });
    expect(pureAgg).toEqual({ 'ayt-mat': 1800, 'ayt-fiz': 240 });
  });

  it('round-trips all v4 tables & streakState in .qmark archive (merge, idempotency, replace) and stays v1/v2/v3 backward-compatible', async () => {
    expect(OPTIONAL_DATA_FILES).toContain('data/topicProgress.json');
    expect(OPTIONAL_DATA_FILES).toContain('data/studyPlans.json');
    expect(OPTIONAL_DATA_FILES).toContain('data/studyPlanLogs.json');
    expect(OPTIONAL_DATA_FILES).toContain('data/studyStopwatchLogs.json');
    expect(OPTIONAL_DATA_FILES).toContain('data/dailyActivity.json');
    expect(OPTIONAL_DATA_FILES).toContain('data/streakState.json');

    const srcDb = createTempQuestmarkDb('v4-arc-src');
    const dstMergeDb = createTempQuestmarkDb('v4-arc-merge');
    const dstReplaceDb = createTempQuestmarkDb('v4-arc-replace');

    const tp: TopicProgressRecord = {
      id: 'maarif:ayt-mat-logaritma',
      system: 'maarif',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      status: 'tamamlandi',
      easyBestPct: 100,
      hardBestPct: 80,
      quizAttempts: 3,
      notes: 'Maarif 11. sınıf',
      updatedAt: 1_750_000_100_000,
    };
    const plan: StudyPlanBlock = {
      id: 'plan-1',
      dayOfWeek: 0,
      startTime: '17:30',
      durationMin: 45,
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      title: 'Logaritma Tekrar',
      active: true,
      createdAt: 1_750_000_000_000,
      updatedAt: 1_750_000_100_000,
      deletedAt: null,
    };
    const planLog: StudyPlanLog = {
      id: '2026-12-07:plan-1',
      date: '2026-12-07',
      blockId: 'plan-1',
      status: 'done',
      completedAt: 1_750_000_200_000,
      actualMin: 46,
    };
    const swLog: StudyStopwatchLog = {
      id: 'sw-1',
      date: '2026-12-07',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-logaritma',
      label: 'Test çözümü',
      durationSec: 2700,
      startedAt: 1_750_000_000_000,
      endedAt: 1_750_002_700_000,
      countedForStreak: true,
    };
    const dayAct: DailyActivityRecord = {
      date: '2026-12-07',
      activities: ['topic_quiz', 'stopwatch'],
      count: 2,
      totalStudySec: 2700,
      firstActivityAt: 1_750_000_000_000,
      updatedAt: 1_750_002_700_000,
    };
    const streak: StreakState = {
      currentStreak: 12,
      longestStreak: 15,
      lastActiveDate: '2026-12-07',
      lastCelebratedDate: '2026-12-07',
      unlockedMilestones: [10],
      shieldWeekKey: '2026-W50',
      shieldUsedThisWeek: false,
      shieldUsedDates: ['2026-11-28'],
      totalActiveDays: 24,
    };

    await srcDb.topicProgress.put(tp);
    await srcDb.studyPlans.put(plan);
    await srcDb.studyPlanLogs.put(planLog);
    await srcDb.studyStopwatchLogs.put(swLog);
    await srcDb.dailyActivity.put(dayAct);
    await srcDb.kv.put({ key: STREAK_STATE_KV_KEY, value: streak });
    await srcDb.kv.put({
      key: 'settings',
      value: {
        ...DEFAULT_SETTINGS,
        yksYear: 2028,
        yksField: 'SAY',
        gradeLevel: '11',
      },
    });

    // 1. Export full v4 archive
    const exported = await exportArchive({ preset: 'full' }, { targetDb: srcDb });
    expect(exported.manifest.schemaVersion).toBe(4);
    expect(exported.manifest.appVersion).toBe('4.0.0');
    expect(exported.manifest.counts.topicProgress).toBe(1);
    expect(exported.manifest.counts.studyPlans).toBe(1);
    expect(exported.manifest.counts.studyPlanLogs).toBe(1);
    expect(exported.manifest.counts.studyStopwatchLogs).toBe(1);
    expect(exported.manifest.counts.dailyActivity).toBe(1);
    expect(exported.manifest.includes.v4StudyData).toBe(true);
    expect(exported.manifest.includes.streakState).toBe(true);

    // 2. Merge import into empty DB
    const mergeRes = await importArchive(exported.blob, 'merge', {
      targetDb: dstMergeDb,
      emitEvent: false,
    });
    expect(mergeRes.counts.topicProgress).toBe(1);
    expect(mergeRes.counts.studyPlans).toBe(1);
    expect(mergeRes.counts.studyPlanLogs).toBe(1);
    expect(mergeRes.counts.studyStopwatchLogs).toBe(1);
    expect(mergeRes.counts.dailyActivity).toBe(1);

    expect(await dstMergeDb.topicProgress.get(tp.id)).toEqual(tp);
    expect(await dstMergeDb.studyPlans.get(plan.id)).toEqual(plan);
    expect(await dstMergeDb.studyPlanLogs.get(planLog.id)).toEqual(planLog);
    expect(await dstMergeDb.studyStopwatchLogs.get(swLog.id)).toEqual(swLog);
    expect(await dstMergeDb.dailyActivity.get(dayAct.date)).toEqual(dayAct);
    expect((await dstMergeDb.kv.get(STREAK_STATE_KV_KEY))?.value).toEqual(streak);

    // 3. Strictly idempotent on re-import
    const secondMerge = await importArchive(exported.blob, 'merge', {
      targetDb: dstMergeDb,
      emitEvent: false,
    });
    expect(secondMerge.changedTotal).toBe(0);

    // 4. Replace import wipes stale v4 records
    await dstReplaceDb.topicProgress.put({
      ...tp,
      id: 'klasik:stale-topic',
      topicId: 'stale-topic',
    });
    await importArchive(exported.blob, 'replace', { targetDb: dstReplaceDb, emitEvent: false });
    expect(await dstReplaceDb.topicProgress.get('klasik:stale-topic')).toBeUndefined();
    expect(await dstReplaceDb.topicProgress.get(tp.id)).toEqual(tp);
    expect((await dstReplaceDb.kv.get(STREAK_STATE_KV_KEY))?.value).toEqual(streak);

    // 5. Legacy v3 archive (omitting all v4 files) imports cleanly without clobbering local v4 data in merge mode
    const entries = unzipSync(await blobToUint8(exported.blob));
    const v4Paths = [
      'data/topicProgress.json',
      'data/studyPlans.json',
      'data/studyPlanLogs.json',
      'data/studyStopwatchLogs.json',
      'data/dailyActivity.json',
      'data/streakState.json',
    ];
    const manifest = JSON.parse(new TextDecoder().decode(entries['manifest.json']));
    manifest.schemaVersion = 3;
    manifest.appVersion = '3.1.0';
    for (const p of v4Paths) {
      delete entries[p];
      delete manifest.checksums[p];
    }
    delete manifest.counts.topicProgress;
    delete manifest.counts.studyPlans;
    delete manifest.counts.studyPlanLogs;
    delete manifest.counts.studyStopwatchLogs;
    delete manifest.counts.dailyActivity;
    delete manifest.includes.v4StudyData;
    delete manifest.includes.streakState;
    entries['manifest.json'] = new TextEncoder().encode(JSON.stringify(manifest));

    const v3Bytes = zipSync(entries);
    const parsedV3 = await inspectArchive(v3Bytes, { targetDb: dstMergeDb });
    expect(parsedV3.manifest.schemaVersion).toBe(3);
    expect(parsedV3.data.topicProgress).toEqual([]);
    expect(parsedV3.data.streakState).toBeNull();

    // Merge preserves existing v4 records in dstMergeDb
    await applyArchiveImport(parsedV3, 'merge', { targetDb: dstMergeDb, emitEvent: false });
    expect(await dstMergeDb.topicProgress.get(tp.id)).toEqual(tp);
    expect((await dstMergeDb.kv.get(STREAK_STATE_KV_KEY))?.value).toEqual(streak);

    // Replace with v3 archive clears v4 records & streakState cleanly
    await applyArchiveImport(parsedV3, 'replace', { targetDb: dstReplaceDb, emitEvent: false });
    expect(await dstReplaceDb.topicProgress.count()).toBe(0);
    expect(await dstReplaceDb.studyPlans.count()).toBe(0);
    expect(await dstReplaceDb.kv.get(STREAK_STATE_KV_KEY)).toBeUndefined();
  });
});
