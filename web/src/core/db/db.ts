import Dexie, { type EntityTable } from 'dexie';
import type {
  AiHintPack,
  Book,
  DailyActivityRecord,
  Deneme,
  ErrorLogEntry,
  FocusSessionRecord,
  GameScoreRecord,
  KvEntry,
  MiniExamRecord,
  Question,
  ReviewLog,
  ScanDoc,
  Session,
  StoredBlob,
  StudyPlanBlock,
  StudyPlanLog,
  StudyStopwatchLog,
  TopicProgressRecord,
} from '../types';

export const SCHEMA_VERSION = 4;

export class QuestmarkDB extends Dexie {
  questions!: EntityTable<Question, 'id'>;
  reviewLogs!: EntityTable<ReviewLog, 'id'>;
  denemeler!: EntityTable<Deneme, 'id'>;
  blobs!: EntityTable<StoredBlob, 'id'>;
  scanDocs!: EntityTable<ScanDoc, 'id'>;
  books!: EntityTable<Book, 'id'>;
  errorLog!: EntityTable<ErrorLogEntry, 'id'>;
  aiCache!: EntityTable<AiHintPack, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  miniExams!: EntityTable<MiniExamRecord, 'id'>;
  gameScores!: EntityTable<GameScoreRecord, 'id'>;
  focusSessions!: EntityTable<FocusSessionRecord, 'id'>;
  dailyActivity!: EntityTable<DailyActivityRecord, 'date'>;
  topicProgress!: EntityTable<TopicProgressRecord, 'id'>;
  studyPlans!: EntityTable<StudyPlanBlock, 'id'>;
  studyPlanLogs!: EntityTable<StudyPlanLog, 'id'>;
  studyStopwatchLogs!: EntityTable<StudyStopwatchLog, 'id'>;
  kv!: EntityTable<KvEntry, 'key'>;

  constructor(name = 'questmark-db') {
    super(name);
    // v1.0 schema — kept intact so Dexie upgrades v1 databases seamlessly without data loss
    this.version(1).stores({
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

    // v2.0 schema — adds `miniExams` table while preserving all v1 stores & rows untouched
    this.version(2).stores({
      miniExams: 'id, examType, createdAt, updatedAt, deletedAt',
    });

    // v3.0 schema — adds `gameScores` & `focusSessions` tables cleanly on top of v1 & v2
    this.version(3).stores({
      gameScores: 'id, mode, createdAt',
      focusSessions: 'id, preset, completedAt',
    });

    // v4.0 schema — adds streak activity, topic progress, study planner, and stopwatch logs
    this.version(4).stores({
      dailyActivity: 'date, updatedAt',
      topicProgress: 'id, system, subjectId, topicId, status, updatedAt',
      studyPlans: 'id, dayOfWeek, subjectId, active, updatedAt, deletedAt',
      studyPlanLogs: 'id, date, blockId, status, completedAt',
      studyStopwatchLogs: 'id, date, subjectId, startedAt, endedAt',
    });
  }
}

export const db = new QuestmarkDB();

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      const already = await navigator.storage.persisted?.();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore storage persistence errors on restricted contexts
  }
  return false;
}
