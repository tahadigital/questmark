import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { putBlob } from '../../core/db/blobs';
import { Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import type { Question } from '../../core/types';
import { Button, Icon } from '../../ui';

interface StrokePoint {
  x: number;
  y: number;
  p: number;
}

interface Stroke {
  color: string;
  size: number;
  alpha: number;
  points: StrokePoint[];
}

const PEN_TOOLS = [
  { id: 'ink-dark', label: 'Siyah', color: '#1E2227', size: 2.8, alpha: 1 },
  { id: 'ink-red', label: 'Kırmızı', color: '#CC5546', size: 2.8, alpha: 1 },
  { id: 'ink-blue', label: 'Mavi', color: '#3366CC', size: 2.8, alpha: 1 },
  { id: 'highlighter', label: 'Fosforlu', color: '#FACC15', size: 16, alpha: 0.34 },
] as const;

export interface ScratchpadProps {
  question: Question;
  imageUrl: string | null;
  onClose(): void;
  onSolutionSaved(blobId: string): void;
}

/**
 * Full canvas Scratchpad (Karalama Tahtası) overlay (§14 A3):
 * - Positioned over the question image; disables swipe while open.
 * - Pointer events + stylus/touch pressure, 3 ink colors + highlighter, undo & clear.
 * - "Çözüm görseli olarak kaydet" exports composited image as solution blob & appends to solutionImageIds.
 */
export function Scratchpad({
  question,
  imageUrl,
  onClose,
  onSolutionSaved,
}: ScratchpadProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const pointerIdRef = useRef<number | null>(null);

  const [toolIdx, setToolIdx] = useState(0);
  const [strokeCount, setStrokeCount] = useState(0);
  const [saving, setSaving] = useState(false);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const all = activeStrokeRef.current
      ? [...strokesRef.current, activeStrokeRef.current]
      : strokesRef.current;

    for (const s of all) {
      if (s.points.length === 0) continue;
      ctx.save();
      ctx.globalAlpha = s.alpha;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;

      if (s.points.length === 1) {
        const pt = s.points[0];
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(1.2, (s.size * (0.6 + pt.p * 0.6)) / 2), 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (let i = 1; i < s.points.length; i++) {
          const prev = s.points[i - 1];
          const curr = s.points[i];
          ctx.lineWidth = Math.max(1.2, s.size * (0.65 + curr.p * 0.55));
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }, []);

  // Size canvas to container cleanly
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      redraw();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    return () => ro?.disconnect();
  }, [redraw]);

  const toLocalPoint = (e: PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      p: e.pressure > 0 && e.pressure <= 1 ? e.pressure : 0.5,
    };
  };

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const tool = PEN_TOOLS[toolIdx];
    pointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    activeStrokeRef.current = {
      color: tool.color,
      size: tool.size,
      alpha: tool.alpha,
      points: [toLocalPoint(e)],
    };
    redraw();
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (pointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    e.stopPropagation();
    activeStrokeRef.current.points.push(toLocalPoint(e));
    redraw();
  };

  const endStroke = (e: PointerEvent<HTMLCanvasElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    pointerIdRef.current = null;
    if (activeStrokeRef.current) {
      strokesRef.current.push(activeStrokeRef.current);
      activeStrokeRef.current = null;
      setStrokeCount(strokesRef.current.length);
      redraw();
    }
  };

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    redraw();
  };

  const handleClear = () => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    redraw();
  };

  const handleSaveAsSolution = async () => {
    const drawCanvas = canvasRef.current;
    if (!drawCanvas || strokesRef.current.length === 0 || saving) return;
    setSaving(true);
    try {
      const rect = drawCanvas.getBoundingClientRect();
      const outW = Math.max(400, Math.round(rect.width * 2));
      const outH = Math.max(300, Math.round(rect.height * 2));
      const out = document.createElement('canvas');
      out.width = outW;
      out.height = outH;
      const ctx = out.getContext('2d');
      if (!ctx) throw new Error('Canvas bağlamı oluşturulamadı');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);

      // Composite question image underneath if available
      if (imageUrl) {
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Image load failed'));
            el.src = imageUrl;
          });
          // Contain-fit matching card preview
          const scale = Math.min(outW / img.naturalWidth, outH / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
        } catch {
          // Continue with white paper background
        }
      }

      // Overlay drawing canvas
      ctx.drawImage(drawCanvas, 0, 0, outW, outH);

      const blob = await new Promise<Blob>((resolve, reject) => {
        out.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Görsel kodlanamadı'))),
          'image/png',
        );
      });

      const stored = await putBlob(blob, 'solution', { width: outW, height: outH });
      const nextSolutionIds = question.solutionImageIds.includes(stored.id)
        ? question.solutionImageIds
        : [...question.solutionImageIds, stored.id];
      await Questions.update(question.id, { solutionImageIds: nextSolutionIds });
      onSolutionSaved(stored.id);
      toast('Karalama çözüm görseli olarak kaydedildi', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Karalama kaydedilemedi', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="qm-scratchpad-layer" data-no-swipe="true" data-testid="scratchpad">
      <canvas
        ref={canvasRef}
        className="qm-scratchpad-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
      />

      <div className="qm-scratchpad-toolbar">
        <div className="qm-scratchpad-colors" role="radiogroup" aria-label="Kalem renkleri">
          {PEN_TOOLS.map((tool, i) => (
            <button
              key={tool.id}
              type="button"
              role="radio"
              aria-checked={toolIdx === i}
              aria-label={tool.label}
              title={tool.label}
              className={`qm-scratchpad-swatch ${toolIdx === i ? 'active' : ''} ${tool.id === 'highlighter' ? 'highlighter' : ''}`}
              style={{ backgroundColor: tool.color }}
              onClick={() => setToolIdx(i)}
            />
          ))}
        </div>

        <div className="qm-scratchpad-actions">
          <button
            type="button"
            className="qm-scratchpad-icon-btn"
            disabled={strokeCount === 0}
            aria-label="Çizimi geri al"
            title="Geri al"
            onClick={handleUndo}
          >
            <Icon name="undo" size={16} />
          </button>
          <button
            type="button"
            className="qm-scratchpad-icon-btn"
            disabled={strokeCount === 0}
            aria-label="Temizle"
            title="Temizle"
            onClick={handleClear}
          >
            <Icon name="trash" size={16} />
          </button>
          <Button
            variant="primary"
            size="sm"
            icon="download"
            loading={saving}
            disabled={strokeCount === 0}
            onClick={() => void handleSaveAsSolution()}
          >
            Çözüm görseli kaydet
          </Button>
          <button
            type="button"
            className="qm-scratchpad-icon-btn"
            aria-label="Karalamayı kapat"
            title="Kapat (D)"
            onClick={onClose}
          >
            <Icon name="x" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
