import { useEffect, useRef, useState } from 'react';
import type { Point, Quad } from '../../core/types';
import { isConvexQuad } from '../../cv';
import { Badge, Button, Icon } from '../../ui';

export interface CornerEditorProps {
  rawBlob: Blob;
  corners: Quad;
  srcW: number;
  srcH: number;
  confidence?: number;
  isFallback?: boolean;
  processing?: boolean;
  onChange(next: Quad): void;
  onRotate(): void;
  onAutoDetect(): void;
  onFullPage(): void;
  onApply(): void;
}

type DragTarget =
  | { kind: 'corner'; idx: 0 | 1 | 2 | 3 }
  | { kind: 'edge'; idx: 0 | 1 | 2 | 3 };

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

const CORNER_LABELS = ['Sol Üst', 'Sağ Üst', 'Sağ Alt', 'Sol Alt'] as const;

export function CornerEditor({
  rawBlob,
  corners,
  srcW,
  srcH,
  confidence,
  isFallback,
  processing = false,
  onChange,
  onRotate,
  onAutoDetect,
  onFullPage,
  onApply,
}: CornerEditorProps): JSX.Element {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [activeDrag, setActiveDrag] = useState<DragTarget | null>(null);
  const [loupePt, setLoupePt] = useState<Point | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragOriginRef = useRef<{
    target: DragTarget;
    startClientX: number;
    startClientY: number;
    startCorners: Quad;
    stageW: number;
    stageH: number;
  } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(rawBlob);
    setImgUrl(url);
    const img = new Image();
    img.onload = () => setImgEl(img);
    img.src = url;
    return () => {
      URL.revokeObjectURL(url);
      setImgEl(null);
    };
  }, [rawBlob]);

  // Render 2.5x magnifier loupe while dragging a corner
  useEffect(() => {
    const canvas = loupeCanvasRef.current;
    if (!canvas || !imgEl || !loupePt) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 120;
    canvas.width = size;
    canvas.height = size;
    const zoom = 2.5;
    const natW = imgEl.naturalWidth || srcW;
    const natH = imgEl.naturalHeight || srcH;
    const px = (loupePt.x / Math.max(1, srcW)) * natW;
    const py = (loupePt.y / Math.max(1, srcH)) * natH;
    const sample = Math.max(32, Math.min(natW, natH) * 0.16) / (zoom / 2.5);

    ctx.fillStyle = '#14171A';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(imgEl, px - sample / 2, py - sample / 2, sample, sample, 0, 0, size, size);

    ctx.strokeStyle = '#2F7A6B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 5, 0, Math.PI * 2);
    ctx.stroke();
  }, [imgEl, loupePt, srcW, srcH]);

  const startDrag = (target: DragTarget) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setActiveDrag(target);
    dragOriginRef.current = {
      target,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCorners: [
        { ...corners[0] },
        { ...corners[1] },
        { ...corners[2] },
        { ...corners[3] },
      ],
      stageW: rect.width,
      stageH: rect.height,
    };

    if (target.kind === 'corner') {
      setLoupePt(corners[target.idx]);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const origin = dragOriginRef.current;
    if (!origin) return;
    e.preventDefault();

    const dx = ((e.clientX - origin.startClientX) / origin.stageW) * srcW;
    const dy = ((e.clientY - origin.startClientY) / origin.stageH) * srcH;

    const next: Quad = [
      { ...origin.startCorners[0] },
      { ...origin.startCorners[1] },
      { ...origin.startCorners[2] },
      { ...origin.startCorners[3] },
    ];

    if (origin.target.kind === 'corner') {
      const i = origin.target.idx;
      next[i] = {
        x: Math.round(clamp(origin.startCorners[i].x + dx, 0, srcW)),
        y: Math.round(clamp(origin.startCorners[i].y + dy, 0, srcH)),
      };
      setLoupePt(next[i]);
    } else {
      const i = origin.target.idx;
      const j = ((i + 1) % 4) as 0 | 1 | 2 | 3;
      next[i] = {
        x: Math.round(clamp(origin.startCorners[i].x + dx, 0, srcW)),
        y: Math.round(clamp(origin.startCorners[i].y + dy, 0, srcH)),
      };
      next[j] = {
        x: Math.round(clamp(origin.startCorners[j].x + dx, 0, srcW)),
        y: Math.round(clamp(origin.startCorners[j].y + dy, 0, srcH)),
      };
      setLoupePt({
        x: (next[i].x + next[j].x) * 0.5,
        y: (next[i].y + next[j].y) * 0.5,
      });
    }

    onChange(next);
  };

  const endDrag = () => {
    dragOriginRef.current = null;
    setActiveDrag(null);
    setLoupePt(null);
  };

  const convex = isConvexQuad(corners);
  const pct = (p: Point) => ({
    x: (p.x / Math.max(1, srcW)) * 100,
    y: (p.y / Math.max(1, srcH)) * 100,
  });

  const normPts = corners.map(pct);
  const svgPoints = normPts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

  // Even-odd mask path: full rectangle minus inner quad
  const maskPath = `M 0 0 H 100 V 100 H 0 Z M ${normPts[0].x} ${normPts[0].y} L ${normPts[1].x} ${normPts[1].y} L ${normPts[2].x} ${normPts[2].y} L ${normPts[3].x} ${normPts[3].y} Z`;

  const midpoints = ([0, 1, 2, 3] as const).map((i) => {
    const a = normPts[i];
    const b = normPts[(i + 1) % 4];
    return { idx: i, x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
  });

  return (
    <div
      className="qm-corner-editor"
      data-testid="corner-editor"
      data-corners={JSON.stringify(corners)}
      data-is-fallback={String(Boolean(isFallback))}
    >
      <div className="qm-corner-status-row">
        <div className="qm-corner-badges">
          {!convex ? (
            <Badge tone="danger">Köşeler kesişiyor — düzeltin</Badge>
          ) : isFallback ? (
            <Badge tone="warning">Belge kenarı zayıf — manuel ayarlayın</Badge>
          ) : (
            <Badge tone="success">
              Belge kenarı algılandı
              {confidence != null ? ` (%${Math.round(confidence * 100)})` : ''}
            </Badge>
          )}
        </div>

        <div className="qm-corner-tools">
          <Button size="sm" variant="ghost" icon="sparkles" onClick={onAutoDetect}>
            Otomatik
          </Button>
          <Button size="sm" variant="ghost" icon="scan" onClick={onFullPage}>
            Tam Sayfa
          </Button>
          <Button size="sm" variant="ghost" icon="rotate-cw" onClick={onRotate}>
            90°
          </Button>
        </div>
      </div>

      <div className="qm-corner-viewport">
        <div
          ref={stageRef}
          className="qm-corner-stage"
          style={{ aspectRatio: `${srcW} / ${srcH}` }}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {imgUrl && <img src={imgUrl} alt="Taranan ham sayfa" className="qm-corner-img" draggable={false} />}

          <svg
            className="qm-corner-svg"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d={maskPath} fill="rgba(17, 19, 21, 0.5)" fillRule="evenodd" />
            <polygon
              points={svgPoints}
              fill="none"
              stroke={convex ? '#2F7A6B' : '#CC5546'}
              strokeWidth="0.7"
              vectorEffect="non-scaling-stroke"
              style={{ strokeWidth: 2.5 }}
            />
          </svg>

          {/* Edge midpoint drag handles */}
          {midpoints.map((m) => (
            <button
              key={`edge-${m.idx}`}
              type="button"
              className="qm-edge-handle"
              style={{ left: `${m.x}%`, top: `${m.y}%` }}
              aria-label={`Kenar ${m.idx + 1} taşı`}
              onPointerDown={startDrag({ kind: 'edge', idx: m.idx })}
            >
              <span className="qm-edge-handle-bar" />
            </button>
          ))}

          {/* 4 Corner handles (48px touch hit area) */}
          {([0, 1, 2, 3] as const).map((idx) => {
            const p = normPts[idx];
            const isActive = activeDrag?.kind === 'corner' && activeDrag.idx === idx;
            return (
              <button
                key={`corner-${idx}`}
                type="button"
                className={`qm-corner-handle ${isActive ? 'active' : ''}`}
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
                aria-label={`${CORNER_LABELS[idx]} köşe`}
                data-testid={`corner-handle-${idx}`}
                onPointerDown={startDrag({ kind: 'corner', idx })}
              >
                <span className="qm-corner-handle-ring" />
              </button>
            );
          })}

          {/* Zoomed 2.5x Loupe Preview */}
          {loupePt && (
            <div
              className={`qm-loupe ${loupePt.x < srcW * 0.5 ? 'qm-loupe-right' : 'qm-loupe-left'}`}
              aria-hidden="true"
            >
              <canvas ref={loupeCanvasRef} />
            </div>
          )}
        </div>
      </div>

      <div className="qm-corner-apply-row">
        <span className="qm-corner-tip">
          <Icon name="scan" size={15} />
          <span>4 köşeyi sayfa sınırlarına oturtup düzeltin</span>
        </span>
        <Button
          variant="primary"
          size="md"
          icon="check"
          loading={processing}
          disabled={!convex || processing}
          onClick={onApply}
        >
          Düzelt ve Uygula
        </Button>
      </div>
    </div>
  );
}
