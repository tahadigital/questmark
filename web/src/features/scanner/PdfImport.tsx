import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '../../core/events';
import { Badge, Button, Card, Icon, InfoTip, ProgressBar } from '../../ui';
import { consumePendingPdfFile } from './pendingPdf';
import { SplitEditor } from './SplitEditor';

interface PdfDocHandle {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPageHandle>;
  destroy(): Promise<void> | void;
}

interface PdfPageHandle {
  getViewport(opts: { scale: number }): { width: number; height: number };
  render(opts: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }): {
    promise: Promise<void>;
  };
}

let pdfWorkerConfigured = false;

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfWorkerConfigured) {
    try {
      const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
    } catch {
      // Fallback: let pdf.js run with fake worker if bundler URL is unavailable
    }
    pdfWorkerConfigured = true;
  }
  return pdfjs;
}

async function renderPdfPageToBlob(
  doc: PdfDocHandle,
  pageNumber: number,
  targetScale: number,
  maxSide: number,
  mime: 'image/jpeg' | 'image/png' = 'image/jpeg',
): Promise<Blob> {
  const page = await doc.getPage(pageNumber);
  const baseVp = page.getViewport({ scale: 1 });
  const longest = Math.max(baseVp.width, baseVp.height);
  const scale = Math.min(targetScale, maxSide / Math.max(1, longest));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('PDF sayfası çevrilemedi'))),
      mime,
      mime === 'image/png' ? undefined : 0.88,
    );
  });
}

export interface PdfImportProps {
  externalFile?: File | null;
  onConsumeExternal?(): void;
}

