import { create } from 'zustand';
import type {
  Choice,
  DeckOptions,
  ErrorType,
  Question,
  SessionStats,
  Stage1Outcome,
  Understanding,
} from '../../core/types';
import type { DeckCard } from '../../scheduler';

export type ReviewStage = 'loading' | 'empty' | 'front' | 'socratic' | 'solution' | 'summary';
export type SegmentStatus = 'none' | 'solved' | 'stuck' | 'bookmark' | 'skip';

export interface UndoEntry {
  logId: string | null;
  cardIndex: number;
  card: DeckCard;
  outcome: Stage1Outcome;
  understanding: Understanding | null;
  wasRequeued: boolean;
  prevSegments: SegmentStatus[];
  prevStats: SessionStats;
  prevStuckIds: string[];
  prevTotalDurationMs: number;
  prevReviewedCount: number;
}

export interface ReviewSessionState {
  sessionId: string | null;
  options: DeckOptions | null;
  cards: DeckCard[];
  index: number;
  stage: ReviewStage;
  segments: SegmentStatus[];
  stats: SessionStats;
  undoStack: UndoEntry[];
  requeuedIds: Record<string, true>;
  stuckCardIds: string[];
  cardStartedAt: number;
  totalDurationMs: number;
  reviewedCount: number;

  // Per-card transient state
  pendingOutcome: 'solved' | 'stuck' | null;
  hintLevel: 0 | 1 | 2 | 3;
  solvedAfterHint: boolean;
  solutionAssisted: boolean;
  socraticErrorType: ErrorType | null;
  socraticReflection: string;
  answerPick: { choice: Choice; correct: boolean } | null;

  // View tools
  dimPaper: boolean;
  scratchpadOpen: boolean;
  zoomMode: boolean;

  // Actions
  startLoaded(sessionId: string, options: DeckOptions, cards: DeckCard[]): void;
  setStage(stage: ReviewStage): void;
  beginSolved(): void;
  beginStuck(): void;
  openHintFromFront(): void;
  recordSocraticResult(r: {
    hintLevel: 0 | 1 | 2 | 3;
    solvedAfterHint: boolean;
    errorType: ErrorType | null;
    reflection: string;
  }): void;
  markSolutionAssisted(): void;
  setAnswerPick(pick: { choice: Choice; correct: boolean } | null): void;
  toggleDimPaper(): void;
  setScratchpadOpen(open: boolean): void;
  toggleZoomMode(): void;
  patchCardQuestion(questionId: string, patch: Partial<Question>): void;
  advanceAfterCommit(params: {
    logId: string | null;
    outcome: Stage1Outcome;
    understanding: Understanding | null;
    durationMs: number;
    blindSpotChecked: boolean;
    blindSpotCaught: boolean;
    requeueOnSkip?: boolean;
    advanceCard?: boolean;
  }): { finished: boolean; finalStats: SessionStats };
  popUndo(): UndoEntry | null;
  reset(): void;
}

export function emptyStats(total = 0): SessionStats {
  return {
    total,
    solved: 0,
    stuck: 0,
    bookmarked: 0,
    skipped: 0,
    tam: 0,
    kismen: 0,
    ezber: 0,
    blindSpotChecks: 0,
    blindSpotCatches: 0,
  };
}

function resetCardTransient() {
  return {
    pendingOutcome: null as 'solved' | 'stuck' | null,
    hintLevel: 0 as 0 | 1 | 2 | 3,
    solvedAfterHint: false,
    solutionAssisted: false,
    socraticErrorType: null as ErrorType | null,
    socraticReflection: '',
    answerPick: null as { choice: Choice; correct: boolean } | null,
    scratchpadOpen: false,
    zoomMode: false,
    cardStartedAt: Date.now(),
  };
}

