import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { InfoTip } from './InfoTip';

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function TextField({ label, hint, error, id, className = '', ...rest }: TextFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className="qm-field">
      {(label || hint) && (
        <div className="qm-field-label-row">
          {label && (
            <label htmlFor={fieldId} className="qm-field-label">
              {label}
            </label>
          )}
          {hint && <InfoTip text={hint} title={label} size={14} />}
        </div>
      )}
      <input id={fieldId} className={`qm-input ${className}`.trim()} {...rest} />
      {error && <span className="qm-field-error">{error}</span>}
    </div>
  );
}

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function TextArea({ label, hint, error, id, className = '', ...rest }: TextAreaProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className="qm-field">
      {(label || hint) && (
        <div className="qm-field-label-row">
          {label && (
            <label htmlFor={fieldId} className="qm-field-label">
              {label}
            </label>
          )}
          {hint && <InfoTip text={hint} title={label} size={14} />}
        </div>
      )}
      <textarea id={fieldId} className={`qm-textarea ${className}`.trim()} {...rest} />
      {error && <span className="qm-field-error">{error}</span>}
    </div>
  );
}
