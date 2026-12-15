import { useEffect, useState } from 'react';

export interface XpPopProps {
  amount: number;
  combo?: number;
  triggerKey: string | number;
  className?: string;
}

export function XpPop({
  amount,
  combo,
  triggerKey,
  className = '',
}: XpPopProps): JSX.Element | null {
  const [visibleKey, setVisibleKey] = useState<string | number | null>(null);

  useEffect(() => {
    if (amount <= 0 || triggerKey === '' || triggerKey === 0) {
      setVisibleKey(null);
      return;
    }
    setVisibleKey(triggerKey);
    const timer = window.setTimeout(() => {
      setVisibleKey((cur) => (cur === triggerKey ? null : cur));
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [amount, triggerKey]);

  if (visibleKey === null || amount <= 0) return null;

  const hasCombo = combo != null && combo >= 2;

  return (
    <div
      key={String(visibleKey)}
      className={`qm-xp-pop ${hasCombo ? 'has-combo' : ''} ${className}`.trim()}
      data-testid="xp-pop"
      aria-live="polite"
    >
      <span className="qm-xp-pop-pill">+{amount} XP</span>
      {hasCombo && <span className="qm-xp-pop-combo">{combo}x Kombo!</span>}
    </div>
  );
}
