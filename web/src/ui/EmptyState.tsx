import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="qm-empty">
      <div className="qm-empty-icon">
        <Icon name={icon} size={28} />
      </div>
      <h3 className="qm-empty-title">{title}</h3>
      {description && <p className="qm-empty-desc">{description}</p>}
      {action && <div style={{ marginTop: 'var(--space-2)' }}>{action}</div>}
    </div>
  );
}
