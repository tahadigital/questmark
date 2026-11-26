import { useEffect, useRef, useState } from 'react';
import {
  ERROR_TYPE_COLORS,
  ERROR_TYPE_LABELS,
  UNDERSTANDING_LABELS,
} from '../../core/taxonomy/labels';
import { topicById } from '../../core/taxonomy/topics';
import { formatRelativeDays } from '../../core/time';
import type { Question } from '../../core/types';
import { Badge, Button, Icon, QuestionThumb } from '../../ui';
import { isBlindSpotEligible, isLeechQuestion } from './analytics';

export interface QuestionGridProps {
  questions: Question[];
  denemeNames: Map<string, string>;
  now: number;
  selectedIds: Set<string>;
  selectMode: boolean;
  activeId: string | null;
  compactCols?: boolean;
  onOpen: (q: Question, shiftKey: boolean) => void;
  onToggleSelect: (id: string, shiftKey: boolean) => void;
}

const PAGE_STEP = 48;

export function QuestionGrid({
  questions,
  denemeNames,
  now,
  selectedIds,
  selectMode,
  activeId,
  compactCols = false,
  onOpen,
  onToggleSelect,
}: QuestionGridProps) {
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
      <div className={`qm-qgrid ${compactCols ? 'compact-cols' : ''}`}>
        {slice.map((q) => {
          const topic = topicById(q.topicId);
          const denemeName = q.denemeId ? denemeNames.get(q.denemeId) : null;
          const isSelected = selectedIds.has(q.id);
          const isActive = activeId === q.id;
          const leech = isLeechQuestion(q);
          const blindSpot = isBlindSpotEligible(q, now);
          const isDue = q.srs.due <= now;
          const u = q.mastery.lastUnderstanding;

          return (
            <div
              key={q.id}
              role="button"
              tabIndex={0}
              className={`qm-qcard ${isActive ? 'active' : ''} ${isSelected ? 'selected' : ''}`}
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
              <div className="qm-qcard-thumb-wrap">
                <QuestionThumb question={q} size="md" />
                {(selectMode || isSelected) && (
                  <button
                    type="button"
                    aria-label={isSelected ? 'Seçimi kaldır' : 'Soruyu seç'}
                    className={`qm-qcard-check ${isSelected ? 'checked' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(q.id, e.shiftKey);
                    }}
                  >
                    {isSelected && <Icon name="check" size={14} />}
                  </button>
                )}
              </div>

              <div className="qm-qcard-body">
                <div className="qm-qcard-topic">
                  {topic?.name ?? 'Konu belirtilmedi'}
                </div>
                <div className="qm-qcard-source">
                  {denemeName
                    ? `${denemeName}${q.questionNo != null ? ` · S.${q.questionNo}` : ''}`
                    : q.source || formatRelativeDays(q.createdAt, now)}
                </div>

                <div className="qm-qcard-badges">
                  {leech && <Badge tone="danger">Kronik Hata</Badge>}
                  {blindSpot && <Badge tone="violet">Kör Nokta</Badge>}
                  {u && (
                    <Badge tone={u === 'tam' ? 'success' : u === 'kismen' ? 'warning' : 'violet'}>
                      {UNDERSTANDING_LABELS[u].split(' ')[0]}
                    </Badge>
                  )}
                  {q.bookmarked === 1 && (
                    <Badge tone="info">
                      <Icon name="bookmark" size={11} />
                      Kitap
                    </Badge>
                  )}
                  {isDue && !blindSpot && <Badge tone="warning">Vadesi geldi</Badge>}
                  {q.errorTypes.slice(0, 1).map((et) => (
                    <span
                      key={et}
                      className="qm-err-pill"
                      style={{
                        borderColor: ERROR_TYPE_COLORS[et],
                        color: ERROR_TYPE_COLORS[et],
                      }}
                    >
                      {ERROR_TYPE_LABELS[et].split(' ')[0]}
                    </span>
                  ))}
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
