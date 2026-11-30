import { useCallback, useEffect, useRef, useState } from 'react';
import { navigate } from '../../app/router';
import {
  deleteBlobIfUnreferenced,
  getBlob,
  putAudioBlob,
  putBlob,
} from '../../core/db/blobs';
import { ErrorLog, Questions, ScanDocs } from '../../core/db/repos';
import { toast } from '../../core/events';
import { downscale, getImageDimensions } from '../../core/image/imageUtils';
import { consumeIncomingShare, subscribeIncomingShare } from '../../core/incomingShare';
import { platform } from '../../core/platform';
import type { ErrorType } from '../../core/types';
import { Badge, Button, Card, Icon, IconButton, Modal, VoiceNoteControl } from '../../ui';
import { setPendingPdfFile } from '../scanner/pendingPdf';
import { CropEditor } from './CropEditor';
import { advanceStickyMeta, MetaForm, recordRecentSubject, useStickyMeta } from './MetaForm';
import './capture.css';

interface DraftImage {
  id: string;
  blob: Blob;
  name?: string;
}

export interface CaptureScreenProps {
  scanDocId?: string;
  page?: number;
}

function makeDraftImage(blob: Blob, name?: string): DraftImage {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    blob,
    name,
  };
}

/**
 * StrictMode-safe object URL renderer for draft question/solution images.
 */
function DraftBlobImg({
  blob,
  alt,
  onClick,
}: {
  blob: Blob;
  alt: string;
  onClick?: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);

  if (!url) return null;
  return <img src={url} alt={alt} onClick={onClick} />;
}

async function normalizeImageForStorage(blob: Blob): Promise<{
  blob: Blob;
  dims?: { width: number; height: number };
}> {
  try {
    // Keep crisp compact B&W PNGs as PNG; otherwise normalize to JPEG q0.85 max 2000px (§4.6)
    const dims = await getImageDimensions(blob);
    if (dims && Math.max(dims.width, dims.height) <= 2000 && blob.type === 'image/png' && blob.size < 1_500_000) {
      return { blob, dims };
    }
    const encoded = await downscale(blob, 2000, 0.85, 'image/jpeg');
    const outDims = (await getImageDimensions(encoded)) ?? dims ?? undefined;
    return { blob: encoded, dims: outDims };
  } catch {
    return { blob };
  }
}