export function PdfImport({ externalFile, onConsumeExternal }: PdfImportProps): JSX.Element {
  const [fileName, setFileName] = useState<string>('');
  const [pageCount, setPageCount] = useState(0);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [renderedCount, setRenderedCount] = useState(0);

  const [activePage, setActivePage] = useState<number | null>(null);
  const [activeBlob, setActiveBlob] = useState<Blob | null>(null);
  const [renderingPage, setRenderingPage] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const pdfDocRef = useRef<PdfDocHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const thumbUrlsRef = useRef<string[]>([]);
  const loadGenRef = useRef(0);
  const pendingFileRef = useRef<File | null>(null);

  const clearThumbs = useCallback(() => {
    for (const u of thumbUrlsRef.current) URL.revokeObjectURL(u);
    thumbUrlsRef.current = [];
    setThumbs({});
    setRenderedCount(0);
  }, []);

  useEffect(() => {
    return () => {
      loadGenRef.current += 1;
      clearThumbs();
      void pdfDocRef.current?.destroy?.();
      pdfDocRef.current = null;
    };
  }, [clearThumbs]);

  const openPdfFile = useCallback(
    async (file: File) => {
      pendingFileRef.current = file;
      const gen = ++loadGenRef.current;
      setLoadingPdf(true);
      setActivePage(null);
      setActiveBlob(null);
      clearThumbs();

      try {
        await pdfDocRef.current?.destroy?.();
        pdfDocRef.current = null;

        const pdfjs = await loadPdfJs();
        const data = new Uint8Array(await file.arrayBuffer());
        const task = pdfjs.getDocument({ data });
        const doc = (await task.promise) as unknown as PdfDocHandle;

        if (gen !== loadGenRef.current) {
          await doc.destroy();
          return;
        }

        pdfDocRef.current = doc;
        setFileName(file.name);
        setPageCount(doc.numPages);
        setLoadingPdf(false);

        const maxThumbs = Math.min(doc.numPages, 60);
        for (let p = 1; p <= maxThumbs; p++) {
          if (gen !== loadGenRef.current) return;
          try {
            const thumbBlob = await renderPdfPageToBlob(doc, p, 0.5, 420, 'image/jpeg');
            if (gen !== loadGenRef.current) return;
            const url = URL.createObjectURL(thumbBlob);
            thumbUrlsRef.current.push(url);
            setThumbs((prev) => ({ ...prev, [p]: url }));
            setRenderedCount(p);
          } catch {
            // Skip failed thumb page
          }
        }
      } catch (err) {
        console.error('[PdfImport] open failed:', err);
        toast('PDF açılamadı', 'error');
        setLoadingPdf(false);
      }
    },
    [clearThumbs],
  );

  useEffect(() => {
    const pending = externalFile ?? consumePendingPdfFile() ?? pendingFileRef.current;
    if (!pending) return;
    if (pdfDocRef.current && pendingFileRef.current === pending) return;
    pendingFileRef.current = pending;
    void openPdfFile(pending).then(() => {
      if (externalFile === pending) {
        onConsumeExternal?.();
      }
    });
  }, [externalFile, onConsumeExternal, openPdfFile]);

  const openPageForSplit = useCallback(async (pageNum: number) => {
    const doc = pdfDocRef.current;
    if (!doc || pageNum < 1 || pageNum > doc.numPages) return;
    setRenderingPage(true);
    try {
      const highRes = await renderPdfPageToBlob(doc, pageNum, 2.0, 2200, 'image/png');
      setActivePage(pageNum);
      setActiveBlob(highRes);
    } catch (err) {
      console.error('[PdfImport] page render failed:', err);
      toast(`Sayfa ${pageNum} açılamadı`, 'error');
    } finally {
      setRenderingPage(false);
    }
  }, []);

  if (activePage !== null && activeBlob) {
    const navControls = (
      <div className="qm-pdf-page-nav">
        <Button
          size="sm"
          variant="ghost"
          icon="chevron-left"
          disabled={activePage <= 1 || renderingPage}
          onClick={() => void openPageForSplit(activePage - 1)}
        >
          Önceki
        </Button>
        <span className="qm-pdf-page-counter tabular">
          {activePage}/{pageCount}
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={activePage >= pageCount || renderingPage}
          onClick={() => void openPageForSplit(activePage + 1)}
        >
          Sonraki
          <Icon name="chevron-right" size={15} />
        </Button>
      </div>
    );

    return (
      <SplitEditor
        pageBlob={activeBlob}
        pageLabel={`S.${activePage}`}
        navControls={navControls}
        onBack={() => {
          setActivePage(null);
          setActiveBlob(null);
        }}
      />
    );
  }

  return (
    <div
      className={`qm-pdf-import qm-step-enter ${dragOver ? 'is-drag-over' : ''}`}
      data-testid="pdf-import"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = Array.from(e.dataTransfer.files ?? []).find(
          (x) => x.type === 'application/pdf' || x.name.toLowerCase().endsWith('.pdf'),
        );
        if (f) void openPdfFile(f);
        else toast('.pdf dosyası seçin', 'error');
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        aria-label="PDF deneme dosyası seç"
        data-testid="pdf-file-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void openPdfFile(f);
          e.target.value = '';
        }}
      />

      {pageCount === 0 ? (
        <div className="qm-pdf-pick-stage">
          <div className="qm-scanner-step-head">
            <h1 className="qm-scanner-step-title">PDF Seç</h1>
            <InfoTip
              title="PDF İçe Aktar"
              text="Dijital YKS denemesi veya ÖSYM çıkmış PDF dosyasını seç ya da bırak. Sayfayı seçip sorulara böl."
            />
          </div>

          <button
            type="button"
            className="qm-pdf-drop-tile qm-press"
            disabled={loadingPdf}
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="qm-pdf-drop-icon">
              <Icon name="upload" size={34} />
            </span>
            <span className="qm-pdf-drop-label">
              {loadingPdf ? 'Yükleniyor…' : 'PDF Dosyası Seç'}
            </span>
          </button>
        </div>
      ) : (
        <div className="qm-pdf-loaded">
          <Card className="qm-scanner-card">
            <div className="qm-pdf-summary-bar">
              <div className="qm-pdf-summary-left">
                <span className="qm-pdf-filename">{fileName}</span>
                <Badge tone="primary" className="tabular">
                  {pageCount} sayfa
                </Badge>
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon="upload"
                onClick={() => fileInputRef.current?.click()}
              >
                Değiştir
              </Button>
            </div>

            {renderedCount < Math.min(pageCount, 60) && (
              <div className="qm-pdf-progress">
                <ProgressBar
                  value={renderedCount}
                  max={Math.min(pageCount, 60)}
                  ariaLabel="Önizlemeler"
                />
              </div>
            )}
          </Card>

          <div className="qm-pdf-thumb-grid qm-stagger">
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => {
              const thumbUrl = thumbs[pageNum];
              return (
                <button
                  key={pageNum}
                  type="button"
                  className="qm-pdf-thumb-card qm-press"
                  disabled={renderingPage}
                  onClick={() => void openPageForSplit(pageNum)}
                >
                  <div className="qm-pdf-thumb-img-wrap">
                    {thumbUrl ? (
                      <img src={thumbUrl} alt={`Sayfa ${pageNum}`} loading="lazy" />
                    ) : (
                      <div className="qm-pdf-thumb-skeleton">
                        <Icon name="file-text" size={22} />
                      </div>
                    )}
                  </div>
                  <div className="qm-pdf-thumb-footer">
                    <span className="tabular">S.{pageNum}</span>
                    <Icon name="chevron-right" size={14} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
