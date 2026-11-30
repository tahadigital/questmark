// @vitest-environment node
import 'fake-indexeddb/auto';
import { unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import {
  APP_VERSION,
  ArchiveError,
  OPTIONAL_DATA_FILES,
  applyArchiveImport,
  computeMergePlan,
  exportArchive,
  importArchive,
  inspectArchive,
  resolveLww,
} from '../../../src/archive';
import { sha256Hex } from '../../../src/core/db/blobs';
import { QuestmarkDB, SCHEMA_VERSION } from '../../../src/core/db/db';
import { emptyMastery, newSrs } from '../../../src/core/db/repos';
import { DEFAULT_SETTINGS } from '../../../src/core/settings';
import type {
  AiHintPack,
  Book,
  Deneme,
  ErrorLogEntry,
  MiniExamRecord,
  Question,
  ReviewLog,
  ScanDoc,
  Session,
  Settings,
  StoredBlob,
  Topic,
} from '../../../src/core/types';

const openDbs: QuestmarkDB[] = [];

function createTestDb(suffix: string): QuestmarkDB {
  const name = `qm-archive-test-${suffix}-${Math.random().toString(36).slice(2)}`;
  const instance = new QuestmarkDB(name);
  openDbs.push(instance);
  return instance;
}

afterEach(async () => {
  while (openDbs.length > 0) {
    const db = openDbs.pop()!;
    db.close();
    await db.delete();
  }
});

async function makeBlob(
  id: string,
  bytes: Uint8Array,
  kind: StoredBlob['kind'] = 'question',
  mime = 'image/jpeg',
): Promise<StoredBlob> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const sha256 = await sha256Hex(copy);
  return {
    id,
    kind,
    mime,
    width: kind === 'book_pdf' ? null : 800,
    height: kind === 'book_pdf' ? null : 600,
    size: copy.byteLength,
    sha256,
    createdAt: 1_700_000_000_000,
    data: blob,
  };
}

function makeQuestion(overrides: Partial<Question> = {}): Question {
  const now = 1_700_000_100_000;
  return {
    id: overrides.id ?? 'q-1',
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    deletedAt: overrides.deletedAt ?? null,
    exam: overrides.exam ?? 'TYT',
    subjectId: overrides.subjectId ?? 'tyt-mat',
    topicId: overrides.topicId ?? 'tyt-mat-problemler',
    intent: overrides.intent ?? 'yanlis',
    denemeId: overrides.denemeId ?? 'den-1',
    questionNo: overrides.questionNo ?? 14,
    source: overrides.source ?? 'Özdebir TYT TG-3',
    imageIds: overrides.imageIds ?? ['blob-q1'],
    solutionImageIds: overrides.solutionImageIds ?? ['blob-sol1'],
    audioNoteId: overrides.audioNoteId ?? null,
    correctAnswer: overrides.correctAnswer ?? 'C',
    userAnswer: overrides.userAnswer ?? 'B',
    note: overrides.note ?? 'Türkçe karakter testi: ğüşıİöç ĞÜŞIÖÇ',
    aiNote: overrides.aiNote ?? 'Oran-orantı denkleminde payda kontrolü.',
    tags: overrides.tags ?? ['problemler', 'tuzak'],
    errorTypes: overrides.errorTypes ?? ['islem'],
    difficulty: overrides.difficulty ?? 4,
    bookmarked: overrides.bookmarked ?? 1,
    stuckCount: overrides.stuckCount ?? 2,
    favorite: overrides.favorite ?? 1,
    archived: overrides.archived ?? 0,
    srs: overrides.srs ?? newSrs(now),
    mastery: overrides.mastery ?? emptyMastery(),
  };
}

function makeDeneme(overrides: Partial<Deneme> = {}): Deneme {
  const now = 1_700_000_050_000;
  return {
    id: overrides.id ?? 'den-1',
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    deletedAt: overrides.deletedAt ?? null,
    name: overrides.name ?? 'Özdebir TYT TG-3',
    publisher: overrides.publisher ?? 'Özdebir',
    date: overrides.date ?? '2026-10-15',
    exam: overrides.exam ?? 'TYT',
    nets: overrides.nets ?? { 'tyt-mat': { d: 34, y: 4, b: 2 } },
    note: overrides.note ?? 'Zaman yönetimini geliştir.',
  };
}

