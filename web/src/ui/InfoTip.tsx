import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { platform } from '../core/platform';
import { Icon } from './Icon';
import { IconButton } from './IconButton';

export interface InfoTipProps {
  text: string;
  title?: string;
  size?: number;
  className?: string;
}

function useIsMobileViewport(): boolean {
  const [mobile, setMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 699px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 699px)');
    const onChange = (e: MediaQueryListEvent) => setMobile(e.matches);
    setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return mobile;
}

export function InfoTip({ text, title, size = 16, className = '' }: InfoTipProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; placement: 'bottom' | 'top' }>({
    top: 0,
    left: 0,
    placement: 'bottom',
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const popId = useId();
  const isMobile = useIsMobileViewport();

  useEffect(() => {
    if (!open || isMobile) return;
    const updatePosition = () => {
      const btn = btnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popWidth = Math.min(296, window.innerWidth - 24);
      const rawLeft = rect.left + rect.width / 2 - popWidth / 2;
      const clampedLeft = Math.max(12, Math.min(rawLeft, window.innerWidth - popWidth - 12));
      const spaceBelow = window.innerHeight - rect.bottom;
      const placement: 'bottom' | 'top' = spaceBelow < 150 && rect.top > 150 ? 'top' : 'bottom';
      const top = placement === 'bottom' ? rect.bottom + 8 : rect.top - 8;
      setPos({ top, left: clampedLeft, placement });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (isMobile) return;
      const target = e.target as Node | null;
      if (
        target &&
        !btnRef.current?.contains(target) &&
        !popRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    const offBack = platform.onBack(() => {
      setOpen(false);
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
      offBack();
    };
  }, [open, isMobile]);

  const label = title ? `${title} bilgi` : 'Bilgi';

  const overlay =
    open && typeof document !== 'undefined'
      ? createPortal(
          isMobile ? (
            <div
              className="qm-backdrop qm-infotip-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label={title ?? 'Bilgi'}
              onClick={(e) => {
                e.stopPropagation();
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div className="qm-infotip-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="qm-infotip-sheet-head">
                  <span className="qm-infotip-sheet-title">
                    <Icon name="info" size={18} />
                    <span>{title ?? 'Bilgi'}</span>
                  </span>
                  <IconButton icon="x" label="Kapat" size={18} onClick={() => setOpen(false)} />
                </div>
                <p className="qm-infotip-text">{text}</p>
              </div>
            </div>
          ) : (
            <div
              ref={popRef}
              id={popId}
              role="dialog"
              aria-label={title ?? 'Bilgi'}
              className={`qm-infotip-popover qm-infotip-${pos.placement}`}
              style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="qm-infotip-pop-head">
                <span className="qm-infotip-pop-title">{title ?? 'Bilgi'}</span>
                <button
                  type="button"
                  className="qm-infotip-close"
                  aria-label="Kapat"
                  onClick={() => setOpen(false)}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
              <p className="qm-infotip-text">{text}</p>
            </div>
          ),
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`qm-infotip-btn qm-press ${open ? 'active' : ''} ${className}`.trim()}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open && !isMobile ? popId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <Icon name="info" size={size} />
      </button>
      {overlay}
    </>
  );
}
