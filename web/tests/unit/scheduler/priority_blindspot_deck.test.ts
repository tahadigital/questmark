import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../src/core/db/db';
import { Questions, Reviews } from '../../../src/core/db/repos';
import { DEFAULT_SETTINGS } from '../../../src/core/settings';
import { DAY_MS } from '../../../src/core/time';
import type { Question } from '../../../src/core/types';
import {
  applyReviewOutcome,
  blindSpotOptions,
  blindSpotScore,
  buildDeck,
  buildDeckFromPool,
  errorDeckForDeneme,
  injectBlindSpots,
  interleaveSubjects,
  isBlindSpotEligible,
  last48Options,
  leechOptions,
  priorityOf,
  priorityScore,
} from '../../../src/scheduler';

const NOW = new Date(2026, 10, 26, 12, 0, 0).getTime();

function makeQ(id: string, overrides: Partial<Question> = {}): Question {
  return {
    id,
    createdAt: NOW - 20 * DAY_MS,
    updatedAt: NOW - 2 * DAY_MS,
    deletedAt: null,
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: 'tyt-mat-sayi-kesir-problemleri',
    intent: 'yanlis',
    denemeId: null,
    questionNo: null,
    source: null,
    imageIds: ['b1'],
    solutionImageIds: [],
    audioNoteId: null,
    correctAnswer: 'C',
    userAnswer: 'B',
    note: '',
    aiNote: '',
    tags: [],
    errorTypes: [],
    difficulty: 3,
    bookmarked: 0,
    stuckCount: 0,
    favorite: 0,
    archived: 0,
    srs: {
      due: NOW - DAY_MS,
      stability: 5,
      difficulty: 5,
      elapsedDays: 5,
      scheduledDays: 5,
      reps: 2,
      lapses: 0,
      state: 2,
      lastReview: NOW - 5 * DAY_MS,
    },
    mastery: {
      lastUnderstanding: 'kismen',
      lastOutcome: 'solved',
      tamStreak: 0,
      lastTamAt: null,
      blindSpotDueAt: null,
      blindSpotChecks: 0,
      blindSpotCatches: 0,
      avgDurationMs: null,
    },
    ...overrides,
  };
}

describe('Priority thresholds (§5.6)', () => {
  it('assigns yuksek to New yanlis and normal to New sevdim', () => {
    const newYanlis = makeQ('n1', {
      intent: 'yanlis',
      srs: {
        due: NOW,
        stability: 0,
        difficulty: 5,
        elapsedDays: 0,
        scheduledDays: 0,
        reps: 0,
        lapses: 0,
        state: 0,
        lastReview: null,
      },
    });
    const newSevdim = makeQ('n2', {
      intent: 'sevdim',
      srs: { ...newYanlis.srs },
    });
    expect(priorityOf(newYanlis, NOW)).toBe('yuksek');
    expect(priorityOf(newSevdim, NOW)).toBe('normal');
  });

  it('classifies acil, yuksek, normal, dusuk across forgetting and failure signals', () => {
    // Acil: stuck + ezber + overdue > 2d + lapses
    const acilQ = makeQ('p-acil', {
      intent: 'kalip_tuzak',
      srs: {
        due: NOW - 5 * DAY_MS,
        stability: 2,
        difficulty: 8,
        elapsedDays: 10,
        scheduledDays: 2,
        reps: 4,
        lapses: 4,
        state: 2,
        lastReview: NOW - 10 * DAY_MS,
      },
      mastery: {
        lastUnderstanding: 'ezber',
        lastOutcome: 'stuck',
        tamStreak: 0,
        lastTamAt: null,
        blindSpotDueAt: null,
        blindSpotChecks: 0,
        blindSpotCatches: 0,
        avgDurationMs: null,
      },
    });
    expect(priorityScore(acilQ, NOW)).toBeGreaterThanOrEqual(2.0);
    expect(priorityOf(acilQ, NOW)).toBe('acil');

    // Dusuk: freshly reviewed tam with high stability
    const dusukQ = makeQ('p-dusuk', {
      intent: 'guzel_cozum',
      srs: {
        due: NOW + 40 * DAY_MS,
        stability: 40,
        difficulty: 3,
        elapsedDays: 1,
        scheduledDays: 40,
        reps: 5,
        lapses: 0,
        state: 2,
        lastReview: NOW - 1 * DAY_MS,
      },
      mastery: {
        lastUnderstanding: 'tam',
        lastOutcome: 'solved',
        tamStreak: 3,
        lastTamAt: NOW - DAY_MS,
        blindSpotDueAt: NOW + 30 * DAY_MS,
        blindSpotChecks: 0,
        blindSpotCatches: 0,
        avgDurationMs: null,
      },
    });
    expect(priorityScore(dusukQ, NOW)).toBeLessThan(0.5);
    expect(priorityOf(dusukQ, NOW)).toBe('dusuk');
  });
});

