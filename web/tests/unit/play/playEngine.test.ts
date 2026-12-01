import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../src/core/db/db';
import { emptyMastery, GameScores, newSrs } from '../../../src/core/db/repos';
import type { GoldenRuleItem } from '../../../src/core/goldenRules';
import { subjectById } from '../../../src/core/taxonomy/subjects';
import type { Question } from '../../../src/core/types';
import { MATCH_DECKS, TRAP_STATEMENTS } from '../../../src/features/play/knowledgeBank';
import {
  buildFlashHuntQuestions,
  buildInstantsFeed,
  buildTrapBlitzQueue,
  computeMatchRoundScore,
  drawMatchRound,
  filterTrapStatements,
  scoreFlashHuntAnswer,
  scoreInstantsSwipe,
  scoreTrapBlitzAnswer,
} from '../../../src/features/play/playEngine';

function makeSeededRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeRule(idx: number, overrides: Partial<GoldenRuleItem> = {}): GoldenRuleItem {
  return {
    id: `q-${idx}:question`,
    questionId: `q-${idx}`,
    exam: idx % 2 === 0 ? 'TYT' : 'AYT',
    subjectId: idx % 2 === 0 ? 'tyt-mat' : 'ayt-mat',
    topicId: idx % 2 === 0 ? 'tyt-mat-mutlak-deger' : 'ayt-mat-turev',
    rule: `Kişisel altın kural #${idx}: Köklü ve türev sorularında işaret tablosunu mutlaka çiz.`,
    source: 'question',
    sourceLabel: 'Kişisel Altın Kural',
    updatedAt: 1_730_000_000_000 + idx * 1000,
    tags: [`etiket-${idx}`],
    intent: 'kalip_tuzak',
    bookmarked: 0,
    stuckCount: 1,
    questionNo: idx,
    sourceName: '3D Deneme',
    ...overrides,
  };
}

function makeQuestion(idx: number, overrides: Partial<Question> = {}): Question {
  const now = 1_730_000_000_000 + idx * 1000;
  return {
    id: `q-${idx}`,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: 'tyt-mat-mutlak-deger',
    intent: 'yanlis',
    denemeId: null,
    questionNo: idx,
    source: '3D Yayınları',
    imageIds: [`blob-q-${idx}`],
    solutionImageIds: [],
    audioNoteId: null,
    correctAnswer: 'C',
    userAnswer: 'B',
    note: `Soru ${idx} notu: Çift kök mutlak değer çıkar.`,
    aiNote: '',
    goldenRule: `Kural ${idx}: √(x²) = |x|`,
    tags: ['mutlak-deger'],
    errorTypes: ['kavram'],
    difficulty: 3,
    bookmarked: 0,
    stuckCount: 1,
    favorite: 0,
    archived: 0,
    srs: newSrs(now),
    mastery: emptyMastery(),
    ...overrides,
  };
}

