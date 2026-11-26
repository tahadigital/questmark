import { newId } from '../core/ids';
import { DAY_MS } from '../core/time';
import type {
  ErrorType,
  FsrsRating,
  Mastery,
  Question,
  ReviewLog,
  Settings,
  SrsState,
  Stage1Outcome,
  Understanding,
} from '../core/types';
import { examDateEpochMs, scheduleSrs } from './fsrs';

export interface RatingInput {
  outcome: Stage1Outcome;
  understanding: Understanding | null;
  hintLevel: 0 | 1 | 2 | 3;
  solvedAfterHint?: boolean;
  /** Whether the user viewed the solution before attempting / during assistance */
  solutionAssisted?: boolean;
  durationMs: number;
  srsState: SrsState['state'];
  exam: Question['exam'];
  pressureSecondsPerQuestion: Settings['pressureSecondsPerQuestion'];
}

export interface RatingDecision {
  rating: FsrsRating | 0;
  intervalCapDays?: number;
  effectiveUnderstanding: Understanding | null;
  guardrailApplied: boolean;
  reason: string;
}

/**
 * Pure, deterministic §5.5 + §14 A11 rating mapping table.
 *
 * Anti-illusion guardrail (A11):
 * Any hint-assisted or solution-assisted solve can NEVER receive a Good (3) or Easy (4) jump.
 *
 * | Stage 1 | Stage 2 | Hint used | FSRS rating | Extra |
 * |---|---|---|---|---|
 * | right (solved) | tam | 0 | Easy (4) if duration <= target*0.6 and state=Review, else Good (3) | tamStreak++ |
 * | right (solved) | kismen | – | Hard (2) | tamStreak=0 |
 * | right (solved) | ezber | – | Hard (2) + cap 3d | tamStreak=0 |
 * | left (stuck) | any | <=1 & solvedAfterHint | Hard (2) + cap 2d | understanding forced >= kismen |
 * | left (stuck) | any | >=2 or !solvedAfterHint | Again (1) | lapses++ (FSRS) |
 * | up / down | – | – | 0 (no SRS change) | bookmark / skip |
 */
export function resolveRating(input: RatingInput): RatingDecision {
  const { outcome, understanding, hintLevel, solvedAfterHint, solutionAssisted, durationMs, srsState } =
    input;

  if (outcome === 'bookmark' || outcome === 'skip') {
    return {
      rating: 0,
      effectiveUnderstanding: null,
      guardrailApplied: false,
      reason: outcome === 'bookmark' ? 'Kitap seçkisine eklendi' : 'Pas geçildi',
    };
  }

  if (outcome === 'stuck') {
    if (hintLevel <= 1 && solvedAfterHint) {
      const forcedUnderstanding: Understanding = understanding === 'ezber' ? 'ezber' : 'kismen';
      return {
        rating: 2, // Hard
        intervalCapDays: 2,
        effectiveUnderstanding: forcedUnderstanding,
        guardrailApplied: true,
        reason: 'İpucuyla çözüldü — tekrar aralığı en fazla 2 gün',
      };
    }
    return {
      rating: 1, // Again
      effectiveUnderstanding: understanding ?? 'ezber',
      guardrailApplied: hintLevel > 0,
      reason: 'Takıldım — kısa sürede tekrar sorulacak',
    };
  }

  // outcome === 'solved' (swipe right)
  const effective = understanding ?? 'kismen';

  // Anti-illusion guardrail: if hints or solution were opened before/during solve,
  // never allow a Good (3) or Easy (4) jump!
  if (hintLevel > 0 || solutionAssisted) {
    const forcedUnderstanding: Understanding = effective === 'ezber' ? 'ezber' : 'kismen';
    const cap = forcedUnderstanding === 'ezber' ? 3 : 2;
    return {
      rating: 2, // Hard
      intervalCapDays: cap,
      effectiveUnderstanding: forcedUnderstanding,
      guardrailApplied: true,
      reason: 'İpucu/çözüm desteğiyle çözüldü — sahte ustalık koruması aktif',
    };
  }

  if (effective === 'tam') {
    const targetSec = input.pressureSecondsPerQuestion[input.exam] ?? 75;
    const targetMs = targetSec * 1000;
    const isFastReview = srsState === 2 && durationMs > 0 && durationMs <= targetMs * 0.6;
    return {
      rating: isFastReview ? 4 : 3,
      effectiveUnderstanding: 'tam',
      guardrailApplied: false,
      reason: isFastReview ? 'Hızlı ve tam kavrama (Kolay)' : 'Tam kavrama (İyi)',
    };
  }

  if (effective === 'kismen') {
    return {
      rating: 2,
      effectiveUnderstanding: 'kismen',
      guardrailApplied: false,
      reason: 'Kısmen kavrandı (Zor)',
    };
  }

  // effective === 'ezber'
  return {
    rating: 2,
    intervalCapDays: 3,
    effectiveUnderstanding: 'ezber',
    guardrailApplied: true,
    reason: 'Ezber/kırılgan bilgi — aralık en fazla 3 gün',
  };
}

