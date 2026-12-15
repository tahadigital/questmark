import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getBlob, putBlob, useBlobUrl } from '../../core/db/blobs';
import { ScanDocs } from '../../core/db/repos';
import { toast } from '../../core/events';
import { getImageDimensions } from '../../core/image/imageUtils';
import { consumeIncomingShare, subscribeIncomingShare } from '../../core/incomingShare';
import { platform } from '../../core/platform';
import { playSound, triggerHaptic } from '../../core/sound';
import { formatTrDate } from '../../core/time';
import type { CleanMode, Quad, ScanDoc, ScanPage } from '../../core/types';
import { detectDocument, fallbackQuad, processPage } from '../../cv';
import {
  Badge,
  Button,
  Card,
  FocusExit,
  Icon,
  IconButton,
  InfoTip,
  SegmentedControl,
} from '../../ui';
import { CornerEditor } from './CornerEditor';
import { FilterBar } from './FilterBar';
import { PageStrip } from './PageStrip';
import { PdfImport } from './PdfImport';
import { consumePendingPdfFile } from './pendingPdf';
import { exportScanPdf } from './scanPdf';
import { SplitEditor } from './SplitEditor';
import '../capture/capture.css';
import './scanner.css';

export interface ScannerScreenProps {
  docId?: string;
  initialMode?: 'scan' | 'pdf';
}

interface PageMetaRuntime {
  srcW: number;
  srcH: number;
  confidence?: number;
  isFallback?: boolean;
}

type ScanStage = 'corners' | 'preview' | 'split';

function ProcessedPreview({
  blobId,
  dimPaper,
  busy,
}: {
  blobId: string | null;
  dimPaper: boolean;
  busy: boolean;
}) {
  const url = useBlobUrl(blobId);
  return (
    <div className={`qm-scan-preview-box ${dimPaper ? 'qm-dim-paper' : ''}`}>
      {url ? (
        <div className="qm-question-img-frame qm-scan-preview-frame">
          <img src={url} alt="Temizlenmiş belge önizlemesi" />
        </div>
      ) : (
        <div className="qm-scan-preview-empty">İşleniyor…</div>
      )}
      {busy && (
        <div className="qm-scan-busy-overlay">
          <span className="qm-spinner" />
          <span>Temizleniyor…</span>
        </div>
      )}
    </div>
  );
}

function readModeFromHash(): 'scan' | 'pdf' | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) return null;
  const m = new URLSearchParams(hash.slice(qIdx + 1)).get('mode');
  return m === 'pdf' || m === 'scan' ? m : null;
}

const SCAN_STEPS: { id: 'capture' | ScanStage; label: string }[] = [
  { id: 'capture', label: 'Çek' },
  { id: 'corners', label: 'Köşe' },
  { id: 'preview', label: 'Filtre' },
  { id: 'split', label: 'Böl' },
];

