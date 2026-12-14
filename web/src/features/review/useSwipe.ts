import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { platform } from '../../core/platform';
import type { SwipeDir } from '../../core/types';

export interface UseSwipeOptions {
  disabled?: boolean;
  haptics?: boolean;
  reduceMotion?: boolean;
  onSwipe(dir: SwipeDir): void;
}

interface Sample {
  x: number;
  y: number;
  t: number;
}

const AXIS_LOCK_PX = 8;
const HORIZ_RATIO = 0.28;
const VERT_RATIO = 0.22;
const FLING_VELOCITY = 0.55; // px/ms

/**
 * Custom pointer-event Tinder swipe physics (§5.4):
 * - setPointerCapture, touch-action: none, rAF-batched translate3d + rotation
 * - Axis lock after 8px (|dx| > |dy| * 1.2)
 * - Commit on 28% width / 22% height OR fling > 0.55 px/ms (last 80ms)
 * - Haptic 'light' on threshold crossing, 'medium' on commit
 * - Spring snapback (260ms) or fly-out (220ms) / reduced-motion fade
 */
export function useSwipe({
  disabled = false,
  haptics = true,
  reduceMotion = false,
  onSwipe,
}: UseSwipeOptions) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startRef = useRef<{ x: number; y: number; w: number; h: number }>({
    x: 0,
    y: 0,
    w: 360,
    h: 500,
  });
  const axisRef = useRef<'none' | 'x' | 'y'>('none');
  const samplesRef = useRef<Sample[]>([]);
  const thresholdHitRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const flyTimerRef = useRef<number | null>(null);
  const nudgeTimerRef = useRef<number | null>(null);

  const [drag, setDrag] = useState<{
    dx: number;
    dy: number;
    dragging: boolean;
    dir: SwipeDir | null;
    progress: number;
    flyingDir: SwipeDir | null;
    nudging: 'left' | 'right' | null;
  }>({
    dx: 0,
    dy: 0,
    dragging: false,
    dir: null,
    progress: 0,
    flyingDir: null,
    nudging: null,
  });

  useEffect(() => {
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      if (flyTimerRef.current != null) window.clearTimeout(flyTimerRef.current);
      if (nudgeTimerRef.current != null) window.clearTimeout(nudgeTimerRef.current);
    };
  }, []);

  const domMotion =
    typeof document !== 'undefined' ? document.documentElement.dataset.motion : undefined;
  const motionOff = domMotion === 'off';
  const prefersReduced =
    motionOff ||
    reduceMotion ||
    domMotion === 'reduced' ||
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const commitFly = useCallback(
    (dir: SwipeDir) => {
      if (flyTimerRef.current != null) window.clearTimeout(flyTimerRef.current);
      if (haptics) platform.haptic('medium');

      const vw = typeof window !== 'undefined' ? window.innerWidth : 480;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      let tx = 0;
      let ty = 0;
      if (!prefersReduced) {
        if (dir === 'right') tx = vw * 1.25;
        else if (dir === 'left') tx = -vw * 1.25;
        else if (dir === 'up') ty = -vh * 1.1;
        else if (dir === 'down') ty = vh * 1.1;
      }

      setDrag({
        dx: tx,
        dy: ty,
        dragging: false,
        dir,
        progress: 1,
        flyingDir: dir,
        nudging: null,
      });

      const delay = prefersReduced ? 110 : 210;
      flyTimerRef.current = window.setTimeout(() => {
        setDrag({
          dx: 0,
          dy: 0,
          dragging: false,
          dir: null,
          progress: 0,
          flyingDir: null,
          nudging: null,
        });
        onSwipe(dir);
      }, delay);
    },
    [haptics, onSwipe, prefersReduced],
  );

  const nudge = useCallback((side: 'left' | 'right') => {
    if (nudgeTimerRef.current != null) window.clearTimeout(nudgeTimerRef.current);
    const offset = side === 'right' ? 28 : -28;
    setDrag((prev) => ({
      ...prev,
      dx: offset,
      dy: 0,
      dir: side,
      progress: 0.45,
      nudging: side,
    }));
    nudgeTimerRef.current = window.setTimeout(() => {
      setDrag((prev) => ({
        ...prev,
        dx: 0,
        dy: 0,
        dir: null,
        progress: 0,
        nudging: null,
      }));
    }, 340);
  }, []);

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (disabled || drag.flyingDir) return;
      // Ignore secondary mouse buttons or interactive controls inside card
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
        h: rect?.height || 480,
      };
      pointerIdRef.current = e.pointerId;
      axisRef.current = 'none';
      thresholdHitRef.current = false;
      samplesRef.current = [{ x: e.clientX, y: e.clientY, t: performance.now() }];

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic test events may not have active pointer id
      }

      setDrag((prev) => ({ ...prev, dragging: true, nudging: null }));
    },
    [disabled, drag.flyingDir],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (pointerIdRef.current !== e.pointerId || disabled) return;

      const rawDx = e.clientX - startRef.current.x;
      const rawDy = e.clientY - startRef.current.y;
      const now = performance.now();
      samplesRef.current.push({ x: e.clientX, y: e.clientY, t: now });
      // Keep only last 80ms of samples
      const cutoff = now - 80;
      while (samplesRef.current.length > 2 && samplesRef.current[0].t < cutoff) {
        samplesRef.current.shift();
      }

      if (axisRef.current === 'none') {
        if (Math.hypot(rawDx, rawDy) < AXIS_LOCK_PX) return;
        axisRef.current = Math.abs(rawDx) > Math.abs(rawDy) * 1.2 ? 'x' : 'y';
      }

      const dx = axisRef.current === 'x' ? rawDx : rawDx * 0.25;
      const dy = axisRef.current === 'y' ? rawDy : rawDy * 0.25;

      let dir: SwipeDir | null = null;
      let progress = 0;

      if (axisRef.current === 'x') {
        dir = rawDx >= 0 ? 'right' : 'left';
        progress = Math.min(1, Math.abs(rawDx) / (startRef.current.w * HORIZ_RATIO));
      } else {
        dir = rawDy <= 0 ? 'up' : 'down';
        progress = Math.min(1, Math.abs(rawDy) / (startRef.current.h * VERT_RATIO));
      }

      if (progress >= 1 && !thresholdHitRef.current) {
        thresholdHitRef.current = true;
        if (haptics) platform.haptic('light');
      } else if (progress < 0.85 && thresholdHitRef.current) {
        thresholdHitRef.current = false;
      }

      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        setDrag({
          dx,
          dy,
          dragging: true,
          dir,
          progress,
          flyingDir: null,
          nudging: null,
        });
      });
    },
    [disabled, haptics],
  );

  const finishDrag = useCallback(
    (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      if (pointerIdRef.current !== e.pointerId) return;
      pointerIdRef.current = null;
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

      if (cancelled || axisRef.current === 'none') {
        setDrag({
          dx: 0,
          dy: 0,
          dragging: false,
          dir: null,
          progress: 0,
          flyingDir: null,
          nudging: null,
        });
        return;
      }

      const rawDx = e.clientX - startRef.current.x;
      const rawDy = e.clientY - startRef.current.y;
      const samples = samplesRef.current;
      const dt = samples.length >= 2 ? Math.max(1, samples[samples.length - 1].t - samples[0].t) : 100;
      const vx = samples.length >= 2 ? (samples[samples.length - 1].x - samples[0].x) / dt : 0;
      const vy = samples.length >= 2 ? (samples[samples.length - 1].y - samples[0].y) / dt : 0;

      if (axisRef.current === 'x') {
        const ratio = Math.abs(rawDx) / startRef.current.w;
        if (ratio >= HORIZ_RATIO || Math.abs(vx) >= FLING_VELOCITY) {
          commitFly(rawDx >= 0 ? 'right' : 'left');
          return;
        }
      } else if (axisRef.current === 'y') {
        const ratio = Math.abs(rawDy) / startRef.current.h;
        if (ratio >= VERT_RATIO || Math.abs(vy) >= FLING_VELOCITY) {
          commitFly(rawDy <= 0 ? 'up' : 'down');
          return;
        }
      }

      // Spring snapback
      setDrag({
        dx: 0,
        dy: 0,
        dragging: false,
        dir: null,
        progress: 0,
        flyingDir: null,
        nudging: null,
      });
    },
    [commitFly],
  );

  const rotation = (drag.dx / Math.max(1, startRef.current.w)) * 12;

  const style: CSSProperties = {
    touchAction: disabled ? 'auto' : 'none',
    transform: prefersReduced
      ? undefined
      : `translate3d(${drag.dx.toFixed(1)}px, ${drag.dy.toFixed(1)}px, 0) rotate(${rotation.toFixed(2)}deg)`,
    opacity: drag.flyingDir ? (prefersReduced ? 0 : 0.72) : 1,
    transition: drag.dragging
      ? 'none'
      : drag.flyingDir
        ? prefersReduced
          ? 'opacity 110ms ease-out'
          : 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 220ms ease-out'
        : 'transform 260ms cubic-bezier(0.2, 0.9, 0.3, 1.2), opacity 200ms ease',
    willChange: 'transform',
  };

  return {
    cardRef,
    style,
    dragging: drag.dragging,
    activeDir: drag.dir,
    progress: drag.progress,
    flyingDir: drag.flyingDir,
    triggerSwipe: commitFly,
    nudge,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => finishDrag(e, false),
      onPointerCancel: (e: PointerEvent<HTMLDivElement>) => finishDrag(e, true),
    },
  };
}
