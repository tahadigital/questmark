import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { SocraticPanel, type SocraticResult } from '../../ai/ui/SocraticPanel';
import { goBack, navigate } from '../../app/router';
import {
  deleteBlobIfUnreferenced,
  getBlob,
  putAudioBlob,
  putBlob,
  useBlobUrl,
} from '../../core/db/blobs';
import { db } from '../../core/db/db';
import { encodeDeckOptions } from '../../core/db/query';
import { Denemeler, ErrorLog, Questions, Reviews } from '../../core/db/repos';
import { toast } from '../../core/events';
import { downscale, getImageDimensions } from '../../core/image/imageUtils';
import { platform } from '../../core/platform';
import {
  CHOICE_LIST,
  ERROR_TYPE_COLORS,
  ERROR_TYPE_LABELS,
  ERROR_TYPE_PRIMARY,
  EXAM_LIST,
  INTENT_LABELS,
  INTENT_LIST,
  INTENT_TONES,
  OUTCOME_LABELS,
  UNDERSTANDING_LABELS,
} from '../../core/taxonomy/labels';
import { subjectById, subjectsByExam } from '../../core/taxonomy/subjects';
import { topicById, topicsOf } from '../../core/taxonomy/topics';
import { DAY_MS, formatRelativeDays, formatTrDate } from '../../core/time';
import type { Choice, DeckOptions, ErrorType, Exam, Intent, Question } from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  EmptyState,
  Icon,
  IconButton,
  Modal,
  SegmentedControl,
  Select,
  TextArea,
  TextField,
  VoiceNoteControl,
} from '../../ui';
import { isBlindSpotEligible, isLeechQuestion } from './analytics';
import { renderShareableQuestionCard, shareCardFilename } from './shareCard';

const SRS_STATE_LABELS: Record<0 | 1 | 2 | 3, string> = {
  0: 'Yeni',
  1: 'Öğreniliyor',
  2: 'Tekrar',
  3: 'Yeniden Öğrenme',
};

function BlobThumbButton({
  blobId,
  active,
  label,
  onClick,
}: {
  blobId: string;
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  const url = useBlobUrl(blobId);
  return (
    <button
      type="button"
      className={`qm-qdetail-thumb-btn ${active ? 'active' : ''}`}
      onClick={onClick}
      aria-label={label}
    >
      {url ? <img src={url} alt={label} /> : <Icon name="image" size={16} />}
    </button>
  );
}

function SolutionGalleryItem({
  blobId,
  index,
  dimPaper,
  onRemove,
}: {
  blobId: string;
  index: number;
  dimPaper: boolean;
  onRemove: () => void;
}) {
  const url = useBlobUrl(blobId);
  const [zoomed, setZoomed] = useState(false);

  return (
    <div className="qm-qdetail-viewer">
      <div className="qm-qdetail-viewer-tools">
        <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 700 }}>Çözüm Görseli {index + 1}</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <Button variant="ghost" size="sm" icon="zoom-in" onClick={() => setZoomed((z) => !z)}>
            {zoomed ? 'Normal' : 'Yakınlaştır'}
          </Button>
          <IconButton icon="trash" label="Çözüm görselini kaldır" size={16} onClick={onRemove} />
        </div>
      </div>
      <div
        className={`qm-qdetail-stage ${zoomed ? 'zoomed' : ''} ${dimPaper ? 'dim-paper' : ''}`}
        onClick={() => setZoomed((z) => !z)}
      >
        {url ? (
          <img
            src={url}
            alt={`Çözüm görseli ${index + 1}`}
            style={{ transform: zoomed ? 'scale(1.85)' : 'scale(1)' }}
          />
        ) : (
          <div style={{ padding: 24, color: 'var(--text-3)' }}>Görsel yükleniyor...</div>
        )}
      </div>
    </div>
  );
}

export interface QuestionDetailProps {
  questionId: string;
  embedded?: boolean;
  onClose?: () => void;
  onDeleted?: () => void;
}

