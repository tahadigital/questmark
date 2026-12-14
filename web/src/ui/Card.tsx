import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
  interactive?: boolean;
  glass?: boolean;
  children?: ReactNode;
}

export function Card({
  padded = true,
  interactive = false,
  glass = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  const classes = [
    'qm-card',
    glass ? 'qm-glass-card' : '',
    padded ? 'qm-card-pad' : '',
    interactive ? 'qm-card-interactive qm-press' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}
