import Dexie from 'dexie';
import { emit } from '../events';
import { newId } from '../ids';
import { toLocalDayKey } from '../time';
import type {
  AiHintPack,
  Book,
  BookConfig,
  CurriculumSystem,
  DailyActivityRecord,
  DeckFilter,
  DeckOptions,
  Deneme,
  ErrorLogEntry,
  Exam,
  FocusSessionRecord,
  GameMode,
  GameScoreRecord,
  Mastery,
  MiniExamRecord,
  NewFocusSessionInput,
  NewGameScoreInput,
  NewMiniExamInput,
  NewQuestionInput,
  NewStudyPlanBlockInput,
  NewStudyStopwatchLogInput,
  Question,
  ReviewLog,
  ScanDoc,
  ScanPage,
  Session,
  SessionStats,
  SrsState,
  StreakActivityKind,
  StudyPlanBlock,
  StudyPlanLog,
  StudyStopwatchLog,
  TopicProgressRecord,
  TopicStatus,
} from '../types';
import { db } from './db';
import { queryQuestions } from './query';

export type {
  NewFocusSessionInput,
  NewGameScoreInput,
  NewMiniExamInput,
  NewQuestionInput,
  NewStudyPlanBlockInput,
  NewStudyStopwatchLogInput,
};

/**
 * Standard ÖSYM net calculation (4 yanlış 1 doğruyu götürür), rounded to 2 decimal places.
 */
export function computeOsymNet(correctCount: number, wrongCount: number): number {
  return Math.round((correctCount - wrongCount / 4) * 100) / 100;
}

export function newSrs(now: number = Date.now()): SrsState {
  return {
    due: now,
    stability: 0,
    difficulty: 5,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    state: 0,
    lastReview: null,
  };
}

export function emptyMastery(): Mastery {
  return {
    lastUnderstanding: null,
    lastOutcome: null,
    tamStreak: 0,
    lastTamAt: null,
    blindSpotDueAt: null,
    blindSpotChecks: 0,
    blindSpotCatches: 0,
    avgDurationMs: null,
  };
}

export const Questions = {
  async create(input: NewQuestionInput): Promise<Question> {
    const now = Date.now();
    const record: Question = {
      id: newId(),
      createdAt: now,
      updatedAt: now,
      deletedAt: input.deletedAt ?? null,
      exam: input.exam,
      subjectId: input.subjectId,
      topicId: input.topicId ?? null,
      intent: input.intent,
      denemeId: input.denemeId ?? null,
      questionNo: input.questionNo ?? null,
      source: input.source ?? null,
      imageIds: [...input.imageIds],
      solutionImageIds: input.solutionImageIds ? [...input.solutionImageIds] : [],
      audioNoteId: input.audioNoteId ?? null,
      correctAnswer: input.correctAnswer ?? null,
      userAnswer: input.userAnswer ?? null,
      note: input.note ?? '',
      aiNote: input.aiNote ?? '',
      ...(input.goldenRule !== undefined ? { goldenRule: input.goldenRule } : {}),
      tags: input.tags ? [...input.tags] : [],
      errorTypes: input.errorTypes ? [...input.errorTypes] : [],
      difficulty: input.difficulty ?? null,
      bookmarked: input.bookmarked ?? 0,
      stuckCount: input.stuckCount ?? 0,
      favorite: input.favorite ?? 0,
      archived: input.archived ?? 0,
      srs: newSrs(now),
      mastery: emptyMastery(),
    };
    await db.questions.put(record);
    emit('question:saved', { id: record.id, isNew: true });
    return record;
  },

  async update(id: string, patch: Partial<Question>): Promise<void> {
    const updatedAt = Date.now();
    const count = await db.questions.update(id, { ...patch, updatedAt });
    if (count > 0) {
      emit('question:saved', { id, isNew: false });
    }
  },

  async softDelete(id: string): Promise<void> {
    const now = Date.now();
    await db.questions.update(id, { deletedAt: now, updatedAt: now });
  },

  async get(id: string): Promise<Question | undefined> {
    return db.questions.get(id);
  },

  async query(filter: DeckFilter): Promise<Question[]> {
    return queryQuestions(filter);
  },

  async listAll(includeArchived = false): Promise<Question[]> {
    const all = await db.questions.toArray();
    return all.filter((q) => q.deletedAt === null && (includeArchived || q.archived === 0));
  },
};

