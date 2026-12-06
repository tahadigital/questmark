import { newId } from '../core/ids';
import { DEFAULT_SETTINGS } from '../core/settings';
import { normalizeStreakState } from '../core/streak';
import type {
  AiHintPack,
  Book,
  DailyActivityRecord,
  Deneme,
  ErrorLogEntry,
  MiniExamRecord,
  QmarkManifest,
  Question,
  ReviewLog,
  ScanDoc,
  Session,
  Settings,
  StreakState,
  StudyPlanBlock,
  StudyPlanLog,
  StudyStopwatchLog,
  Topic,
  TopicProgressRecord,
} from '../core/types';
import type {
  ArchiveBlobMeta,
  ArchiveDataBundle,
  LocalSnapshot,
  MergeEstimate,
  MergePlan,
} from './types';

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== 'object') {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return `[${val.map(canonicalJson).join(',')}]`;
  }
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

function deepEqual(a: unknown, b: unknown): boolean {
  return canonicalJson(a) === canonicalJson(b);
}

interface LwwEntity {
  id: string;
  updatedAt: number;
  deletedAt: number | null;
}

/**
 * Last-writer-wins comparison for mutable entities with `updatedAt` + `deletedAt` tombstone.
 * Returns 'remote' if remote should overwrite local, 'local' if local stays.
 */
export function resolveLww<T extends LwwEntity>(local: T, remote: T): 'local' | 'remote' {
  if (remote.updatedAt > local.updatedAt) {
    return 'remote';
  }
  if (local.updatedAt > remote.updatedAt) {
    return 'local';
  }
  // Exact timestamp tie: tombstone wins over live record for determinism
  if (remote.deletedAt !== null && local.deletedAt === null) {
    return 'remote';
  }
  if (local.deletedAt !== null && remote.deletedAt === null) {
    return 'local';
  }
  // Same timestamp and same tombstone status: keep local (idempotent)
  return 'local';
}

export function remapBlobId(id: string, remap: Map<string, string>): string {
  return remap.get(id) ?? id;
}

export function remapNullableBlobId(id: string | null, remap: Map<string, string>): string | null {
  if (!id) return null;
  return remap.get(id) ?? id;
}

export function remapQuestionBlobs(q: Question, remap: Map<string, string>): Question {
  if (remap.size === 0) return q;
  return {
    ...q,
    imageIds: q.imageIds.map((id) => remapBlobId(id, remap)),
    solutionImageIds: q.solutionImageIds.map((id) => remapBlobId(id, remap)),
    audioNoteId: remapNullableBlobId(q.audioNoteId, remap),
  };
}

export function remapBookBlobs(b: Book, remap: Map<string, string>): Book {
  if (remap.size === 0) return b;
  return {
    ...b,
    pdfBlobId: remapNullableBlobId(b.pdfBlobId, remap),
  };
}

export function remapScanDocBlobs(doc: ScanDoc, remap: Map<string, string>): ScanDoc {
  if (remap.size === 0) return doc;
  return {
    ...doc,
    pages: doc.pages.map((p) => ({
      ...p,
      rawBlobId: remapBlobId(p.rawBlobId, remap),
      outBlobId: remapNullableBlobId(p.outBlobId, remap),
    })),
  };
}

/**
 * Merge settings according to §10.2:
 * Keep local settings, except adopt remote examDate and scheduler parameters
 * only when local values are still at DEFAULT_SETTINGS.
 */
