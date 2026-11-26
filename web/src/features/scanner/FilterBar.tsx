import type { CleanMode } from '../../core/types';
import { Icon, type IconName, Switch } from '../../ui';

export interface FilterBarProps {
  mode: CleanMode;
  busy?: boolean;
  highQuality?: boolean;
  dimPaper?: boolean;
  onModeChange(mode: CleanMode): void;
  onRotate?(): void;
  onHighQualityChange?(hq: boolean): void;
  onDimPaperChange?(dim: boolean): void;
}

const FILTER_OPTIONS: {
  mode: CleanMode;
  label: string;
  sub: string;
  icon: IconName;
}[] = [
  { mode: 'bw', label: 'Siyah-Beyaz Belge', sub: 'Gölge siler · Baskı netliği', icon: 'file-text' },
  { mode: 'enhanced', label: 'Sihirli Temizlik', sub: 'Renkli · Gölge dengeler', icon: 'sparkles' },
  { mode: 'gray', label: 'Gri Tonlama', sub: 'Yüksek kontrast gri', icon: 'layers' },
  { mode: 'original', label: 'Orijinal', sub: 'Ham fotoğraf', icon: 'image' },
];

export function FilterBar({
  mode,
  busy = false,
  highQuality = false,
  dimPaper = false,
  onModeChange,
  onRotate,
  onHighQualityChange,
  onDimPaperChange,
}: FilterBarProps): JSX.Element {
  return (
    <div className="qm-filter-bar" data-testid="scanner-filter-bar">
      <div className="qm-filter-grid" role="radiogroup" aria-label="Belge filtresi">
        {FILTER_OPTIONS.map((opt) => {
          const active = opt.mode === mode;
          return (
            <button
              key={opt.mode}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={busy}
              data-testid={`filter-${opt.mode}`}
              className={`qm-filter-pill ${active ? 'active' : ''}`}
              onClick={() => onModeChange(opt.mode)}
            >
              <span className="qm-filter-pill-icon">
                <Icon name={opt.icon} size={18} />
              </span>
              <span className="qm-filter-pill-text">
                <strong>{opt.label}</strong>
                <span>{opt.sub}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="qm-filter-extras">
        {onRotate && (
          <button
            type="button"
            className="qm-chip"
            disabled={busy}
            onClick={onRotate}
          >
            <Icon name="rotate-cw" size={14} />
            <span>90° Döndür</span>
          </button>
        )}

        {onHighQualityChange && (
          <div className="qm-filter-switch">
            <Switch
              label="Yüksek kalite (2480px)"
              checked={highQuality}
              disabled={busy}
              onChange={onHighQualityChange}
            />
          </div>
        )}

        {onDimPaperChange && (
          <div className="qm-filter-switch">
            <Switch
              label="Önizlemeyi karart"
              checked={dimPaper}
              onChange={onDimPaperChange}
            />
          </div>
        )}
      </div>
    </div>
  );
}