export interface NewDenemeInput {
  name: string;
  publisher?: string | null;
  date: string;
  exam: Exam;
  nets?: Record<string, { d: number; y: number; b: number }> | null;
  note?: string;
}

export const Denemeler = {
  async create(input: NewDenemeInput): Promise<Deneme> {
    const now = Date.now();
    const record: Deneme = {
      id: newId(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      name: input.name.trim(),
      publisher: input.publisher ?? null,
      date: input.date,
      exam: input.exam,
      nets: input.nets ?? null,
      note: input.note ?? '',
    };
    await db.denemeler.put(record);
    return record;
  },

  async update(id: string, patch: Partial<Deneme>): Promise<void> {
    await db.denemeler.update(id, { ...patch, updatedAt: Date.now() });
  },

  async softDelete(id: string): Promise<void> {
    const now = Date.now();
    await db.denemeler.update(id, { deletedAt: now, updatedAt: now });
  },

  async list(): Promise<Deneme[]> {
    const all = await db.denemeler.toArray();
    return all
      .filter((d) => d.deletedAt === null)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  },

  async get(id: string): Promise<Deneme | undefined> {
    return db.denemeler.get(id);
  },
};

export type NextQuestionReviewPatch = Pick<
  Question,
  'srs' | 'mastery' | 'errorTypes' | 'bookmarked' | 'stuckCount'
>;

export const Reviews = {
  async log(entry: ReviewLog, nextQ: NextQuestionReviewPatch): Promise<void> {
    await db.transaction('rw', [db.reviewLogs, db.questions], async () => {
      const existing = await db.questions.get(entry.questionId);
      if (!existing) {
        throw new Error(`Question not found for review log: ${entry.questionId}`);
      }
      await db.reviewLogs.put(entry);
      await db.questions.update(entry.questionId, {
        srs: nextQ.srs,
        mastery: nextQ.mastery,
        errorTypes: nextQ.errorTypes,
        bookmarked: nextQ.bookmarked,
        stuckCount: nextQ.stuckCount,
        updatedAt: Date.now(),
      });
    });

    const isBlindSpot = entry.isBlindSpot === 1;
    const caught = isBlindSpot && !(entry.outcome === 'solved' && entry.understanding === 'tam');
    emit('review:logged', {
      questionId: entry.questionId,
      logId: entry.id,
      isBlindSpot,
      caught,
    });
  },

  async undo(logId: string): Promise<void> {
    await db.transaction('rw', [db.reviewLogs, db.questions], async () => {
      const entry = await db.reviewLogs.get(logId);
      if (!entry) return;
      const existing = await db.questions.get(entry.questionId);
      if (existing) {
        let nextErrorTypes = existing.errorTypes;
        if (entry.errorType && existing.errorTypes[0] === entry.errorType) {
          nextErrorTypes = existing.errorTypes.slice(1);
        }
        const nextStuckCount =
          entry.outcome === 'stuck' ? Math.max(0, existing.stuckCount - 1) : existing.stuckCount;
        const nextBookmarked = entry.outcome === 'bookmark' ? 0 : existing.bookmarked;

        await db.questions.update(entry.questionId, {
          srs: entry.prevSrs,
          mastery: entry.prevMastery,
          errorTypes: nextErrorTypes,
          stuckCount: nextStuckCount,
          bookmarked: nextBookmarked,
          updatedAt: Date.now(),
        });
      }
      await db.reviewLogs.delete(logId);
    });
  },

  async byQuestion(questionId: string): Promise<ReviewLog[]> {
    return db.reviewLogs
      .where('[questionId+at]')
      .between([questionId, Dexie.minKey], [questionId, Dexie.maxKey])
      .toArray();
  },

  async recent(limit = 500): Promise<ReviewLog[]> {
    return db.reviewLogs.orderBy('at').reverse().limit(limit).toArray();
  },
};

export const ErrorLog = {
  async add(e: Omit<ErrorLogEntry, 'id' | 'at' | 'deletedAt'>): Promise<ErrorLogEntry> {
    const entry: ErrorLogEntry = {
      id: newId(),
      questionId: e.questionId,
      at: Date.now(),
      errorType: e.errorType,
      note: e.note,
      source: e.source,
      deletedAt: null,
    };
    await db.errorLog.put(entry);
    return entry;
  },

  async byQuestion(questionId: string): Promise<ErrorLogEntry[]> {
    const rows = await db.errorLog.where('questionId').equals(questionId).toArray();
    return rows.filter((r) => r.deletedAt === null).sort((a, b) => b.at - a.at);
  },

  async all(): Promise<ErrorLogEntry[]> {
    const rows = await db.errorLog.toArray();
    return rows.filter((r) => r.deletedAt === null).sort((a, b) => b.at - a.at);
  },
};

export interface NewBookInput {
  title: string;
  config: BookConfig;
  questionIds: string[];
  pdfBlobId?: string | null;
  pageCount?: number | null;
}

export const Books = {
  async create(input: NewBookInput): Promise<Book> {
    const now = Date.now();
    const record: Book = {
      id: newId(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      title: input.title,
      config: input.config,
      questionIds: [...input.questionIds],
      pdfBlobId: input.pdfBlobId ?? null,
      pageCount: input.pageCount ?? null,
    };
    await db.books.put(record);
    return record;
  },

  async update(id: string, patch: Partial<Book>): Promise<void> {
    await db.books.update(id, { ...patch, updatedAt: Date.now() });
  },

  async softDelete(id: string): Promise<void> {
    const now = Date.now();
    await db.books.update(id, { deletedAt: now, updatedAt: now });
  },

  async list(): Promise<Book[]> {
    const all = await db.books.toArray();
    return all.filter((b) => b.deletedAt === null).sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async get(id: string): Promise<Book | undefined> {
    return db.books.get(id);
  },
};

export interface NewScanDocInput {
  title: string;
  pages?: ScanPage[];
}

export const ScanDocs = {
  async create(input: NewScanDocInput): Promise<ScanDoc> {
    const now = Date.now();
    const record: ScanDoc = {
      id: newId(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      title: input.title,
      pages: input.pages ? [...input.pages] : [],
    };
    await db.scanDocs.put(record);
    return record;
  },

  async update(id: string, patch: Partial<ScanDoc>): Promise<void> {
    await db.scanDocs.update(id, { ...patch, updatedAt: Date.now() });
  },

  async softDelete(id: string): Promise<void> {
    const now = Date.now();
    await db.scanDocs.update(id, { deletedAt: now, updatedAt: now });
  },

  async list(): Promise<ScanDoc[]> {
    const all = await db.scanDocs.toArray();
    return all.filter((s) => s.deletedAt === null).sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async get(id: string): Promise<ScanDoc | undefined> {
    return db.scanDocs.get(id);
  },
};

export const AiCache = {
  async get(id: string): Promise<AiHintPack | undefined> {
    return db.aiCache.get(id);
  },

  async put(pack: AiHintPack): Promise<void> {
    await db.aiCache.put(pack);
  },

  async clearForQuestion(questionId: string): Promise<void> {
    await db.aiCache.where('questionId').equals(questionId).delete();
  },

  async clearAll(): Promise<void> {
    await db.aiCache.clear();
  },
};

export const Sessions = {
  async start(opts: DeckOptions): Promise<Session> {
    const session: Session = {
      id: newId(),
      startedAt: Date.now(),
      endedAt: null,
      filter: opts.filter,
      mode: opts.mode,
      stats: {
        total: 0,
        solved: 0,
        stuck: 0,
        bookmarked: 0,
        skipped: 0,
        tam: 0,
        kismen: 0,
        ezber: 0,
        blindSpotChecks: 0,
        blindSpotCatches: 0,
      },
    };
    await db.sessions.put(session);
    return session;
  },

  async end(id: string, stats: SessionStats): Promise<void> {
    await db.sessions.update(id, { endedAt: Date.now(), stats });
    emit('session:ended', { sessionId: id });
  },

  async recent(n = 20): Promise<Session[]> {
    return db.sessions.orderBy('startedAt').reverse().limit(n).toArray();
  },
};

export const MiniExams = {
  async create(input: NewMiniExamInput): Promise<MiniExamRecord> {
    const now = Date.now();
    const createdAt = input.createdAt ?? now;
    const record: MiniExamRecord = {
      id: input.id ?? newId(),
      title: input.title.trim() || 'Mini Deneme',
      examType: input.examType,
      questionIds: [...input.questionIds],
      choices: { ...input.choices },
      timeLimitSec: input.timeLimitSec,
      elapsedSec: input.elapsedSec,
      correctCount: input.correctCount,
      wrongCount: input.wrongCount,
      blankCount: input.blankCount,
      net: Number.isFinite(input.net)
        ? input.net
        : computeOsymNet(input.correctCount, input.wrongCount),
      wrongQuestionIds: [...input.wrongQuestionIds],
      createdAt,
      updatedAt: input.updatedAt ?? createdAt,
      deletedAt: input.deletedAt ?? null,
    };
    await db.miniExams.put(record);
    emit('miniExam:saved', { id: record.id });
    return record;
  },

  async update(id: string, patch: Partial<MiniExamRecord>): Promise<void> {
    const updatedAt = Date.now();
    const count = await db.miniExams.update(id, { ...patch, updatedAt });
    if (count > 0) {
      emit('miniExam:saved', { id });
    }
  },

  async softDelete(id: string): Promise<void> {
    const now = Date.now();
    await db.miniExams.update(id, { deletedAt: now, updatedAt: now });
  },

  async get(id: string): Promise<MiniExamRecord | undefined> {
    return db.miniExams.get(id);
  },

  async listRecent(limit = 30): Promise<MiniExamRecord[]> {
    const all = await db.miniExams.toArray();
    return all
      .filter((m) => m.deletedAt === null)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, Math.max(0, limit));
  },

  async listAll(): Promise<MiniExamRecord[]> {
    const all = await db.miniExams.toArray();
    return all
      .filter((m) => m.deletedAt === null)
      .sort((a, b) => b.createdAt - a.createdAt);
  },
};

export const GameScores = {
  async record(input: NewGameScoreInput): Promise<GameScoreRecord> {
    const record: GameScoreRecord = {
      id: input.id ?? newId(),
      mode: input.mode,
      score: Math.max(0, Math.round(input.score)),
      accuracy: Math.max(0, Math.min(100, Math.round(input.accuracy))),
      bestStreak: Math.max(0, Math.round(input.bestStreak)),
      totalCards: Math.max(0, Math.round(input.totalCards)),
      durationSec: Math.max(0, Math.round(input.durationSec)),
      ...(input.detail !== undefined ? { detail: input.detail } : {}),
      createdAt: input.createdAt ?? Date.now(),
    };
    await db.gameScores.put(record);
    emit('gameScore:saved', { id: record.id, mode: record.mode, score: record.score });
    return record;
  },

  async listRecent(limit = 30, mode?: GameMode): Promise<GameScoreRecord[]> {
    const all = mode
      ? await db.gameScores.where('mode').equals(mode).toArray()
      : await db.gameScores.toArray();
    return all
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, Math.max(0, limit));
  },

  async bestByMode(): Promise<Partial<Record<GameMode, GameScoreRecord>>> {
    const all = await db.gameScores.toArray();
    const best: Partial<Record<GameMode, GameScoreRecord>> = {};
    for (const row of all) {
      const prev = best[row.mode];
      if (
        !prev ||
        row.score > prev.score ||
        (row.score === prev.score && row.accuracy > prev.accuracy) ||
        (row.score === prev.score &&
          row.accuracy === prev.accuracy &&
          row.bestStreak > prev.bestStreak) ||
        (row.score === prev.score &&
          row.accuracy === prev.accuracy &&
          row.bestStreak === prev.bestStreak &&
          row.createdAt > prev.createdAt)
      ) {
        best[row.mode] = row;
      }
    }
    return best;
  },
};

export function totalMinutesForDay(
  sessions: FocusSessionRecord[],
  dayKey: string,
): number {
  const totalSec = sessions.reduce((acc, s) => {
    if (toLocalDayKey(s.completedAt) !== dayKey) return acc;
    return acc + Math.max(0, s.actualSec);
  }, 0);
  return Math.round(totalSec / 60);
}

export const FocusSessions = {
  async record(input: NewFocusSessionInput): Promise<FocusSessionRecord> {
    const record: FocusSessionRecord = {
      id: input.id ?? newId(),
      preset: input.preset,
      label: input.label.trim() || 'Odak Oturumu',
      plannedMin: Math.max(1, Math.round(input.plannedMin)),
      actualSec: Math.max(0, Math.round(input.actualSec)),
      ...(input.subjectId !== undefined ? { subjectId: input.subjectId } : {}),
      completed: Boolean(input.completed),
      completedAt: input.completedAt ?? Date.now(),
    };
    await db.focusSessions.put(record);
    emit('focusSession:saved', {
      id: record.id,
      preset: record.preset,
      actualSec: record.actualSec,
    });
    return record;
  },

  async listRecent(limit = 30): Promise<FocusSessionRecord[]> {
    const all = await db.focusSessions.toArray();
    return all
      .sort((a, b) => b.completedAt - a.completedAt)
      .slice(0, Math.max(0, limit));
  },

  async todayMinutes(now: number = Date.now()): Promise<number> {
    const all = await db.focusSessions.toArray();
    return totalMinutesForDay(all, toLocalDayKey(now));
  },
};

// ===== v4.0 Repositories: DailyActivity, TopicProgress, StudyPlans, StudyPlanLogs, StudyStopwatchLogs =====

function normalizeTimeHHMM(raw: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!m) return '17:00';
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function getLocalWeekBounds(now: number = Date.now()): { startDate: string; endDate: string } {
  const d = new Date(now);
  const day = d.getDay(); // 0=Sun, 1=Mon..6=Sat
  const offsetToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offsetToMon, 12, 0, 0, 0);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6, 12, 0, 0, 0);
  return {
    startDate: toLocalDayKey(mon.getTime()),
    endDate: toLocalDayKey(sun.getTime()),
  };
}

export const DailyActivity = {
  async get(date: string): Promise<DailyActivityRecord | undefined> {
    return db.dailyActivity.get(date);
  },

  async upsert(record: DailyActivityRecord): Promise<DailyActivityRecord> {
    await db.dailyActivity.put(record);
    return record;
  },

  async recordActivity(
    date: string,
    kind: StreakActivityKind,
    opts?: {
      addStudySec?: number;
      qualifiesForCount?: boolean;
      shieldUsed?: boolean;
      at?: number;
    },
  ): Promise<DailyActivityRecord> {
    const now = opts?.at ?? Date.now();
    const addSec = Math.max(0, Math.round(opts?.addStudySec ?? 0));
    const qualifies = opts?.qualifiesForCount ?? true;

    return await db.transaction('rw', db.dailyActivity, async () => {
      const existing = await db.dailyActivity.get(date);
      const activities = existing ? [...existing.activities] : [];
      if (qualifies && !activities.includes(kind)) {
        activities.push(kind);
      }
      const next: DailyActivityRecord = {
        date,
        activities,
        count: (existing?.count ?? 0) + (qualifies ? 1 : 0),
        totalStudySec: (existing?.totalStudySec ?? 0) + addSec,
        ...(existing?.shieldUsed || opts?.shieldUsed ? { shieldUsed: true } : {}),
        firstActivityAt: existing ? Math.min(existing.firstActivityAt, now) : now,
        updatedAt: Math.max(existing?.updatedAt ?? 0, now),
      };
      await db.dailyActivity.put(next);
      return next;
    });
  },

  async listRange(startDate: string, endDate: string): Promise<DailyActivityRecord[]> {
    return db.dailyActivity.where('date').between(startDate, endDate, true, true).sortBy('date');
  },

  async listRecent(limit = 30): Promise<DailyActivityRecord[]> {
    const all = await db.dailyActivity.orderBy('date').reverse().limit(Math.max(0, limit)).toArray();
    return all;
  },

  async listAll(): Promise<DailyActivityRecord[]> {
    return db.dailyActivity.orderBy('date').toArray();
  },
};

export interface UpsertTopicProgressInput {
  system: CurriculumSystem;
  subjectId: string;
  topicId: string;
  status?: TopicStatus;
  easyBestPct?: number | null;
  hardBestPct?: number | null;
  quizAttempts?: number;
  notes?: string;
  updatedAt?: number;
}

export const TopicProgress = {
  makeId(system: CurriculumSystem, topicId: string): string {
    return `${system}:${topicId}`;
  },

  async get(system: CurriculumSystem, topicId: string): Promise<TopicProgressRecord | undefined> {
    return db.topicProgress.get(this.makeId(system, topicId));
  },

  async getById(id: string): Promise<TopicProgressRecord | undefined> {
    return db.topicProgress.get(id);
  },

  async upsert(input: UpsertTopicProgressInput): Promise<TopicProgressRecord> {
    const id = this.makeId(input.system, input.topicId);
    const now = input.updatedAt ?? Date.now();
    const existing = await db.topicProgress.get(id);

    const clampPct = (v: number | null | undefined): number | null => {
      if (v === null || v === undefined || !Number.isFinite(v)) return null;
      return Math.max(0, Math.min(100, Math.round(v)));
    };

    const record: TopicProgressRecord = {
      id,
      system: input.system,
      subjectId: input.subjectId,
      topicId: input.topicId,
      status: input.status ?? existing?.status ?? 'eksik',
      easyBestPct:
        input.easyBestPct !== undefined ? clampPct(input.easyBestPct) : (existing?.easyBestPct ?? null),
      hardBestPct:
        input.hardBestPct !== undefined ? clampPct(input.hardBestPct) : (existing?.hardBestPct ?? null),
      quizAttempts:
        input.quizAttempts !== undefined
          ? Math.max(0, Math.round(input.quizAttempts))
          : (existing?.quizAttempts ?? 0),
      ...(input.notes !== undefined
        ? { notes: input.notes }
        : existing?.notes !== undefined
          ? { notes: existing.notes }
          : {}),
      updatedAt: now,
    };

    await db.topicProgress.put(record);
    emit('topicProgress:saved', {
      id: record.id,
      system: record.system,
      subjectId: record.subjectId,
      topicId: record.topicId,
      status: record.status,
    });
    return record;
  },

  async setStatus(
    system: CurriculumSystem,
    subjectId: string,
    topicId: string,
    status: TopicStatus,
  ): Promise<TopicProgressRecord> {
    return this.upsert({ system, subjectId, topicId, status });
  },

  async recordQuizResult(input: {
    system: CurriculumSystem;
    subjectId: string;
    topicId: string;
    difficulty: 'easy' | 'hard';
    pct: number;
    autoPromoteStatus?: boolean;
  }): Promise<TopicProgressRecord> {
    const id = this.makeId(input.system, input.topicId);
    const existing = await db.topicProgress.get(id);
    const clampedPct = Math.max(0, Math.min(100, Math.round(input.pct)));
    const prevEasy = existing?.easyBestPct ?? null;
    const prevHard = existing?.hardBestPct ?? null;
    const nextEasy =
      input.difficulty === 'easy' ? Math.max(prevEasy ?? -1, clampedPct) : prevEasy;
    const nextHard =
      input.difficulty === 'hard' ? Math.max(prevHard ?? -1, clampedPct) : prevHard;

    let nextStatus: TopicStatus = existing?.status ?? 'eksik';
    if (input.autoPromoteStatus !== false) {
      if (clampedPct >= 80) {
        nextStatus = 'tamamlandi';
      } else if (clampedPct < 50 && nextStatus === 'tamamlandi') {
        nextStatus = 'tekrar_gerekli';
      } else if (nextStatus === 'eksik') {
        nextStatus = 'calisiliyor';
      }
    }

    return this.upsert({
      system: input.system,
      subjectId: input.subjectId,
      topicId: input.topicId,
      status: nextStatus,
      easyBestPct: nextEasy,
      hardBestPct: nextHard,
      quizAttempts: (existing?.quizAttempts ?? 0) + 1,
    });
  },

  async listBySystem(system: CurriculumSystem): Promise<TopicProgressRecord[]> {
    return db.topicProgress.where('system').equals(system).toArray();
  },

  async listBySubject(system: CurriculumSystem, subjectId: string): Promise<TopicProgressRecord[]> {
    const rows = await db.topicProgress.where('system').equals(system).toArray();
    return rows.filter((r) => r.subjectId === subjectId);
  },

  async listAll(): Promise<TopicProgressRecord[]> {
    return db.topicProgress.toArray();
  },
};

export const StudyPlans = {
  async create(input: NewStudyPlanBlockInput): Promise<StudyPlanBlock> {
    const now = Date.now();
    const createdAt = input.createdAt ?? now;
    const dayOfWeek = Math.max(-1, Math.min(6, Math.round(input.dayOfWeek)));
    const record: StudyPlanBlock = {
      id: input.id ?? newId(),
      dayOfWeek,
      startTime: normalizeTimeHHMM(input.startTime),
      durationMin: Math.max(5, Math.min(600, Math.round(input.durationMin))),
      subjectId: input.subjectId,
      ...(input.topicId !== undefined ? { topicId: input.topicId } : { topicId: null }),
      title: input.title.trim() || 'Çalışma Bloğu',
      active: input.active ?? true,
      createdAt,
      updatedAt: input.updatedAt ?? createdAt,
      deletedAt: input.deletedAt ?? null,
    };
    await db.studyPlans.put(record);
    emit('studyPlan:saved', { id: record.id });
    return record;
  },

  async update(id: string, patch: Partial<StudyPlanBlock>): Promise<void> {
    const normalized: Partial<StudyPlanBlock> = { ...patch };
    if (normalized.startTime !== undefined) {
      normalized.startTime = normalizeTimeHHMM(normalized.startTime);
    }
    if (normalized.durationMin !== undefined) {
      normalized.durationMin = Math.max(5, Math.min(600, Math.round(normalized.durationMin)));
    }
    if (normalized.dayOfWeek !== undefined) {
      normalized.dayOfWeek = Math.max(-1, Math.min(6, Math.round(normalized.dayOfWeek)));
    }
    const count = await db.studyPlans.update(id, { ...normalized, updatedAt: Date.now() });
    if (count > 0) {
      emit('studyPlan:saved', { id });
    }
  },

  async softDelete(id: string): Promise<void> {
    const now = Date.now();
    const count = await db.studyPlans.update(id, { deletedAt: now, active: false, updatedAt: now });
    if (count > 0) {
      emit('studyPlan:saved', { id });
    }
  },

  async get(id: string): Promise<StudyPlanBlock | undefined> {
    return db.studyPlans.get(id);
  },

  async list(opts?: { includeInactive?: boolean }): Promise<StudyPlanBlock[]> {
    const all = await db.studyPlans.toArray();
    return all
      .filter((b) => b.deletedAt === null && (opts?.includeInactive || b.active))
      .sort(
        (a, b) =>
          a.dayOfWeek - b.dayOfWeek ||
          a.startTime.localeCompare(b.startTime) ||
          a.createdAt - b.createdAt,
      );
  },

  async listForDay(
    dayOfWeek: number,
    opts?: { includeInactive?: boolean },
  ): Promise<StudyPlanBlock[]> {
    const all = await this.list(opts);
    return all
      .filter((b) => b.dayOfWeek === dayOfWeek || b.dayOfWeek === -1)
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.createdAt - b.createdAt);
  },
};

