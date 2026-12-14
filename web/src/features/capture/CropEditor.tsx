import { useCallback, useEffect, useRef, useState } from 'react';
import { cropRect } from '../../core/image/imageUtils';
import { Button, InfoTip } from '../../ui';
import './capture.css';

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CropEditorProps {
  src: Blob;
  initial?: CropRect;
  confirmLabel?: string;
  cancelLabel?: string;
  onDone(r: { blob: Blob; rect: CropRect; rotation: 0 | 90 | 180 | 270 }): void;
  onCancel(): void;
}

type DragHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_NORM = 0.06;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function displayRectToSourceRect(
  norm: NormRect,
  origW: number,
  origH: number,
  rotation: 0 | 90 | 180 | 270,
): CropRect {
  const swap = rotation === 90 || rotation === 270;
  const dispW = swap ? origH : origW;
  const dispH = swap ? origW : origH;

  const dx = norm.x * dispW;
  const dy = norm.y * dispH;
  const dw = norm.w * dispW;
  const dh = norm.h * dispH;

  if (rotation === 0) {
    return { x: Math.round(dx), y: Math.round(dy), w: Math.round(dw), h: Math.round(dh) };
  }
  if (rotation === 90) {
    return {
      x: Math.round(dy),
      y: Math.round(origH - dx - dw),
      w: Math.round(dh),
      h: Math.round(dw),
    };
  }
  if (rotation === 180) {
    return {
      x: Math.round(origW - dx - dw),
      y: Math.round(origH - dy - dh),
      w: Math.round(dw),
      h: Math.round(dh),
    };
  }
  return {
    x: Math.round(origW - dy - dh),
    y: Math.round(dx),
    w: Math.round(dh),
    h: Math.round(dw),
  };
}

