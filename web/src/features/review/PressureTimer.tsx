import { useEffect, useState } from 'react';
import { formatDuration } from '../../core/time';
import type { DeckOptions, Exam, Settings } from '../../core/types';
import { Icon } from '../../ui';

export interface PressureTimerProps {
  mode: DeckOptions['timer'];
  exam: Exam;
  pressureSecondsPerQuestion: Settings['pressureSecondsPerQuestion'];
  startedAt: number;
  paused?: boolean;
}

/**
 * Top-bar card timer supporting:
 * - 'off': hidden
 * - 'stopwatch': elapsed MM:SS
 * - 'pressure': countdown ring from settings.pressureSecondsPerQuestion[exam]
 */
export function PressureTimer({
  mode,
  exam,
  pressureSecondsPerQuestion,
  startedAt,
  paused = false,
}: PressureTimerProps): JSX.Element | null {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (mode === 'off' || paused) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [mode, paused, startedAt]);

  if (mode === 'off') return null;

  const elapsedMs = Math.max(0, now - startedAt);

  if (mode === 'stopwatch') {
    return (
      <div className="qm-timer-pill tabular" aria-label="Geçen süre">
        <Icon name="clock" size={14} />
        <span>{formatDuration(elapsedMs)}</span>
      </div>
    );
  }

  // Pressure countdown mode
  const targetSec = pressureSecondsPerQuestion[exam] ?? 75;
  const targetMs = targetSec * 1000;
  const remainingMs = targetMs - elapsedMs;
  const overtime = remainingMs < 0;
  const pctLeft = Math.max(0, Math.min(1, remainingMs / targetMs));
  const warning = !overtime && pctLeft <= 0.25;

  const r = 10;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pctLeft);

  return (
    <div
      className={`qm-timer-pill tabular ${overtime ? 'overtime' : warning ? 'warning' : ''}`}
      aria-label={overtime ? 'Süre aşıldı' : 'Kalan baskı süresi'}
      title={`Baskı hedefi: ${targetSec} sn (${exam})`}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" className="qm-timer-ring" aria-hidden="true">
        <circle cx="12" cy="12" r={r} className="qm-timer-ring-bg" />
        <circle
          cx="12"
          cy="12"
          r={r}
          className="qm-timer-ring-fg"
          strokeDasharray={c}
          strokeDashoffset={overtime ? c : offset}
          transform="rotate(-90 12 12)"
        />
      </svg>
      <span>{overtime ? `+${formatDuration(-remainingMs)}` : formatDuration(remainingMs)}</span>
    </div>
  );
}
