import { useState, type CSSProperties } from 'react';
import { useBlobUrl } from '../../core/db/blobs';
import { INTENT_LABELS, INTENT_TONES, PRIORITY_LABELS } from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import type { Choice, SwipeDir } from '../../core/types';
import type { DeckCard } from '../../scheduler';
import { Badge, Icon } from '../../ui';
import { AnswerStrip } from './AnswerStrip';
import { Scratchpad } from './Scratchpad';

export interface SwipeCardProps {
  card: DeckCard;
  nextCards: DeckCard[];
  denemeName?: string;
  dimPaper: boolean;
  zoomMode: boolean;
  scratchpadOpen: boolean;
  answerPick: { choice: Choice; correct: boolean } | null;
  swipe: {
    cardRef: React.MutableRefObject<HTMLDivElement | null>;
    style: CSSProperties;
    activeDir: SwipeDir | null;
    progress: number;
    bind: Record<string, unknown>;
  };
  onToggleZoom(): void;
  onCloseScratchpad(): void;
  onSolutionSaved(blobId: string): void;
  onAnswerPick(choice: Choice, correct: boolean): void;
  onPromptLeft(): void;
  onPromptRight(): void;
}

const STAMP_META: Record<SwipeDir, { label: string; cls: string }> = {
  right: { label: 'ÇÖZDÜM', cls: 'stamp-right' },
  left: { label: 'TAKILDIM', cls: 'stamp-left' },
  up: { label: 'KİTABA', cls: 'stamp-up' },
  down: { label: 'PAS', cls: 'stamp-down' },
};

/**
 * Stage 1 swipeable question card with peeking stack beneath.
 * IMPORTANT (§5.7): Kör Nokta badge is deliberately NOT shown on Stage 1 so it never biases recall!
 */
export function SwipeCard({
  card,
  nextCards,
  denemeName,
  dimPaper,
  zoomMode,
  scratchpadOpen,
  answerPick,
  swipe,
  onToggleZoom,
  onCloseScratchpad,
  onSolutionSaved,
  onAnswerPick,
  onPromptLeft,
  onPromptRight,
}: SwipeCardProps): JSX.Element {
  const { question } = card;
  const [imgIdx, setImgIdx] = useState(0);
  const safeImgIdx = Math.min(imgIdx, Math.max(0, question.imageIds.length - 1));
  const activeBlobId = question.imageIds[safeImgIdx] ?? null;
  const imgUrl = useBlobUrl(activeBlobId);

  const subject = subjectById(question.subjectId);
  const topic = topicById(question.topicId);

  const stampOpacity = swipe.activeDir ? Math.max(0, Math.min(1, swipe.progress)) : 0;

  return (
    <div className="qm-card-stack">
      {/* Peeking stack cards behind (up to 2) */}
      {nextCards
        .slice(0, 2)
        .reverse()
        .map((peek, revIdx, arr) => {
          const depth = arr.length - revIdx; // 1 = directly beneath, 2 = further beneath
          return (
            <div
              key={`${peek.question.id}-peek-${depth}`}
              className={`qm-swipe-card qm-swipe-card-peek depth-${depth}`}
              aria-hidden="true"
            />
          );
        })}

      {/* Active draggable front card */}
      <div
        ref={swipe.cardRef}
        className={`qm-swipe-card qm-swipe-card-active ${zoomMode ? 'zoomed' : ''}`}
        style={swipe.style}
        data-testid="active-swipe-card"
        {...swipe.bind}
      >
        {/* Directional overlay stamp */}
        {swipe.activeDir && stampOpacity > 0.08 && (
          <div
            className={`qm-swipe-stamp ${STAMP_META[swipe.activeDir].cls}`}
            style={{ opacity: stampOpacity }}
            aria-hidden="true"
          >
            {STAMP_META[swipe.activeDir].label}
          </div>
        )}

        {/* Meta strip (NO Kör Nokta badge here — only revealed in Stage 2!) */}
        <div className="qm-card-meta-bar">
          <div className="qm-card-meta-chips">
            <Badge
              style={
                subject
                  ? {
                      backgroundColor: `${subject.color}1c`,
                      color: subject.color,
                    }
                  : undefined
              }
            >
              {question.exam} · {subject?.short ?? question.subjectId}
            </Badge>
            {topic && (
              <Badge tone="neutral" className="qm-topic-chip">
                {topic.name}
              </Badge>
            )}
            <Badge tone={INTENT_TONES[question.intent]}>{INTENT_LABELS[question.intent]}</Badge>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {question.bookmarked === 1 && (
              <span className="qm-card-flag-icon" title="Kitap seçkisinde">
                <Icon name="bookmark" size={14} />
              </span>
            )}
            {card.priority === 'acil' && (
              <Badge tone="danger">{PRIORITY_LABELS.acil}</Badge>
            )}
          </div>
        </div>

        {/* Question Image Stage */}
        <div
          className={`qm-card-image-stage qm-question-img-frame ${dimPaper ? 'qm-dim-paper' : ''} ${zoomMode ? 'zoom-active' : ''}`}
          onDoubleClick={(e) => {
            if (scratchpadOpen) return;
            e.stopPropagation();
            onToggleZoom();
          }}
        >
          {imgUrl ? (
            <img
              src={imgUrl}
              alt={`${question.exam} ${subject?.name ?? ''} sorusu`}
              draggable={false}
              className="qm-card-question-img"
            />
          ) : (
            <div className="qm-card-img-placeholder">
              <Icon name="image" size={32} />
              <span>Soru görseli yükleniyor…</span>
            </div>
          )}

          {/* Multi-image pager */}
          {question.imageIds.length > 1 && !scratchpadOpen && (
            <div className="qm-img-pager" data-no-swipe="true">
              {question.imageIds.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  className={`qm-img-pager-dot ${i === safeImgIdx ? 'active' : ''}`}
                  aria-label={`Görsel ${i + 1}`}
                  onClick={() => setImgIdx(i)}
                />
              ))}
            </div>
          )}

          {/* Scratchpad Canvas Overlay */}
          {scratchpadOpen && (
            <Scratchpad
              question={question}
              imageUrl={imgUrl}
              onClose={onCloseScratchpad}
              onSolutionSaved={onSolutionSaved}
            />
          )}
        </div>

        {/* Source / Deneme Footer */}
        {(denemeName || question.source || question.questionNo != null) && (
          <div className="qm-card-source-row">
            <span>
              {denemeName
                ? `Deneme: ${denemeName}`
                : question.source
                  ? question.source
                  : 'Soru'}
              {question.questionNo != null ? ` · Soru ${question.questionNo}` : ''}
            </span>
            {zoomMode && (
              <button
                type="button"
                className="qm-zoom-exit-btn"
                data-no-swipe="true"
                onClick={onToggleZoom}
              >
                Yakınlaştırmayı Kapat (Z)
              </button>
            )}
          </div>
        )}

        {/* Interactive A–E Answer Strip (only when correctAnswer is known) */}
        {question.correctAnswer && !scratchpadOpen && (
          <AnswerStrip
            correctAnswer={question.correctAnswer}
            picked={answerPick}
            onPick={onAnswerPick}
            onPromptLeft={onPromptLeft}
            onPromptRight={onPromptRight}
          />
        )}
      </div>
    </div>
  );
}
