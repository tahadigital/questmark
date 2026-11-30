import { useEffect, useRef, useState } from 'react';
import { getBlob } from '../../core/db/blobs';
import type { BookConfig } from '../../core/types';
import type { LayoutPlan, PagePlan } from '../../pdf/layout';
import { Badge, BRAND_RING_PATH, BRAND_TAIL_PATH, Button, Icon } from '../../ui';

const PAGE_KIND_LABELS: Record<PagePlan['kind'], string> = {
  cover: 'Kapak',
  toc: 'İçindekiler',
  section: 'Bölüm',
  questions: 'Sorular',
  solutions: 'Çözümler',
  answers: 'Cevap Anahtarı',
  golden_rules: 'Altın Kurallar',
  optic_form: 'Optik Form',
  pocket_rules: 'Cep Özet',
};

function drawPageToCanvas(
  canvas: HTMLCanvasElement,
  page: PagePlan,
  images: Map<string, HTMLImageElement>,
  tonerSaver: boolean,
): void {
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const targetCssW = 420;
  const scale = targetCssW / page.width;
  const targetCssH = Math.round(page.height * scale);

  canvas.width = Math.round(targetCssW * dpr);
  canvas.height = Math.round(targetCssH * dpr);
  canvas.style.width = '100%';
  canvas.style.height = 'auto';

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr * scale, dpr * scale);

  // Paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, page.width, page.height);

  // Draw all boxes
  for (const box of page.boxes) {
    ctx.save();
    switch (box.kind) {
      case 'rect': {
        if (box.opacity != null) ctx.globalAlpha = box.opacity;
        if (box.fill) {
          ctx.fillStyle = box.fill;
          ctx.fillRect(box.x, box.y, box.w, box.h);
        }
        if (box.stroke) {
          ctx.strokeStyle = box.stroke;
          ctx.lineWidth = box.strokeWidth ?? 0.75;
          ctx.strokeRect(box.x, box.y, box.w, box.h);
        }
        break;
      }
      case 'line': {
        ctx.strokeStyle = box.stroke;
        ctx.lineWidth = box.strokeWidth ?? 0.75;
        if (box.dash) ctx.setLineDash(box.dash);
        ctx.beginPath();
        ctx.moveTo(box.x1, box.y1);
        ctx.lineTo(box.x2, box.y2);
        ctx.stroke();
        break;
      }
      case 'circle': {
        if (box.opacity != null) ctx.globalAlpha = box.opacity;
        ctx.beginPath();
        ctx.arc(box.cx, box.cy, box.r, 0, Math.PI * 2);
        if (box.fill) {
          ctx.fillStyle = box.fill;
          ctx.fill();
        }
        if (box.stroke) {
          ctx.strokeStyle = box.stroke;
          ctx.lineWidth = box.strokeWidth ?? 1;
          ctx.stroke();
        }
        break;
      }
      case 'text': {
        ctx.fillStyle = box.color;
        ctx.font = `${box.font === 'bold' ? '700' : '400'} ${box.size}px "Noto Sans", system-ui, sans-serif`;
        ctx.textBaseline = 'top';
        ctx.textAlign = box.align ?? 'left';
        const tx =
          box.align === 'center'
            ? box.x + box.w / 2
            : box.align === 'right'
              ? box.x + box.w
              : box.x;
        box.lines.forEach((line, idx) => {
          ctx.fillText(line, tx, box.y + idx * box.lineHeight);
        });
        break;
      }
      case 'chip': {
        ctx.fillStyle = box.bg;
        ctx.fillRect(box.x, box.y, box.w, box.h);
        if (box.border) {
          ctx.strokeStyle = box.border;
          ctx.lineWidth = 0.6;
          ctx.strokeRect(box.x, box.y, box.w, box.h);
        }
        const fSize = box.size ?? 8;
        ctx.fillStyle = box.color;
        ctx.font = `700 ${fSize}px "Noto Sans", system-ui, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(box.text, box.x + box.w / 2, box.y + box.h / 2);
        break;
      }
      case 'image': {
        const img = images.get(box.blobId);
        if (img && img.complete && img.naturalWidth > 0) {
          if (tonerSaver) ctx.filter = 'grayscale(100%) contrast(112%)';
          ctx.drawImage(img, box.x, box.y, box.w, box.h);
          ctx.filter = 'none';
        } else {
          ctx.fillStyle = '#F3F1EB';
          ctx.fillRect(box.x, box.y, box.w, box.h);
          ctx.fillStyle = '#8C929D';
          ctx.font = '600 9px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Soru Görseli', box.x + box.w / 2, box.y + box.h / 2);
        }
        if (box.border) {
          ctx.strokeStyle = '#DFDCD3';
          ctx.lineWidth = 0.5;
          ctx.strokeRect(box.x, box.y, box.w, box.h);
        }
        break;
      }
      case 'solution_area': {
        ctx.fillStyle = '#FDFDFB';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.strokeStyle = '#D7D4CB';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(box.x, box.y, box.w, box.h);

        if (box.label && box.h >= 22) {
          ctx.fillStyle = '#9EA3AC';
          ctx.font = '400 7px system-ui, sans-serif';
          ctx.textBaseline = 'top';
          ctx.fillText(box.label, box.x + 6, box.y + 4);
        }

        if (box.guide === 'lines') {
          ctx.strokeStyle = '#D4D3CE';
          ctx.lineWidth = 0.45;
          for (let ly = box.y + 20; ly < box.y + box.h - 6; ly += 18) {
            ctx.beginPath();
            ctx.moveTo(box.x + 8, ly);
            ctx.lineTo(box.x + box.w - 8, ly);
            ctx.stroke();
          }
        } else if (box.guide === 'grid') {
          ctx.strokeStyle = '#DCDBD6';
          ctx.lineWidth = 0.35;
          for (let lx = box.x + 14; lx < box.x + box.w - 4; lx += 14) {
            ctx.beginPath();
            ctx.moveTo(lx, box.y + 14);
            ctx.lineTo(lx, box.y + box.h - 4);
            ctx.stroke();
          }
          for (let ly = box.y + 16; ly < box.y + box.h - 4; ly += 14) {
            ctx.beginPath();
            ctx.moveTo(box.x + 4, ly);
            ctx.lineTo(box.x + box.w - 4, ly);
            ctx.stroke();
          }
        } else if (box.guide === 'dots') {
          ctx.fillStyle = '#C4C3BE';
          for (let ly = box.y + 18; ly < box.y + box.h - 6; ly += 14) {
            for (let lx = box.x + 10; lx < box.x + box.w - 6; lx += 14) {
              ctx.beginPath();
              ctx.arc(lx, ly, 0.85, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        break;
      }
      case 'brand_mark': {
        if (box.opacity != null) ctx.globalAlpha = box.opacity;
        const inset = box.tileBg ? box.size * 0.08 : 0;
        const innerSize = box.tileBg ? box.size * 0.84 : box.size;
        const sc = innerSize / 100;
        if (box.tileBg) {
          ctx.fillStyle = box.tileBg;
          ctx.fillRect(box.x, box.y, box.size, box.size);
        }
        if (typeof Path2D !== 'undefined') {
          ctx.save();
          ctx.translate(box.x + inset, box.y + inset);
          ctx.scale(sc, sc);
          ctx.fillStyle = box.ringColor;
          ctx.fill(new Path2D(BRAND_RING_PATH));
          ctx.fillStyle = box.tailColor;
          ctx.fill(new Path2D(BRAND_TAIL_PATH));
          ctx.restore();
        }
        break;
      }
    }
    ctx.restore();
  }

  // Page Chrome (header, 2-col divider, rotated footer answer key, page number)
  const marginX = page.width < 480 ? 30 : 42;
  if (page.headerLeft || page.headerRight) {
    const hy = page.width < 480 ? 18 : 22;
    ctx.fillStyle = '#737A86';
    ctx.textBaseline = 'top';
    if (page.headerLeft) {
      ctx.font = '700 8px "Noto Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(page.headerLeft, marginX, hy);
    }
    if (page.headerRight) {
      ctx.font = '400 8px "Noto Sans", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(page.headerRight, page.width - marginX, hy);
    }
    ctx.strokeStyle = '#D7D4CB';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(marginX, hy + 13);
    ctx.lineTo(page.width - marginX, hy + 13);
    ctx.stroke();
  }

  if (
    page.columnDividerX != null &&
    page.columnDividerTop != null &&
    page.columnDividerBottom != null
  ) {
    ctx.strokeStyle = '#CECCC4';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(page.columnDividerX, page.columnDividerTop);
    ctx.lineTo(page.columnDividerX, page.columnDividerBottom);
    ctx.stroke();
  }

  if (page.rotatedFooterAnswers && page.rotatedFooterAnswers.length > 0) {
    const strip = `CEVAP ANAHTARI: ${page.rotatedFooterAnswers.map((a) => `${a.num}-${a.answer}`).join(' · ')}`;
    const lineY = page.height - 38;
    ctx.save();
    ctx.strokeStyle = '#D7D4CB';
    ctx.lineWidth = 0.5;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(marginX, lineY);
    ctx.lineTo(page.width - marginX, lineY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.translate(page.width / 2, lineY + 10);
    ctx.rotate(Math.PI);
    ctx.fillStyle = '#737A86';
    ctx.font = '400 7.2px "Noto Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(strip, 0, 0);
    ctx.restore();
  }

  if (page.showPageNumber) {
    ctx.fillStyle = '#737A86';
    ctx.font = '700 8.5px "Noto Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(page.pageNo), page.width / 2, page.height - 10);
  }

  ctx.restore();
}

export interface BookPreviewProps {
  plan: LayoutPlan;
  tonerSaver?: boolean;
}

export function BookPreview({ plan, tonerSaver = false }: BookPreviewProps) {
  const [pageIndex, setPageIndex] = useState(0);
  const [imgVersion, setImgVersion] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const urlCleanupRef = useRef<string[]>([]);

  const clampedIdx = Math.min(pageIndex, Math.max(0, plan.pages.length - 1));
  const currentPage = plan.pages[clampedIdx];

  useEffect(() => {
    if (pageIndex >= plan.pages.length) {
      setPageIndex(0);
    }
  }, [plan.pages.length, pageIndex]);

  // Load blob images needed by current page
  useEffect(() => {
    if (!currentPage) return;
    const neededIds = currentPage.boxes
      .filter((b): b is Extract<typeof b, { kind: 'image' }> => b.kind === 'image')
      .map((b) => b.blobId)
      .filter((id) => !imgCacheRef.current.has(id));

    if (neededIds.length === 0) return;

    let active = true;
    Promise.all(
      neededIds.map(async (id) => {
        const rec = await getBlob(id);
        if (!rec || !active) return;
        const url = URL.createObjectURL(rec.data);
        urlCleanupRef.current.push(url);
        const img = new Image();
        img.onload = () => {
          if (active) setImgVersion((v) => v + 1);
        };
        img.src = url;
        imgCacheRef.current.set(id, img);
      }),
    ).catch(() => {
      // ignore preview load errors
    });

    return () => {
      active = false;
    };
  }, [currentPage]);

  useEffect(() => {
    return () => {
      for (const u of urlCleanupRef.current) URL.revokeObjectURL(u);
      urlCleanupRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!canvasRef.current || !currentPage) return;
    drawPageToCanvas(canvasRef.current, currentPage, imgCacheRef.current, tonerSaver);
  }, [currentPage, imgVersion, tonerSaver]);

  if (!currentPage) return null;

  return (
    <div className="qm-book-preview">
      <div className="qm-preview-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Badge tone="primary">{PAGE_KIND_LABELS[currentPage.kind]}</Badge>
          <span className="tabular" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)', fontWeight: 700 }}>
            Sayfa {clampedIdx + 1} / {plan.pages.length}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Button
            variant="secondary"
            size="sm"
            icon="chevron-left"
            disabled={clampedIdx <= 0}
            onClick={() => setPageIndex((i) => Math.max(0, i - 1))}
            aria-label="Önceki sayfa"
          />
          <Button
            variant="secondary"
            size="sm"
            icon="chevron-right"
            disabled={clampedIdx >= plan.pages.length - 1}
            onClick={() => setPageIndex((i) => Math.min(plan.pages.length - 1, i + 1))}
            aria-label="Sonraki sayfa"
          />
        </div>
      </div>

      <div className="qm-preview-stage">
        <div className="qm-preview-sheet">
          <canvas ref={canvasRef} />
        </div>
      </div>

      {plan.pages.length > 1 && (
        <div className="qm-preview-pills">
          {plan.pages.slice(0, 14).map((p, idx) => (
            <button
              key={p.pageNo}
              type="button"
              className={`qm-preview-pill tabular ${idx === clampedIdx ? 'active' : ''}`}
              onClick={() => setPageIndex(idx)}
            >
              {p.pageNo} · {PAGE_KIND_LABELS[p.kind].slice(0, 5)}
            </button>
          ))}
          {plan.pages.length > 14 && (
            <span style={{ fontSize: 11, color: 'var(--text-3)', alignSelf: 'center' }}>
              +{plan.pages.length - 14} sayfa
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Miniature stylized CSS cover thumbnail for MyBooksList and cover style picker.
 */
export function MiniCoverThumb({
  cover,
  accent,
  title,
  size = 'md',
}: {
  cover: BookConfig['cover'];
  accent: string;
  title?: string;
  size?: 'sm' | 'md';
}) {
  const col = accent || '#2F7A6B';
  return (
    <div className={`qm-mini-cover qm-mini-cover-${cover} qm-mini-cover-${size}`} style={{ ['--cover-accent' as string]: col }}>
      {cover === 'minimal' && (
        <>
          <div className="mc-top-bar" />
          <div className="mc-title">{title || 'Başlık'}</div>
          <div className="mc-rule" />
        </>
      )}
      {cover === 'band' && (
        <>
          <div className="mc-side-band" />
          <div className="mc-title mc-title-band">{title || 'Başlık'}</div>
        </>
      )}
      {cover === 'osym' && (
        <div className="mc-osym-frame">
          <div className="mc-osym-head">YKS</div>
          <div className="mc-title">{title || 'FASİKÜL'}</div>
        </div>
      )}
      {cover === 'grid' && (
        <>
          <div className="mc-dark-box">
            <div className="mc-dark-stripe" />
            <div className="mc-title mc-title-light">{title || 'Başlık'}</div>
          </div>
        </>
      )}
      {cover === 'none' && (
        <div className="mc-none-wrap">
          <div className="mc-none-banner" />
          <div className="mc-none-lines">
            <span />
            <span />
            <span />
          </div>
          <Icon name="file-text" size={14} style={{ color: 'var(--text-3)', marginTop: 'auto' }} />
        </div>
      )}
    </div>
  );
}
