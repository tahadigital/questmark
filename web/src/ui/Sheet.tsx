import { useEffect, type ReactNode } from 'react';
import { platform } from '../core/platform';
import { IconButton } from './IconButton';

export interface SheetProps {
  open: boolean;
  onClose(): void;
  title?: string;
  snap?: 'half' | 'full';
  footer?: ReactNode;
  children?: ReactNode;
}

export function Sheet({ open, onClose, title, snap = 'full', footer, children }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    const offBack = platform.onBack(() => {
      onClose();
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      offBack();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="qm-backdrop qm-backdrop-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`qm-sheet qm-sheet-${snap}`}>
        <div className="qm-sheet-handle" aria-hidden="true" />
        {title && (
          <div className="qm-sheet-header">
            <h2 className="qm-sheet-title">{title}</h2>
            <IconButton icon="x" label="Kapat" onClick={onClose} />
          </div>
        )}
        <div className="qm-sheet-body">{children}</div>
        {footer && <div className="qm-sheet-footer">{footer}</div>}
      </div>
    </div>
  );
}
