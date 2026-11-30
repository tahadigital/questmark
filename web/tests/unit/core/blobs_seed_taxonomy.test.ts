import { beforeEach, describe, expect, it } from 'vitest';
import { deleteOrphanBlobs, getBlob, putBlob } from '../../../src/core/db/blobs';
import { db } from '../../../src/core/db/db';
import { Denemeler, Questions } from '../../../src/core/db/repos';
import { PUBLISHER_GROUPS, PUBLISHERS } from '../../../src/core/taxonomy/publishers';
import { SUBJECTS } from '../../../src/core/taxonomy/subjects';
import { addCustomTopic, setCustomTopicsCache, TOPICS, topicsOf } from '../../../src/core/taxonomy/topics';
import { DAY_MS } from '../../../src/core/time';
import { clearSeed, isSeedLoaded, seedDemoData } from '../../../src/dev/seed';

describe('Blobs sha256 dedupe, Taxonomy & Demo Seed/Clear', () => {
  beforeEach(async () => {
    await Promise.all([
      db.questions.clear(),
      db.reviewLogs.clear(),
      db.denemeler.clear(),
      db.blobs.clear(),
      db.scanDocs.clear(),
      db.books.clear(),
      db.errorLog.clear(),
      db.miniExams.clear(),
      db.kv.clear(),
    ]);
    setCustomTopicsCache([]);
  });

  it('deduplicates blobs by sha256 and deletes only orphan blobs', async () => {
    const b1 = new Blob(['questmark-identical-bytes'], { type: 'image/jpeg' });
    const b2 = new Blob(['questmark-identical-bytes'], { type: 'image/jpeg' });
    const b3 = new Blob(['questmark-different-bytes'], { type: 'image/jpeg' });

    const r1 = await putBlob(b1, 'question', { width: 800, height: 600 });
    const r2 = await putBlob(b2, 'question', { width: 800, height: 600 });
    const r3 = await putBlob(b3, 'question', { width: 400, height: 300 });

    expect(r1.id).toBe(r2.id);
    expect(r1.sha256).toBe(r2.sha256);
    expect(r1.id).not.toBe(r3.id);
    expect(await db.blobs.count()).toBe(2);

    // Reference r1 in an active question; leave r3 unreferenced
    await Questions.create({
      exam: 'TYT',
      subjectId: 'tyt-mat',
      intent: 'yanlis',
      imageIds: [r1.id],
    });

    const deleted = await deleteOrphanBlobs();
    expect(deleted).toBe(1);
    expect(await getBlob(r1.id)).toBeDefined();
    expect(await getBlob(r3.id)).toBeUndefined();
  });

  it('contains all 23 ÖSYM YKS subjects, full topics, custom topic support and grouped publishers', async () => {
    expect(SUBJECTS).toHaveLength(23);
    for (const s of SUBJECTS) {
      expect(topicsOf(s.id).length).toBeGreaterThanOrEqual(6);
    }
    expect(TOPICS.length).toBeGreaterThan(200);
    expect(PUBLISHER_GROUPS).toHaveLength(6);
    expect(PUBLISHERS).toContain('Özdebir');
    expect(PUBLISHERS).toContain('3D Yayınları');
    expect(PUBLISHERS).toContain('Orijinal');

    const custom = await addCustomTopic('tyt-mat', 'Özel Yeni Nesil Problemler');
    expect(custom.id.startsWith('custom:')).toBe(true);
    expect(topicsOf('tyt-mat').some((t) => t.id === custom.id)).toBe(true);
  });

  it('seeds realistic YKS demo data and clearSeed only deletes seed-tagged data', async () => {
    const now = Date.now();
    const res = await seedDemoData(now);

    expect(res.questions).toBe(20);
    expect(res.denemeler).toBe(3);
    expect(await isSeedLoaded()).toBe(true);

    const allQuestions = await Questions.listAll();
    expect(allQuestions).toHaveLength(20);

    // Verify 4 'tam' cards backdated 30+ days with blindSpotDueAt in the past
    const blindSpotCards = allQuestions.filter(
      (q) =>
        q.mastery.lastUnderstanding === 'tam' &&
        q.srs.lastReview !== null &&
        now - q.srs.lastReview >= 30 * DAY_MS &&
        q.mastery.blindSpotDueAt !== null &&
        q.mastery.blindSpotDueAt < now,
    );
    expect(blindSpotCards).toHaveLength(4);

    // Verify 6 bookmarked cards
    expect(allQuestions.filter((q) => q.bookmarked === 1)).toHaveLength(6);

    // Verify ~half have solution images
    const withSolutions = allQuestions.filter((q) => q.solutionImageIds.length > 0);
    expect(withSolutions.length).toBeGreaterThanOrEqual(8);
    expect(withSolutions.length).toBeLessThanOrEqual(12);

    // Verify 3 denemeler with nets
    const denemeler = await Denemeler.list();
    expect(denemeler).toHaveLength(3);
    expect(denemeler.every((d) => d.nets !== null)).toBe(true);

    // Create a user-owned question & deneme alongside seed data
    const userBlob = await putBlob(new Blob(['user-photo-bytes'], { type: 'image/jpeg' }), 'question');
    const userDeneme = await Denemeler.create({
      name: 'Kendi Denemem 1',
      date: '2026-11-26',
      exam: 'TYT',
    });
    const userQuestion = await Questions.create({
      exam: 'TYT',
      subjectId: 'tyt-mat',
      intent: 'yanlis',
      denemeId: userDeneme.id,
      imageIds: [userBlob.id],
      note: 'Kullanıcı sorusu korunmalı',
    });

    // Clear seed data
    const cleared = await clearSeed();
    expect(cleared.questions).toBe(20);
    expect(cleared.denemeler).toBe(3);
    expect(await isSeedLoaded()).toBe(false);

    // User data MUST remain untouched
    const remainingQuestions = await Questions.listAll();
    expect(remainingQuestions).toHaveLength(1);
    expect(remainingQuestions[0].id).toBe(userQuestion.id);

    const remainingDenemeler = await Denemeler.list();
    expect(remainingDenemeler).toHaveLength(1);
    expect(remainingDenemeler[0].id).toBe(userDeneme.id);
    expect(await getBlob(userBlob.id)).toBeDefined();
  });
});
