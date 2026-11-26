import Dexie, { type EntityTable } from 'dexie';
import type {
  AiHintPack,
  Book,
  Deneme,
  ErrorLogEntry,
  KvEntry,
  Question,
  ReviewLog,
  ScanDoc,
  Session,
  StoredBlob,
} from '../types';

export const SCHEMA_VERSION = 1;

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
  kv!: EntityTable<KvEntry, 'key'>;

  constructor(name = 'questmark-db') {
    super(name);
    this.version(SCHEMA_VERSION).stores({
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
