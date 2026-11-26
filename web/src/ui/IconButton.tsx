import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icon';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
  size?: number;
  surface?: boolean;
}

export function IconButton({
  icon,
  label,
  size = 20,
  surface = false,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`qm-icon-btn ${surface ? 'qm-icon-btn-surface' : ''} ${className}`.trim()}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}
