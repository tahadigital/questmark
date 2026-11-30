import { computeOsymNet } from '../../core/db/repos';
import { subjectById } from '../../core/taxonomy/subjects';
import type { AnswerChoice, MiniExamType, Question } from '../../core/types';
import { createSeededRng, interleaveSubjects } from '../../scheduler/deck';

export const MINI_EXAM_SECONDS_PER_QUESTION: Record<MiniExamType, number> = {
  TYT: 75,
  AYT: 90,
  YDT: 60,
  MIXED: 80,
};

export const MINI_EXAM_TYPE_LABELS: Record<MiniExamType, string> = {
  TYT: 'TYT',
  AYT: 'AYT',
  YDT: 'YDT',
  MIXED: 'Karma',
};

export interface MiniExamSelectionOptions {
  examType: MiniExamType;
  count: number;
  subjectIds?: string[];
  onlyWithAnswerKey?: boolean;
  prioritizeWeak?: boolean;
  seed?: number;
}

export interface MiniExamSubjectStat {
  subjectId: string;
  subjectName: string;
  subjectShort: string;
  color: string;
  total: number;
  correct: number;
  wrong: number;
  blank: number;
  ungraded: number;
  net: number;
}

export interface MiniExamScoreItem {
  questionId: string;
  chosen: AnswerChoice | null;
  correctAnswer: AnswerChoice | null;
  status: 'correct' | 'wrong' | 'blank' | 'ungraded';
}

export interface MiniExamScoreResult {
  total: number;
  gradedTotal: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  ungradedCount: number;
  net: number;
  accuracyPct: number;
  wrongQuestionIds: string[];
  blankQuestionIds: string[];
  correctQuestionIds: string[];
  bySubject: MiniExamSubjectStat[];
  items: MiniExamScoreItem[];
}

/**
 * Standard ÖSYM per-question time limit in seconds:
 * TYT: 75s/q, AYT: 90s/q, YDT: 60s/q, MIXED: 80s/q.
 */
export function defaultTimeLimitSec(examType: MiniExamType, count: number): number {
  const safeCount = Number.isFinite(count) && count > 0 ? Math.round(count) : 0;
  const perQuestion = MINI_EXAM_SECONDS_PER_QUESTION[examType] ?? 80;
  return safeCount * perQuestion;
}

/**
 * Computes weakness weight so Mini Deneme naturally prioritizes mistakes,
 * trap questions, chronic stuck cards, and shaky mastery.
 */
export function miniExamWeaknessScore(q: Question): number {
  let score = 0;

  if (q.intent === 'yanlis') score += 3.0;
  else if (q.intent === 'kalip_tuzak') score += 2.5;
  else if (q.intent === 'guzel_cozum') score += 0.6;
  else score += 0.2;

  score += Math.min(Math.max(0, q.stuckCount), 8) * 1.25;
  score += Math.min(Math.max(0, q.srs.lapses), 6) * 0.85;

  if (q.mastery.lastOutcome === 'stuck') score += 1.6;
  if (q.mastery.lastUnderstanding === 'ezber') score += 1.3;
  else if (q.mastery.lastUnderstanding === 'kismen') score += 0.75;
  else if (q.mastery.lastUnderstanding === 'tam') {
    score -= Math.min(q.mastery.tamStreak, 3) * 0.45;
  }

  if (q.errorTypes.length > 0) score += 0.5;
  if (q.difficulty != null && q.difficulty >= 4) score += 0.25;

  return Number(score.toFixed(4));
}

/**
 * Selects active questions for an ÖSYM Mini Deneme:
 * - Excludes soft-deleted and archived questions.
 * - Filters by examType (`MIXED` includes TYT/AYT/YDT) and optional subjectIds.
 * - Always prefers questions with `correctAnswer !== null`.
 *   When `onlyWithAnswerKey` is `true`, untagged questions are excluded.
 *   When `onlyWithAnswerKey` is `false` or omitted, untagged questions act as graceful fallback after answer-keyed ones.
 * - When `prioritizeWeak !== false`, ranks mistakes, traps, and high `stuckCount` first.
 * - Gently interleaves subjects (max 3 consecutive from the same subject) while preserving top priority.
 */
export function selectMiniExamQuestions(
  allQuestions: Question[],
  opts: MiniExamSelectionOptions,
): Question[] {
  const limit = Number.isFinite(opts.count) ? Math.max(0, Math.floor(opts.count)) : 0;
  if (limit === 0) return [];

  const subjectSet =
    opts.subjectIds && opts.subjectIds.length > 0 ? new Set(opts.subjectIds) : null;
  const strictKey = opts.onlyWithAnswerKey === true;
  const prioritizeWeak = opts.prioritizeWeak !== false;

  const eligible = allQuestions.filter((q) => {
    if (q.deletedAt !== null || q.archived === 1) return false;
    if (opts.examType !== 'MIXED' && q.exam !== opts.examType) return false;
    if (subjectSet && !subjectSet.has(q.subjectId)) return false;
    if (strictKey && q.correctAnswer === null) return false;
    return true;
  });

  if (eligible.length === 0) return [];

  const rng = opts.seed !== undefined ? createSeededRng(opts.seed) : null;
  const tieOrder = new Map<string, number>();
  eligible.forEach((q, idx) => {
    tieOrder.set(q.id, rng ? rng() : idx);
  });

  const ranked = [...eligible].sort((a, b) => {
    // Always rank questions with an answer key ahead of untagged questions
    const aHasKey = a.correctAnswer !== null ? 1 : 0;
    const bHasKey = b.correctAnswer !== null ? 1 : 0;
    if (aHasKey !== bHasKey) return bHasKey - aHasKey;

    if (prioritizeWeak) {
      const diff = miniExamWeaknessScore(b) - miniExamWeaknessScore(a);
      if (diff !== 0) return diff;
    }

    if (rng) {
      return (tieOrder.get(a.id) ?? 0) - (tieOrder.get(b.id) ?? 0);
    }
    return b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);
  });

  const sliced = ranked.slice(0, limit);
  if (sliced.length <= 3) return sliced;

  // Lightly interleave subjects (max run 3) while keeping top-ranked item first
  const wrapped = sliced.map((question) => ({ question }));
  return interleaveSubjects(wrapped, 3).map((item) => item.question);
}