async function seedRichDb(targetDb: QuestmarkDB): Promise<{
  qBlob: StoredBlob;
  solBlob: StoredBlob;
  pdfBlob: StoredBlob;
  rawScanBlob: StoredBlob;
  outScanBlob: StoredBlob;
}> {
  const qBlob = await makeBlob('blob-q1', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]), 'question', 'image/jpeg');
  const solBlob = await makeBlob('blob-sol1', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 5, 6, 7, 8]), 'solution', 'image/png');
  const pdfBlob = await makeBlob('blob-pdf1', new TextEncoder().encode('%PDF-1.7 test'), 'book_pdf', 'application/pdf');
  const rawScanBlob = await makeBlob('blob-raw1', new Uint8Array([10, 20, 30, 40, 50]), 'scan_raw', 'image/jpeg');
  const outScanBlob = await makeBlob('blob-out1', new Uint8Array([11, 22, 33, 44, 55]), 'scan_page', 'image/png');

  await targetDb.blobs.bulkPut([qBlob, solBlob, pdfBlob, rawScanBlob, outScanBlob]);
  await targetDb.denemeler.put(makeDeneme());
  await targetDb.questions.put(makeQuestion());

  const reviewLog: ReviewLog = {
    id: 'rev-1',
    questionId: 'q-1',
    sessionId: 'sess-1',
    at: 1_700_000_200_000,
    outcome: 'solved',
    understanding: 'tam',
    rating: 3,
    durationMs: 42_000,
    hintLevel: 0,
    isBlindSpot: 0,
    errorType: null,
    prevSrs: newSrs(1_700_000_100_000),
    prevMastery: emptyMastery(),
  };
  await targetDb.reviewLogs.put(reviewLog);

  const errEntry: ErrorLogEntry = {
    id: 'err-1',
    questionId: 'q-1',
    at: 1_700_000_150_000,
    errorType: 'islem',
    note: 'İşaret hatası yapıldı',
    source: 'manual',
    deletedAt: null,
  };
  await targetDb.errorLog.put(errEntry);

  const book: Book = {
    id: 'book-1',
    createdAt: 1_700_000_250_000,
    updatedAt: 1_700_000_250_000,
    deletedAt: null,
    title: 'TYT Matematik Tuzakları — ğüşıİöç',
    config: {
      title: 'TYT Matematik Tuzakları',
      subtitle: 'Son 30 Gün',
      author: 'Taha',
      cover: 'minimal',
      accent: '#2F7A6B',
      ordering: 'subject_topic',
      mode: 'calisma',
      columns: 2,
      solutionSpace: 'medium',
      solutionGuide: 'lines',
      answerKey: 'book_end',
      solutions: 'none',
      includeNotes: true,
      includeAiNotes: false,
      includeErrorTags: true,
      includeMeta: true,
      toc: true,
      pageNumbers: true,
      header: true,
      paper: 'A4',
    },
    questionIds: ['q-1'],
    pdfBlobId: pdfBlob.id,
    pageCount: 4,
  };
  await targetDb.books.put(book);

  const scanDoc: ScanDoc = {
    id: 'scan-1',
    createdAt: 1_700_000_300_000,
    updatedAt: 1_700_000_300_000,
    deletedAt: null,
    title: 'Deneme Sayfa 1',
    pages: [
      {
        rawBlobId: rawScanBlob.id,
        corners: [
          { x: 10, y: 10 },
          { x: 790, y: 12 },
          { x: 785, y: 590 },
          { x: 15, y: 588 },
        ],
        rotation: 0,
        filter: 'bw',
        outBlobId: outScanBlob.id,
      },
    ],
  };
  await targetDb.scanDocs.put(scanDoc);

  const session: Session = {
    id: 'sess-1',
    startedAt: 1_700_000_180_000,
    endedAt: 1_700_000_240_000,
    filter: { exams: ['TYT'] },
    mode: 'due',
    stats: {
      total: 1,
      solved: 1,
      stuck: 0,
      bookmarked: 0,
      skipped: 0,
      tam: 1,
      kismen: 0,
      ezber: 0,
      blindSpotChecks: 0,
      blindSpotCatches: 0,
    },
  };
  await targetDb.sessions.put(session);

  const aiPack: AiHintPack = {
    id: 'q-1:gemini:gemini-2.5-flash',
    questionId: 'q-1',
    providerId: 'gemini',
    model: 'gemini-2.5-flash',
    createdAt: 1_700_000_260_000,
    microHint: 'Paydadaki ifadeyi çarpanlarına ayırabilir misin?',
    strategy: 'Önce sadeleştir, sonra bilinmeyeni yalnız bırak.',
    steps: [{ title: 'Adım 1', body: 'Ortak çarpanı bul.' }],
    finalAnswer: 'C',
    distractorNote: 'B şıkkı işaret hatasından kaynaklanır.',
    takeaway: 'Sadeleştirmeden önce kök kaybını kontrol et.',
    likelyErrorTypes: ['islem'],
    concepts: ['Oran-orantı'],
  };
  await targetDb.aiCache.put(aiPack);

  const customSettings: Settings = structuredClone(DEFAULT_SETTINGS);
  customSettings.deviceName = 'Pixel 8 Pro';
  customSettings.examDate = '2026-06-20';
  customSettings.dailyGoal = 35;
  customSettings.ai.providers.gemini.apiKey = 'SECRET-GEMINI-KEY-999';
  customSettings.ai.providers.openai.apiKey = 'sk-secret-openai-888';
  await targetDb.kv.put({ key: 'settings', value: customSettings });

  const customTopics: Topic[] = [
    { id: 'custom:t1', subjectId: 'tyt-mat', name: 'Özel Denklem Kalıpları', order: 99 },
  ];
  await targetDb.kv.put({ key: 'customTopics', value: customTopics });

  return { qBlob, solBlob, pdfBlob, rawScanBlob, outScanBlob };
}

