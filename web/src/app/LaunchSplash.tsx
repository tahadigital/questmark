import { useEffect, useState } from 'react';
import type { MotionLevel } from '../core/types';
import { BrandMark, QuestMascot } from '../ui';

function shouldSkipSplashInitially(motion: MotionLevel): boolean {
  if (motion === 'off') return true;
  if (typeof window === 'undefined') return true;
  try {
    if (localStorage.getItem('qm_motion') === 'off') return true;
  } catch {
    // ignore storage errors
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return true;
  }
  return false;
}

export function LaunchSplash({ motion }: { motion: MotionLevel }): JSX.Element | null {
  const [phase, setPhase] = useState<'visible' | 'leaving' | 'done'>(() =>
    shouldSkipSplashInitially(motion) ? 'done' : 'visible',
  );

  useEffect(() => {
    if (motion === 'off') {
      setPhase('done');
      return;
    }
    if (phase === 'done') return;

    const holdMs = motion === 'reduced' ? 320 : 560;
    const totalMs = motion === 'reduced' ? 520 : 820;

    const leaveTimer = window.setTimeout(() => setPhase('leaving'), holdMs);
    const doneTimer = window.setTimeout(() => setPhase('done'), totalMs);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(doneTimer);
    };
  }, [motion]);

  if (phase === 'done') return null;

  return (
    <div
      className={`qm-splash ${phase === 'leaving' ? 'is-leaving' : ''}`}
      data-testid="launch-splash"
      aria-hidden="true"
    >
      <div className="qm-splash-mark">
        <QuestMascot mood="cheer" size={88} />
      </div>
      <div className="qm-splash-brand-row">
        <BrandMark size={24} variant="tile" />
        <span className="qm-splash-word">Questmark</span>
      </div>
    </div>
  );
}
