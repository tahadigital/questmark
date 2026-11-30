import type { HTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';

export type ChipTone = 'neutral' | 'success' | 'danger' | 'warning' | 'info' | 'violet';

export interface ChipProps extends Omit<HTMLAttributes<HTMLElement>, 'onClick'> {
  selected?: boolean;
  tone?: ChipTone;
  onClick?: () => void;
  onRemove?: () => void;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}

export function Chip({
  selected = false,
  tone = 'neutral',
  onClick,
  onRemove,
  disabled = false,
  className = '',
  children,
  ...rest
}: ChipProps) {
  const classes = [
    'qm-chip',
    `tone-${tone}`,
    selected ? 'selected' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (onRemove) {
    return (
      <span className={classes} {...rest}>
        <span onClick={onClick}>{children}</span>
        <button
          type="button"
          className="qm-chip-remove"
          onClick={onRemove}
          aria-label="Kaldır"
          disabled={disabled}
        >
          <Icon name="x" size={14} />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      className={classes}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      {...rest}
    >
      {children}
    </button>
  );
}
