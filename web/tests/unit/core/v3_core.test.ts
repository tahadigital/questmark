import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  COMMUNITY_API_BASE,
  COMMUNITY_API_FALLBACK,
  COMMUNITY_MAX_IMAGE_BYTES,
  COMMUNITY_MAX_PDF_BYTES,
  communityFileUrl,
  normalizeCommunityComment,
  normalizeCommunityPost,
} from '../../../src/core/communityConfig';
import { db, QuestmarkDB, SCHEMA_VERSION } from '../../../src/core/db/db';
import {
  emptyMastery,
  FocusSessions,
  GameScores,
  newSrs,
  totalMinutesForDay,
} from '../../../src/core/db/repos';
import { on } from '../../../src/core/events';
import { SUBJECTS } from '../../../src/core/taxonomy/subjects';
import { addCustomTopic, setCustomTopicsCache } from '../../../src/core/taxonomy/topics';
import { DAY_MS, toLocalDayKey } from '../../../src/core/time';
import {
  QUESTMARK_DEVELOPER_EMAIL,
  QUESTMARK_DEVELOPER_NAME,
  QUESTMARK_RELEASE_LABEL,
  QUESTMARK_VERSION,
} from '../../../src/core/version';

const tempDbs: Dexie[] = [];

async function clearV3Tables() {
  await Promise.all([
    db.gameScores.clear(),
    db.focusSessions.clear(),
    db.questions.clear(),
    db.miniExams.clear(),
    db.kv.clear(),
  ]);
}

