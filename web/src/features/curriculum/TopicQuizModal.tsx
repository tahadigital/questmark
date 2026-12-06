import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { navigate } from '../../app/router';
import {
  canGenerateAiQuiz,
  generateAiTopicQuestions,
  getAiQuizAvailability,
  getTopicQuiz,
  type CurriculumSystem,
  type CurriculumTopic,
  type QuizDifficulty,
  type TopicQuizQuestion,
} from '../../core/curriculum';
import { TopicProgress } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { useSettings } from '../../core/settings';
import { recordStreakActivity } from '../../core/streak';
import { subjectById } from '../../core/taxonomy/subjects';
import type { TopicStatus } from '../../core/types';
import { Badge, Button, Icon, IconButton, Modal, ProgressBar } from '../../ui';
import './curriculum.css';

export interface TopicQuizModalProps {
  open: boolean;
  topic: CurriculumTopic | null;
  system: CurriculumSystem;
  difficulty: QuizDifficulty;
  currentStatus?: TopicStatus;
  onClose: () => void;
  onSwitchDifficulty?: (nextDifficulty: QuizDifficulty) => void;
  onStatusUpdated?: (status: TopicStatus) => void;
}

const CHOICE_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
const DEFAULT_QUIZ_COUNT = 5;
const AI_EXTRA_COUNT = 3;

