export interface ProgressBarProps {
  value: number; // 0..100
  max?: number;
  segments?: ('none' | 'solved' | 'stuck' | 'bookmark' | 'skip')[];
  ariaLabel?: string;
}

const SEG_COLORS: Record<'none' | 'solved' | 'stuck' | 'bookmark' | 'skip', string> = {
  none: 'var(--surface-3)',
  solved: 'var(--swipe-right)',
  stuck: 'var(--swipe-left)',
  bookmark: 'var(--swipe-up)',
  skip: 'var(--swipe-down)',
};

export function ProgressBar({ value, max = 100, segments, ariaLabel = 'İlerleme' }: ProgressBarProps) {
  if (segments && segments.length > 0) {
    return (
      <div className="qm-progress-segments" role="progressbar" aria-label={ariaLabel}>
        {segments.map((seg, i) => (
          <div
            key={i}
            className="qm-progress-seg"
            style={{ backgroundColor: SEG_COLORS[seg] }}
          />
        ))}
      </div>
    );
  }

  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      className="qm-progress"
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="qm-progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}