/**
 * Grades an ÖSYM Mini Deneme using the standard 4 yanlış 1 doğru rule (`D - Y/4`),
 * tracking blanks, wrong question IDs, and per-subject net breakdowns.
 */
export function scoreMiniExam(
  questions: Question[],
  choices: Record<string, AnswerChoice | null>,
): MiniExamScoreResult {
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  let ungradedCount = 0;
  let gradedTotal = 0;

  const wrongQuestionIds: string[] = [];
  const blankQuestionIds: string[] = [];
  const correctQuestionIds: string[] = [];
  const items: MiniExamScoreItem[] = [];

  const subjectMap = new Map<
    string,
    {
      subjectId: string;
      total: number;
      correct: number;
      wrong: number;
      blank: number;
      ungraded: number;
    }
  >();

  for (const q of questions) {
    const chosen: AnswerChoice | null = choices[q.id] ?? null;
    const correctAnswer = q.correctAnswer;

    let bucket = subjectMap.get(q.subjectId);
    if (!bucket) {
      bucket = {
        subjectId: q.subjectId,
        total: 0,
        correct: 0,
        wrong: 0,
        blank: 0,
        ungraded: 0,
      };
      subjectMap.set(q.subjectId, bucket);
    }
    bucket.total += 1;

    if (correctAnswer === null) {
      if (chosen === null) {
        blankCount += 1;
        bucket.blank += 1;
        blankQuestionIds.push(q.id);
        items.push({ questionId: q.id, chosen: null, correctAnswer: null, status: 'blank' });
      } else {
        ungradedCount += 1;
        bucket.ungraded += 1;
        items.push({ questionId: q.id, chosen, correctAnswer: null, status: 'ungraded' });
      }
      continue;
    }

    gradedTotal += 1;

    if (chosen === null) {
      blankCount += 1;
      bucket.blank += 1;
      blankQuestionIds.push(q.id);
      items.push({ questionId: q.id, chosen: null, correctAnswer, status: 'blank' });
    } else if (chosen === correctAnswer) {
      correctCount += 1;
      bucket.correct += 1;
      correctQuestionIds.push(q.id);
      items.push({ questionId: q.id, chosen, correctAnswer, status: 'correct' });
    } else {
      wrongCount += 1;
      bucket.wrong += 1;
      wrongQuestionIds.push(q.id);
      items.push({ questionId: q.id, chosen, correctAnswer, status: 'wrong' });
    }
  }

  const bySubject: MiniExamSubjectStat[] = Array.from(subjectMap.values())
    .map((entry) => {
      const subj = subjectById(entry.subjectId);
      return {
        subjectId: entry.subjectId,
        subjectName: subj?.name ?? entry.subjectId,
        subjectShort: subj?.short ?? entry.subjectId,
        color: subj?.color ?? '#2F7A6B',
        total: entry.total,
        correct: entry.correct,
        wrong: entry.wrong,
        blank: entry.blank,
        ungraded: entry.ungraded,
        net: computeOsymNet(entry.correct, entry.wrong),
      };
    })
    .sort((a, b) => {
      const oa = subjectById(a.subjectId)?.order ?? 999;
      const ob = subjectById(b.subjectId)?.order ?? 999;
      return oa - ob || a.subjectName.localeCompare(b.subjectName, 'tr-TR');
    });

  const net = computeOsymNet(correctCount, wrongCount);
  const attemptedGraded = correctCount + wrongCount;
  const accuracyPct =
    attemptedGraded > 0 ? Math.round((correctCount / attemptedGraded) * 100) : 0;

  return {
    total: questions.length,
    gradedTotal,
    correctCount,
    wrongCount,
    blankCount,
    ungradedCount,
    net,
    accuracyPct,
    wrongQuestionIds,
    blankQuestionIds,
    correctQuestionIds,
    bySubject,
    items,
  };
}

/**
 * Formats seconds as MM:SS (or H:MM:SS when >= 1 hour).
 */
export function formatExamClock(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Formats Turkish-friendly duration summary (e.g., "12 dk 30 sn" or "15 dk").
 */
export function formatExamDurationTr(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} sn`;
  if (secs === 0) return `${mins} dk`;
  return `${mins} dk ${secs} sn`;
}

/**
 * Generates a descriptive default title for a completed Mini Deneme.
 */
export function buildMiniExamTitle(
  examType: MiniExamType,
  count: number,
  subjectIds?: string[],
): string {
  const typeLabel = MINI_EXAM_TYPE_LABELS[examType];
  if (subjectIds && subjectIds.length === 1) {
    const subj = subjectById(subjectIds[0]);
    if (subj) {
      return `${subj.name} Mini Deneme (${count} Soru)`;
    }
  }
  return `${typeLabel} Mini Deneme (${count} Soru)`;
}
