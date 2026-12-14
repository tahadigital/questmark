import { useMemo, useState } from 'react';
import {
  deleteBlobIfUnreferenced,
  putAudioBlob,
  putBlob,
  useBlobUrl,
} from '../../core/db/blobs';
import { Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import {
  ERROR_TYPE_LABELS,
  ERROR_TYPE_PRIMARY,
  UNDERSTANDING_LABELS,
} from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import type { ErrorType, Question, Settings, Understanding } from '../../core/types';
import { applyReviewOutcome, formatNextInterval, type DeckCard } from '../../scheduler';
import { Badge, Button, Chip, Icon, InfoTip, TextArea, VoiceNoteControl } from '../../ui';
import { CropEditor } from '../capture/CropEditor';

function SolutionImage({ blobId, dimPaper }: { blobId: string; dimPaper: boolean }) {
  const url = useBlobUrl(blobId);
  if (!url) return null;
  return (
    <div className={`qm-question-img-frame qm-sol-img-box ${dimPaper ? 'qm-dim-paper' : ''}`}>
      <img src={url} alt="Çözüm görseli" />
    </div>
  );
}

export interface Stage2SheetProps {
  card: DeckCard;
  outcome: 'solved' | 'stuck';
  hintLevel: 0 | 1 | 2 | 3;
  solvedAfterHint: boolean;
  solutionAssisted: boolean;
  durationMs: number;
  settings: Settings;
  dimPaper: boolean;
  initialErrorType: ErrorType | null;
  onSelectUnderstanding(understanding: Understanding, selectedErrorType: ErrorType | null): void;
  onOpenAiGuide(): void;
  onQuestionPatched(patch: Partial<Question>): void;
  onBackToFront(): void;
}

/**
 * Stage 2 Solution & Understanding Quality Reveal (§5.2, §5.5, §5.7):
 * - Reveals Kör Nokta badge ONLY here (after Stage 1).
 * - Smooth animated reveal, minimal labels, secondary tools collapsed cleanly.
 */
export function Stage2Sheet({
  card,
  outcome,
  hintLevel,
  solvedAfterHint,
  solutionAssisted,
  durationMs,
  settings,
  dimPaper,
  initialErrorType,
  onSelectUnderstanding,
  onOpenAiGuide,
  onQuestionPatched,
  onBackToFront,
}: Stage2SheetProps): JSX.Element {
  const { question } = card;
  const subject = subjectById(question.subjectId);

  const [selectedError, setSelectedError] = useState<ErrorType | null>(initialErrorType);
  const [errorsOpen, setErrorsOpen] = useState(Boolean(initialErrorType));
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(question.note);
  const [savingNote, setSavingNote] = useState(false);
  const [cropBlob, setCropBlob] = useState<Blob | null>(null);

  const hasSolutionContent =
    question.solutionImageIds.length > 0 ||
    question.note.trim().length > 0 ||
    question.aiNote.trim().length > 0 ||
    Boolean(question.goldenRule?.trim()) ||
    question.audioNoteId !== null ||
    question.correctAnswer !== null;

  const previews = useMemo(() => {
    const now = Date.now();
    const list: Understanding[] = ['tam', 'kismen', 'ezber'];
    const map = {} as Record<Understanding, { interval: string; guardrail: boolean }>;
    for (const u of list) {
      const sim = applyReviewOutcome(
        question,
        {
          sessionId: 'preview',
          outcome,
          understanding: u,
          hintLevel,
          solvedAfterHint,
          solutionAssisted,
          durationMs,
          isBlindSpot: card.isBlindSpot,
          errorType: selectedError,
        },
        settings,
        now,
      );
      map[u] = {
        interval: formatNextInterval(sim.nextSrs, now),
        guardrail: sim.decision.guardrailApplied,
      };
    }
    return map;
  }, [
    question,
    outcome,
    hintLevel,
    solvedAfterHint,
    solutionAssisted,
    durationMs,
    card.isBlindSpot,
    selectedError,
    settings,
  ]);

  const handleSaveNote = async () => {
    setSavingNote(true);
    try {
      await Questions.update(question.id, { note: noteDraft });
      onQuestionPatched({ note: noteDraft });
      setEditingNote(false);
      toast('Not kaydedildi', 'success');
    } finally {
      setSavingNote(false);
    }
  };

  const handlePickSolutionPhoto = async () => {
    const files = await platform.pickFiles({ accept: ['image/*'], multiple: false });
    if (files.length > 0) {
      setCropBlob(files[0]);
    }
  };

  const handleCropDone = async (res: { blob: Blob }) => {
    setCropBlob(null);
    const stored = await putBlob(res.blob, 'solution');
    const nextIds = [...question.solutionImageIds, stored.id];
    await Questions.update(question.id, { solutionImageIds: nextIds });
    onQuestionPatched({ solutionImageIds: nextIds });
    toast('Çözüm eklendi', 'success');
  };

  const handleSaveAudio = async (blob: Blob) => {
    const stored = await putAudioBlob(blob);
    const prevId = question.audioNoteId;
    await Questions.update(question.id, { audioNoteId: stored.id });
    if (prevId && prevId !== stored.id) {
      await deleteBlobIfUnreferenced(prevId);
    }
    onQuestionPatched({ audioNoteId: stored.id });
    toast('Ses kaydedildi', 'success');
  };

  const handleDeleteAudio = async () => {
    const prevId = question.audioNoteId;
    await Questions.update(question.id, { audioNoteId: null });
    if (prevId) {
      await deleteBlobIfUnreferenced(prevId);
    }
    onQuestionPatched({ audioNoteId: null });
    toast('Ses silindi', 'info');
  };

  const guardrailActive = hintLevel > 0 || solutionAssisted || outcome === 'stuck';

  return (
    <div className="qm-stage2-card qm-stage2-enter" data-testid="stage2-panel">
      {/* Header with Kör Nokta badge (ONLY shown here after Stage 1!) */}
      <div className="qm-stage2-head">
        <div className="qm-stage2-head-left">
          <span className="qm-stage2-kicker">ÇÖZÜM / NOT</span>
          {card.isBlindSpot && (
            <Badge tone="violet" data-testid="blindspot-stage2-badge">
              <Icon name="eye" size={12} />
              Kör Nokta Kontrolü
            </Badge>
          )}
          <Badge tone={outcome === 'solved' ? 'success' : 'danger'}>
            {outcome === 'solved' ? 'Çözdüm' : 'Takıldım'}
          </Badge>
        </div>

        <button
          type="button"
          className="qm-stage2-flip-back qm-press"
          onClick={onBackToFront}
          title="Soruya dön"
        >
          <Icon name="rotate-cw" size={14} />
          <span>Soru</span>
        </button>
      </div>

      {/* Inline CropEditor when adding a solution photo */}
      {cropBlob ? (
        <div className="qm-stage2-body">
          <CropEditor
            src={cropBlob}
            onDone={(r) => void handleCropDone(r)}
            onCancel={() => setCropBlob(null)}
          />
        </div>
      ) : (
        <div className="qm-stage2-body">
          {question.correctAnswer && (
            <div className="qm-stage2-answer-row">
              <span className="qm-stage2-answer-pill">
                <Icon name="check" size={15} />
                Cevap: <strong>{question.correctAnswer}</strong>
              </span>
              <span className="qm-stage2-subj-meta">
                {question.exam} · {subject?.short ?? question.subjectId}
              </span>
            </div>
          )}

          {question.solutionImageIds.length > 0 && (
            <div className="qm-stage2-sol-images">
              {question.solutionImageIds.map((bid) => (
                <SolutionImage key={bid} blobId={bid} dimPaper={dimPaper} />
              ))}
            </div>
          )}

          {editingNote ? (
            <div className="qm-stage2-note-editor">
              <TextArea
                label="Not"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Kilit adım…"
                autoFocus
              />
              <div className="qm-stage2-note-actions">
                <Button variant="primary" size="sm" loading={savingNote} onClick={() => void handleSaveNote()}>
                  Kaydet
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setEditingNote(false)}>
                  Vazgeç
                </Button>
              </div>
            </div>
          ) : (
            question.note.trim() && (
              <div className="qm-stage2-note-box">
                <div className="qm-stage2-note-head">
                  <strong>Not</strong>
                  <button
                    type="button"
                    className="qm-inline-link"
                    onClick={() => {
                      setNoteDraft(question.note);
                      setEditingNote(true);
                    }}
                  >
                    Düzenle
                  </button>
                </div>
                <p>{question.note}</p>
              </div>
            )
          )}

          {question.goldenRule?.trim() && (
            <div className="qm-stage2-golden-box">
              <div className="qm-stage2-golden-head">
                <Icon name="award" size={14} />
                <span>Altın Kural</span>
              </div>
              <p>{question.goldenRule.trim()}</p>
            </div>
          )}

          {question.aiNote.trim() && (
            <div className="qm-stage2-note-box ai">
              <div className="qm-stage2-note-head">
                <strong>Rehber Notu</strong>
              </div>
              <p style={{ whiteSpace: 'pre-line' }}>{question.aiNote}</p>
            </div>
          )}

          <VoiceNoteControl
            blobId={question.audioNoteId}
            onSaveAudio={handleSaveAudio}
            onDeleteAudio={handleDeleteAudio}
            compact
          />

          {!hasSolutionContent && (
            <div className="qm-stage2-empty-sol">
              <Button variant="secondary" size="sm" icon="sparkles" onClick={onOpenAiGuide}>
                AI Rehber
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="camera"
                onClick={() => void handlePickSolutionPhoto()}
              >
                Çözüm Ekle
              </Button>
            </div>
          )}

          {!editingNote && (
            <div className="qm-stage2-quick-tools">
              {hasSolutionContent && !question.note.trim() && (
                <Button variant="ghost" size="sm" icon="edit" onClick={() => setEditingNote(true)}>
                  Not
                </Button>
              )}
              {hasSolutionContent && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="camera"
                    onClick={() => void handlePickSolutionPhoto()}
                  >
                    Foto
                  </Button>
                  <Button variant="ghost" size="sm" icon="sparkles" onClick={onOpenAiGuide}>
                    AI
                  </Button>
                </>
              )}
              <Button
                variant="ghost"
                size="sm"
                icon="alert"
                onClick={() => setErrorsOpen((o) => !o)}
              >
                Hata{selectedError ? ' · 1' : ''}
              </Button>
            </div>
          )}

          {errorsOpen && (
            <div className="qm-stage2-errors qm-fade-in">
              <div className="qm-chip-group">
                {ERROR_TYPE_PRIMARY.map((et) => (
                  <Chip
                    key={et}
                    tone="danger"
                    selected={selectedError === et}
                    onClick={() => setSelectedError((cur) => (cur === et ? null : et))}
                  >
                    {ERROR_TYPE_LABELS[et]}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stage 2 Footer: 3 Crisp Understanding Buttons */}
      {!cropBlob && (
        <div className="qm-stage2-footer">
          <div className="qm-stage2-prompt-row">
            <strong>Kavrama</strong>
            {guardrailActive && (
              <InfoTip
                title="Koruma Aktif"
                text="İpucu veya takılma sonrası hızlı aralık atlama kapalı tutulur; kart daha erken tekrar gelir."
              />
            )}
          </div>

          <div className="qm-u-grid">
            <button
              type="button"
              className="qm-u-btn qm-press u-tam"
              data-testid="u-btn-tam"
              onClick={() => onSelectUnderstanding('tam', selectedError)}
            >
              <span className="qm-u-interval tabular">{previews.tam.interval}</span>
              <span className="qm-u-label">{UNDERSTANDING_LABELS.tam}</span>
            </button>

            <button
              type="button"
              className="qm-u-btn qm-press u-kismen"
              data-testid="u-btn-kismen"
              onClick={() => onSelectUnderstanding('kismen', selectedError)}
            >
              <span className="qm-u-interval tabular">{previews.kismen.interval}</span>
              <span className="qm-u-label">{UNDERSTANDING_LABELS.kismen}</span>
            </button>

            <button
              type="button"
              className="qm-u-btn qm-press u-ezber"
              data-testid="u-btn-ezber"
              onClick={() => onSelectUnderstanding('ezber', selectedError)}
            >
              <span className="qm-u-interval tabular">{previews.ezber.interval}</span>
              <span className="qm-u-label">{UNDERSTANDING_LABELS.ezber}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
