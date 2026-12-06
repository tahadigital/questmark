import { Unzip, UnzipInflate } from 'fflate';
import { db, type QuestmarkDB } from '../core/db/db';
import { emit } from '../core/events';
import { DEFAULT_SETTINGS, DEFAULT_STREAK_REMINDERS } from '../core/settings';
import { normalizeStreakState, STREAK_STATE_KV_KEY } from '../core/streak';
import type {
  AiHintPack,
  Book,
  DailyActivityRecord,
  Deneme,
  ErrorLogEntry,
  MiniExamRecord,
  Question,
  ReviewLog,
  ScanDoc,
  Session,
  Settings,
  StoredBlob,
  StreakState,
  StudyPlanBlock,
  StudyPlanLog,
  StudyStopwatchLog,
  Topic,
  TopicProgressRecord,
} from '../core/types';
import { DATA_FILES, sha256Bytes, validateManifest } from './manifest';
import { computeMergePlan } from './merge';
import {
  ArchiveError,
  type ArchiveDataBundle,
  type ArchiveProgress,
  type ImportResult,
  type LocalSnapshot,
  type ParsedArchive,
} from './types';

const textDecoder = new TextDecoder();
const BATCH_SIZE = 500;

// Zip-bomb & path-traversal defenses for `.qmark` archives
const MAX_ARCHIVE_BYTES = 250 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 10_000;
const MAX_JSON_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_BLOB_ENTRY_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;
const ALLOWED_ARCHIVE_ENTRY_RE = /^(manifest\.json|data\/[a-zA-Z0-9_-]+\.json|blobs\/[a-zA-Z0-9._-]+)$/;
const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function safeJsonParse<T>(jsonText: string): T {
  return JSON.parse(jsonText, (key, value) => {
    if (FORBIDDEN_JSON_KEYS.has(key)) {
      return undefined;
    }
    return value;
  }) as T;
}

function isAllowedArchiveEntryName(name: string): boolean {
  if (!name || name.startsWith('/') || name.includes('\\') || name.includes('\0') || name.includes('..')) {
    return false;
  }
  return ALLOWED_ARCHIVE_ENTRY_RE.test(name);
}

async function toUint8Array(input: Blob | Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (typeof input.arrayBuffer === 'function') {
    return new Uint8Array(await input.arrayBuffer());
  }
  return await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Archive read failed'));
    reader.readAsArrayBuffer(input);
  });
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  if (chunks.length === 1) return chunks[0];
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function extractZipEntries(zipBytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  if (zipBytes.byteLength > MAX_ARCHIVE_BYTES) {
    return Promise.reject(
      new ArchiveError('INVALID_ARCHIVE', 'Arşiv dosyası izin verilen maksimum boyutu (250 MB) aşıyor.'),
    );
  }

  return new Promise((resolve, reject) => {
    const files = new Map<string, Uint8Array>();
    const inflight: Promise<void>[] = [];
    let settled = false;
    let entryCount = 0;
    let totalUncompressed = 0;

    const fail = (err: ArchiveError) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const unzipper = new Unzip((file) => {
      if (settled) return;
      if (file.name.endsWith('/')) return;

      entryCount += 1;
      if (entryCount > MAX_ZIP_ENTRIES) {
        fail(new ArchiveError('INVALID_ARCHIVE', 'Arşiv izin verilen maksimum dosya sayısını aşıyor.'));
        return;
      }

      if (!isAllowedArchiveEntryName(file.name)) {
        fail(new ArchiveError('INVALID_ARCHIVE', `Güvenli olmayan arşiv yolu reddedildi: ${file.name}`));
        return;
      }

      const maxEntryBytes = file.name.startsWith('blobs/') ? MAX_BLOB_ENTRY_BYTES : MAX_JSON_ENTRY_BYTES;
      let entryBytes = 0;
      const chunks: Uint8Array[] = [];
      const p = new Promise<void>((res, rej) => {
        file.ondata = (err, data, final) => {
          if (settled) {
            res();
            return;
          }
          if (err) {
            rej(err);
            return;
          }
          if (data && data.byteLength > 0) {
            entryBytes += data.byteLength;
            totalUncompressed += data.byteLength;
            if (entryBytes > maxEntryBytes || totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
              const limitErr = new ArchiveError(
                'INVALID_ARCHIVE',
                'Arşiv açılmış boyut sınırını aşıyor (güvenlik koruması).',
              );
              fail(limitErr);
              rej(limitErr);
              return;
            }
            chunks.push(data);
          }
          if (final) {
            files.set(file.name, concatChunks(chunks));
            res();
          }
        };
      });
      inflight.push(p);
      try {
        file.start();
      } catch (err) {
        fail(new ArchiveError('INVALID_ARCHIVE', `Arşiv açılamadı: ${(err as Error).message}`));
      }
    });

    unzipper.register(UnzipInflate);

    try {
      unzipper.push(zipBytes, true);
    } catch (err) {
      fail(new ArchiveError('INVALID_ARCHIVE', `ZIP dosyası bozuk veya okunamıyor: ${(err as Error).message}`));
      return;
    }

    if (settled) return;

    Promise.all(inflight)
      .then(() => {
        if (!settled) {
          settled = true;
          resolve(files);
        }
      })
      .catch((err) => {
        if (err instanceof ArchiveError) {
          fail(err);
        } else {
          fail(new ArchiveError('INVALID_ARCHIVE', `Arşiv içeriği çözülemedi: ${(err as Error).message}`));
        }
      });
  });
}

