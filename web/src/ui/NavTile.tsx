import type { ReactNode } from 'react';
import { navigate } from '../app/router';
import { playSound, triggerHaptic } from '../core/sound';
import { Icon, type IconName } from './Icon';
import { InfoTip } from './InfoTip';

export type NavTileTone =
  | 'teal'
  | 'indigo'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'sky'
  | 'lime'
  | 'slate';

export interface NavTileProps {
  icon: IconName;
  label: string;
  href?: string;
  onClick?: () => void;
  tone?: NavTileTone;
  badge?: string | number;
  info?: string;
  className?: string;
  'data-testid'?: string;
  'data-tour'?: string;
}

export function NavTile({
  icon,
  label,
  href,
  onClick,
  tone = 'teal',
  badge,
  info,
  className = '',
  'data-testid': dataTestId,
  'data-tour': dataTour,
}: NavTileProps): JSX.Element {
  const handleClick = () => {
    playSound('tap');
    triggerHaptic('light');
    onClick?.();
    if (href) {
      navigate(href);
    }
  };

  return (
    <div
      className={`qm-nav-tile-wrap qm-tile-tone-${tone} ${info ? 'has-info' : ''} ${className}`.trim()}
    >
      <button
        type="button"
        className="qm-nav-tile qm-press"
        data-testid={dataTestId}
        data-tour={dataTour}
        onClick={handleClick}
      >
        <span className="qm-nav-tile-top">
          <span className="qm-nav-tile-icon" aria-hidden="true">
            <Icon name={icon} size={24} />
          </span>
          {badge != null && badge !== '' && (
            <span className="qm-nav-tile-badge tabular">{badge}</span>
          )}
        </span>
        <span className="qm-nav-tile-label">{label}</span>
      </button>
      {info && (
        <span className="qm-nav-tile-info">
          <InfoTip text={info} title={label} size={15} />
        </span>
      )}
    </div>
  );
}

export interface TileGridProps {
  children: ReactNode;
  columns?: 2 | 3;
  className?: string;
}

export function TileGrid({ children, columns = 2, className = '' }: TileGridProps): JSX.Element {
  return (
    <div
      className={`qm-tile-grid qm-tile-grid-${columns} qm-stagger ${className}`.trim()}
    >
      {children}
    </div>
  );
}