export const StudyPlanLogs = {
  makeId(date: string, blockId: string): string {
    return `${date}:${blockId}`;
  },

  async mark(input: {
    date: string;
    blockId: string;
    status: 'done' | 'skipped';
    actualMin?: number;
    completedAt?: number;
  }): Promise<StudyPlanLog> {
    const record: StudyPlanLog = {
      id: this.makeId(input.date, input.blockId),
      date: input.date,
      blockId: input.blockId,
      status: input.status,
      completedAt: input.completedAt ?? Date.now(),
      ...(input.actualMin !== undefined
        ? { actualMin: Math.max(0, Math.round(input.actualMin)) }
        : {}),
    };
    await db.studyPlanLogs.put(record);
    emit('studyPlanLog:saved', {
      id: record.id,
      date: record.date,
      blockId: record.blockId,
      status: record.status,
    });
    return record;
  },

  async unmark(date: string, blockId: string): Promise<void> {
    await db.studyPlanLogs.delete(this.makeId(date, blockId));
  },

  async get(date: string, blockId: string): Promise<StudyPlanLog | undefined> {
    return db.studyPlanLogs.get(this.makeId(date, blockId));
  },

  async listByDate(date: string): Promise<StudyPlanLog[]> {
    return db.studyPlanLogs.where('date').equals(date).toArray();
  },

  async listRange(startDate: string, endDate: string): Promise<StudyPlanLog[]> {
    return db.studyPlanLogs.where('date').between(startDate, endDate, true, true).toArray();
  },

  async listAll(): Promise<StudyPlanLog[]> {
    return db.studyPlanLogs.toArray();
  },
};

