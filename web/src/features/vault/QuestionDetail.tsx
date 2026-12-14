import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { SocraticPanel, type SocraticResult } from '../../ai/ui/SocraticPanel';
import { navigate } from '../../app/router';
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
  InfoTip,
  Modal,
  PageHeader,
  SegmentedControl,
  Select,
  Sheet,
  TextArea,
  TextField,
  VoiceNoteControl,
} from '../../ui';
import { isBlindSpotEligible, isLeechQuestion } from './analytics';
import { renderShareableQuestionCard, shareCardFilename } from './shareCard';

type DetailSection = 'answer' | 'rule' | 'note' | 'stats' | 'history';

const SRS_STATE_LABELS: Record<0 | 1 | 2 | 3, string> = {
  0: 'Yeni',
  1: 'Öğreniliyor',
  2: 'Tekrar',
  3: 'Yeniden',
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
      className={`qm-qdetail-thumb-btn qm-press ${active ? 'active' : ''}`}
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
        <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 700 }}>Çözüm {index + 1}</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <Button variant="ghost" size="sm" icon="zoom-in" onClick={() => setZoomed((z) => !z)}>
            {zoomed ? 'Normal' : 'Yakınlaştır'}
          </Button>
          <IconButton icon="trash" label="Kaldır" size={16} onClick={onRemove} />
        </div>
      </div>
      <div
        className={`qm-qdetail-stage ${zoomed ? 'zoomed' : ''} ${dimPaper ? 'dim-paper' : ''}`}
        onClick={() => setZoomed((z) => !z)}
      >
        {url ? (
          <img
            src={url}
            alt={`Çözüm ${index + 1}`}
            style={{ transform: zoomed ? 'scale(1.85)' : 'scale(1)' }}
          />
        ) : (
          <div style={{ padding: 24, color: 'var(--text-3)' }}>Yükleniyor...</div>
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
  const [openSection, setOpenSection] = useState<DetailSection | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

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
    setOpenSection(null);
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

  const toggleSection = (sec: DetailSection) => {
    setOpenSection((prev) => (prev === sec ? null : sec));
  };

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
    setMenuOpen(false);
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
    toast('Güncellendi', 'success');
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
    toast('Ses kaydedildi', 'success');
  };

  const handleDeleteAudio = async () => {
    if (!question) return;
    const prevId = question.audioNoteId;
    await Questions.update(question.id, { audioNoteId: null });
    if (prevId) {
      await deleteBlobIfUnreferenced(prevId);
    }
    toast('Ses silindi', 'info');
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
      setMenuOpen(false);
    } catch (err) {
      toast(
        `Paylaşılamadı: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    } finally {
      setSharingCard(false);
    }
  };

  const handleSetCorrectAnswer = async (choice: Choice | null) => {
    if (!question) return;
    await Questions.update(question.id, { correctAnswer: choice });
    toast(choice ? `Doğru: ${choice}` : 'Temizlendi', 'info');
  };

  const handleToggleBookmark = async () => {
    if (!question) return;
    const next = question.bookmarked === 1 ? 0 : 1;
    await Questions.update(question.id, { bookmarked: next });
    toast(next === 1 ? 'Seçkiye eklendi' : 'Seçkiden çıkarıldı', 'success');
    setMenuOpen(false);
  };

  const handleToggleFavorite = async () => {
    if (!question) return;
    const next = question.favorite === 1 ? 0 : 1;
    await Questions.update(question.id, { favorite: next });
    toast(next === 1 ? 'Favorilere eklendi' : 'Favoriden çıkarıldı', 'info');
    setMenuOpen(false);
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
    toast(`${newIds.length} çözüm eklendi`, 'success');
  };

  const handleRemoveSolutionPhoto = async (blobId: string) => {
    if (!question) return;
    await Questions.update(question.id, {
      solutionImageIds: question.solutionImageIds.filter((id) => id !== blobId),
    });
    toast('Çözüm kaldırıldı', 'info');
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
    toast('Hata eklendi', 'success');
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
    toast('Rehber kaydedildi', 'success');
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
      <div className={embedded ? '' : 'qm-page qm-vault-page'}>
        <Card className="qm-section-card">
          <p className="qm-vault-muted">Yükleniyor...</p>
        </Card>
      </div>
    );
  }

  if (!question || question.deletedAt !== null) {
    return (
      <div className={embedded ? '' : 'qm-page qm-vault-page'}>
        <Card className="qm-section-card">
          <EmptyState
            icon="alert"
            title="Soru bulunamadı"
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

  const sectionToggles: { id: DetailSection; label: string; hasDot?: boolean }[] = [
    { id: 'answer', label: 'Cevap', hasDot: Boolean(question.correctAnswer || question.solutionImageIds.length) },
    { id: 'rule', label: 'Kural', hasDot: Boolean(question.goldenRule?.trim()) },
    { id: 'note', label: 'Not', hasDot: Boolean(question.note.trim() || question.audioNoteId || question.tags.length) },
    { id: 'stats', label: 'Durum' },
    { id: 'history', label: 'Geçmiş', hasDot: errorEntries.length > 0 || reviewLogs.length > 0 },
  ];

  const content = (
    <div className="qm-qdetail">
      {/* Header */}
      {embedded ? (
        <div className="qm-qdetail-head">
          <h2 className="qm-qdetail-embedded-title">{topic?.name ?? subj?.name ?? 'Soru'}</h2>
          <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
            <IconButton
              icon="external-link"
              label="Tam sayfa"
              onClick={() => navigate(`#/vault/q/${question.id}`)}
            />
            {onClose && <IconButton icon="x" label="Kapat" onClick={onClose} />}
          </div>
        </div>
      ) : (
        <PageHeader
          title={topic?.name ?? subj?.name ?? 'Soru'}
          back="#/vault"
          info="Görseli incele, tek tıkla tekrar et veya alttaki sekmelerden cevap, kural ve notlarını yönet."
          actions={
            <Button
              variant="secondary"
              size="sm"
              aria-label="Diğer işlemler"
              onClick={() => setMenuOpen(true)}
              className="qm-overflow-btn qm-press"
              data-testid="question-more-btn"
            >
              ⋯
            </Button>
          }
        />
      )}

      {/* 1. IMAGE FIRST */}
      <div className="qm-qdetail-viewer qm-fade-in">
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
              <Button variant="ghost" size="sm" onClick={() => setZoomLevel(1)}>
                Sıfırla
              </Button>
            )}
          </div>
          <Chip selected={dimPaper} tone="neutral" onClick={() => setDimPaper((d) => !d)}>
            <Icon name="moon" size={14} />
            Karart
          </Chip>
        </div>

        <div
          className={`qm-qdetail-stage ${zoomLevel > 1 ? 'zoomed' : ''} ${dimPaper ? 'dim-paper' : ''}`}
          onClick={() => setZoomLevel((z) => (z > 1 ? 1 : 2))}
        >
          {activeImgUrl ? (
            <img
              src={activeImgUrl}
              alt={`${question.exam} ${subj?.name ?? ''} soru görseli`}
              style={{ transform: `scale(${zoomLevel})` }}
            />
          ) : (
            <div style={{ padding: 36, color: 'var(--text-3)' }}>Görsel yok</div>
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

      {/* 2. KEY FACTS AS CHIPS */}
      <div className="qm-qdetail-facts qm-stagger">
        <Badge tone="primary">
          {question.exam} · {subj?.short ?? question.subjectId}
        </Badge>
        <Badge tone={INTENT_TONES[question.intent]}>{INTENT_LABELS[question.intent]}</Badge>
        {question.correctAnswer && (
          <Badge tone="success">Cevap {question.correctAnswer}</Badge>
        )}
        <Badge tone={question.srs.due <= now ? 'warning' : 'neutral'}>
          {formatRelativeDays(question.srs.due, now)}
        </Badge>
        {deneme && (
          <Badge tone="neutral">
            {deneme.name}
            {question.questionNo != null ? ` S.${question.questionNo}` : ''}
          </Badge>
        )}
        {!deneme && question.source && <Badge tone="neutral">{question.source}</Badge>}
        {leech && <Badge tone="danger">Kronik</Badge>}
        {blindSpot && <Badge tone="violet">Kör Nokta</Badge>}
        {question.favorite === 1 && (
          <Badge tone="warning">
            <Icon name="star" size={11} />
            Favori
          </Badge>
        )}
        {question.bookmarked === 1 && (
          <Badge tone="info">
            <Icon name="bookmark" size={11} />
            Seçki
          </Badge>
        )}
      </div>

      {/* 3. PRIMARY ACTION + OVERFLOW (fewer simultaneous buttons) */}
      <div className="qm-qdetail-primary-bar">
        <Button
          variant="primary"
          size="md"
          icon="play"
          onClick={handleReviewQuestion}
          className="qm-press"
          style={{ flex: 1 }}
        >
          Tekrar Et
        </Button>
        {embedded && (
          <Button
            variant="secondary"
            size="md"
            aria-label="Diğer işlemler"
            onClick={() => setMenuOpen(true)}
            className="qm-overflow-btn qm-press"
            data-testid="question-more-btn"
          >
            ⋯
          </Button>
        )}
      </div>

      {/* 4. SECONDARY SECTIONS BEHIND 1-WORD TOGGLES */}
      <div className="qm-detail-toggles" role="tablist" aria-label="Soru bölümleri">
        {sectionToggles.map((sec) => {
          const active = openSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`qm-detail-toggle-btn qm-press ${active ? 'active' : ''}`}
              onClick={() => toggleSection(sec.id)}
              data-testid={`qdetail-toggle-${sec.id}`}
            >
              <span>{sec.label}</span>
              {sec.hasDot && <span className="qm-detail-toggle-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {/* Expanded Section: Cevap */}
      {openSection === 'answer' && (
        <Card className="qm-section-card qm-fade-in">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div className="qm-section-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <h3 className="qm-section-title">Doğru Cevap</h3>
                {question.userAnswer && <Badge tone="neutral">İşaret: {question.userAnswer}</Badge>}
              </div>
              <Button variant="secondary" size="sm" icon="camera" onClick={handleAddSolutionPhoto}>
                Çözüm Ekle
              </Button>
            </div>

            <div className="qm-choice-strip">
              {CHOICE_LIST.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className={`qm-choice-btn qm-press ${question.correctAnswer === ch ? 'active' : ''}`}
                  onClick={() => handleSetCorrectAnswer(question.correctAnswer === ch ? null : ch)}
                >
                  {ch}
                </button>
              ))}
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
      )}

      {/* Expanded Section: Kural */}
      {openSection === 'rule' && (
        <Card className="qm-golden-rule-card qm-fade-in">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <div className="qm-section-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="award" size={16} style={{ color: 'var(--accent)' }} />
                <h3 className="qm-section-title">Altın Kural</h3>
                <InfoTip text="Bu sorudan çıkardığın kısa kural veya tuzak uyarısı Altın Kurallar defterine eklenir." />
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('#/vault/rules')}>
                Defter
              </Button>
            </div>
            <TextArea
              aria-label="Altın Kural"
              value={goldenRuleDraft}
              onChange={(e) => {
                setGoldenRuleDraft(e.target.value);
                setGoldenRuleDirty(true);
              }}
              placeholder="Kritik kural veya formül..."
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
                  Kaydet
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Expanded Section: Not */}
      {openSection === 'note' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }} className="qm-fade-in">
          <Card className="qm-section-card">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <TextArea
                label="Not"
                value={noteDraft}
                onChange={(e) => {
                  setNoteDraft(e.target.value);
                  setNoteDirty(true);
                }}
                placeholder="Kilit fikir veya formül..."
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
                    Kaydet
                  </Button>
                </div>
              )}

              {question.aiNote && (
                <div className="qm-ai-note-box">
                  <strong>AI Rehber</strong>
                  <div>{question.aiNote}</div>
                </div>
              )}

              <div>
                <div className="qm-field-label" style={{ marginBottom: 6 }}>
                  Etiketler
                </div>
                {question.tags.length > 0 && (
                  <div className="qm-chip-group" style={{ marginBottom: 8 }}>
                    {question.tags.map((tag) => (
                      <Chip key={tag} onRemove={() => handleRemoveTag(tag)}>
                        #{tag}
                      </Chip>
                    ))}
                  </div>
                )}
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
                    placeholder="Etiket..."
                    aria-label="Yeni etiket"
                  />
                  <Button variant="secondary" size="sm" onClick={handleAddTag}>
                    Ekle
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <Card className="qm-section-card">
            <VoiceNoteControl
              blobId={question.audioNoteId}
              onSaveAudio={handleSaveAudio}
              onDeleteAudio={handleDeleteAudio}
            />
          </Card>
        </div>
      )}

      {/* Expanded Section: Durum */}
      {openSection === 'stats' && (
        <Card className="qm-section-card qm-fade-in">
          <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <h3 className="qm-section-title">FSRS Durumu</h3>
              <InfoTip text="FSRS algoritması hatırlama olasılığını (R%) ve bir sonraki tekrar tarihini hesaplar." />
            </div>
            {question.mastery.lastUnderstanding && (
              <Badge tone="primary">
                {UNDERSTANDING_LABELS[question.mastery.lastUnderstanding]}
              </Badge>
            )}
          </div>

          <div className="qm-fsrs-grid">
            <div className="qm-fsrs-stat">
              <span>Durum</span>
              <strong>{SRS_STATE_LABELS[question.srs.state]}</strong>
            </div>
            <div className="qm-fsrs-stat">
              <span>Hatırlama</span>
              <strong className="tabular">%{retrievabilityPct}</strong>
            </div>
            <div className="qm-fsrs-stat">
              <span>Kararlılık</span>
              <strong className="tabular">{question.srs.stability.toFixed(1)} g</strong>
            </div>
            <div className="qm-fsrs-stat">
              <span>Tekrar / Takılma</span>
              <strong className="tabular">
                {question.srs.reps} / {question.stuckCount}
              </strong>
            </div>
            <div className="qm-fsrs-stat">
              <span>Hata</span>
              <strong className="tabular">{question.srs.lapses}</strong>
            </div>
            <div className="qm-fsrs-stat">
              <span>Tam Seri</span>
              <strong className="tabular">{question.mastery.tamStreak}</strong>
            </div>
          </div>
        </Card>
      )}

      {/* Expanded Section: Geçmiş */}
      {openSection === 'history' && (
        <Card className="qm-section-card qm-fade-in">
          <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
            <h3 className="qm-section-title">Hata Geçmişi</h3>
            <Button variant="secondary" size="sm" icon="plus" onClick={() => setLogErrOpen(true)}>
              Hata Ekle
            </Button>
          </div>

          {errorEntries.length === 0 && question.errorTypes.length === 0 ? (
            <p className="qm-vault-muted">Kayıt yok</p>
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
                Tekrarlar ({reviewLogs.length})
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
      )}

      {/* Overflow Actions Sheet ("⋯") */}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="İşlemler">
        <div className="qm-sheet-actions-list">
          <Button
            variant="secondary"
            icon="sparkles"
            onClick={() => {
              setMenuOpen(false);
              setSocraticOpen(true);
            }}
          >
            AI Rehber
          </Button>
          <Button
            variant="secondary"
            icon="bookmark"
            onClick={handleToggleBookmark}
          >
            {question.bookmarked === 1 ? 'Seçkiden Çıkar' : 'Kitap Seçkisi'}
          </Button>
          <Button
            variant="secondary"
            icon="star"
            onClick={handleToggleFavorite}
          >
            {question.favorite === 1 ? 'Favoriden Çıkar' : 'Favori'}
          </Button>
          <Button
            variant="secondary"
            icon="share"
            loading={sharingCard}
            onClick={() => void handleShareQuestionCard()}
            data-testid="share-question-card-btn"
          >
            PNG Paylaş
          </Button>
          <Button variant="secondary" icon="edit" onClick={openEditModal}>
            Düzenle
          </Button>
          <Button
            variant="ghost"
            icon="trash"
            style={{ color: 'var(--danger)' }}
            onClick={() => {
              setMenuOpen(false);
              setDeleteOpen(true);
            }}
          >
            Sil
          </Button>
        </div>
      </Sheet>

      {/* Edit Metadata Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Soruyu Düzenle"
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
            label="Niyet"
            value={editIntent}
            options={INTENT_LIST.map((i) => ({ value: i, label: INTENT_LABELS[i] }))}
            onChange={(v) => setEditIntent(v as Intent)}
          />
          <Select
            label="Deneme"
            value={editDenemeId}
            placeholder="Bağımsız"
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
              label="Kaynak"
              value={editSource}
              onChange={(e) => setEditSource(e.target.value)}
            />
          </div>
          <div>
            <div className="qm-field-label" style={{ marginBottom: 6 }}>
              Cevabın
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
              Zorluk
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
        title="Hata Ekle"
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
            label="Not"
            value={errDraftNote}
            onChange={(e) => setErrDraftNote(e.target.value)}
            placeholder="Kısa neden..."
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
        description="Bu soru kasadan kaldırılacak."
        confirmLabel="Sil"
        danger
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );

  return embedded ? content : <div className="qm-page qm-vault-page">{content}</div>;
}
