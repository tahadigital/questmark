import { Badge } from './Badge';

export interface TabItem<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange(v: T): void;
  className?: string;
}

export function Tabs<T extends string>({ items, value, onChange, className = '' }: TabsProps<T>) {
  return (
    <div role="tablist" className={`qm-tabs ${className}`.trim()}>
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={`qm-tab qm-press ${active ? 'active' : ''}`}
            onClick={() => onChange(item.value)}
          >
            <span>{item.label}</span>
            {item.count != null && <Badge tone={active ? 'primary' : 'neutral'}>{item.count}</Badge>}
          </button>
        );
      })}
    </div>
  );
}
