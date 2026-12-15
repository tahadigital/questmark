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
import { recordXpEvent } from '../../core/quests';
import { playSound, triggerHaptic } from '../../core/sound';
import type { ErrorType } from '../../core/types';
import {
  Badge,
  Button,
  Card,
  ConfettiBurst,
  FocusExit,
  Icon,
  IconButton,
  InfoTip,
  Modal,
  QuestMascot,
  VoiceNoteControl,
  XpPop,
} from '../../ui';
import { setPendingPdfFile } from '../scanner/pendingPdf';
import { CropEditor } from './CropEditor';
import { advanceStickyMeta, MetaForm, recordRecentSubject, useStickyMeta } from './MetaForm';
import './capture.css';

interface DraftImage {
  id: string;
  blob: Blob;
  name?: string;
}

type CaptureStep = 'capture' | 'crop' | 'meta' | 'saved';

const STEP_LIST: { id: CaptureStep; label: string }[] = [
  { id: 'capture', label: 'Çek' },
  { id: 'crop', label: 'Kırp' },
  { id: 'meta', label: 'Bilgi' },
  { id: 'saved', label: 'Kaydet' },
];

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
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 500);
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
  const [step, setStep] = useState<CaptureStep>('capture');
  const [errorTypes, setErrorTypes] = useState<ErrorType[]>([]);
  const [bookmarked, setBookmarked] = useState(false);

  const [questionImages, setQuestionImages] = useState<DraftImage[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [solutionImages, setSolutionImages] = useState<DraftImage[]>([]);
  const [draftAudioBlobId, setDraftAudioBlobId] = useState<string | null>(null);
  const [solCropIndex, setSolCropIndex] = useState<number | null>(null);

  const [dragOver, setDragOver] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [savingMode, setSavingMode] = useState<'save' | 'next' | null>(null);
  const [batchCount, setBatchCount] = useState(0);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const solCameraInputRef = useRef<HTMLInputElement | null>(null);
  const solGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const unsavedAudioRef = useRef<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const triggerShutterFlash = useCallback(() => {
    if (flashTimerRef.current != null) window.clearTimeout(flashTimerRef.current);
    playSound('shutter');
    triggerHaptic('light');
    setShutterFlash(true);
    flashTimerRef.current = window.setTimeout(() => setShutterFlash(false), 320);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current != null) window.clearTimeout(flashTimerRef.current);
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
        const item = makeDraftImage(stored.data, `${doc.title} s.${idx + 1}`);
        setQuestionImages([item]);
        setActiveIdx(0);
        setStep('crop');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [scanDocId, page]);

  const addFiles = useCallback(
    (files: File[], target: 'question' | 'solution' = 'question') => {
      if (files.length === 0) return;

      const pdf = files.find(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
      );
      if (pdf) {
        setPendingPdfFile(pdf);
        toast(`PDF açılıyor: ${pdf.name}`, 'info');
        navigate('#/scan?mode=pdf');
        return;
      }

      const imgs = files.filter(
        (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name),
      );
      if (imgs.length === 0) {
        toast('Görsel veya PDF seçin', 'error');
        return;
      }

      const drafts = imgs.map((f) => makeDraftImage(f, f.name));
      if (target === 'question') {
        triggerShutterFlash();
        setQuestionImages((prev) => {
          const next = [...prev, ...drafts];
          setActiveIdx(next.length - 1);
          return next;
        });
        setStep('crop');
      } else {
        setSolutionImages((prev) => [...prev, ...drafts]);
      }
      platform.haptic('light');
    },
    [triggerShutterFlash],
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
        toast('Panodan yapıştırıldı', 'success');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  // Incoming OS Share-Target images
  const drainIncomingImages = useCallback(() => {
    const shared = consumeIncomingShare('image');
    if (shared.length > 0) {
      addFiles(shared, 'question');
      toast('Paylaşılan görsel yüklendi', 'success');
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
      if (next.length === 0) {
        setActiveIdx(0);
        setStep('capture');
      } else {
        setActiveIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      }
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
    toast('Ses eklendi', 'success');
  };

  const handleDeleteDraftAudio = async () => {
    const prevId = unsavedAudioRef.current;
    unsavedAudioRef.current = null;
    setDraftAudioBlobId(null);
    if (prevId) {
      await deleteBlobIfUnreferenced(prevId);
    }
    toast('Ses silindi', 'info');
  };

  const handleSave = async (andNew: boolean) => {
    if (questionImages.length === 0) {
      toast('Önce fotoğraf ekle', 'error');
      setStep('capture');
      return;
    }
    if (!meta.subjectId) {
      toast('Ders seçin', 'error');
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
      playSound('celebrate');
      triggerHaptic('success');
      void recordXpEvent('capture');

      unsavedAudioRef.current = null;
      setDraftAudioBlobId(null);
      setQuestionImages([]);
      setSolutionImages([]);
      setActiveIdx(0);
      setErrorTypes([]);
      setBookmarked(false);
      setBatchCount((c) => c + 1);

      if (andNew) {
        const savedNo = meta.questionNo;
        const nextMeta = advanceStickyMeta(meta, 1);
        setMeta(nextMeta);
        setStep('capture');
        toast(
          savedNo != null
            ? `Soru ${savedNo} kaydedildi — Soru ${nextMeta.questionNo} hazır`
            : 'Kaydedildi — sıradaki hazır',
          'success',
        );
      } else {
        setMeta({
          ...meta,
          correctAnswer: null,
          userAnswer: null,
          note: '',
          goldenRule: '',
          tags: [],
          difficulty: null,
        });
        setStep('saved');
        toast('Soru kasaya kaydedildi', 'success');
      }
    } catch (err) {
      console.error('[CaptureScreen] save failed:', err);
      toast('Kaydedilemedi', 'error');
    } finally {
      setSavingMode(null);
    }
  };

  const activeImage = questionImages[activeIdx] ?? null;
  const currentStepIdx = STEP_LIST.findIndex((s) => s.id === step);
  const solCropBlob = solCropIndex !== null ? solutionImages[solCropIndex]?.blob ?? null : null;

  const extraMediaDetails = (
    <div className="qm-capture-extra-media">
      <div className="qm-field">
        <div className="qm-solution-header">
          <span className="qm-field-label">Çözüm Fotoğrafı</span>
          <div className="qm-solution-btns">
            <IconButton
              icon="camera"
              label="Çözüm çek"
              surface
              onClick={() => solCameraInputRef.current?.click()}
            />
            <IconButton
              icon="image"
              label="Çözüm seç"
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
                  alt={`Çözüm ${i + 1}`}
                  onClick={() => setSolCropIndex(i)}
                />
                <div className="qm-solution-thumb-actions">
                  <button
                    type="button"
                    aria-label="Çözümü kırp"
                    onClick={() => setSolCropIndex(i)}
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
      </div>

      <VoiceNoteControl
        blobId={draftAudioBlobId}
        onSaveAudio={handleSaveDraftAudio}
        onDeleteAudio={handleDeleteDraftAudio}
        title="Sesli Not"
        compact
      />
    </div>
  );

  return (
    <div
      className={`qm-capture-focus-shell ${dragOver ? 'is-drag-over' : ''}`}
      data-testid="capture-screen"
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
      {/* Shutter Flash Overlay */}
      {shutterFlash && <div className="qm-shutter-flash" aria-hidden="true" />}

      {/* Hidden native file inputs — always mounted */}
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

      {/* Minimal Focus Topbar with Step Indicator */}
      <header className="qm-capture-topbar">
        <FocusExit to="#/review" />

        <nav className="qm-capture-stepper" aria-label="Adımlar">
          {STEP_LIST.map((s, idx) => {
            const done = idx < currentStepIdx;
            const active = idx === currentStepIdx;
            const clickable =
              (s.id === 'capture' && step !== 'saved') ||
              (s.id === 'crop' && questionImages.length > 0) ||
              (s.id === 'meta' && questionImages.length > 0);
            return (
              <button
                key={s.id}
                type="button"
                disabled={!clickable}
                className={`qm-step-pill ${active ? 'is-active' : ''} ${done ? 'is-done' : ''}`}
                onClick={() => {
                  if (clickable) setStep(s.id);
                }}
              >
                <span className="qm-step-dot">{done ? '✓' : idx + 1}</span>
                <span className="qm-step-label">{s.label}</span>
              </button>
            );
          })}
        </nav>

        <InfoTip
          title="Soru Ekle"
          text="Fotoğraf çek veya seç, soruyu kırp, dersini belirle ve kaydet. Masaüstünde Ctrl/⌘+V ile yapıştırabilir veya PDF bırakabilirsin."
        />
      </header>

      {/* Main Centered Step Stage */}
      <main className="qm-capture-stage">
        {/* STEP 1: ÇEK */}
        {step === 'capture' && (
          <div key="step-capture" className="qm-capture-step qm-step-enter" data-testid="capture-step-1">
            <div className="qm-capture-step-head">
              <h1 className="qm-capture-step-title">Soru Ekle</h1>
              {batchCount > 0 && (
                <Badge tone="success" className="tabular">
                  +{batchCount}
                </Badge>
              )}
            </div>

            <div className="qm-capture-tile-grid qm-stagger">
              <button
                type="button"
                className="qm-capture-big-tile tone-primary qm-press"
                onClick={() => cameraInputRef.current?.click()}
                data-testid="capture-camera-btn"
              >
                <span className="qm-capture-big-icon">
                  <Icon name="camera" size={32} />
                </span>
                <span className="qm-capture-big-label">Kamera</span>
              </button>

              <button
                type="button"
                className="qm-capture-big-tile tone-secondary qm-press"
                onClick={() => galleryInputRef.current?.click()}
                data-testid="capture-gallery-btn"
              >
                <span className="qm-capture-big-icon">
                  <Icon name="image" size={32} />
                </span>
                <span className="qm-capture-big-label">Galeri</span>
              </button>
            </div>

            <div className="qm-capture-alt-row">
              <Button size="md" variant="secondary" icon="scan" onClick={() => navigate('#/scan')}>
                Belge Tara
              </Button>
              <Button
                size="md"
                variant="secondary"
                icon="file-text"
                onClick={() => navigate('#/scan?mode=pdf')}
              >
                PDF
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: KIRP */}
        {step === 'crop' && activeImage && (
          <div key={`step-crop-${activeImage.id}`} className="qm-capture-step qm-step-enter" data-testid="capture-step-2">
            <div className="qm-capture-step-head">
              <h1 className="qm-capture-step-title">Kırp</h1>
              <div className="qm-capture-step-actions">
                <Button
                  size="sm"
                  variant="secondary"
                  icon="plus"
                  onClick={() => galleryInputRef.current?.click()}
                >
                  Parça
                </Button>
                <IconButton
                  icon="trash"
                  label="Görseli kaldır"
                  onClick={() => removeQuestionImage(activeIdx)}
                />
              </div>
            </div>

            {questionImages.length > 1 && (
              <div className="qm-multipart-strip" aria-label="Parçalar">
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
                      aria-label={`Parça ${i + 1} sil`}
                      onClick={() => removeQuestionImage(i)}
                    >
                      <Icon name="x" size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <Card className="qm-capture-card">
              <CropEditor
                src={activeImage.blob}
                confirmLabel="Devam"
                cancelLabel="Atla"
                onCancel={() => setStep('meta')}
                onDone={({ blob }) => {
                  const updated = makeDraftImage(blob, activeImage.name);
                  setQuestionImages((prev) =>
                    prev.map((it, idx) => (idx === activeIdx ? updated : it)),
                  );
                  playSound('pop');
                  toast('Görsel kırpıldı', 'success');
                  setStep('meta');
                }}
              />
            </Card>
          </div>
        )}

        {/* STEP 3: BİLGİ */}
        {step === 'meta' && (
          <div key="step-meta" className="qm-capture-step qm-step-enter" data-testid="capture-step-3">
            <div className="qm-capture-step-head">
              <h1 className="qm-capture-step-title">Bilgi</h1>
              {activeImage && (
                <button
                  type="button"
                  className="qm-capture-mini-preview qm-press"
                  onClick={() => setStep('crop')}
                  aria-label="Kırpmaya dön"
                >
                  <DraftBlobImg blob={activeImage.blob} alt="Soru görseli önizlemesi" />
                  <span>
                    <Icon name="crop" size={13} />
                    Kırp
                  </span>
                </button>
              )}
            </div>

            <Card className="qm-capture-card">
              <MetaForm
                value={meta}
                onChange={setMeta}
                errorTypes={errorTypes}
                onErrorTypesChange={setErrorTypes}
                bookmarked={bookmarked}
                onBookmarkedChange={setBookmarked}
                extraDetails={extraMediaDetails}
                extraDetailsCount={solutionImages.length + (draftAudioBlobId ? 1 : 0)}
              />
            </Card>

            <div className="qm-capture-save-bar">
              <Button
                variant="secondary"
                size="lg"
                icon="plus"
                loading={savingMode === 'next'}
                disabled={savingMode !== null || questionImages.length === 0}
                onClick={() => void handleSave(true)}
                data-testid="capture-save-next-btn"
              >
                Kaydet &amp; Yeni
              </Button>
              <Button
                variant="primary"
                size="lg"
                icon="check"
                loading={savingMode === 'save'}
                disabled={savingMode !== null || questionImages.length === 0}
                onClick={() => void handleSave(false)}
                data-testid="capture-save-btn"
              >
                Kaydet
              </Button>
            </div>
          </div>
        )}

        {/* STEP 4: KAYDEDİLDİ (CELEBRATION) */}
        {step === 'saved' && (
          <div key="step-saved" className="qm-capture-step qm-capture-saved qm-step-enter" data-testid="capture-step-4">
            <ConfettiBurst active count={30} />
            <XpPop amount={15} triggerKey={batchCount} className="qm-capture-xp-pop" />

            <QuestMascot mood="cheer" size={84} />

            <h1 className="qm-capture-saved-title">Kaydedildi!</h1>
            <div className="qm-capture-saved-badges tabular">
              <Badge tone="warning">+15 XP</Badge>
              {batchCount > 1 && (
                <Badge tone="success">
                  {batchCount} soru
                </Badge>
              )}
            </div>

            <div className="qm-capture-saved-actions">
              <Button
                variant="primary"
                size="lg"
                icon="plus"
                fullWidth
                onClick={() => {
                  setMeta(advanceStickyMeta(meta, 1));
                  setStep('capture');
                }}
                data-testid="capture-another-btn"
              >
                Yeni Soru
              </Button>
              <div className="qm-capture-saved-row">
                <Button
                  variant="secondary"
                  size="lg"
                  icon="repeat"
                  fullWidth
                  onClick={() => navigate('#/review')}
                >
                  Tekrar
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  icon="vault"
                  fullWidth
                  onClick={() => navigate('#/vault')}
                >
                  Kasa
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Solution Image Crop Modal (only when editing optional solution photo) */}
      <Modal
        open={solCropIndex !== null && solCropBlob !== null}
        onClose={() => setSolCropIndex(null)}
        title="Çözümü Kırp"
      >
        {solCropBlob && solCropIndex !== null && (
          <CropEditor
            src={solCropBlob}
            onCancel={() => setSolCropIndex(null)}
            onDone={({ blob }) => {
              const updated = makeDraftImage(blob);
              setSolutionImages((prev) =>
                prev.map((it, idx) => (idx === solCropIndex ? updated : it)),
              );
              setSolCropIndex(null);
              toast('Çözüm kırpıldı', 'success');
            }}
          />
        )}
      </Modal>
    </div>
  );
}