describe('Kör Nokta eligibility, injection, pass & catch (§5.7)', () => {
  function makeEligibleBs(id: string, extra: Partial<Question> = {}): Question {
    return makeQ(id, {
      srs: {
        due: NOW + 20 * DAY_MS,
        stability: 30,
        difficulty: 4.5,
        elapsedDays: 25,
        scheduledDays: 45,
        reps: 4,
        lapses: 1,
        state: 2,
        lastReview: NOW - 25 * DAY_MS,
      },
      mastery: {
        lastUnderstanding: 'tam',
        lastOutcome: 'solved',
        tamStreak: 2,
        lastTamAt: NOW - 25 * DAY_MS,
        blindSpotDueAt: NOW - 2 * DAY_MS,
        blindSpotChecks: 1,
        blindSpotCatches: 0,
        avgDurationMs: 50_000,
      },
      ...extra,
    });
  }

  it('enforces every eligibility predicate strictly', () => {
    const valid = makeEligibleBs('bs-ok');
    expect(isBlindSpotEligible(valid, NOW, 7)).toBe(true);

    // Too recent (< 7d)
    expect(
      isBlindSpotEligible(
        makeEligibleBs('bs-recent', { srs: { ...valid.srs, lastReview: NOW - 3 * DAY_MS } }),
        NOW,
        7,
      ),
    ).toBe(false);

    // Not 'tam'
    expect(
      isBlindSpotEligible(
        makeEligibleBs('bs-kismen', {
          mastery: { ...valid.mastery, lastUnderstanding: 'kismen' },
        }),
        NOW,
        7,
      ),
    ).toBe(false);

    // blindSpotDueAt in future
    expect(
      isBlindSpotEligible(
        makeEligibleBs('bs-future', {
          mastery: { ...valid.mastery, blindSpotDueAt: NOW + 5 * DAY_MS },
        }),
        NOW,
        7,
      ),
    ).toBe(false);

    // Archived / deleted / non-Review state
    expect(isBlindSpotEligible(makeEligibleBs('bs-arch', { archived: 1 }), NOW, 7)).toBe(false);
    expect(
      isBlindSpotEligible(makeEligibleBs('bs-del', { deletedAt: NOW - 1000 }), NOW, 7),
    ).toBe(false);
    expect(
      isBlindSpotEligible(makeEligibleBs('bs-learn', { srs: { ...valid.srs, state: 1 } }), NOW, 7),
    ).toBe(false);
  });

  it('ranks kalip_tuzak and prior catches higher in blindSpotScore', () => {
    const plain = makeEligibleBs('bs-plain', { intent: 'yanlis' });
    const trapCaught = makeEligibleBs('bs-trap', {
      intent: 'kalip_tuzak',
      mastery: {
        ...plain.mastery,
        blindSpotChecks: 2,
        blindSpotCatches: 1,
      },
    });
    expect(blindSpotScore(trapCaught, NOW)).toBeGreaterThan(blindSpotScore(plain, NOW));
  });

  it('injects blind-spot cards: never in first 2 slots, never adjacent, min 1 when N>=6', () => {
    const main = Array.from({ length: 16 }, (_, i) => ({
      question: makeQ(`main-${i}`),
      isBlindSpot: false,
      priority: 'normal' as const,
      reason: 'due',
    }));
    const candidates = Array.from({ length: 5 }, (_, i) => makeEligibleBs(`bs-${i}`));

    const injected = injectBlindSpots(
      main,
      candidates,
      (q) => ({ question: q, isBlindSpot: true, priority: 'normal' as const, reason: 'Kör nokta kontrolü' }),
      0.15, // round(16 * 0.15) = 2
    );

    const bsIndices = injected
      .map((c, idx) => (c.isBlindSpot ? idx : -1))
      .filter((idx) => idx >= 0);

    expect(bsIndices.length).toBe(2);
    // Never in first 2 slots (indices 0 and 1)
    for (const idx of bsIndices) {
      expect(idx).toBeGreaterThanOrEqual(2);
    }
    // Never adjacent
    for (let i = 1; i < bsIndices.length; i++) {
      expect(bsIndices[i] - bsIndices[i - 1]).toBeGreaterThanOrEqual(2);
    }
  });

  it('updates blindSpotChecks & blindSpotDueAt on pass, and increments blindSpotCatches on catch', () => {
    const bsCard = makeEligibleBs('bs-test');

    // Pass: right + tam
    const passed = applyReviewOutcome(
      bsCard,
      {
        sessionId: 's1',
        outcome: 'solved',
        understanding: 'tam',
        hintLevel: 0,
        durationMs: 40_000,
        isBlindSpot: true,
        errorType: null,
      },
      DEFAULT_SETTINGS,
      NOW,
    );
    expect(passed.blindSpotCaught).toBe(false);
    expect(passed.nextMastery.blindSpotChecks).toBe(bsCard.mastery.blindSpotChecks + 1);
    expect(passed.nextMastery.blindSpotCatches).toBe(bsCard.mastery.blindSpotCatches);
    expect(passed.nextMastery.blindSpotDueAt).toBeGreaterThanOrEqual(NOW + 14 * DAY_MS);

    // Catch: left + stuck (or right + kismen)
    const caught = applyReviewOutcome(
      bsCard,
      {
        sessionId: 's1',
        outcome: 'stuck',
        understanding: 'ezber',
        hintLevel: 2,
        solvedAfterHint: false,
        durationMs: 65_000,
        isBlindSpot: true,
        errorType: 'kavram',
      },
      DEFAULT_SETTINGS,
      NOW,
    );
    expect(caught.blindSpotCaught).toBe(true);
    expect(caught.nextMastery.blindSpotChecks).toBe(bsCard.mastery.blindSpotChecks + 1);
    expect(caught.nextMastery.blindSpotCatches).toBe(bsCard.mastery.blindSpotCatches + 1);
    expect(caught.nextMastery.blindSpotDueAt).toBeNull();
    expect(caught.decision.rating).toBe(1);
  });
});

