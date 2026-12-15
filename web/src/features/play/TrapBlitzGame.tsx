import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameScores } from '../../core/db/repos';
import { recordXpEvent, XP_EVENT_AMOUNTS } from '../../core/quests';
import { playSound, triggerHaptic } from '../../core/sound';
import { subjectById } from '../../core/taxonomy/subjects';
import { Badge, Button, Card, ConfettiBurst, FocusExit, Icon, InfoTip, ProgressBar, QuestMascot, SegmentedControl, XpPop } from '../../ui';
import { TRAP_STATEMENTS, type TrapStatement } from './knowledgeBank';
import {
  buildTrapBlitzQueue,
  filterTrapStatements,
  scoreTrapBlitzAnswer,
  type TrapExamFilter,
} from './playEngine';
import { usePlaySwipe, type PlaySwipeDir } from './usePlaySwipe';

export interface TrapBlitzGameProps {
  haptics: boolean;
  reduceMotion: boolean;
  onBack(): void;
}

const SPRINT_DURATION_SEC = 60;

interface FeedbackBanner {
  statement: TrapStatement;
  wasCorrect: boolean;
  delta: number;
  multiplier: 1 | 2 | 3;
}

const FILTER_LABELS: Record<TrapExamFilter, string> = {
  ALL: 'Tümü',
  TYT: 'TYT',
  AYT: 'AYT',
};