function parseJsonArrayEntry<T>(entries: Map<string, Uint8Array>, path: string, fallback: T[]): T[] {
  const bytes = entries.get(path);
  if (!bytes) return fallback;
  let parsed: unknown;
  try {
    parsed = safeJsonParse<unknown>(textDecoder.decode(bytes));
  } catch {
    throw new ArchiveError('INVALID_ARCHIVE', `JSON verisi bozuk: ${path}`);
  }
  if (!Array.isArray(parsed)) {
    throw new ArchiveError('INVALID_ARCHIVE', `Beklenen liste biçimi geçersiz: ${path}`);
  }
  return parsed as T[];
}

function parseJsonObjectEntry<T extends object>(
  entries: Map<string, Uint8Array>,
  path: string,
): Partial<T> | null {
  const bytes = entries.get(path);
  if (!bytes) return null;
  let parsed: unknown;
  try {
    parsed = safeJsonParse<unknown>(textDecoder.decode(bytes));
  } catch {
    throw new ArchiveError('INVALID_ARCHIVE', `JSON verisi bozuk: ${path}`);
  }
  if (parsed === null) return null;
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ArchiveError('INVALID_ARCHIVE', `Beklenen nesne biçimi geçersiz: ${path}`);
  }
  return parsed as Partial<T>;
}

/**
 * Record-level migration hook when importing an older schemaVersion into a newer app.
 * v1/v2/v3 backups omit v4 study tables and streakState; normalize all missing fields cleanly.
 */
function migrateArchiveData(data: ArchiveDataBundle, _fromSchemaVersion: number): ArchiveDataBundle {
  return {
    ...data,
    miniExams: data.miniExams ?? [],
    topicProgress: data.topicProgress ?? [],
    studyPlans: data.studyPlans ?? [],
    studyPlanLogs: data.studyPlanLogs ?? [],
    studyStopwatchLogs: data.studyStopwatchLogs ?? [],
    dailyActivity: data.dailyActivity ?? [],
    streakState: data.streakState ? normalizeStreakState(data.streakState) : null,
  };
}

