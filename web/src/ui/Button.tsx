import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { playSound, triggerHaptic } from '../core/sound';
import { Icon, type IconName } from './Icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'glass';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  loading?: boolean;
  fullWidth?: boolean;
  sound?: boolean;
  children?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  fullWidth = false,
  sound,
  disabled,
  className = '',
  children,
  type = 'button',
  onClick,
  ...rest
}: ButtonProps) {
  const classes = [
    'qm-btn',
    'qm-press',
    `qm-btn-${variant}`,
    `qm-btn-${size}`,
    fullWidth ? 'qm-btn-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const shouldSound = sound ?? (variant === 'primary' || variant === 'secondary');

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (shouldSound && !disabled && !loading) {
      playSound('tap');
      triggerHaptic('light');
    }
    onClick?.(e);
  };

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      onClick={handleClick}
      {...rest}
    >
      {loading ? (
        <span className="qm-spinner" aria-hidden="true" />
      ) : icon ? (
        <Icon name={icon} size={size === 'sm' ? 15 : 18} />
      ) : null}
      {children}
    </button>
  );
}