export function TrapBlitzGame({ haptics, reduceMotion, onBack }: TrapBlitzGameProps) {
  const [examFilter, setExamFilter] = useState<TrapExamFilter>('ALL');
  const [queue, setQueue] = useState<TrapStatement[]>(() =>
    buildTrapBlitzQueue(TRAP_STATEMENTS, 'ALL'),
  );
  const [index, setIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(SPRINT_DURATION_SEC);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [multiplier, setMultiplier] = useState<1 | 2 | 3>(1);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [missed, setMissed] = useState<TrapStatement[]>([]);
  const [finished, setFinished] = useState(false);
  const [xpPop, setXpPop] = useState<{ amount: number; combo: number; key: number }>({
    amount: 0,
    combo: 0,
    key: 0,
  });

  const savedRef = useRef(false);
  const latestStatsRef = useRef({
    score: 0,
    correctCount: 0,
    answeredCount: 0,
    bestStreak: 0,
    timeLeft: SPRINT_DURATION_SEC,
    examFilter: 'ALL' as TrapExamFilter,
  });

  latestStatsRef.current = {
    score,
    correctCount,
    answeredCount,
    bestStreak,
    timeLeft,
    examFilter,
  };

  const counts = useMemo(
    () => ({
      ALL: TRAP_STATEMENTS.length,
      TYT: filterTrapStatements(TRAP_STATEMENTS, 'TYT').length,
      AYT: filterTrapStatements(TRAP_STATEMENTS, 'AYT').length,
    }),
    [],
  );

  const currentTrap = queue[index] ?? null;
  const nextTrap = queue[index + 1] ?? null;
  const subject = currentTrap ? subjectById(currentTrap.subjectId) : undefined;

  const persistAndFinish = useCallback(() => {
    setFinished(true);
    if (savedRef.current) return;
    savedRef.current = true;
    const s = latestStatsRef.current;
    const accuracy =
      s.answeredCount > 0 ? Math.round((s.correctCount / s.answeredCount) * 100) : 0;
    const durationSec = Math.max(1, SPRINT_DURATION_SEC - s.timeLeft);
    playSound('celebrate');
    triggerHaptic('success');
    void recordXpEvent('play_round');
    void GameScores.record({
      mode: 'trap_blitz',
      score: s.score,
      accuracy,
      bestStreak: s.bestStreak,
      totalCards: s.answeredCount,
      durationSec,
      detail: `${FILTER_LABELS[s.examFilter]} Tuzak Sprinti`,
    });
  }, []);

  const startRound = useCallback((nextFilter: TrapExamFilter) => {
    setExamFilter(nextFilter);
    setQueue(buildTrapBlitzQueue(TRAP_STATEMENTS, nextFilter));
    setIndex(0);
    setTimeLeft(SPRINT_DURATION_SEC);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setMultiplier(1);
    setCorrectCount(0);
    setAnsweredCount(0);
    setFeedback(null);
    setMissed([]);
    setFinished(false);
    savedRef.current = false;
  }, []);

  // 60-second sprint countdown
  useEffect(() => {
    if (finished) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [finished, examFilter]);

  useEffect(() => {
    if (timeLeft === 0 && !finished) {
      persistAndFinish();
    }
  }, [finished, persistAndFinish, timeLeft]);

  const evaluateAnswer = useCallback(
    (dir: PlaySwipeDir) => {
      if (finished || !currentTrap) return;
      const pickedTrue = dir === 'right';
      const isCorrect = pickedTrue === currentTrap.isTrue;
      const scored = scoreTrapBlitzAnswer(streak, isCorrect);

      setScore((prev) => prev + scored.delta);
      setStreak(scored.nextStreak);
      setBestStreak((prev) => Math.max(prev, scored.nextStreak));
      setMultiplier(scored.multiplier);
      setAnsweredCount((prev) => prev + 1);
      if (isCorrect) {
        setCorrectCount((prev) => prev + 1);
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
        setMissed((prev) =>
          prev.some((m) => m.id === currentTrap.id) ? prev : [...prev, currentTrap],
        );
      }

      setFeedback({
        statement: currentTrap,
        wasCorrect: isCorrect,
        delta: scored.delta,
        multiplier: scored.multiplier,
      });

      const nextIdx = index + 1;
      if (nextIdx < queue.length) {
        setIndex(nextIdx);
      } else {
        // Reshuffle seamlessly if student sweeps the entire deck within 60s
        setQueue(buildTrapBlitzQueue(TRAP_STATEMENTS, examFilter));
        setIndex(0);
      }
    },
    [currentTrap, examFilter, finished, index, queue.length, streak],
  );

  const swipe = usePlaySwipe({
    disabled: finished || !currentTrap,
    haptics,
    reduceMotion,
    onSwipe: evaluateAnswer,
  });

  const { triggerSwipe } = swipe;

  // Keyboard shortcuts: ArrowLeft = Tuzak (false), ArrowRight = Doğru (true)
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, triggerSwipe]);

  if (finished) {
    const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
    return (
      <div className="qm-play-stage qm-pop-in" data-testid="trap-blitz-summary">
        <ConfettiBurst active />
        <div className="qm-play-topbar">
          <FocusExit onExit={onBack} label="Oyunlara dön" />
          <div className="qm-play-hud-pills">
            <Badge tone="warning">+{XP_EVENT_AMOUNTS.play_round} XP</Badge>
            <Badge tone="success">
              <Icon name="zap" size={13} />
              <span>Sprint Bitti</span>
            </Badge>
          </div>
        </div>

        <Card glass className="qm-play-summary-card">
          <div className="qm-play-summary-head">
            <QuestMascot mood={bestStreak >= 3 ? 'fire' : 'cheer'} size={72} />
            <div>
              <h2 className="qm-play-summary-title">
                {answeredCount > 0 ? `${correctCount} / ${answeredCount}` : 'Tamamlandı'}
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
              <span className="qm-play-kpi-label">Yanıt</span>
              <strong className="qm-play-kpi-val tabular">{answeredCount}</strong>
            </div>
          </div>

          <div className="qm-play-summary-actions">
            <Button variant="primary" icon="refresh" onClick={() => startRound(examFilter)}>
              Tekrar Oyna
            </Button>
            <Button variant="glass" icon="gamepad" onClick={onBack}>
              Oyunlar
            </Button>
          </div>
        </Card>

        {missed.length > 0 && (
          <Card className="qm-play-review-list">
            <h3 className="qm-play-section-heading">
              Kaçanlar ({missed.length})
            </h3>
            <div className="qm-play-missed-items">
              {missed.map((item) => (
                <div key={item.id} className="qm-play-missed-item">
                  <div className="qm-play-missed-meta">
                    <Badge tone={item.isTrue ? 'success' : 'danger'}>
                      {item.isTrue ? 'Doğru' : 'Tuzak'}
                    </Badge>
                    <Badge tone="neutral">
                      {item.exam} · {item.subject}
                    </Badge>
                  </div>
                  <p className="qm-play-missed-stmt">{item.statement}</p>
                  <p className="qm-play-missed-exp">{item.explanation}</p>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    );
  }

  const dragDir = swipe.activeDir;
  const glowOpacity = dragDir ? Math.min(1, swipe.progress) : 0;
  const urgentClass = timeLeft <= 10 ? 'is-danger' : timeLeft <= 20 ? 'is-warn' : '';

  return (
    <div className="qm-play-stage qm-play-enter" data-testid="trap-blitz-screen">
      {/* Top Bar */}
      <div className="qm-play-topbar">
        <FocusExit onExit={onBack} label="Oyunlardan çık" />

        <div className="qm-play-hud-pills">
          <span className={`qm-play-hud-pill tabular ${urgentClass}`} data-testid="trap-timer">
            <Icon name="clock" size={14} />
            <strong>{timeLeft} sn</strong>
          </span>
          <span
            className={`qm-play-hud-pill qm-play-hud-accent tabular ${streak >= 2 ? 'is-hot' : ''}`}
            data-testid="trap-streak"
          >
            <Icon name="flame" size={14} />
            <span>{streak}</span>
            {multiplier > 1 && <strong>×{multiplier}</strong>}
          </span>
          <span className="qm-play-hud-pill tabular" data-testid="trap-score">
            {score} p
          </span>
        </div>

        <div className="qm-play-topbar-right">
          <InfoTip text="İfade doğruysa sağa, ÖSYM tuzağıysa sola kaydır veya dokun." />
          <Button variant="glass" size="sm" onClick={persistAndFinish} data-testid="trap-finish-btn">
            Bitir
          </Button>
        </div>
      </div>

      {/* Timer bar + Exam Filter */}
      <div className="qm-trap-controls">
        <ProgressBar value={timeLeft} max={SPRINT_DURATION_SEC} ariaLabel="Kalan süre" />
        <SegmentedControl<TrapExamFilter>
          ariaLabel="Sınav filtresi"
          fullWidth
          value={examFilter}
          onChange={startRound}
          options={[
            { value: 'ALL', label: `Tümü (${counts.ALL})` },
            { value: 'TYT', label: `TYT (${counts.TYT})` },
            { value: 'AYT', label: `AYT (${counts.AYT})` },
          ]}
        />
      </div>

      {/* Instant 1-line learning feedback toast/banner on every answer */}
      {feedback && (
        <div
          className={`qm-trap-feedback ${feedback.wasCorrect ? 'is-correct' : 'is-wrong'}`}
          role="status"
          aria-live="polite"
          data-testid="trap-feedback-banner"
        >
          <div className="qm-trap-feedback-head">
            <Icon name={feedback.wasCorrect ? 'check-circle' : 'x-circle'} size={16} />
            <strong>
              {feedback.wasCorrect
                ? `Doğru! +${feedback.delta} puan${feedback.multiplier > 1 ? ` (×${feedback.multiplier})` : ''}`
                : 'Tuzak yakaladı — Hemen öğren:'}
            </strong>
          </div>
          <p className="qm-trap-feedback-text">{feedback.statement.explanation}</p>
        </div>
      )}

      {/* Swipeable Trap Statement Glass Card */}
      {currentTrap && (
        <div className="qm-instants-card-stage qm-trap-card-stage">
          <XpPop amount={xpPop.amount} combo={xpPop.combo} triggerKey={xpPop.key} />
          {nextTrap && <div className="qm-instants-card-peek" aria-hidden="true" />}

          <div
            ref={swipe.cardRef}
            className={[
              'qm-instants-card',
              'qm-trap-card',
              'qm-glass-card',
              dragDir === 'left' && glowOpacity > 0.1 ? 'glow-left' : '',
              dragDir === 'right' && glowOpacity > 0.1 ? 'glow-right' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={swipe.style}
            data-testid="trap-blitz-card"
            {...swipe.bind}
          >
            {dragDir && glowOpacity > 0.08 && (
              <div
                className={`qm-play-stamp ${dragDir === 'right' ? 'stamp-right' : 'stamp-left'}`}
                style={{ opacity: glowOpacity }}
                aria-hidden="true"
              >
                {dragDir === 'right' ? 'DOĞRU ✓' : 'TUZAK! ✕'}
              </div>
            )}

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
                  {currentTrap.exam} · {currentTrap.subject}
                </span>
              </Badge>
              <Badge tone="warning">{currentTrap.trapTag}</Badge>
            </div>

            <div className="qm-instants-card-body">
              <p className="qm-trap-statement">{currentTrap.statement}</p>
            </div>
          </div>
        </div>
      )}

      {/* Huge Tactile Decision Buttons */}
      <div className="qm-trap-actions">
        <button
          type="button"
          className="qm-play-decision-btn qm-trap-big-btn is-left qm-press"
          data-testid="trap-btn-false"
          onClick={() => swipe.triggerSwipe('left')}
        >
          <Icon name="x-circle" size={22} />
          <span className="qm-play-decision-copy">
            <strong>Tuzak</strong>
          </span>
        </button>

        <button
          type="button"
          className="qm-play-decision-btn qm-trap-big-btn is-right qm-press"
          data-testid="trap-btn-true"
          onClick={() => swipe.triggerSwipe('right')}
        >
          <span className="qm-play-decision-copy">
            <strong>Doğru</strong>
          </span>
          <Icon name="check-circle" size={22} />
        </button>
      </div>
    </div>
  );
}
