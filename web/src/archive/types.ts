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
  StoredBlob,
  StreakState,
  StudyPlanBlock,
  StudyPlanLog,
  StudyStopwatchLog,
  Topic,
  TopicProgressRecord,
} from '../core/types';

export const ARCHIVE_MIME = 'application/vnd.questmark+zip';
export const ARCHIVE_EXTENSION = '.qmark';
export const SUPPORTED_FORMAT_VERSION = 1;
export const APP_VERSION = '4.0.0';

export type ExportPreset = 'full' | 'questions_only' | 'compact';

export interface ExportOptions {
  preset: ExportPreset;
  includeApiKeys: boolean;
}

export interface ArchiveProgress {
  phase: 'collect' | 'compress' | 'extract' | 'validate' | 'write';
  done: number;
  total: number;
  label?: string;
}

export type ArchiveErrorCode =
  | 'INVALID_ARCHIVE'
  | 'UNSUPPORTED_FORMAT'
  | 'UNSUPPORTED_SCHEMA'
  | 'CHECKSUM_MISMATCH'
  | 'CORRUPT_BLOB';

export class ArchiveError extends Error {
  readonly code: ArchiveErrorCode;

  constructor(code: ArchiveErrorCode, message: string) {
    super(message);
    this.name = 'ArchiveError';
    this.code = code;
  }
}

export interface ArchiveDataBundle {
  questions: Question[];
  denemeler: Deneme[];
  reviewLogs: ReviewLog[];
  errorLog: ErrorLogEntry[];
  books: Book[];
  scanDocs: ScanDoc[];
  sessions: Session[];
  aiCache: AiHintPack[];
  miniExams?: MiniExamRecord[];
  topicProgress?: TopicProgressRecord[];
  studyPlans?: StudyPlanBlock[];
  studyPlanLogs?: StudyPlanLog[];
  studyStopwatchLogs?: StudyStopwatchLog[];
  dailyActivity?: DailyActivityRecord[];
  streakState?: StreakState | null;
  settings: Partial<Settings> | null;
  customTopics?: Topic[];
}

export type ArchiveBlobMeta = QmarkManifest['blobs'][number];

export interface ParsedArchive {
  manifest: QmarkManifest;
  data: ArchiveDataBundle;
  blobBytes: Map<string, Uint8Array>; // keyed by manifest blob.sha256
  totalArchiveBytes: number;
  preview: ArchivePreview;
}

export interface MergeEstimate {
  questionsAdded: number;
  questionsUpdated: number;
  questionsKeptLocal: number;
  denemelerAdded: number;
  denemelerUpdated: number;
  reviewLogsAdded: number;
  errorLogAdded: number;
  booksAdded: number;
  booksUpdated: number;
  scanDocsAdded: number;
  scanDocsUpdated: number;
  sessionsAdded: number;
  aiCacheAdded: number;
  miniExamsAdded: number;
  miniExamsUpdated: number;
  topicProgressAdded?: number;
  topicProgressUpdated?: number;
  studyPlansAdded?: number;
  studyPlansUpdated?: number;
  studyPlanLogsAdded?: number;
  studyPlanLogsUpdated?: number;
  studyStopwatchLogsAdded?: number;
  dailyActivityAdded?: number;
  dailyActivityUpdated?: number;
  streakStateUpdated?: boolean;
  blobsAdded: number;
  blobsDeduped: number;
  totalChanges: number;
}

export interface ArchivePreview {
  deviceName: string;
  deviceId: string;
  platform: QmarkManifest['platform'];
  createdAt: string;
  appVersion: string;
  schemaVersion: number;
  counts: QmarkManifest['counts'];
  includes: QmarkManifest['includes'];
  totalArchiveBytes: number;
  mergeEstimate: MergeEstimate;
}

export interface LocalSnapshot {
  questions: Question[];
  denemeler: Deneme[];
  reviewLogs: ReviewLog[];
  errorLog: ErrorLogEntry[];
  books: Book[];
  scanDocs: ScanDoc[];
  sessions: Session[];
  aiCache: AiHintPack[];
  miniExams?: MiniExamRecord[];
  topicProgress?: TopicProgressRecord[];
  studyPlans?: StudyPlanBlock[];
  studyPlanLogs?: StudyPlanLog[];
  studyStopwatchLogs?: StudyStopwatchLog[];
  dailyActivity?: DailyActivityRecord[];
  streakState?: StreakState | null;
  blobs: Pick<StoredBlob, 'id' | 'sha256' | 'kind' | 'mime' | 'width' | 'height' | 'size' | 'createdAt'>[];
  settings: Settings;
  customTopics: Topic[];
}

export interface MergePlan {
  questionsToPut: Question[];
  denemelerToPut: Deneme[];
  reviewLogsToPut: ReviewLog[];
  errorLogToPut: ErrorLogEntry[];
  booksToPut: Book[];
  scanDocsToPut: ScanDoc[];
  sessionsToPut: Session[];
  aiCacheToPut: AiHintPack[];
  miniExamsToPut: MiniExamRecord[];
  topicProgressToPut: TopicProgressRecord[];
  studyPlansToPut: StudyPlanBlock[];
  studyPlanLogsToPut: StudyPlanLog[];
  studyStopwatchLogsToPut: StudyStopwatchLog[];
  dailyActivityToPut: DailyActivityRecord[];
  blobsToInsert: {
    id: string;
    meta: ArchiveBlobMeta;
  }[];
  blobIdRemap: Map<string, string>; // remoteBlobId -> targetLocalBlobId
  nextSettings: Settings | null;
  nextCustomTopics: Topic[] | null;
  nextStreakState: StreakState | null;
  estimate: MergeEstimate;
}

export interface ImportResult {
  mode: 'merge' | 'replace';
  counts: Record<string, number>;
  changedTotal: number;
  blobsAdded: number;
  blobsDeduped: number;
}
