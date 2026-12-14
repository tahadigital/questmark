import type { ReactNode } from 'react';
import { goBack, navigate } from '../app/router';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';

export interface PageHeaderProps {
  title: string;
  info?: string;
  back?: boolean | string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  info,
  back,
  actions,
  className = '',
}: PageHeaderProps): JSX.Element {
  const handleBack = () => {
    if (typeof back === 'string') {
      navigate(back);
    } else {
      goBack('#/review');
    }
  };

  return (
    <header className={`qm-page-header qm-ph ${className}`.trim()}>
      <div className="qm-ph-left">
        {back && (
          <button
            type="button"
            className="qm-ph-back qm-press"
            aria-label="Geri"
            onClick={handleBack}
          >
            <Icon name="arrow-left" size={19} />
          </button>
        )}
        <div className="qm-ph-title-group">
          <h1 className="qm-page-title qm-ph-title">{title}</h1>
          {info && <InfoTip text={info} title={title} size={17} />}
        </div>
      </div>
      {actions && <div className="qm-ph-actions">{actions}</div>}
    </header>
  );
}
