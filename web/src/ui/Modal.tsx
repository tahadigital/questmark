import { useEffect, type ReactNode } from 'react';
import { platform } from '../core/platform';
import { IconButton } from './IconButton';

export interface ModalProps {
  open: boolean;
  onClose(): void;
  title?: string;
  dismissible?: boolean;
  footer?: ReactNode;
  children?: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  dismissible = true,
  footer,
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open || !dismissible) return;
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
  }, [open, dismissible, onClose]);

  if (!open) return null;

  return (
    <div
      className="qm-backdrop qm-backdrop-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (dismissible && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="qm-modal">
        {title && (
          <div className="qm-modal-header">
            <h2 className="qm-modal-title">{title}</h2>
            {dismissible && <IconButton icon="x" label="Kapat" onClick={onClose} />}
          </div>
        )}
        <div className="qm-modal-body">{children}</div>
        {footer && <div className="qm-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