export function CropEditor({
  src,
  initial,
  confirmLabel = 'Onayla',
  cancelLabel = 'Vazgeç',
  onDone,
  onCancel,
}: CropEditorProps): JSX.Element {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [origDims, setOrigDims] = useState<{ w: number; h: number }>({ w: 1000, h: 1000 });
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [rect, setRect] = useState<NormRect>({ x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
  const [dragging, setDragging] = useState<DragHandle | null>(null);
  const [loupePt, setLoupePt] = useState<{ nx: number; ny: number } | null>(null);
  const [applying, setApplying] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragOriginRef = useRef<{
    handle: DragHandle;
    startClientX: number;
    startClientY: number;
    startRect: NormRect;
    stageW: number;
    stageH: number;
  } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(src);
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      const w = img.naturalWidth || 1000;
      const h = img.naturalHeight || 1000;
      setOrigDims({ w, h });
      setImgEl(img);
      if (initial && w > 0 && h > 0) {
        const nx = clamp(initial.x / w, 0, 1 - MIN_NORM);
        const ny = clamp(initial.y / h, 0, 1 - MIN_NORM);
        const nw = clamp(initial.w / w, MIN_NORM, 1 - nx);
        const nh = clamp(initial.h / h, MIN_NORM, 1 - ny);
        setRect({ x: nx, y: ny, w: nw, h: nh });
      } else {
        setRect({ x: 0.03, y: 0.03, w: 0.94, h: 0.94 });
      }
    };
    img.src = url;
    return () => {
      active = false;
      img.onload = null;
      img.onerror = null;
      window.setTimeout(() => URL.revokeObjectURL(url), 500);
    };
  }, [src, initial]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !imgEl) return;
    const swap = rotation === 90 || rotation === 270;
    const targetW = swap ? origDims.h : origDims.w;
    const targetH = swap ? origDims.w : origDims.h;
    const maxPreview = 1400;
    const scale = Math.max(targetW, targetH) > maxPreview ? maxPreview / Math.max(targetW, targetH) : 1;
    const cw = Math.max(1, Math.round(targetW * scale));
    const ch = Math.max(1, Math.round(targetH * scale));
    canvas.width = cw;
    canvas.height = ch;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    const drawW = swap ? ch : cw;
    const drawH = swap ? cw : ch;
    ctx.drawImage(imgEl, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }, [imgEl, origDims, rotation]);

  useEffect(() => {
    const loupe = loupeCanvasRef.current;
    const srcCanvas = previewCanvasRef.current;
    if (!loupe || !srcCanvas || !loupePt) return;
    const ctx = loupe.getContext('2d');
    if (!ctx) return;

    const size = 112;
    loupe.width = size;
    loupe.height = size;
    const zoom = 2.5;
    const sampleSize = size / zoom;
    const cx = loupePt.nx * srcCanvas.width;
    const cy = loupePt.ny * srcCanvas.height;

    ctx.fillStyle = '#181B1E';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(
      srcCanvas,
      cx - sampleSize / 2,
      cy - sampleSize / 2,
      sampleSize,
      sampleSize,
      0,
      0,
      size,
      size,
    );

    ctx.strokeStyle = 'rgba(217, 119, 6, 0.92)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
  }, [loupePt]);

  const handleConfirm = useCallback(async () => {
    setApplying(true);
    try {
      const srcRect = displayRectToSourceRect(rect, origDims.w, origDims.h, rotation);
      let outBlob: Blob;
      try {
        outBlob = await cropRect(src, srcRect, rotation);
      } catch {
        const canvas = previewCanvasRef.current;
        if (canvas) {
          const sx = Math.round(rect.x * canvas.width);
          const sy = Math.round(rect.y * canvas.height);
          const sw = Math.max(1, Math.round(rect.w * canvas.width));
          const sh = Math.max(1, Math.round(rect.h * canvas.height));
          const out = document.createElement('canvas');
          out.width = sw;
          out.height = sh;
          out.getContext('2d')?.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
          outBlob = await new Promise<Blob>((resolve) => {
            out.toBlob((b) => resolve(b ?? src), 'image/jpeg', 0.85);
          });
        } else {
          outBlob = src;
        }
      }
      onDone({ blob: outBlob, rect: srcRect, rotation });
    } finally {
      setApplying(false);
    }
  }, [rect, origDims, rotation, src, onDone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = e.shiftKey ? 0.04 : 0.01;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void handleConfirm();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setRect((r) => ({ ...r, x: clamp(r.x - step, 0, 1 - r.w) }));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setRect((r) => ({ ...r, x: clamp(r.x + step, 0, 1 - r.w) }));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setRect((r) => ({ ...r, y: clamp(r.y - step, 0, 1 - r.h) }));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setRect((r) => ({ ...r, y: clamp(r.y + step, 0, 1 - r.h) }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleConfirm, onCancel]);

  const startDrag = (handle: DragHandle) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const box = stageRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(handle);
    dragOriginRef.current = {
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: rect,
      stageW: box.width,
      stageH: box.height,
    };
  };

  const onDragMove = (e: React.PointerEvent) => {
    const origin = dragOriginRef.current;
    if (!origin) return;
    e.preventDefault();

    const dx = (e.clientX - origin.startClientX) / origin.stageW;
    const dy = (e.clientY - origin.startClientY) / origin.stageH;
    const s = origin.startRect;
    let { x, y, w, h } = s;

    if (origin.handle === 'move') {
      x = clamp(s.x + dx, 0, 1 - s.w);
      y = clamp(s.y + dy, 0, 1 - s.h);
      setRect({ x, y, w, h });
      setLoupePt(null);
      return;
    }

    const right = s.x + s.w;
    const bottom = s.y + s.h;
    let nx = x;
    let ny = y;

    if (origin.handle.includes('w')) {
      x = clamp(s.x + dx, 0, right - MIN_NORM);
      w = right - x;
      nx = x;
    }
    if (origin.handle.includes('e')) {
      w = clamp(s.w + dx, MIN_NORM, 1 - s.x);
      nx = s.x + w;
    }
    if (origin.handle.includes('n')) {
      y = clamp(s.y + dy, 0, bottom - MIN_NORM);
      h = bottom - y;
      ny = y;
    }
    if (origin.handle.includes('s')) {
      h = clamp(s.h + dy, MIN_NORM, 1 - s.y);
      ny = s.y + h;
    }

    if (origin.handle === 'n' || origin.handle === 's') nx = x + w * 0.5;
    if (origin.handle === 'e' || origin.handle === 'w') ny = y + h * 0.5;

    setRect({ x, y, w, h });
    setLoupePt({ nx, ny });
  };

  const endDrag = () => {
    dragOriginRef.current = null;
    setDragging(null);
    setLoupePt(null);
  };

  const swap = rotation === 90 || rotation === 270;
  const aspectRatio = swap
    ? `${origDims.h} / ${origDims.w}`
    : `${origDims.w} / ${origDims.h}`;

  const HANDLES: { id: DragHandle; label: string }[] = [
    { id: 'nw', label: 'Sol üst' },
    { id: 'n', label: 'Üst' },
    { id: 'ne', label: 'Sağ üst' },
    { id: 'e', label: 'Sağ' },
    { id: 'se', label: 'Sağ alt' },
    { id: 's', label: 'Alt' },
    { id: 'sw', label: 'Sol alt' },
    { id: 'w', label: 'Sol' },
  ];

  return (
    <div className="qm-crop-editor">
      <div className="qm-crop-toolbar">
        <div className="qm-crop-toolbar-left">
          <Button
            size="sm"
            variant="secondary"
            icon="rotate-cw"
            onClick={() => setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
          >
            90°
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="refresh"
            onClick={() => {
              setRotation(0);
              setRect({ x: 0, y: 0, w: 1, h: 1 });
            }}
          >
            Sıfırla
          </Button>
        </div>
        <InfoTip
          title="Kırpma"
          text="Köşe ve kenar tutamaçlarını sürükleyerek soruyu çerçevele. Klavye oklarıyla ince ayar yapabilirsin."
        />
      </div>

      <div className="qm-crop-viewport">
        <div
          ref={stageRef}
          className="qm-crop-stage"
          style={{ aspectRatio }}
          onPointerMove={onDragMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <canvas ref={previewCanvasRef} className="qm-crop-canvas" />

          <div className="qm-crop-mask-top" style={{ height: `${rect.y * 100}%` }} />
          <div
            className="qm-crop-mask-bottom"
            style={{ top: `${(rect.y + rect.h) * 100}%` }}
          />
          <div
            className="qm-crop-mask-left"
            style={{
              top: `${rect.y * 100}%`,
              height: `${rect.h * 100}%`,
              width: `${rect.x * 100}%`,
            }}
          />
          <div
            className="qm-crop-mask-right"
            style={{
              top: `${rect.y * 100}%`,
              height: `${rect.h * 100}%`,
              left: `${(rect.x + rect.w) * 100}%`,
            }}
          />

          <div
            className={`qm-crop-box ${dragging ? 'is-dragging' : ''}`}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.w * 100}%`,
              height: `${rect.h * 100}%`,
            }}
            onPointerDown={startDrag('move')}
          >
            <span className="qm-crop-grid-v1" aria-hidden="true" />
            <span className="qm-crop-grid-v2" aria-hidden="true" />
            <span className="qm-crop-grid-h1" aria-hidden="true" />
            <span className="qm-crop-grid-h2" aria-hidden="true" />

            {HANDLES.map((h) => (
              <button
                key={h.id}
                type="button"
                aria-label={h.label}
                className={`qm-crop-handle qm-crop-handle-${h.id}`}
                onPointerDown={startDrag(h.id)}
              >
                <span className="qm-crop-handle-vis qm-crop-handle-pop" />
              </button>
            ))}
          </div>

          {loupePt && (
            <div
              className={`qm-loupe ${loupePt.nx < 0.5 ? 'qm-loupe-right' : 'qm-loupe-left'}`}
              aria-hidden="true"
            >
              <canvas ref={loupeCanvasRef} />
            </div>
          )}
        </div>
      </div>

      <div className="qm-crop-footer">
        <Button variant="ghost" onClick={onCancel} disabled={applying}>
          {cancelLabel}
        </Button>
        <Button
          variant="primary"
          icon="check"
          loading={applying}
          onClick={() => void handleConfirm()}
          data-testid="crop-confirm-btn"
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
