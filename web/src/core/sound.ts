// Zero-dependency Web Audio synthesizer + haptics engine for Questmark v5.5

export type SoundKind =
  | 'tap'
  | 'correct'
  | 'wrong'
  | 'combo'
  | 'quest'
  | 'celebrate'
  | 'shutter'
  | 'pop';

export type HapticPattern = 'light' | 'medium' | 'success' | 'error';

export interface PlaySoundOptions {
  combo?: number;
  force?: boolean;
}

export interface ToneStep {
  freq: number;
  endFreq?: number;
  delay: number; // seconds
  duration: number; // seconds
  type: OscillatorType;
  gain: number;
}

let audioCtx: AudioContext | null = null;
let cachedSoundEnabled: boolean | null = null;
let cachedHapticsEnabled: boolean | null = null;

export function setSoundEnabledCache(enabled: boolean): void {
  cachedSoundEnabled = enabled;
}

export function setHapticsEnabledCache(enabled: boolean): void {
  cachedHapticsEnabled = enabled;
}

export function isSoundEnabled(): boolean {
  if (cachedSoundEnabled !== null) return cachedSoundEnabled;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('qm_sound');
      if (raw !== null) return raw !== 'false';
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

export function isHapticsEnabled(): boolean {
  if (cachedHapticsEnabled !== null) return cachedHapticsEnabled;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('qm_haptics');
      if (raw !== null) return raw !== 'false';
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

/**
 * Computes a smooth musical pitch multiplier for combo streaks (clamped to 1..8).
 * Each combo step shifts pitch up by 1 semitone (2^(1/12)).
 */
export function comboPitchMultiplier(combo?: number): number {
  if (combo == null || !Number.isFinite(combo) || combo <= 1) return 1;
  const clamped = Math.min(8, Math.max(1, Math.floor(combo)));
  return Math.pow(2, (clamped - 1) / 12);
}

/**
 * Pure synthesizer recipe for each sound kind (exposed for deterministic testing).
 */
export function getSoundRecipe(kind: SoundKind, combo?: number): ToneStep[] {
  const mult = kind === 'correct' || kind === 'combo' ? comboPitchMultiplier(combo) : 1;

  switch (kind) {
    case 'tap':
      return [
        { freq: 340, endFreq: 490, delay: 0, duration: 0.038, type: 'triangle', gain: 0.075 },
      ];
    case 'pop':
      return [
        { freq: 420, endFreq: 760, delay: 0, duration: 0.065, type: 'sine', gain: 0.11 },
      ];
    case 'shutter':
      return [
        { freq: 1350, endFreq: 320, delay: 0, duration: 0.032, type: 'triangle', gain: 0.12 },
        { freq: 920, endFreq: 210, delay: 0.042, duration: 0.028, type: 'square', gain: 0.06 },
      ];
    case 'correct':
      return [
        { freq: 523.25 * mult, delay: 0, duration: 0.11, type: 'sine', gain: 0.14 },
        { freq: 659.25 * mult, delay: 0.075, duration: 0.17, type: 'triangle', gain: 0.15 },
      ];
    case 'combo':
      return [
        { freq: 523.25 * mult, delay: 0, duration: 0.09, type: 'sine', gain: 0.13 },
        { freq: 659.25 * mult, delay: 0.065, duration: 0.1, type: 'sine', gain: 0.14 },
        { freq: 783.99 * mult, delay: 0.13, duration: 0.2, type: 'triangle', gain: 0.16 },
      ];
    case 'wrong':
      return [
        { freq: 245, endFreq: 210, delay: 0, duration: 0.11, type: 'triangle', gain: 0.13 },
        { freq: 195, endFreq: 162, delay: 0.1, duration: 0.16, type: 'triangle', gain: 0.12 },
      ];
    case 'quest':
      return [
        { freq: 523.25, delay: 0, duration: 0.09, type: 'sine', gain: 0.13 },
        { freq: 659.25, delay: 0.07, duration: 0.09, type: 'sine', gain: 0.14 },
        { freq: 783.99, delay: 0.14, duration: 0.1, type: 'triangle', gain: 0.15 },
        { freq: 1046.5, delay: 0.21, duration: 0.26, type: 'triangle', gain: 0.17 },
      ];
    case 'celebrate':
      return [
        { freq: 523.25, delay: 0, duration: 0.09, type: 'sine', gain: 0.13 },
        { freq: 659.25, delay: 0.07, duration: 0.09, type: 'sine', gain: 0.14 },
        { freq: 783.99, delay: 0.14, duration: 0.1, type: 'sine', gain: 0.15 },
        { freq: 987.77, delay: 0.21, duration: 0.11, type: 'triangle', gain: 0.15 },
        { freq: 1046.5, delay: 0.29, duration: 0.3, type: 'triangle', gain: 0.18 },
      ];
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playSound(kind: SoundKind, opts?: PlaySoundOptions): void {
  if (!opts?.force && !isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const steps = getSoundRecipe(kind, opts?.combo);
    const baseTime = ctx.currentTime + 0.005;

    for (const step of steps) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = baseTime + step.delay;
      const end = start + step.duration;

      osc.type = step.type;
      osc.frequency.setValueAtTime(step.freq, start);
      if (step.endFreq && step.endFreq !== step.freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, step.endFreq), end);
      }

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(step.gain, start + Math.min(0.014, step.duration * 0.3));
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(end + 0.02);
    }
  } catch {
    // Ignore audio context errors in restricted / headless environments
  }
}

const HAPTIC_PATTERNS: Record<HapticPattern, number | number[]> = {
  light: 10,
  medium: 20,
  success: [14, 34, 24],
  error: [28, 38, 28],
};

export function triggerHaptic(pattern: HapticPattern = 'light'): void {
  if (!isHapticsEnabled()) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(HAPTIC_PATTERNS[pattern]);
    }
  } catch {
    // Ignore vibration errors on unsupported platforms
  }
}

/**
 * Reset cached audio/preference state (for unit tests).
 */
export function _resetSoundEngineForTests(): void {
  cachedSoundEnabled = null;
  cachedHapticsEnabled = null;
  audioCtx = null;
}
