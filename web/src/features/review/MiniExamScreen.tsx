import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { navigate } from '../../app/router';
import { useBlobUrl } from '../../core/db/blobs';
import { db } from '../../core/db/db';
import { encodeDeckOptions } from '../../core/db/query';
import { MiniExams, Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { recordXpEvent } from '../../core/quests';
import { playSound, triggerHaptic } from '../../core/sound';
import { recordStreakActivity } from '../../core/streak';
import { CHOICE_LIST } from '../../core/taxonomy/labels';
import { SUBJECTS, subjectById, subjectsByExam } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import { formatTrDate } from '../../core/time';
import type {
  AnswerChoice,
  DeckOptions,
  MiniExamRecord,
  MiniExamType,
  Question,
} from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfettiBurst,
  ConfirmDialog,
  EmptyState,
  FocusExit,
  Icon,
  IconButton,
  InfoTip,
  QuestMascot,
  QuestionThumb,
  SegmentedControl,
  Sheet,
  Switch,
} from '../../ui';
import {
  buildMiniExamTitle,
  defaultTimeLimitSec,
  formatExamClock,
  formatExamDurationTr,
  MINI_EXAM_SECONDS_PER_QUESTION,
  MINI_EXAM_TYPE_LABELS,
  type MiniExamScoreResult,
  scoreMiniExam,
  selectMiniExamQuestions,
} from './miniExam';
import { setPendingReviewQuestionIds } from './pendingReviewIds';
import './review.css';

export interface MiniExamScreenProps {
  initialExam?: MiniExamType;
  initialCount?: number;
  preselectedIds?: string[];
}

type MiniExamStage = 'setup' | 'active' | 'results';
type TimerMode = 'osym' | 'untimed';
type AnswerReviewFilter = 'all' | 'wrong' | 'blank' | 'correct';

const COUNT_PRESETS = [5, 10, 15, 20] as const;