export function QuestionDetail({ questionId, embedded = false, onClose, onDeleted }: QuestionDetailProps) {
  const question = useLiveQuery(() => Questions.get(questionId), [questionId]);
  const denemeler = useLiveQuery(() => Denemeler.list(), [], []) ?? [];
  const errorEntries = useLiveQuery(() => ErrorLog.byQuestion(questionId), [questionId], []) ?? [];
  const reviewLogs = useLiveQuery(() => Reviews.byQuestion(questionId), [questionId], []) ?? [];

  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [dimPaper, setDimPaper] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteDirty, setNoteDirty] = useState(false);
  const [goldenRuleDraft, setGoldenRuleDraft] = useState('');
  const [goldenRuleDirty, setGoldenRuleDirty] = useState(false);
  const [sharingCard, setSharingCard] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [socraticOpen, setSocraticOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [logErrOpen, setLogErrOpen] = useState(false);
  const [errDraftType, setErrDraftType] = useState<ErrorType>('kavram');
  const [errDraftNote, setErrDraftNote] = useState('');

  // Edit modal state
  const [editExam, setEditExam] = useState<Exam>('TYT');
  const [editSubjectId, setEditSubjectId] = useState('tyt-mat');
  const [editTopicId, setEditTopicId] = useState<string>('');
  const [editIntent, setEditIntent] = useState<Intent>('yanlis');
  const [editDenemeId, setEditDenemeId] = useState<string>('');
  const [editQuestionNo, setEditQuestionNo] = useState<string>('');
  const [editSource, setEditSource] = useState<string>('');
  const [editUserAnswer, setEditUserAnswer] = useState<Choice | null>(null);
  const [editDifficulty, setEditDifficulty] = useState<Question['difficulty']>(null);

  useEffect(() => {
    setActiveImgIdx(0);
    setZoomLevel(1);
    setNoteDirty(false);
    setGoldenRuleDirty(false);
  }, [questionId]);

  useEffect(() => {
    if (question && !noteDirty) {
      setNoteDraft(question.note);
    }
  }, [question, noteDirty]);

  useEffect(() => {
    if (question && !goldenRuleDirty) {
      setGoldenRuleDraft(question.goldenRule ?? '');
    }
  }, [question, goldenRuleDirty]);

  const activeBlobId = question?.imageIds[activeImgIdx] ?? question?.imageIds[0] ?? null;
  const activeImgUrl = useBlobUrl(activeBlobId);

  const openEditModal = () => {
    if (!question) return;
    setEditExam(question.exam);
    setEditSubjectId(question.subjectId);
    setEditTopicId(question.topicId ?? '');
    setEditIntent(question.intent);
    setEditDenemeId(question.denemeId ?? '');
    setEditQuestionNo(question.questionNo != null ? String(question.questionNo) : '');
    setEditSource(question.source ?? '');
    setEditUserAnswer(question.userAnswer);
    setEditDifficulty(question.difficulty);
    setEditOpen(true);
  };

  const saveEditModal = async () => {
    if (!question) return;
    const parsedNo = editQuestionNo.trim() ? Number(editQuestionNo.trim()) : null;
    await Questions.update(question.id, {
      exam: editExam,
      subjectId: editSubjectId,
      topicId: editTopicId || null,
      intent: editIntent,
      denemeId: editDenemeId || null,
      questionNo: parsedNo != null && Number.isFinite(parsedNo) ? parsedNo : null,
      source: editSource.trim() || null,
      userAnswer: editUserAnswer,
      difficulty: editDifficulty,
    });
    setEditOpen(false);
    toast('Soru bilgileri güncellendi', 'success');
  };

  const handleSaveNote = async () => {
    if (!question) return;
    await Questions.update(question.id, { note: noteDraft });
    setNoteDirty(false);
    toast('Not kaydedildi', 'success');
  };

  const handleSaveGoldenRule = async () => {
    if (!question) return;
    const trimmed = goldenRuleDraft.trim();
    await Questions.update(question.id, { goldenRule: trimmed });
    setGoldenRuleDraft(trimmed);
    setGoldenRuleDirty(false);
    toast(trimmed ? 'Altın kural kaydedildi' : 'Altın kural temizlendi', 'success');
  };

  const handleSaveAudio = async (blob: Blob) => {
    if (!question) return;
    const stored = await putAudioBlob(blob);
    const prevId = question.audioNoteId;
    await Questions.update(question.id, { audioNoteId: stored.id });
    if (prevId && prevId !== stored.id) {
      await deleteBlobIfUnreferenced(prevId);
    }
    toast('Sesli çözüm notu kaydedildi', 'success');
  };

  const handleDeleteAudio = async () => {
    if (!question) return;
    const prevId = question.audioNoteId;
    await Questions.update(question.id, { audioNoteId: null });
    if (prevId) {
      await deleteBlobIfUnreferenced(prevId);
    }
    toast('Sesli çözüm notu silindi', 'info');
  };

  const handleShareQuestionCard = async () => {
    if (!question) return;
    setSharingCard(true);
    try {
      const imgRec = activeBlobId ? await getBlob(activeBlobId) : undefined;
      const aiPacks = await db.aiCache
        .where('questionId')
        .equals(question.id)
        .toArray()
        .catch(() => []);
      const bestTakeaway =
        aiPacks
          .filter((p) => p.takeaway?.trim())
          .sort((a, b) => b.createdAt - a.createdAt)[0]?.takeaway ?? null;
      const theme =
        typeof document !== 'undefined' &&
        document.documentElement.getAttribute('data-theme') === 'dark'
          ? 'dark'
          : 'light';
      const denemeMatch = question.denemeId
        ? (denemeler.find((d) => d.id === question.denemeId)?.name ?? null)
        : null;
      const pngBlob = await renderShareableQuestionCard(question, imgRec?.data ?? null, {
        theme,
        denemeName: denemeMatch,
        aiTakeaway: bestTakeaway,
      });
      const filename = shareCardFilename(question);
      await platform.shareFile(filename, pngBlob, 'image/png');
    } catch (err) {
      toast(
        `Soru kartı paylaşılamadı: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    } finally {
      setSharingCard(false);
    }
  };

  const handleSetCorrectAnswer = async (choice: Choice | null) => {
    if (!question) return;
    await Questions.update(question.id, { correctAnswer: choice });
    toast(choice ? `Doğru cevap ${choice} olarak kaydedildi` : 'Doğru cevap temizlendi', 'info');
  };

  const handleToggleBookmark = async () => {
    if (!question) return;
    const next = question.bookmarked === 1 ? 0 : 1;
    await Questions.update(question.id, { bookmarked: next });
    toast(next === 1 ? 'Kitap seçkisine eklendi' : 'Kitap seçkisinden çıkarıldı', 'success');
  };

  const handleToggleFavorite = async () => {
    if (!question) return;
    const next = question.favorite === 1 ? 0 : 1;
    await Questions.update(question.id, { favorite: next });
  };

  const handleAddTag = async () => {
    if (!question) return;
    const clean = tagInput.trim().replace(/^#/, '');
    if (!clean) return;
    if (!question.tags.includes(clean)) {
      await Questions.update(question.id, { tags: [...question.tags, clean] });
    }
    setTagInput('');
  };

  const handleRemoveTag = async (tag: string) => {
    if (!question) return;
    await Questions.update(question.id, { tags: question.tags.filter((t) => t !== tag) });
  };

  const handleAddSolutionPhoto = async () => {
    if (!question) return;
    const files = await platform.pickFiles({ accept: ['image/*'], multiple: true });
    if (files.length === 0) return;
    const newIds: string[] = [];
    for (const file of files) {
      let blob: Blob = file;
      try {
        blob = await downscale(file, 2000, 0.85, 'image/jpeg');
      } catch {
        // use raw file if canvas unavailable
      }
      const dims = await getImageDimensions(blob);
      const stored = await putBlob(blob, 'solution', dims ?? undefined);
      newIds.push(stored.id);
    }
    await Questions.update(question.id, {
      solutionImageIds: [...question.solutionImageIds, ...newIds],
    });
    toast(`${newIds.length} çözüm görseli eklendi`, 'success');
  };

  const handleRemoveSolutionPhoto = async (blobId: string) => {
    if (!question) return;
    await Questions.update(question.id, {
      solutionImageIds: question.solutionImageIds.filter((id) => id !== blobId),
    });
    toast('Çözüm görseli kaldırıldı', 'info');
  };

  const handleManualErrorLog = async () => {
    if (!question) return;
    await ErrorLog.add({
      questionId: question.id,
      errorType: errDraftType,
      note: errDraftNote.trim(),
      source: 'manual',
    });
    const nextTypes = [errDraftType, ...question.errorTypes.filter((e) => e !== errDraftType)];
    await Questions.update(question.id, { errorTypes: nextTypes });
    setErrDraftNote('');
    setLogErrOpen(false);
    toast('Hata kaydı eklendi', 'success');
  };

  const handleSocraticResult = async (res: SocraticResult) => {
    if (!question) return;
    if (res.errorType) {
      await ErrorLog.add({
        questionId: question.id,
        errorType: res.errorType,
        note: res.reflection,
        source: 'ai',
      });
      const nextTypes = [res.errorType, ...question.errorTypes.filter((e) => e !== res.errorType)];
      const stamp = formatTrDate(Date.now(), 'short');
      const line = `[${stamp}] ${ERROR_TYPE_LABELS[res.errorType]}${res.reflection ? ` — ${res.reflection}` : ''}`;
      const nextAiNote = question.aiNote ? `${question.aiNote}\n${line}` : line;
      await Questions.update(question.id, { errorTypes: nextTypes, aiNote: nextAiNote });
    }
    setSocraticOpen(false);
    toast('Rehber notu kaydedildi', 'success');
  };

  const handleReviewQuestion = () => {
    if (!question) return;
    const opts: DeckOptions = {
      mode: 'cram',
      filter: {
        exams: [question.exam],
        subjectIds: [question.subjectId],
        ...(question.topicId ? { topicIds: [question.topicId] } : {}),
        ...(question.denemeId ? { denemeIds: [question.denemeId] } : {}),
      },
      limit: 20,
      shuffle: false,
      blindSpotInjection: false,
      timer: 'stopwatch',
    };
    navigate(`#/review/session?o=${encodeDeckOptions(opts)}`);
  };

  const handleDeleteConfirm = async () => {
    if (!question) return;
    await Questions.softDelete(question.id);
    setDeleteOpen(false);
    toast('Soru silindi', 'info');
    if (onDeleted) onDeleted();
    else navigate('#/vault', { replace: true });
  };

  const now = Date.now();
  const retrievabilityPct = useMemo(() => {
    if (!question) return 100;
    if (question.srs.state === 0 || !question.srs.lastReview) return 100;
    const elapsedDays = Math.max(0, (now - question.srs.lastReview) / DAY_MS);
    const stability = Math.max(0.1, question.srs.stability || 0.1);
    const r = Math.pow(1 + (19 / 81) * (elapsedDays / stability), -0.5);
    return Math.round(Math.max(0, Math.min(1, r)) * 100);
  }, [question, now]);

  if (question === undefined) {
    return (
      <div className={embedded ? '' : 'qm-page'}>
        <Card>
          <p className="qm-vault-muted">Soru yükleniyor...</p>
        </Card>
      </div>
    );
  }

  if (!question || question.deletedAt !== null) {
    return (
      <div className={embedded ? '' : 'qm-page'}>
        <Card>
          <EmptyState
            icon="alert"
            title="Soru bulunamadı"
            description="Bu soru silinmiş veya mevcut değil."
            action={
              <Button variant="secondary" onClick={() => (onClose ? onClose() : navigate('#/vault'))}>
                Kasaya Dön
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const subj = subjectById(question.subjectId);
  const topic = topicById(question.topicId);
  const deneme = question.denemeId ? denemeler.find((d) => d.id === question.denemeId) : null;
  const leech = isLeechQuestion(question);
  const blindSpot = isBlindSpotEligible(question, now);
  const editSubjects = subjectsByExam(editExam);
  const editTopics = topicsOf(editSubjectId);

  const content = (
    <div className="qm-qdetail">
      {/* Header */}
      <div className="qm-qdetail-head">
        <div>
          {!embedded && (
            <Button
              variant="ghost"
              size="sm"
              icon="arrow-left"
              onClick={() => goBack('#/vault')}
              style={{ marginBottom: 6, marginLeft: -8 }}
            >
              Kasaya Dön
            </Button>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <Badge tone="primary">
              {question.exam} · {subj?.name ?? question.subjectId}
            </Badge>
            <Badge tone={INTENT_TONES[question.intent]}>{INTENT_LABELS[question.intent]}</Badge>
            {leech && <Badge tone="danger">Kronik Hata</Badge>}
            {blindSpot && <Badge tone="violet">Kör Nokta</Badge>}
          </div>
          <h2 style={{ margin: '6px 0 2px', fontSize: 'var(--fs-l)', lineHeight: 1.3 }}>
            {topic?.name ?? 'Konu belirtilmedi'}
          </h2>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>
            {[
              deneme ? `${deneme.name}${question.questionNo != null ? ` · Soru ${question.questionNo}` : ''}` : question.source,
              `Eklendi: ${formatTrDate(question.createdAt, 'short')}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          <IconButton
            icon="star"
            label={question.favorite === 1 ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            onClick={handleToggleFavorite}
            style={{ color: question.favorite === 1 ? 'var(--accent)' : undefined }}
          />
          {embedded && (
            <>
              <IconButton
                icon="external-link"
                label="Tam sayfada aç"
                onClick={() => navigate(`#/vault/q/${question.id}`)}
              />
              {onClose && <IconButton icon="x" label="Paneli kapat" onClick={onClose} />}
            </>
          )}
        </div>
      </div>

      {/* Quick actions */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <Button variant="primary" size="sm" icon="play" onClick={handleReviewQuestion}>
          Tekrar Et
        </Button>
        <Button
          variant={question.bookmarked === 1 ? 'primary' : 'secondary'}
          size="sm"
          icon="bookmark"
          onClick={handleToggleBookmark}
        >
          {question.bookmarked === 1 ? 'Kitap Seçkisinde' : 'Kitap Seçkisine Ekle'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="sparkles"
          onClick={() => setSocraticOpen(true)}
        >
          AI Rehber
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="share"
          loading={sharingCard}
          onClick={() => void handleShareQuestionCard()}
          data-testid="share-question-card-btn"
        >
          Soru Kartı PNG Paylaş
        </Button>
        <Button variant="secondary" size="sm" icon="edit" onClick={openEditModal}>
          Düzenle
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon="trash"
          onClick={() => setDeleteOpen(true)}
          style={{ color: 'var(--danger)' }}
        >
          Sil
        </Button>
      </div>

      {/* Zoomable Question Image Viewer */}
      <div className="qm-qdetail-viewer">
        <div className="qm-qdetail-viewer-tools">
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setZoomLevel((z) => (z > 1 ? 1 : 2))}
              icon="zoom-in"
            >
              {zoomLevel === 1 ? 'Yakınlaştır' : `${Math.round(zoomLevel * 100)}%`}
            </Button>
            {zoomLevel > 1 && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setZoomLevel((z) => Math.min(3, Math.round((z + 0.5) * 10) / 10))}
                >
                  +
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setZoomLevel(1)}>
                  Sıfırla
                </Button>
              </>
            )}
          </div>
          <Chip
            selected={dimPaper}
            tone="neutral"
            onClick={() => setDimPaper((d) => !d)}
          >
            <Icon name="moon" size={14} />
            Sayfayı karart
          </Chip>
        </div>

        <div
          className={`qm-qdetail-stage ${zoomLevel > 1 ? 'zoomed' : ''} ${dimPaper ? 'dim-paper' : ''}`}
          onClick={() => setZoomLevel((z) => (z > 1 ? 1 : 2))}
          title="Yakınlaştırmak için tıkla"
        >
          {activeImgUrl ? (
            <img
              src={activeImgUrl}
              alt={`${question.exam} ${subj?.name ?? ''} soru görseli`}
              style={{ transform: `scale(${zoomLevel})` }}
            />
          ) : (
            <div style={{ padding: 36, color: 'var(--text-3)' }}>Görsel bulunamadı</div>
          )}
        </div>

        {question.imageIds.length > 1 && (
          <div className="qm-qdetail-thumbs">
            {question.imageIds.map((bid, i) => (
              <BlobThumbButton
                key={bid}
                blobId={bid}
                active={i === activeImgIdx}
                label={`Parça ${i + 1}`}
                onClick={() => {
                  setActiveImgIdx(i);
                  setZoomLevel(1);
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Correct Answer A-E + Solution Gallery */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div className="qm-section-head">
            <div>
              <h3 className="qm-section-title">Doğru Cevap & Çözüm</h3>
              {question.userAnswer && (
                <p className="qm-section-sub">İşaretlediğin şık: {question.userAnswer}</p>
              )}
            </div>
            <Button variant="secondary" size="sm" icon="camera" onClick={handleAddSolutionPhoto}>
              Çözüm Foto Ekle
            </Button>
          </div>

          <div className="qm-choice-strip">
            {CHOICE_LIST.map((ch) => (
              <button
                key={ch}
                type="button"
                className={`qm-choice-btn ${question.correctAnswer === ch ? 'active' : ''}`}
                onClick={() => handleSetCorrectAnswer(question.correctAnswer === ch ? null : ch)}
              >
                {ch}
              </button>
            ))}
            {question.correctAnswer && (
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--success)', fontWeight: 700, marginLeft: 4 }}>
                Doğru: {question.correctAnswer}
              </span>
            )}
          </div>

          {question.solutionImageIds.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {question.solutionImageIds.map((sid, idx) => (
                <SolutionGalleryItem
                  key={sid}
                  blobId={sid}
                  index={idx}
                  dimPaper={dimPaper}
                  onRemove={() => handleRemoveSolutionPhoto(sid)}
                />
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Altın Kural (Editable Golden Rule Card) */}
      <Card className="qm-golden-rule-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          <div className="qm-section-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="award" size={16} style={{ color: 'var(--accent)' }} />
              <h3 className="qm-section-title">Altın Kural</h3>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('#/vault/rules')}>
              Defteri Aç
            </Button>
          </div>
          <TextArea
            aria-label="Altın Kural"
            value={goldenRuleDraft}
            onChange={(e) => {
              setGoldenRuleDraft(e.target.value);
              setGoldenRuleDirty(true);
            }}
            placeholder="Bu sorudan çıkardığın 1–2 cümlelik kritik kural, formül veya tuzak uyarısı..."
            rows={2}
            data-testid="question-golden-rule-input"
          />
          {goldenRuleDirty && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setGoldenRuleDraft(question.goldenRule ?? '');
                  setGoldenRuleDirty(false);
                }}
              >
                Vazgeç
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon="check"
                onClick={() => void handleSaveGoldenRule()}
                data-testid="question-golden-rule-save"
              >
                Altın Kuralı Kaydet
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Feynman Voice Note Control */}
      <Card>
        <VoiceNoteControl
          blobId={question.audioNoteId}
          onSaveAudio={handleSaveAudio}
          onDeleteAudio={handleDeleteAudio}
        />
      </Card>

      {/* Notes & Tags */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <TextArea
            label="Kişisel Notun"
            value={noteDraft}
            onChange={(e) => {
              setNoteDraft(e.target.value);
              setNoteDirty(true);
            }}
            placeholder="Kilit fikir, formül veya dikkat edilecek nokta..."
          />
          {noteDirty && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setNoteDraft(question.note);
                  setNoteDirty(false);
                }}
              >
                Vazgeç
              </Button>
              <Button variant="primary" size="sm" onClick={handleSaveNote}>
                Notu Kaydet
              </Button>
            </div>
          )}

          {question.aiNote && (
            <div
              style={{
                padding: 10,
                borderRadius: 'var(--radius-s)',
                background: 'var(--primary-soft)',
                fontSize: 'var(--fs-xs)',
                whiteSpace: 'pre-line',
              }}
            >
              <strong style={{ display: 'block', marginBottom: 4, color: 'var(--primary)' }}>
                Sokratik Rehber Notları
              </strong>
              {question.aiNote}
            </div>
          )}

          {/* Tags */}
          <div>
            <div className="qm-field-label" style={{ marginBottom: 6 }}>
              Etiketler
            </div>
            <div className="qm-chip-group" style={{ marginBottom: 8 }}>
              {question.tags.map((tag) => (
                <Chip key={tag} onRemove={() => handleRemoveTag(tag)}>
                  #{tag}
                </Chip>
              ))}
              {question.tags.length === 0 && (
                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Etiket yok</span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <TextField
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddTag();
                  }
                }}
                placeholder="Etiket ekle (Enter)..."
                aria-label="Yeni etiket"
              />
              <Button variant="secondary" size="sm" onClick={handleAddTag}>
                Ekle
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* FSRS & Kör Nokta Status */}
      <Card>
        <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
          <div>
            <h3 className="qm-section-title">FSRS & Kör Nokta Durumu</h3>
            <p className="qm-section-sub">
              Son kavrama:{' '}
              {question.mastery.lastUnderstanding
                ? UNDERSTANDING_LABELS[question.mastery.lastUnderstanding]
                : 'Henüz değerlendirilmedi'}
            </p>
          </div>
          <Badge tone={question.srs.due <= now ? 'warning' : 'success'}>
            {formatRelativeDays(question.srs.due, now)}
          </Badge>
        </div>

        <div className="qm-fsrs-grid">
          <div className="qm-fsrs-stat">
            <span>Durum</span>
            <strong>{SRS_STATE_LABELS[question.srs.state]}</strong>
          </div>
          <div className="qm-fsrs-stat">
            <span>Hatırlama (R%)</span>
            <strong className="tabular">%{retrievabilityPct}</strong>
          </div>
          <div className="qm-fsrs-stat">
            <span>Kararlılık (S)</span>
            <strong className="tabular">{question.srs.stability.toFixed(1)} gün</strong>
          </div>
          <div className="qm-fsrs-stat">
            <span>Tekrar / Takılma</span>
            <strong className="tabular">
              {question.srs.reps} / {question.stuckCount}
            </strong>
          </div>
          <div className="qm-fsrs-stat">
            <span>Hata (Lapses)</span>
            <strong className="tabular">{question.srs.lapses}</strong>
          </div>
          <div className="qm-fsrs-stat">
            <span>Tam Seri</span>
            <strong className="tabular">{question.mastery.tamStreak}</strong>
          </div>
          <div className="qm-fsrs-stat">
            <span>Kör Nokta Kontrol</span>
            <strong className="tabular">
              {question.mastery.blindSpotCatches}/{question.mastery.blindSpotChecks} yakalandı
            </strong>
          </div>
          <div className="qm-fsrs-stat">
            <span>Kör Nokta Vadesi</span>
            <strong>
              {question.mastery.blindSpotDueAt
                ? formatRelativeDays(question.mastery.blindSpotDueAt, now)
                : '—'}
            </strong>
          </div>
        </div>
      </Card>

      {/* Error History Timeline */}
      <Card>
        <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
          <div>
            <h3 className="qm-section-title">Hata Geçmişi</h3>
            <p className="qm-section-sub">Bu soruda kaydedilen takılma nedenleri</p>
          </div>
          <Button variant="secondary" size="sm" icon="plus" onClick={() => setLogErrOpen(true)}>
            Hata Ekle
          </Button>
        </div>

        {errorEntries.length === 0 && question.errorTypes.length === 0 ? (
          <p className="qm-vault-muted">Henüz hata kaydı yok.</p>
        ) : (
          <div className="qm-timeline">
            {errorEntries.map((entry) => (
              <div key={entry.id} className="qm-timeline-item">
                <span
                  className="qm-timeline-dot"
                  style={{ backgroundColor: ERROR_TYPE_COLORS[entry.errorType] }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong>{ERROR_TYPE_LABELS[entry.errorType]}</strong>
                    <span style={{ color: 'var(--text-3)' }}>{formatTrDate(entry.at, 'short')}</span>
                  </div>
                  {entry.note && <div style={{ color: 'var(--text-2)', marginTop: 2 }}>{entry.note}</div>}
                </div>
              </div>
            ))}
            {errorEntries.length === 0 && question.errorTypes.length > 0 && (
              <div className="qm-chip-group">
                {question.errorTypes.map((et) => (
                  <span
                    key={et}
                    className="qm-err-pill"
                    style={{ borderColor: ERROR_TYPE_COLORS[et], color: ERROR_TYPE_COLORS[et] }}
                  >
                    {ERROR_TYPE_LABELS[et]}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {reviewLogs.length > 0 && (
          <div style={{ marginTop: 'var(--space-4)' }}>
            <div className="qm-field-label" style={{ marginBottom: 8 }}>
              Tekrar Geçmişi ({reviewLogs.length})
            </div>
            <div className="qm-timeline">
              {[...reviewLogs]
                .reverse()
                .slice(0, 8)
                .map((log) => (
                  <div key={log.id} className="qm-timeline-item">
                    <span
                      className="qm-timeline-dot"
                      style={{
                        backgroundColor:
                          log.outcome === 'solved'
                            ? 'var(--success)'
                            : log.outcome === 'stuck'
                              ? 'var(--danger)'
                              : 'var(--info)',
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <span>
                          <strong>{OUTCOME_LABELS[log.outcome]}</strong>
                          {log.understanding ? ` · ${UNDERSTANDING_LABELS[log.understanding]}` : ''}
                          {log.isBlindSpot === 1 ? ' · Kör Nokta' : ''}
                        </span>
                        <span style={{ color: 'var(--text-3)' }}>{formatTrDate(log.at, 'short')}</span>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </Card>

      {/* Edit Metadata Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Soru Bilgilerini Düzenle"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>
              Vazgeç
            </Button>
            <Button variant="primary" onClick={saveEditModal}>
              Kaydet
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <SegmentedControl
            fullWidth
            value={editExam}
            options={EXAM_LIST.map((e) => ({ value: e, label: e }))}
            onChange={(nextExam) => {
              setEditExam(nextExam);
              const first = subjectsByExam(nextExam)[0];
              if (first) setEditSubjectId(first.id);
              setEditTopicId('');
            }}
          />
          <Select
            label="Ders"
            value={editSubjectId}
            options={editSubjects.map((s) => ({ value: s.id, label: s.name }))}
            onChange={(sid) => {
              setEditSubjectId(sid);
              setEditTopicId('');
            }}
          />
          <Select
            label="Konu"
            value={editTopicId}
            placeholder="Konu seç..."
            options={editTopics.map((t) => ({ value: t.id, label: t.name }))}
            onChange={setEditTopicId}
          />
          <Select
            label="Kayıt Niyeti"
            value={editIntent}
            options={INTENT_LIST.map((i) => ({ value: i, label: INTENT_LABELS[i] }))}
            onChange={(v) => setEditIntent(v as Intent)}
          />
          <Select
            label="Deneme"
            value={editDenemeId}
            placeholder="Bağımsız soru"
            options={denemeler.map((d) => ({ value: d.id, label: `${d.name} (${d.date})` }))}
            onChange={setEditDenemeId}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <TextField
              label="Soru No"
              type="number"
              min={1}
              value={editQuestionNo}
              onChange={(e) => setEditQuestionNo(e.target.value)}
            />
            <TextField
              label="Kaynak / Yayınevi"
              value={editSource}
              onChange={(e) => setEditSource(e.target.value)}
            />
          </div>
          <div>
            <div className="qm-field-label" style={{ marginBottom: 6 }}>
              Senin Cevabın
            </div>
            <div className="qm-choice-strip">
              {CHOICE_LIST.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className={`qm-choice-btn ${editUserAnswer === ch ? 'active' : ''}`}
                  onClick={() => setEditUserAnswer(editUserAnswer === ch ? null : ch)}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="qm-field-label" style={{ marginBottom: 6 }}>
              Zorluk (1–5)
            </div>
            <div className="qm-choice-strip">
              {([1, 2, 3, 4, 5] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`qm-choice-btn ${editDifficulty === lvl ? 'active' : ''}`}
                  onClick={() => setEditDifficulty(editDifficulty === lvl ? null : lvl)}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Manual Error Log Modal */}
      <Modal
        open={logErrOpen}
        onClose={() => setLogErrOpen(false)}
        title="Hata Tipi Kaydet"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLogErrOpen(false)}>
              Vazgeç
            </Button>
            <Button variant="primary" onClick={handleManualErrorLog}>
              Kaydet
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div className="qm-chip-group">
            {ERROR_TYPE_PRIMARY.map((et) => (
              <Chip
                key={et}
                selected={errDraftType === et}
                tone="danger"
                onClick={() => setErrDraftType(et)}
              >
                {ERROR_TYPE_LABELS[et]}
              </Chip>
            ))}
          </div>
          <TextArea
            label="Kısa Açıklama (opsiyonel)"
            value={errDraftNote}
            onChange={(e) => setErrDraftNote(e.target.value)}
            placeholder="Neden takıldığını tek cümleyle yaz..."
          />
        </div>
      </Modal>

      {/* Socratic Panel */}
      {socraticOpen && (
        <SocraticPanel
          question={question}
          onRevealSolution={() => setSocraticOpen(false)}
          onResult={handleSocraticResult}
          onClose={() => setSocraticOpen(false)}
        />
      )}

      {/* Delete Confirm */}
      <ConfirmDialog
        open={deleteOpen}
        title="Soruyu sil"
        description="Bu soru kasadan kaldırılacak. Devam etmek istiyor musun?"
        confirmLabel="Sil"
        danger
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );

  return embedded ? content : <div className="qm-page">{content}</div>;
}