export function mergeSettingsValues(
  local: Settings,
  remote: Partial<Settings> | null,
  includesApiKeys: boolean,
): Settings | null {
  if (!remote) return null;

  let changed = false;
  const next: Settings = structuredClone(local);

  if (
    typeof remote.examDate === 'string' &&
    remote.examDate.length > 0 &&
    local.examDate === DEFAULT_SETTINGS.examDate &&
    remote.examDate !== local.examDate
  ) {
    next.examDate = remote.examDate;
    changed = true;
  }

  const schedulerNumberKeys = [
    'dailyGoal',
    'desiredRetention',
    'dailyNewLimit',
    'blindSpotRatio',
    'blindSpotMinGapDays',
    'targetTytNet',
    'targetAytNet',
    'dailyStudyMinutes',
  ] as const;

  for (const key of schedulerNumberKeys) {
    const remoteVal = remote[key];
    const defaultVal = DEFAULT_SETTINGS[key];
    const localVal = local[key] ?? defaultVal;
    if (
      typeof remoteVal === 'number' &&
      Number.isFinite(remoteVal) &&
      localVal === defaultVal &&
      remoteVal !== localVal
    ) {
      next[key] = remoteVal;
      changed = true;
    }
  }

  // Adopt v4 curriculum / YKS profile preferences if local is still at default
  if (
    remote.yksYear !== undefined &&
    (local.yksYear ?? DEFAULT_SETTINGS.yksYear) === DEFAULT_SETTINGS.yksYear &&
    remote.yksYear !== (local.yksYear ?? DEFAULT_SETTINGS.yksYear)
  ) {
    next.yksYear = remote.yksYear;
    changed = true;
  }
  if (
    remote.yksField !== undefined &&
    (local.yksField ?? DEFAULT_SETTINGS.yksField) === DEFAULT_SETTINGS.yksField &&
    remote.yksField !== (local.yksField ?? DEFAULT_SETTINGS.yksField)
  ) {
    next.yksField = remote.yksField;
    changed = true;
  }
  if (
    remote.gradeLevel !== undefined &&
    (local.gradeLevel ?? DEFAULT_SETTINGS.gradeLevel) === DEFAULT_SETTINGS.gradeLevel &&
    remote.gradeLevel !== (local.gradeLevel ?? DEFAULT_SETTINGS.gradeLevel)
  ) {
    next.gradeLevel = remote.gradeLevel;
    changed = true;
  }
  if (
    remote.curriculumOverride !== undefined &&
    (local.curriculumOverride ?? DEFAULT_SETTINGS.curriculumOverride) ===
      DEFAULT_SETTINGS.curriculumOverride &&
    remote.curriculumOverride !== (local.curriculumOverride ?? DEFAULT_SETTINGS.curriculumOverride)
  ) {
    next.curriculumOverride = remote.curriculumOverride;
    changed = true;
  }

  if (includesApiKeys && remote.ai?.providers) {
    const providerKeys = ['gemini', 'openai', 'anthropic', 'openrouter', 'custom'] as const;
    for (const pk of providerKeys) {
      const rProv = remote.ai.providers[pk];
      if (!rProv) continue;
      if (!local.ai.providers[pk].apiKey && rProv.apiKey) {
        next.ai.providers[pk] = {
          ...next.ai.providers[pk],
          apiKey: rProv.apiKey,
          model: rProv.model || next.ai.providers[pk].model,
          baseUrl: rProv.baseUrl ?? next.ai.providers[pk].baseUrl,
          enabled: rProv.enabled ?? next.ai.providers[pk].enabled,
        };
        changed = true;
      }
    }
  }

  return changed ? next : null;
}

/**
 * Pure merge planner for `.qmark` archives.
 * Computes exact records to insert/update, blob SHA-256 deduplication & ID remapping,
 * and conflict statistics without mutating IndexedDB.
 */
