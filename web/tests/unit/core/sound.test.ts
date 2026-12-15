import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _resetSoundEngineForTests,
  comboPitchMultiplier,
  getSoundRecipe,
  isHapticsEnabled,
  isSoundEnabled,
  playSound,
  setHapticsEnabledCache,
  setSoundEnabledCache,
  triggerHaptic,
  type SoundKind,
} from '../../../src/core/sound';

const ALL_KINDS: SoundKind[] = [
  'tap',
  'correct',
  'wrong',
  'combo',
  'quest',
  'celebrate',
  'shutter',
  'pop',
];

describe('v5.5 Web Audio & Haptics Engine (sound.ts)', () => {
  beforeEach(() => {
    _resetSoundEngineForTests();
    localStorage.clear();
  });

  afterEach(() => {
    _resetSoundEngineForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('computes comboPitchMultiplier with semitone scaling clamped to 1..8', () => {
    expect(comboPitchMultiplier(undefined)).toBe(1);
    expect(comboPitchMultiplier(0)).toBe(1);
    expect(comboPitchMultiplier(1)).toBe(1);
    expect(comboPitchMultiplier(NaN)).toBe(1);

    const c2 = comboPitchMultiplier(2);
    const c5 = comboPitchMultiplier(5);
    const c8 = comboPitchMultiplier(8);
    const c20 = comboPitchMultiplier(20);

    expect(c2).toBeCloseTo(Math.pow(2, 1 / 12), 6);
    expect(c5).toBeGreaterThan(c2);
    expect(c8).toBeGreaterThan(c5);
    expect(c20).toBe(c8);
  });

  it('returns valid tone recipes for every SoundKind and scales pitch on correct/combo', () => {
    for (const kind of ALL_KINDS) {
      const steps = getSoundRecipe(kind);
      expect(steps.length).toBeGreaterThanOrEqual(1);
      for (const s of steps) {
        expect(s.freq).toBeGreaterThan(20);
        expect(s.duration).toBeGreaterThan(0);
        expect(s.gain).toBeGreaterThan(0);
      }
    }

    const baseCorrect = getSoundRecipe('correct', 1);
    const hotCorrect = getSoundRecipe('correct', 4);
    expect(hotCorrect[0].freq).toBeGreaterThan(baseCorrect[0].freq);

    const baseCombo = getSoundRecipe('combo', 1);
    const hotCombo = getSoundRecipe('combo', 6);
    expect(hotCombo[2].freq).toBeGreaterThan(baseCombo[2].freq);

    // Non-combo sounds keep constant pitch regardless of combo arg
    expect(getSoundRecipe('tap', 5)[0].freq).toBe(getSoundRecipe('tap', 1)[0].freq);
    expect(getSoundRecipe('wrong', 5)[0].freq).toBe(getSoundRecipe('wrong', 1)[0].freq);
  });

  it('is completely safe when AudioContext is unavailable or sound/haptics are disabled', () => {
    expect(isSoundEnabled()).toBe(true);
    expect(isHapticsEnabled()).toBe(true);

    // Safe no-op in jsdom where AudioContext is undefined
    expect(() => playSound('celebrate')).not.toThrow();
    expect(() => playSound('correct', { combo: 3, force: true })).not.toThrow();

    // Respects cached sound setting
    const createOsc = vi.fn(() => ({
      type: 'sine',
      frequency: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }));
    const createGain = vi.fn(() => ({
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }));
    class MockAudioContext {
      state: AudioContextState = 'running';
      currentTime = 0;
      destination = {};
      createOscillator = createOsc;
      createGain = createGain;
      resume = vi.fn(async () => {});
    }
    vi.stubGlobal('AudioContext', MockAudioContext);

    setSoundEnabledCache(false);
    expect(isSoundEnabled()).toBe(false);
    playSound('correct', { combo: 2 });
    expect(createOsc).not.toHaveBeenCalled();

    // force: true plays even when disabled (e.g. Dene button)
    playSound('correct', { combo: 2, force: true });
    expect(createOsc).toHaveBeenCalledTimes(2);

    // Respects haptics toggle
    const vibrateMock = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: vibrateMock,
    });
    setHapticsEnabledCache(false);
    triggerHaptic('success');
    expect(vibrateMock).not.toHaveBeenCalled();

    setHapticsEnabledCache(true);
    triggerHaptic('success');
    expect(vibrateMock).toHaveBeenCalledTimes(1);
  });
});