/**
 * Pure aggregator merging `studyStopwatchLogs` and `focusSessions` (with `subjectId`)
 * into total study seconds keyed by `subjectId`.
 */
export function aggregateStudySecondsBySubject(
  stopwatchLogs: StudyStopwatchLog[],
  focusSessions: FocusSessionRecord[],
  filter?: { date?: string; startDate?: string; endDate?: string },
): Record<string, number> {
  const matchesDate = (dayKey: string): boolean => {
    if (!filter) return true;
    if (filter.date) return dayKey === filter.date;
    if (filter.startDate && dayKey < filter.startDate) return false;
    if (filter.endDate && dayKey > filter.endDate) return false;
    return true;
  };

  const totals: Record<string, number> = {};

  for (const log of stopwatchLogs) {
    if (!log.subjectId || !matchesDate(log.date)) continue;
    totals[log.subjectId] = (totals[log.subjectId] ?? 0) + Math.max(0, log.durationSec);
  }

  for (const sess of focusSessions) {
    if (!sess.subjectId) continue;
    const dayKey = toLocalDayKey(sess.completedAt);
    if (!matchesDate(dayKey)) continue;
    totals[sess.subjectId] = (totals[sess.subjectId] ?? 0) + Math.max(0, sess.actualSec);
  }

  return totals;
}

