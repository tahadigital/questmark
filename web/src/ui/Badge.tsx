import type { HTMLAttributes, ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'danger' | 'warning' | 'info' | 'violet';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children?: ReactNode;
}

export function Badge({ tone = 'neutral', className = '', children, ...rest }: BadgeProps) {
  const toneClass = tone === 'neutral' ? '' : `qm-badge-${tone}`;
  return (
    <span className={`qm-badge ${toneClass} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
}
