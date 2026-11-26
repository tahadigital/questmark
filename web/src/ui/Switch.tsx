import { useId } from 'react';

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
      <label htmlFor={id} style={{ cursor: disabled ? 'default' : 'pointer', flex: 1 }}>
        <div style={{ fontSize: 'var(--fs-s)', fontWeight: 600 }}>{label}</div>
        {description && (
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>{description}</div>
        )}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className="qm-switch"
        onClick={() => onChange(!checked)}
      >
        <span className="qm-switch-thumb" />
      </button>
    </div>
  );
}
