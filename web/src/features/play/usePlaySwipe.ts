import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { platform } from '../../core/platform';

export type PlaySwipeDir = 'left' | 'right';

export interface UsePlaySwipeOptions {
  disabled?: boolean;
  haptics?: boolean;
  reduceMotion?: boolean;
  onSwipe(dir: PlaySwipeDir): void;
  onTap?(): void;
  onHoldChange?(holding: boolean): void;
}

interface Sample {
  x: number;
  t: number;
}

const MOVE_THRESHOLD_PX = 8;
const COMMIT_RATIO = 0.25;
const FLING_VELOCITY = 0.45; // px/ms
const HOLD_DELAY_MS = 180;

/**
 * Silky horizontal pointer-event swipe physics for YKS Instants & Trap Blitz:
 * - Supports left/right Tinder/Instants swipe with rotation + red/emerald glow ratio
 * - Distinguishes crisp taps (<8px travel) for card answer reveal without swipe conflict
 * - Supports hold-to-pause (Instagram Stories feel) while pointer is pressed still
 * - Honors reduced motion and fires tactile haptics on threshold cross & commit
 */
export function usePlaySwipe({
  disabled = false,
  haptics = true,
  reduceMotion = false,
  onSwipe,
  onTap,
  onHoldChange,
}: UsePlaySwipeOptions) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startRef = useRef<{ x: number; y: number; w: number }>({ x: 0, y: 0, w: 360 });
  const axisRef = useRef<'none' | 'x' | 'y'>('none');
  const movedRef = useRef(false);
  const samplesRef = useRef<Sample[]>([]);
  const thresholdHitRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const flyTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdingRef = useRef(false);
  const flyingRef = useRef(false);

  const [drag, setDrag] = useState<{
    dx: number;
    dragging: boolean;
    dir: PlaySwipeDir | null;
    progress: number;
    flyingDir: PlaySwipeDir | null;
  }>({
    dx: 0,
    dragging: false,
    dir: null,
    progress: 0,
    flyingDir: null,
  });

  const clearHold = useCallback(() => {
    if (holdTimerRef.current != null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdingRef.current) {
      holdingRef.current = false;
      onHoldChange?.(false);
    }
  }, [onHoldChange]);

  useEffect(() => {
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      if (flyTimerRef.current != null) window.clearTimeout(flyTimerRef.current);
      if (holdTimerRef.current != null) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const prefersReduced =
    reduceMotion ||
    (typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-reduce-motion') === 'true') ||
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const commitFly = useCallback(
    (dir: PlaySwipeDir) => {
      if (flyingRef.current) return;
      flyingRef.current = true;
      clearHold();
      if (flyTimerRef.current != null) window.clearTimeout(flyTimerRef.current);
      if (haptics) {
        platform.haptic(dir === 'right' ? 'success' : 'warning');
      }

      const vw = typeof window !== 'undefined' ? window.innerWidth : 480;
      const tx = prefersReduced ? 0 : dir === 'right' ? Math.min(vw * 1.1, 560) : -Math.min(vw * 1.1, 560);

      setDrag({
        dx: tx,
        dragging: false,
        dir,
        progress: 1,
        flyingDir: dir,
      });

      const delay = prefersReduced ? 90 : 200;
      flyTimerRef.current = window.setTimeout(() => {
        flyingRef.current = false;
        setDrag({
          dx: 0,
          dragging: false,
          dir: null,
          progress: 0,
          flyingDir: null,
        });
        onSwipe(dir);
      }, delay);
    },
    [clearHold, haptics, onSwipe, prefersReduced],
  );

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (disabled || flyingRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, input, textarea, select, a, [data-no-swipe="true"]')) {
        return;
      }

      const rect = cardRef.current?.getBoundingClientRect();
      startRef.current = {
        x: e.clientX,
        y: e.clientY,
        w: rect?.width || 360,
      };
      pointerIdRef.current = e.pointerId;
      axisRef.current = 'none';
      movedRef.current = false;
      thresholdHitRef.current = false;
      samplesRef.current = [{ x: e.clientX, t: performance.now() }];

      if (onHoldChange) {
        holdTimerRef.current = window.setTimeout(() => {
          if (pointerIdRef.current === e.pointerId && !movedRef.current) {
            holdingRef.current = true;
            onHoldChange(true);
          }
        }, HOLD_DELAY_MS);
      }

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events in tests may not provide an active pointer id
      }

      setDrag((prev) => ({ ...prev, dragging: true }));
    },
    [disabled, onHoldChange],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (pointerIdRef.current !== e.pointerId || disabled || flyingRef.current) return;

      const rawDx = e.clientX - startRef.current.x;
      const rawDy = e.clientY - startRef.current.y;
      const dist = Math.hypot(rawDx, rawDy);

      if (!movedRef.current && dist >= MOVE_THRESHOLD_PX) {
        movedRef.current = true;
        clearHold();
      }

      const now = performance.now();
      samplesRef.current.push({ x: e.clientX, t: now });
      const cutoff = now - 85;
      while (samplesRef.current.length > 2 && samplesRef.current[0].t < cutoff) {
        samplesRef.current.shift();
      }

      if (axisRef.current === 'none') {
        if (dist < MOVE_THRESHOLD_PX) return;
        axisRef.current = Math.abs(rawDx) >= Math.abs(rawDy) * 0.9 ? 'x' : 'y';
      }

      if (axisRef.current !== 'x') return;

      const dir: PlaySwipeDir = rawDx >= 0 ? 'right' : 'left';
      const progress = Math.min(1, Math.abs(rawDx) / (startRef.current.w * COMMIT_RATIO));

      if (progress >= 1 && !thresholdHitRef.current) {
        thresholdHitRef.current = true;
        if (haptics) platform.haptic('light');
      } else if (progress < 0.85 && thresholdHitRef.current) {
        thresholdHitRef.current = false;
      }

      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        setDrag({
          dx: rawDx,
          dragging: true,
          dir,
          progress,
          flyingDir: null,
        });
      });
    },
    [clearHold, disabled, haptics],
  );

  const finishDrag = useCallback(
    (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      if (pointerIdRef.current !== e.pointerId) return;
      pointerIdRef.current = null;
      const wasHolding = holdingRef.current;
      clearHold();

      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }

      if (cancelled) {
        setDrag({ dx: 0, dragging: false, dir: null, progress: 0, flyingDir: null });
        return;
      }

      if (!movedRef.current) {
        setDrag({ dx: 0, dragging: false, dir: null, progress: 0, flyingDir: null });
        if (!wasHolding) {
          onTap?.();
        }
        return;
      }

      if (axisRef.current === 'x') {
        const rawDx = e.clientX - startRef.current.x;
        const samples = samplesRef.current;
        const dt = samples.length >= 2 ? Math.max(1, samples[samples.length - 1].t - samples[0].t) : 100;
        const vx = samples.length >= 2 ? (samples[samples.length - 1].x - samples[0].x) / dt : 0;
        const ratio = Math.abs(rawDx) / Math.max(1, startRef.current.w);

        if (ratio >= COMMIT_RATIO || Math.abs(vx) >= FLING_VELOCITY) {
          commitFly(rawDx >= 0 ? 'right' : 'left');
          return;
        }
      }

      setDrag({ dx: 0, dragging: false, dir: null, progress: 0, flyingDir: null });
    },
    [clearHold, commitFly, onTap],
  );

  const rotation = (drag.dx / Math.max(1, startRef.current.w)) * 11;

  const style: CSSProperties = {
    touchAction: disabled ? 'auto' : 'pan-y',
    transform: prefersReduced
      ? undefined
      : `translate3d(${drag.dx.toFixed(1)}px, 0, 0) rotate(${rotation.toFixed(2)}deg)`,
    opacity: drag.flyingDir ? (prefersReduced ? 0 : 0.72) : 1,
    transition: drag.dragging
      ? 'none'
      : drag.flyingDir
        ? prefersReduced
          ? 'opacity 90ms ease-out'
          : 'transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 200ms ease-out'
        : 'transform 250ms cubic-bezier(0.2, 0.9, 0.3, 1.2), opacity 180ms ease',
    willChange: 'transform',
  };

  return {
    cardRef,
    style,
    dx: drag.dx,
    dragging: drag.dragging,
    activeDir: drag.dir,
    progress: drag.progress,
    flyingDir: drag.flyingDir,
    prefersReduced,
    triggerSwipe: commitFly,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => finishDrag(e, false),
      onPointerCancel: (e: PointerEvent<HTMLDivElement>) => finishDrag(e, true),
    },
  };
}
