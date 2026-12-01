import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteBlobIfUnreferenced,
  getBlob,
  putAudioBlob,
  putBlob,
  sha256Hex,
} from '../../../src/core/db/blobs';
import { db, QuestmarkDB, SCHEMA_VERSION } from '../../../src/core/db/db';
import { queryQuestions } from '../../../src/core/db/query';
import {
  AiCache,
  computeOsymNet,
  emptyMastery,
  MiniExams,
  newSrs,
  Questions,
} from '../../../src/core/db/repos';
import {
  collectGoldenRules,
  extractRuleFromAiNote,
  listGoldenRules,
} from '../../../src/core/goldenRules';
import {
  classifyIncomingFiles,
  clearIncomingShare,
  consumeIncomingShare,
  enqueueIncomingShare,
  filesFromIncomingShareEvent,
  hasIncomingShare,
  peekIncomingShare,
  subscribeIncomingShare,
} from '../../../src/core/incomingShare';
import { subscribePlatformIncomingShare } from '../../../src/core/platform';
import { DEFAULT_SETTINGS, getSettings, updateSettings } from '../../../src/core/settings';
import { clearSeed, seedDemoData } from '../../../src/dev/seed';

const tempDbs: Dexie[] = [];

async function clearDbTables() {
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

describe('Questmark v2.0 Core Contract, DB v2, Audio Blobs, Golden Rules, Incoming Share & Seed', () => {
  beforeEach(async () => {
    await clearDbTables();
    clearIncomingShare();
  });

  afterEach(async () => {
    while (tempDbs.length > 0) {
      const inst = tempDbs.pop()!;
      inst.close();
      await inst.delete();
    }
  });

  it('cleanly upgrades an existing v1 IndexedDB to v2+ preserving all v1 rows and enabling miniExams', async () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(2);
    const dbName = `qm-v1-upgrade-test-${Math.random().toString(36).slice(2)}`;

    // 1. Create and populate a v1 database using the exact v1.0 schema
    const v1 = new Dexie(dbName);
    v1.version(1).stores({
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

    await v1.open();
    await v1.table('questions').put({
      id: 'v1-q-1',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
      exam: 'TYT',
      subjectId: 'tyt-mat',
      topicId: null,
      intent: 'yanlis',
      denemeId: null,
      questionNo: 5,
      source: 'Özdebir',
      imageIds: ['b-v1'],
      solutionImageIds: [],
      audioNoteId: null,
      correctAnswer: 'C',
      userAnswer: 'A',
      note: 'v1 kaydı korunmalı',
      aiNote: '',
      tags: ['v1'],
      errorTypes: ['islem'],
      difficulty: 3,
      bookmarked: 1,
      stuckCount: 1,
      favorite: 0,
      archived: 0,
      srs: newSrs(1_700_000_000_000),
      mastery: emptyMastery(),
    });
    await v1.table('kv').put({ key: 'settings', value: { theme: 'dark', dailyGoal: 25 } });
    v1.close();

    // 2. Reopen same database using QuestmarkDB (latest schema)
    const v2 = new QuestmarkDB(dbName);
    tempDbs.push(v2);
    await v2.open();

    expect(v2.verno).toBe(SCHEMA_VERSION);
    const preservedQ = await v2.questions.get('v1-q-1');
    expect(preservedQ?.note).toBe('v1 kaydı korunmalı');
    expect(preservedQ?.source).toBe('Özdebir');

    // New v2 table works immediately on upgraded DB
    await v2.miniExams.put({
      id: 'me-1',
      title: 'TYT Hata Denemesi',
      examType: 'TYT',
      questionIds: ['v1-q-1'],
      choices: { 'v1-q-1': 'C' },
      timeLimitSec: 120,
      elapsedSec: 45,
      correctCount: 1,
      wrongCount: 0,
      blankCount: 0,
      net: 1,
      wrongQuestionIds: [],
      createdAt: 1_700_000_100_000,
      updatedAt: 1_700_000_100_000,
      deletedAt: null,
    });
    expect((await v2.miniExams.get('me-1'))?.net).toBe(1);
  });

  it('supports MiniExams CRUD, listRecent ordering, softDelete, and ÖSYM net calculation', async () => {
    expect(computeOsymNet(10, 0)).toBe(10);
    expect(computeOsymNet(10, 2)).toBe(9.5);
    expect(computeOsymNet(7, 3)).toBe(6.25);
    expect(computeOsymNet(0, 4)).toBe(-1);

    const m1 = await MiniExams.create({
      title: 'TYT Karma 1',
      examType: 'TYT',
      questionIds: ['q1', 'q2', 'q3', 'q4'],
      choices: { q1: 'A', q2: 'B', q3: 'C', q4: null },
      timeLimitSec: 300,
      elapsedSec: 210,
      correctCount: 2,
      wrongCount: 1,
      blankCount: 1,
      net: computeOsymNet(2, 1),
      wrongQuestionIds: ['q2'],
      createdAt: 1_700_000_100_000,
    });

    const m2 = await MiniExams.create({
      title: 'AYT Matematik 1',
      examType: 'AYT',
      questionIds: ['q5', 'q6'],
      choices: { q5: 'D', q6: 'E' },
      timeLimitSec: 180,
      elapsedSec: 140,
      correctCount: 2,
      wrongCount: 0,
      blankCount: 0,
      net: 2,
      wrongQuestionIds: [],
      createdAt: 1_700_000_200_000,
    });

    expect(m1.net).toBe(1.75);
    const recent = await MiniExams.listRecent(10);
    expect(recent.map((m) => m.id)).toEqual([m2.id, m1.id]);

    await MiniExams.update(m1.id, { title: 'TYT Karma Güncel' });
    expect((await MiniExams.get(m1.id))?.title).toBe('TYT Karma Güncel');

    await MiniExams.softDelete(m2.id);
    const afterDelete = await MiniExams.listRecent(10);
    expect(afterDelete.map((m) => m.id)).toEqual([m1.id]);
    expect((await MiniExams.get(m2.id))?.deletedAt).not.toBeNull();
  });

  it('stores audio blobs (webm, mp4, ogg) verbatim without image compression and manages orphan cleanup', async () => {
    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5]);
    const mp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    const oggBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 9, 8, 7, 6]);

    const rWebm = await putBlob(new Blob([webmBytes], { type: 'audio/webm;codecs=opus' }), 'audio', {
      width: 999,
      height: 999, // must be ignored for audio!
    });
    const rMp4 = await putBlob(new Blob([mp4Bytes], { type: 'audio/mp4' }), 'audio');
    const rOgg = await putAudioBlob(new Blob([oggBytes], { type: 'audio/ogg' }));
    const rFallback = await putBlob(new Blob([new Uint8Array([42, 43, 44])], { type: '' }), 'audio');

    expect(rWebm.kind).toBe('audio');
    expect(rWebm.mime).toBe('audio/webm;codecs=opus');
    expect(rWebm.width).toBeNull();
    expect(rWebm.height).toBeNull();
    expect(rWebm.size).toBe(webmBytes.byteLength);
    expect(await sha256Hex(rWebm.data)).toBe(await sha256Hex(webmBytes));

    expect(rMp4.mime).toBe('audio/mp4');
    expect(rOgg.mime).toBe('audio/ogg');
    expect(rFallback.mime).toBe('audio/webm');

    // Attach rWebm to a question and verify deleteBlobIfUnreferenced protects it until detached
    const q = await Questions.create({
      exam: 'TYT',
      subjectId: 'tyt-mat',
      intent: 'yanlis',
      imageIds: ['img-placeholder'],
      audioNoteId: rWebm.id,
    });
    expect(await deleteBlobIfUnreferenced(rWebm.id)).toBe(false);
    expect(await getBlob(rWebm.id)).toBeDefined();

    await Questions.update(q.id, { audioNoteId: null });
    expect(await deleteBlobIfUnreferenced(rWebm.id)).toBe(true);
    expect(await getBlob(rWebm.id)).toBeUndefined();
  });

  it('persists goldenRule on Question, searches it in queryQuestions, and extracts/dedupes via goldenRules helpers', async () => {
    const q1 = await Questions.create({
      exam: 'TYT',
      subjectId: 'tyt-fiz',
      topicId: 'tyt-fiz-optik',
      intent: 'kalip_tuzak',
      imageIds: ['img-1'],
      goldenRule: 'Işık ortam değiştirirken frekans değişmez; hız ve dalga boyu değişir.',
      aiNote: '[2026] Altın Kural: Işık ortam değiştirirken frekans değişmez; hız ve dalga boyu değişir.',
    });

    const q2 = await Questions.create({
      exam: 'AYT',
      subjectId: 'ayt-mat',
      topicId: 'ayt-mat-turev',
      intent: 'yanlis',
      imageIds: ['img-2'],
      aiNote: '[2026] Takıldım\nAltın Kural: Teğet kökte işaret değişmediği için ekstremum oluşmaz.',
    });

    await AiCache.put({
      id: `${q2.id}:offline:local`,
      questionId: q2.id,
      providerId: 'offline',
      model: 'local',
      createdAt: Date.now(),
      microHint: 'İşaret tablosu çiz.',
      strategy: 'Kökleri incele.',
      steps: [{ title: '1', body: 'Türev sıfırlarını bul.' }],
      finalAnswer: 'B',
      distractorNote: null,
      takeaway: 'Türev kökünün çift katlı olup olmadığını mutlaka kontrol et.',
      likelyErrorTypes: ['kalip'],
      concepts: ['Türev'],
    });

    // Turkish-insensitive queryQuestions matches goldenRule
    const found = await queryQuestions({ text: 'ISIK frekans' });
    expect(found.map((q) => q.id)).toEqual([q1.id]);

    // extractRuleFromAiNote
    expect(extractRuleFromAiNote(q2.aiNote)).toBe(
      'Teğet kökte işaret değişmediği için ekstremum oluşmaz.',
    );

    // listGoldenRules collects explicit + ai_cache + ai_note and deduplicates identical rules on q1
    const allRules = await listGoldenRules();
    expect(allRules.filter((r) => r.questionId === q1.id)).toHaveLength(1);
    expect(allRules.filter((r) => r.questionId === q2.id)).toHaveLength(2);

    const filteredPhysics = await listGoldenRules({ text: 'frekans', exam: 'TYT' });
    expect(filteredPhysics).toHaveLength(1);
    expect(filteredPhysics[0].source).toBe('question');

    // Soft-deleted & archived questions excluded
    await Questions.softDelete(q1.id);
    const afterDel = collectGoldenRules([
      ...(await db.questions.toArray()),
    ]);
    expect(afterDel.some((r) => r.questionId === q1.id)).toBe(false);
  });

  it('merges v2 Settings target defaults seamlessly with legacy v1 stored settings', async () => {
    // Simulate legacy v1 settings object missing v2 target fields
    await db.kv.put({
      key: 'settings',
      value: { theme: 'dark', dailyGoal: 30, examDate: '2026-06-20' },
    });

    const loaded = await getSettings();
    expect(loaded.theme).toBe('dark');
    expect(loaded.dailyGoal).toBe(30);
    expect(loaded.targetTytNet).toBe(DEFAULT_SETTINGS.targetTytNet);
    expect(loaded.targetAytNet).toBe(DEFAULT_SETTINGS.targetAytNet);
    expect(loaded.dailyStudyMinutes).toBe(DEFAULT_SETTINGS.dailyStudyMinutes);

    const updated = await updateSettings({
      targetTytNet: 97.5,
      targetAytNet: 68,
      dailyStudyMinutes: 150,
    });
    expect(updated.targetTytNet).toBe(97.5);
    expect(updated.targetAytNet).toBe(68);
    expect(updated.dailyStudyMinutes).toBe(150);
  });

  it('queues, classifies, parses, and dispatches incoming share files (File[] & base64 native payload)', () => {
    const imgFile = new File([new Uint8Array([1, 2, 3])], 'soru.jpg', { type: 'image/jpeg' });
    const pdfFile = new File([new Uint8Array([37, 80, 68, 70])], 'deneme.pdf', {
      type: 'application/pdf',
    });

    const classified = classifyIncomingFiles([imgFile, pdfFile]);
    expect(classified.images).toHaveLength(1);
    expect(classified.pdfs).toHaveLength(1);

    const observed: string[] = [];
    const unsub = subscribeIncomingShare((batch) => {
      observed.push(`${batch.kind}:${batch.files.length}`);
    });

    enqueueIncomingShare([imgFile]);
    enqueueIncomingShare([pdfFile]);

    expect(observed).toEqual(['image:1', 'pdf:1']);
    expect(hasIncomingShare('image')).toBe(true);
    expect(hasIncomingShare('pdf')).toBe(true);
    expect(peekIncomingShare('image')).toHaveLength(1);

    // Consuming images leaves PDFs untouched
    const consumedImages = consumeIncomingShare('image');
    expect(consumedImages.map((f) => f.name)).toEqual(['soru.jpg']);
    expect(hasIncomingShare('image')).toBe(false);
    expect(hasIncomingShare('pdf')).toBe(true);

    const consumedPdfs = consumeIncomingShare('pdf');
    expect(consumedPdfs.map((f) => f.name)).toEqual(['deneme.pdf']);
    expect(hasIncomingShare()).toBe(false);
    unsub();

    // Test base64 Android bridge payload parsing
    const b64Pdf = btoa('%PDF-1.7');
    const nativeEvt = new CustomEvent('qm-incoming-share', {
      detail: {
        items: [{ name: 'osym-tyt.pdf', mime: 'application/pdf', b64: b64Pdf }],
      },
    });
    const parsed = filesFromIncomingShareEvent(nativeEvt);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe('osym-tyt.pdf');
    expect(parsed[0].type).toBe('application/pdf');
    expect(parsed[0].size).toBe(8);

    // Test platform window event listener
    const receivedFromEvent: File[] = [];
    const unsubPlatform = subscribePlatformIncomingShare((files) => {
      receivedFromEvent.push(...files);
    });
    window.dispatchEvent(new CustomEvent('qm-incoming-share', { detail: { files: [imgFile] } }));
    expect(receivedFromEvent.map((f) => f.name)).toEqual(['soru.jpg']);
    unsubPlatform();
  });

  it('seeds enriched v2 demo data (20 questions, >=8 goldenRules, 2 miniExams) and clearSeed preserves user miniExams', async () => {
    const res = await seedDemoData(Date.now());
    expect(res.questions).toBe(20);
    expect(res.denemeler).toBe(3);
    expect(res.miniExams).toBe(2);

    const rules = await listGoldenRules();
    expect(rules.length).toBeGreaterThanOrEqual(8);
    // Verify subject diversity across Matematik, Fizik, Türkçe, Kimya, Biyoloji, Tarih
    const ruleSubjects = new Set(rules.map((r) => r.subjectId));
    expect(ruleSubjects.has('tyt-mat') || ruleSubjects.has('ayt-mat')).toBe(true);
    expect(ruleSubjects.has('tyt-fiz') || ruleSubjects.has('ayt-fiz')).toBe(true);
    expect(ruleSubjects.has('tyt-turkce')).toBe(true);
    expect(ruleSubjects.has('ayt-kim')).toBe(true);
    expect(ruleSubjects.has('tyt-bio')).toBe(true);
    expect(ruleSubjects.has('tyt-tar')).toBe(true);

    const seededExams = await MiniExams.listRecent(10);
    expect(seededExams).toHaveLength(2);
    expect(seededExams.every((m) => m.net === computeOsymNet(m.correctCount, m.wrongCount))).toBe(true);

    // Add a user-created MiniExam before clearing seed
    const userExam = await MiniExams.create({
      title: 'Kendi Mini Denemem',
      examType: 'TYT',
      questionIds: ['u-q-1'],
      choices: { 'u-q-1': 'A' },
      timeLimitSec: 90,
      elapsedSec: 60,
      correctCount: 1,
      wrongCount: 0,
      blankCount: 0,
      net: 1,
      wrongQuestionIds: [],
    });

    const cleared = await clearSeed();
    expect(cleared.questions).toBe(20);
    expect(cleared.miniExams).toBe(2);

    const remainingExams = await MiniExams.listRecent(10);
    expect(remainingExams.map((m) => m.id)).toEqual([userExam.id]);
  });
});
