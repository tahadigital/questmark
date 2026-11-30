import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../src/core/db/db';
import { computeOsymNet, emptyMastery, MiniExams, newSrs } from '../../../src/core/db/repos';
import type { AnswerChoice, Question } from '../../../src/core/types';
import {
  buildMiniExamTitle,
  defaultTimeLimitSec,
  formatExamClock,
  formatExamDurationTr,
  miniExamWeaknessScore,
  scoreMiniExam,
  selectMiniExamQuestions,
} from '../../../src/features/review/miniExam';
import {
  consumePendingReviewQuestionIds,
  setPendingReviewQuestionIds,
} from '../../../src/features/review/pendingReviewIds';

function makeQuestion(overrides: Partial<Question> & { id: string }): Question {
  const now = 1_750_000_000_000;
  return {
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: null,
    intent: 'yanlis',
    denemeId: null,
    questionNo: null,
    source: null,
    imageIds: ['blob-q'],
    solutionImageIds: [],
    audioNoteId: null,
    correctAnswer: 'C',
    userAnswer: null,
    note: '',
    aiNote: '',
    tags: [],
    errorTypes: [],
    difficulty: 3,
    bookmarked: 0,
    stuckCount: 0,
    favorite: 0,
    archived: 0,
    srs: newSrs(now),
    mastery: emptyMastery(),
    ...overrides,
  };
}

