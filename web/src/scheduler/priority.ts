import { INTENT_LABELS } from '../core/taxonomy/labels';
import { DAY_MS } from '../core/time';
import type { Priority, Question } from '../core/types';
import { computeRetrievability } from './fsrs';

/**
 * Continuous priority score (§5.6):
 * R = FSRS retrievability now
 * score = 2*(1-R) + 1.0*[lastOutcome=stuck] + 0.6*[lastU=ezber] + 0.35*[lastU=kismen]
 *       + 0.4*[intent=kalip_tuzak] + 0.15*min(lapses, 4) + 0.5*[overdue > 2d]
 */
export function priorityScore(q: Question, now: number = Date.now()): number {
  if (q.srs.state === 0) {
    // New cards: yanlis gets higher priority than others
    let s = q.intent === 'yanlis' ? 1.35 : q.intent === 'kalip_tuzak' ? 1.1 : 0.75;
    if (q.difficulty != null && q.difficulty >= 4) s += 0.15;
    return Number(s.toFixed(4));
  }

  const r = computeRetrievability(q.srs, now);
  const overdueDays = (now - q.srs.due) / DAY_MS;

  const score =
    2 * (1 - r) +
    (q.mastery.lastOutcome === 'stuck' ? 1.0 : 0) +
    (q.mastery.lastUnderstanding === 'ezber' ? 0.6 : 0) +
    (q.mastery.lastUnderstanding === 'kismen' ? 0.35 : 0) +
    (q.intent === 'kalip_tuzak' ? 0.4 : 0) +
    0.15 * Math.min(q.srs.lapses, 4) +
    (overdueDays > 2 ? 0.5 : 0);

  return Number(score.toFixed(4));
}

/**
 * Priority band (§5.6):
 * New cards -> 'yuksek' if intent='yanlis' else 'normal'
 * Reviewed cards -> score >= 2.0: acil | >= 1.2: yuksek | >= 0.5: normal | else: dusuk
 */
export function priorityOf(q: Question, now: number = Date.now()): Priority {
  if (q.srs.state === 0) {
    return q.intent === 'yanlis' ? 'yuksek' : 'normal';
  }
  const score = priorityScore(q, now);
  if (score >= 2.0) return 'acil';
  if (score >= 1.2) return 'yuksek';
  if (score >= 0.5) return 'normal';
  return 'dusuk';
}

/**
 * Checks whether a question qualifies as a "Kronik Hata" (leech).
 * §4 / §14 A5: lapses >= 4 or stuckCount >= 3 (configurable minThreshold default 3).
 */
export function isLeech(q: Question, minStuck = 3): boolean {
  return q.srs.lapses >= 4 || q.stuckCount >= minStuck || q.srs.lapses >= minStuck;
}

/**
 * Human-readable Turkish reason explaining why a card is in the deck (§5.8).
 */
export function cardReason(q: Question, isBlindSpot: boolean, now: number = Date.now()): string {
  if (isBlindSpot) return 'Kör nokta kontrolü';
  if (q.srs.lapses >= 4 || q.stuckCount >= 3) {
    return `Kronik hata (${Math.max(q.stuckCount, q.srs.lapses)} takılma)`;
  }
  if (q.srs.state === 0) {
    return q.intent === 'yanlis' ? 'Yeni yanlış soru' : `Yeni · ${INTENT_LABELS[q.intent]}`;
  }
  const overdueDays = Math.floor((now - q.srs.due) / DAY_MS);
  if (overdueDays >= 1) {
    return `Vadesi ${overdueDays} gün geçti`;
  }
  if (q.srs.due <= now) {
    return 'Bugün tekrar vadesi';
  }
  if (q.intent === 'kalip_tuzak') {
    return 'Kalıp / Tuzak';
  }
  if (q.mastery.lastOutcome === 'stuck') {
    return 'Son tekrarda takıldın';
  }
  if (q.mastery.lastUnderstanding === 'ezber') {
    return 'Ezber / pekiştirme';
  }
  return 'Planlı tekrar';
}
