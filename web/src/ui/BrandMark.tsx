import type { SVGProps } from 'react';

/**
 * Exact master brand geometry synced with `brand/logo-mark.svg` (#33).
 * Exported so Canvas/PDF renderers (ShareCard, Book covers) share 100% identical vectors.
 */
export const BRAND_VIEWBOX = '0 0 100 100';
export const BRAND_RING_PATH =
  'M 60.92 77.11 A 34.50 34.50 0 1 1 77.11 60.92 L 65.69 49.50 A 20.00 20.00 0 1 0 49.50 65.69 Z';
export const BRAND_TAIL_PATH =
  'M 47.77 47.77 L 47.77 58.02 L 78.00 88.25 L 78.00 78.00 L 88.25 78.00 L 58.02 47.77 Z';

export type BrandMarkVariant = 'default' | 'tile' | 'mono';

export interface BrandMarkProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number;
  variant?: BrandMarkVariant;
  label?: string;
}

export function BrandMark({
  size = 32,
  variant = 'default',
  label,
  className = '',
  ...rest
}: BrandMarkProps) {
  const ringFill =
    variant === 'mono'
      ? 'currentColor'
      : variant === 'tile'
        ? '#F6F5F1'
        : 'var(--primary, #2F7A6B)';

  const tailFill =
    variant === 'mono'
      ? 'currentColor'
      : variant === 'tile'
        ? '#E0A63F'
        : 'var(--accent, #C98A1E)';

  return (
    <svg
      width={size}
      height={size}
      viewBox={BRAND_VIEWBOX}
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`qm-brand-mark ${className}`.trim()}
      {...rest}
    >
      {variant === 'tile' && (
        <rect x="0" y="0" width="100" height="100" rx="24" fill="var(--primary, #0F766E)" />
      )}
      <g transform={variant === 'tile' ? 'translate(8 8) scale(0.84)' : undefined}>
        <path d={BRAND_RING_PATH} fill={ringFill} />
        <path d={BRAND_TAIL_PATH} fill={tailFill} />
      </g>
    </svg>
  );
}

export interface BrandWordmarkProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: BrandMarkVariant;
  badge?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 24, font: 16 },
  md: { icon: 30, font: 18 },
  lg: { icon: 40, font: 22 },
} as const;

export function BrandWordmark({
  size = 'md',
  variant = 'tile',
  badge,
  className = '',
}: BrandWordmarkProps) {
  const dims = SIZE_MAP[size];
  return (
    <span
      className={`qm-brand-wordmark ${className}`.trim()}
      style={{ fontSize: `${dims.font}px` }}
    >
      <BrandMark size={dims.icon} variant={variant} />
      <span className="qm-brand-wordmark-text">Questmark</span>
      {badge && <span className="qm-brand-wordmark-badge">{badge}</span>}
    </span>
  );
}