export const useSessionStore = create<ReviewSessionState>((set, get) => ({
  sessionId: null,
  options: null,
  cards: [],
  index: 0,
  stage: 'loading',
  segments: [],
  stats: emptyStats(0),
  undoStack: [],
  requeuedIds: {},
  stuckCardIds: [],
  cardStartedAt: Date.now(),
  totalDurationMs: 0,
  reviewedCount: 0,

  pendingOutcome: null,
  hintLevel: 0,
  solvedAfterHint: false,
  solutionAssisted: false,
  socraticErrorType: null,
  socraticReflection: '',
  answerPick: null,

  dimPaper: false,
  scratchpadOpen: false,
  zoomMode: false,

  startLoaded(sessionId, options, cards) {
    set({
      sessionId,
      options,
      cards,
      index: 0,
      stage: cards.length > 0 ? 'front' : 'empty',
      segments: cards.map(() => 'none'),
      stats: emptyStats(cards.length),
      undoStack: [],
      requeuedIds: {},
      stuckCardIds: [],
      totalDurationMs: 0,
      reviewedCount: 0,
      ...resetCardTransient(),
    });
  },

  setStage(stage) {
    set({ stage });
  },

  beginSolved() {
    set({
      pendingOutcome: 'solved',
      stage: 'solution',
      scratchpadOpen: false,
      zoomMode: false,
    });
  },

  beginStuck() {
    set({
      pendingOutcome: 'stuck',
      stage: 'socratic',
      scratchpadOpen: false,
      zoomMode: false,
    });
  },

  openHintFromFront() {
    set({
      pendingOutcome: get().pendingOutcome ?? 'stuck',
      stage: 'socratic',
      scratchpadOpen: false,
      zoomMode: false,
    });
  },

  recordSocraticResult(r) {
    set({
      hintLevel: r.hintLevel,
      solvedAfterHint: r.solvedAfterHint,
      socraticErrorType: r.errorType,
      socraticReflection: r.reflection,
      stage: 'solution',
    });
  },

  markSolutionAssisted() {
    set({ solutionAssisted: true });
  },

  setAnswerPick(pick) {
    set({ answerPick: pick });
  },

  toggleDimPaper() {
    set((s) => ({ dimPaper: !s.dimPaper }));
  },

  setScratchpadOpen(open) {
    set({ scratchpadOpen: open, zoomMode: open ? false : get().zoomMode });
  },

  toggleZoomMode() {
    set((s) => ({ zoomMode: !s.zoomMode, scratchpadOpen: !s.zoomMode ? false : s.scratchpadOpen }));
  },

  patchCardQuestion(questionId, patch) {
    set((s) => ({
      cards: s.cards.map((c) =>
        c.question.id === questionId ? { ...c, question: { ...c.question, ...patch } } : c,
      ),
    }));
  },

  advanceAfterCommit(params) {
    const s = get();
    const card = s.cards[s.index];
    if (!card) {
      return { finished: true, finalStats: s.stats };
    }

    const prevSegments = [...s.segments];
    const prevStats: SessionStats = { ...s.stats };
    const prevStuckIds = [...s.stuckCardIds];
    const prevTotalDurationMs = s.totalDurationMs;
    const prevReviewedCount = s.reviewedCount;

    const nextStats: SessionStats = { ...s.stats };
    const nextSegments = [...s.segments];
    let nextCards = s.cards;
    const nextRequeued = { ...s.requeuedIds };
    let wasRequeued = false;

    if (params.outcome === 'solved') {
      nextStats.solved += 1;
      nextSegments[s.index] = 'solved';
    } else if (params.outcome === 'stuck') {
      nextStats.stuck += 1;
      nextSegments[s.index] = 'stuck';
    } else if (params.outcome === 'bookmark') {
      nextStats.bookmarked += 1;
      nextSegments[s.index] = 'bookmark';
    } else if (params.outcome === 'skip') {
      nextStats.skipped += 1;
      nextSegments[s.index] = 'skip';
      // §5.3: requeue at end of deck once (max 1 requeue)
      if (params.requeueOnSkip !== false && !nextRequeued[card.question.id]) {
        nextRequeued[card.question.id] = true;
        nextCards = [...s.cards, card];
        nextSegments.push('none');
        nextStats.total = nextCards.length;
        wasRequeued = true;
      }
    }

    if (params.understanding === 'tam') nextStats.tam += 1;
    else if (params.understanding === 'kismen') nextStats.kismen += 1;
    else if (params.understanding === 'ezber') nextStats.ezber += 1;

    if (params.blindSpotChecked) nextStats.blindSpotChecks += 1;
    if (params.blindSpotCaught) nextStats.blindSpotCatches += 1;

    const nextStuckIds =
      params.outcome === 'stuck' && !s.stuckCardIds.includes(card.question.id)
        ? [...s.stuckCardIds, card.question.id]
        : s.stuckCardIds;

    const shouldAdvance = params.advanceCard !== false;
    const nextIndex = shouldAdvance ? s.index + 1 : s.index;
    const finished = shouldAdvance && nextIndex >= nextCards.length;

    const undoEntry: UndoEntry = {
      logId: params.logId,
      cardIndex: s.index,
      card,
      outcome: params.outcome,
      understanding: params.understanding,
      wasRequeued,
      prevSegments,
      prevStats,
      prevStuckIds,
      prevTotalDurationMs,
      prevReviewedCount,
    };

    set({
      cards: nextCards,
      index: finished ? s.index : nextIndex,
      stage: finished ? 'summary' : shouldAdvance ? 'front' : s.stage,
      segments: nextSegments,
      stats: nextStats,
      requeuedIds: nextRequeued,
      stuckCardIds: nextStuckIds,
      totalDurationMs:
        params.outcome === 'solved' || params.outcome === 'stuck'
          ? s.totalDurationMs + Math.max(0, params.durationMs)
          : s.totalDurationMs,
      reviewedCount:
        params.outcome === 'solved' || params.outcome === 'stuck'
          ? s.reviewedCount + 1
          : s.reviewedCount,
      undoStack: [...s.undoStack, undoEntry],
      ...(shouldAdvance && !finished ? resetCardTransient() : {}),
    });

    return { finished, finalStats: nextStats };
  },

  popUndo() {
    const s = get();
    if (s.undoStack.length === 0) return null;
    const last = s.undoStack[s.undoStack.length - 1];
    const nextStack = s.undoStack.slice(0, -1);

    let nextCards = s.cards;
    const nextRequeued = { ...s.requeuedIds };
    if (last.wasRequeued && nextCards.length > 0) {
      nextCards = nextCards.slice(0, -1);
      delete nextRequeued[last.card.question.id];
    }

    // Restore card snapshot in place
    nextCards = nextCards.map((c, idx) => (idx === last.cardIndex ? last.card : c));

    set({
      cards: nextCards,
      index: last.cardIndex,
      stage: 'front',
      segments: last.prevSegments,
      stats: last.prevStats,
      stuckCardIds: last.prevStuckIds,
      requeuedIds: nextRequeued,
      totalDurationMs: last.prevTotalDurationMs,
      reviewedCount: last.prevReviewedCount,
      undoStack: nextStack,
      ...resetCardTransient(),
    });

    return last;
  },

  reset() {
    set({
      sessionId: null,
      options: null,
      cards: [],
      index: 0,
      stage: 'loading',
      segments: [],
      stats: emptyStats(0),
      undoStack: [],
      requeuedIds: {},
      stuckCardIds: [],
      totalDurationMs: 0,
      reviewedCount: 0,
      ...resetCardTransient(),
    });
  },
}));
