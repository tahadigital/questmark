import { useEffect, useRef, useState } from 'react';

function isMotionDisabled(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.documentElement.getAttribute('data-motion') === 'off') return true;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
    document.documentElement.getAttribute('data-motion') !== 'full'
  ) {
    return true;
  }
  return false;
}

/**
 * Smoothly animates an integer from its previous value to `target` over ~420ms.
 * Instantly snaps when `[data-motion="off"]` or reduced-motion is active.
 */
export function useAnimatedNumber(target: number, durationMs = 420): number {
  const safeTarget = Number.isFinite(target) ? Math.round(target) : 0;
  const [value, setValue] = useState(safeTarget);
  const fromRef = useRef(safeTarget);

  useEffect(() => {
    if (isMotionDisabled() || typeof requestAnimationFrame !== 'function') {
      fromRef.current = safeTarget;
      setValue(safeTarget);
      return;
    }

    const startVal = fromRef.current;
    const delta = safeTarget - startVal;
    if (delta === 0) {
      setValue(safeTarget);
      return;
    }

    const motionScale =
      document.documentElement.getAttribute('data-motion') === 'reduced' ? 0.5 : 1;
    const totalDur = Math.max(80, Math.round(durationMs * motionScale));
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / totalDur);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startVal + delta * eased);
      setValue(next);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        fromRef.current = safeTarget;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      fromRef.current = safeTarget;
    };
  }, [safeTarget, durationMs]);

  return value;
}