const OFFLINE_AI_HINT =
  "İsteğe bağlı: Ayarlar → Yapay Zeka'dan kendi API anahtarını ekleyerek sınırsız ekstra soru üretebilirsin. Yerleşik sorular tamamen çevrimdışı çalışır.";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function TopicQuizModal({
  open,
  topic,
  system,
  difficulty,
  currentStatus = 'eksik',
  onClose,
  onSwitchDifficulty,
  onStatusUpdated,
}: TopicQuizModalProps) {
  const settings = useSettings();
  const [activeDifficulty, setActiveDifficulty] = useState<QuizDifficulty>(difficulty);
  const [questions, setQuestions] = useState<TopicQuizQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [phase, setPhase] = useState<'playing' | 'summary'>('playing');

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiInfoOpen, setAiInfoOpen] = useState(false);

  const [savedNoteIds, setSavedNoteIds] = useState<Record<string, boolean>>({});
  const [savingNote, setSavingNote] = useState(false);
  const [appliedStatus, setAppliedStatus] = useState<TopicStatus | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const recordedLengthRef = useRef<number>(0);

  const subject = useMemo(
    () => (topic ? subjectById(topic.subjectId) : undefined),
    [topic],
  );
  const subjectName = subject?.name ?? topic?.subjectId ?? '';

  const aiReady = canGenerateAiQuiz(settings);
  const aiAvailability = useMemo(() => getAiQuizAvailability(settings), [settings]);

  const startFreshRound = useCallback(
    (
      targetTopic: CurriculumTopic,
      targetDifficulty: QuizDifficulty,
      excludeIds?: string[],
    ) => {
      abortRef.current?.abort();
      abortRef.current = null;

      const batch = getTopicQuiz(
        targetTopic.id,
        targetTopic.subjectId,
        targetDifficulty,
        DEFAULT_QUIZ_COUNT,
        { shuffle: true, excludeIds },
      );

      setActiveDifficulty(targetDifficulty);
      setQuestions(batch);
      setCurrentIndex(0);
      setAnswers({});
      setPhase('playing');
      setAiLoading(false);
      setAiError(null);
      setAiInfoOpen(false);
      setSavedNoteIds({});
      setAppliedStatus(null);
      recordedLengthRef.current = 0;
    },
    [],
  );

  // Sync difficulty prop & bootstrap quiz whenever modal opens or target changes
  useEffect(() => {
    if (!open || !topic) {
      abortRef.current?.abort();
      abortRef.current = null;
      setPhase('playing');
      setQuestions([]);
      setAnswers({});
      setCurrentIndex(0);
      setAppliedStatus(null);
      recordedLengthRef.current = 0;
      return;
    }
    startFreshRound(topic, difficulty);
  }, [open, topic?.id, difficulty, startFreshRound]);

  // Cleanup any inflight AI request on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const currentQuestion = questions[currentIndex] ?? null;
  const selectedChoice = currentQuestion ? answers[currentQuestion.id] : undefined;
  const isAnswered = selectedChoice !== undefined;
  const isLastQuestion = questions.length > 0 && currentIndex >= questions.length - 1;

  const stats = useMemo(() => {
    let correct = 0;
    let answered = 0;
    for (const q of questions) {
      const choice = answers[q.id];
      if (choice !== undefined) {
        answered += 1;
        if (choice === q.correctIndex) correct += 1;
      }
    }
    const total = questions.length;
    const wrong = Math.max(0, answered - correct);
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
    return { correct, wrong, answered, total, pct };
  }, [questions, answers]);

  const progressSegments = useMemo<('none' | 'solved' | 'stuck')[]>(() => {
    return questions.map((q) => {
      const choice = answers[q.id];
      if (choice === undefined) return 'none';
      return choice === q.correctIndex ? 'solved' : 'stuck';
    });
  }, [questions, answers]);

  const finishQuiz = useCallback(async () => {
    if (!topic) return;
    setPhase('summary');

    if (recordedLengthRef.current === questions.length && questions.length > 0) {
      return;
    }
    recordedLengthRef.current = questions.length;

    let correct = 0;
    for (const q of questions) {
      if (answers[q.id] === q.correctIndex) correct += 1;
    }
    const pct = questions.length > 0 ? Math.round((correct / questions.length) * 100) : 0;

    try {
      await TopicProgress.recordQuizResult({
        system,
        subjectId: topic.subjectId,
        topicId: topic.id,
        difficulty: activeDifficulty,
        pct,
        autoPromoteStatus: false,
      });
      await recordStreakActivity('topic_quiz');
      if (settings.haptics) {
        platform.haptic(pct >= 80 ? 'success' : 'medium');
      }
    } catch (err) {
      console.error('[TopicQuizModal] Failed to persist quiz result/streak:', err);
    }
  }, [topic, questions, answers, system, activeDifficulty, settings.haptics]);

  const handleSelectChoice = useCallback(
    (choiceIdx: number) => {
      if (!currentQuestion || phase !== 'playing') return;
      if (answers[currentQuestion.id] !== undefined) return;
      setAnswers((prev) => ({ ...prev, [currentQuestion.id]: choiceIdx }));
      if (settings.haptics) {
        platform.haptic(choiceIdx === currentQuestion.correctIndex ? 'success' : 'warning');
      }
    },
    [currentQuestion, phase, answers, settings.haptics],
  );

  const handleNext = useCallback(() => {
    if (phase !== 'playing' || !isAnswered) return;
    if (isLastQuestion) {
      void finishQuiz();
    } else {
      setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
    }
  }, [phase, isAnswered, isLastQuestion, finishQuiz, questions.length]);

  // Keyboard shortcuts: 1-5 / A-E to choose, Enter / ArrowRight for next
  useEffect(() => {
    if (!open || phase !== 'playing') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;

      const key = e.key.toUpperCase();
      if (!isAnswered) {
        const numIdx = ['1', '2', '3', '4', '5'].indexOf(key);
        if (numIdx >= 0) {
          e.preventDefault();
          handleSelectChoice(numIdx);
          return;
        }
        const letterIdx = CHOICE_LETTERS.indexOf(key as (typeof CHOICE_LETTERS)[number]);
        if (letterIdx >= 0) {
          e.preventDefault();
          handleSelectChoice(letterIdx);
          return;
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, phase, isAnswered, handleSelectChoice, handleNext]);

  const handleSaveTakeawayNote = useCallback(async () => {
    if (!topic || !currentQuestion || savingNote) return;
    setSavingNote(true);
    try {
      const existing = await TopicProgress.get(system, topic.id);
      const snippet = currentQuestion.trapNote
        ? `Tuzak: ${currentQuestion.trapNote}`
        : currentQuestion.explanation;
      const cleanSnippet = snippet.trim();
      const prevNotes = existing?.notes?.trim() ?? '';
      const nextNotes = prevNotes
        ? prevNotes.includes(cleanSnippet)
          ? prevNotes
          : `${prevNotes}\n• ${cleanSnippet}`
        : `• ${cleanSnippet}`;

      await TopicProgress.upsert({
        system,
        subjectId: topic.subjectId,
        topicId: topic.id,
        notes: nextNotes,
      });
      setSavedNoteIds((prev) => ({ ...prev, [currentQuestion.id]: true }));
      toast('Çözüm notu konuya kaydedildi.', 'success');
    } catch (err) {
      console.error('[TopicQuizModal] Failed to save topic note:', err);
      toast('Not kaydedilemedi.', 'error');
    } finally {
      setSavingNote(false);
    }
  }, [topic, currentQuestion, savingNote, system]);

  const handleGenerateAiExtra = useCallback(async () => {
    if (!topic || aiLoading) return;

    if (!aiReady) {
      setAiInfoOpen((prev) => !prev);
      setAiError(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setAiLoading(true);
    setAiError(null);
    setAiInfoOpen(false);

    const prevLen = questions.length;
    const res = await generateAiTopicQuestions({
      settings,
      topic,
      subjectName,
      system,
      difficulty: activeDifficulty,
      count: AI_EXTRA_COUNT,
      existingStems: questions.map((q) => q.stem),
      signal: controller.signal,
    });

    if (controller.signal.aborted) return;
    setAiLoading(false);

    if (!res.ok) {
      if (res.reason !== 'aborted') {
        setAiError(res.message);
      }
      return;
    }

    if (res.questions.length === 0) {
      setAiError('Yapay zekâ yeni soru üretemedi. Tekrar deneyebilirsin.');
      return;
    }

    setQuestions((prev) => [...prev, ...res.questions]);
    if (phase === 'summary') {
      setCurrentIndex(prevLen);
      setPhase('playing');
      setAppliedStatus(null);
    }
    toast(`+${res.questions.length} yeni AI sorusu oturuma eklendi.`, 'success');
  }, [topic, aiLoading, aiReady, questions, settings, subjectName, system, activeDifficulty, phase]);

  const handleApplySuggestedStatus = useCallback(
    async (nextStatus: TopicStatus) => {
      if (!topic || updatingStatus) return;
      setUpdatingStatus(true);
      try {
        await TopicProgress.setStatus(system, topic.subjectId, topic.id, nextStatus);
        setAppliedStatus(nextStatus);
        onStatusUpdated?.(nextStatus);
        if (settings.haptics) {
          platform.haptic('light');
        }
        const label =
          nextStatus === 'tamamlandi'
            ? 'Tamamlandı'
            : nextStatus === 'tekrar_gerekli'
              ? 'Tekrar Gerekli'
              : 'Çalışılıyor';
        toast(`Konu "${label}" olarak güncellendi.`, 'success');
      } finally {
        setUpdatingStatus(false);
      }
    },
    [topic, updatingStatus, system, onStatusUpdated, settings.haptics],
  );

  const handleSwitchToHard = useCallback(() => {
    if (!topic) return;
    if (onSwitchDifficulty && difficulty !== 'hard') {
      onSwitchDifficulty('hard');
    } else {
      startFreshRound(topic, 'hard');
    }
  }, [topic, onSwitchDifficulty, difficulty, startFreshRound]);

  const handleRetry = useCallback(() => {
    if (!topic) return;
    startFreshRound(
      topic,
      activeDifficulty,
      questions.filter((q) => q.source !== 'ai').map((q) => q.id),
    );
  }, [topic, activeDifficulty, questions, startFreshRound]);

  if (!open || !topic) return null;

  const effectiveStatus = appliedStatus ?? currentStatus;
  const suggestion =
    stats.pct >= 80
      ? {
          status: 'tamamlandi' as TopicStatus,
          buttonLabel: 'Konuyu Tamamlandı İşaretle',
          doneLabel: 'Tamamlandı Olarak İşaretlendi',
          title: 'Güçlü kavrama!',
          desc: `%${stats.pct} başarı ile bu konuyu tamamlandı olarak işaretleyebilirsin.`,
          variant: 'is-promote',
        }
      : stats.pct < 60
        ? {
            status: 'tekrar_gerekli' as TopicStatus,
            buttonLabel: 'Tekrar Gerekli Olarak İşaretle',
            doneLabel: 'Tekrar Gerekli İşaretlendi',
            title: 'Kısa bir tekrar faydalı olur',
            desc: 'Bu konuyu "Tekrar Gerekli" listene alıp Eksiklerim sekmesinden takip edebilirsin.',
            variant: 'is-review',
          }
        : {
            status: 'calisiliyor' as TopicStatus,
            buttonLabel: 'Çalışılıyor Olarak İşaretle',
            doneLabel: 'Çalışılıyor İşaretlendi',
            title: 'İyi ilerliyorsun',
            desc: 'Temel oturdu; birkaç zor soru veya kısa tekrarla konuyu sabitleyebilirsin.',
            variant: '',
          };

  const footerNode =
    phase === 'playing' ? (
      <div className="qm-quiz-footer-bar">
        <span className="qm-quiz-kbd-hint">
          Klavye: A–E / 1–5 seç · Enter {isLastQuestion ? 'sonucu gör' : 'sonraki'}
        </span>
        <Button
          variant="primary"
          size="md"
          icon={isLastQuestion ? 'check-circle' : 'arrow-right'}
          disabled={!isAnswered}
          onClick={handleNext}
          data-testid="quiz-next-btn"
        >
          {isLastQuestion ? 'Sonucu Gör' : 'Sonraki Soru'}
        </Button>
      </div>
    ) : (
      <div className="qm-quiz-footer-bar">
        <span className="qm-quiz-kbd-hint">Seri ve konu ilerlemen kaydedildi.</span>
        <Button variant="secondary" size="md" onClick={onClose}>
          Kapat
        </Button>
      </div>
    );

  return (
    <Modal open={open} onClose={onClose} footer={footerNode}>
      <div className="qm-quiz-modal" data-testid="topic-quiz-modal">
        {/* Quiz Header */}
        <div className={`qm-quiz-header ${activeDifficulty === 'hard' ? 'is-hard' : ''}`}>
          <div className="qm-quiz-header-top">
            <div className="qm-quiz-header-tags">
              <span className="qm-quiz-subject-chip">
                <span
                  className="qm-curr-subj-dot"
                  style={{ backgroundColor: subject?.color ?? 'var(--primary)' }}
                  aria-hidden="true"
                />
                {subjectName}
              </span>
              <Badge tone={activeDifficulty === 'easy' ? 'primary' : 'violet'}>
                <Icon name={activeDifficulty === 'easy' ? 'book-open' : 'zap'} size={12} />
                {activeDifficulty === 'easy' ? 'Basit Konu Tekrarı' : 'Zor Sorular · ÖSYM/Maarif'}
              </Badge>
            </div>
            <IconButton icon="x" label="Testi kapat" onClick={onClose} />
          </div>

          <h2 className="qm-quiz-topic-title">{topic.name}</h2>

          {phase === 'playing' && questions.length > 0 && (
            <>
              <div className="qm-quiz-progress-meta">
                <div className="qm-quiz-progress-left tabular">
                  <span>
                    Soru {currentIndex + 1} / {questions.length}
                  </span>
                  {currentQuestion?.source === 'ai' && (
                    <Badge tone="info">
                      <Icon name="sparkles" size={11} />
                      AI Üretimi
                    </Badge>
                  )}
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  icon="sparkles"
                  loading={aiLoading}
                  onClick={handleGenerateAiExtra}
                  title={aiReady ? aiAvailability.message : OFFLINE_AI_HINT}
                  data-testid="ai-extra-quiz-btn"
                >
                  {aiLoading ? 'AI Üretiyor…' : 'AI ile +3 Yeni Soru'}
                </Button>
              </div>
              <ProgressBar
                value={stats.answered}
                max={questions.length}
                segments={progressSegments}
                ariaLabel={`Soru ${currentIndex + 1} / ${questions.length}`}
              />
            </>
          )}
        </div>

        {/* Phase 1: Interactive Quiz Session */}
        {phase === 'playing' && currentQuestion && (
          <div className="qm-quiz-body">
            {aiInfoOpen && !aiReady && (
              <div className="qm-quiz-ai-banner" role="status" data-testid="ai-extra-quiz-info">
                <div>{OFFLINE_AI_HINT}</div>
                <div className="qm-quiz-ai-banner-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="settings"
                    onClick={() => {
                      onClose();
                      navigate('#/settings');
                    }}
                  >
                    Ayarlar → Yapay Zeka
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setAiInfoOpen(false)}>
                    Anladım
                  </Button>
                </div>
              </div>
            )}

            {aiError && (
              <div className="qm-quiz-ai-banner is-error" role="alert">
                <div>{aiError}</div>
                <div className="qm-quiz-ai-banner-actions">
                  <Button variant="secondary" size="sm" icon="refresh" onClick={handleGenerateAiExtra}>
                    Tekrar Dene
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setAiError(null)}>
                    Kapat
                  </Button>
                </div>
              </div>
            )}

            <div className="qm-quiz-stem-card">
              <p className="qm-quiz-stem">{currentQuestion.stem}</p>
            </div>

            <div className="qm-quiz-choices" role="list" aria-label="Şıklar">
              {currentQuestion.choices.map((choiceText, idx) => {
                const isSelected = selectedChoice === idx;
                const isCorrect = idx === currentQuestion.correctIndex;
                let stateClass = '';
                if (isAnswered) {
                  if (isCorrect) stateClass = 'is-correct';
                  else if (isSelected) stateClass = 'is-wrong';
                  else stateClass = 'is-dimmed';
                }

                return (
                  <button
                    key={`${currentQuestion.id}-${idx}`}
                    type="button"
                    className={`qm-quiz-choice ${stateClass}`.trim()}
                    disabled={isAnswered}
                    onClick={() => handleSelectChoice(idx)}
                    data-testid={`quiz-choice-${idx}`}
                  >
                    <span className="qm-quiz-choice-letter">{CHOICE_LETTERS[idx]}</span>
                    <span className="qm-quiz-choice-text">{choiceText}</span>
                    {isAnswered && (isCorrect || isSelected) && (
                      <span className="qm-quiz-choice-mark" aria-hidden="true">
                        <Icon name={isCorrect ? 'check-circle' : 'x-circle'} size={18} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Immediate Learning Feedback */}
            {isAnswered && (
              <div
                className={`qm-quiz-feedback ${
                  selectedChoice === currentQuestion.correctIndex ? 'is-correct' : 'is-wrong'
                }`}
                role="region"
                aria-label="Çözüm geri bildirimi"
                data-testid="quiz-feedback"
              >
                <div className="qm-quiz-feedback-head">
                  <span className="qm-quiz-feedback-verdict">
                    <Icon
                      name={selectedChoice === currentQuestion.correctIndex ? 'check-circle' : 'x-circle'}
                      size={18}
                    />
                    {selectedChoice === currentQuestion.correctIndex
                      ? 'Doğru!'
                      : `Yanlış · Doğru cevap: ${CHOICE_LETTERS[currentQuestion.correctIndex]}`}
                  </span>

                  <Button
                    variant="ghost"
                    size="sm"
                    icon={savedNoteIds[currentQuestion.id] ? 'check' : 'bookmark'}
                    disabled={savingNote || Boolean(savedNoteIds[currentQuestion.id])}
                    onClick={handleSaveTakeawayNote}
                  >
                    {savedNoteIds[currentQuestion.id] ? 'Notlara Eklendi' : 'Notlara Kaydet'}
                  </Button>
                </div>

                <div className="qm-quiz-explanation-block">
                  <span className="qm-quiz-explanation-label">Çözüm Özeti</span>
                  <p className="qm-quiz-explanation-text">{currentQuestion.explanation}</p>
                </div>

                {currentQuestion.trapNote && (
                  <div className="qm-quiz-trap-box" data-testid="quiz-trap-note">
                    <Icon name="alert" size={16} />
                    <div>
                      <span className="qm-quiz-trap-title">Tuzak Uyarısı</span>
                      <span>{currentQuestion.trapNote}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Phase 2: Quiz Completion Screen */}
        {phase === 'summary' && (
          <div className="qm-quiz-summary" data-testid="topic-quiz-summary">
            <div className="qm-quiz-summary-hero">
              <div
                className={`qm-quiz-score-ring tabular ${
                  stats.pct >= 80 ? 'is-high' : stats.pct < 60 ? 'is-low' : ''
                }`}
              >
                %{stats.pct}
              </div>
              <h3 className="qm-quiz-summary-title">
                {stats.pct >= 80
                  ? 'Harika iş çıkardın!'
                  : stats.pct >= 60
                    ? 'İyi gidiyorsun!'
                    : 'Eksikleri yakaladın!'}
              </h3>
              <p className="qm-quiz-summary-sub">
                {activeDifficulty === 'easy' ? 'Basit Konu Tekrarı' : 'Zor Sorular'} tamamlandı ·{' '}
                {stats.total} soru çözüldü.
              </p>

              <div className="qm-quiz-breakdown tabular">
                <div className="qm-quiz-stat-box">
                  <span className="qm-quiz-stat-val is-correct">{stats.correct}</span>
                  <span className="qm-quiz-stat-label">Doğru</span>
                </div>
                <div className="qm-quiz-stat-box">
                  <span className="qm-quiz-stat-val is-wrong">{stats.wrong}</span>
                  <span className="qm-quiz-stat-label">Yanlış</span>
                </div>
                <div className="qm-quiz-stat-box">
                  <span className="qm-quiz-stat-val">%{stats.pct}</span>
                  <span className="qm-quiz-stat-label">İsabet</span>
                </div>
              </div>
            </div>

            {/* Smart 1-Tap Status Suggestion */}
            <div className={`qm-quiz-suggestion-card ${suggestion.variant}`.trim()}>
              <div className="qm-quiz-suggestion-text">
                <strong>{suggestion.title}</strong>
                <span>{suggestion.desc}</span>
              </div>
              {effectiveStatus === suggestion.status ? (
                <Badge tone={suggestion.status === 'tamamlandi' ? 'success' : 'warning'}>
                  <Icon name="check" size={12} />
                  {suggestion.doneLabel}
                </Badge>
              ) : (
                <Button
                  variant={suggestion.status === 'tamamlandi' ? 'primary' : 'secondary'}
                  size="sm"
                  icon={suggestion.status === 'tamamlandi' ? 'check-circle' : 'refresh'}
                  loading={updatingStatus}
                  onClick={() => handleApplySuggestedStatus(suggestion.status)}
                  data-testid="quiz-suggest-status-btn"
                >
                  {suggestion.buttonLabel}
                </Button>
              )}
            </div>

            {aiInfoOpen && !aiReady && (
              <div className="qm-quiz-ai-banner" role="status" data-testid="ai-extra-quiz-info">
                <div>{OFFLINE_AI_HINT}</div>
                <div className="qm-quiz-ai-banner-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="settings"
                    onClick={() => {
                      onClose();
                      navigate('#/settings');
                    }}
                  >
                    Ayarlar → Yapay Zeka
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setAiInfoOpen(false)}>
                    Anladım
                  </Button>
                </div>
              </div>
            )}

            {aiError && (
              <div className="qm-quiz-ai-banner is-error" role="alert">
                <div>{aiError}</div>
              </div>
            )}

            {/* Completion Actions */}
            <div className="qm-quiz-summary-actions">
              {activeDifficulty === 'easy' ? (
                <Button
                  variant="primary"
                  size="md"
                  icon="zap"
                  onClick={handleSwitchToHard}
                  data-testid="quiz-switch-hard-btn"
                >
                  Zor Sorulara Geç
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="md"
                  icon="refresh"
                  onClick={handleRetry}
                  data-testid="quiz-retry-btn"
                >
                  Tekrar Çöz
                </Button>
              )}

              <Button
                variant="secondary"
                size="md"
                icon="sparkles"
                loading={aiLoading}
                onClick={handleGenerateAiExtra}
                title={aiReady ? aiAvailability.message : OFFLINE_AI_HINT}
                data-testid="ai-extra-quiz-btn"
              >
                {aiLoading ? 'AI Üretiyor…' : 'AI ile +3 Soru Daha'}
              </Button>

              {activeDifficulty === 'easy' && (
                <Button
                  variant="ghost"
                  size="md"
                  icon="refresh"
                  onClick={handleRetry}
                  data-testid="quiz-retry-btn"
                >
                  Tekrar Çöz
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
