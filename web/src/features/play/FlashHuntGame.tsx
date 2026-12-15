import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlobUrl } from '../../core/db/blobs';
import { GameScores } from '../../core/db/repos';
import type { GoldenRuleItem } from '../../core/goldenRules';
import { platform } from '../../core/platform';
import { recordXpEvent, XP_EVENT_AMOUNTS } from '../../core/quests';
import { playSound, triggerHaptic } from '../../core/sound';
import { subjectById } from '../../core/taxonomy/subjects';
import { formatDuration } from '../../core/time';
import type { Question } from '../../core/types';
import { Badge, Button, Card, ConfettiBurst, FocusExit, Icon, InfoTip, ProgressBar, QuestMascot, XpPop } from '../../ui';
import { MATCH_DECKS } from './knowledgeBank';
import {
  buildFlashHuntQuestions,
  scoreFlashHuntAnswer,
  type FlashHuntOption,
  type FlashHuntQuestion,
} from './playEngine';

export interface FlashHuntGameProps {
  userQuestions: Question[];
  userRules: GoldenRuleItem[];
  haptics: boolean;
  onBack(): void;
}

const QUESTION_COUNT = 8;
const SECONDS_PER_CARD = 15;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

function VaultQuestionPreview({ blobId, alt }: { blobId: string; alt: string }) {
  const url = useBlobUrl(blobId);
  if (!url) return null;
  return (
    <div className="qm-question-img-frame qm-flash-thumb-frame">
      <img src={url} alt={alt} loading="lazy" />
    </div>
  );
}