describe('Questmark v3.0 Core Contract, DB v2→v3 Upgrade, GameScores, FocusSessions & Community Config', () => {
  beforeEach(async () => {
    await clearV3Tables();
  });

  afterEach(async () => {
    while (tempDbs.length > 0) {
      const inst = tempDbs.pop()!;
      inst.close();
      await inst.delete();
    }
  });

  it('cleanly upgrades an existing v2 IndexedDB to v3+ preserving all v1/v2 data and enabling gameScores & focusSessions', async () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(3);
    const dbName = `qm-v2-to-v3-upgrade-test-${Math.random().toString(36).slice(2)}`;

    // 1. Create and populate an exact v2 database
    const v2 = new Dexie(dbName);
    v2.version(1).stores({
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
    v2.version(2).stores({
      miniExams: 'id, examType, createdAt, updatedAt, deletedAt',
    });

    await v2.open();
    await v2.table('questions').put({
      id: 'v2-q-1',
      createdAt: 1_730_000_000_000,
      updatedAt: 1_730_000_000_000,
      deletedAt: null,
      exam: 'AYT',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-turev',
      intent: 'kalip_tuzak',
      denemeId: null,
      questionNo: 14,
      source: '3D Yayınları',
      imageIds: ['blob-v2-q'],
      solutionImageIds: [],
      audioNoteId: null,
      correctAnswer: 'D',
      userAnswer: 'B',
      note: 'v2 verisi kayıpsız taşınmalı',
      aiNote: '',
      goldenRule: 'Çift katlı kökte işaret değişmez.',
      tags: ['v2'],
      errorTypes: ['kalip'],
      difficulty: 4,
      bookmarked: 1,
      stuckCount: 2,
      favorite: 1,
      archived: 0,
      srs: newSrs(1_730_000_000_000),
      mastery: emptyMastery(),
    });
    await v2.table('miniExams').put({
      id: 'v2-me-1',
      title: 'v2 Mini Deneme',
      examType: 'TYT',
      questionIds: ['v2-q-1'],
      choices: { 'v2-q-1': 'D' },
      timeLimitSec: 90,
      elapsedSec: 52,
      correctCount: 1,
      wrongCount: 0,
      blankCount: 0,
      net: 1,
      wrongQuestionIds: [],
      createdAt: 1_730_000_100_000,
      updatedAt: 1_730_000_100_000,
      deletedAt: null,
    });
    await v2.table('kv').put({ key: 'settings', value: { theme: 'dark', targetTytNet: 95 } });
    v2.close();

    // 2. Reopen same database with QuestmarkDB v3
    const v3 = new QuestmarkDB(dbName);
    tempDbs.push(v3);
    await v3.open();

    expect(v3.verno).toBe(SCHEMA_VERSION);

    const preservedQ = await v3.questions.get('v2-q-1');
    expect(preservedQ?.note).toBe('v2 verisi kayıpsız taşınmalı');
    expect(preservedQ?.goldenRule).toBe('Çift katlı kökte işaret değişmez.');

    const preservedExam = await v3.miniExams.get('v2-me-1');
    expect(preservedExam?.title).toBe('v2 Mini Deneme');
    expect(preservedExam?.net).toBe(1);

    const preservedKv = await v3.kv.get('settings');
    expect((preservedKv?.value as { targetTytNet?: number })?.targetTytNet).toBe(95);

    // 3. New v3 tables operate immediately on the upgraded database
    await v3.gameScores.put({
      id: 'gs-upgrade-1',
      mode: 'trap_blitz',
      score: 840,
      accuracy: 90,
      bestStreak: 6,
      totalCards: 10,
      durationSec: 45,
      createdAt: 1_730_000_200_000,
    });
    await v3.focusSessions.put({
      id: 'fs-upgrade-1',
      preset: 'pomodoro_25',
      label: 'TYT Paragraf',
      plannedMin: 25,
      actualSec: 1500,
      subjectId: 'tyt-turkce',
      completed: true,
      completedAt: 1_730_000_300_000,
    });

    expect((await v3.gameScores.get('gs-upgrade-1'))?.score).toBe(840);
    expect((await v3.focusSessions.get('fs-upgrade-1'))?.plannedMin).toBe(25);
  });

  it('supports GameScores record, listRecent filtering, bestByMode tie-breaking, and event emission', async () => {
    const events: Array<{ id: string; mode: string; score: number }> = [];
    const off = on('gameScore:saved', (payload) => events.push(payload));

    const g1 = await GameScores.record({
      mode: 'trap_blitz',
      score: 600,
      accuracy: 80,
      bestStreak: 4,
      totalCards: 10,
      durationSec: 50,
      detail: 'TYT Türkçe',
      createdAt: 1_730_000_100_000,
    });
    const g2 = await GameScores.record({
      mode: 'trap_blitz',
      score: 950,
      accuracy: 120, // clamped to 100
      bestStreak: 9,
      totalCards: 10,
      durationSec: 42,
      createdAt: 1_730_000_200_000,
    });
    const g3 = await GameScores.record({
      mode: 'memory_match',
      score: 720,
      accuracy: 85,
      bestStreak: 5,
      totalCards: 8,
      durationSec: 38,
      createdAt: 1_730_000_300_000,
    });
    const g4 = await GameScores.record({
      mode: 'memory_match',
      score: 720, // same score, higher accuracy wins tie-break
      accuracy: 95,
      bestStreak: 6,
      totalCards: 8,
      durationSec: 34,
      createdAt: 1_730_000_250_000,
    });

    off();

    expect(g2.accuracy).toBe(100);
    expect(events).toHaveLength(4);
    expect(events[1]).toEqual({ id: g2.id, mode: 'trap_blitz', score: 950 });

    const allRecent = await GameScores.listRecent(10);
    expect(allRecent.map((r) => r.id)).toEqual([g3.id, g4.id, g2.id, g1.id]);

    const onlyBlitz = await GameScores.listRecent(10, 'trap_blitz');
    expect(onlyBlitz.map((r) => r.id)).toEqual([g2.id, g1.id]);

    const best = await GameScores.bestByMode();
    expect(best.trap_blitz?.id).toBe(g2.id);
    expect(best.memory_match?.id).toBe(g4.id);
    expect(best.instants).toBeUndefined();
    expect(best.flash_hunt).toBeUndefined();
  });

  it('supports FocusSessions record, listRecent ordering, and todayMinutes local-day aggregation', async () => {
    const events: Array<{ id: string; preset: string; actualSec: number }> = [];
    const off = on('focusSession:saved', (payload) => events.push(payload));

    const noonToday = new Date(2026, 5, 15, 12, 0, 0, 0).getTime();
    const yesterday = noonToday - DAY_MS;

    const sOld = await FocusSessions.record({
      preset: 'tyt_165',
      label: 'TYT Tam Deneme',
      plannedMin: 165,
      actualSec: 9900, // 165 min — yesterday, must NOT count toward todayMinutes
      completed: true,
      completedAt: yesterday,
    });

    const s1 = await FocusSessions.record({
      preset: 'pomodoro_25',
      label: 'Matematik Problem',
      plannedMin: 25,
      actualSec: 1500, // 25 min
      subjectId: 'tyt-mat',
      completed: true,
      completedAt: noonToday - 3_600_000,
    });

    const s2 = await FocusSessions.record({
      preset: 'deep_50',
      label: 'AYT Türev Derin Çalışma',
      plannedMin: 50,
      actualSec: 3000, // 50 min
      subjectId: 'ayt-mat',
      completed: true,
      completedAt: noonToday,
    });

    off();

    expect(events).toHaveLength(3);
    expect(events[2]).toEqual({ id: s2.id, preset: 'deep_50', actualSec: 3000 });

    const recent = await FocusSessions.listRecent(2);
    expect(recent.map((s) => s.id)).toEqual([s2.id, s1.id]);

    const minsToday = await FocusSessions.todayMinutes(noonToday);
    expect(minsToday).toBe(75);

    const minsYesterday = totalMinutesForDay([sOld, s1, s2], toLocalDayKey(yesterday));
    expect(minsYesterday).toBe(165);
  });

  it('exports current version metadata and normalizes Community Beta API DTOs cleanly', () => {
    expect(QUESTMARK_VERSION).toBe('4.0.0');
    expect(QUESTMARK_RELEASE_LABEL).toBe('v4.0');
    expect(QUESTMARK_DEVELOPER_NAME).toBe('Taha Yasin Altaş');
    expect(QUESTMARK_DEVELOPER_EMAIL).toBe('tahayasinaltas25@gmail.com');

    expect(COMMUNITY_API_BASE).toBe('https://questmark.pages.dev');
    expect(COMMUNITY_API_FALLBACK).toBe('https://questmark.mavie.workers.dev');
    expect(COMMUNITY_MAX_PDF_BYTES).toBe(5 * 1024 * 1024);
    expect(COMMUNITY_MAX_IMAGE_BYTES).toBe(3 * 1024 * 1024);
    expect(communityFileUrl('notes/tyt-ozet.pdf')).toBe(
      'https://questmark.pages.dev/api/files/notes%2Ftyt-ozet.pdf',
    );

    const post = normalizeCommunityPost({
      id: 'p-1',
      author_name: 'Zeynep Y.',
      category: 'pdf',
      exam_type: 'TYT',
      subject: 'Matematik',
      title: 'TYT Problem Kalıpları',
      body: 'Sık çıkan hareket ve yüzde problemleri özeti.',
      attachment_name: 'tyt-problemler.pdf',
      attachment_mime: 'application/pdf',
      attachment_size: 48_120,
      attachment_key: 'files/p-1.pdf',
      likes: 7,
      reports: 0,
      comment_count: 3,
      created_at: 1_730_000_500_000,
    });

    expect(post.authorName).toBe('Zeynep Y.');
    expect(post.category).toBe('pdf');
    expect(post.examType).toBe('TYT');
    expect(post.attachmentUrl).toBe(
      'https://questmark.pages.dev/api/files/files%2Fp-1.pdf',
    );
    expect(post.commentCount).toBe(3);

    const comment = normalizeCommunityComment({
      id: 'c-1',
      post_id: 'p-1',
      author_name: 'Anonim Öğrenci',
      body: 'Çok faydalı olmuş, teşekkürler!',
      created_at: 1_730_000_600_000,
    });
    expect(comment.postId).toBe('p-1');
    expect(comment.authorName).toBe('Anonim Öğrenci');
  });

  it('preserves 23 ÖSYM subjects and validates/dedupes custom topics safely', async () => {
    setCustomTopicsCache([]);
    expect(SUBJECTS).toHaveLength(23);
    expect(SUBJECTS.find((s) => s.id === 'ayt-din')?.note).toContain('Felsefe Grubu');

    await expect(addCustomTopic('tyt-mat', '   ')).rejects.toThrow();

    const first = await addCustomTopic('tyt-mat', 'Özel Denklem Pratiği');
    const dup = await addCustomTopic('tyt-mat', '  özel denklem pratiği  ');
    expect(dup.id).toBe(first.id);
  });
});
