import { Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { db, SCHEMA_VERSION, type QuestmarkDB } from '../core/db/db';
import { newId } from '../core/ids';
import { platform } from '../core/platform';
import { DEFAULT_SETTINGS, DEFAULT_STREAK_REMINDERS } from '../core/settings';
import { normalizeStreakState, STREAK_STATE_KV_KEY } from '../core/streak';
import type { QmarkManifest, Settings, StoredBlob, StreakState, Topic } from '../core/types';
import { blobArchivePath, sha256Bytes } from './manifest';
import {
  APP_VERSION,
  ARCHIVE_EXTENSION,
  ARCHIVE_MIME,
  SUPPORTED_FORMAT_VERSION,
  type ArchiveProgress,
  type ExportOptions,
} from './types';

const textEncoder = new TextEncoder();

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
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

function sanitizeSettingsForExport(settings: Settings, includeApiKeys: boolean): Settings {
  const clone = structuredClone(settings);
  if (!includeApiKeys) {
    clone.ai.providers.gemini.apiKey = '';
    clone.ai.providers.openai.apiKey = '';
    clone.ai.providers.anthropic.apiKey = '';
    clone.ai.providers.openrouter.apiKey = '';
    clone.ai.providers.custom.apiKey = '';
  }
  return clone;
}

async function readSettingsFromDb(targetDb: QuestmarkDB): Promise<{
  settings: Settings;
  deviceId: string;
  customTopics: Topic[];
  streakState: StreakState | null;
}> {
  const [settingsEntry, deviceEntry, topicsEntry, streakEntry] = await Promise.all([
    targetDb.kv.get('settings'),
    targetDb.kv.get('deviceId'),
    targetDb.kv.get('customTopics'),
    targetDb.kv.get(STREAK_STATE_KV_KEY),
  ]);

  const rawSettings = (settingsEntry?.value as Partial<Settings> | undefined) ?? {};
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    ...rawSettings,
    pressureSecondsPerQuestion: {
      ...DEFAULT_SETTINGS.pressureSecondsPerQuestion,
      ...(rawSettings.pressureSecondsPerQuestion ?? {}),
    },
    streakReminders: {
      ...DEFAULT_STREAK_REMINDERS,
      ...(rawSettings.streakReminders ?? {}),
    },
    ai: {
      ...DEFAULT_SETTINGS.ai,
      ...(rawSettings.ai ?? {}),
      providers: {
        gemini: { ...DEFAULT_SETTINGS.ai.providers.gemini, ...(rawSettings.ai?.providers?.gemini ?? {}) },
        openai: { ...DEFAULT_SETTINGS.ai.providers.openai, ...(rawSettings.ai?.providers?.openai ?? {}) },
        anthropic: {
          ...DEFAULT_SETTINGS.ai.providers.anthropic,
          ...(rawSettings.ai?.providers?.anthropic ?? {}),
        },
        openrouter: {
          ...DEFAULT_SETTINGS.ai.providers.openrouter,
          ...(rawSettings.ai?.providers?.openrouter ?? {}),
        },
        custom: { ...DEFAULT_SETTINGS.ai.providers.custom, ...(rawSettings.ai?.providers?.custom ?? {}) },
      },
    },
  };

  let deviceId = typeof deviceEntry?.value === 'string' && deviceEntry.value ? deviceEntry.value : '';
  if (!deviceId) {
    deviceId = newId();
    await targetDb.kv.put({ key: 'deviceId', value: deviceId });
  }

  const customTopics = Array.isArray(topicsEntry?.value) ? (topicsEntry.value as Topic[]) : [];
  const streakState =
    streakEntry?.value && typeof streakEntry.value === 'object'
      ? normalizeStreakState(streakEntry.value as Partial<StreakState>)
      : null;
  return { settings, deviceId, customTopics, streakState };
}

export function formatBackupFilename(now: number = Date.now(), suffix = ''): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const cleanSuffix = suffix ? `-${suffix}` : '';
  return `questmark-yedek-${stamp}${cleanSuffix}${ARCHIVE_EXTENSION}`;
}

export interface ExportArchiveResult {
  blob: Blob;
  manifest: QmarkManifest;
  filename: string;
}