export function ScannerScreen({ docId, initialMode = 'scan' }: ScannerScreenProps): JSX.Element {
  const [mode, setMode] = useState<'scan' | 'pdf'>(() => readModeFromHash() ?? initialMode);
  const [droppedPdf, setDroppedPdf] = useState<File | null>(null);

  const [doc, setDoc] = useState<ScanDoc | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [stage, setStage] = useState<ScanStage>('corners');
  const [pageMeta, setPageMeta] = useState<Record<string, PageMetaRuntime>>({});

  const [rawBlob, setRawBlob] = useState<Blob | null>(null);
  const [outBlob, setOutBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [highQuality, setHighQuality] = useState(false);
  const [dimPaper, setDimPaper] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);

  const recentDocs = useLiveQuery(() => ScanDocs.list(), []) ?? [];
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const triggerShutterFlash = useCallback(() => {
    if (flashTimerRef.current != null) window.clearTimeout(flashTimerRef.current);
    playSound('shutter');
    triggerHaptic('light');
    setShutterFlash(true);
    flashTimerRef.current = window.setTimeout(() => setShutterFlash(false), 300);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current != null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const resolvedMode = readModeFromHash() ?? initialMode;
    setMode(resolvedMode);

    const sharedPdfs = consumeIncomingShare('pdf');
    const pending = consumePendingPdfFile();
    if (sharedPdfs.length > 0) {
      setMode('pdf');
      setDroppedPdf(sharedPdfs[0]);
      toast(`PDF yüklendi: ${sharedPdfs[0].name}`, 'success');
    } else if (pending) {
      setMode('pdf');
      setDroppedPdf(pending);
    }
  }, [initialMode]);

  useEffect(() => {
    return subscribeIncomingShare((batch) => {
      if (batch.kind !== 'pdf') return;
      const sharedPdfs = consumeIncomingShare('pdf');
      if (sharedPdfs.length > 0) {
        setMode('pdf');
        setDroppedPdf(sharedPdfs[0]);
        toast(`PDF yüklendi: ${sharedPdfs[0].name}`, 'success');
      }
    });
  }, []);

  useEffect(() => {
    if (!docId) return;
    let active = true;
    ScanDocs.get(docId)
      .then((found) => {
        if (!active || !found) return;
        setDoc(found);
        setActiveIdx(0);
        setStage(found.pages[0]?.outBlobId ? 'preview' : 'corners');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [docId]);

  const activePage: ScanPage | null = doc?.pages[activeIdx] ?? null;

  useEffect(() => {
    if (!activePage) {
      setRawBlob(null);
      setOutBlob(null);
      return;
    }
    let active = true;
    Promise.all([
      getBlob(activePage.rawBlobId),
      activePage.outBlobId ? getBlob(activePage.outBlobId) : Promise.resolve(undefined),
    ])
      .then(async ([rawRec, outRec]) => {
        if (!active) return;
        setRawBlob(rawRec?.data ?? null);
        setOutBlob(outRec?.data ?? rawRec?.data ?? null);
        if (rawRec && !pageMeta[activePage.rawBlobId]) {
          const dims =
            rawRec.width && rawRec.height
              ? { width: rawRec.width, height: rawRec.height }
              : await getImageDimensions(rawRec.data);
          if (active && dims) {
            setPageMeta((prev) => ({
              ...prev,
              [activePage.rawBlobId]: {
                ...prev[activePage.rawBlobId],
                srcW: dims.width,
                srcH: dims.height,
              },
            }));
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage?.rawBlobId, activePage?.outBlobId]);

  const persistDoc = useCallback(async (nextDoc: ScanDoc) => {
    setDoc(nextDoc);
    await ScanDocs.update(nextDoc.id, {
      title: nextDoc.title,
      pages: nextDoc.pages,
    });
  }, []);

  const runProcessForPage = useCallback(
    async (
      targetDoc: ScanDoc,
      pageIndex: number,
      override?: Partial<Pick<ScanPage, 'corners' | 'rotation' | 'filter'>>,
      maxOutWidth?: number,
    ): Promise<{ doc: ScanDoc; outBlob: Blob | null }> => {
      const p = targetDoc.pages[pageIndex];
      if (!p) return { doc: targetDoc, outBlob: null };

      const rawRec = await getBlob(p.rawBlobId);
      if (!rawRec) return { doc: targetDoc, outBlob: null };

      const corners = override?.corners !== undefined ? override.corners : p.corners;
      const rotation = override?.rotation !== undefined ? override.rotation : p.rotation;
      const filter = override?.filter !== undefined ? override.filter : p.filter;

      const processed = await processPage(rawRec.data, corners, rotation, filter, {
        maxOutWidth: maxOutWidth ?? (highQuality ? 2480 : 2000),
      });
      const outDims = (await getImageDimensions(processed)) ?? undefined;
      const storedOut = await putBlob(processed, 'scan_page', outDims);

      const nextPages = targetDoc.pages.map((item, idx) =>
        idx === pageIndex
          ? { ...item, corners, rotation, filter, outBlobId: storedOut.id }
          : item,
      );
      const updatedDoc: ScanDoc = { ...targetDoc, pages: nextPages, updatedAt: Date.now() };
      await persistDoc(updatedDoc);
      return { doc: updatedDoc, outBlob: processed };
    },
    [highQuality, persistDoc],
  );

  const handleAddFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      const pdf = files.find(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
      );
      if (pdf) {
        setDroppedPdf(pdf);
        setMode('pdf');
        return;
      }

      const imgs = files.filter(
        (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(f.name),
      );
      if (imgs.length === 0) {
        toast('Fotoğraf veya PDF seçin', 'error');
        return;
      }

      triggerShutterFlash();
      setBusy(true);
      try {
        let currentDoc = doc;
        if (!currentDoc) {
          currentDoc = await ScanDocs.create({
            title: `Tarama ${formatTrDate(Date.now())}`,
            pages: [],
          });
        }

        const newPages: ScanPage[] = [];
        const metaAdditions: Record<string, PageMetaRuntime> = {};
        let lastOutBlob: Blob | null = null;

        for (const file of imgs) {
          const dims = (await getImageDimensions(file)) ?? undefined;
          const storedRaw = await putBlob(file, 'scan_raw', dims);

          let corners: Quad | null = null;
          let srcW = dims?.width ?? 1000;
          let srcH = dims?.height ?? 1400;
          let confidence = 0;
          let isFallback = true;

          try {
            const det = await detectDocument(file);
            corners = det.quad;
            srcW = det.srcW;
            srcH = det.srcH;
            confidence = det.confidence;
            isFallback = Boolean(det.isFallback);
          } catch {
            corners = fallbackQuad(srcW, srcH, 0.04);
          }

          metaAdditions[storedRaw.id] = { srcW, srcH, confidence, isFallback };

          let outBlobId: string | null = null;
          try {
            const cleaned = await processPage(file, corners, 0, 'bw', {
              maxOutWidth: highQuality ? 2480 : 2000,
            });
            const outDims = (await getImageDimensions(cleaned)) ?? undefined;
            const storedOut = await putBlob(cleaned, 'scan_page', outDims);
            outBlobId = storedOut.id;
            lastOutBlob = cleaned;
          } catch {
            outBlobId = storedRaw.id;
            lastOutBlob = file;
          }

          newPages.push({
            rawBlobId: storedRaw.id,
            corners,
            rotation: 0,
            filter: 'bw',
            outBlobId,
          });
        }

        const updatedPages = [...currentDoc.pages, ...newPages];
        const nextDoc: ScanDoc = {
          ...currentDoc,
          pages: updatedPages,
          updatedAt: Date.now(),
        };

        setPageMeta((prev) => ({ ...prev, ...metaAdditions }));
        await persistDoc(nextDoc);

        const nextIdx = updatedPages.length - 1;
        setActiveIdx(nextIdx);
        if (lastOutBlob) setOutBlob(lastOutBlob);
        setStage('corners');
        platform.haptic('light');
      } catch (err) {
        console.error('[ScannerScreen] addFiles failed:', err);
        toast('Sayfa işlenemedi', 'error');
      } finally {
        setBusy(false);
      }
    },
    [doc, highQuality, persistDoc, triggerShutterFlash],
  );

  const handleUpdateCorners = (nextCorners: Quad) => {
    if (!doc || !activePage) return;
    const nextPages = doc.pages.map((p, idx) =>
      idx === activeIdx ? { ...p, corners: nextCorners } : p,
    );
    setDoc({ ...doc, pages: nextPages });
  };

  const handleApplyCorners = async () => {
    if (!doc || !activePage) return;
    setBusy(true);
    try {
      const res = await runProcessForPage(doc, activeIdx);
      if (res.outBlob) setOutBlob(res.outBlob);
      setStage('preview');
      playSound('pop');
      platform.haptic('success');
    } catch (err) {
      console.error('[ScannerScreen] applyCorners failed:', err);
      toast('Perspektif düzeltilemedi', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoRedetect = async () => {
    if (!doc || !activePage || !rawBlob) return;
    setBusy(true);
    try {
      const det = await detectDocument(rawBlob);
      setPageMeta((prev) => ({
        ...prev,
        [activePage.rawBlobId]: {
          srcW: det.srcW,
          srcH: det.srcH,
          confidence: det.confidence,
          isFallback: Boolean(det.isFallback),
        },
      }));
      handleUpdateCorners(det.quad);
      toast(det.isFallback ? 'Kenar zayıf' : 'Köşeler algılandı', det.isFallback ? 'info' : 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleFullPageCorners = () => {
    if (!activePage) return;
    const m = pageMeta[activePage.rawBlobId];
    const w = m?.srcW ?? 1000;
    const h = m?.srcH ?? 1400;
    handleUpdateCorners([
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ]);
  };

  const handleFilterChange = async (filter: CleanMode) => {
    if (!doc || !activePage) return;
    setBusy(true);
    try {
      const res = await runProcessForPage(doc, activeIdx, { filter });
      if (res.outBlob) setOutBlob(res.outBlob);
      setStage('preview');
    } catch (err) {
      console.error('[ScannerScreen] filterChange failed:', err);
      toast('Filtre uygulanamadı', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRotatePage = async () => {
    if (!doc || !activePage) return;
    const nextRot = (((activePage.rotation + 90) % 360) as 0 | 90 | 180 | 270);
    setBusy(true);
    try {
      const res = await runProcessForPage(doc, activeIdx, { rotation: nextRot });
      if (res.outBlob) setOutBlob(res.outBlob);
    } finally {
      setBusy(false);
    }
  };

  const handleHighQualityToggle = async (hq: boolean) => {
    setHighQuality(hq);
    if (!doc || !activePage) return;
    setBusy(true);
    try {
      const res = await runProcessForPage(doc, activeIdx, undefined, hq ? 2480 : 2000);
      if (res.outBlob) setOutBlob(res.outBlob);
    } finally {
      setBusy(false);
    }
  };

  const handleMovePage = async (from: number, to: number) => {
    if (!doc || to < 0 || to >= doc.pages.length) return;
    const nextPages = [...doc.pages];
    const [moved] = nextPages.splice(from, 1);
    nextPages.splice(to, 0, moved);
    await persistDoc({ ...doc, pages: nextPages, updatedAt: Date.now() });
    setActiveIdx(to);
  };

  const handleDeletePage = async (index: number) => {
    if (!doc) return;
    const nextPages = doc.pages.filter((_, i) => i !== index);
    await persistDoc({ ...doc, pages: nextPages, updatedAt: Date.now() });
    if (nextPages.length === 0) {
      setDoc(null);
      setActiveIdx(0);
    } else {
      setActiveIdx(Math.max(0, Math.min(activeIdx, nextPages.length - 1)));
    }
  };

  const handleOpenSplit = async () => {
    if (!doc || !activePage) return;
    setBusy(true);
    try {
      const res = await runProcessForPage(doc, activeIdx);
      if (res.outBlob) setOutBlob(res.outBlob);
      setStage('split');
    } finally {
      setBusy(false);
    }
  };

  const handleExportPdf = async (action: 'save' | 'share') => {
    if (!doc || doc.pages.length === 0) return;
    setExportingPdf(true);
    try {
      let workingDoc = doc;
      if (stage === 'corners') {
        const res = await runProcessForPage(doc, activeIdx);
        workingDoc = res.doc;
      }
      await exportScanPdf(workingDoc, action);
      platform.haptic('success');
    } catch (err) {
      console.error('[ScannerScreen] exportPdf failed:', err);
      toast('PDF oluşturulamadı', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const activeMeta = activePage ? pageMeta[activePage.rawBlobId] : undefined;
  const activeSrcW = activeMeta?.srcW ?? 1000;
  const activeSrcH = activeMeta?.srcH ?? 1400;
  const activeCorners: Quad = activePage?.corners ?? fallbackQuad(activeSrcW, activeSrcH, 0.04);

  const hasDoc = Boolean(doc && doc.pages.length > 0);
  const currentStepId: 'capture' | ScanStage = hasDoc ? stage : 'capture';
  const currentStepIdx = SCAN_STEPS.findIndex((s) => s.id === currentStepId);

  return (
    <div
      className={`qm-scanner-focus-shell ${dragOver ? 'is-drag-over' : ''}`}
      data-testid="scanner-screen"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void handleAddFiles(Array.from(e.dataTransfer.files ?? []));
      }}
    >
      {shutterFlash && <div className="qm-shutter-flash" aria-hidden="true" />}

      {/* Hidden inputs — always mounted */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Kamera ile sayfa tara"
        data-testid="scanner-camera-input"
        onChange={(e) => {
          void handleAddFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,.pdf"
        multiple
        className="sr-only"
        aria-label="Galeriden belge sayfası seç"
        data-testid="scanner-gallery-input"
        onChange={(e) => {
          void handleAddFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />

      {/* Minimal Focus Topbar */}
      <header className="qm-scanner-topbar">
        <FocusExit to="#/review" />

        <SegmentedControl<'scan' | 'pdf'>
          value={mode}
          options={[
            { value: 'scan', label: 'Tara' },
            { value: 'pdf', label: 'PDF' },
          ]}
          onChange={setMode}
          ariaLabel="Tarayıcı modu"
        />

        <InfoTip
          title="Belge Tarayıcı"
          text="Sayfa fotoğrafının perspektifini düzelt, gölgeleri temizle, PDF oluştur veya tek tıkla soru kartlarına böl."
        />
      </header>

      {/* Stepper bar (Scan mode only) */}
      {mode === 'scan' && (
        <nav className="qm-scanner-stepper" aria-label="Tarama adımları">
          {SCAN_STEPS.map((s, idx) => {
            const done = idx < currentStepIdx;
            const active = idx === currentStepIdx;
            const clickable =
              (s.id === 'capture' && hasDoc) ||
              (s.id === 'corners' && hasDoc) ||
              (s.id === 'preview' && hasDoc) ||
              (s.id === 'split' && hasDoc);
            return (
              <button
                key={s.id}
                type="button"
                disabled={!clickable}
                className={`qm-step-pill ${active ? 'is-active' : ''} ${done ? 'is-done' : ''}`}
                onClick={() => {
                  if (!clickable) return;
                  if (s.id === 'capture') {
                    setDoc(null);
                    setActiveIdx(0);
                    setStage('corners');
                  } else if (s.id === 'corners') {
                    setStage('corners');
                  } else if (s.id === 'preview') {
                    if (stage === 'corners') void handleApplyCorners();
                    else setStage('preview');
                  } else if (s.id === 'split') {
                    void handleOpenSplit();
                  }
                }}
              >
                <span className="qm-step-dot">{done ? '✓' : idx + 1}</span>
                <span className="qm-step-label">{s.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Main Centered Focus Stage */}
      <main className="qm-scanner-stage">
        {mode === 'pdf' ? (
          <PdfImport
            externalFile={droppedPdf}
            onConsumeExternal={() => setDroppedPdf(null)}
          />
        ) : !hasDoc ? (
          /* STEP 1: ÇEK */
          <div key="scan-empty" className="qm-scanner-empty-flow qm-step-enter">
            <div className="qm-scanner-step-head">
              <h1 className="qm-scanner-step-title">Belge Tara</h1>
            </div>

            <div className="qm-scanner-tile-grid qm-stagger">
              <button
                type="button"
                className="qm-scanner-big-tile tone-primary qm-press"
                disabled={busy}
                onClick={() => cameraInputRef.current?.click()}
              >
                <span className="qm-scanner-big-icon">
                  <Icon name="camera" size={32} />
                </span>
                <span className="qm-scanner-big-label">Kamera</span>
              </button>

              <button
                type="button"
                className="qm-scanner-big-tile tone-secondary qm-press"
                disabled={busy}
                onClick={() => galleryInputRef.current?.click()}
              >
                <span className="qm-scanner-big-icon">
                  <Icon name="image" size={32} />
                </span>
                <span className="qm-scanner-big-label">Galeri</span>
              </button>
            </div>

            {recentDocs.length > 0 && (
              <Card className="qm-scanner-card">
                <h2 className="qm-scanner-section-title">Son Taramalar</h2>
                <div className="qm-recent-scans qm-stagger">
                  {recentDocs.slice(0, 5).map((item) => (
                    <div key={item.id} className="qm-recent-scan-row">
                      <button
                        type="button"
                        className="qm-recent-scan-main"
                        onClick={() => {
                          setDoc(item);
                          setActiveIdx(0);
                          setStage('preview');
                        }}
                      >
                        <span className="qm-recent-scan-icon">
                          <Icon name="file-text" size={18} />
                        </span>
                        <div>
                          <div className="qm-recent-scan-title">{item.title}</div>
                          <div className="qm-recent-scan-meta tabular">
                            {item.pages.length} sayfa · {formatTrDate(item.updatedAt)}
                          </div>
                        </div>
                      </button>
                      <IconButton
                        icon="trash"
                        label={`${item.title} sil`}
                        onClick={() => void ScanDocs.softDelete(item.id)}
                      />
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        ) : stage === 'split' && outBlob && doc ? (
          /* STEP 4: BÖL */
          <SplitEditor
            pageBlob={outBlob}
            pageLabel={`S.${activeIdx + 1}`}
            onBack={() => setStage('preview')}
            onSaved={() => setStage('preview')}
          />
        ) : stage === 'corners' && rawBlob && activePage && doc ? (
          /* STEP 2: KÖŞELER */
          <div key="scan-corners" className="qm-scanner-workspace qm-step-enter">
            <Card className="qm-scanner-card">
              <CornerEditor
                rawBlob={rawBlob}
                corners={activeCorners}
                srcW={activeSrcW}
                srcH={activeSrcH}
                confidence={activeMeta?.confidence}
                isFallback={activeMeta?.isFallback}
                processing={busy}
                onChange={handleUpdateCorners}
                onRotate={() => void handleRotatePage()}
                onAutoDetect={() => void handleAutoRedetect()}
                onFullPage={handleFullPageCorners}
                onApply={() => void handleApplyCorners()}
              />
            </Card>
          </div>
        ) : activePage && doc ? (
          /* STEP 3: FİLTRE & ÇIKTI */
          <div key="scan-preview" className="qm-scanner-workspace qm-step-enter">
            <div className="qm-scanner-doc-head">
              <input
                type="text"
                className="qm-input qm-scanner-title-input"
                value={doc.title}
                aria-label="Belge başlığı"
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setDoc({ ...doc, title: nextTitle });
                }}
                onBlur={() => {
                  if (doc) void ScanDocs.update(doc.id, { title: doc.title.trim() || 'Tarama' });
                }}
              />
              <Badge tone="neutral" className="tabular">
                {doc.pages.length}s
              </Badge>
            </div>

            <Card className="qm-scanner-card">
              <ProcessedPreview
                blobId={activePage.outBlobId ?? activePage.rawBlobId}
                dimPaper={dimPaper}
                busy={busy}
              />

              <div className="qm-scanner-filter-wrap">
                <FilterBar
                  mode={activePage.filter}
                  busy={busy}
                  highQuality={highQuality}
                  dimPaper={dimPaper}
                  onModeChange={(m) => void handleFilterChange(m)}
                  onRotate={() => void handleRotatePage()}
                  onHighQualityChange={(hq) => void handleHighQualityToggle(hq)}
                  onDimPaperChange={setDimPaper}
                />
              </div>
            </Card>

            <Card className="qm-scanner-card">
              <PageStrip
                pages={doc.pages}
                activeIndex={activeIdx}
                onSelect={(idx) => setActiveIdx(idx)}
                onMove={(from, to) => void handleMovePage(from, to)}
                onDelete={(idx) => void handleDeletePage(idx)}
                onAddPage={() => galleryInputRef.current?.click()}
              />
            </Card>

            <div className="qm-scanner-output-bar">
              <Button
                size="lg"
                variant="secondary"
                icon="download"
                loading={exportingPdf}
                disabled={busy || exportingPdf}
                onClick={() => void handleExportPdf('save')}
                data-testid="scanner-export-pdf"
              >
                PDF
              </Button>
              <IconButton
                icon="share"
                label="PDF paylaş"
                surface
                disabled={busy || exportingPdf}
                onClick={() => void handleExportPdf('share')}
              />
              <Button
                size="lg"
                variant="primary"
                icon="grid"
                disabled={busy || exportingPdf}
                onClick={() => void handleOpenSplit()}
                data-testid="scanner-split-questions"
              >
                Sorulara Böl
              </Button>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
