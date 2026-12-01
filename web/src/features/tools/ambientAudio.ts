/**
 * 100% offline synthetic WebAudio API ambient focus noise generator.
 * Zero external audio files; gracefully no-ops when AudioContext is unavailable.
 */

export type AmbientMode = 'off' | 'rain' | 'library';

export interface AmbientModeMeta {
  id: AmbientMode;
  label: string;
  description: string;
}

export const AMBIENT_MODES: AmbientModeMeta[] = [
  { id: 'off', label: 'Sessiz', description: 'Ortam sesi kapalı' },
  { id: 'rain', label: 'Yağmur', description: 'Yumuşak pembe gürültülü yağmur sesi' },
  { id: 'library', label: 'Kütüphane', description: 'Sıcak kahverengi gürültülü kütüphane uğultusu' },
];

type AudioContextCtor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export function isAmbientAudioSupported(): boolean {
  return resolveAudioContextCtor() !== null;
}

function clampVolume(v: number): number {
  if (!Number.isFinite(v)) return 0.35;
  return Math.min(1, Math.max(0, v));
}

/**
 * Generates a loopable stereo AudioBuffer with gentle cross-faded edges so looping never clicks.
 */
function buildNoiseBuffer(ctx: AudioContext, kind: 'rain' | 'library'): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44_100;
  const durationSec = 4;
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const fadeSamples = Math.min(2048, Math.floor(length * 0.04));

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);

    if (kind === 'rain') {
      // Paul Kellet refined pink noise filter for airy rain sheen
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.065;
        b6 = white * 0.115926;
        // Subtle slow modulation to evoke organic rainfall cadence
        const swell = 0.92 + 0.08 * Math.sin((2 * Math.PI * i) / length + ch * 1.4);
        data[i] = Math.max(-1, Math.min(1, pink * swell));
      }
    } else {
      // Leaky-integrated warm brown noise for calm library room tone
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = Math.max(-1, Math.min(1, lastOut * 2.6));
      }
    }

    // Seamless circular crossfade at loop boundary to prevent pops
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      const blended = data[tailIdx] * (1 - t) + data[i] * t;
      data[i] = blended;
      data[tailIdx] = blended;
    }
  }

  return buffer;
}

export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private mode: AmbientMode = 'off';
  private volume = 0.35;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;

  isSupported(): boolean {
    return isAmbientAudioSupported();
  }

  getMode(): AmbientMode {
    return this.mode;
  }

  getVolume(): number {
    return this.volume;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private clearStopTimer(): void {
    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
  }

  private teardownSourceImmediate(): void {
    this.clearStopTimer();
    try {
      this.source?.stop();
    } catch {
      // already stopped
    }
    try {
      this.source?.disconnect();
      this.filter?.disconnect();
      this.gain?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    this.source = null;
    this.filter = null;
    this.gain = null;
  }

  async setMode(nextMode: AmbientMode): Promise<boolean> {
    if (nextMode === 'off') {
      this.stop();
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      this.mode = 'off';
      return false;
    }

    if (this.mode === nextMode && this.source) {
      try {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          await ctx.resume();
        }
      } catch {
        // ignore resume errors
      }
      return true;
    }

    this.teardownSourceImmediate();

    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        await ctx.resume();
      }

      const buffer = buildNoiseBuffer(ctx, nextMode);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (nextMode === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 1150;
        filter.Q.value = 0.45;
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        filter.Q.value = 0.7;
      }

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const targetGain = this.effectiveGain(nextMode);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(targetGain, now + 0.35);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(now);

      this.source = source;
      this.filter = filter;
      this.gain = gain;
      this.mode = nextMode;
      return true;
    } catch {
      this.teardownSourceImmediate();
      this.mode = 'off';
      return false;
    }
  }

  private effectiveGain(mode: AmbientMode): number {
    // Keep rain and library perceived loudness calm and comfortable
    const scale = mode === 'rain' ? 0.52 : 0.44;
    return Math.max(0.0001, this.volume * scale);
  }

  setVolume(nextVolume: number): void {
    this.volume = clampVolume(nextVolume);
    if (!this.ctx || !this.gain || this.mode === 'off') return;
    try {
      const now = this.ctx.currentTime;
      if (typeof this.gain.gain.cancelScheduledValues === 'function') {
        this.gain.gain.cancelScheduledValues(now);
      }
      this.gain.gain.setValueAtTime(Math.max(0.0001, this.gain.gain.value), now);
      this.gain.gain.linearRampToValueAtTime(this.effectiveGain(this.mode), now + 0.12);
    } catch {
      // ignore audio param errors
    }
  }

  stop(): void {
    this.mode = 'off';
    if (!this.ctx || !this.gain || !this.source) {
      this.teardownSourceImmediate();
      return;
    }

    const oldSource = this.source;
    const oldFilter = this.filter;
    const oldGain = this.gain;
    this.source = null;
    this.filter = null;
    this.gain = null;

    try {
      const now = this.ctx.currentTime;
      if (typeof oldGain.gain.cancelScheduledValues === 'function') {
        oldGain.gain.cancelScheduledValues(now);
      }
      oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
      oldGain.gain.linearRampToValueAtTime(0.0001, now + 0.22);
      this.clearStopTimer();
      this.stopTimer = setTimeout(() => {
        this.stopTimer = null;
        try {
          oldSource.stop();
        } catch {
          // ignore
        }
        try {
          oldSource.disconnect();
          oldFilter?.disconnect();
          oldGain.disconnect();
        } catch {
          // ignore
        }
      }, 260);
    } catch {
      try {
        oldSource.stop();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Plays a soft warm chord chime when a focus block naturally finishes.
   * No-ops cleanly if AudioContext is unavailable.
   */
  playCompletionChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const freqs = [523.25, 659.25, 783.99]; // C5 - E5 - G5
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        g.gain.setValueAtTime(0.0001, now + idx * 0.09);
        g.gain.linearRampToValueAtTime(0.06, now + idx * 0.09 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.75);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.8);
      });
    } catch {
      // ignore chime errors
    }
  }

  dispose(): void {
    this.teardownSourceImmediate();
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      try {
        if (typeof ctx.close === 'function') {
          void ctx.close();
        }
      } catch {
        // ignore close errors
      }
    }
    this.mode = 'off';
  }
}

export function createAmbientAudioEngine(): AmbientAudioEngine {
  return new AmbientAudioEngine();
}