export async function exportArchive(
  options: Partial<ExportOptions> = {},
  opts?: {
    targetDb?: QuestmarkDB;
    onProgress?: (p: ArchiveProgress) => void;
    filenameSuffix?: string;
    platformKind?: QmarkManifest['platform'];
  },
): Promise<ExportArchiveResult> {
  const preset = options.preset ?? 'full';
  const includeApiKeys = options.includeApiKeys === true;
  const targetDb = opts?.targetDb ?? db;
  const onProgress = opts?.onProgress;

  const includeReviewLogs = preset !== 'questions_only';
  const includeBookPdfs = preset === 'full';
  const includeScanRaw = preset === 'full';
  const includeAiCache = preset !== 'questions_only';
  const includeMiniExams = preset !== 'questions_only';
  const includeAudioNotes = true;
  const includeSecondaryTables = preset !== 'questions_only';

  onProgress?.({ phase: 'collect', done: 0, total: 10, label: 'Veriler okunuyor…' });

  const [
    questions,
    denemeler,
    reviewLogs,
    errorLog,
    books,
    scanDocs,
    sessions,
    aiCache,
    miniExams,
    topicProgress,
    studyPlans,
    studyPlanLogs,
    studyStopwatchLogs,
    dailyActivity,
    allBlobs,
    kvMeta,
  ] = await Promise.all([
    targetDb.questions.toArray(),
    targetDb.denemeler.toArray(),
    includeReviewLogs ? targetDb.reviewLogs.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.errorLog.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.books.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.scanDocs.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.sessions.toArray() : Promise.resolve([]),
    includeAiCache ? targetDb.aiCache.toArray() : Promise.resolve([]),
    includeMiniExams ? targetDb.miniExams.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.topicProgress.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.studyPlans.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.studyPlanLogs.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.studyStopwatchLogs.toArray() : Promise.resolve([]),
    includeSecondaryTables ? targetDb.dailyActivity.toArray() : Promise.resolve([]),
    targetDb.blobs.toArray(),
    readSettingsFromDb(targetDb),
  ]);

  // Determine which blobs belong in this export preset
  // Audio blobs referenced by question.audioNoteId are included in full, compact, AND questions_only.
  let selectedBlobs: StoredBlob[];
  if (preset === 'questions_only') {
    const qBlobIds = new Set<string>();
    for (const q of questions) {
      for (const id of q.imageIds) qBlobIds.add(id);
      for (const id of q.solutionImageIds) qBlobIds.add(id);
      if (q.audioNoteId) qBlobIds.add(q.audioNoteId);
    }
    selectedBlobs = allBlobs.filter((b) => qBlobIds.has(b.id));
  } else if (preset === 'compact') {
    selectedBlobs = allBlobs.filter((b) => b.kind !== 'book_pdf' && b.kind !== 'scan_raw');
  } else {
    selectedBlobs = allBlobs;
  }

  const exportSettings = sanitizeSettingsForExport(kvMeta.settings, includeApiKeys);

  const jsonPayloads: Array<{ path: string; bytes: Uint8Array }> = [
    { path: 'data/questions.json', bytes: textEncoder.encode(JSON.stringify(questions)) },
    { path: 'data/denemeler.json', bytes: textEncoder.encode(JSON.stringify(denemeler)) },
    { path: 'data/reviewLogs.json', bytes: textEncoder.encode(JSON.stringify(reviewLogs)) },
    { path: 'data/errorLog.json', bytes: textEncoder.encode(JSON.stringify(errorLog)) },
    { path: 'data/books.json', bytes: textEncoder.encode(JSON.stringify(books)) },
    { path: 'data/scanDocs.json', bytes: textEncoder.encode(JSON.stringify(scanDocs)) },
    { path: 'data/sessions.json', bytes: textEncoder.encode(JSON.stringify(sessions)) },
    { path: 'data/settings.json', bytes: textEncoder.encode(JSON.stringify(exportSettings)) },
    { path: 'data/aiCache.json', bytes: textEncoder.encode(JSON.stringify(aiCache)) },
  ];

  if (includeMiniExams) {
    jsonPayloads.push({
      path: 'data/miniExams.json',
      bytes: textEncoder.encode(JSON.stringify(miniExams)),
    });
  }

  const includeStreakState = includeSecondaryTables && kvMeta.streakState !== null;

  if (includeSecondaryTables) {
    jsonPayloads.push(
      {
        path: 'data/topicProgress.json',
        bytes: textEncoder.encode(JSON.stringify(topicProgress)),
      },
      {
        path: 'data/studyPlans.json',
        bytes: textEncoder.encode(JSON.stringify(studyPlans)),
      },
      {
        path: 'data/studyPlanLogs.json',
        bytes: textEncoder.encode(JSON.stringify(studyPlanLogs)),
      },
      {
        path: 'data/studyStopwatchLogs.json',
        bytes: textEncoder.encode(JSON.stringify(studyStopwatchLogs)),
      },
      {
        path: 'data/dailyActivity.json',
        bytes: textEncoder.encode(JSON.stringify(dailyActivity)),
      },
    );
  }

  if (includeStreakState) {
    jsonPayloads.push({
      path: 'data/streakState.json',
      bytes: textEncoder.encode(JSON.stringify(kvMeta.streakState)),
    });
  }

  if (kvMeta.customTopics.length > 0) {
    jsonPayloads.push({
      path: 'data/customTopics.json',
      bytes: textEncoder.encode(JSON.stringify(kvMeta.customTopics)),
    });
  }

  const checksums: Record<string, string> = {};
  for (const item of jsonPayloads) {
    checksums[item.path] = await sha256Bytes(item.bytes);
  }

  const manifestBlobs: QmarkManifest['blobs'] = selectedBlobs.map((b) => ({
    id: b.id,
    sha256: b.sha256,
    kind: b.kind,
    mime: b.mime,
    width: b.width,
    height: b.height,
    size: b.size,
    path: blobArchivePath(b.sha256, b.mime, b.kind),
  }));

  const manifest: QmarkManifest = {
    format: 'questmark-archive',
    formatVersion: SUPPORTED_FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    deviceId: kvMeta.deviceId,
    deviceName: kvMeta.settings.deviceName || DEFAULT_SETTINGS.deviceName,
    platform: opts?.platformKind ?? platform.kind,
    counts: {
      questions: questions.length,
      denemeler: denemeler.length,
      reviewLogs: reviewLogs.length,
      errorLog: errorLog.length,
      books: books.length,
      scanDocs: scanDocs.length,
      sessions: sessions.length,
      aiCache: aiCache.length,
      miniExams: miniExams.length,
      topicProgress: topicProgress.length,
      studyPlans: studyPlans.length,
      studyPlanLogs: studyPlanLogs.length,
      studyStopwatchLogs: studyStopwatchLogs.length,
      dailyActivity: dailyActivity.length,
      blobs: manifestBlobs.length,
    },
    blobs: manifestBlobs,
    includes: {
      reviewLogs: includeReviewLogs,
      bookPdfs: includeBookPdfs,
      scanRaw: includeScanRaw,
      aiCache: includeAiCache,
      apiKeys: includeApiKeys,
      audioNotes: includeAudioNotes,
      miniExams: includeMiniExams,
      v4StudyData: includeSecondaryTables,
      streakState: includeStreakState,
    },
    checksums,
  };

  const manifestBytes = textEncoder.encode(JSON.stringify(manifest, null, 2));
  const totalWork = jsonPayloads.length + selectedBlobs.length + 1;
  let completed = 0;

  // Stream ZIP assembly via fflate (Deflate level 6 for JSON, STORE/ZipPassThrough for blobs)
  const zipChunks: BlobPart[] = [];
  let zipError: Error | null = null;
  let finishZipResolve!: () => void;
  let finishZipReject!: (err: Error) => void;
  const zipDone = new Promise<void>((resolve, reject) => {
    finishZipResolve = resolve;
    finishZipReject = reject;
  });

  const zip = new Zip((err, chunk, final) => {
    if (err) {
      zipError = err;
      finishZipReject(err);
      return;
    }
    if (chunk && chunk.byteLength > 0) {
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      zipChunks.push(copy);
    }
    if (final) {
      finishZipResolve();
    }
  });

  const addDeflated = (path: string, bytes: Uint8Array) => {
    const entry = new ZipDeflate(path, { level: 6 });
    zip.add(entry);
    entry.push(bytes, true);
  };

  const addStored = (path: string, bytes: Uint8Array) => {
    const entry = new ZipPassThrough(path);
    zip.add(entry);
    entry.push(bytes, true);
  };

  // Write manifest first for fast streaming inspection
  addDeflated('manifest.json', manifestBytes);
  completed += 1;
  onProgress?.({ phase: 'compress', done: completed, total: totalWork, label: 'Arşiv oluşturuluyor…' });

  for (const item of jsonPayloads) {
    if (zipError) throw zipError;
    addDeflated(item.path, item.bytes);
    completed += 1;
    onProgress?.({ phase: 'compress', done: completed, total: totalWork, label: 'Kayıtlar sıkıştırılıyor…' });
  }

  // Deduplicate physical ZIP blob entries by path (content-addressed sha256)
  const writtenBlobPaths = new Set<string>();
  for (let i = 0; i < selectedBlobs.length; i += 1) {
    if (zipError) throw zipError;
    const rec = selectedBlobs[i];
    const entryPath = manifestBlobs[i].path;
    if (!writtenBlobPaths.has(entryPath)) {
      const bytes = await blobToUint8Array(rec.data);
      addStored(entryPath, bytes);
      writtenBlobPaths.add(entryPath);
    }
    completed += 1;
    onProgress?.({ phase: 'compress', done: completed, total: totalWork, label: 'Görseller ekleniyor…' });
  }

  zip.end();
  await zipDone;

  const blob = new Blob(zipChunks, { type: ARCHIVE_MIME });
  const filename = formatBackupFilename(Date.now(), opts?.filenameSuffix);
  return { blob, manifest, filename };
}