async function loadLocalSnapshot(targetDb: QuestmarkDB): Promise<LocalSnapshot> {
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
    settingsEntry,
    topicsEntry,
    streakEntry,
  ] = await Promise.all([
    targetDb.questions.toArray(),
    targetDb.denemeler.toArray(),
    targetDb.reviewLogs.toArray(),
    targetDb.errorLog.toArray(),
    targetDb.books.toArray(),
    targetDb.scanDocs.toArray(),
    targetDb.sessions.toArray(),
    targetDb.aiCache.toArray(),
    targetDb.miniExams.toArray(),
    targetDb.topicProgress.toArray(),
    targetDb.studyPlans.toArray(),
    targetDb.studyPlanLogs.toArray(),
    targetDb.studyStopwatchLogs.toArray(),
    targetDb.dailyActivity.toArray(),
    targetDb.blobs.toArray(),
    targetDb.kv.get('settings'),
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

  const streakState =
    streakEntry?.value && typeof streakEntry.value === 'object'
      ? normalizeStreakState(streakEntry.value as Partial<StreakState>)
      : null;

  return {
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
    streakState,
    blobs: allBlobs.map((b) => ({
      id: b.id,
      sha256: b.sha256,
      kind: b.kind,
      mime: b.mime,
      width: b.width,
      height: b.height,
      size: b.size,
      createdAt: b.createdAt,
    })),
    settings,
    customTopics: Array.isArray(topicsEntry?.value) ? (topicsEntry.value as Topic[]) : [],
  };
}

export async function inspectArchive(
  input: Blob | Uint8Array | ArrayBuffer,
  opts?: {
    targetDb?: QuestmarkDB;
    onProgress?: (p: ArchiveProgress) => void;
  },
): Promise<ParsedArchive> {
  const targetDb = opts?.targetDb ?? db;
  const onProgress = opts?.onProgress;

  onProgress?.({ phase: 'extract', done: 0, total: 3, label: 'Arşiv açılıyor…' });
  const zipBytes = await toUint8Array(input);
  const entries = await extractZipEntries(zipBytes);

  const manifestBytes = entries.get('manifest.json');
  if (!manifestBytes) {
    throw new ArchiveError('INVALID_ARCHIVE', 'Arşiv içinde manifest.json bulunamadı.');
  }

  let rawManifest: unknown;
  try {
    rawManifest = safeJsonParse<unknown>(textDecoder.decode(manifestBytes));
  } catch {
    throw new ArchiveError('INVALID_ARCHIVE', 'manifest.json bozuk veya geçersiz JSON.');
  }
  const manifest = validateManifest(rawManifest);

  onProgress?.({ phase: 'validate', done: 1, total: 3, label: 'Bütünlük doğrulanıyor…' });

  // Verify every required data file exists and matches its declared checksum
  for (const dataPath of DATA_FILES) {
    const expectedSha = manifest.checksums[dataPath];
    const bytes = entries.get(dataPath);
    if (!bytes) {
      throw new ArchiveError('CHECKSUM_MISMATCH', `Eksik veri dosyası: ${dataPath}`);
    }
    if (!expectedSha || typeof expectedSha !== 'string') {
      throw new ArchiveError('CHECKSUM_MISMATCH', `Doğrulama özeti eksik: ${dataPath}`);
    }
    const actualSha = await sha256Bytes(bytes);
    if (actualSha !== expectedSha) {
      throw new ArchiveError(
        'CHECKSUM_MISMATCH',
        `Bütünlük doğrulaması başarısız: ${dataPath} bozulmuş veya değiştirilmiş.`,
      );
    }
  }

  // Verify any extra checksummed JSON files (e.g. data/customTopics.json)
  for (const [path, expectedSha] of Object.entries(manifest.checksums)) {
    if ((DATA_FILES as readonly string[]).includes(path)) continue;
    const bytes = entries.get(path);
    if (!bytes) {
      throw new ArchiveError('CHECKSUM_MISMATCH', `Eksik veri dosyası: ${path}`);
    }
    const actualSha = await sha256Bytes(bytes);
    if (actualSha !== expectedSha) {
      throw new ArchiveError('CHECKSUM_MISMATCH', `Bütünlük doğrulaması başarısız: ${path}`);
    }
  }

  // Verify all declared blobs exist and match their SHA-256
  const blobBytes = new Map<string, Uint8Array>();
  for (const meta of manifest.blobs) {
    if (blobBytes.has(meta.sha256)) continue;
    const bytes = entries.get(meta.path);
    if (!bytes) {
      throw new ArchiveError('CORRUPT_BLOB', `Eksik medya dosyası: ${meta.path}`);
    }
    const actualSha = await sha256Bytes(bytes);
    if (actualSha !== meta.sha256) {
      throw new ArchiveError(
        'CHECKSUM_MISMATCH',
        `Medya dosyası doğrulaması başarısız: ${meta.path}`,
      );
    }
    blobBytes.set(meta.sha256, bytes);
  }

  const rawData: ArchiveDataBundle = {
    questions: parseJsonArrayEntry<Question>(entries, 'data/questions.json', []),
    denemeler: parseJsonArrayEntry<Deneme>(entries, 'data/denemeler.json', []),
    reviewLogs: parseJsonArrayEntry<ReviewLog>(entries, 'data/reviewLogs.json', []),
    errorLog: parseJsonArrayEntry<ErrorLogEntry>(entries, 'data/errorLog.json', []),
    books: parseJsonArrayEntry<Book>(entries, 'data/books.json', []),
    scanDocs: parseJsonArrayEntry<ScanDoc>(entries, 'data/scanDocs.json', []),
    sessions: parseJsonArrayEntry<Session>(entries, 'data/sessions.json', []),
    aiCache: parseJsonArrayEntry<AiHintPack>(entries, 'data/aiCache.json', []),
    miniExams: entries.has('data/miniExams.json')
      ? parseJsonArrayEntry<MiniExamRecord>(entries, 'data/miniExams.json', [])
      : [],
    topicProgress: entries.has('data/topicProgress.json')
      ? parseJsonArrayEntry<TopicProgressRecord>(entries, 'data/topicProgress.json', [])
      : [],
    studyPlans: entries.has('data/studyPlans.json')
      ? parseJsonArrayEntry<StudyPlanBlock>(entries, 'data/studyPlans.json', [])
      : [],
    studyPlanLogs: entries.has('data/studyPlanLogs.json')
      ? parseJsonArrayEntry<StudyPlanLog>(entries, 'data/studyPlanLogs.json', [])
      : [],
    studyStopwatchLogs: entries.has('data/studyStopwatchLogs.json')
      ? parseJsonArrayEntry<StudyStopwatchLog>(entries, 'data/studyStopwatchLogs.json', [])
      : [],
    dailyActivity: entries.has('data/dailyActivity.json')
      ? parseJsonArrayEntry<DailyActivityRecord>(entries, 'data/dailyActivity.json', [])
      : [],
    streakState: entries.has('data/streakState.json')
      ? (parseJsonObjectEntry<StreakState>(entries, 'data/streakState.json') as StreakState | null)
      : null,
    settings: parseJsonObjectEntry<Settings>(entries, 'data/settings.json'),
    customTopics: entries.has('data/customTopics.json')
      ? parseJsonArrayEntry<Topic>(entries, 'data/customTopics.json', [])
      : undefined,
  };

  const data = migrateArchiveData(rawData, manifest.schemaVersion);

  onProgress?.({ phase: 'validate', done: 2, total: 3, label: 'Önizleme hazırlanıyor…' });

  const snapshot = await loadLocalSnapshot(targetDb);
  const plan = computeMergePlan(snapshot, data, manifest);

  onProgress?.({ phase: 'validate', done: 3, total: 3, label: 'Doğrulama tamamlandı' });

  return {
    manifest,
    data,
    blobBytes,
    totalArchiveBytes: zipBytes.byteLength,
    preview: {
      deviceName: manifest.deviceName,
      deviceId: manifest.deviceId,
      platform: manifest.platform,
      createdAt: manifest.createdAt,
      appVersion: manifest.appVersion,
      schemaVersion: manifest.schemaVersion,
      counts: manifest.counts,
      includes: manifest.includes,
      totalArchiveBytes: zipBytes.byteLength,
      mergeEstimate: plan.estimate,
    },
  };
}

async function putInBatches<T>(
  targetDb: QuestmarkDB,
  table: { bulkPut(items: T[]): Promise<unknown> },
  items: T[],
  onBatchDone: (count: number) => void,
): Promise<void> {
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    await targetDb.transaction('rw', table as never, async () => {
      await table.bulkPut(batch);
    });
    onBatchDone(batch.length);
  }
}

