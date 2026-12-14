import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { InfoTip } from './InfoTip';

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="qm-empty qm-fade-in">
      <div className="qm-empty-icon qm-pop-in">
        <Icon name={icon} size={30} />
      </div>
      <div className="qm-empty-title-row">
        <h3 className="qm-empty-title">{title}</h3>
        {description && <InfoTip text={description} title={title} size={16} />}
      </div>
      {action && <div style={{ marginTop: 'var(--space-2)' }}>{action}</div>}
    </div>
  );
}