export interface ApplyReviewInput {
  sessionId: string;
  outcome: Stage1Outcome;
  understanding: Understanding | null;
  hintLevel: 0 | 1 | 2 | 3;
  solvedAfterHint?: boolean;
  solutionAssisted?: boolean;
  durationMs: number;
  isBlindSpot: boolean;
  errorType: ErrorType | null;
  toggleBookmark?: boolean;
}

export interface AppliedReviewResult {
  decision: RatingDecision;
  nextSrs: SrsState;
  nextMastery: Mastery;
  nextErrorTypes: ErrorType[];
  nextBookmarked: 0 | 1;
  nextStuckCount: number;
  blindSpotCaught: boolean;
  log: ReviewLog;
}

function clampBlindSpotDue(candidateMs: number, examDate: string | undefined, now: number): number {
  const examMs = examDateEpochMs(examDate);
  if (examMs !== null && examMs > now && candidateMs >= examMs) {
    return Math.max(now, examMs - DAY_MS);
  }
  return candidateMs;
}

/**
 * Computes next SRS, next Mastery (including Kör Nokta pass/catch updates),
 * errorTypes, bookmarked, stuckCount, and a full ReviewLog with prevSrs/prevMastery for Undo.
 */
export function applyReviewOutcome(
  question: Question,
  input: ApplyReviewInput,
  settings: Pick<
    Settings,
    'desiredRetention' | 'examDate' | 'blindSpotMinGapDays' | 'pressureSecondsPerQuestion'
  >,
  now: number = Date.now(),
): AppliedReviewResult {
  const prevSrs: SrsState = { ...question.srs };
  const prevMastery: Mastery = { ...question.mastery };

  const decision = resolveRating({
    outcome: input.outcome,
    understanding: input.understanding,
    hintLevel: input.hintLevel,
    solvedAfterHint: input.solvedAfterHint,
    solutionAssisted: input.solutionAssisted,
    durationMs: input.durationMs,
    srsState: question.srs.state,
    exam: question.exam,
    pressureSecondsPerQuestion: settings.pressureSecondsPerQuestion,
  });

  // Next SRS
  const nextSrs: SrsState =
    decision.rating === 0
      ? { ...prevSrs }
      : scheduleSrs(prevSrs, decision.rating, settings, now, decision.intervalCapDays);

  // Next Mastery
  const nextMastery: Mastery = { ...prevMastery };
  const minGapMs = Math.max(1, settings.blindSpotMinGapDays || 7) * DAY_MS;
  let blindSpotCaught = false;

  if (decision.rating !== 0) {
    nextMastery.lastOutcome = input.outcome;
    nextMastery.lastUnderstanding = decision.effectiveUnderstanding;

    // Rolling average duration
    if (input.durationMs > 0) {
      nextMastery.avgDurationMs =
        prevMastery.avgDurationMs == null
          ? Math.round(input.durationMs)
          : Math.round(prevMastery.avgDurationMs * 0.7 + input.durationMs * 0.3);
    }

    const passedTam = input.outcome === 'solved' && decision.effectiveUnderstanding === 'tam';

    if (passedTam) {
      nextMastery.tamStreak = prevMastery.tamStreak + 1;
      nextMastery.lastTamAt = now;
    } else {
      nextMastery.tamStreak = 0;
    }

    if (input.isBlindSpot) {
      nextMastery.blindSpotChecks = prevMastery.blindSpotChecks + 1;
      if (passedTam) {
        // Kör Nokta pass: push next blind-spot check out clamp(1.5 * S, 14d, 120d)
        const stabilityDays = Math.max(1, nextSrs.stability || prevSrs.stability || 14);
        const gapDays = Math.max(14, Math.min(120, 1.5 * stabilityDays));
        nextMastery.blindSpotDueAt = clampBlindSpotDue(
          now + Math.round(gapDays * DAY_MS),
          settings.examDate,
          now,
        );
      } else {
        // Kör Nokta catch!
        blindSpotCaught = true;
        nextMastery.blindSpotCatches = prevMastery.blindSpotCatches + 1;
        nextMastery.blindSpotDueAt = null;
      }
    } else if (passedTam) {
      // Initial or refreshed blindSpotDueAt when earning 'tam'
      const stabilityDays = Math.max(1, nextSrs.stability || 7);
      const initialGapMs = Math.max(minGapMs, Math.round(0.8 * stabilityDays * DAY_MS));
      if (prevMastery.blindSpotDueAt == null || prevMastery.lastUnderstanding !== 'tam') {
        nextMastery.blindSpotDueAt = clampBlindSpotDue(now + initialGapMs, settings.examDate, now);
      }
    } else {
      // Non-tam outcome clears blind-spot eligibility until 'tam' is earned again
      nextMastery.blindSpotDueAt = null;
    }
  } else if (input.outcome === 'bookmark' || input.outcome === 'skip') {
    // Bookmark/skip do not disturb SRS or mastery streaks
  }

  // Error types: prepend most recent, deduplicate
  let nextErrorTypes = [...question.errorTypes];
  if (input.errorType) {
    nextErrorTypes = [input.errorType, ...nextErrorTypes.filter((e) => e !== input.errorType)];
  }

  // Bookmark flag
  let nextBookmarked: 0 | 1 = question.bookmarked;
  if (input.outcome === 'bookmark') {
    nextBookmarked = input.toggleBookmark ? (question.bookmarked === 1 ? 0 : 1) : 1;
  }

  // Stuck count
  const nextStuckCount =
    input.outcome === 'stuck' ? question.stuckCount + 1 : question.stuckCount;

  const log: ReviewLog = {
    id: newId(),
    questionId: question.id,
    sessionId: input.sessionId,
    at: now,
    outcome: input.outcome,
    understanding: decision.effectiveUnderstanding,
    rating: decision.rating,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    hintLevel: input.hintLevel,
    isBlindSpot: input.isBlindSpot ? 1 : 0,
    errorType: input.errorType,
    prevSrs,
    prevMastery,
  };

  return {
    decision,
    nextSrs,
    nextMastery,
    nextErrorTypes,
    nextBookmarked,
    nextStuckCount,
    blindSpotCaught,
    log,
  };
}

/**
 * Formats a short Turkish preview string of the next scheduled interval (e.g., "10 dk", "2 gün", "14 gün").
 */
export function formatNextInterval(next: SrsState, now: number = Date.now()): string {
  const diffMs = Math.max(0, next.due - now);
  if (diffMs < 60_000) return '< 1 dk';
  if (diffMs < 3_600_000) return `${Math.max(1, Math.round(diffMs / 60_000))} dk`;
  if (diffMs < DAY_MS) return `${Math.max(1, Math.round(diffMs / 3_600_000))} sa`;
  const days = Math.max(1, Math.round(diffMs / DAY_MS));
  if (days < 30) return `${days} gün`;
  const months = (days / 30).toFixed(1).replace(/\.0$/, '');
  return `${months} ay`;
}
