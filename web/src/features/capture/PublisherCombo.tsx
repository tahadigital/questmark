import { useId, useMemo, useRef, useState } from 'react';
import { norm } from '../../core/db/query';
import { PUBLISHER_GROUPS } from '../../core/taxonomy/publishers';
import { Icon } from '../../ui';

export interface PublisherComboProps {
  value: string;
  onChange(value: string): void;
  label?: string;
  placeholder?: string;
  id?: string;
}

export function PublisherCombo({
  value,
  onChange,
  label = 'Yayınevi / Kaynak',
  placeholder = 'Yayınevi ara veya yaz (örn. Özdebir, 3D, Bilgi Sarmal)...',
  id,
}: PublisherComboProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [open, setOpen] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string>('all');
  const containerRef = useRef<HTMLDivElement | null>(null);

  const query = norm(value);

  const filteredGroups = useMemo(() => {
    const groups =
      activeGroupId === 'all'
        ? PUBLISHER_GROUPS
        : PUBLISHER_GROUPS.filter((g) => g.id === activeGroupId);

    if (!query) return groups;

    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => norm(item).includes(query) || norm(g.label).includes(query)),
      }))
      .filter((g) => g.items.length > 0);
  }, [activeGroupId, query]);

  const handleSelect = (publisher: string) => {
    onChange(publisher);
    setOpen(false);
  };

  return (
    <div
      className="qm-field qm-publisher-combo"
      ref={containerRef}
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      {label && (
        <label htmlFor={inputId} className="qm-field-label">
          {label}
        </label>
      )}

      <div className="qm-combo-input-wrap">
        <input
          id={inputId}
          type="text"
          className="qm-input qm-combo-input"
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {value ? (
          <button
            type="button"
            className="qm-combo-clear"
            aria-label="Yayınevini temizle"
            onClick={() => {
              onChange('');
              setOpen(true);
            }}
          >
            <Icon name="x" size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="qm-combo-clear"
            aria-label="Yayınevi listesini aç"
            onClick={() => setOpen((prev) => !prev)}
          >
            <Icon name="chevron-down" size={16} />
          </button>
        )}
      </div>

      {open && (
        <div className="qm-combo-panel" role="listbox" aria-label="Yayınevi seçenekleri">
          <div className="qm-combo-group-tabs">
            <button
              type="button"
              className={`qm-combo-group-tab ${activeGroupId === 'all' ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setActiveGroupId('all')}
            >
              Tümü
            </button>
            {PUBLISHER_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`qm-combo-group-tab ${activeGroupId === g.id ? 'active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setActiveGroupId(g.id)}
              >
                {g.label.split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="qm-combo-scroll">
            {filteredGroups.length === 0 ? (
              <div className="qm-combo-empty">
                <span>Eşleşen hazır yayınevi yok.</span>
                {value.trim() && (
                  <button
                    type="button"
                    className="qm-combo-custom-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(value.trim())}
                  >
                    &ldquo;{value.trim()}&rdquo; olarak kullan
                  </button>
                )}
              </div>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.id} className="qm-combo-group">
                  <div className="qm-combo-group-label">{group.label}</div>
                  <div className="qm-combo-chips">
                    {group.items.map((item) => {
                      const active = norm(item) === query && query.length > 0;
                      return (
                        <button
                          key={item}
                          type="button"
                          role="option"
                          aria-selected={active}
                          className={`qm-combo-item ${active ? 'selected' : ''}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelect(item)}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