export const StudyStopwatchLogs = {
  async record(input: NewStudyStopwatchLogInput): Promise<StudyStopwatchLog> {
    const durationSec = Math.max(0, Math.round(input.durationSec));
    const endedAt = input.endedAt;
    const date = input.date ?? toLocalDayKey(endedAt);
    const record: StudyStopwatchLog = {
      id: input.id ?? newId(),
      date,
      subjectId: input.subjectId,
      ...(input.topicId !== undefined ? { topicId: input.topicId } : { topicId: null }),
      ...(input.label !== undefined && input.label.trim().length > 0
        ? { label: input.label.trim() }
        : {}),
      durationSec,
      startedAt: input.startedAt,
      endedAt,
      countedForStreak: input.countedForStreak ?? durationSec >= 300,
    };
    await db.studyStopwatchLogs.put(record);
    emit('stopwatch:saved', {
      id: record.id,
      subjectId: record.subjectId,
      durationSec: record.durationSec,
      countedForStreak: record.countedForStreak,
    });
    return record;
  },

  async delete(id: string): Promise<void> {
    await db.studyStopwatchLogs.delete(id);
  },

  async listByDate(date: string): Promise<StudyStopwatchLog[]> {
    const rows = await db.studyStopwatchLogs.where('date').equals(date).toArray();
    return rows.sort((a, b) => b.endedAt - a.endedAt);
  },

  async listBySubject(subjectId: string, limit = 50): Promise<StudyStopwatchLog[]> {
    const rows = await db.studyStopwatchLogs.where('subjectId').equals(subjectId).toArray();
    return rows.sort((a, b) => b.endedAt - a.endedAt).slice(0, Math.max(0, limit));
  },

  async listRange(startDate: string, endDate: string): Promise<StudyStopwatchLog[]> {
    const rows = await db.studyStopwatchLogs
      .where('date')
      .between(startDate, endDate, true, true)
      .toArray();
    return rows.sort((a, b) => b.endedAt - a.endedAt);
  },

  async listRecent(limit = 50): Promise<StudyStopwatchLog[]> {
    const rows = await db.studyStopwatchLogs.orderBy('endedAt').reverse().limit(Math.max(0, limit)).toArray();
    return rows;
  },

  async todaySecondsBySubject(now: number = Date.now()): Promise<Record<string, number>> {
    const today = toLocalDayKey(now);
    const [logs, focus] = await Promise.all([
      db.studyStopwatchLogs.where('date').equals(today).toArray(),
      db.focusSessions.toArray(),
    ]);
    return aggregateStudySecondsBySubject(logs, focus, { date: today });
  },

  async weekSecondsBySubject(now: number = Date.now()): Promise<Record<string, number>> {
    const { startDate, endDate } = getLocalWeekBounds(now);
    return this.rangeSecondsBySubject(startDate, endDate);
  },

  async rangeSecondsBySubject(
    startDate: string,
    endDate: string,
  ): Promise<Record<string, number>> {
    const [logs, focus] = await Promise.all([
      db.studyStopwatchLogs.where('date').between(startDate, endDate, true, true).toArray(),
      db.focusSessions.toArray(),
    ]);
    return aggregateStudySecondsBySubject(logs, focus, { startDate, endDate });
  },
};
