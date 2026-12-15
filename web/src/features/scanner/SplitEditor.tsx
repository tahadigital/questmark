import { useCallback, useEffect, useRef, useState } from 'react';
import { navigate } from '../../app/router';
import { putBlob } from '../../core/db/blobs';
import { Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { cropRect, encode, loadBitmap } from '../../core/image/imageUtils';
import { platform } from '../../core/platform';
import { recordXpEvent } from '../../core/quests';
import { playSound, triggerHaptic } from '../../core/sound';
import { INTENT_LABELS, INTENT_LIST } from '../../core/taxonomy/labels';
import type { Intent } from '../../core/types';
import { suggestQuestionBoxes } from '../../cv';
import { Badge, Button, Card, ConfettiBurst, Icon, InfoTip, QuestMascot } from '../../ui';
import { advanceStickyMeta, MetaForm, recordRecentSubject, useStickyMeta } from '../capture/MetaForm';

export interface SplitBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  questionNo: number;
  intent: Intent;
}

export interface SplitEditorProps {
  pageBlob: Blob;
  pageLabel?: string;
  onBack(): void;
  onSaved?(count: number): void;
  navControls?: JSX.Element;
}

type BoxDragMode = 'move' | 'nw' | 'ne' | 'se' | 'sw' | 'draw';
type SplitSubStep = 'boxes' | 'meta' | 'saved';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeBoxId(): string {
  return `box-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function cropBoxPreserveFormat(
  src: Blob,
  r: { x: number; y: number; w: number; h: number },
): Promise<{ blob: Blob; dims: { width: number; height: number } }> {
  if (src.type === 'image/png') {
    try {
      const bmp = await loadBitmap(src);
      try {
        const sx = Math.max(0, Math.min(bmp.width - 1, Math.round(r.x)));
        const sy = Math.max(0, Math.min(bmp.height - 1, Math.round(r.y)));
        const sw = Math.max(1, Math.min(bmp.width - sx, Math.round(r.w)));
        const sh = Math.max(1, Math.min(bmp.height - sy, Math.round(r.h)));
        const scale = Math.max(sw, sh) > 2000 ? 2000 / Math.max(sw, sh) : 1;
        const dw = Math.max(1, Math.round(sw * scale));
        const dh = Math.max(1, Math.round(sh * scale));

        const canvas = document.createElement('canvas');
        canvas.width = dw;
        canvas.height = dh;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('2D ctx unavailable');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, dw, dh);
        ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, dw, dh);
        const blob = await encode(canvas, 'image/png');
        return { blob, dims: { width: dw, height: dh } };
      } finally {
        bmp.close?.();
      }
    } catch {
      // Fallback below
    }
  }

  const blob = await cropRect(src, r, 0);
  return {
    blob,
    dims: { width: Math.max(1, Math.round(r.w)), height: Math.max(1, Math.round(r.h)) },
  };
}

export function SplitEditor({
  pageBlob,
  pageLabel,
  onBack,
  onSaved,
  navControls,
}: SplitEditorProps): JSX.Element {
  const [meta, setMeta] = useStickyMeta();
  const [subStep, setSubStep] = useState<SplitSubStep>('boxes');
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 1000, h: 1400 });
  const [boxes, setBoxes] = useState<SplitBox[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [drawDraft, setDrawDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    mode: BoxDragMode;
    boxId?: string;
    startClientX: number;
    startClientY: number;
    startPxX: number;
    startPxY: number;
    origBox?: SplitBox;
    stageW: number;
    stageH: number;
  } | null>(null);

  useEffect(() => {
    setSubStep('boxes');
    const url = URL.createObjectURL(pageBlob);
    let active = true;
    setImgUrl(url);
    const img = new Image();
    img.onload = () => {
      if (active && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setDims({ w: img.naturalWidth, h: img.naturalHeight });
      }
    };
    img.src = url;
    return () => {
      active = false;
      img.onload = null;
      img.onerror = null;
      window.setTimeout(() => URL.revokeObjectURL(url), 500);
    };
  }, [pageBlob]);

  const runAutoSegment = useCallback(async () => {
    setDetecting(true);
    try {
      const suggested = await suggestQuestionBoxes(pageBlob);
      const startNo = meta.questionNo ?? 1;
      const mapped: SplitBox[] = suggested.map((b, i) => ({
        id: makeBoxId(),
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        questionNo: startNo + i,
        intent: meta.intent,
      }));
      setBoxes(mapped);
      setSelectedId(mapped[0]?.id ?? null);
    } catch (err) {
      console.error('[SplitEditor] suggestQuestionBoxes failed:', err);
      toast('Kutuları elle çizebilirsin', 'info');
    } finally {
      setDetecting(false);
    }
  }, [pageBlob, meta.intent, meta.questionNo]);

  useEffect(() => {
    void runAutoSegment();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageBlob]);

  const addManualBox = () => {
    const bw = Math.round(dims.w * 0.44);
    const bh = Math.round(dims.h * 0.22);
    const offset = (boxes.length % 4) * 24;
    const maxNo = boxes.reduce((m, b) => Math.max(m, b.questionNo), (meta.questionNo ?? 1) - 1);
    const next: SplitBox = {
      id: makeBoxId(),
      x: Math.round(clamp((dims.w - bw) / 2 + offset, 12, Math.max(12, dims.w - bw - 12))),
      y: Math.round(clamp(dims.h * 0.15 + offset * 2, 12, Math.max(12, dims.h - bh - 12))),
      w: bw,
      h: bh,
      questionNo: maxNo + 1,
      intent: meta.intent,
    };
    setBoxes((prev) => [...prev, next]);
    setSelectedId(next.id);
  };

  const removeBox = (id: string) => {
    setBoxes((prev) => {
      const next = prev.filter((b) => b.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
  };

  const startBoxDrag =
    (mode: Exclude<BoxDragMode, 'draw'>, box: SplitBox) => (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;

      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setSelectedId(box.id);
      dragRef.current = {
        mode,
        boxId: box.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPxX: 0,
        startPxY: 0,
        origBox: { ...box },
        stageW: rect.width,
        stageH: rect.height,
      };
    };

  const startDraw = (e: React.PointerEvent) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('qm-split-img')) {
      return;
    }
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const px = clamp(((e.clientX - rect.left) / rect.width) * dims.w, 0, dims.w);
    const py = clamp(((e.clientY - rect.top) / rect.height) * dims.h, 0, dims.h);
    dragRef.current = {
      mode: 'draw',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPxX: px,
      startPxY: py,
      stageW: rect.width,
      stageH: rect.height,
    };
    setDrawDraft({ x: px, y: py, w: 0, h: 0 });
  };

  const onStagePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.preventDefault();

    const dxPx = ((e.clientX - drag.startClientX) / drag.stageW) * dims.w;
    const dyPx = ((e.clientY - drag.startClientY) / drag.stageH) * dims.h;

    if (drag.mode === 'draw') {
      const curX = clamp(drag.startPxX + dxPx, 0, dims.w);
      const curY = clamp(drag.startPxY + dyPx, 0, dims.h);
      const x0 = Math.min(drag.startPxX, curX);
      const y0 = Math.min(drag.startPxY, curY);
      setDrawDraft({ x: x0, y: y0, w: Math.abs(curX - drag.startPxX), h: Math.abs(curY - drag.startPxY) });
      return;
    }

    if (!drag.origBox || !drag.boxId) return;
    const o = drag.origBox;
    const minW = Math.max(36, dims.w * 0.05);
    const minH = Math.max(36, dims.h * 0.04);

    let { x, y, w, h } = o;
    if (drag.mode === 'move') {
      x = clamp(o.x + dxPx, 0, Math.max(0, dims.w - o.w));
      y = clamp(o.y + dyPx, 0, Math.max(0, dims.h - o.h));
    } else {
      const right = o.x + o.w;
      const bottom = o.y + o.h;
      if (drag.mode.includes('w')) {
        x = clamp(o.x + dxPx, 0, right - minW);
        w = right - x;
      }
      if (drag.mode.includes('e')) {
        w = clamp(o.w + dxPx, minW, dims.w - o.x);
      }
      if (drag.mode.includes('n')) {
        y = clamp(o.y + dyPx, 0, bottom - minH);
        h = bottom - y;
      }
      if (drag.mode.includes('s')) {
        h = clamp(o.h + dyPx, minH, dims.h - o.y);
      }
    }

    const updated = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
    setBoxes((prev) => prev.map((b) => (b.id === drag.boxId ? { ...b, ...updated } : b)));
  };

  const onStagePointerUp = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;

    if (drag.mode === 'draw' && drawDraft) {
      if (drawDraft.w >= Math.max(30, dims.w * 0.04) && drawDraft.h >= Math.max(30, dims.h * 0.03)) {
        const maxNo = boxes.reduce((m, b) => Math.max(m, b.questionNo), (meta.questionNo ?? 1) - 1);
        const created: SplitBox = {
          id: makeBoxId(),
          x: Math.round(drawDraft.x),
          y: Math.round(drawDraft.y),
          w: Math.round(drawDraft.w),
          h: Math.round(drawDraft.h),
          questionNo: maxNo + 1,
          intent: meta.intent,
        };
        setBoxes((prev) => [...prev, created]);
        setSelectedId(created.id);
      }
      setDrawDraft(null);
    }
  };

  const handleSaveAll = async () => {
    if (boxes.length === 0) {
      toast('En az bir soru seçin', 'error');
      return;
    }
    if (!meta.subjectId) {
      toast('Ders seçin', 'error');
      return;
    }

    setSaving(true);
    try {
      let createdCount = 0;
      for (const box of boxes) {
        const cropped = await cropBoxPreserveFormat(pageBlob, {
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
        });
        const stored = await putBlob(cropped.blob, 'question', cropped.dims);
        await Questions.create({
          exam: meta.exam,
          subjectId: meta.subjectId,
          topicId: meta.topicId,
          intent: box.intent,
          denemeId: meta.denemeId,
          questionNo: box.questionNo,
          source: meta.source,
          imageIds: [stored.id],
          note: '',
        });
        createdCount++;
      }

      recordRecentSubject(meta.subjectId);
      setMeta(advanceStickyMeta(meta, createdCount));
      platform.haptic('success');
      playSound('celebrate');
      triggerHaptic('success');
      void recordXpEvent('capture', createdCount * 10);
      setSavedCount(createdCount);
      setSubStep('saved');
      toast(`${createdCount} soru kartı kasaya eklendi`, 'success');
    } catch (err) {
      console.error('[SplitEditor] batch save failed:', err);
      toast('Kaydedilemedi', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Sub-step 3: Celebratory Save Success
  if (subStep === 'saved') {
    return (
      <div className="qm-split-saved qm-step-enter" data-testid="split-editor">
        <ConfettiBurst active count={30} />
        <QuestMascot mood="cheer" size={80} />
        <h2 className="qm-scanner-saved-title">Kaydedildi!</h2>
        <div className="qm-capture-saved-badges tabular">
          <Badge tone="success">{savedCount} soru</Badge>
          <Badge tone="warning">+{savedCount * 10} XP</Badge>
        </div>
        <div className="qm-scanner-saved-actions">
          <Button
            variant="primary"
            size="lg"
            icon="check"
            fullWidth
            onClick={() => {
              setSubStep('boxes');
              onSaved?.(savedCount);
            }}
          >
            Tamam
          </Button>
          <Button
            variant="secondary"
            size="lg"
            icon="vault"
            fullWidth
            onClick={() => navigate('#/vault')}
          >
            Kasa
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="qm-split-editor qm-step-enter" data-testid="split-editor">
      <div className="qm-split-topbar">
        <div className="qm-split-topbar-left">
          <Button
            size="sm"
            variant="ghost"
            icon="arrow-left"
            onClick={() => (subStep === 'meta' ? setSubStep('boxes') : onBack())}
          >
            Geri
          </Button>
          {pageLabel && <Badge tone="primary">{pageLabel}</Badge>}
          <Badge tone={boxes.length > 0 ? 'success' : 'neutral'} className="tabular">
            {boxes.length} kutu
          </Badge>
        </div>

        <div className="qm-split-topbar-right">
          {navControls}
          <InfoTip
            title="Bölme"
            text="Kutuları sürükleyip boyutlandırabilir veya boş alana sürükleyerek yeni soru kutusu çizebilirsin."
          />
        </div>
      </div>

      {/* Sub-step 1: Kutular (Page Canvas) */}
      {subStep === 'boxes' && (
        <div key="split-boxes" className="qm-split-step qm-step-enter">
          <div className="qm-split-tools-row">
            <Button
              size="sm"
              variant="secondary"
              icon="sparkles"
              loading={detecting}
              onClick={() => void runAutoSegment()}
            >
              Oto Böl
            </Button>
            <Button size="sm" variant="secondary" icon="plus" onClick={addManualBox}>
              Ekle
            </Button>
            {boxes.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setBoxes([])}>
                Temizle
              </Button>
            )}
          </div>

          <div className="qm-split-viewport">
            <div
              ref={stageRef}
              className="qm-split-stage"
              style={{ aspectRatio: `${dims.w} / ${dims.h}` }}
              onPointerDown={startDraw}
              onPointerMove={onStagePointerMove}
              onPointerUp={onStagePointerUp}
              onPointerCancel={onStagePointerUp}
            >
              {imgUrl && (
                <img
                  src={imgUrl}
                  alt="Sorulara bölünecek sayfa"
                  className="qm-split-img"
                  draggable={false}
                />
              )}

              {boxes.map((box, index) => {
                const selected = box.id === selectedId;
                return (
                  <div
                    key={box.id}
                    data-testid={`split-box-${index}`}
                    className={`qm-split-box qm-split-box-pop ${selected ? 'selected' : ''}`}
                    style={{
                      left: `${(box.x / dims.w) * 100}%`,
                      top: `${(box.y / dims.h) * 100}%`,
                      width: `${(box.w / dims.w) * 100}%`,
                      height: `${(box.h / dims.h) * 100}%`,
                    }}
                    onPointerDown={startBoxDrag('move', box)}
                  >
                    <span className="qm-split-box-badge tabular">S.{box.questionNo}</span>
                    <button
                      type="button"
                      className="qm-split-box-del"
                      aria-label={`Kutu ${index + 1} sil`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeBox(box.id);
                      }}
                    >
                      <Icon name="x" size={12} />
                    </button>

                    {(['nw', 'ne', 'se', 'sw'] as const).map((corner) => (
                      <span
                        key={corner}
                        className={`qm-split-handle qm-split-handle-${corner}`}
                        onPointerDown={startBoxDrag(corner, box)}
                      />
                    ))}
                  </div>
                );
              })}

              {drawDraft && drawDraft.w > 2 && drawDraft.h > 2 && (
                <div
                  className="qm-split-draft"
                  style={{
                    left: `${(drawDraft.x / dims.w) * 100}%`,
                    top: `${(drawDraft.y / dims.h) * 100}%`,
                    width: `${(drawDraft.w / dims.w) * 100}%`,
                    height: `${(drawDraft.h / dims.h) * 100}%`,
                  }}
                />
              )}
            </div>
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={boxes.length === 0}
            onClick={() => setSubStep('meta')}
            data-testid="split-next-meta"
          >
            Devam ({boxes.length})
          </Button>
        </div>
      )}

      {/* Sub-step 2: Bilgi & Kaydet */}
      {subStep === 'meta' && (
        <div key="split-meta" className="qm-split-step qm-step-enter">
          <Card className="qm-scanner-card">
            <MetaForm value={meta} onChange={setMeta} batch />
          </Card>

          {boxes.length > 0 && (
            <Card className="qm-scanner-card">
              <button
                type="button"
                className="qm-split-collapse-btn"
                aria-expanded={listOpen}
                onClick={() => setListOpen((o) => !o)}
              >
                <span>Sorular ({boxes.length})</span>
                <Icon name="chevron-down" size={16} className={listOpen ? 'qm-rot-180' : ''} />
              </button>

              {listOpen && (
                <div className="qm-split-box-list qm-fade-in">
                  {boxes.map((box, idx) => (
                    <div
                      key={box.id}
                      className={`qm-split-box-row ${box.id === selectedId ? 'selected' : ''}`}
                      onClick={() => setSelectedId(box.id)}
                    >
                      <span className="qm-split-row-idx tabular">#{idx + 1}</span>
                      <label className="qm-split-row-qno">
                        <span>No</span>
                        <input
                          type="number"
                          min={1}
                          max={200}
                          className="qm-input tabular"
                          value={box.questionNo}
                          onChange={(e) => {
                            const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                            setBoxes((prev) =>
                              prev.map((b) => (b.id === box.id ? { ...b, questionNo: val } : b)),
                            );
                          }}
                        />
                      </label>
                      <select
                        className="qm-select qm-split-row-intent"
                        aria-label={`Soru ${box.questionNo} niyet`}
                        value={box.intent}
                        onChange={(e) => {
                          const intent = e.target.value as Intent;
                          setBoxes((prev) =>
                            prev.map((b) => (b.id === box.id ? { ...b, intent } : b)),
                          );
                        }}
                      >
                        {INTENT_LIST.map((it) => (
                          <option key={it} value={it}>
                            {INTENT_LABELS[it]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="qm-icon-btn"
                        aria-label={`Soru ${box.questionNo} sil`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeBox(box.id);
                        }}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          <Button
            variant="primary"
            size="lg"
            fullWidth
            icon="check"
            loading={saving}
            disabled={saving || boxes.length === 0}
            onClick={() => void handleSaveAll()}
            data-testid="split-save-all"
          >
            Kaydet ({boxes.length})
          </Button>
        </div>
      )}
    </div>
  );
}