export function FlashHuntGame({
  userQuestions,
  userRules,
  haptics,
  onBack,
}: FlashHuntGameProps) {
  const [questions, setQuestions] = useState<FlashHuntQuestion[]>(() =>
    buildFlashHuntQuestions(userQuestions, userRules, MATCH_DECKS, QUESTION_COUNT),
  );
  const [index, setIndex] = useState(0);
  const [cardTimeLeft, setCardTimeLeft] = useState(SECONDS_PER_CARD);
  const [pickedOptionId, setPickedOptionId] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [lastDelta, setLastDelta] = useState<number>(0);
  const [finished, setFinished] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [xpPop, setXpPop] = useState<{ amount: number; combo: number; key: number }>({
    amount: 0,
    combo: 0,
    key: 0,
  });

  const startedAtRef = useRef<number>(Date.now());
  const savedRef = useRef(false);

  const currentQ = questions[index] ?? null;
  const isAnswered = pickedOptionId !== null || timedOut;
  const subject = currentQ ? subjectById(currentQ.subjectId) : undefined;

  const vaultCount = useMemo(
    () => questions.filter((q) => q.source !== 'bank').length,
    [questions],
  );

  const handleRestart = useCallback(() => {
    setQuestions(buildFlashHuntQuestions(userQuestions, userRules, MATCH_DECKS, QUESTION_COUNT));
    setIndex(0);
    setCardTimeLeft(SECONDS_PER_CARD);
    setPickedOptionId(null);
    setTimedOut(false);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setCorrectCount(0);
    setLastDelta(0);
    setFinished(false);
    setDurationSec(0);
    startedAtRef.current = Date.now();
    savedRef.current = false;
  }, [userQuestions, userRules]);

  // 15-second soft countdown per card
  useEffect(() => {
    if (finished || !currentQ || isAnswered) return;
    const timer = window.setInterval(() => {
      setCardTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [currentQ, finished, index, isAnswered]);

  useEffect(() => {
    if (cardTimeLeft === 0 && !isAnswered && !finished) {
      setTimedOut(true);
      setStreak(0);
      setLastDelta(0);
      playSound('wrong');
      triggerHaptic('error');
      if (haptics) platform.haptic('warning');
    }
  }, [cardTimeLeft, finished, haptics, isAnswered]);

  const handlePickOption = useCallback(
    (option: FlashHuntOption) => {
      if (isAnswered || finished || !currentQ) return;
      setPickedOptionId(option.id);
      const scored = scoreFlashHuntAnswer(streak, cardTimeLeft, option.isCorrect);
      setScore((prev) => prev + scored.delta);
      setStreak(scored.nextStreak);
      setBestStreak((prev) => Math.max(prev, scored.nextStreak));
      setLastDelta(scored.delta);
      if (option.isCorrect) {
        setCorrectCount((prev) => prev + 1);
        playSound(scored.nextStreak >= 3 ? 'combo' : 'correct', { combo: scored.nextStreak });
        triggerHaptic('success');
        setXpPop((prev) => ({
          amount: scored.delta,
          combo: scored.nextStreak,
          key: prev.key + 1,
        }));
        if (haptics) platform.haptic('success');
      } else {
        playSound('wrong');
        triggerHaptic('error');
        if (haptics) platform.haptic('warning');
      }
    },
    [cardTimeLeft, currentQ, finished, haptics, isAnswered, streak],
  );

  const handleNext = useCallback(() => {
    const nextIdx = index + 1;
    if (nextIdx < questions.length) {
      setIndex(nextIdx);
      setPickedOptionId(null);
      setTimedOut(false);
      setCardTimeLeft(SECONDS_PER_CARD);
      setLastDelta(0);
      return;
    }

    const elapsed = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    setDurationSec(elapsed);
    setFinished(true);
    if (savedRef.current) return;
    savedRef.current = true;
    const accuracy =
      questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    const detail =
      vaultCount > 0 ? `Kasan (${vaultCount}) + ÖSYM` : 'ÖSYM Bilgi Bankası';
    playSound('celebrate');
    triggerHaptic('success');
    void recordXpEvent('play_round');
    void GameScores.record({
      mode: 'flash_hunt',
      score,
      accuracy,
      bestStreak,
      totalCards: questions.length,
      durationSec: elapsed,
      detail,
    });
  }, [bestStreak, correctCount, index, questions.length, score, vaultCount]);

  // Keyboard shortcuts: 1-4 / A-D to answer, Enter/Space to advance
  useEffect(() => {
    if (finished || !currentQ) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (!isAnswered) {
        const keyMap: Record<string, number> = {
          '1': 0,
          '2': 1,
          '3': 2,
          '4': 3,
          a: 0,
          b: 1,
          c: 2,
          d: 3,
          A: 0,
          B: 1,
          C: 2,
          D: 3,
        };
        const optIdx = keyMap[e.key];
        if (optIdx !== undefined && currentQ.options[optIdx]) {
          e.preventDefault();
          handlePickOption(currentQ.options[optIdx]);
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentQ, finished, handleNext, handlePickOption, isAnswered]);

  if (finished || !currentQ) {
    const accuracy =
      questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    return (
      <div className="qm-play-stage qm-pop-in" data-testid="flash-hunt-summary">
        <ConfettiBurst active />
        <div className="qm-play-topbar">
          <FocusExit onExit={onBack} label="Oyunlara dön" />
          <div className="qm-play-hud-pills">
            <Badge tone="warning">+{XP_EVENT_AMOUNTS.play_round} XP</Badge>
            <Badge tone="primary">
              <Icon name="target" size={13} />
              <span>Tamamlandı</span>
            </Badge>
          </div>
        </div>

        <Card glass className="qm-play-summary-card">
          <div className="qm-play-summary-head">
            <QuestMascot
              mood={correctCount >= Math.ceil(questions.length * 0.75) ? 'fire' : 'cheer'}
              size={72}
            />
            <div>
              <h2 className="qm-play-summary-title">
                {correctCount} / {questions.length}
              </h2>
            </div>
          </div>

          <div className="qm-play-kpi-grid qm-stagger">
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Puan</span>
              <strong className="qm-play-kpi-val tabular">{score}</strong>
            </div>
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">İsabet</span>
              <strong className="qm-play-kpi-val tabular">%{accuracy}</strong>
            </div>
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Seri</span>
              <strong className="qm-play-kpi-val tabular qm-accent-ink">{bestStreak}</strong>
            </div>
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Süre</span>
              <strong className="qm-play-kpi-val tabular">{formatDuration(durationSec * 1000)}</strong>
            </div>
          </div>

          <div className="qm-play-summary-actions">
            <Button variant="primary" icon="refresh" onClick={handleRestart}>
              Tekrar Oyna
            </Button>
            <Button variant="glass" icon="gamepad" onClick={onBack}>
              Oyunlar
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const timerTone = cardTimeLeft <= 4 ? 'is-danger' : cardTimeLeft <= 7 ? 'is-warn' : '';
  const pickedCorrect = currentQ.options.find((o) => o.id === pickedOptionId)?.isCorrect === true;

  return (
    <div className="qm-play-stage qm-play-enter" data-testid="flash-hunt-screen">
      {/* Top Bar */}
      <div className="qm-play-topbar">
        <FocusExit onExit={onBack} label="Oyunlardan çık" />

        <div className="qm-play-hud-pills">
          <span className="qm-play-hud-pill tabular">
            {index + 1}/{questions.length}
          </span>
          <span className={`qm-play-hud-pill tabular ${timerTone}`} data-testid="flash-timer">
            <Icon name="clock" size={14} />
            <strong>{cardTimeLeft} sn</strong>
          </span>
          <span className={`qm-play-hud-pill qm-play-hud-accent tabular ${streak >= 2 ? 'is-hot' : ''}`}>
            <Icon name="flame" size={14} />
            <span>{streak}</span>
          </span>
          <span className="qm-play-hud-pill tabular">{score} p</span>
        </div>

        <InfoTip text="Her kart için 15 saniyen var. 1-4 veya A-D tuşlarıyla da yanıtlayabilirsin." />
      </div>

      {/* Per-card 15s Timer Bar */}
      <ProgressBar value={cardTimeLeft} max={SECONDS_PER_CARD} ariaLabel="Kart süresi" />

      {/* Question Glass Card */}
      <div className="qm-flash-stage-wrap">
        <XpPop amount={xpPop.amount} combo={xpPop.combo} triggerKey={xpPop.key} />
        <Card glass className="qm-flash-card" data-testid="flash-hunt-card">
        <div className="qm-instants-card-meta">
          <Badge className="qm-play-subject-badge">
            {subject && (
              <span
                className="qm-play-subject-dot"
                style={{ backgroundColor: subject.color }}
                aria-hidden="true"
              />
            )}
            <span>
              {currentQ.exam} · {currentQ.subjectName}
            </span>
          </Badge>
          <Badge tone={currentQ.source === 'bank' ? 'neutral' : 'warning'}>
            <Icon name={currentQ.source === 'bank' ? 'book' : 'sparkles'} size={12} />
            <span>{currentQ.source === 'bank' ? 'ÖSYM Bankası' : 'Kendi Kasandan'}</span>
          </Badge>
        </div>

        {currentQ.imageBlobId && (
          <VaultQuestionPreview
            blobId={currentQ.imageBlobId}
            alt={`${currentQ.exam} ${currentQ.subjectName} sorusu`}
          />
        )}

        {currentQ.subtitle && <p className="qm-flash-subtitle">{currentQ.subtitle}</p>}
        <h2 className="qm-flash-prompt">{currentQ.prompt}</h2>

        {/* 4 Choice Options */}
        <div className="qm-flash-options">
          {currentQ.options.map((opt, optIdx) => {
            const isPicked = pickedOptionId === opt.id;
            const stateClass = !isAnswered
              ? ''
              : opt.isCorrect
                ? 'is-correct'
                : isPicked
                  ? 'is-wrong'
                  : 'is-muted';

            return (
              <button
                key={opt.id}
                type="button"
                disabled={isAnswered}
                data-testid={`flash-option-${optIdx}`}
                data-correct={opt.isCorrect ? 'true' : 'false'}
                className={`qm-flash-option ${stateClass}`.trim()}
                onClick={() => handlePickOption(opt)}
              >
                <span className="qm-flash-option-letter">{OPTION_LETTERS[optIdx]}</span>
                <span className="qm-flash-option-label">{opt.label}</span>
                {isAnswered && opt.isCorrect && <Icon name="check-circle" size={18} />}
                {isAnswered && isPicked && !opt.isCorrect && <Icon name="x-circle" size={18} />}
              </button>
            );
          })}
        </div>

        {/* Feedback + Next Button */}
        {isAnswered && (
          <div
            className={`qm-flash-feedback ${pickedCorrect ? 'is-correct' : 'is-wrong'}`}
            data-testid="flash-feedback"
          >
            <div className="qm-flash-feedback-copy">
              <strong>
                {timedOut
                  ? 'Süre doldu!'
                  : pickedCorrect
                    ? `Harika! +${lastDelta} puan`
                    : 'Doğru eşleşme:'}
              </strong>
              <p>{currentQ.explanation}</p>
            </div>
            <Button
              variant="primary"
              icon="arrow-right"
              data-testid="flash-next-btn"
              onClick={handleNext}
            >
              {index + 1 < questions.length ? 'Sonraki' : 'Özet'}
            </Button>
          </div>
        )}
      </Card>
      </div>
    </div>
  );
}