const EXAM_OPTIONS: { value: MiniExamType; label: string }[] = [
  { value: 'TYT', label: 'TYT' },
  { value: 'AYT', label: 'AYT' },
  { value: 'YDT', label: 'YDT' },
  { value: 'MIXED', label: 'Karma' },
];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function ActiveQuestionImage({
  question,
  dimPaper,
  zoomed,
  onToggleZoom,
}: {
  question: Question;
  dimPaper: boolean;
  zoomed: boolean;
  onToggleZoom(): void;
}) {
  const [imgIdx, setImgIdx] = useState(0);

  useEffect(() => {
    setImgIdx(0);
  }, [question.id]);

  const safeIdx = Math.min(imgIdx, Math.max(0, question.imageIds.length - 1));
  const blobId = question.imageIds[safeIdx] ?? null;
  const url = useBlobUrl(blobId);
  const subject = subjectById(question.subjectId);

  return (
    <div
      className={`qm-miniexam-img-stage qm-question-img-frame ${dimPaper ? 'qm-dim-paper' : ''} ${zoomed ? 'zoom-active' : ''}`}
      onDoubleClick={onToggleZoom}
    >
      {url ? (
        <img
          src={url}
          alt={`${question.exam} ${subject?.name ?? ''} sorusu`}
          draggable={false}
          className="qm-miniexam-question-img"
        />
      ) : (
        <div className="qm-card-img-placeholder">
          <Icon name="image" size={32} />
          <span>Yükleniyor…</span>
        </div>
      )}

      {question.imageIds.length > 1 && (
        <div className="qm-img-pager">
          {question.imageIds.map((id, idx) => (
            <button
              key={id}
              type="button"
              className={`qm-img-pager-dot ${idx === safeIdx ? 'active' : ''}`}
              aria-label={`Görsel ${idx + 1}`}
              onClick={(e) => {
                e.stopPropagation();
                setImgIdx(idx);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function launchWrongQuestionsReview(wrongIds: string[], fallbackQuestions?: Question[]): void {
  if (wrongIds.length === 0) return;
  const uniqueIds = Array.from(new Set(wrongIds));
  setPendingReviewQuestionIds(uniqueIds);

  const wrongSet = new Set(uniqueIds);
  const matched = (fallbackQuestions ?? []).filter((q) => wrongSet.has(q.id));
  const subjectIds = Array.from(new Set(matched.map((q) => q.subjectId)));

  const opts: DeckOptions = {
    mode: 'cram',
    filter: subjectIds.length > 0 ? { subjectIds } : {},
    limit: uniqueIds.length,
    shuffle: false,
    blindSpotInjection: false,
    timer: 'stopwatch',
  };
  const encoded = encodeDeckOptions(opts);
  const idsParam = encodeURIComponent(uniqueIds.join(','));
  navigate(`#/review/session?o=${encoded}&ids=${idsParam}`);
}

export function MiniExamScreen({
  initialExam,
  initialCount,
  preselectedIds,
}: MiniExamScreenProps): JSX.Element {
  const allQuestions =
    useLiveQuery(
      async () =>
        (await db.questions.toArray()).filter((q) => q.deletedAt === null && q.archived === 0),
      [],
      [],
    ) ?? [];

  const recentExams = useLiveQuery(() => MiniExams.listRecent(10), [], []) ?? [];

  // Stage & Setup State
  const [stage, setStage] = useState<MiniExamStage>('setup');
  const [examType, setExamType] = useState<MiniExamType>(initialExam ?? 'TYT');
  const [questionCount, setQuestionCount] = useState<number>(
    initialCount && initialCount > 0 ? Math.min(50, Math.round(initialCount)) : 10,
  );
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [subjectsExpanded, setSubjectsExpanded] = useState<boolean>(false);
  const [timerMode, setTimerMode] = useState<TimerMode>('osym');
  const [onlyWithAnswerKey, setOnlyWithAnswerKey] = useState<boolean>(true);
  const [usePreselected, setUsePreselected] = useState<boolean>(
    Boolean(preselectedIds && preselectedIds.length > 0),
  );

  // Sync URL props if route params change while in setup
  useEffect(() => {
    if (stage !== 'setup') return;
    if (initialExam) {
      setExamType(initialExam);
      setSelectedSubjectIds([]);
    }
    if (initialCount && initialCount > 0) {
      setQuestionCount(Math.min(50, Math.round(initialCount)));
    }
    if (preselectedIds && preselectedIds.length > 0) {
      setUsePreselected(true);
    }
  }, [initialExam, initialCount, preselectedIds, stage]);

  // Active Exam State
  const [examQuestions, setExamQuestions] = useState<Question[]>([]);
  const [examTitle, setExamTitle] = useState<string>('');
  const [activeExamType, setActiveExamType] = useState<MiniExamType>('TYT');
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [choices, setChoices] = useState<Record<string, AnswerChoice | null>>({});
  const [timeLimitSec, setTimeLimitSec] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [dimPaper, setDimPaper] = useState<boolean>(false);
  const [zoomed, setZoomed] = useState<boolean>(false);
  const [toolsOpen, setToolsOpen] = useState<boolean>(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState<boolean>(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Results State
  const [scoreResult, setScoreResult] = useState<MiniExamScoreResult | null>(null);
  const [savedRecord, setSavedRecord] = useState<MiniExamRecord | null>(null);
  const [reviewFilter, setReviewFilter] = useState<AnswerReviewFilter>('all');

  const startedAtRef = useRef<number>(0);
  const submittedRef = useRef<boolean>(false);

  const preselectedQuestions = useMemo(() => {
    if (!usePreselected || !preselectedIds || preselectedIds.length === 0) return [];
    const byId = new Map(allQuestions.map((q) => [q.id, q]));
    return preselectedIds
      .map((id) => byId.get(id))
      .filter((q): q is Question => Boolean(q));
  }, [allQuestions, preselectedIds, usePreselected]);

  const subjectCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of allQuestions) {
      if (examType !== 'MIXED' && q.exam !== examType) continue;
      if (onlyWithAnswerKey && q.correctAnswer === null) continue;
      counts.set(q.subjectId, (counts.get(q.subjectId) ?? 0) + 1);
    }
    return counts;
  }, [allQuestions, examType, onlyWithAnswerKey]);

  const availableSubjects = useMemo(() => {
    const list = examType === 'MIXED' ? SUBJECTS : subjectsByExam(examType);
    return list.filter((s) => (subjectCounts.get(s.id) ?? 0) > 0);
  }, [examType, subjectCounts]);

  const matchingWithKey = useMemo(
    () =>
      selectMiniExamQuestions(allQuestions, {
        examType,
        count: Math.max(allQuestions.length, 1),
        subjectIds: selectedSubjectIds,
        onlyWithAnswerKey: true,
        prioritizeWeak: true,
      }),
    [allQuestions, examType, selectedSubjectIds],
  );

  const matchingAll = useMemo(
    () =>
      selectMiniExamQuestions(allQuestions, {
        examType,
        count: Math.max(allQuestions.length, 1),
        subjectIds: selectedSubjectIds,
        onlyWithAnswerKey: false,
        prioritizeWeak: true,
      }),
    [allQuestions, examType, selectedSubjectIds],
  );

  const effectivePool = useMemo(() => {
    if (preselectedQuestions.length > 0) return preselectedQuestions;
    return onlyWithAnswerKey ? matchingWithKey : matchingAll;
  }, [preselectedQuestions, onlyWithAnswerKey, matchingWithKey, matchingAll]);

  const effectiveQuestionCount = useMemo(() => {
    if (preselectedQuestions.length > 0) return preselectedQuestions.length;
    return Math.min(questionCount, effectivePool.length);
  }, [preselectedQuestions.length, questionCount, effectivePool.length]);

  const plannedExamType: MiniExamType = useMemo(() => {
    if (preselectedQuestions.length > 0) {
      const exams = new Set(preselectedQuestions.map((q) => q.exam));
      if (exams.size === 1) return preselectedQuestions[0].exam;
      return 'MIXED';
    }
    return examType;
  }, [preselectedQuestions, examType]);

  const plannedTimeSec = useMemo(
    () => (timerMode === 'osym' ? defaultTimeLimitSec(plannedExamType, effectiveQuestionCount) : 0),
    [timerMode, plannedExamType, effectiveQuestionCount],
  );

  const countChoices = useMemo(() => {
    const set = new Set<number>(COUNT_PRESETS);
    if (initialCount && initialCount > 0 && initialCount <= 50) {
      set.add(Math.round(initialCount));
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [initialCount]);

  const toggleSubject = (subjectId: string) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(subjectId) ? prev.filter((id) => id !== subjectId) : [...prev, subjectId],
    );
  };

  const handleStartExam = () => {
    const picked =
      preselectedQuestions.length > 0
        ? preselectedQuestions
        : selectMiniExamQuestions(allQuestions, {
            examType,
            count: questionCount,
            subjectIds: selectedSubjectIds,
            onlyWithAnswerKey,
            prioritizeWeak: true,
          });

    if (picked.length === 0) {
      toast('Uygun soru yok.', 'error');
      return;
    }

    const resolvedExamType = plannedExamType;
    const limitSec = timerMode === 'osym' ? defaultTimeLimitSec(resolvedExamType, picked.length) : 0;
    const initialChoices: Record<string, AnswerChoice | null> = {};
    for (const q of picked) {
      initialChoices[q.id] = null;
    }

    submittedRef.current = false;
    startedAtRef.current = Date.now();
    setExamQuestions(picked);
    setActiveExamType(resolvedExamType);
    setExamTitle(
      preselectedQuestions.length > 0
        ? `Seçili Sorular (${picked.length})`
        : buildMiniExamTitle(resolvedExamType, picked.length, selectedSubjectIds),
    );
    setChoices(initialChoices);
    setCurrentIndex(0);
    setTimeLimitSec(limitSec);
    setElapsedSec(0);
    setZoomed(false);
    setToolsOpen(false);
    setFinishConfirmOpen(false);
    setExitConfirmOpen(false);
    setScoreResult(null);
    setSavedRecord(null);
    setReviewFilter('all');
    setStage('active');
    platform.haptic('light');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const finalizeExam = useCallback(
    async (autoSubmitted = false) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      setFinishConfirmOpen(false);

      try {
        const rawElapsed = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const finalElapsed =
          timeLimitSec > 0 ? Math.min(timeLimitSec, rawElapsed) : rawElapsed;

        const score = scoreMiniExam(examQuestions, choices);

        const created = await MiniExams.create({
          title: examTitle || buildMiniExamTitle(activeExamType, examQuestions.length),
          examType: activeExamType,
          questionIds: examQuestions.map((q) => q.id),
          choices,
          timeLimitSec,
          elapsedSec: finalElapsed,
          correctCount: score.correctCount,
          wrongCount: score.wrongCount,
          blankCount: score.blankCount,
          net: score.net,
          wrongQuestionIds: score.wrongQuestionIds,
        });

        for (const wrongId of score.wrongQuestionIds) {
          const fresh = await Questions.get(wrongId);
          if (fresh && fresh.deletedAt === null) {
            await Questions.update(wrongId, { stuckCount: fresh.stuckCount + 1 });
          }
        }

        setElapsedSec(finalElapsed);
        setScoreResult(score);
        setSavedRecord(created);
        setStage('results');
        platform.haptic('success');
        playSound('celebrate');
        triggerHaptic('success');
        void recordXpEvent('review_done', Math.max(10, score.correctCount * 5));
        void recordStreakActivity('mini_exam');

        if (autoSubmitted) {
          toast('Süre doldu', 'info');
        } else {
          toast(`Kaydedildi: ${score.net.toFixed(2)} net`, 'success');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        console.error('[MiniExamScreen] finalize failed:', err);
        submittedRef.current = false;
        toast('Sonuç kaydedilemedi', 'error');
      } finally {
        setSubmitting(false);
      }
    },
    [activeExamType, choices, examQuestions, examTitle, timeLimitSec],
  );

  useEffect(() => {
    if (stage !== 'active') return;
    const id = window.setInterval(() => {
      const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
      if (timeLimitSec > 0 && secs >= timeLimitSec) {
        setElapsedSec(timeLimitSec);
        window.clearInterval(id);
        void finalizeExam(true);
      } else {
        setElapsedSec(secs);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [stage, timeLimitSec, finalizeExam]);

  const activeQuestion = examQuestions[currentIndex] ?? null;

  const answeredCount = useMemo(
    () => examQuestions.reduce((acc, q) => acc + (choices[q.id] ? 1 : 0), 0),
    [examQuestions, choices],
  );
  const unansweredCount = Math.max(0, examQuestions.length - answeredCount);

  const toggleChoice = useCallback(
    (choice: AnswerChoice) => {
      if (!activeQuestion) return;
      setChoices((prev) => ({
        ...prev,
        [activeQuestion.id]: prev[activeQuestion.id] === choice ? null : choice,
      }));
      playSound('tap');
      triggerHaptic('light');
      platform.haptic('light');
    },
    [activeQuestion],
  );

  const clearCurrentChoice = useCallback(() => {
    if (!activeQuestion) return;
    setChoices((prev) => ({ ...prev, [activeQuestion.id]: null }));
  }, [activeQuestion]);

  const handleRequestFinish = useCallback(() => {
    if (submitting) return;
    if (unansweredCount > 0) {
      setFinishConfirmOpen(true);
    } else {
      void finalizeExam(false);
    }
  }, [finalizeExam, submitting, unansweredCount]);

  // Keyboard shortcuts during Active Exam
  useEffect(() => {
    if (stage !== 'active' || finishConfirmOpen || exitConfirmOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableElement(e.target)) return;
      const key = e.key;
      const lower = key.toLowerCase();

      if (key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentIndex((i) => Math.max(0, i - 1));
        setZoomed(false);
        return;
      }
      if (key === 'ArrowRight') {
        e.preventDefault();
        setCurrentIndex((i) => Math.min(examQuestions.length - 1, i + 1));
        setZoomed(false);
        return;
      }
      if (lower === 'z') {
        e.preventDefault();
        setZoomed((z) => !z);
        return;
      }
      if (key === 'Backspace' || key === '0') {
        e.preventDefault();
        clearCurrentChoice();
        return;
      }

      const numIdx = ['1', '2', '3', '4', '5'].indexOf(key);
      if (numIdx >= 0) {
        e.preventDefault();
        toggleChoice(CHOICE_LIST[numIdx]);
        return;
      }
      const letterIdx = ['a', 'b', 'c', 'd', 'e'].indexOf(lower);
      if (letterIdx >= 0) {
        e.preventDefault();
        toggleChoice(CHOICE_LIST[letterIdx]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    stage,
    finishConfirmOpen,
    exitConfirmOpen,
    examQuestions.length,
    toggleChoice,
    clearCurrentChoice,
  ]);

  const handleDeleteHistory = async (record: MiniExamRecord) => {
    await MiniExams.softDelete(record.id);
    toast('Silindi', 'info');
  };

  // =========================================================================
  // STAGE 2: ACTIVE EXAM (PURE FOCUS MODE)
  // =========================================================================
  if (stage === 'active' && activeQuestion) {
    const remainingSec = timeLimitSec > 0 ? Math.max(0, timeLimitSec - elapsedSec) : 0;
    const isWarningTime =
      timeLimitSec > 0 && remainingSec > 0 && remainingSec / timeLimitSec < 0.2;
    const currentChoice = choices[activeQuestion.id] ?? null;
    const subj = subjectById(activeQuestion.subjectId);
    const topic = topicById(activeQuestion.topicId);
    const isLast = currentIndex >= examQuestions.length - 1;

    return (
      <div className="qm-miniexam-focus-shell" data-testid="mini-exam-active">
        {/* Minimal Focus Topbar */}
        <header className="qm-miniexam-topbar">
          <div className="qm-miniexam-topbar-left">
            <FocusExit onExit={() => setExitConfirmOpen(true)} />
            <span className="qm-miniexam-counter tabular">
              {currentIndex + 1}/{examQuestions.length}
            </span>
          </div>

          <div className="qm-miniexam-topbar-right">
            <div
              className={`qm-miniexam-clock tabular ${isWarningTime ? 'is-warning' : ''} ${timeLimitSec === 0 ? 'is-untimed' : ''}`}
              role="timer"
              aria-live="off"
              data-testid="mini-exam-timer"
            >
              <Icon name="clock" size={14} />
              <span>
                {timeLimitSec > 0
                  ? formatExamClock(remainingSec)
                  : formatExamClock(elapsedSec)}
              </span>
            </div>

            <IconButton
              icon="layers"
              label="Araçlar"
              surface={toolsOpen || zoomed || dimPaper}
              onClick={() => setToolsOpen(true)}
            />

            <Button
              variant="primary"
              size="sm"
              loading={submitting}
              onClick={handleRequestFinish}
              data-testid="mini-exam-finish-btn"
            >
              Bitir
            </Button>
          </div>
        </header>

        {/* Compact Palette Strip */}
        <nav
          className="qm-miniexam-palette"
          aria-label="Soru paleti"
          data-testid="mini-exam-palette"
        >
          {examQuestions.map((q, idx) => {
            const chosen = choices[q.id] ?? null;
            const isCurrent = idx === currentIndex;
            return (
              <button
                key={q.id}
                type="button"
                className={`qm-palette-dot qm-press tabular ${isCurrent ? 'is-current' : ''} ${chosen ? 'is-answered' : 'is-blank'}`}
                aria-label={`Soru ${idx + 1}${chosen ? `, ${chosen}` : ''}`}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => {
                  setCurrentIndex(idx);
                  setZoomed(false);
                }}
              >
                <span className="qm-palette-num">{idx + 1}</span>
                {chosen && <span className="qm-palette-choice">{chosen}</span>}
              </button>
            );
          })}
        </nav>

        {/* Active Question Card with slide transition */}
        <div className="qm-miniexam-stage">
          <Card
            key={`${activeQuestion.id}-${currentIndex}`}
            className="qm-miniexam-qcard qm-exam-slide"
          >
            <div className="qm-miniexam-qhead">
              <div className="qm-card-meta-chips">
                <Badge
                  style={
                    subj
                      ? { backgroundColor: `${subj.color}20`, color: subj.color }
                      : undefined
                  }
                >
                  {activeQuestion.exam} · {subj?.short ?? activeQuestion.subjectId}
                </Badge>
                {topic && (
                  <Badge tone="neutral" className="qm-topic-chip">
                    {topic.name}
                  </Badge>
                )}
              </div>
            </div>

            <ActiveQuestionImage
              question={activeQuestion}
              dimPaper={dimPaper}
              zoomed={zoomed}
              onToggleZoom={() => setZoomed((z) => !z)}
            />

            {/* A-B-C-D-E Optical Bubble Row */}
            <div
              className="qm-optic-bubble-row"
              role="group"
              aria-label="Optik şık seçimi"
              data-testid="mini-exam-choices"
            >
              {CHOICE_LIST.map((ch) => {
                const selected = currentChoice === ch;
                return (
                  <button
                    key={ch}
                    type="button"
                    aria-pressed={selected}
                    className={`qm-optic-bubble qm-press ${selected ? 'is-selected' : ''}`}
                    onClick={() => toggleChoice(ch)}
                    data-testid={`mini-exam-choice-${ch}`}
                  >
                    <span className="qm-optic-letter">{ch}</span>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Bottom Prev / Next Bar */}
        <footer className="qm-miniexam-nav-bar">
          <Button
            variant="secondary"
            size="md"
            icon="chevron-left"
            disabled={currentIndex === 0}
            onClick={() => {
              setCurrentIndex((i) => Math.max(0, i - 1));
              setZoomed(false);
            }}
            data-testid="mini-exam-prev-btn"
          >
            Önceki
          </Button>

          <span className="qm-miniexam-nav-status tabular">
            {answeredCount}/{examQuestions.length}
          </span>

          {isLast ? (
            <Button
              variant="primary"
              size="md"
              icon="check"
              loading={submitting}
              onClick={handleRequestFinish}
              data-testid="mini-exam-finish-bottom-btn"
            >
              Bitir
            </Button>
          ) : (
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                setCurrentIndex((i) => Math.min(examQuestions.length - 1, i + 1));
                setZoomed(false);
              }}
              data-testid="mini-exam-next-btn"
            >
              <span>Sonraki</span>
              <Icon name="chevron-right" size={16} />
            </Button>
          )}
        </footer>

        <Sheet open={toolsOpen} onClose={() => setToolsOpen(false)} title="Araçlar">
          <div className="qm-session-tools-grid">
            <button
              type="button"
              className={`qm-tool-tile qm-press ${zoomed ? 'active' : ''}`}
              onClick={() => {
                setZoomed((z) => !z);
                setToolsOpen(false);
              }}
            >
              <Icon name="zoom-in" size={20} />
              <span>{zoomed ? 'Küçült' : 'Büyüt'}</span>
            </button>
            <button
              type="button"
              className={`qm-tool-tile qm-press ${dimPaper ? 'active' : ''}`}
              onClick={() => {
                setDimPaper((d) => !d);
                setToolsOpen(false);
              }}
            >
              <Icon name={dimPaper ? 'sun' : 'moon'} size={20} />
              <span>{dimPaper ? 'Aydınlat' : 'Karart'}</span>
            </button>
          </div>
        </Sheet>

        <ConfirmDialog
          open={finishConfirmOpen}
          title="Sınavı bitir?"
          description={`${answeredCount} dolu, ${unansweredCount} boş soru var.`}
          confirmLabel="Bitir"
          cancelLabel="Devam"
          loading={submitting}
          onConfirm={() => void finalizeExam(false)}
          onCancel={() => setFinishConfirmOpen(false)}
        />

        <ConfirmDialog
          open={exitConfirmOpen}
          title="Sınavdan çık?"
          description="Çıkarsan bu deneme kaydedilmez."
          confirmLabel="Çık"
          cancelLabel="Devam"
          danger
          onConfirm={() => {
            setExitConfirmOpen(false);
            setStage('setup');
          }}
          onCancel={() => setExitConfirmOpen(false)}
        />
      </div>
    );
  }

  // =========================================================================
  // STAGE 3: CELEBRATORY SCORECARD / RESULTS
  // =========================================================================
  if (stage === 'results' && scoreResult) {
    const questionMap = new Map(examQuestions.map((q) => [q.id, q]));
    const filteredItems = scoreResult.items.filter((item) => {
      if (reviewFilter === 'all') return true;
      return item.status === reviewFilter;
    });

    return (
      <div className="qm-page qm-miniexam-page qm-miniexam-results qm-fade-in" data-testid="mini-exam-results">
        <header className="qm-focus-header">
          <FocusExit to="#/review" />
          <div className="qm-focus-title-row">
            <h1 className="qm-focus-title">Karne</h1>
            <InfoTip
              title={savedRecord?.title ?? examTitle}
              text={`${MINI_EXAM_TYPE_LABELS[activeExamType]} · ÖSYM net hesabı: Doğru − Yanlış/4 · Süre ${formatExamClock(elapsedSec)}`}
            />
          </div>
          <Button variant="ghost" size="sm" onClick={() => setStage('setup')}>
            Yeni
          </Button>
        </header>

        {/* Celebratory Hero Net Scorecard */}
        <ConfettiBurst active={scoreResult.net > 0} count={30} />
        <Card className="qm-miniexam-score-hero qm-pop-in">
          <QuestMascot mood={scoreResult.accuracyPct >= 70 ? 'cheer' : 'happy'} size={72} />
          <div className="qm-miniexam-net-block">
            <span className="qm-miniexam-net-kicker">NET</span>
            <div className="qm-miniexam-net-value tabular" data-testid="mini-exam-net">
              {scoreResult.net.toFixed(2)}
            </div>
            <div className="qm-summary-badges-row tabular">
              <Badge tone="primary">
                %{scoreResult.accuracyPct} · {formatExamClock(elapsedSec)}
              </Badge>
              <span className="qm-summary-xp-pill">
                <Icon name="zap" size={13} />
                <span>+{Math.max(10, scoreResult.correctCount * 5)} XP</span>
              </span>
            </div>
          </div>

          <div className="qm-miniexam-kpi-row">
            <div className="qm-miniexam-kpi kpi-correct" data-testid="mini-exam-correct">
              <span className="qm-miniexam-kpi-num tabular">{scoreResult.correctCount}</span>
              <span className="qm-miniexam-kpi-lbl">Doğru</span>
            </div>
            <div className="qm-miniexam-kpi kpi-wrong" data-testid="mini-exam-wrong">
              <span className="qm-miniexam-kpi-num tabular">{scoreResult.wrongCount}</span>
              <span className="qm-miniexam-kpi-lbl">Yanlış</span>
            </div>
            <div className="qm-miniexam-kpi kpi-blank" data-testid="mini-exam-blank">
              <span className="qm-miniexam-kpi-num tabular">{scoreResult.blankCount}</span>
              <span className="qm-miniexam-kpi-lbl">Boş</span>
            </div>
          </div>

          <div className="qm-miniexam-result-ctas">
            {scoreResult.wrongQuestionIds.length > 0 && (
              <>
                <Button
                  variant="primary"
                  size="lg"
                  icon="repeat"
                  onClick={() =>
                    launchWrongQuestionsReview(scoreResult.wrongQuestionIds, examQuestions)
                  }
                  data-testid="mini-exam-review-wrong"
                >
                  Yanlışları Çalış ({scoreResult.wrongQuestionIds.length})
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  icon="book"
                  onClick={() =>
                    navigate(`#/books/new?ids=${encodeURIComponent(scoreResult.wrongQuestionIds.join(','))}`)
                  }
                  data-testid="mini-exam-print-wrong"
                >
                  Fasikül
                </Button>
              </>
            )}
            <Button
              variant={scoreResult.wrongQuestionIds.length > 0 ? 'secondary' : 'primary'}
              size="lg"
              icon="refresh"
              onClick={() => {
                setStage('setup');
                setUsePreselected(false);
              }}
              data-testid="mini-exam-new"
            >
              Yeni Deneme
            </Button>
          </div>
        </Card>

        {/* Per-Subject Breakdown */}
        {scoreResult.bySubject.length > 0 && (
          <Card className="qm-miniexam-section-card qm-slide-up" data-testid="mini-exam-subject-breakdown">
            <div className="qm-review-section-head">
              <h2 className="qm-review-section-title">Dersler</h2>
            </div>

            <div className="qm-miniexam-subj-list">
              {scoreResult.bySubject.map((row) => {
                const denom = Math.max(1, row.total);
                return (
                  <div key={row.subjectId} className="qm-miniexam-subj-row">
                    <div className="qm-miniexam-subj-top">
                      <span className="qm-miniexam-subj-name">
                        <span
                          className="qm-subject-dot"
                          style={{ backgroundColor: row.color }}
                          aria-hidden="true"
                        />
                        <strong>{row.subjectName}</strong>
                      </span>
                      <span className="qm-miniexam-subj-stats tabular">
                        <span className="c-ok">{row.correct}D</span>
                        <span className="c-err">{row.wrong}Y</span>
                        <span className="c-blank">{row.blank}B</span>
                        <Badge tone={row.net > 0 ? 'success' : row.net < 0 ? 'danger' : 'neutral'}>
                          {row.net.toFixed(2)}
                        </Badge>
                      </span>
                    </div>
                    <div className="qm-u-bar" aria-hidden="true">
                      {row.correct > 0 && (
                        <div
                          className="qm-u-bar-seg"
                          style={{
                            width: `${(row.correct / denom) * 100}%`,
                            background: 'var(--success)',
                          }}
                        />
                      )}
                      {row.wrong > 0 && (
                        <div
                          className="qm-u-bar-seg"
                          style={{
                            width: `${(row.wrong / denom) * 100}%`,
                            background: 'var(--danger)',
                          }}
                        />
                      )}
                      {row.blank + row.ungraded > 0 && (
                        <div
                          className="qm-u-bar-seg"
                          style={{
                            width: `${((row.blank + row.ungraded) / denom) * 100}%`,
                            background: 'var(--border)',
                          }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* Answer Key & Review List */}
        <Card className="qm-miniexam-section-card" data-testid="mini-exam-answer-list">
          <div className="qm-miniexam-review-head">
            <h2 className="qm-review-section-title">Cevaplar</h2>
            <div className="qm-chip-group">
              <Chip selected={reviewFilter === 'all'} onClick={() => setReviewFilter('all')}>
                Tümü ({scoreResult.items.length})
              </Chip>
              <Chip
                tone="danger"
                selected={reviewFilter === 'wrong'}
                onClick={() => setReviewFilter('wrong')}
              >
                Yanlış ({scoreResult.wrongCount})
              </Chip>
              <Chip
                selected={reviewFilter === 'blank'}
                onClick={() => setReviewFilter('blank')}
              >
                Boş ({scoreResult.blankCount})
              </Chip>
              <Chip
                tone="success"
                selected={reviewFilter === 'correct'}
                onClick={() => setReviewFilter('correct')}
              >
                Doğru ({scoreResult.correctCount})
              </Chip>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="qm-empty-inline">Kayıt yok</div>
          ) : (
            <div className="qm-miniexam-answer-rows qm-stagger">
              {filteredItems.map((item) => {
                const q = questionMap.get(item.questionId);
                if (!q) return null;
                const qNum = examQuestions.findIndex((x) => x.id === q.id) + 1;
                const subj = subjectById(q.subjectId);
                const statusBadge =
                  item.status === 'correct'
                    ? { tone: 'success' as const, label: 'Doğru' }
                    : item.status === 'wrong'
                      ? { tone: 'danger' as const, label: 'Yanlış' }
                      : item.status === 'blank'
                        ? { tone: 'neutral' as const, label: 'Boş' }
                        : { tone: 'warning' as const, label: 'Anahtarsız' };

                return (
                  <div
                    key={q.id}
                    className={`qm-miniexam-ans-row status-${item.status}`}
                    data-testid={`mini-exam-result-row-${qNum}`}
                  >
                    <QuestionThumb question={q} size="sm" />
                    <div className="qm-miniexam-ans-info">
                      <div className="qm-miniexam-ans-title-row">
                        <strong className="tabular">#{qNum}</strong>
                        <span>{subj?.short ?? q.subjectId}</span>
                        <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                      </div>
                      <div className="qm-miniexam-ans-choices tabular">
                        <strong className={item.status === 'wrong' ? 'c-err' : ''}>
                          {item.chosen ?? '—'}
                        </strong>
                        <span>/</span>
                        <strong className="c-ok">{item.correctAnswer ?? '—'}</strong>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => navigate(`#/vault/q/${q.id}`)}
                    >
                      Aç
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: SETUP + PAST MINI EXAMS
  // =========================================================================
  return (
    <div className="qm-page qm-miniexam-page qm-fade-in" data-testid="mini-exam-setup">
      <header className="qm-focus-header">
        <FocusExit to="#/review" />
        <div className="qm-focus-title-row">
          <h1 className="qm-focus-title">Mini Deneme</h1>
          <InfoTip
            title="Mini Deneme"
            text="Kasandaki sorulardan süreli ÖSYM denemesi oluşturur ve D − Y/4 netini hesaplar."
          />
        </div>
        <span className="qm-focus-spacer" aria-hidden="true" />
      </header>

      {allQuestions.length === 0 ? (
        <Card>
          <EmptyState
            icon="clipboard"
            title="Soru Yok"
            action={
              <Button variant="primary" icon="camera" onClick={() => navigate('#/capture')}>
                Soru Ekle
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="qm-miniexam-setup-grid">
          {/* Configuration Card */}
          <Card className="qm-miniexam-config-card">
            {preselectedQuestions.length > 0 ? (
              <div className="qm-miniexam-preselected-banner">
                <strong>{preselectedQuestions.length} seçili soru</strong>
                <Button size="sm" variant="ghost" onClick={() => setUsePreselected(false)}>
                  Filtrele
                </Button>
              </div>
            ) : (
              <>
                <div className="qm-field">
                  <span className="qm-field-label">Sınav</span>
                  <SegmentedControl<MiniExamType>
                    fullWidth
                    value={examType}
                    options={EXAM_OPTIONS}
                    ariaLabel="Mini deneme sınav türü"
                    onChange={(next) => {
                      setExamType(next);
                      setSelectedSubjectIds([]);
                    }}
                  />
                </div>

                <div className="qm-field">
                  <span className="qm-field-label">Soru</span>
                  <div className="qm-chip-group" role="radiogroup" aria-label="Soru sayısı">
                    {countChoices.map((cnt) => (
                      <Chip
                        key={cnt}
                        selected={questionCount === cnt}
                        onClick={() => setQuestionCount(cnt)}
                        data-testid={`mini-exam-count-${cnt}`}
                      >
                        {cnt}
                      </Chip>
                    ))}
                  </div>
                </div>

                {availableSubjects.length > 0 && (
                  <div className="qm-field">
                    <div className="qm-field-label-row">
                      <button
                        type="button"
                        className="qm-inline-toggle"
                        aria-expanded={subjectsExpanded}
                        onClick={() => setSubjectsExpanded((o) => !o)}
                      >
                        <span>
                          Dersler{selectedSubjectIds.length > 0 ? ` (${selectedSubjectIds.length})` : ''}
                        </span>
                        <Icon
                          name="chevron-down"
                          size={15}
                          className={subjectsExpanded ? 'qm-rot-180' : ''}
                        />
                      </button>
                      {selectedSubjectIds.length > 0 && (
                        <button
                          type="button"
                          className="qm-inline-link"
                          onClick={() => setSelectedSubjectIds([])}
                        >
                          Temizle
                        </button>
                      )}
                    </div>
                    {subjectsExpanded && (
                      <div className="qm-chip-group qm-fade-in">
                        <Chip
                          selected={selectedSubjectIds.length === 0}
                          onClick={() => setSelectedSubjectIds([])}
                        >
                          Tümü
                        </Chip>
                        {availableSubjects.map((subj) => {
                          const cnt = subjectCounts.get(subj.id) ?? 0;
                          const active = selectedSubjectIds.includes(subj.id);
                          return (
                            <Chip
                              key={subj.id}
                              selected={active}
                              onClick={() => toggleSubject(subj.id)}
                            >
                              <span
                                className="qm-subject-dot"
                                style={{ backgroundColor: subj.color }}
                                aria-hidden="true"
                              />
                              {subj.short} ({cnt})
                            </Chip>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <Switch
                  label="Cevap Anahtarlı"
                  checked={onlyWithAnswerKey}
                  onChange={setOnlyWithAnswerKey}
                />
              </>
            )}

            <div className="qm-field">
              <span className="qm-field-label">Süre</span>
              <SegmentedControl<TimerMode>
                fullWidth
                value={timerMode}
                ariaLabel="Mini deneme süre modu"
                onChange={setTimerMode}
                options={[
                  { value: 'osym', label: 'ÖSYM' },
                  { value: 'untimed', label: 'Süresiz' },
                ]}
              />
            </div>

            <div className="qm-miniexam-live-summary tabular" data-testid="mini-exam-match-summary">
              <div className="qm-miniexam-live-row">
                <span className="qm-miniexam-live-label">Hazır</span>
                <strong>{effectiveQuestionCount} soru</strong>
              </div>
              <div className="qm-miniexam-live-row">
                <span className="qm-miniexam-live-label">Süre</span>
                <strong>
                  {timerMode === 'osym'
                    ? `${formatExamDurationTr(plannedTimeSec)} (${MINI_EXAM_SECONDS_PER_QUESTION[plannedExamType]}sn)`
                    : 'Süresiz'}
                </strong>
              </div>
            </div>

            <Button
              variant="primary"
              size="lg"
              icon="play"
              fullWidth
              disabled={effectiveQuestionCount === 0}
              onClick={handleStartExam}
              data-testid="mini-exam-start-btn"
            >
              Başlat ({effectiveQuestionCount})
            </Button>
          </Card>

          {/* Past Mini Exams History */}
          {recentExams.length > 0 && (
            <Card className="qm-miniexam-history-card" data-testid="mini-exam-history">
              <div className="qm-review-section-head">
                <h2 className="qm-review-section-title">Geçmiş</h2>
                <Badge tone="neutral" className="tabular">
                  {recentExams.length}
                </Badge>
              </div>

              <div className="qm-miniexam-history-list qm-stagger">
                {recentExams.map((rec) => (
                  <div key={rec.id} className="qm-miniexam-history-row" data-testid="mini-exam-history-item">
                    <div className="qm-miniexam-history-main">
                      <div className="qm-miniexam-history-top">
                        <Badge tone="primary">{MINI_EXAM_TYPE_LABELS[rec.examType]}</Badge>
                        <span className="qm-miniexam-history-title">{rec.title}</span>
                      </div>
                      <div className="qm-miniexam-history-meta tabular">
                        <span>{formatTrDate(rec.createdAt)}</span>
                        <span>·</span>
                        <span className="c-ok">{rec.correctCount}D</span>
                        <span className="c-err">{rec.wrongCount}Y</span>
                        <span className="c-blank">{rec.blankCount}B</span>
                      </div>
                    </div>

                    <div className="qm-miniexam-history-right">
                      <Badge
                        tone={rec.net > 0 ? 'success' : rec.net < 0 ? 'danger' : 'neutral'}
                        className="tabular qm-miniexam-history-net"
                      >
                        {rec.net.toFixed(2)}
                      </Badge>
                      <div className="qm-miniexam-history-actions">
                        {rec.wrongQuestionIds.length > 0 && (
                          <Button
                            size="sm"
                            variant="secondary"
                            icon="repeat"
                            onClick={() =>
                              launchWrongQuestionsReview(rec.wrongQuestionIds, allQuestions)
                            }
                          >
                            {rec.wrongQuestionIds.length}
                          </Button>
                        )}
                        <IconButton
                          icon="trash"
                          size={15}
                          label="Sil"
                          onClick={() => void handleDeleteHistory(rec)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

export default MiniExamScreen;
