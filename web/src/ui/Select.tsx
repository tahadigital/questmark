import { useId, type SelectHTMLAttributes } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  label?: string;
  hint?: string;
  options: SelectOption[];
  placeholder?: string;
  onChange(value: string): void;
}

export function Select({
  label,
  hint,
  options,
  placeholder,
  value,
  onChange,
  id,
  className = '',
  ...rest
}: SelectProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className="qm-field">
      {label && (
        <label htmlFor={fieldId} className="qm-field-label">
          {label}
        </label>
      )}
      <select
        id={fieldId}
        className={`qm-select ${className}`.trim()}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      >
        {placeholder != null && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {hint && <span className="qm-field-hint">{hint}</span>}
    </div>
  );
}
