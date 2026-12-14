import { useId } from 'react';
import { InfoTip } from './InfoTip';

export interface SwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange(checked: boolean): void;
}

export function Switch({ label, description, checked, disabled = false, onChange }: SwitchProps) {
  const id = useId();
  return (
    <div className="qm-switch-row">
      <div className="qm-switch-label-wrap">
        <label
          htmlFor={id}
          className="qm-switch-label"
          style={{ cursor: disabled ? 'default' : 'pointer' }}
        >
          {label}
        </label>
        {description && <InfoTip text={description} title={label} size={14} />}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className="qm-switch qm-press"
        onClick={() => onChange(!checked)}
      >
        <span className="qm-switch-thumb" />
      </button>
    </div>
  );
}