export function CaptureScreen({ scanDocId, page }: CaptureScreenProps): JSX.Element {
  const [meta, setMeta] = useStickyMeta();
  const [errorTypes, setErrorTypes] = useState<ErrorType[]>([]);
  const [bookmarked, setBookmarked] = useState(false);

  const [questionImages, setQuestionImages] = useState<DraftImage[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [solutionImages, setSolutionImages] = useState<DraftImage[]>([]);
  const [draftAudioBlobId, setDraftAudioBlobId] = useState<string | null>(null);
  const [cropTarget, setCropTarget] = useState<{ kind: 'question' | 'solution'; index: number } | null>(null);

  const [dragOver, setDragOver] = useState(false);
  const [savingMode, setSavingMode] = useState<'save' | 'next' | null>(null);
  const [batchCount, setBatchCount] = useState(0);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const solCameraInputRef = useRef<HTMLInputElement | null>(null);
  const solGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const unsavedAudioRef = useRef<string | null>(null);

  const trackAndMake = useCallback((blob: Blob, name?: string) => {
    return makeDraftImage(blob, name);
  }, []);

  useEffect(() => {
    return () => {
      const dangling = unsavedAudioRef.current;
      if (dangling) {
        void deleteBlobIfUnreferenced(dangling);
      }
    };
  }, []);

  // Load page blob if routed from Scanner (#/capture?scanDoc=<id>&page=<n>)
  useEffect(() => {
    if (!scanDocId) return;
    let active = true;
    ScanDocs.get(scanDocId)
      .then(async (doc) => {
        if (!active || !doc || doc.pages.length === 0) return;
        const idx = page != null && page >= 0 && page < doc.pages.length ? page : 0;
        const p = doc.pages[idx];
        const blobId = p.outBlobId ?? p.rawBlobId;
        const stored = await getBlob(blobId);
        if (!active || !stored) return;
        const item = trackAndMake(stored.data, `${doc.title} s.${idx + 1}`);
        setQuestionImages([item]);
        setActiveIdx(0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [scanDocId, page, trackAndMake]);

  const addFiles = useCallback(
    (files: File[], target: 'question' | 'solution' = 'question') => {
      if (files.length === 0) return;

      // Dropping or picking a PDF routes directly to PDF Importer (§6.1 / A6)
      const pdf = files.find(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
      );
      if (pdf) {
        setPendingPdfFile(pdf);
        toast(`PDF açılıyor: ${pdf.name}`, 'info');
        navigate('#/scan?mode=pdf');
        return;
      }

      const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name));
      if (imgs.length === 0) {
        toast('Lütfen bir görsel veya PDF dosyası seçin.', 'error');
        return;
      }

      const drafts = imgs.map((f) => trackAndMake(f, f.name));
      if (target === 'question') {
        setQuestionImages((prev) => {
          const next = [...prev, ...drafts];
          setActiveIdx(next.length - 1);
          return next;
        });
      } else {
        setSolutionImages((prev) => [...prev, ...drafts]);
      }
      platform.haptic('light');
    },
    [trackAndMake],
  );

  // Desktop clipboard paste (Ctrl/Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.kind === 'file') {
          const f = it.getAsFile();
          if (f && (f.type.startsWith('image/') || f.type === 'application/pdf')) {
            files.push(f);
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        addFiles(files, 'question');
        toast('Panodan görsel yapıştırıldı', 'success');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  // Incoming OS / Native Share-Target images (Android ACTION_SEND, macOS share, or CustomEvent)
  const drainIncomingImages = useCallback(() => {
    const shared = consumeIncomingShare('image');
    if (shared.length > 0) {
      addFiles(shared, 'question');
      toast(
        shared.length === 1
          ? 'Paylaşılan görsel yüklendi'
          : `${shared.length} paylaşılan görsel yüklendi`,
        'success',
      );
    }
  }, [addFiles]);

  useEffect(() => {
    drainIncomingImages();
    return subscribeIncomingShare((batch) => {
      if (batch.kind === 'image') {
        drainIncomingImages();
      }
    });
  }, [drainIncomingImages]);

  const removeQuestionImage = (idx: number) => {
    setQuestionImages((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const removeSolutionImage = (idx: number) => {
    setSolutionImages((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveDraftAudio = async (blob: Blob) => {
    const stored = await putAudioBlob(blob);
    const prevId = unsavedAudioRef.current;
    unsavedAudioRef.current = stored.id;
    setDraftAudioBlobId(stored.id);
    if (prevId && prevId !== stored.id) {
      await deleteBlobIfUnreferenced(prevId);
    }
    toast('Sesli çözüm notu eklendi', 'success');
  };

  const handleDeleteDraftAudio = async () => {
    const prevId = unsavedAudioRef.current;
    unsavedAudioRef.current = null;
    setDraftAudioBlobId(null);
    if (prevId) {
      await deleteBlobIfUnreferenced(prevId);
    }
    toast('Sesli çözüm notu kaldırıldı', 'info');
  };

  const handleSave = async (andNew: boolean) => {
    if (questionImages.length === 0) {
      toast('Önce en az bir soru fotoğrafı ekle.', 'error');
      return;
    }
    if (!meta.subjectId) {
      toast('Lütfen bir ders seç.', 'error');
      return;
    }

    setSavingMode(andNew ? 'next' : 'save');
    try {
      const imageIds: string[] = [];
      for (const item of questionImages) {
        const norm = await normalizeImageForStorage(item.blob);
        const stored = await putBlob(norm.blob, 'question', norm.dims);
        imageIds.push(stored.id);
      }

      const solutionImageIds: string[] = [];
      for (const item of solutionImages) {
        const norm = await normalizeImageForStorage(item.blob);
        const stored = await putBlob(norm.blob, 'solution', norm.dims);
        solutionImageIds.push(stored.id);
      }

      const goldenRuleClean = meta.goldenRule?.trim();

      const created = await Questions.create({
        exam: meta.exam,
        subjectId: meta.subjectId,
        topicId: meta.topicId,
        intent: meta.intent,
        denemeId: meta.denemeId,
        questionNo: meta.questionNo,
        source: meta.source,
        imageIds,
        solutionImageIds,
        audioNoteId: draftAudioBlobId,
        correctAnswer: meta.correctAnswer,
        userAnswer: meta.userAnswer,
        note: meta.note.trim(),
        ...(goldenRuleClean ? { goldenRule: goldenRuleClean } : {}),
        tags: meta.tags,
        errorTypes,
        difficulty: meta.difficulty,
        bookmarked: bookmarked ? 1 : 0,
      });

      if (errorTypes.length > 0) {
        for (const et of errorTypes) {
          await ErrorLog.add({
            questionId: created.id,
            errorType: et,
            note: meta.note.trim(),
            source: 'manual',
          });
        }
      }

      recordRecentSubject(meta.subjectId);
      platform.haptic('success');

      // Reset drafts (audio blob is now referenced by created question — do not delete it)
      unsavedAudioRef.current = null;
      setDraftAudioBlobId(null);
      setQuestionImages([]);
      setSolutionImages([]);
      setActiveIdx(0);
      setErrorTypes([]);
      setBookmarked(false);

      if (andNew) {
        const savedNo = meta.questionNo;
        const nextMeta = advanceStickyMeta(meta, 1);
        setMeta(nextMeta);
        setBatchCount((c) => c + 1);
        toast(
          savedNo != null
            ? `Soru ${savedNo} kaydedildi — Soru ${nextMeta.questionNo} hazır`
            : 'Soru kaydedildi — sıradaki soru için hazır',
          'success',
        );
      } else {
        // Keep sticky exam/subject/deneme, clear per-question fields
        setMeta({
          ...meta,
          correctAnswer: null,
          userAnswer: null,
          note: '',
          goldenRule: '',
          tags: [],
          difficulty: null,
        });
        toast('Soru kasaya kaydedildi', 'success', {
          label: 'Hemen tekrar et',
          run: () => navigate('#/review'),
        });
      }
    } catch (err) {
      console.error('[CaptureScreen] save failed:', err);
      toast('Soru kaydedilirken hata oluştu.', 'error');
    } finally {
      setSavingMode(null);
    }
  };

  const activeImage = questionImages[activeIdx] ?? null;
  const activeCropBlob =
    cropTarget?.kind === 'question'
      ? questionImages[cropTarget.index]?.blob ?? null
      : cropTarget?.kind === 'solution'
        ? solutionImages[cropTarget.index]?.blob ?? null
        : null;

  return (
    <div
      className={`qm-page qm-capture-page ${dragOver ? 'is-drag-over' : ''}`}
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
        const files = Array.from(e.dataTransfer.files ?? []);
        addFiles(files, 'question');
      }}
    >
      <header className="qm-page-header">
        <div>
          <h1 className="qm-page-title">Hızlı Soru Ekle</h1>
          <p className="qm-page-subtitle">
            Çek, kırp ve 3 dokunuşta kaydet · Ctrl/⌘+V ile yapıştır veya sürükle-bırak
          </p>
        </div>
        <div className="qm-capture-header-actions">
          {batchCount > 0 && (
            <Badge tone="success" className="tabular">
              Bu seride {batchCount} soru
            </Badge>
          )}
          <Button size="sm" variant="secondary" icon="scan" onClick={() => navigate('#/scan')}>
            Belge Tara
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="file-text"
            onClick={() => navigate('#/scan?mode=pdf')}
          >
            PDF Kırp
          </Button>
        </div>
      </header>

      {/* Hidden native file inputs for camera & gallery (works across Web, Android WebView, macOS WKWebView & E2E) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Kamera ile soru fotoğrafı çek"
        data-testid="capture-camera-input"
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []), 'question');
          e.target.value = '';
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,.pdf"
        multiple
        className="sr-only"
        aria-label="Galeriden soru fotoğrafı veya PDF seç"
        data-testid="capture-gallery-input"
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []), 'question');
          e.target.value = '';
        }}
      />
      <input
        ref={solCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Kamera ile çözüm fotoğrafı çek"
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []), 'solution');
          e.target.value = '';
        }}
      />
      <input
        ref={solGalleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label="Galeriden çözüm fotoğrafı seç"
        data-testid="capture-solution-input"
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []), 'solution');
          e.target.value = '';
        }}
      />

      <div className="qm-capture-grid">
        {/* LEFT COLUMN: Question photo + Solution photo slot */}
        <div className="qm-capture-media-col">
          {/* Rapid source buttons */}
          <div className="qm-capture-source-bar">
            <Button
              variant="primary"
              size="md"
              icon="camera"
              onClick={() => cameraInputRef.current?.click()}
            >
              Kamera
            </Button>
            <Button
              variant="secondary"
              size="md"
              icon="image"
              onClick={() => galleryInputRef.current?.click()}
            >
              Galeri / Dosya
            </Button>
            <Button
              variant="secondary"
              size="md"
              icon="scan"
              onClick={() => navigate('#/scan')}
            >
              Tara
            </Button>
          </div>

          {/* Primary question image dropzone / preview */}
          <Card className="qm-capture-preview-card">
            {activeImage ? (
              <div className="qm-capture-preview-wrap">
                <div
                  className="qm-capture-preview-stage qm-question-img-frame"
                  role="button"
                  tabIndex={0}
                  aria-label="Görseli kırpmak için dokun"
                  onClick={() => setCropTarget({ kind: 'question', index: activeIdx })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setCropTarget({ kind: 'question', index: activeIdx });
                    }
                  }}
                >
                  <DraftBlobImg blob={activeImage.blob} alt="Soru görseli önizlemesi" />
                  <span className="qm-preview-crop-pill">
                    <Icon name="crop" size={14} />
                    <span>Kırp / Döndür</span>
                  </span>
                </div>

                <div className="qm-preview-actions">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="crop"
                    onClick={() => setCropTarget({ kind: 'question', index: activeIdx })}
                  >
                    Kırp ve Döndür
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="plus"
                    onClick={() => galleryInputRef.current?.click()}
                  >
                    Parça Ekle
                  </Button>
                  <IconButton
                    icon="trash"
                    label="Görseli kaldır"
                    onClick={() => removeQuestionImage(activeIdx)}
                  />
                </div>

                {questionImages.length > 1 && (
                  <div className="qm-multipart-strip" aria-label="Çok parçalı soru görselleri">
                    {questionImages.map((img, i) => (
                      <div
                        key={img.id}
                        className={`qm-multipart-thumb ${i === activeIdx ? 'active' : ''}`}
                      >
                        <button
                          type="button"
                          className="qm-multipart-thumb-btn"
                          onClick={() => setActiveIdx(i)}
                        >
                          <DraftBlobImg blob={img.blob} alt={`Parça ${i + 1}`} />
                          <span className="qm-multipart-idx">{i + 1}</span>
                        </button>
                        <button
                          type="button"
                          className="qm-multipart-del"
                          aria-label={`Parça ${i + 1} kaldır`}
                          onClick={() => removeQuestionImage(i)}
                        >
                          <Icon name="x" size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div
                className="qm-capture-dropzone"
                role="button"
                tabIndex={0}
                onClick={() => galleryInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    galleryInputRef.current?.click();
                  }
                }}
              >
                <div className="qm-dropzone-icon">
                  <Icon name="image" size={30} />
                </div>
                <div className="qm-dropzone-title">Soru fotoğrafı ekle</div>
                <p className="qm-dropzone-desc">
                  Kamera ile çek, galeriden seç, panodan yapıştır (<strong>Ctrl/⌘+V</strong>) veya
                  görsel / <strong>.pdf</strong> sürükleyip bırak.
                </p>
              </div>
            )}
          </Card>

          {/* Solution Photo Slot (§14-A7: hidden behind card flip in review) */}
          <Card className="qm-solution-card">
            <div className="qm-solution-header">
              <div>
                <div className="qm-solution-title">Çözüm Fotoğrafı (İsteğe Bağlı)</div>
                <div className="qm-solution-sub">
                  Tekrar sırasında kartın arka yüzünde gizli kalır
                </div>
              </div>
              <div className="qm-solution-btns">
                <IconButton
                  icon="camera"
                  label="Çözüm fotoğrafı çek"
                  surface
                  onClick={() => solCameraInputRef.current?.click()}
                />
                <IconButton
                  icon="image"
                  label="Galeriden çözüm fotoğrafı ekle"
                  surface
                  onClick={() => solGalleryInputRef.current?.click()}
                />
              </div>
            </div>

            {solutionImages.length > 0 && (
              <div className="qm-solution-thumbs">
                {solutionImages.map((img, i) => (
                  <div key={img.id} className="qm-solution-thumb">
                    <DraftBlobImg
                      blob={img.blob}
                      alt={`Çözüm görseli ${i + 1}`}
                      onClick={() => setCropTarget({ kind: 'solution', index: i })}
                    />
                    <div className="qm-solution-thumb-actions">
                      <button
                        type="button"
                        aria-label="Çözümü kırp"
                        onClick={() => setCropTarget({ kind: 'solution', index: i })}
                      >
                        <Icon name="crop" size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label="Çözümü sil"
                        onClick={() => removeSolutionImage(i)}
                      >
                        <Icon name="x" size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Optional Feynman Voice Solution Note draft recorder (v2.0) */}
          <Card className="qm-capture-voice-card">
            <VoiceNoteControl
              blobId={draftAudioBlobId}
              onSaveAudio={handleSaveDraftAudio}
              onDeleteAudio={handleDeleteDraftAudio}
              title="Sesli Çözüm Notu (İsteğe Bağlı)"
              compact
            />
          </Card>
        </div>

        {/* RIGHT COLUMN: Metadata Form + Save Actions */}
        <div className="qm-capture-form-col">
          <Card>
            <MetaForm
              value={meta}
              onChange={setMeta}
              errorTypes={errorTypes}
              onErrorTypesChange={setErrorTypes}
              bookmarked={bookmarked}
              onBookmarkedChange={setBookmarked}
            />
          </Card>

          <div className="qm-capture-save-bar">
            <Button
              variant="secondary"
              size="lg"
              icon="check"
              loading={savingMode === 'save'}
              disabled={savingMode !== null || questionImages.length === 0}
              onClick={() => void handleSave(false)}
            >
              Kaydet
            </Button>
            <Button
              variant="primary"
              size="lg"
              icon="plus"
              loading={savingMode === 'next'}
              disabled={savingMode !== null || questionImages.length === 0}
              onClick={() => void handleSave(true)}
            >
              Kaydet &amp; Yeni Soru
            </Button>
          </div>
        </div>
      </div>

      {/* Crop Editor Modal */}
      <Modal
        open={cropTarget !== null && activeCropBlob !== null}
        onClose={() => setCropTarget(null)}
        title={cropTarget?.kind === 'solution' ? 'Çözüm Görselini Kırp' : 'Soruyu Kırp ve Döndür'}
      >
        {activeCropBlob && cropTarget && (
          <CropEditor
            src={activeCropBlob}
            onCancel={() => setCropTarget(null)}
            onDone={({ blob }) => {
              const updated = trackAndMake(blob);
              if (cropTarget.kind === 'question') {
                setQuestionImages((prev) =>
                  prev.map((it, idx) => (idx === cropTarget.index ? updated : it)),
                );
              } else {
                setSolutionImages((prev) =>
                  prev.map((it, idx) => (idx === cropTarget.index ? updated : it)),
                );
              }
              setCropTarget(null);
              toast('Görsel kırpıldı', 'success');
            }}
          />
        )}
      </Modal>
    </div>
  );
}
