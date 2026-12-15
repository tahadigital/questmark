import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameScores } from '../../core/db/repos';
import type { GoldenRuleItem } from '../../core/goldenRules';
import { recordXpEvent, XP_EVENT_AMOUNTS } from '../../core/quests';
import { playSound, triggerHaptic } from '../../core/sound';
import { subjectById } from '../../core/taxonomy/subjects';
import { formatDuration } from '../../core/time';
import { Badge, Button, Card, ConfettiBurst, FocusExit, Icon, InfoTip, QuestMascot, XpPop } from '../../ui';
import { MATCH_DECKS, TRAP_STATEMENTS } from './knowledgeBank';
import {
  buildInstantsFeed,
  scoreInstantsSwipe,
  type InstantsCard,
} from './playEngine';
import { usePlaySwipe, type PlaySwipeDir } from './usePlaySwipe';

export interface InstantsGameProps {
  userRules: GoldenRuleItem[];
  haptics: boolean;
  reduceMotion: boolean;
  onBack(): void;
}

const CARD_AUTO_SECONDS = 12;
const DECK_SIZE = 10;

export function InstantsGame({
  userRules,
  haptics,
  reduceMotion,
  onBack,
}: InstantsGameProps) {
  const prefersReduced =
    reduceMotion ||
    (typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-reduce-motion') === 'true') ||
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const [queue, setQueue] = useState<InstantsCard[]>(() =>
    buildInstantsFeed(userRules, TRAP_STATEMENTS, MATCH_DECKS, DECK_SIZE),
  );
  const [index, setIndex] = useState(0);
  const [outcomes, setOutcomes] = useState<Array<'none' | 'right' | 'left'>>(() =>
    Array.from({ length: DECK_SIZE }, () => 'none'),
  );
  const [replayQueue, setReplayQueue] = useState<InstantsCard[]>([]);
  const [isReplayRound, setIsReplayRound] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [paused, setPaused] = useState<boolean>(prefersReduced);
  const [holding, setHolding] = useState(false);
  const [autoProgress, setAutoProgress] = useState(0);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [multiplier, setMultiplier] = useState<1 | 2 | 3 | 5>(1);
  const [understoodCount, setUnderstoodCount] = useState(0);
  const [replayedTotal, setReplayedTotal] = useState(0);
  const [totalSwipes, setTotalSwipes] = useState(0);
  const [finished, setFinished] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [xpPop, setXpPop] = useState<{ amount: number; combo: number; key: number }>({
    amount: 0,
    combo: 0,
    key: 0,
  });

  const startedAtRef = useRef<number>(Date.now());
  const savedRef = useRef<boolean>(false);

  const currentCard = queue[index] ?? null;
  const nextCard = queue[index + 1] ?? null;
  const subject = currentCard ? subjectById(currentCard.subjectId) : undefined;

  const personalCountInFeed = useMemo(
    () => queue.filter((c) => c.kind === 'golden_rule').length,
    [queue],
  );

  const finishSession = useCallback(
    (finalScore: number, finalUnderstood: number, finalSwipes: number, finalBestStreak: number) => {
      const elapsed = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      setDurationSec(elapsed);
      setFinished(true);
      if (savedRef.current) return;
      savedRef.current = true;
      const accuracy =
        finalSwipes > 0 ? Math.round((finalUnderstood / finalSwipes) * 100) : 100;
      const detail =
        userRules.length > 0 ? 'Kişisel Kurallar + ÖSYM' : 'ÖSYM Instants Karması';
      playSound('celebrate');
      triggerHaptic('success');
      void recordXpEvent('play_round');
      void GameScores.record({
        mode: 'instants',
        score: finalScore,
        accuracy,
        bestStreak: finalBestStreak,
        totalCards: Math.max(1, finalSwipes),
        durationSec: elapsed,
        detail,
      });
    },
    [userRules.length],
  );

  const handleRestart = useCallback(() => {
    const fresh = buildInstantsFeed(userRules, TRAP_STATEMENTS, MATCH_DECKS, DECK_SIZE);
    setQueue(fresh);
    setIndex(0);
    setOutcomes(Array.from({ length: fresh.length }, () => 'none'));
    setReplayQueue([]);
    setIsReplayRound(false);
    setRevealed(false);
    setPaused(prefersReduced);
    setHolding(false);
    setAutoProgress(0);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setMultiplier(1);
    setUnderstoodCount(0);
    setReplayedTotal(0);
    setTotalSwipes(0);
    setFinished(false);
    setDurationSec(0);
    startedAtRef.current = Date.now();
    savedRef.current = false;
  }, [prefersReduced, userRules]);

  const handleSwipeDecision = useCallback(
    (dir: PlaySwipeDir) => {
      if (finished || !currentCard) return;

      const understood = dir === 'right';
      const scored = scoreInstantsSwipe(streak, understood);
      const nextScore = score + scored.delta;
      const nextBest = Math.max(bestStreak, scored.nextStreak);
      const nextUnderstood = understoodCount + (understood ? 1 : 0);
      const nextSwipes = totalSwipes + 1;

      setScore(nextScore);
      setStreak(scored.nextStreak);
      setBestStreak(nextBest);
      setMultiplier(scored.multiplier);
      setUnderstoodCount(nextUnderstood);
      setTotalSwipes(nextSwipes);

      if (understood) {
        playSound(scored.nextStreak >= 3 ? 'combo' : 'correct', { combo: scored.nextStreak });
        triggerHaptic('success');
        setXpPop((prev) => ({
          amount: scored.delta,
          combo: scored.nextStreak,
          key: prev.key + 1,
        }));
      } else {
        playSound('wrong');
        triggerHaptic('error');
      }

      setOutcomes((prev) => {
        const copy = [...prev];
        if (index < copy.length) {
          copy[index] = understood ? 'right' : 'left';
        }
        return copy;
      });

      let nextReplay = replayQueue;
      if (!understood) {
        if (!replayQueue.some((item) => item.id === currentCard.id)) {
          nextReplay = [...replayQueue, currentCard];
          setReplayQueue(nextReplay);
        }
        setReplayedTotal((n) => n + 1);
      }

      const nextIdx = index + 1;
      setRevealed(false);
      setAutoProgress(0);

      if (nextIdx < queue.length) {
        setIndex(nextIdx);
      } else if (nextReplay.length > 0) {
        // Queue cards swiped left for immediate end-of-deck quick replay
        setQueue(nextReplay);
        setOutcomes(Array.from({ length: nextReplay.length }, () => 'none'));
        setReplayQueue([]);
        setIndex(0);
        setIsReplayRound(true);
      } else {
        finishSession(nextScore, nextUnderstood, nextSwipes, nextBest);
      }
    },
    [
      bestStreak,
      currentCard,
      finishSession,
      finished,
      index,
      queue.length,
      replayQueue,
      score,
      streak,
      totalSwipes,
      understoodCount,
    ],
  );

  const swipe = usePlaySwipe({
    disabled: finished || !currentCard,
    haptics,
    reduceMotion: prefersReduced,
    onSwipe: handleSwipeDecision,
    onTap: () => {
      if (!finished) {
        playSound('pop');
        setRevealed((r) => !r);
      }
    },
    onHoldChange: setHolding,
  });

  // Instagram-style auto-timer progress bar (disabled automatically under reduced motion)
  useEffect(() => {
    if (finished || !currentCard || prefersReduced || paused || holding || revealed || swipe.dragging) {
      return;
    }
    const tickMs = 100;
    const step = (100 * tickMs) / (CARD_AUTO_SECONDS * 1000);
    const timer = window.setInterval(() => {
      setAutoProgress((prev) => {
        const next = prev + step;
        if (next >= 100) {
          setRevealed(true);
          return 100;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [currentCard, finished, holding, paused, prefersReduced, revealed, swipe.dragging]);

  const { triggerSwipe } = swipe;

  // Keyboard support: ArrowLeft, ArrowRight, Space, P
  useEffect(() => {
    if (finished) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerSwipe('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerSwipe('right');
      } else if (e.key === ' ') {
        e.preventDefault();
        setRevealed((r) => !r);
      } else if ((e.key === 'p' || e.key === 'P') && !prefersReduced) {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, prefersReduced, triggerSwipe]);

  if (finished || !currentCard) {
    const accuracy = totalSwipes > 0 ? Math.round((understoodCount / totalSwipes) * 100) : 100;
    return (
      <div className="qm-play-stage qm-pop-in" data-testid="instants-summary">
        <ConfettiBurst active />
        <div className="qm-play-topbar">
          <FocusExit onExit={onBack} label="Oyunlara dön" />
          <div className="qm-play-hud-pills">
            <Badge tone="warning">+{XP_EVENT_AMOUNTS.play_round} XP</Badge>
            <Badge tone="success">
              <Icon name="trophy" size={13} />
              <span>Tamamlandı</span>
            </Badge>
          </div>
        </div>

        <Card glass className="qm-play-summary-card">
          <div className="qm-play-summary-head">
            <QuestMascot mood={bestStreak >= 3 ? 'fire' : 'cheer'} size={72} />
            <div>
              <h2 className="qm-play-summary-title">Tur Bitti</h2>
              {replayedTotal > 0 && (
                <p className="qm-play-summary-sub">{replayedTotal} kart pekiştirildi</p>
              )}
            </div>
          </div>

          <div className="qm-play-kpi-grid qm-stagger">
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Puan</span>
              <strong className="qm-play-kpi-val tabular">{score}</strong>
            </div>
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Doğruluk</span>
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

  const dragDir = swipe.activeDir;
  const glowOpacity = dragDir ? Math.min(1, swipe.progress) : 0;

  return (
    <div className="qm-play-stage qm-instants-shell qm-play-enter" data-testid="instants-viewer">
      {/* Top Story Navigation & Controls */}
      <div className="qm-play-topbar">
        <FocusExit onExit={onBack} label="Oyunlardan çık" />

        <div className="qm-play-hud-pills">
          <span className="qm-play-hud-pill tabular">
            {index + 1}/{queue.length}
          </span>
          <span
            className={`qm-play-hud-pill qm-play-hud-accent tabular ${streak >= 2 ? 'is-hot' : ''}`}
            data-testid="instants-streak"
          >
            <Icon name="flame" size={14} />
            <span>{streak}</span>
            {multiplier > 1 && <strong>×{multiplier}</strong>}
          </span>
          <span className="qm-play-hud-pill tabular">{score} p</span>
        </div>

        <div className="qm-play-topbar-right">
          <InfoTip text="Karta dokun cevabı gör. Sola kaydır tekrara al, sağa kaydır seriyi büyüt." />
          {!prefersReduced && (
            <Button
              variant="glass"
              size="sm"
              icon={paused ? 'play' : 'pause'}
              data-testid="instants-pause-btn"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Devam ettir' : 'Duraklat'}
            >
              {paused ? 'Devam' : 'Duraklat'}
            </Button>
          )}
          {isReplayRound && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => finishSession(score, understoodCount, totalSwipes, bestStreak)}
            >
              Bitir
            </Button>
          )}
        </div>
      </div>

      {/* Instagram Instants Segmented Story Progress Bars */}
      <div className="qm-story-segments" role="progressbar" aria-label="Instants kart ilerlemesi">
        {queue.map((item, i) => {
          const outcome = outcomes[i];
          const isCurrent = i === index;
          const fillPct =
            i < index
              ? 100
              : isCurrent
                ? revealed
                  ? 100
                  : prefersReduced
                    ? 35
                    : Math.min(100, autoProgress)
                : 0;
          const segClass =
            outcome === 'left'
              ? 'is-left'
              : outcome === 'right'
                ? 'is-right'
                : isCurrent
                  ? 'is-active'
                  : '';
          return (
            <div key={`${item.id}-${i}`} className="qm-story-seg-track">
              <div
                className={`qm-story-seg-fill ${segClass}`}
                style={{ width: `${fillPct}%` }}
              />
            </div>
          );
        })}
      </div>

      {/* Status micro-row */}
      <div className="qm-instants-subbar">
        {isReplayRound ? (
          <Badge tone="warning">
            <Icon name="repeat" size={12} />
            <span>Tekrar · {queue.length}</span>
          </Badge>
        ) : (
          <Badge tone="primary">
            <Icon name="sparkles" size={12} />
            <span>{personalCountInFeed > 0 ? `+${personalCountInFeed} Kural` : 'ÖSYM Karma'}</span>
          </Badge>
        )}

        {replayQueue.length > 0 && (
          <Badge tone="danger" data-testid="instants-replay-count">
            Tekrar: {replayQueue.length}
          </Badge>
        )}
      </div>

      {/* Vertical Liquid Glass Story Card Stack */}
      <div className="qm-instants-card-stage">
        <XpPop amount={xpPop.amount} combo={xpPop.combo} triggerKey={xpPop.key} />
        {nextCard && <div className="qm-instants-card-peek" aria-hidden="true" />}

        <div
          ref={swipe.cardRef}
          className={[
            'qm-instants-card',
            'qm-glass-card',
            dragDir === 'left' && glowOpacity > 0.1 ? 'glow-left' : '',
            dragDir === 'right' && glowOpacity > 0.1 ? 'glow-right' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={swipe.style}
          data-testid="instants-active-card"
          {...swipe.bind}
        >
          {/* Red / Emerald Swipe Stamps */}
          {dragDir && glowOpacity > 0.08 && (
            <div
              className={`qm-play-stamp ${dragDir === 'right' ? 'stamp-right' : 'stamp-left'}`}
              style={{ opacity: glowOpacity }}
              aria-hidden="true"
            >
              {dragDir === 'right' ? 'ANLADIM ✓' : 'HÂLÂ ANLAMADIM'}
            </div>
          )}

          {/* Card Meta Badges */}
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
                {currentCard.exam} · {currentCard.subjectName}
              </span>
            </Badge>
            <Badge tone={currentCard.kind === 'golden_rule' ? 'warning' : 'neutral'}>
              {currentCard.sourceBadge}
            </Badge>
          </div>

          {/* Front Prompt Area */}
          <div className="qm-instants-card-body">
            <span className="qm-instants-prompt-kicker">{currentCard.promptLabel}</span>
            <p className="qm-instants-front-text">{currentCard.frontText}</p>
            {currentCard.frontHint && !revealed && (
              <p className="qm-instants-front-hint">{currentCard.frontHint}</p>
            )}

            {/* Revealed Answer Glass Panel */}
            {revealed ? (
              <div
                className={`qm-instants-answer-box ${
                  currentCard.kind === 'trap'
                    ? currentCard.isTrue
                      ? 'answer-true'
                      : 'answer-trap'
                    : 'answer-neutral'
                }`}
                data-testid="instants-answer-panel"
              >
                <div className="qm-instants-answer-head">
                  <Icon
                    name={
                      currentCard.kind === 'trap'
                        ? currentCard.isTrue
                          ? 'check-circle'
                          : 'x-circle'
                        : 'lightbulb'
                    }
                    size={16}
                  />
                  <strong>{currentCard.answerTitle}</strong>
                  {currentCard.tag && <span className="qm-instants-tag-pill">{currentCard.tag}</span>}
                </div>
                <p className="qm-instants-answer-text">{currentCard.backText}</p>
              </div>
            ) : (
              <div className="qm-instants-tap-cue">
                <Icon name="eye" size={16} />
                <span>Cevabı gör</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tactile Bottom Controls (Swipe Left / Reveal / Swipe Right) */}
      <div className="qm-instants-actions">
        <button
          type="button"
          className="qm-play-decision-btn is-left qm-press"
          data-testid="instants-swipe-left"
          onClick={() => swipe.triggerSwipe('left')}
        >
          <Icon name="arrow-left" size={18} />
          <span className="qm-play-decision-copy">
            <strong>Tekrar</strong>
          </span>
        </button>

        <Button
          variant="glass"
          size="md"
          icon={revealed ? 'eye-off' : 'eye'}
          data-testid="instants-reveal-btn"
          className="qm-instants-flip-btn"
          onClick={() => setRevealed((r) => !r)}
        >
          {revealed ? 'Gizle' : 'Cevap'}
        </Button>

        <button
          type="button"
          className="qm-play-decision-btn is-right qm-press"
          data-testid="instants-swipe-right"
          onClick={() => swipe.triggerSwipe('right')}
        >
          <span className="qm-play-decision-copy">
            <strong>Anladım</strong>
          </span>
          <Icon name="arrow-right" size={18} />
        </button>
      </div>
    </div>
  );
}