describe('.qmark Archive Export / Import / Merge', () => {
  it('round-trips all tables and blob bytes/SHA-256 deep-equal into a fresh DB while excluding API keys by default', async () => {
    const srcDb = createTestDb('rt-src');
    const dstDb = createTestDb('rt-dst');
    await seedRichDb(srcDb);

    const exported = await exportArchive(
      { preset: 'full', includeApiKeys: false },
      { targetDb: srcDb, platformKind: 'android' },
    );

    expect(exported.manifest.format).toBe('questmark-archive');
    expect(exported.manifest.formatVersion).toBe(1);
    expect(exported.manifest.schemaVersion).toBe(SCHEMA_VERSION);
    expect(exported.manifest.includes.apiKeys).toBe(false);
    expect(exported.manifest.counts.questions).toBe(1);
    expect(exported.manifest.counts.blobs).toBe(5);

    // Import into clean DB via merge
    const res = await importArchive(exported.blob, 'merge', { targetDb: dstDb, emitEvent: false });
    expect(res.blobsAdded).toBe(5);
    expect(res.counts.questions).toBe(1);

    // Deep-equal all entity tables
    expect(await dstDb.questions.toArray()).toEqual(await srcDb.questions.toArray());
    expect(await dstDb.denemeler.toArray()).toEqual(await srcDb.denemeler.toArray());
    expect(await dstDb.reviewLogs.toArray()).toEqual(await srcDb.reviewLogs.toArray());
    expect(await dstDb.errorLog.toArray()).toEqual(await srcDb.errorLog.toArray());
    expect(await dstDb.books.toArray()).toEqual(await srcDb.books.toArray());
    expect(await dstDb.scanDocs.toArray()).toEqual(await srcDb.scanDocs.toArray());
    expect(await dstDb.sessions.toArray()).toEqual(await srcDb.sessions.toArray());
    expect(await dstDb.aiCache.toArray()).toEqual(await srcDb.aiCache.toArray());

    // Exact blob SHA-256 & byte content verification
    const srcBlobs = (await srcDb.blobs.toArray()).sort((a, b) => a.id.localeCompare(b.id));
    const dstBlobs = (await dstDb.blobs.toArray()).sort((a, b) => a.id.localeCompare(b.id));
    expect(dstBlobs.length).toBe(srcBlobs.length);
    for (let i = 0; i < srcBlobs.length; i += 1) {
      expect(dstBlobs[i].id).toBe(srcBlobs[i].id);
      expect(dstBlobs[i].sha256).toBe(srcBlobs[i].sha256);
      expect(dstBlobs[i].mime).toBe(srcBlobs[i].mime);
      const dstActualSha = await sha256Hex(dstBlobs[i].data);
      expect(dstActualSha).toBe(srcBlobs[i].sha256);
    }

    // API keys must NOT be exported by default
    const dstSettings = (await dstDb.kv.get('settings'))?.value as Settings;
    expect(dstSettings.ai.providers.gemini.apiKey).toBe('');
    expect(dstSettings.ai.providers.openai.apiKey).toBe('');
    // Scheduler/examDate imported when destination was still default
    expect(dstSettings.examDate).toBe('2026-06-20');
    expect(dstSettings.dailyGoal).toBe(35);
    // Custom topics preserved
    expect((await dstDb.kv.get('customTopics'))?.value).toEqual(
      (await srcDb.kv.get('customTopics'))?.value,
    );
  });

  it('respects export presets (questions_only, compact) and explicit API key opt-in', async () => {
    const srcDb = createTestDb('presets-src');
    await seedRichDb(srcDb);

    // 1. questions_only
    const qOnly = await exportArchive({ preset: 'questions_only', includeApiKeys: false }, { targetDb: srcDb });
    expect(qOnly.manifest.counts.questions).toBe(1);
    expect(qOnly.manifest.counts.denemeler).toBe(1);
    expect(qOnly.manifest.counts.reviewLogs).toBe(0);
    expect(qOnly.manifest.counts.books).toBe(0);
    expect(qOnly.manifest.counts.scanDocs).toBe(0);
    expect(qOnly.manifest.counts.blobs).toBe(2); // only qBlob + solBlob

    // 2. compact (excludes book_pdf and scan_raw)
    const compact = await exportArchive({ preset: 'compact', includeApiKeys: false }, { targetDb: srcDb });
    expect(compact.manifest.includes.bookPdfs).toBe(false);
    expect(compact.manifest.includes.scanRaw).toBe(false);
    expect(compact.manifest.blobs.map((b) => b.kind).sort()).toEqual(['question', 'scan_page', 'solution']);

    // 3. explicit API key opt-in
    const withKeys = await exportArchive({ preset: 'full', includeApiKeys: true }, { targetDb: srcDb });
    expect(withKeys.manifest.includes.apiKeys).toBe(true);
    const dstDb = createTestDb('presets-dst');
    await importArchive(withKeys.blob, 'merge', { targetDb: dstDb, emitEvent: false });
    const dstSettings = (await dstDb.kv.get('settings'))?.value as Settings;
    expect(dstSettings.ai.providers.gemini.apiKey).toBe('SECRET-GEMINI-KEY-999');
  });

  it('implements LWW + tombstone conflict matrix deterministically', () => {
    const base = makeQuestion({ id: 'q-lww', updatedAt: 1000, deletedAt: null, note: 'local' });

    // Newer local beats older remote
    expect(resolveLww({ ...base, updatedAt: 2000 }, { ...base, updatedAt: 1500, note: 'remote' })).toBe('local');
    // Newer remote beats older local
    expect(resolveLww({ ...base, updatedAt: 1500 }, { ...base, updatedAt: 2000, note: 'remote' })).toBe('remote');
    // Newer remote tombstone wins over live local
    expect(resolveLww({ ...base, updatedAt: 1500, deletedAt: null }, { ...base, updatedAt: 2000, deletedAt: 2000 })).toBe(
      'remote',
    );
    // Older remote tombstone loses to newer live local
    expect(resolveLww({ ...base, updatedAt: 2500, deletedAt: null }, { ...base, updatedAt: 2000, deletedAt: 2000 })).toBe(
      'local',
    );
    // Newer local tombstone wins over older live remote
    expect(resolveLww({ ...base, updatedAt: 2500, deletedAt: 2500 }, { ...base, updatedAt: 2000, deletedAt: null })).toBe(
      'local',
    );
    // Exact timestamp tie: tombstone wins over live
    expect(resolveLww({ ...base, updatedAt: 2000, deletedAt: null }, { ...base, updatedAt: 2000, deletedAt: 2000 })).toBe(
      'remote',
    );
    expect(resolveLww({ ...base, updatedAt: 2000, deletedAt: 2000 }, { ...base, updatedAt: 2000, deletedAt: null })).toBe(
      'local',
    );
  });

  it('merges complex LWW + tombstone scenarios end-to-end across two databases', async () => {
    const localDb = createTestDb('lww-local');
    const remoteDb = createTestDb('lww-remote');

    const sharedImg = await makeBlob('b-shared', new Uint8Array([1, 2, 3, 4]), 'question', 'image/jpeg');
    await localDb.blobs.put(sharedImg);
    await remoteDb.blobs.put(sharedImg);

    // q-local-wins: local is newer (t=3000 > t=2000)
    await localDb.questions.put(makeQuestion({ id: 'q-local-wins', updatedAt: 3000, note: 'Yerel güncel', imageIds: ['b-shared'], solutionImageIds: [] }));
    await remoteDb.questions.put(makeQuestion({ id: 'q-local-wins', updatedAt: 2000, note: 'Uzak eski', imageIds: ['b-shared'], solutionImageIds: [] }));

    // q-remote-wins: remote is newer (t=4000 > t=2000) including SRS/mastery
    await localDb.questions.put(makeQuestion({ id: 'q-remote-wins', updatedAt: 2000, note: 'Yerel eski', imageIds: ['b-shared'], solutionImageIds: [] }));
    await remoteDb.questions.put(
      makeQuestion({
        id: 'q-remote-wins',
        updatedAt: 4000,
        note: 'Uzak güncel',
        imageIds: ['b-shared'],
        solutionImageIds: [],
        srs: { ...newSrs(4000), reps: 5, stability: 22 },
      }),
    );

    // q-tombstone-wins: remote deleted newer (t=5000 > t=3000)
    await localDb.questions.put(makeQuestion({ id: 'q-tombstone-wins', updatedAt: 3000, deletedAt: null, imageIds: ['b-shared'], solutionImageIds: [] }));
    await remoteDb.questions.put(makeQuestion({ id: 'q-tombstone-wins', updatedAt: 5000, deletedAt: 5000, imageIds: ['b-shared'], solutionImageIds: [] }));

    // q-tombstone-older: remote deleted older (t=1000 < t=3000) -> local stays alive
    await localDb.questions.put(makeQuestion({ id: 'q-tombstone-older', updatedAt: 3000, deletedAt: null, imageIds: ['b-shared'], solutionImageIds: [] }));
    await remoteDb.questions.put(makeQuestion({ id: 'q-tombstone-older', updatedAt: 1000, deletedAt: 1000, imageIds: ['b-shared'], solutionImageIds: [] }));

    // Non-default local examDate should NOT be overwritten by merge
    const localSettings = structuredClone(DEFAULT_SETTINGS);
    localSettings.examDate = '2026-06-21';
    await localDb.kv.put({ key: 'settings', value: localSettings });
    const remoteSettings = structuredClone(DEFAULT_SETTINGS);
    remoteSettings.examDate = '2028-06-18';
    await remoteDb.kv.put({ key: 'settings', value: remoteSettings });

    const remoteArchive = await exportArchive({ preset: 'full' }, { targetDb: remoteDb });
    const result = await importArchive(remoteArchive.blob, 'merge', { targetDb: localDb, emitEvent: false });

    expect(result.counts.questions).toBe(2); // q-remote-wins + q-tombstone-wins
    expect((await localDb.questions.get('q-local-wins'))?.note).toBe('Yerel güncel');
    expect((await localDb.questions.get('q-remote-wins'))?.note).toBe('Uzak güncel');
    expect((await localDb.questions.get('q-remote-wins'))?.srs.reps).toBe(5);
    expect((await localDb.questions.get('q-tombstone-wins'))?.deletedAt).toBe(5000);
    expect((await localDb.questions.get('q-tombstone-older'))?.deletedAt).toBeNull();
    expect(((await localDb.kv.get('settings'))?.value as Settings).examDate).toBe('2026-06-21');
  });

  it('is strictly idempotent when importing the same archive twice', async () => {
    const srcDb = createTestDb('idem-src');
    const dstDb = createTestDb('idem-dst');
    await seedRichDb(srcDb);

    const exported = await exportArchive({ preset: 'full' }, { targetDb: srcDb });

    const first = await importArchive(exported.blob, 'merge', { targetDb: dstDb, emitEvent: false });
    expect(first.changedTotal).toBeGreaterThan(0);

    const second = await importArchive(exported.blob, 'merge', { targetDb: dstDb, emitEvent: false });
    expect(second.changedTotal).toBe(0);
    expect(second.blobsAdded).toBe(0);
    expect(second.blobsDeduped).toBe(5);
    expect(await dstDb.questions.count()).toBe(1);
    expect(await dstDb.blobs.count()).toBe(5);
  });

  it('deduplicates blobs by SHA-256 and remaps all blob ID references in Question, Book, and ScanDoc', async () => {
    const localDb = createTestDb('remap-local');
    const remoteDb = createTestDb('remap-remote');

    const imgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 99, 88, 77, 66]);
    const pdfBytes = new TextEncoder().encode('%PDF-1.7 identical content');

    // Local DB has existing blobs under local-* IDs
    const localImg = await makeBlob('local-img-1', imgBytes, 'question', 'image/jpeg');
    const localPdf = await makeBlob('local-pdf-1', pdfBytes, 'book_pdf', 'application/pdf');
    await localDb.blobs.bulkPut([localImg, localPdf]);

    // Remote DB has identical byte content under completely different remote-* IDs
    const remoteImg = await makeBlob('remote-img-99', imgBytes, 'question', 'image/jpeg');
    const remotePdf = await makeBlob('remote-pdf-88', pdfBytes, 'book_pdf', 'application/pdf');
    await remoteDb.blobs.bulkPut([remoteImg, remotePdf]);

    await remoteDb.questions.put(
      makeQuestion({
        id: 'q-remote',
        imageIds: ['remote-img-99'],
        solutionImageIds: ['remote-img-99'],
        audioNoteId: null,
      }),
    );

    const remoteBook: Book = {
      id: 'book-remote',
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
      title: 'Remap Kitap',
      config: {
        title: 'Remap Kitap',
        subtitle: '',
        author: 'Test',
        cover: 'none',
        accent: '#2F7A6B',
        ordering: 'manual',
        mode: 'calisma',
        columns: 1,
        solutionSpace: 'small',
        solutionGuide: 'blank',
        answerKey: 'none',
        solutions: 'none',
        includeNotes: false,
        includeAiNotes: false,
        includeErrorTags: false,
        includeMeta: false,
        toc: false,
        pageNumbers: true,
        header: false,
        paper: 'A4',
      },
      questionIds: ['q-remote'],
      pdfBlobId: 'remote-pdf-88',
      pageCount: 1,
    };
    await remoteDb.books.put(remoteBook);

    const remoteScan: ScanDoc = {
      id: 'scan-remote',
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
      title: 'Remap Tarama',
      pages: [
        {
          rawBlobId: 'remote-img-99',
          corners: null,
          rotation: 0,
          filter: 'original',
          outBlobId: 'remote-img-99',
        },
      ],
    };
    await remoteDb.scanDocs.put(remoteScan);

    const exported = await exportArchive({ preset: 'full' }, { targetDb: remoteDb });
    const res = await importArchive(exported.blob, 'merge', { targetDb: localDb, emitEvent: false });

    // No new blobs should be inserted; both deduped to local IDs
    expect(res.blobsAdded).toBe(0);
    expect(res.blobsDeduped).toBe(2);
    expect(await localDb.blobs.count()).toBe(2);

    // References must be remapped to local IDs!
    const mergedQ = await localDb.questions.get('q-remote');
    expect(mergedQ?.imageIds).toEqual(['local-img-1']);
    expect(mergedQ?.solutionImageIds).toEqual(['local-img-1']);

    const mergedBook = await localDb.books.get('book-remote');
    expect(mergedBook?.pdfBlobId).toBe('local-pdf-1');

    const mergedScan = await localDb.scanDocs.get('scan-remote');
    expect(mergedScan?.pages[0].rawBlobId).toBe('local-img-1');
    expect(mergedScan?.pages[0].outBlobId).toBe('local-img-1');

    // Re-importing the exact same archive again must still be idempotent after remapping!
    const second = await importArchive(exported.blob, 'merge', { targetDb: localDb, emitEvent: false });
    expect(second.changedTotal).toBe(0);
  });

  it('allocates a fresh ID when a remote blob shares an existing ID with different SHA-256', () => {
    const plan = computeMergePlan(
      {
        questions: [],
        denemeler: [],
        reviewLogs: [],
        errorLog: [],
        books: [],
        scanDocs: [],
        sessions: [],
        aiCache: [],
        blobs: [
          {
            id: 'same-id',
            sha256: 'aaaa',
            kind: 'question',
            mime: 'image/jpeg',
            width: 10,
            height: 10,
            size: 10,
            createdAt: 1,
          },
        ],
        settings: DEFAULT_SETTINGS,
        customTopics: [],
      },
      {
        questions: [makeQuestion({ id: 'q-col', imageIds: ['same-id'], solutionImageIds: [] })],
        denemeler: [],
        reviewLogs: [],
        errorLog: [],
        books: [],
        scanDocs: [],
        sessions: [],
        aiCache: [],
        settings: null,
      },
      {
        blobs: [
          {
            id: 'same-id',
            sha256: 'bbbb',
            kind: 'question',
            mime: 'image/jpeg',
            width: 10,
            height: 10,
            size: 10,
            path: 'blobs/bbbb.jpg',
          },
        ],
        includes: { reviewLogs: true, bookPdfs: true, scanRaw: true, aiCache: true, apiKeys: false },
      },
      () => 'allocated-new-id',
    );

    expect(plan.blobsToInsert[0].id).toBe('allocated-new-id');
    expect(plan.questionsToPut[0].imageIds).toEqual(['allocated-new-id']);
  });

  it('rejects archives with corrupted JSON or blob checksums', async () => {
    const srcDb = createTestDb('corrupt-src');
    await seedRichDb(srcDb);
    const exported = await exportArchive({ preset: 'full' }, { targetDb: srcDb });
    const rawZip = new Uint8Array(await exported.blob.arrayBuffer());

    // Case 1: tamper data/questions.json without updating manifest checksums
    const entries1 = unzipSync(rawZip);
    entries1['data/questions.json'] = new TextEncoder().encode('[{"tampered":true}]');
    const tamperedJsonZip = zipSync(entries1);

    await expect(inspectArchive(tamperedJsonZip, { targetDb: srcDb })).rejects.toSatisfy(
      (err: unknown) => err instanceof ArchiveError && err.code === 'CHECKSUM_MISMATCH',
    );

    // Case 2: tamper a blob file
    const entries2 = unzipSync(rawZip);
    const blobPath = exported.manifest.blobs[0].path;
    const mutated = new Uint8Array(entries2[blobPath]);
    mutated[0] = mutated[0] ^ 0xff;
    entries2[blobPath] = mutated;
    const tamperedBlobZip = zipSync(entries2);

    await expect(inspectArchive(tamperedBlobZip, { targetDb: srcDb })).rejects.toSatisfy(
      (err: unknown) => err instanceof ArchiveError && err.code === 'CHECKSUM_MISMATCH',
    );
  });

  it('rejects archives created by a newer schemaVersion with "Uygulamayı güncelle"', async () => {
    const srcDb = createTestDb('future-src');
    await seedRichDb(srcDb);
    const exported = await exportArchive({ preset: 'full' }, { targetDb: srcDb });
    const rawZip = new Uint8Array(await exported.blob.arrayBuffer());

    const entries = unzipSync(rawZip);
    const manifest = JSON.parse(new TextDecoder().decode(entries['manifest.json']));
    manifest.schemaVersion = SCHEMA_VERSION + 5;
    entries['manifest.json'] = new TextEncoder().encode(JSON.stringify(manifest));
    const futureZip = zipSync(entries);

    await expect(inspectArchive(futureZip, { targetDb: srcDb })).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ArchiveError &&
        err.code === 'UNSUPPORTED_SCHEMA' &&
        err.message.includes('Uygulamayı güncelle'),
    );
  });

  it('replaces all tables cleanly in replace mode while preserving local API keys if archive excluded keys', async () => {
    const srcDb = createTestDb('rep-src');
    const dstDb = createTestDb('rep-dst');
    await seedRichDb(srcDb);

    // Put stale data + local API key in destination DB
    await dstDb.questions.put(makeQuestion({ id: 'q-stale-to-wipe', note: 'Silinmeli' }));
    const dstSettings = structuredClone(DEFAULT_SETTINGS);
    dstSettings.ai.providers.openai.apiKey = 'LOCAL-KEEP-KEY';
    await dstDb.kv.put({ key: 'settings', value: dstSettings });

    const exported = await exportArchive({ preset: 'full', includeApiKeys: false }, { targetDb: srcDb });
    const parsed = await inspectArchive(exported.blob, { targetDb: dstDb });
    await applyArchiveImport(parsed, 'replace', { targetDb: dstDb, emitEvent: false });

    expect(await dstDb.questions.get('q-stale-to-wipe')).toBeUndefined();
    expect(await dstDb.questions.get('q-1')).toBeDefined();
    expect(((await dstDb.kv.get('settings'))?.value as Settings).ai.providers.openai.apiKey).toBe(
      'LOCAL-KEEP-KEY',
    );
  });

  it('round-trips v2 miniExams, goldenRule, and audio blobs across full, compact, and questions_only presets', async () => {
    expect(APP_VERSION).toBe('2.0.0');
    expect(OPTIONAL_DATA_FILES).toContain('data/miniExams.json');

    const srcDb = createTestDb('v2-rt-src');
    const dstMergeDb = createTestDb('v2-rt-merge');
    const dstReplaceDb = createTestDb('v2-rt-replace');

    await seedRichDb(srcDb);

    // Add Feynman audio voice note blob & attach to q-1 with goldenRule
    const audioBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]);
    const audioBlob: StoredBlob = {
      ...(await makeBlob('blob-audio-1', audioBytes, 'audio', 'audio/webm')),
      width: null,
      height: null,
    };
    await srcDb.blobs.put(audioBlob);
    await srcDb.questions.update('q-1', {
      audioNoteId: audioBlob.id,
      goldenRule: 'Payda köklerini sadeleştirmeden önce mutlaka kontrol et.',
      updatedAt: 1_700_000_500_000,
    });

    const miniExam1: MiniExamRecord = {
      id: 'me-tyt-1',
      title: 'TYT Hızlı Tarama #1',
      examType: 'TYT',
      questionIds: ['q-1'],
      choices: { 'q-1': 'C' },
      timeLimitSec: 900,
      elapsedSec: 410,
      correctCount: 8,
      wrongCount: 2,
      blankCount: 0,
      net: 7.5,
      wrongQuestionIds: [],
      createdAt: 1_700_000_400_000,
      updatedAt: 1_700_000_450_000,
      deletedAt: null,
    };
    const miniExamTombstone: MiniExamRecord = {
      id: 'me-ayt-deleted',
      title: 'Silinen AYT Denemesi',
      examType: 'AYT',
      questionIds: ['q-1'],
      choices: { 'q-1': null },
      timeLimitSec: 600,
      elapsedSec: 120,
      correctCount: 0,
      wrongCount: 0,
      blankCount: 1,
      net: 0,
      wrongQuestionIds: [],
      createdAt: 1_700_000_300_000,
      updatedAt: 1_700_000_350_000,
      deletedAt: 1_700_000_350_000,
    };
    await srcDb.miniExams.bulkPut([miniExam1, miniExamTombstone]);

    // 1. Full export
    const fullExport = await exportArchive({ preset: 'full' }, { targetDb: srcDb });
    expect(fullExport.manifest.appVersion).toBe('2.0.0');
    expect(fullExport.manifest.schemaVersion).toBe(SCHEMA_VERSION);
    expect(fullExport.manifest.counts.miniExams).toBe(2);
    expect(fullExport.manifest.includes.miniExams).toBe(true);
    expect(fullExport.manifest.includes.audioNotes).toBe(true);
    expect(fullExport.manifest.checksums['data/miniExams.json']).toBeTruthy();
    const audioMeta = fullExport.manifest.blobs.find((b) => b.kind === 'audio');
    expect(audioMeta).toBeDefined();
    expect(audioMeta?.path.endsWith('.webm')).toBe(true);

    // Merge import into empty DB
    const mergeRes = await importArchive(fullExport.blob, 'merge', { targetDb: dstMergeDb, emitEvent: false });
    expect(mergeRes.counts.miniExams).toBe(2);
    expect(await dstMergeDb.miniExams.toArray()).toEqual(await srcDb.miniExams.toArray());
    const mergedQ = await dstMergeDb.questions.get('q-1');
    expect(mergedQ?.audioNoteId).toBe(audioBlob.id);
    expect(mergedQ?.goldenRule).toBe('Payda köklerini sadeleştirmeden önce mutlaka kontrol et.');
    const mergedAudio = await dstMergeDb.blobs.get(audioBlob.id);
    expect(mergedAudio?.kind).toBe('audio');
    expect(mergedAudio?.mime).toBe('audio/webm');
    expect(await sha256Hex(mergedAudio!.data)).toBe(audioBlob.sha256);

    // Replace import into DB with stale miniExam
    await dstReplaceDb.miniExams.put({
      ...miniExam1,
      id: 'me-stale-remove',
      title: 'Silinecek',
    });
    const replaceRes = await importArchive(fullExport.blob, 'replace', {
      targetDb: dstReplaceDb,
      emitEvent: false,
    });
    expect(replaceRes.counts.miniExams).toBe(2);
    expect(await dstReplaceDb.miniExams.get('me-stale-remove')).toBeUndefined();
    expect(await dstReplaceDb.miniExams.get('me-tyt-1')).toEqual(miniExam1);

    // 2. Compact export includes miniExams AND audio blobs (excludes book_pdf & scan_raw)
    const compactExport = await exportArchive({ preset: 'compact' }, { targetDb: srcDb });
    expect(compactExport.manifest.counts.miniExams).toBe(2);
    expect(compactExport.manifest.includes.miniExams).toBe(true);
    expect(compactExport.manifest.includes.audioNotes).toBe(true);
    expect(compactExport.manifest.blobs.map((b) => b.kind).sort()).toEqual([
      'audio',
      'question',
      'scan_page',
      'solution',
    ]);

    // 3. questions_only excludes miniExams table, STILL includes audio blob referenced by q.audioNoteId!
    const qOnlyExport = await exportArchive({ preset: 'questions_only' }, { targetDb: srcDb });
    expect(qOnlyExport.manifest.counts.miniExams).toBe(0);
    expect(qOnlyExport.manifest.includes.miniExams).toBe(false);
    expect(qOnlyExport.manifest.includes.audioNotes).toBe(true);
    expect(qOnlyExport.manifest.blobs.map((b) => b.kind).sort()).toEqual(['audio', 'question', 'solution']);

    // 4. Tampering data/miniExams.json fails checksum verification
    const rawZip = new Uint8Array(await fullExport.blob.arrayBuffer());
    const tampered = unzipSync(rawZip);
    tampered['data/miniExams.json'] = new TextEncoder().encode('[{"id":"hacked"}]');
    await expect(inspectArchive(zipSync(tampered), { targetDb: srcDb })).rejects.toSatisfy(
      (err: unknown) => err instanceof ArchiveError && err.code === 'CHECKSUM_MISMATCH',
    );
  });

  it('merges miniExams via LWW + tombstones and deduplicates/remaps audio blobs by SHA-256', async () => {
    const localDb = createTestDb('v2-lww-local');
    const remoteDb = createTestDb('v2-lww-remote');

    const imgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 42, 43, 44]);
    const audioBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 1, 2, 3, 4, 5]);

    const localImg = await makeBlob('local-img', imgBytes, 'question', 'image/jpeg');
    const localAudio: StoredBlob = {
      ...(await makeBlob('local-audio', audioBytes, 'audio', 'audio/ogg')),
      width: null,
      height: null,
    };
    await localDb.blobs.bulkPut([localImg, localAudio]);

    const remoteImg = await makeBlob('remote-img', imgBytes, 'question', 'image/jpeg');
    const remoteAudio: StoredBlob = {
      ...(await makeBlob('remote-audio', audioBytes, 'audio', 'audio/ogg')),
      width: null,
      height: null,
    };
    await remoteDb.blobs.bulkPut([remoteImg, remoteAudio]);
    await remoteDb.questions.put(
      makeQuestion({
        id: 'q-audio-remap',
        imageIds: ['remote-img'],
        solutionImageIds: [],
        audioNoteId: 'remote-audio',
      }),
    );

    const makeExam = (overrides: Partial<MiniExamRecord>): MiniExamRecord => ({
      id: 'me-1',
      title: 'Base',
      examType: 'TYT',
      questionIds: ['q-audio-remap'],
      choices: { 'q-audio-remap': 'A' },
      timeLimitSec: 600,
      elapsedSec: 300,
      correctCount: 5,
      wrongCount: 4,
      blankCount: 1,
      net: 4,
      wrongQuestionIds: [],
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
      ...overrides,
    });

    // me-local-wins: local newer (3000 > 2000)
    await localDb.miniExams.put(makeExam({ id: 'me-local-wins', title: 'Yerel Yeni', updatedAt: 3000 }));
    await remoteDb.miniExams.put(makeExam({ id: 'me-local-wins', title: 'Uzak Eski', updatedAt: 2000 }));

    // me-remote-wins: remote newer (4000 > 2000)
    await localDb.miniExams.put(makeExam({ id: 'me-remote-wins', title: 'Yerel Eski', updatedAt: 2000 }));
    await remoteDb.miniExams.put(makeExam({ id: 'me-remote-wins', title: 'Uzak Yeni', net: 9.25, updatedAt: 4000 }));

    // me-tombstone-wins: remote deleted newer (5000 > 3000)
    await localDb.miniExams.put(makeExam({ id: 'me-tombstone-wins', updatedAt: 3000, deletedAt: null }));
    await remoteDb.miniExams.put(makeExam({ id: 'me-tombstone-wins', updatedAt: 5000, deletedAt: 5000 }));

    // me-tombstone-older: remote deleted older (1000 < 3000) -> local survives
    await localDb.miniExams.put(makeExam({ id: 'me-tombstone-older', updatedAt: 3000, deletedAt: null }));
    await remoteDb.miniExams.put(makeExam({ id: 'me-tombstone-older', updatedAt: 1000, deletedAt: 1000 }));

    // me-remote-only: added cleanly
    await remoteDb.miniExams.put(makeExam({ id: 'me-remote-only', title: 'Sadece Uzak', updatedAt: 2500 }));

    const exported = await exportArchive({ preset: 'full' }, { targetDb: remoteDb });
    const res = await importArchive(exported.blob, 'merge', { targetDb: localDb, emitEvent: false });

    expect(res.blobsAdded).toBe(0);
    expect(res.blobsDeduped).toBe(2);
    expect((await localDb.questions.get('q-audio-remap'))?.audioNoteId).toBe('local-audio');
    expect(res.counts.miniExams).toBe(3); // me-remote-wins + me-tombstone-wins + me-remote-only
    expect((await localDb.miniExams.get('me-local-wins'))?.title).toBe('Yerel Yeni');
    expect((await localDb.miniExams.get('me-remote-wins'))?.net).toBe(9.25);
    expect((await localDb.miniExams.get('me-tombstone-wins'))?.deletedAt).toBe(5000);
    expect((await localDb.miniExams.get('me-tombstone-older'))?.deletedAt).toBeNull();
    expect((await localDb.miniExams.get('me-remote-only'))?.title).toBe('Sadece Uzak');

    // Strictly idempotent on re-import
    const second = await importArchive(exported.blob, 'merge', { targetDb: localDb, emitEvent: false });
    expect(second.changedTotal).toBe(0);
  });

  it('imports legacy v1.0.0 archives without data/miniExams.json cleanly with miniExams = []', async () => {
    const srcDb = createTestDb('v1-compat-src');
    const dstMergeDb = createTestDb('v1-compat-merge');
    const dstReplaceDb = createTestDb('v1-compat-replace');
    await seedRichDb(srcDb);

    // Export current DB then strip v2 fields/files to synthesize a genuine v1.0.0 archive
    const exported = await exportArchive({ preset: 'full' }, { targetDb: srcDb });
    const entries = unzipSync(new Uint8Array(await exported.blob.arrayBuffer()));
    delete entries['data/miniExams.json'];

    const manifest = JSON.parse(new TextDecoder().decode(entries['manifest.json']));
    manifest.schemaVersion = 1;
    manifest.appVersion = '1.0.0';
    delete manifest.counts.miniExams;
    delete manifest.includes.miniExams;
    delete manifest.includes.audioNotes;
    delete manifest.checksums['data/miniExams.json'];
    entries['manifest.json'] = new TextEncoder().encode(JSON.stringify(manifest));

    const v1ArchiveBytes = zipSync(entries);

    // Pre-populate a local v2 miniExam in dstMergeDb to verify v1 merge preserves it
    const existingLocalExam: MiniExamRecord = {
      id: 'me-existing-local',
      title: 'Yerel v2 Deneme',
      examType: 'MIXED',
      questionIds: ['q-1'],
      choices: {},
      timeLimitSec: 300,
      elapsedSec: 120,
      correctCount: 1,
      wrongCount: 0,
      blankCount: 0,
      net: 1,
      wrongQuestionIds: [],
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
    };
    await dstMergeDb.miniExams.put(existingLocalExam);

    const parsed = await inspectArchive(v1ArchiveBytes, { targetDb: dstMergeDb });
    expect(parsed.manifest.schemaVersion).toBe(1);
    expect(parsed.data.miniExams).toEqual([]);

    const mergeRes = await applyArchiveImport(parsed, 'merge', { targetDb: dstMergeDb, emitEvent: false });
    expect(mergeRes.counts.questions).toBe(1);
    expect(mergeRes.counts.miniExams).toBe(0);
    expect(await dstMergeDb.questions.get('q-1')).toBeDefined();
    expect(await dstMergeDb.miniExams.get('me-existing-local')).toEqual(existingLocalExam);

    // Replace mode with v1 archive clears miniExams cleanly to []
    await dstReplaceDb.miniExams.put(existingLocalExam);
    const replaceRes = await importArchive(v1ArchiveBytes, 'replace', {
      targetDb: dstReplaceDb,
      emitEvent: false,
    });
    expect(replaceRes.counts.questions).toBe(1);
    expect(replaceRes.counts.miniExams).toBe(0);
    expect(await dstReplaceDb.miniExams.count()).toBe(0);
  });
});