describe('Deck Presets, Interleaving & Undo Restoration', () => {
  beforeEach(async () => {
    await db.questions.clear();
    await db.reviewLogs.clear();
  });

  it('builds last48, deneme, leech, and blindspot decks accurately', () => {
    const trap = makeQ('trap', { intent: 'kalip_tuzak' });
    const leech = makeQ('leech', {
      stuckCount: 4,
      srs: { ...makeQ('x').srs, lapses: 4 },
      denemeId: 'den-1',
      questionNo: 12,
    });
    const denemeErr = makeQ('den-err', {
      denemeId: 'den-1',
      questionNo: 5,
      intent: 'yanlis',
    });
    const masteredBs = makeQ('bs-1', {
      intent: 'guzel_cozum',
      srs: {
        due: NOW + 25 * DAY_MS,
        stability: 35,
        difficulty: 4,
        elapsedDays: 30,
        scheduledDays: 55,
        reps: 5,
        lapses: 0,
        state: 2,
        lastReview: NOW - 30 * DAY_MS,
      },
      mastery: {
        lastUnderstanding: 'tam',
        lastOutcome: 'solved',
        tamStreak: 3,
        lastTamAt: NOW - 30 * DAY_MS,
        blindSpotDueAt: NOW - 4 * DAY_MS,
        blindSpotChecks: 0,
        blindSpotCatches: 0,
        avgDurationMs: 45_000,
      },
    });
    const pool = [trap, leech, denemeErr, masteredBs];

    // last48 includes trap/kismen/stuck, excludes mastered tam guzel_cozum
    const last48Deck = buildDeckFromPool(pool, pool, last48Options(), NOW, { seed: 42 });
    expect(last48Deck.map((c) => c.question.id)).toContain('trap');
    expect(last48Deck.map((c) => c.question.id)).not.toContain('bs-1');

    // deneme deck sorted by questionNo asc and strictly contains ONLY that deneme's mistakes (no cross-deneme Kör Nokta leak)
    const denemeOpts = errorDeckForDeneme('den-1');
    expect(denemeOpts.blindSpotInjection).toBe(false);
    const denemeMatched = pool.filter((q) => q.denemeId === 'den-1');
    const denemeDeck = buildDeckFromPool(denemeMatched, pool, denemeOpts, NOW, {
      seed: 42,
    });
    expect(denemeDeck.map((c) => c.question.id)).toEqual(['den-err', 'leech']);
    expect(denemeDeck.every((c) => c.question.denemeId === 'den-1')).toBe(true);

    // leech deck includes only Kronik Hatalar
    const leechDeck = buildDeckFromPool(pool, pool, leechOptions(3), NOW, { seed: 42 });
    expect(leechDeck.map((c) => c.question.id)).toEqual(['leech']);

    // blindspot deck returns eligible mastered card
    const bsDeck = buildDeckFromPool(pool, pool, blindSpotOptions(), NOW, { seed: 42 });
    expect(bsDeck.map((c) => c.question.id)).toEqual(['bs-1']);
    expect(bsDeck[0].isBlindSpot).toBe(true);
  });

  it('interleaves subjects so max consecutive subject run is <= 3 whenever alternatives exist', () => {
    const cards = [
      ...Array.from({ length: 8 }, (_, i) => ({ question: makeQ(`mat-${i}`, { subjectId: 'tyt-mat' }) })),
      ...Array.from({ length: 4 }, (_, i) => ({ question: makeQ(`fiz-${i}`, { subjectId: 'tyt-fiz' }) })),
      ...Array.from({ length: 4 }, (_, i) => ({ question: makeQ(`bio-${i}`, { subjectId: 'tyt-bio' }) })),
    ];

    const interleaved = interleaveSubjects(cards, 3);
    expect(interleaved).toHaveLength(16);

    let run = 1;
    let maxRun = 1;
    for (let i = 1; i < interleaved.length; i++) {
      if (interleaved[i].question.subjectId === interleaved[i - 1].question.subjectId) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        run = 1;
      }
    }
    expect(maxRun).toBeLessThanOrEqual(3);

    // Tight pigeonhole boundary: 10 mat + 3 fiz -> 3+1+3+1+3+1+1 is feasible with maxRun=3
    const tight = [
      ...Array.from({ length: 10 }, (_, i) => ({ question: makeQ(`tmat-${i}`, { subjectId: 'tyt-mat' }) })),
      ...Array.from({ length: 3 }, (_, i) => ({ question: makeQ(`tfiz-${i}`, { subjectId: 'tyt-fiz' }) })),
    ];
    const tightOut = interleaveSubjects(tight, 3);
    expect(tightOut).toHaveLength(13);
    let tRun = 1;
    let tMax = 1;
    for (let i = 1; i < tightOut.length; i++) {
      if (tightOut[i].question.subjectId === tightOut[i - 1].question.subjectId) {
        tRun++;
        if (tRun > tMax) tMax = tRun;
      } else {
        tRun = 1;
      }
    }
    expect(tMax).toBeLessThanOrEqual(3);
  });

  it('Reviews.undo restores exact prevSrs, prevMastery, errorTypes, and stuckCount', async () => {
    const created = await Questions.create({
      exam: 'TYT',
      subjectId: 'tyt-mat',
      intent: 'yanlis',
      imageIds: ['b-undo'],
    });
    const beforeSrs = structuredClone(created.srs);
    const beforeMastery = structuredClone(created.mastery);

    const applied = applyReviewOutcome(
      created,
      {
        sessionId: 'sess-undo',
        outcome: 'stuck',
        understanding: 'ezber',
        hintLevel: 2,
        solvedAfterHint: false,
        durationMs: 42_000,
        isBlindSpot: false,
        errorType: 'islem',
      },
      DEFAULT_SETTINGS,
      NOW,
    );

    await Reviews.log(applied.log, {
      srs: applied.nextSrs,
      mastery: applied.nextMastery,
      errorTypes: applied.nextErrorTypes,
      bookmarked: applied.nextBookmarked,
      stuckCount: applied.nextStuckCount,
    });

    const afterLog = (await Questions.get(created.id))!;
    expect(afterLog.stuckCount).toBe(1);
    expect(afterLog.errorTypes).toEqual(['islem']);
    expect(afterLog.srs.reps).toBeGreaterThan(0);

    await Reviews.undo(applied.log.id);

    const restored = (await Questions.get(created.id))!;
    expect(restored.srs).toEqual(beforeSrs);
    expect(restored.mastery).toEqual(beforeMastery);
    expect(restored.stuckCount).toBe(0);
    expect(restored.errorTypes).toEqual([]);

    // Also ensure async buildDeck works cleanly with DB
    const deck = await buildDeck(
      {
        mode: 'due',
        filter: {},
        limit: 10,
        shuffle: false,
        blindSpotInjection: false,
        timer: 'stopwatch',
      },
      NOW,
    );
    expect(deck.some((c) => c.question.id === created.id)).toBe(true);
  });
});
