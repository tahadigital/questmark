import { useMemo, type CSSProperties } from 'react';

export interface ConfettiBurstProps {
  active: boolean;
  count?: number;
  className?: string;
}

const PALETTE = ['#10B981', '#F59E0B', '#6366F1', '#EC4899', '#38BDF8', '#A855F7', '#84CC16'];

interface ParticleSpec {
  id: number;
  leftPct: number;
  dxPx: number;
  dyPx: number;
  rotDeg: number;
  delayMs: number;
  durMs: number;
  color: string;
  shape: 'rect' | 'circle' | 'star';
}

export function ConfettiBurst({
  active,
  count = 24,
  className = '',
}: ConfettiBurstProps): JSX.Element | null {
  const safeCount = Math.min(48, Math.max(6, Math.floor(count)));

  const particles = useMemo<ParticleSpec[]>(() => {
    const out: ParticleSpec[] = [];
    for (let i = 0; i < safeCount; i++) {
      const ratio = i / safeCount;
      const spread = (i % 2 === 0 ? 1 : -1) * (36 + ((i * 37) % 150));
      const rise = -(90 + ((i * 53) % 160));
      out.push({
        id: i,
        leftPct: 18 + ((i * 29) % 64),
        dxPx: spread,
        dyPx: rise,
        rotDeg: ((i * 83) % 520) - 260,
        delayMs: Math.round(ratio * 160),
        durMs: 850 + ((i * 47) % 420),
        color: PALETTE[i % PALETTE.length],
        shape: i % 5 === 0 ? 'star' : i % 3 === 0 ? 'circle' : 'rect',
      });
    }
    return out;
  }, [safeCount]);

  if (!active) return null;

  return (
    <div
      className={`qm-confetti-burst ${className}`.trim()}
      data-testid="confetti-burst"
      aria-hidden="true"
    >
      {particles.map((p) => {
        const style = {
          left: `${p.leftPct}%`,
          '--cx': `${p.dxPx}px`,
          '--cy': `${p.dyPx}px`,
          '--crot': `${p.rotDeg}deg`,
          '--cdelay': `${p.delayMs}ms`,
          '--cdur': `${p.durMs}ms`,
          '--ccolor': p.color,
        } as CSSProperties;

        if (p.shape === 'star') {
          return (
            <svg
              key={p.id}
              className="qm-confetti-piece qm-confetti-star"
              style={style}
              width="12"
              height="12"
              viewBox="0 0 16 16"
            >
              <path d="M8 0 L10 6 L16 8 L10 10 L8 16 L6 10 L0 8 L6 6 Z" fill={p.color} />
            </svg>
          );
        }

        return (
          <span
            key={p.id}
            className={`qm-confetti-piece qm-confetti-${p.shape}`}
            style={style}
          />
        );
      })}
    </div>
  );
}
