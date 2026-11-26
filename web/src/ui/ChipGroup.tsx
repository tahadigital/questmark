import { Chip, type ChipTone } from './Chip';

export interface ChipOption<T> {
  value: T;
  label: string;
  tone?: ChipTone;
}

export interface ChipGroupProps<T extends string> {
  options: ChipOption<T>[];
  value: T[];
  multi?: boolean;
  onChange(next: T[]): void;
  className?: string;
}

export function ChipGroup<T extends string>({
  options,
  value,
  multi = true,
  onChange,
  className = '',
}: ChipGroupProps<T>) {
  const toggle = (item: T) => {
    const exists = value.includes(item);
    if (multi) {
      onChange(exists ? value.filter((v) => v !== item) : [...value, item]);
    } else {
      onChange(exists ? [] : [item]);
    }
  };

  return (
    <div className={`qm-chip-group ${className}`.trim()}>
      {options.map((opt) => (
        <Chip
          key={opt.value}
          selected={value.includes(opt.value)}
          tone={opt.tone ?? 'neutral'}
          onClick={() => toggle(opt.value)}
        >
          {opt.label}
        </Chip>
      ))}
    </div>
  );
}