function makeStoredBlob(id: string, meta: ParsedArchive['manifest']['blobs'][number], bytes: Uint8Array): StoredBlob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return {
    id,
    kind: meta.kind,
    mime: meta.mime,
    width: meta.width,
    height: meta.height,
    size: bytes.byteLength,
    sha256: meta.sha256,
    createdAt: Date.now(),
    data: new Blob([copy], { type: meta.mime }),
  };
}

export async function applyArchiveImport(
  parsed: ParsedArchive,
  mode: 'merge' | 'replace',
  opts?: {
    targetDb?: QuestmarkDB;
    onProgress?: (p: ArchiveProgress) => void;
    emitEvent?: boolean;
  },
): Promise<ImportResult> {
  const targetDb = opts?.targetDb ?? db;
  const onProgress = opts?.onProgress;
  const shouldEmit = opts?.emitEvent ?? targetDb === db;

  if (mode === 'replace') {
    const existingSettingsEntry = await targetDb.kv.get('settings');
    const existingSettings = (existingSettingsEntry?.value as Partial<Settings> | undefined) ?? null;

    // Clear all data tables cleanly in one transaction
    await targetDb.transaction(
      'rw',
      [
        targetDb.questions,
        targetDb.denemeler,
        targetDb.reviewLogs,
        targetDb.errorLog,
        targetDb.books,
        targetDb.scanDocs,
        targetDb.sessions,
        targetDb.aiCache,
        targetDb.miniExams,
        targetDb.topicProgress,
        targetDb.studyPlans,
        targetDb.studyPlanLogs,
        targetDb.studyStopwatchLogs,
        targetDb.dailyActivity,
        targetDb.blobs,
      ],
      async () => {
        await Promise.all([
          targetDb.questions.clear(),
          targetDb.denemeler.clear(),
          targetDb.reviewLogs.clear(),
          targetDb.errorLog.clear(),
          targetDb.books.clear(),
          targetDb.scanDocs.clear(),
          targetDb.sessions.clear(),
          targetDb.aiCache.clear(),
          targetDb.miniExams.clear(),
          targetDb.topicProgress.clear(),
          targetDb.studyPlans.clear(),
          targetDb.studyPlanLogs.clear(),
          targetDb.studyStopwatchLogs.clear(),
          targetDb.dailyActivity.clear(),
          targetDb.blobs.clear(),
        ]);
      },
    );

    const blobRecords: StoredBlob[] = [];
    for (const meta of parsed.manifest.blobs) {
      const bytes = parsed.blobBytes.get(meta.sha256);
      if (!bytes) continue;
      blobRecords.push(makeStoredBlob(meta.id, meta, bytes));
    }

    const incomingMiniExams = parsed.data.miniExams ?? [];
    const incomingTopicProgress = parsed.data.topicProgress ?? [];
    const incomingStudyPlans = parsed.data.studyPlans ?? [];
    const incomingStudyPlanLogs = parsed.data.studyPlanLogs ?? [];
    const incomingStopwatchLogs = parsed.data.studyStopwatchLogs ?? [];
    const incomingDailyActivity = parsed.data.dailyActivity ?? [];

    const totalItems =
      blobRecords.length +
      parsed.data.questions.length +
      parsed.data.denemeler.length +
      parsed.data.reviewLogs.length +
      parsed.data.errorLog.length +
      parsed.data.books.length +
      parsed.data.scanDocs.length +
      parsed.data.sessions.length +
      parsed.data.aiCache.length +
      incomingMiniExams.length +
      incomingTopicProgress.length +
      incomingStudyPlans.length +
      incomingStudyPlanLogs.length +
      incomingStopwatchLogs.length +
      incomingDailyActivity.length;

    let done = 0;
    const step = (n: number) => {
      done += n;
      onProgress?.({ phase: 'write', done, total: Math.max(1, totalItems), label: 'Veriler yazılıyor…' });
    };

    await putInBatches(targetDb, targetDb.blobs, blobRecords, step);
    await putInBatches(targetDb, targetDb.denemeler, parsed.data.denemeler, step);
    await putInBatches(targetDb, targetDb.questions, parsed.data.questions, step);
    await putInBatches(targetDb, targetDb.reviewLogs, parsed.data.reviewLogs, step);
    await putInBatches(targetDb, targetDb.errorLog, parsed.data.errorLog, step);
    await putInBatches(targetDb, targetDb.books, parsed.data.books, step);
    await putInBatches(targetDb, targetDb.scanDocs, parsed.data.scanDocs, step);
    await putInBatches(targetDb, targetDb.sessions, parsed.data.sessions, step);
    await putInBatches(targetDb, targetDb.aiCache, parsed.data.aiCache, step);
    await putInBatches(targetDb, targetDb.miniExams, incomingMiniExams, step);
    await putInBatches(targetDb, targetDb.topicProgress, incomingTopicProgress, step);
    await putInBatches(targetDb, targetDb.studyPlans, incomingStudyPlans, step);
    await putInBatches(targetDb, targetDb.studyPlanLogs, incomingStudyPlanLogs, step);
    await putInBatches(targetDb, targetDb.studyStopwatchLogs, incomingStopwatchLogs, step);
    await putInBatches(targetDb, targetDb.dailyActivity, incomingDailyActivity, step);

    if (parsed.data.settings) {
      const includeArchiveKeys = parsed.manifest.includes.apiKeys === true;
      const resolveProvider = <K extends keyof Settings['ai']['providers']>(key: K) => {
        const def = DEFAULT_SETTINGS.ai.providers[key];
        const imp = parsed.data.settings?.ai?.providers?.[key];
        const loc = existingSettings?.ai?.providers?.[key];
        if (includeArchiveKeys) {
          return {
            ...def,
            ...(imp ?? {}),
            apiKey: imp?.apiKey ?? '',
          };
        }
        // Security: when archive excludes apiKeys, NEVER overwrite local baseUrl over a preserved local apiKey
        return {
          ...def,
          ...(imp ?? {}),
          apiKey: loc?.apiKey ?? '',
          baseUrl: loc?.baseUrl ?? def.baseUrl,
        };
      };

      const mergedReplaceSettings: Settings = {
        ...DEFAULT_SETTINGS,
        ...parsed.data.settings,
        deviceName: existingSettings?.deviceName || parsed.data.settings.deviceName || DEFAULT_SETTINGS.deviceName,
        pressureSecondsPerQuestion: {
          ...DEFAULT_SETTINGS.pressureSecondsPerQuestion,
          ...(parsed.data.settings.pressureSecondsPerQuestion ?? {}),
        },
        streakReminders: {
          ...DEFAULT_STREAK_REMINDERS,
          ...(parsed.data.settings.streakReminders ?? {}),
        },
        ai: {
          ...DEFAULT_SETTINGS.ai,
          ...(parsed.data.settings.ai ?? {}),
          providers: {
            gemini: resolveProvider('gemini'),
            openai: resolveProvider('openai'),
            anthropic: resolveProvider('anthropic'),
            openrouter: resolveProvider('openrouter'),
            custom: resolveProvider('custom'),
          },
        },
      };
      await targetDb.kv.put({ key: 'settings', value: mergedReplaceSettings });
    }

    if (parsed.data.customTopics) {
      await targetDb.kv.put({ key: 'customTopics', value: parsed.data.customTopics });
    }

    if (parsed.data.streakState) {
      await targetDb.kv.put({ key: STREAK_STATE_KV_KEY, value: parsed.data.streakState });
    } else {
      await targetDb.kv.delete(STREAK_STATE_KV_KEY);
    }

    const counts: Record<string, number> = {
      questions: parsed.data.questions.length,
      denemeler: parsed.data.denemeler.length,
      reviewLogs: parsed.data.reviewLogs.length,
      errorLog: parsed.data.errorLog.length,
      books: parsed.data.books.length,
      scanDocs: parsed.data.scanDocs.length,
      sessions: parsed.data.sessions.length,
      aiCache: parsed.data.aiCache.length,
      miniExams: incomingMiniExams.length,
      topicProgress: incomingTopicProgress.length,
      studyPlans: incomingStudyPlans.length,
      studyPlanLogs: incomingStudyPlanLogs.length,
      studyStopwatchLogs: incomingStopwatchLogs.length,
      dailyActivity: incomingDailyActivity.length,
      blobs: blobRecords.length,
    };

    if (shouldEmit) {
      emit('archive:imported', { mode: 'replace', counts });
    }

    return {
      mode: 'replace',
      counts,
      changedTotal: totalItems,
      blobsAdded: blobRecords.length,
      blobsDeduped: 0,
    };
  }

  // MERGE MODE: re-plan against fresh DB snapshot
  const snapshot = await loadLocalSnapshot(targetDb);
  const plan = computeMergePlan(snapshot, parsed.data, parsed.manifest);

  const blobRecords: StoredBlob[] = [];
  for (const item of plan.blobsToInsert) {
    const bytes = parsed.blobBytes.get(item.meta.sha256);
    if (!bytes) continue;
    blobRecords.push(makeStoredBlob(item.id, item.meta, bytes));
  }

  const totalItems =
    blobRecords.length +
    plan.questionsToPut.length +
    plan.denemelerToPut.length +
    plan.reviewLogsToPut.length +
    plan.errorLogToPut.length +
    plan.booksToPut.length +
    plan.scanDocsToPut.length +
    plan.sessionsToPut.length +
    plan.aiCacheToPut.length +
    plan.miniExamsToPut.length +
    plan.topicProgressToPut.length +
    plan.studyPlansToPut.length +
    plan.studyPlanLogsToPut.length +
    plan.studyStopwatchLogsToPut.length +
    plan.dailyActivityToPut.length;

  let done = 0;
  const step = (n: number) => {
    done += n;
    onProgress?.({ phase: 'write', done, total: Math.max(1, totalItems), label: 'Kayıtlar birleştiriliyor…' });
  };

  if (totalItems === 0) {
    onProgress?.({ phase: 'write', done: 1, total: 1, label: 'Tüm veriler zaten güncel' });
  } else {
    await putInBatches(targetDb, targetDb.blobs, blobRecords, step);
    await putInBatches(targetDb, targetDb.denemeler, plan.denemelerToPut, step);
    await putInBatches(targetDb, targetDb.questions, plan.questionsToPut, step);
    await putInBatches(targetDb, targetDb.reviewLogs, plan.reviewLogsToPut, step);
    await putInBatches(targetDb, targetDb.errorLog, plan.errorLogToPut, step);
    await putInBatches(targetDb, targetDb.books, plan.booksToPut, step);
    await putInBatches(targetDb, targetDb.scanDocs, plan.scanDocsToPut, step);
    await putInBatches(targetDb, targetDb.sessions, plan.sessionsToPut, step);
    await putInBatches(targetDb, targetDb.aiCache, plan.aiCacheToPut, step);
    await putInBatches(targetDb, targetDb.miniExams, plan.miniExamsToPut, step);
    await putInBatches(targetDb, targetDb.topicProgress, plan.topicProgressToPut, step);
    await putInBatches(targetDb, targetDb.studyPlans, plan.studyPlansToPut, step);
    await putInBatches(targetDb, targetDb.studyPlanLogs, plan.studyPlanLogsToPut, step);
    await putInBatches(targetDb, targetDb.studyStopwatchLogs, plan.studyStopwatchLogsToPut, step);
    await putInBatches(targetDb, targetDb.dailyActivity, plan.dailyActivityToPut, step);
  }

  if (plan.nextSettings) {
    await targetDb.kv.put({ key: 'settings', value: plan.nextSettings });
  }
  if (plan.nextCustomTopics) {
    await targetDb.kv.put({ key: 'customTopics', value: plan.nextCustomTopics });
  }
  if (plan.nextStreakState) {
    await targetDb.kv.put({ key: STREAK_STATE_KV_KEY, value: plan.nextStreakState });
  }

  const counts: Record<string, number> = {
    questions: plan.questionsToPut.length,
    denemeler: plan.denemelerToPut.length,
    reviewLogs: plan.reviewLogsToPut.length,
    errorLog: plan.errorLogToPut.length,
    books: plan.booksToPut.length,
    scanDocs: plan.scanDocsToPut.length,
    sessions: plan.sessionsToPut.length,
    aiCache: plan.aiCacheToPut.length,
    miniExams: plan.miniExamsToPut.length,
    topicProgress: plan.topicProgressToPut.length,
    studyPlans: plan.studyPlansToPut.length,
    studyPlanLogs: plan.studyPlanLogsToPut.length,
    studyStopwatchLogs: plan.studyStopwatchLogsToPut.length,
    dailyActivity: plan.dailyActivityToPut.length,
    blobs: blobRecords.length,
  };

  if (shouldEmit) {
    emit('archive:imported', { mode: 'merge', counts });
  }

  return {
    mode: 'merge',
    counts,
    changedTotal: plan.estimate.totalChanges,
    blobsAdded: blobRecords.length,
    blobsDeduped: plan.estimate.blobsDeduped,
  };
}

export async function importArchive(
  input: Blob | Uint8Array | ArrayBuffer,
  mode: 'merge' | 'replace',
  opts?: {
    targetDb?: QuestmarkDB;
    onProgress?: (p: ArchiveProgress) => void;
    emitEvent?: boolean;
  },
): Promise<ImportResult> {
  const parsed = await inspectArchive(input, opts);
  return applyArchiveImport(parsed, mode, opts);
}
