import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
  interactive?: boolean;
  children?: ReactNode;
}

export function Card({
  padded = true,
  interactive = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  const classes = [
    'qm-card',
    padded ? 'qm-card-pad' : '',
    interactive ? 'qm-card-interactive' : '',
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
