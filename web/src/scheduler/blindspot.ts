import { DAY_MS } from '../core/time';
import type { Question } from '../core/types';
import { computeRetrievability } from './fsrs';

export interface BlindSpotConfig {
  minGapDays?: number;
  ratio?: number;
  /** Optional deterministic RNG returning [0, 1) for tests */
  rng?: () => number;
}

/**
 * Kör Nokta eligibility (§5.7):
 * - not deleted / not archived
 * - mastery.lastUnderstanding === 'tam'
 * - srs.state === 2 (Review)
 * - srs.lastReview !== null && now - lastReview >= minGapDays
 * - mastery.blindSpotDueAt !== null && now >= mastery.blindSpotDueAt
 */
export function isBlindSpotEligible(
  q: Question,
  now: number = Date.now(),
  minGapDays: number = 7,
): boolean {
  if (q.deletedAt !== null || q.archived === 1) return false;
  if (q.mastery.lastUnderstanding !== 'tam') return false;
  if (q.srs.state !== 2) return false;
  if (q.srs.lastReview === null) return false;
  const gapMs = Math.max(1, minGapDays) * DAY_MS;
  if (now - q.srs.lastReview < gapMs) return false;
  if (q.mastery.blindSpotDueAt === null) return false;
  return now >= q.mastery.blindSpotDueAt;
}

/**
 * Kör Nokta priority score (§5.7):
 * bs = (1 - R) * (1 + 0.5*[intent=kalip_tuzak] + 0.3*min(lapses, 3)) * (1 + 0.6*catchRate)
 * with optional ±10% jitter for tie-breaking.
 */
export function blindSpotScore(
  q: Question,
  now: number = Date.now(),
  rng?: () => number,
): number {
  const r = computeRetrievability(q.srs, now);
  // Ensure even high-R cards have a tiny positive base so multipliers still rank them
  const base = Math.max(0.02, 1 - r);
  const intentBoost = q.intent === 'kalip_tuzak' ? 0.5 : 0;
  const lapseBoost = 0.3 * Math.min(q.srs.lapses, 3);
  const catchRate = q.mastery.blindSpotCatches / Math.max(1, q.mastery.blindSpotChecks);
  const raw = base * (1 + intentBoost + lapseBoost) * (1 + 0.6 * catchRate);
  if (!rng) return raw;
  const jitter = 0.9 + rng() * 0.2; // ±10%
  return raw * jitter;
}

/**
 * Selects eligible Kör Nokta questions sorted descending by blind-spot score.
 */
export function selectBlindSpotCandidates(
  questions: Question[],
  now: number = Date.now(),
  cfg: BlindSpotConfig = {},
): Question[] {
  const minGap = cfg.minGapDays ?? 7;
  const eligible = questions.filter((q) => isBlindSpotEligible(q, now, minGap));
  const scored = eligible.map((q) => ({ q, score: blindSpotScore(q, now, cfg.rng) }));
  scored.sort((a, b) => b.score - a.score || a.q.id.localeCompare(b.q.id));
  return scored.map((item) => item.q);
}

/**
 * Computes evenly spaced insertion indices for k blind-spot cards into a deck of length N:
 * - NEVER in the first 2 slots (index >= 2)
 * - NEVER adjacent (gap >= 2 between final positions)
 */
export function computeBlindSpotPositions(mainDeckLen: number, count: number): number[] {
  if (mainDeckLen < 2 || count <= 0) return [];

  // In a final array of length mainDeckLen + k, slots 0 and 1 are reserved for main cards.
  // Maximum non-adjacent blind-spot cards we can fit at indices >= 2:
  // If we place them at final indices 2, 4, 6, ... we need at least 1 main card between each pair
  // (plus 2 main cards before index 2), so maxFit = max(0, mainDeckLen - 1) if k<=mainDeckLen-1.
  // Specifically, placing a BS card after main index m (for m >= 2, distinct m values)
  // guarantees final positions are separated by >= 1 main card (never adjacent) AND >= index 2!
  const availableSlots = Math.max(0, mainDeckLen - 1); // after main index 2..mainDeckLen
  const k = Math.min(count, availableSlots);
  if (k <= 0) return [];

  // Spread k insertion anchors evenly across [2 .. mainDeckLen]
  const start = 2;
  const end = mainDeckLen;
  const span = end - start;
  const anchors: number[] = [];

  if (k === 1) {
    anchors.push(Math.min(end, Math.max(start, Math.floor(start + span / 2))));
  } else {
    for (let i = 0; i < k; i++) {
      // Strictly increasing integers in [2 .. mainDeckLen]
      const raw = start + Math.round(((i + 0.5) / k) * span);
      const minAllowed = i === 0 ? start : anchors[i - 1] + 1;
      const maxAllowed = end - (k - 1 - i);
      anchors.push(Math.max(minAllowed, Math.min(maxAllowed, raw)));
    }
  }

  return anchors;
}

/**
 * Injects eligible Kör Nokta cards into a built main deck (§5.7):
 * - k = round(N * ratio), min 1 if any eligible and N >= 6
 * - Never duplicates cards already in the main deck
 * - Never placed in the first 2 slots (index 0 or 1)
 * - Never placed adjacent to each other
 */
export function injectBlindSpots<T extends { question: Question; isBlindSpot: boolean }>(
  mainDeck: T[],
  candidates: Question[],
  makeCard: (q: Question) => T,
  ratio: number = 0.12,
): T[] {
  const n = mainDeck.length;
  if (n < 2 || ratio <= 0 || candidates.length === 0) return mainDeck;

  const existingIds = new Set(mainDeck.map((c) => c.question.id));
  const fresh = candidates.filter((q) => !existingIds.has(q.id));
  if (fresh.length === 0) return mainDeck;

  let desired = Math.round(n * Math.min(0.3, Math.max(0, ratio)));
  if (desired === 0 && n >= 6) {
    desired = 1;
  }
  if (desired <= 0) return mainDeck;

  const k = Math.min(desired, fresh.length);
  const anchors = computeBlindSpotPositions(n, k);
  if (anchors.length === 0) return mainDeck;

  const result: T[] = [];
  let bsIdx = 0;

  for (let i = 0; i <= n; i++) {
    if (bsIdx < anchors.length && anchors[bsIdx] === i) {
      result.push(makeCard(fresh[bsIdx]));
      bsIdx++;
    }
    if (i < n) {
      result.push(mainDeck[i]);
    }
  }

  return result;
}