describe('Questmark v3.0 Play Arcade — Knowledge Bank, Play Engine & GameScores Persistence', () => {
  beforeEach(async () => {
    await db.gameScores.clear();
  });

  describe('knowledgeBank integrity (48 traps + 50 match pairs)', () => {
    it('contains exactly 48 verified TRAP_STATEMENTS (25 Doğru / 23 Tuzak) with unique IDs and valid subjects', () => {
      expect(TRAP_STATEMENTS).toHaveLength(48);

      const trueCount = TRAP_STATEMENTS.filter((t) => t.isTrue).length;
      const falseCount = TRAP_STATEMENTS.filter((t) => !t.isTrue).length;
      expect(trueCount).toBe(25);
      expect(falseCount).toBe(23);

      const ids = new Set(TRAP_STATEMENTS.map((t) => t.id));
      expect(ids.size).toBe(48);

      for (const item of TRAP_STATEMENTS) {
        expect(item.statement.trim().length).toBeGreaterThan(15);
        expect(item.explanation.trim().length).toBeGreaterThan(15);
        expect(item.trapTag.trim().length).toBeGreaterThan(2);
        expect(subjectById(item.subjectId)).toBeDefined();
      }

      expect(filterTrapStatements(TRAP_STATEMENTS, 'ALL')).toHaveLength(48);
      expect(filterTrapStatements(TRAP_STATEMENTS, 'TYT')).toHaveLength(26);
      expect(filterTrapStatements(TRAP_STATEMENTS, 'AYT')).toHaveLength(22);
    });

    it('contains exactly 5 MATCH_DECKS × 10 pairs = 50 unique pairs with valid subjects', () => {
      expect(MATCH_DECKS).toHaveLength(5);

      const deckIds = new Set(MATCH_DECKS.map((d) => d.id));
      expect(deckIds.size).toBe(5);

      const allPairIds = new Set<string>();
      let totalPairs = 0;

      for (const deck of MATCH_DECKS) {
        expect(deck.pairs).toHaveLength(10);
        expect(subjectById(deck.subjectId)).toBeDefined();

        const leftSet = new Set<string>();
        const rightSet = new Set<string>();
        for (const pair of deck.pairs) {
          allPairIds.add(pair.id);
          leftSet.add(pair.left.trim());
          rightSet.add(pair.right.trim());
          expect(pair.left.trim().length).toBeGreaterThan(0);
          expect(pair.right.trim().length).toBeGreaterThan(0);
          totalPairs += 1;
        }
        expect(leftSet.size).toBe(10);
        expect(rightSet.size).toBe(10);
      }

      expect(totalPairs).toBe(50);
      expect(allPairIds.size).toBe(50);
    });
  });

  describe('buildInstantsFeed & scoreInstantsSwipe', () => {
    it('mixes personal GoldenRuleItems with ÖSYM traps and concept cards into a unique feed', () => {
      const userRules = [makeRule(1), makeRule(2), makeRule(3), makeRule(4), makeRule(5)];
      const feed = buildInstantsFeed(userRules, TRAP_STATEMENTS, MATCH_DECKS, 10, makeSeededRng(7));

      expect(feed).toHaveLength(10);
      expect(new Set(feed.map((c) => c.id)).size).toBe(10);

      const ruleCards = feed.filter((c) => c.kind === 'golden_rule');
      const trapCards = feed.filter((c) => c.kind === 'trap');
      const conceptCards = feed.filter((c) => c.kind === 'concept');

      expect(ruleCards.length).toBeGreaterThanOrEqual(3);
      expect(trapCards.length).toBeGreaterThanOrEqual(2);
      expect(conceptCards.length).toBeGreaterThanOrEqual(2);

      for (const card of feed) {
        expect(card.frontText.trim().length).toBeGreaterThan(0);
        expect(card.backText.trim().length).toBeGreaterThan(0);
      }
    });

    it('falls back seamlessly to traps and concepts when user has zero Golden Rules', () => {
      const feed = buildInstantsFeed([], TRAP_STATEMENTS, MATCH_DECKS, 10, makeSeededRng(11));

      expect(feed).toHaveLength(10);
      expect(feed.every((c) => c.kind !== 'golden_rule')).toBe(true);
      expect(feed.some((c) => c.kind === 'trap')).toBe(true);
      expect(feed.some((c) => c.kind === 'concept')).toBe(true);
      expect(buildInstantsFeed([], TRAP_STATEMENTS, MATCH_DECKS, 0)).toEqual([]);
    });

    it('scales Instants swipe combo multiplier (×1 → ×2 → ×3 → ×5) and resets on swipe left', () => {
      expect(scoreInstantsSwipe(0, true)).toEqual({ nextStreak: 1, multiplier: 1, delta: 100 });
      expect(scoreInstantsSwipe(1, true)).toEqual({ nextStreak: 2, multiplier: 2, delta: 200 });
      expect(scoreInstantsSwipe(4, true)).toEqual({ nextStreak: 5, multiplier: 3, delta: 300 });
      expect(scoreInstantsSwipe(7, true)).toEqual({ nextStreak: 8, multiplier: 5, delta: 500 });
      expect(scoreInstantsSwipe(7, false)).toEqual({ nextStreak: 0, multiplier: 1, delta: 0 });
    });
  });

  describe('scoreTrapBlitzAnswer & buildTrapBlitzQueue', () => {
    it('applies exact combo multipliers (×1, ×2 at ≥3, ×3 at ≥6) and resets on mistake', () => {
      expect(scoreTrapBlitzAnswer(0, true)).toEqual({ nextStreak: 1, multiplier: 1, delta: 100 });
      expect(scoreTrapBlitzAnswer(1, true)).toEqual({ nextStreak: 2, multiplier: 1, delta: 100 });
      expect(scoreTrapBlitzAnswer(2, true)).toEqual({ nextStreak: 3, multiplier: 2, delta: 200 });
      expect(scoreTrapBlitzAnswer(4, true)).toEqual({ nextStreak: 5, multiplier: 2, delta: 200 });
      expect(scoreTrapBlitzAnswer(5, true)).toEqual({ nextStreak: 6, multiplier: 3, delta: 300 });
      expect(scoreTrapBlitzAnswer(9, true)).toEqual({ nextStreak: 10, multiplier: 3, delta: 300 });
      expect(scoreTrapBlitzAnswer(6, false)).toEqual({ nextStreak: 0, multiplier: 1, delta: 0 });
    });

    it('shuffles without mutating the source array and respects exam filters', () => {
      const beforeIds = TRAP_STATEMENTS.map((t) => t.id);
      const tytQueue = buildTrapBlitzQueue(TRAP_STATEMENTS, 'TYT', makeSeededRng(99));
      const aytQueue = buildTrapBlitzQueue(TRAP_STATEMENTS, 'AYT', makeSeededRng(99));

      expect(TRAP_STATEMENTS.map((t) => t.id)).toEqual(beforeIds);
      expect(tytQueue).toHaveLength(26);
      expect(tytQueue.every((t) => t.exam === 'TYT')).toBe(true);
      expect(aytQueue).toHaveLength(22);
      expect(aytQueue.every((t) => t.exam === 'AYT')).toBe(true);
    });
  });

  describe('drawMatchRound & computeMatchRoundScore', () => {
    it('draws 5 shuffled left/right tiles preserving exact pair IDs and supports round-2 exclusion', () => {
      const deck = MATCH_DECKS[0];
      const round1 = drawMatchRound(deck, 5, undefined, makeSeededRng(21));

      expect(round1.deckId).toBe(deck.id);
      expect(round1.pairs).toHaveLength(5);
      expect(round1.leftTiles).toHaveLength(5);
      expect(round1.rightTiles).toHaveLength(5);

      const leftPairIds = new Set(round1.leftTiles.map((t) => t.pairId));
      const rightPairIds = new Set(round1.rightTiles.map((t) => t.pairId));
      expect(leftPairIds).toEqual(rightPairIds);
      expect(leftPairIds.size).toBe(5);

      // Should not be trivially aligned row-for-row
      const allAligned = round1.leftTiles.every(
        (tile, i) => tile.pairId === round1.rightTiles[i].pairId,
      );
      expect(allAligned).toBe(false);

      // Round 2 excluding round 1 pairs yields the remaining 5 unseen pairs
      const round2 = drawMatchRound(deck, 5, leftPairIds, makeSeededRng(22));
      expect(round2.pairs).toHaveLength(5);
      for (const p of round2.pairs) {
        expect(leftPairIds.has(p.id)).toBe(false);
      }
    });

    it('computes match round accuracy and speed-weighted score', () => {
      const perfectFast = computeMatchRoundScore(5, 0, 15);
      const messySlow = computeMatchRoundScore(5, 5, 55);
      expect(perfectFast.accuracy).toBe(100);
      expect(messySlow.accuracy).toBe(50);
      expect(perfectFast.score).toBeGreaterThan(messySlow.score);
      expect(messySlow.score).toBeGreaterThanOrEqual(100);
    });
  });

  describe('buildFlashHuntQuestions & scoreFlashHuntAnswer', () => {
    it('builds 4-choice prompts from personal Vault (rules + questions) and fills remainder from MATCH_DECKS', () => {
      const userRules = [makeRule(1), makeRule(2), makeRule(3), makeRule(4), makeRule(5)];
      const userQuestions = [
        makeQuestion(1),
        makeQuestion(2),
        makeQuestion(6, { correctAnswer: 'D', userAnswer: 'A' }),
        makeQuestion(7, { deletedAt: 1_730_000_000_000 }), // deleted — must be excluded
        makeQuestion(8, { archived: 1 }), // archived — must be excluded
      ];

      const cards = buildFlashHuntQuestions(
        userQuestions,
        userRules,
        MATCH_DECKS,
        8,
        makeSeededRng(101),
      );

      expect(cards).toHaveLength(8);
      expect(cards.some((c) => c.source === 'vault_rule')).toBe(true);
      expect(cards.some((c) => c.source === 'vault_question')).toBe(true);
      expect(cards.some((c) => c.source === 'bank')).toBe(true);
      expect(cards.some((c) => c.questionId === 'q-7' || c.questionId === 'q-8')).toBe(false);

      for (const card of cards) {
        expect(card.options).toHaveLength(4);
        expect(card.options.filter((o) => o.isCorrect)).toHaveLength(1);
        const labels = new Set(card.options.map((o) => o.label));
        expect(labels.size).toBe(4);
      }
    });

    it('falls back 100% cleanly to MATCH_DECKS when Vault is empty or has <4 rules', () => {
      const cards = buildFlashHuntQuestions(
        [],
        [makeRule(1), makeRule(2)], // fewer than 4 rules
        MATCH_DECKS,
        8,
        makeSeededRng(303),
      );

      expect(cards).toHaveLength(8);
      expect(cards.every((c) => c.source === 'bank')).toBe(true);
      for (const card of cards) {
        expect(card.options).toHaveLength(4);
        expect(card.options.filter((o) => o.isCorrect)).toHaveLength(1);
        expect(new Set(card.options.map((o) => o.label)).size).toBe(4);
      }
    });

    it('awards speed + streak bonus on correct answers and resets on wrong/timeout', () => {
      const fastHit = scoreFlashHuntAnswer(2, 12, true);
      const slowHit = scoreFlashHuntAnswer(0, 2, true);
      const miss = scoreFlashHuntAnswer(4, 10, false);

      expect(fastHit.nextStreak).toBe(3);
      expect(fastHit.delta).toBe(100 + 120 + 50);
      expect(slowHit.delta).toBe(100 + 20);
      expect(miss).toEqual({ nextStreak: 0, delta: 0 });
    });
  });

  describe('GameScores Dexie persistence across all 4 modes', () => {
    it('records and queries personal bests and recent history for instants, trap_blitz, memory_match, and flash_hunt', async () => {
      const r1 = await GameScores.record({
        mode: 'instants',
        score: 1400,
        accuracy: 90,
        bestStreak: 6,
        totalCards: 10,
        durationSec: 48,
        detail: 'Kişisel Kurallar + ÖSYM',
        createdAt: 1_731_000_001_000,
      });
      const r2 = await GameScores.record({
        mode: 'trap_blitz',
        score: 2100,
        accuracy: 85,
        bestStreak: 7,
        totalCards: 14,
        durationSec: 60,
        detail: 'Tümü Tuzak Sprinti',
        createdAt: 1_731_000_002_000,
      });
      const r3 = await GameScores.record({
        mode: 'memory_match',
        score: 1030,
        accuracy: 100,
        bestStreak: 5,
        totalCards: 5,
        durationSec: 25,
        detail: 'Edebiyat Eser ↔ Yazar',
        createdAt: 1_731_000_003_000,
      });
      const r4 = await GameScores.record({
        mode: 'flash_hunt',
        score: 1580,
        accuracy: 88,
        bestStreak: 5,
        totalCards: 8,
        durationSec: 54,
        detail: 'ÖSYM Bilgi Bankası',
        createdAt: 1_731_000_004_000,
      });
      const r5 = await GameScores.record({
        mode: 'instants',
        score: 2200,
        accuracy: 100,
        bestStreak: 10,
        totalCards: 10,
        durationSec: 41,
        detail: 'ÖSYM Instants Karması',
        createdAt: 1_731_000_005_000,
      });

      const best = await GameScores.bestByMode();
      expect(best.instants?.id).toBe(r5.id);
      expect(best.trap_blitz?.id).toBe(r2.id);
      expect(best.memory_match?.id).toBe(r3.id);
      expect(best.flash_hunt?.id).toBe(r4.id);

      const recent = await GameScores.listRecent(6);
      expect(recent.map((r) => r.id)).toEqual([r5.id, r4.id, r3.id, r2.id, r1.id]);
      expect(recent[0].detail).toBe('ÖSYM Instants Karması');
    });
  });
});
