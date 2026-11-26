import type { SocraticAction, SocraticState } from './types';

export function initialSocraticState(): SocraticState {
  return {
    phase: 'idle',
    pack: null,
    offline: false,
    error: null,
    stepIndex: 0,
    hintLevel: 0,
    solvedAfterHint: false,
    selectedErrorType: null,
    reflection: '',
    takeawayAdded: false,
  };
}

/**
 * Pure Socratic state machine reducer (§8.3).
 *
 * Guarantees:
 * - Progression is strictly user-initiated: hint1 -> hint2 -> steps(0..n-1) -> reveal -> reflect -> saved.
 * - `finalAnswer` is NEVER exposed before the step-by-step level reaches its final step or explicit reveal!
 */
export function socraticReducer(state: SocraticState, action: SocraticAction): SocraticState {
  switch (action.type) {
    case 'RESET':
      return initialSocraticState();

    case 'OPEN':
      return {
        ...initialSocraticState(),
        phase: 'loading',
      };

    case 'LOADED':
      return {
        ...state,
        phase: 'hint1',
        pack: action.pack,
        offline: action.offline,
        error: action.error ?? null,
        stepIndex: 0,
        hintLevel: 1,
        solvedAfterHint: false,
      };

    case 'NEXT_HINT': {
      if (state.phase === 'hint1') {
        return {
          ...state,
          phase: 'hint2',
          hintLevel: 2,
        };
      }
      if (state.phase === 'hint2') {
        return {
          ...state,
          phase: 'steps',
          stepIndex: 0,
          hintLevel: 3,
        };
      }
      return state;
    }

    case 'JUMP_TO_STEPS': {
      if (state.phase === 'hint1' || state.phase === 'hint2') {
        return {
          ...state,
          phase: 'steps',
          stepIndex: 0,
          hintLevel: 3,
        };
      }
      return state;
    }

    case 'NEXT_STEP': {
      if (state.phase !== 'steps' || !state.pack) return state;
      const lastIdx = Math.max(0, state.pack.steps.length - 1);
      if (state.stepIndex < lastIdx) {
        return {
          ...state,
          stepIndex: state.stepIndex + 1,
          hintLevel: 3,
        };
      }
      return state;
    }

    case 'SOLVED_AFTER_HINT': {
      if (state.phase === 'hint1') {
        return {
          ...state,
          phase: 'reveal',
          hintLevel: 1,
          solvedAfterHint: true,
        };
      }
      if (state.phase === 'hint2') {
        return {
          ...state,
          phase: 'reveal',
          hintLevel: 2,
          solvedAfterHint: true,
        };
      }
      return state;
    }

    case 'REVEAL_SOLUTION': {
      if (state.phase === 'idle' || state.phase === 'loading') return state;
      const nextHintLevel = state.phase === 'steps' ? 3 : state.hintLevel;
      return {
        ...state,
        phase: 'reveal',
        hintLevel: nextHintLevel,
      };
    }

    case 'START_REFLECT': {
      if (state.phase === 'idle' || state.phase === 'loading') return state;
      return {
        ...state,
        phase: 'reflect',
      };
    }

    case 'SELECT_ERROR':
      return {
        ...state,
        selectedErrorType: action.errorType,
      };

    case 'SET_REFLECTION':
      return {
        ...state,
        reflection: action.text,
      };

    case 'MARK_TAKEAWAY_ADDED':
      return {
        ...state,
        takeawayAdded: true,
      };

    case 'SAVED':
      return {
        ...state,
        phase: 'saved',
      };

    default:
      return state;
  }
}

/**
 * Security/Pedagogy Invariant:
 * Returns true ONLY when the student has progressed to the final step of the step-by-step guide
 * OR explicitly triggered solution reveal / reflection.
 * NEVER returns true during idle, loading, hint1, hint2, or intermediate steps.
 */
export function canRevealFinalAnswer(state: SocraticState): boolean {
  if (!state.pack) return false;
  if (state.phase === 'reveal' || state.phase === 'reflect' || state.phase === 'saved') {
    return true;
  }
  if (state.phase === 'steps') {
    const lastIdx = Math.max(0, state.pack.steps.length - 1);
    return state.stepIndex >= lastIdx;
  }
  return false;
}

/**
 * Safe accessor for `finalAnswer`: returns null whenever `canRevealFinalAnswer(state)` is false.
 */
export function getExposedFinalAnswer(state: SocraticState): string | null {
  if (!canRevealFinalAnswer(state)) return null;
  return state.pack?.finalAnswer ?? null;
}

/**
 * Returns only the steps unlocked so far.
 */
export function getVisibleSteps(state: SocraticState): { title: string; body: string }[] {
  if (!state.pack) return [];
  if (state.phase === 'steps') {
    return state.pack.steps.slice(0, state.stepIndex + 1);
  }
  if (
    (state.phase === 'reveal' || state.phase === 'reflect' || state.phase === 'saved') &&
    state.hintLevel >= 3
  ) {
    return state.pack.steps;
  }
  return [];
}

/**
 * Maps current phase to 4 progress dots (1..4).
 */
export function getSocraticDotIndex(state: SocraticState): 0 | 1 | 2 | 3 | 4 {
  switch (state.phase) {
    case 'idle':
    case 'loading':
      return 0;
    case 'hint1':
      return 1;
    case 'hint2':
      return 2;
    case 'steps':
      return 3;
    case 'reveal':
    case 'reflect':
    case 'saved':
      return 4;
  }
}
