import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../src/core/db/db';
import {
  AiCache,
  Books,
  Denemeler,
  ErrorLog,
  Questions,
  Reviews,
  ScanDocs,
  Sessions,
} from '../../../src/core/db/repos';
import { DAY_MS } from '../../../src/core/time';
import type { BookConfig, ReviewLog } from '../../../src/core/types';

async function clearAllTables() {
  await Promise.all([
    db.questions.clear(),
    db.reviewLogs.clear(),
    db.denemeler.clear(),
    db.blobs.clear(),
    db.scanDocs.clear(),
    db.books.clear(),
    db.errorLog.clear(),
    db.aiCache.clear(),
    db.sessions.clear(),
    db.miniExams.clear(),
    db.kv.clear(),
  ]);
}

describe('Core Repositories CRUD, Soft Delete & Review Transactions', () => {
  beforeEach(async () => {
    await clearAllTables();
  });

  it('creates, updates, queries and soft-deletes Questions with defaults', async () => {
    const q = await Questions.create({
      exam: 'TYT',
      subjectId: 'tyt-mat',
      intent: 'yanlis',
      imageIds: ['blob-1'],
      correctAnswer: 'C',
      note: 'İlk not',
    });

    expect(q.id).toBeTruthy();
    expect(q.deletedAt).toBeNull();
    expect(q.stuckCount).toBe(0);
    expect(q.audioNoteId).toBeNull();
    expect(q.solutionImageIds).toEqual([]);
    expect(q.srs.state).toBe(0);
    expect(q.mastery.lastUnderstanding).toBeNull();

    const prevUpdated = q.updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    await Questions.update(q.id, { note: 'Güncellenmiş not', bookmarked: 1 });

    const updated = await Questions.get(q.id);
    expect(updated?.note).toBe('Güncellenmiş not');
    expect(updated?.bookmarked).toBe(1);
    expect((updated?.updatedAt ?? 0) >= prevUpdated).toBe(true);

    await Questions.softDelete(q.id);
    const deleted = await Questions.get(q.id);
    expect(deleted?.deletedAt).not.toBeNull();
    expect(await Questions.listAll()).toHaveLength(0);
    expect(await Questions.query({})).toHaveLength(0);
  });

  it('supports Denemeler CRUD including nets and softDelete', async () => {
    const d = await Denemeler.create({
      name: 'Özdebir TYT TG-4',
      publisher: 'Özdebir',
      date: '2026-11-20',
      exam: 'TYT',
      nets: { 'tyt-mat': { d: 28, y: 4, b: 8 } },
    });

    expect((await Denemeler.list()).map((x) => x.id)).toEqual([d.id]);
    expect((await Denemeler.get(d.id))?.nets?.['tyt-mat']).toEqual({ d: 28, y: 4, b: 8 });

    await Denemeler.update(d.id, { note: 'İyi geçti' });
    expect((await Denemeler.get(d.id))?.note).toBe('İyi geçti');

    await Denemeler.softDelete(d.id);
    expect(await Denemeler.list()).toHaveLength(0);
  });

  it('supports Books, ScanDocs, ErrorLog, AiCache and Sessions', async () => {
    const cfg: BookConfig = {
      title: 'Türev Fasikülü',
      subtitle: 'Son 30 gün',
      author: 'Taha',
      cover: 'none',
      accent: '#2F7A6B',
      ordering: 'subject_topic',
      mode: 'calisma',
      columns: 2,
      solutionSpace: 'medium',
      solutionGuide: 'dots',
      answerKey: 'page_footer_rotated',
      solutions: 'none',
      includeNotes: false,
      includeAiNotes: false,
      includeErrorTags: true,
      includeMeta: true,
      toc: true,
      pageNumbers: true,
      header: true,
      paper: 'A4',
    };
    const book = await Books.create({ title: cfg.title, config: cfg, questionIds: ['q1'] });
    expect((await Books.list()).length).toBe(1);
    await Books.softDelete(book.id);
    expect((await Books.list()).length).toBe(0);

    const scan = await ScanDocs.create({ title: 'Tarama 1' });
    expect((await ScanDocs.list()).length).toBe(1);
    await ScanDocs.softDelete(scan.id);
    expect((await ScanDocs.list()).length).toBe(0);

    await ErrorLog.add({ questionId: 'q1', errorType: 'islem', note: 'İşaret hatası', source: 'manual' });
    expect((await ErrorLog.byQuestion('q1')).length).toBe(1);
    expect((await ErrorLog.all()).length).toBe(1);

    await AiCache.put({
      id: 'q1:offline:local',
      questionId: 'q1',
      providerId: 'offline',
      model: 'local',
      createdAt: Date.now(),
      microHint: 'İpucu',
      strategy: 'Strateji',
      steps: [{ title: 'Adım 1', body: 'Çöz' }],
      finalAnswer: 'C',
      distractorNote: 'Çeldirici B',
      takeaway: 'Altın kural',
      likelyErrorTypes: ['islem'],
      concepts: ['Türev'],
    });
    expect((await AiCache.get('q1:offline:local'))?.takeaway).toBe('Altın kural');
    await AiCache.clearForQuestion('q1');
    expect(await AiCache.get('q1:offline:local')).toBeUndefined();

    const sess = await Sessions.start({
      mode: 'due',
      filter: {},
      limit: 20,
      shuffle: true,
      blindSpotInjection: true,
      timer: 'stopwatch',
    });
    await Sessions.end(sess.id, {
      total: 10,
      solved: 7,
      stuck: 3,
      bookmarked: 1,
      skipped: 0,
      tam: 5,
      kismen: 3,
      ezber: 2,
      blindSpotChecks: 1,
      blindSpotCatches: 0,
    });
    const recent = await Sessions.recent(5);
    expect(recent[0].stats.solved).toBe(7);
    expect(recent[0].endedAt).not.toBeNull();
  });

  it('Reviews.log updates question & log in one transaction and Reviews.undo restores previous state', async () => {
    const q = await Questions.create({
      exam: 'AYT',
      subjectId: 'ayt-mat',
      intent: 'yanlis',
      imageIds: ['img-1'],
    });
    const prevSrs = structuredClone(q.srs);
    const prevMastery = structuredClone(q.mastery);
    const now = Date.now();

    const logEntry: ReviewLog = {
      id: 'log-1',
      questionId: q.id,
      sessionId: 'sess-1',
      at: now,
      outcome: 'stuck',
      understanding: 'ezber',
      rating: 1,
      durationMs: 42_000,
      hintLevel: 2,
      isBlindSpot: 0,
      errorType: 'kavram',
      prevSrs,
      prevMastery,
    };

    const nextSrs = {
      ...prevSrs,
      due: now + DAY_MS,
      stability: 1,
      difficulty: 6.8,
      reps: 1,
      lapses: 1,
      state: 1 as const,
      lastReview: now,
    };
    const nextMastery = {
      ...prevMastery,
      lastUnderstanding: 'ezber' as const,
      lastOutcome: 'stuck' as const,
      avgDurationMs: 42_000,
    };

    await Reviews.log(logEntry, {
      srs: nextSrs,
      mastery: nextMastery,
      errorTypes: ['kavram'],
      bookmarked: 0,
      stuckCount: 1,
    });

    const afterLog = await Questions.get(q.id);
    expect(afterLog?.srs.reps).toBe(1);
    expect(afterLog?.stuckCount).toBe(1);
    expect(afterLog?.errorTypes).toEqual(['kavram']);
    expect((await Reviews.byQuestion(q.id)).length).toBe(1);

    await Reviews.undo('log-1');

    const afterUndo = await Questions.get(q.id);
    expect(afterUndo?.srs).toEqual(prevSrs);
    expect(afterUndo?.mastery).toEqual(prevMastery);
    expect(afterUndo?.stuckCount).toBe(0);
    expect(afterUndo?.errorTypes).toEqual([]);
    expect((await Reviews.byQuestion(q.id)).length).toBe(0);
  });

  it('Reviews.log rolls back atomically when target question does not exist', async () => {
    const fakeEntry: ReviewLog = {
      id: 'orphan-log',
      questionId: 'non-existent-id',
      sessionId: 'sess-x',
      at: Date.now(),
      outcome: 'solved',
      understanding: 'tam',
      rating: 3,
      durationMs: 12_000,
      hintLevel: 0,
      isBlindSpot: 0,
      errorType: null,
      prevSrs: {
        due: 0,
        stability: 0,
        difficulty: 5,
        elapsedDays: 0,
        scheduledDays: 0,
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

    await expect(
      Reviews.log(fakeEntry, {
        srs: fakeEntry.prevSrs,
        mastery: fakeEntry.prevMastery,
        errorTypes: [],
        bookmarked: 0,
        stuckCount: 0,
      }),
    ).rejects.toThrow();

    expect(await db.reviewLogs.get('orphan-log')).toBeUndefined();
  });
});
