import { useEffect, useRef, useState } from 'react';
import {
  ERROR_TYPE_COLORS,
  ERROR_TYPE_LABELS,
  INTENT_LABELS,
  INTENT_TONES,
  UNDERSTANDING_LABELS,
} from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import { formatRelativeDays } from '../../core/time';
import type { Question } from '../../core/types';
import { Badge, Button, Icon, QuestionThumb } from '../../ui';
import { isBlindSpotEligible, isLeechQuestion } from './analytics';

export interface QuestionListProps {
  questions: Question[];
  denemeNames: Map<string, string>;
  now: number;
  selectedIds: Set<string>;
  selectMode: boolean;
  activeId: string | null;
  onOpen: (q: Question, shiftKey: boolean) => void;
  onToggleSelect: (id: string, shiftKey: boolean) => void;
}

const PAGE_STEP = 60;

export function QuestionList({
  questions,
  denemeNames,
  now,
  selectedIds,
  selectMode,
  activeId,
  onOpen,
  onToggleSelect,
}: QuestionListProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [questions.length]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= questions.length || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(questions.length, prev + PAGE_STEP));
        }
      },
      { rootMargin: '240px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, questions.length]);

  const slice = questions.slice(0, visibleCount);

  return (
    <>
      <div className="qm-qlist">
        {slice.map((q) => {
          const subj = subjectById(q.subjectId);
          const topic = topicById(q.topicId);
          const denemeName = q.denemeId ? denemeNames.get(q.denemeId) : null;
          const isSelected = selectedIds.has(q.id);
          const isActive = activeId === q.id;
          const leech = isLeechQuestion(q);
          const blindSpot = isBlindSpotEligible(q, now);
          const u = q.mastery.lastUnderstanding;

          return (
            <div
              key={q.id}
              role="button"
              tabIndex={0}
              className={`qm-qrow ${isActive ? 'active' : ''} ${isSelected ? 'selected' : ''}`}
              onClick={(e) => {
                if (selectMode || e.shiftKey) {
                  onToggleSelect(q.id, e.shiftKey);
                } else {
                  onOpen(q, false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (selectMode) onToggleSelect(q.id, e.shiftKey);
                  else onOpen(q, false);
                }
              }}
            >
              {(selectMode || isSelected) && (
                <button
                  type="button"
                  aria-label={isSelected ? 'Seçimi kaldır' : 'Soruyu seç'}
                  className={`qm-qcard-check ${isSelected ? 'checked' : ''}`}
                  style={{ position: 'static', flexShrink: 0 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSelect(q.id, e.shiftKey);
                  }}
                >
                  {isSelected && <Icon name="check" size={14} />}
                </button>
              )}

              <QuestionThumb question={q} size="sm" />

              <div className="qm-qrow-main">
                <div className="qm-qrow-top">
                  <Badge tone="neutral">
                    {q.exam} · {subj?.short ?? q.subjectId}
                  </Badge>
                  <Badge tone={INTENT_TONES[q.intent]}>{INTENT_LABELS[q.intent]}</Badge>
                  {leech && <Badge tone="danger">Kronik Hata</Badge>}
                  {blindSpot && <Badge tone="violet">Kör Nokta</Badge>}
                </div>
                <div className="qm-qrow-title">{topic?.name ?? 'Konu belirtilmedi'}</div>
                <div className="qm-qrow-sub">
                  {[
                    denemeName ? `${denemeName}${q.questionNo != null ? ` S.${q.questionNo}` : ''}` : q.source,
                    q.note.trim(),
                  ]
                    .filter(Boolean)
                    .join(' — ') || formatRelativeDays(q.createdAt, now)}
                </div>
              </div>

              <div className="qm-qrow-right">
                {u ? (
                  <Badge tone={u === 'tam' ? 'success' : u === 'kismen' ? 'warning' : 'violet'}>
                    {UNDERSTANDING_LABELS[u].split(' ')[0]}
                  </Badge>
                ) : (
                  <Badge tone="neutral">Yeni</Badge>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {q.bookmarked === 1 && <Icon name="bookmark" size={14} style={{ color: 'var(--info)' }} />}
                  {q.errorTypes.slice(0, 2).map((et) => (
                    <span
                      key={et}
                      className="qm-legend-dot"
                      style={{ backgroundColor: ERROR_TYPE_COLORS[et] }}
                      title={ERROR_TYPE_LABELS[et]}
                    />
                  ))}
                  <span style={{ fontSize: 11, color: 'var(--text-3)' }} className="tabular">
                    {formatRelativeDays(q.srs.due, now)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {visibleCount < questions.length && (
        <div ref={sentinelRef} className="qm-load-more-wrap">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setVisibleCount((c) => Math.min(questions.length, c + PAGE_STEP))}
          >
            Daha fazla göster ({questions.length - visibleCount} kaldı)
          </Button>
        </div>
      )}
    </>
  );
}
