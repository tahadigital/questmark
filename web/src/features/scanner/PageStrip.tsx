import { useBlobUrl } from '../../core/db/blobs';
import { CLEAN_MODE_LABELS } from '../../core/taxonomy/labels';
import type { ScanPage } from '../../core/types';
import { Icon } from '../../ui';

export interface PageStripProps {
  pages: ScanPage[];
  activeIndex: number;
  onSelect(index: number): void;
  onMove(from: number, to: number): void;
  onDelete(index: number): void;
  onAddPage(): void;
}

function PageThumbItem({
  page,
  index,
  total,
  active,
  onSelect,
  onMove,
  onDelete,
}: {
  page: ScanPage;
  index: number;
  total: number;
  active: boolean;
  onSelect(): void;
  onMove(to: number): void;
  onDelete(): void;
}) {
  const url = useBlobUrl(page.outBlobId ?? page.rawBlobId);

  return (
    <div className={`qm-page-thumb ${active ? 'active' : ''}`}>
      <button
        type="button"
        className="qm-page-thumb-btn"
        aria-current={active ? 'true' : undefined}
        aria-label={`Sayfa ${index + 1}`}
        onClick={onSelect}
      >
        {url ? (
          <img src={url} alt={`Sayfa ${index + 1}`} />
        ) : (
          <span className="qm-page-thumb-placeholder">
            <Icon name="file-text" size={18} />
          </span>
        )}
        <span className="qm-page-thumb-num tabular">{index + 1}</span>
        <span className="qm-page-thumb-filter">{CLEAN_MODE_LABELS[page.filter]}</span>
      </button>

      <div className="qm-page-thumb-controls">
        {index > 0 && (
          <button
            type="button"
            className="qm-page-ctrl-btn"
            aria-label={`Sayfa ${index + 1} sola taşı`}
            onClick={(e) => {
              e.stopPropagation();
              onMove(index - 1);
            }}
          >
            <Icon name="chevron-left" size={13} />
          </button>
        )}
        {index < total - 1 && (
          <button
            type="button"
            className="qm-page-ctrl-btn"
            aria-label={`Sayfa ${index + 1} sağa taşı`}
            onClick={(e) => {
              e.stopPropagation();
              onMove(index + 1);
            }}
          >
            <Icon name="chevron-right" size={13} />
          </button>
        )}
        <button
          type="button"
          className="qm-page-ctrl-btn qm-page-ctrl-del"
          aria-label={`Sayfa ${index + 1} sil`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <Icon name="x" size={13} />
        </button>
      </div>
    </div>
  );
}

export function PageStrip({
  pages,
  activeIndex,
  onSelect,
  onMove,
  onDelete,
  onAddPage,
}: PageStripProps): JSX.Element {
  return (
    <div className="qm-page-strip" aria-label="Tarama sayfaları">
      {pages.map((p, idx) => (
        <PageThumbItem
          key={`${p.rawBlobId}-${idx}`}
          page={p}
          index={idx}
          total={pages.length}
          active={idx === activeIndex}
          onSelect={() => onSelect(idx)}
          onMove={(to) => onMove(idx, to)}
          onDelete={() => onDelete(idx)}
        />
      ))}

      <button type="button" className="qm-page-add-tile" onClick={onAddPage}>
        <Icon name="plus" size={20} />
        <span>Sayfa Ekle</span>
      </button>
    </div>
  );
}