export function computeMergePlan(
  local: LocalSnapshot,
  remoteData: ArchiveDataBundle,
  manifest: Pick<QmarkManifest, 'blobs' | 'includes'>,
  allocateId: () => string = newId,
): MergePlan {
  // 1. Blob deduplication by sha256 + ID remapping
  const localBlobBySha = new Map<string, string>(); // sha256 -> localId
  const usedBlobIds = new Set<string>();
  for (const b of local.blobs) {
    usedBlobIds.add(b.id);
    if (!localBlobBySha.has(b.sha256)) {
      localBlobBySha.set(b.sha256, b.id);
    }
  }

  const blobIdRemap = new Map<string, string>();
  const blobsToInsert: { id: string; meta: ArchiveBlobMeta }[] = [];
  const plannedBySha = new Map<string, string>(); // sha256 -> targetId (for dedupe within archive too)
  let blobsDeduped = 0;

  for (const meta of manifest.blobs) {
    const existingLocalId = localBlobBySha.get(meta.sha256);
    if (existingLocalId) {
      if (meta.id !== existingLocalId) {
        blobIdRemap.set(meta.id, existingLocalId);
      }
      blobsDeduped += 1;
      continue;
    }

    const alreadyPlannedId = plannedBySha.get(meta.sha256);
    if (alreadyPlannedId) {
      if (meta.id !== alreadyPlannedId) {
        blobIdRemap.set(meta.id, alreadyPlannedId);
      }
      blobsDeduped += 1;
      continue;
    }

    let targetId = meta.id;
    if (usedBlobIds.has(targetId)) {
      targetId = allocateId();
      blobIdRemap.set(meta.id, targetId);
    }
    usedBlobIds.add(targetId);
    plannedBySha.set(meta.sha256, targetId);
    blobsToInsert.push({ id: targetId, meta });
  }

  // 2. Questions (LWW by updatedAt; tombstones win if newer; remap blob IDs)
  const localQuestions = new Map<string, Question>(local.questions.map((q) => [q.id, q]));
  const questionsToPut: Question[] = [];
  let questionsAdded = 0;
  let questionsUpdated = 0;
  let questionsKeptLocal = 0;

  for (const rawRemote of remoteData.questions) {
    const remote = remapQuestionBlobs(rawRemote, blobIdRemap);
    const existing = localQuestions.get(remote.id);
    if (!existing) {
      questionsToPut.push(remote);
      questionsAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) {
      continue;
    }
    const winner = resolveLww(existing, remote);
    if (winner === 'remote') {
      questionsToPut.push(remote);
      questionsUpdated += 1;
    } else {
      questionsKeptLocal += 1;
    }
  }

  // 3. Denemeler (LWW by updatedAt)
  const localDenemeler = new Map<string, Deneme>(local.denemeler.map((d) => [d.id, d]));
  const denemelerToPut: Deneme[] = [];
  let denemelerAdded = 0;
  let denemelerUpdated = 0;

  for (const remote of remoteData.denemeler) {
    const existing = localDenemeler.get(remote.id);
    if (!existing) {
      denemelerToPut.push(remote);
      denemelerAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) continue;
    if (resolveLww(existing, remote) === 'remote') {
      denemelerToPut.push(remote);
      denemelerUpdated += 1;
    }
  }

  // 4. Books (LWW by updatedAt + pdfBlobId remap)
  const localBooks = new Map<string, Book>(local.books.map((b) => [b.id, b]));
  const booksToPut: Book[] = [];
  let booksAdded = 0;
  let booksUpdated = 0;

  for (const rawRemote of remoteData.books) {
    const remote = remapBookBlobs(rawRemote, blobIdRemap);
    const existing = localBooks.get(remote.id);
    if (!existing) {
      booksToPut.push(remote);
      booksAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) continue;
    if (resolveLww(existing, remote) === 'remote') {
      booksToPut.push(remote);
      booksUpdated += 1;
    }
  }

  // 5. ScanDocs (LWW by updatedAt + page blob IDs remap)
  const localScanDocs = new Map<string, ScanDoc>(local.scanDocs.map((s) => [s.id, s]));
  const scanDocsToPut: ScanDoc[] = [];
  let scanDocsAdded = 0;
  let scanDocsUpdated = 0;

  for (const rawRemote of remoteData.scanDocs) {
    const remote = remapScanDocBlobs(rawRemote, blobIdRemap);
    const existing = localScanDocs.get(remote.id);
    if (!existing) {
      scanDocsToPut.push(remote);
      scanDocsAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) continue;
    if (resolveLww(existing, remote) === 'remote') {
      scanDocsToPut.push(remote);
      scanDocsUpdated += 1;
    }
  }

  // 6. Immutable logs: reviewLogs (union by id)
  const localReviewIds = new Set(local.reviewLogs.map((r) => r.id));
  const reviewLogsToPut: ReviewLog[] = [];
  for (const r of remoteData.reviewLogs) {
    if (!localReviewIds.has(r.id)) {
      reviewLogsToPut.push(r);
      localReviewIds.add(r.id);
    }
  }

  // 7. errorLog (union by id; propagate tombstone if deleted remotely)
  const localErrors = new Map<string, ErrorLogEntry>(local.errorLog.map((e) => [e.id, e]));
  const errorLogToPut: ErrorLogEntry[] = [];
  for (const e of remoteData.errorLog) {
    const existing = localErrors.get(e.id);
    if (!existing) {
      errorLogToPut.push(e);
      localErrors.set(e.id, e);
    } else if (existing.deletedAt === null && e.deletedAt !== null) {
      errorLogToPut.push(e);
    }
  }

  // 8. sessions (union by id; prefer ended session over unfinished)
  const localSessions = new Map<string, Session>(local.sessions.map((s) => [s.id, s]));
  const sessionsToPut: Session[] = [];
  for (const s of remoteData.sessions) {
    const existing = localSessions.get(s.id);
    if (!existing) {
      sessionsToPut.push(s);
      localSessions.set(s.id, s);
    } else if (existing.endedAt === null && s.endedAt !== null) {
      sessionsToPut.push(s);
    }
  }

  // 9. aiCache (union by id, newer createdAt wins)
  const localAi = new Map<string, AiHintPack>(local.aiCache.map((a) => [a.id, a]));
  const aiCacheToPut: AiHintPack[] = [];
  for (const a of remoteData.aiCache) {
    const existing = localAi.get(a.id);
    if (!existing || a.createdAt > existing.createdAt) {
      aiCacheToPut.push(a);
      localAi.set(a.id, a);
    }
  }

  // 10. MiniExams (v2.0: LWW by updatedAt + deletedAt tombstones)
  const localMiniExams = new Map<string, MiniExamRecord>(
    (local.miniExams ?? []).map((m) => [m.id, m]),
  );
  const miniExamsToPut: MiniExamRecord[] = [];
  let miniExamsAdded = 0;
  let miniExamsUpdated = 0;

  for (const remote of remoteData.miniExams ?? []) {
    const existing = localMiniExams.get(remote.id);
    if (!existing) {
      miniExamsToPut.push(remote);
      miniExamsAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) continue;
    if (resolveLww(existing, remote) === 'remote') {
      miniExamsToPut.push(remote);
      miniExamsUpdated += 1;
    }
  }

  // 10b. TopicProgress (v4.0: LWW by updatedAt)
  const localTopicProgress = new Map<string, TopicProgressRecord>(
    (local.topicProgress ?? []).map((t) => [t.id, t]),
  );
  const topicProgressToPut: TopicProgressRecord[] = [];
  let topicProgressAdded = 0;
  let topicProgressUpdated = 0;

  for (const remote of remoteData.topicProgress ?? []) {
    const existing = localTopicProgress.get(remote.id);
    if (!existing) {
      topicProgressToPut.push(remote);
      topicProgressAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) continue;
    if (remote.updatedAt > existing.updatedAt) {
      topicProgressToPut.push(remote);
      topicProgressUpdated += 1;
    }
  }

  // 10c. StudyPlans (v4.0: LWW by updatedAt + deletedAt tombstones)
  const localStudyPlans = new Map<string, StudyPlanBlock>(
    (local.studyPlans ?? []).map((p) => [p.id, p]),
  );
  const studyPlansToPut: StudyPlanBlock[] = [];
  let studyPlansAdded = 0;
  let studyPlansUpdated = 0;

  for (const remote of remoteData.studyPlans ?? []) {
    const existing = localStudyPlans.get(remote.id);
    if (!existing) {
      studyPlansToPut.push(remote);
      studyPlansAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) continue;
    if (resolveLww(existing, remote) === 'remote') {
      studyPlansToPut.push(remote);
      studyPlansUpdated += 1;
    }
  }

  // 10d. StudyPlanLogs (v4.0: newer completedAt wins)
  const localStudyPlanLogs = new Map<string, StudyPlanLog>(
    (local.studyPlanLogs ?? []).map((l) => [l.id, l]),
  );
  const studyPlanLogsToPut: StudyPlanLog[] = [];
  let studyPlanLogsAdded = 0;
  let studyPlanLogsUpdated = 0;

  for (const remote of remoteData.studyPlanLogs ?? []) {
    const existing = localStudyPlanLogs.get(remote.id);
    if (!existing) {
      studyPlanLogsToPut.push(remote);
      studyPlanLogsAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) continue;
    if (remote.completedAt > existing.completedAt) {
      studyPlanLogsToPut.push(remote);
      studyPlanLogsUpdated += 1;
    }
  }

  // 10e. StudyStopwatchLogs (v4.0: immutable union by id)
  const localStopwatchIds = new Set((local.studyStopwatchLogs ?? []).map((s) => s.id));
  const studyStopwatchLogsToPut: StudyStopwatchLog[] = [];
  for (const remote of remoteData.studyStopwatchLogs ?? []) {
    if (!localStopwatchIds.has(remote.id)) {
      studyStopwatchLogsToPut.push(remote);
      localStopwatchIds.add(remote.id);
    }
  }

  // 10f. DailyActivity (v4.0: non-destructive day union)
  const localDaily = new Map<string, DailyActivityRecord>(
    (local.dailyActivity ?? []).map((d) => [d.date, d]),
  );
  const dailyActivityToPut: DailyActivityRecord[] = [];
  let dailyActivityAdded = 0;
  let dailyActivityUpdated = 0;

  for (const remote of remoteData.dailyActivity ?? []) {
    const existing = localDaily.get(remote.date);
    if (!existing) {
      dailyActivityToPut.push(remote);
      localDaily.set(remote.date, remote);
      dailyActivityAdded += 1;
      continue;
    }
    if (deepEqual(existing, remote)) continue;
    const activities = [...existing.activities];
    for (const kind of remote.activities) {
      if (!activities.includes(kind)) activities.push(kind);
    }
    const mergedDay: DailyActivityRecord = {
      date: existing.date,
      activities,
      count: Math.max(existing.count, remote.count),
      totalStudySec: Math.max(existing.totalStudySec, remote.totalStudySec),
      ...(existing.shieldUsed || remote.shieldUsed ? { shieldUsed: true } : {}),
      firstActivityAt: Math.min(existing.firstActivityAt, remote.firstActivityAt),
      updatedAt: Math.max(existing.updatedAt, remote.updatedAt),
    };
    if (!deepEqual(mergedDay, existing)) {
      dailyActivityToPut.push(mergedDay);
      localDaily.set(mergedDay.date, mergedDay);
      dailyActivityUpdated += 1;
    }
  }

  // 10g. StreakState (v4.0: monotonic merge, strictly idempotent)
  let nextStreakState: StreakState | null = null;
  if (remoteData.streakState) {
    const remoteStreak = normalizeStreakState(remoteData.streakState);
    if (!local.streakState) {
      nextStreakState = remoteStreak;
    } else {
      const localStreak = normalizeStreakState(local.streakState);
      const localDate = localStreak.lastActiveDate ?? '';
      const remoteDate = remoteStreak.lastActiveDate ?? '';
      const remoteMoreRecent =
        remoteDate > localDate ||
        (remoteDate === localDate && remoteStreak.currentStreak > localStreak.currentStreak);
      const primary = remoteMoreRecent ? remoteStreak : localStreak;
      const mergedStreak: StreakState = {
        currentStreak: primary.currentStreak,
        longestStreak: Math.max(localStreak.longestStreak, remoteStreak.longestStreak),
        lastActiveDate: primary.lastActiveDate,
        lastCelebratedDate: primary.lastCelebratedDate,
        unlockedMilestones: Array.from(
          new Set([...localStreak.unlockedMilestones, ...remoteStreak.unlockedMilestones]),
        ).sort((a, b) => a - b),
        shieldWeekKey: primary.shieldWeekKey,
        shieldUsedThisWeek:
          localStreak.shieldWeekKey === remoteStreak.shieldWeekKey
            ? localStreak.shieldUsedThisWeek || remoteStreak.shieldUsedThisWeek
            : primary.shieldUsedThisWeek,
        shieldUsedDates: Array.from(
          new Set([...localStreak.shieldUsedDates, ...remoteStreak.shieldUsedDates]),
        ).sort(),
        totalActiveDays: Math.max(localStreak.totalActiveDays, remoteStreak.totalActiveDays),
      };
      if (!deepEqual(mergedStreak, localStreak)) {
        nextStreakState = mergedStreak;
      }
    }
  }

  // 11. Settings & customTopics
  const nextSettings = mergeSettingsValues(local.settings, remoteData.settings, manifest.includes.apiKeys);

  let nextCustomTopics: Topic[] | null = null;
  if (remoteData.customTopics && remoteData.customTopics.length > 0) {
    const byId = new Map<string, Topic>(local.customTopics.map((t) => [t.id, t]));
    let addedTopic = false;
    for (const t of remoteData.customTopics) {
      if (!byId.has(t.id)) {
        byId.set(t.id, t);
        addedTopic = true;
      }
    }
    if (addedTopic) {
      nextCustomTopics = Array.from(byId.values());
    }
  }

  const totalChanges =
    questionsToPut.length +
    denemelerToPut.length +
    reviewLogsToPut.length +
    errorLogToPut.length +
    booksToPut.length +
    scanDocsToPut.length +
    sessionsToPut.length +
    aiCacheToPut.length +
    miniExamsToPut.length +
    topicProgressToPut.length +
    studyPlansToPut.length +
    studyPlanLogsToPut.length +
    studyStopwatchLogsToPut.length +
    dailyActivityToPut.length +
    blobsToInsert.length +
    (nextSettings ? 1 : 0) +
    (nextCustomTopics ? 1 : 0) +
    (nextStreakState ? 1 : 0);

  const estimate: MergeEstimate = {
    questionsAdded,
    questionsUpdated,
    questionsKeptLocal,
    denemelerAdded,
    denemelerUpdated,
    reviewLogsAdded: reviewLogsToPut.length,
    errorLogAdded: errorLogToPut.length,
    booksAdded,
    booksUpdated,
    scanDocsAdded,
    scanDocsUpdated,
    sessionsAdded: sessionsToPut.length,
    aiCacheAdded: aiCacheToPut.length,
    miniExamsAdded,
    miniExamsUpdated,
    topicProgressAdded,
    topicProgressUpdated,
    studyPlansAdded,
    studyPlansUpdated,
    studyPlanLogsAdded,
    studyPlanLogsUpdated,
    studyStopwatchLogsAdded: studyStopwatchLogsToPut.length,
    dailyActivityAdded,
    dailyActivityUpdated,
    streakStateUpdated: nextStreakState !== null,
    blobsAdded: blobsToInsert.length,
    blobsDeduped,
    totalChanges,
  };

  return {
    questionsToPut,
    denemelerToPut,
    reviewLogsToPut,
    errorLogToPut,
    booksToPut,
    scanDocsToPut,
    sessionsToPut,
    aiCacheToPut,
    miniExamsToPut,
    topicProgressToPut,
    studyPlansToPut,
    studyPlanLogsToPut,
    studyStopwatchLogsToPut,
    dailyActivityToPut,
    blobsToInsert,
    blobIdRemap,
    nextSettings,
    nextCustomTopics,
    nextStreakState,
    estimate,
  };
}