describe('ÖSYM Mini Deneme Engine (miniExam.ts) & MiniExams Dexie Persistence', () => {
  beforeEach(async () => {
    await db.miniExams.clear();
  });

  it('computes standard ÖSYM time limits per exam type (TYT 75s, AYT 90s, YDT 60s, MIXED 80s)', () => {
    expect(defaultTimeLimitSec('TYT', 10)).toBe(750);
    expect(defaultTimeLimitSec('AYT', 10)).toBe(900);
    expect(defaultTimeLimitSec('YDT', 10)).toBe(600);
    expect(defaultTimeLimitSec('MIXED', 10)).toBe(800);
    expect(defaultTimeLimitSec('TYT', 0)).toBe(0);
    expect(defaultTimeLimitSec('AYT', -5)).toBe(0);
  });

  it('formats exam clocks, durations, and titles cleanly in Turkish', () => {
    expect(formatExamClock(0)).toBe('00:00');
    expect(formatExamClock(75)).toBe('01:15');
    expect(formatExamClock(3661)).toBe('1:01:01');

    expect(formatExamDurationTr(45)).toBe('45 sn');
    expect(formatExamDurationTr(600)).toBe('10 dk');
    expect(formatExamDurationTr(750)).toBe('12 dk 30 sn');

    expect(buildMiniExamTitle('TYT', 10)).toBe('TYT Mini Deneme (10 Soru)');
    expect(buildMiniExamTitle('MIXED', 15)).toBe('Karma Mini Deneme (15 Soru)');
    expect(buildMiniExamTitle('TYT', 5, ['tyt-mat'])).toBe('Matematik Mini Deneme (5 Soru)');
  });

  it('filters active questions by examType, subjectIds, and answer key preference with graceful fallback', () => {
    const pool: Question[] = [
      makeQuestion({ id: 'tyt-mat-1', exam: 'TYT', subjectId: 'tyt-mat', correctAnswer: 'A' }),
      makeQuestion({ id: 'tyt-fiz-1', exam: 'TYT', subjectId: 'tyt-fiz', correctAnswer: 'B' }),
      makeQuestion({ id: 'tyt-no-key', exam: 'TYT', subjectId: 'tyt-mat', correctAnswer: null }),
      makeQuestion({ id: 'ayt-mat-1', exam: 'AYT', subjectId: 'ayt-mat', correctAnswer: 'D' }),
      makeQuestion({ id: 'ydt-ing-1', exam: 'YDT', subjectId: 'ydt-ing', correctAnswer: 'E' }),
      makeQuestion({ id: 'deleted-q', exam: 'TYT', subjectId: 'tyt-mat', deletedAt: 1_750_000_000_001 }),
      makeQuestion({ id: 'archived-q', exam: 'TYT', subjectId: 'tyt-mat', archived: 1 }),
    ];

    // Strict answer key filter excludes untagged, deleted, archived, and other exams
    const tytStrict = selectMiniExamQuestions(pool, {
      examType: 'TYT',
      count: 10,
      onlyWithAnswerKey: true,
    });
    expect(tytStrict).toHaveLength(2);
    expect(new Set(tytStrict.map((q) => q.id))).toEqual(new Set(['tyt-mat-1', 'tyt-fiz-1']));

    // Graceful fallback (onlyWithAnswerKey: false) keeps keyed questions first, then untagged
    const tytFallback = selectMiniExamQuestions(pool, {
      examType: 'TYT',
      count: 10,
      onlyWithAnswerKey: false,
    });
    expect(tytFallback).toHaveLength(3);
    expect(tytFallback[2].id).toBe('tyt-no-key');

    // Subject filter
    const onlyPhysics = selectMiniExamQuestions(pool, {
      examType: 'TYT',
      count: 10,
      subjectIds: ['tyt-fiz'],
      onlyWithAnswerKey: true,
    });
    expect(onlyPhysics.map((q) => q.id)).toEqual(['tyt-fiz-1']);

    // MIXED spans TYT, AYT, YDT
    const mixed = selectMiniExamQuestions(pool, {
      examType: 'MIXED',
      count: 10,
      onlyWithAnswerKey: true,
    });
    expect(new Set(mixed.map((q) => q.exam))).toEqual(new Set(['TYT', 'AYT', 'YDT']));
    expect(mixed).toHaveLength(4);
  });

  it('weights yanlis, kalip_tuzak, and high stuckCount questions first when prioritizeWeak is enabled', () => {
    const masteredEasy = makeQuestion({
      id: 'q-mastered',
      intent: 'sevdim',
      stuckCount: 0,
      mastery: { ...emptyMastery(), lastUnderstanding: 'tam', tamStreak: 3 },
      correctAnswer: 'A',
    });
    const trapMedium = makeQuestion({
      id: 'q-trap',
      intent: 'kalip_tuzak',
      stuckCount: 1,
      correctAnswer: 'B',
    });
    const chronicLeech = makeQuestion({
      id: 'q-leech',
      intent: 'yanlis',
      stuckCount: 5,
      srs: { ...newSrs(), lapses: 4 },
      mastery: { ...emptyMastery(), lastOutcome: 'stuck', lastUnderstanding: 'ezber' },
      correctAnswer: 'C',
    });

    expect(miniExamWeaknessScore(chronicLeech)).toBeGreaterThan(miniExamWeaknessScore(trapMedium));
    expect(miniExamWeaknessScore(trapMedium)).toBeGreaterThan(miniExamWeaknessScore(masteredEasy));

    const picked = selectMiniExamQuestions([masteredEasy, trapMedium, chronicLeech], {
      examType: 'TYT',
      count: 2,
      onlyWithAnswerKey: true,
      prioritizeWeak: true,
    });
    expect(picked.map((q) => q.id)).toEqual(['q-leech', 'q-trap']);
  });

  it('scores ÖSYM 4 yanlış 1 doğru net accurately, handles blanks & negative nets, and computes per-subject stats', () => {
    const questions: Question[] = [
      makeQuestion({ id: 'q1', subjectId: 'tyt-turkce', correctAnswer: 'A' }),
      makeQuestion({ id: 'q2', subjectId: 'tyt-turkce', correctAnswer: 'B' }),
      makeQuestion({ id: 'q3', subjectId: 'tyt-mat', correctAnswer: 'C' }),
      makeQuestion({ id: 'q4', subjectId: 'tyt-mat', correctAnswer: 'D' }),
      makeQuestion({ id: 'q5', subjectId: 'tyt-mat', correctAnswer: 'E' }),
      makeQuestion({ id: 'q6', subjectId: 'tyt-fiz', correctAnswer: 'A' }),
      makeQuestion({ id: 'q7', subjectId: 'tyt-fiz', correctAnswer: null }), // ungraded
    ];

    const choices: Record<string, AnswerChoice | null> = {
      q1: 'A', // correct (Türkçe)
      q2: 'E', // wrong   (Türkçe)
      q3: 'C', // correct (Mat)
      q4: 'C', // wrong   (Mat)
      q5: null, // blank  (Mat)
      // q6 omitted -> blank (Fizik)
      q7: 'B', // ungraded (Fizik)
    };

    const res = scoreMiniExam(questions, choices);

    expect(res.total).toBe(7);
    expect(res.gradedTotal).toBe(6);
    expect(res.correctCount).toBe(2);
    expect(res.wrongCount).toBe(2);
    expect(res.blankCount).toBe(2);
    expect(res.ungradedCount).toBe(1);
    // 2 - 2/4 = 1.50
    expect(res.net).toBe(computeOsymNet(2, 2));
    expect(res.net).toBe(1.5);
    expect(res.accuracyPct).toBe(50);

    expect(res.correctQuestionIds).toEqual(['q1', 'q3']);
    expect(res.wrongQuestionIds).toEqual(['q2', 'q4']);
    expect(res.blankQuestionIds).toEqual(['q5', 'q6']);

    // Per-subject breakdown ordered by curriculum order (Türkçe -> Mat -> Fizik)
    expect(res.bySubject.map((s) => s.subjectId)).toEqual(['tyt-turkce', 'tyt-mat', 'tyt-fiz']);
    expect(res.bySubject[0]).toMatchObject({
      subjectId: 'tyt-turkce',
      subjectName: 'Türkçe',
      correct: 1,
      wrong: 1,
      blank: 0,
      net: 0.75,
    });
    expect(res.bySubject[1]).toMatchObject({
      subjectId: 'tyt-mat',
      subjectName: 'Matematik',
      correct: 1,
      wrong: 1,
      blank: 1,
      net: 0.75,
    });
    expect(res.bySubject[2]).toMatchObject({
      subjectId: 'tyt-fiz',
      subjectName: 'Fizik',
      correct: 0,
      wrong: 0,
      blank: 1,
      ungraded: 1,
      net: 0,
    });

    // Edge case: 0 correct, 4 wrong -> -1.00 net
    const allWrong = scoreMiniExam(questions.slice(0, 4), {
      q1: 'E',
      q2: 'E',
      q3: 'E',
      q4: 'E',
    });
    expect(allWrong.correctCount).toBe(0);
    expect(allWrong.wrongCount).toBe(4);
    expect(allWrong.blankCount).toBe(0);
    expect(allWrong.net).toBe(-1);
    expect(allWrong.wrongQuestionIds).toEqual(['q1', 'q2', 'q3', 'q4']);
  });

  it('persists scored Mini Deneme attempts in Dexie MiniExams repo (create, listRecent, softDelete)', async () => {
    const questions: Question[] = [
      makeQuestion({ id: 'p1', exam: 'AYT', subjectId: 'ayt-mat', correctAnswer: 'A' }),
      makeQuestion({ id: 'p2', exam: 'AYT', subjectId: 'ayt-mat', correctAnswer: 'B' }),
      makeQuestion({ id: 'p3', exam: 'AYT', subjectId: 'ayt-fiz', correctAnswer: 'C' }),
      makeQuestion({ id: 'p4', exam: 'AYT', subjectId: 'ayt-fiz', correctAnswer: 'D' }),
    ];
    const choices: Record<string, AnswerChoice | null> = {
      p1: 'A',
      p2: 'B',
      p3: 'A',
      p4: null,
    };

    const score = scoreMiniExam(questions, choices);
    expect(score.net).toBe(1.75);

    const saved = await MiniExams.create({
      title: buildMiniExamTitle('AYT', questions.length),
      examType: 'AYT',
      questionIds: questions.map((q) => q.id),
      choices,
      timeLimitSec: defaultTimeLimitSec('AYT', questions.length),
      elapsedSec: 215,
      correctCount: score.correctCount,
      wrongCount: score.wrongCount,
      blankCount: score.blankCount,
      net: score.net,
      wrongQuestionIds: score.wrongQuestionIds,
    });

    expect(saved.net).toBe(1.75);
    expect(saved.timeLimitSec).toBe(360);
    expect(saved.wrongQuestionIds).toEqual(['p3']);

    const fetched = await MiniExams.get(saved.id);
    expect(fetched).toBeDefined();
    expect(fetched?.choices).toEqual(choices);
    expect(fetched?.correctCount).toBe(2);
    expect(fetched?.wrongCount).toBe(1);
    expect(fetched?.blankCount).toBe(1);

    const recent = await MiniExams.listRecent(10);
    expect(recent.map((r) => r.id)).toEqual([saved.id]);

    await MiniExams.softDelete(saved.id);
    expect(await MiniExams.listRecent(10)).toHaveLength(0);
  });

  it('interleaves subjects (max run <= 3) and handles empty/zero limits & pending review handoff cleanly', () => {
    const mathQs = Array.from({ length: 5 }, (_, i) =>
      makeQuestion({
        id: `mat-${i}`,
        exam: 'TYT',
        subjectId: 'tyt-mat',
        stuckCount: 5 - i,
        correctAnswer: 'A',
      }),
    );
    const turkceQs = Array.from({ length: 3 }, (_, i) =>
      makeQuestion({
        id: `tur-${i}`,
        exam: 'TYT',
        subjectId: 'tyt-turkce',
        stuckCount: 1,
        correctAnswer: 'B',
      }),
    );

    const selected = selectMiniExamQuestions([...mathQs, ...turkceQs], {
      examType: 'TYT',
      count: 8,
      onlyWithAnswerKey: true,
      prioritizeWeak: true,
    });
    expect(selected).toHaveLength(8);
    expect(selected[0].id).toBe('mat-0');

    // No more than 3 consecutive questions from the same subject
    let run = 1;
    let maxRun = 1;
    for (let i = 1; i < selected.length; i += 1) {
      if (selected[i].subjectId === selected[i - 1].subjectId) {
        run += 1;
        maxRun = Math.max(maxRun, run);
      } else {
        run = 1;
      }
    }
    expect(maxRun).toBeLessThanOrEqual(3);

    expect(selectMiniExamQuestions(mathQs, { examType: 'TYT', count: 0 })).toEqual([]);
    expect(scoreMiniExam([], {})).toMatchObject({
      total: 0,
      correctCount: 0,
      wrongCount: 0,
      blankCount: 0,
      net: 0,
      accuracyPct: 0,
      wrongQuestionIds: [],
      bySubject: [],
    });

    // Pending wrong-question review handoff drains once
    setPendingReviewQuestionIds(['q-err-1', 'q-err-2']);
    expect(consumePendingReviewQuestionIds()).toEqual(['q-err-1', 'q-err-2']);
    expect(consumePendingReviewQuestionIds()).toBeNull();
  });
});
