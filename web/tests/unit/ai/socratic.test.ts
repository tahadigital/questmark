import { describe, expect, it } from 'vitest';
import {
  canRevealFinalAnswer,
  getExposedFinalAnswer,
  getSocraticDotIndex,
  getVisibleSteps,
  initialSocraticState,
  socraticReducer,
} from '../../../src/ai';
import type { AiHintPack } from '../../../src/core/types';

const PACK: AiHintPack = {
  id: 'q1:offline:hintbank-v1',
  questionId: 'q1',
  providerId: 'offline',
  model: 'hintbank-v1',
  createdAt: 1_700_000_000_000,
  microHint: 'Bilinmeyene 20x verip kalan miktarı adım adım izle.',
  strategy: 'Paydaların ortak katını bütüne ata.',
  steps: [
    { title: 'Adım 1', body: 'Bütüne 20x diyelim.' },
    { title: 'Adım 2', body: '15x kalır, 6x harcanır, 9x kalır.' },
    { title: 'Adım 3', body: '9x = 27 ⇒ x = 3 ⇒ 20x = 60.' },
  ],
  finalAnswer: 'C) 60',
  distractorNote: 'B şıkkı kalanı değil bütünü alır.',
  takeaway: 'Kalanın kesri güncel miktardan alınır.',
  likelyErrorTypes: ['dikkat', 'islem'],
  concepts: ['Kesir problemleri'],
};

describe('Socratic Pure Reducer (§8.3, §13)', () => {
  it('NEVER reveals finalAnswer before the final step or explicit reveal', () => {
    // 1. idle
    let s = initialSocraticState();
    expect(canRevealFinalAnswer(s)).toBe(false);
    expect(getExposedFinalAnswer(s)).toBeNull();
    expect(getSocraticDotIndex(s)).toBe(0);

    // 2. loading
    s = socraticReducer(s, { type: 'OPEN' });
    expect(s.phase).toBe('loading');
    expect(canRevealFinalAnswer(s)).toBe(false);
    expect(getExposedFinalAnswer(s)).toBeNull();

    // 3. hint1 (Mikro İpucu)
    s = socraticReducer(s, { type: 'LOADED', pack: PACK, offline: true });
    expect(s.phase).toBe('hint1');
    expect(s.hintLevel).toBe(1);
    expect(canRevealFinalAnswer(s)).toBe(false);
    expect(getExposedFinalAnswer(s)).toBeNull();
    expect(getVisibleSteps(s)).toHaveLength(0);
    expect(getSocraticDotIndex(s)).toBe(1);

    // 4. hint2 (Strateji / Biraz daha ipucu)
    s = socraticReducer(s, { type: 'NEXT_HINT' });
    expect(s.phase).toBe('hint2');
    expect(s.hintLevel).toBe(2);
    expect(canRevealFinalAnswer(s)).toBe(false);
    expect(getExposedFinalAnswer(s)).toBeNull();
    expect(getVisibleSteps(s)).toHaveLength(0);
    expect(getSocraticDotIndex(s)).toBe(2);

    // 5. steps(0) — Step 1 of 3: STILL hidden!
    s = socraticReducer(s, { type: 'NEXT_HINT' });
    expect(s.phase).toBe('steps');
    expect(s.stepIndex).toBe(0);
    expect(s.hintLevel).toBe(3);
    expect(getVisibleSteps(s)).toHaveLength(1);
    expect(canRevealFinalAnswer(s)).toBe(false);
    expect(getExposedFinalAnswer(s)).toBeNull();
    expect(getSocraticDotIndex(s)).toBe(3);

    // 6. steps(1) — Step 2 of 3: STILL hidden!
    s = socraticReducer(s, { type: 'NEXT_STEP' });
    expect(s.stepIndex).toBe(1);
    expect(getVisibleSteps(s)).toHaveLength(2);
    expect(canRevealFinalAnswer(s)).toBe(false);
    expect(getExposedFinalAnswer(s)).toBeNull();

    // 7. steps(2) — Final step (3 of 3): NOW exposed!
    s = socraticReducer(s, { type: 'NEXT_STEP' });
    expect(s.stepIndex).toBe(2);
    expect(getVisibleSteps(s)).toHaveLength(3);
    expect(canRevealFinalAnswer(s)).toBe(true);
    expect(getExposedFinalAnswer(s)).toBe('C) 60');

    // 8. reveal -> reflect -> saved
    s = socraticReducer(s, { type: 'REVEAL_SOLUTION' });
    expect(s.phase).toBe('reveal');
    expect(getExposedFinalAnswer(s)).toBe('C) 60');
    expect(getSocraticDotIndex(s)).toBe(4);

    s = socraticReducer(s, { type: 'START_REFLECT' });
    expect(s.phase).toBe('reflect');
    s = socraticReducer(s, { type: 'SELECT_ERROR', errorType: 'islem' });
    s = socraticReducer(s, { type: 'SET_REFLECTION', text: '9x yerine 10x böldüm' });
    s = socraticReducer(s, { type: 'MARK_TAKEAWAY_ADDED' });
    expect(s.selectedErrorType).toBe('islem');
    expect(s.reflection).toBe('9x yerine 10x böldüm');
    expect(s.takeawayAdded).toBe(true);

    s = socraticReducer(s, { type: 'SAVED' });
    expect(s.phase).toBe('saved');
  });

  it('supports solvedAfterHint from hint1 (hintLevel=1) and hint2 (hintLevel=2)', () => {
    let s = socraticReducer(initialSocraticState(), { type: 'OPEN' });
    s = socraticReducer(s, { type: 'LOADED', pack: PACK, offline: false });

    const fromHint1 = socraticReducer(s, { type: 'SOLVED_AFTER_HINT' });
    expect(fromHint1.phase).toBe('reveal');
    expect(fromHint1.hintLevel).toBe(1);
    expect(fromHint1.solvedAfterHint).toBe(true);
    expect(canRevealFinalAnswer(fromHint1)).toBe(true);

    const h2 = socraticReducer(s, { type: 'NEXT_HINT' });
    const fromHint2 = socraticReducer(h2, { type: 'SOLVED_AFTER_HINT' });
    expect(fromHint2.phase).toBe('reveal');
    expect(fromHint2.hintLevel).toBe(2);
    expect(fromHint2.solvedAfterHint).toBe(true);
  });

  it('supports jumping directly from hint1 to step-by-step without exposing finalAnswer early', () => {
    let s = socraticReducer(initialSocraticState(), { type: 'OPEN' });
    s = socraticReducer(s, { type: 'LOADED', pack: PACK, offline: true });
    s = socraticReducer(s, { type: 'JUMP_TO_STEPS' });

    expect(s.phase).toBe('steps');
    expect(s.stepIndex).toBe(0);
    expect(s.hintLevel).toBe(3);
    expect(canRevealFinalAnswer(s)).toBe(false);
    expect(getExposedFinalAnswer(s)).toBeNull();
  });
});
