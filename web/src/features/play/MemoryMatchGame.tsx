import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameScores } from '../../core/db/repos';
import { platform } from '../../core/platform';
import { recordXpEvent, XP_EVENT_AMOUNTS } from '../../core/quests';
import { playSound, triggerHaptic } from '../../core/sound';
import { formatDuration } from '../../core/time';
import { Badge, Button, Card, Chip, ConfettiBurst, FocusExit, Icon, InfoTip, QuestMascot, XpPop } from '../../ui';
import { MATCH_DECKS, type MatchDeck } from './knowledgeBank';
import {
  computeMatchRoundScore,
  drawMatchRound,
  type MatchRound,
  type MatchTile,
} from './playEngine';

export interface MemoryMatchGameProps {
  haptics: boolean;
  onBack(): void;
}

const PAIRS_PER_ROUND = 5;

export function MemoryMatchGame({ haptics, onBack }: MemoryMatchGameProps) {
  const [activeDeckId, setActiveDeckId] = useState<string>(MATCH_DECKS[0].id);
  const activeDeck: MatchDeck = useMemo(
    () => MATCH_DECKS.find((d) => d.id === activeDeckId) ?? MATCH_DECKS[0],
    [activeDeckId],
  );

  const [seenPairIds, setSeenPairIds] = useState<Set<string>>(() => new Set());
  const [round, setRound] = useState<MatchRound>(() => drawMatchRound(MATCH_DECKS[0], PAIRS_PER_ROUND));
  const [selectedLeft, setSelectedLeft] = useState<MatchTile | null>(null);
  const [selectedRight, setSelectedRight] = useState<MatchTile | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(() => new Set());
  const [mismatchIds, setMismatchIds] = useState<{ leftId: string; rightId: string } | null>(null);
  const [lastHint, setLastHint] = useState<string | null>(null);

  const [mistakes, setMistakes] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [finished, setFinished] = useState(false);
  const [xpPop, setXpPop] = useState<{ amount: number; combo: number; key: number }>({
    amount: 0,
    combo: 0,
    key: 0,
  });

  const savedRef = useRef(false);
  const mismatchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current != null) window.clearTimeout(mismatchTimerRef.current);
    };
  }, []);

  // Round stopwatch
  useEffect(() => {
    if (finished) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [finished, round]);

  const startDeckRound = useCallback((deck: MatchDeck, excludeIds?: Set<string>) => {
    if (mismatchTimerRef.current != null) window.clearTimeout(mismatchTimerRef.current);
    const nextExclude = excludeIds ?? new Set<string>();
    const nextRound = drawMatchRound(deck, PAIRS_PER_ROUND, nextExclude);
    setActiveDeckId(deck.id);
    setRound(nextRound);
    setSeenPairIds(excludeIds ? nextExclude : new Set());
    setSelectedLeft(null);
    setSelectedRight(null);
    setMatchedIds(new Set());
    setMismatchIds(null);
    setLastHint(null);
    setMistakes(0);
    setStreak(0);
    setBestStreak(0);
    setElapsedSec(0);
    setFinished(false);
    savedRef.current = false;
  }, []);

  const evaluatePair = useCallback(
    (left: MatchTile, right: MatchTile) => {
      if (left.pairId === right.pairId) {
        if (haptics) platform.haptic('success');
        const nextMatched = new Set(matchedIds);
        nextMatched.add(left.pairId);
        const nextStreak = streak + 1;
        const nextBest = Math.max(bestStreak, nextStreak);
        const isRoundComplete = nextMatched.size >= round.pairs.length;
        if (isRoundComplete) {
          playSound('celebrate');
        } else {
          playSound(nextStreak >= 3 ? 'combo' : 'correct', { combo: nextStreak });
        }
        triggerHaptic('success');
        setXpPop((prev) => ({
          amount: 10 * Math.min(3, nextStreak),
          combo: nextStreak,
          key: prev.key + 1,
        }));
        setMatchedIds(nextMatched);
        setStreak(nextStreak);
        setBestStreak(nextBest);
        setSelectedLeft(null);
        setSelectedRight(null);
        setMismatchIds(null);
        setLastHint(
          left.hint
            ? `${left.text} ↔ ${right.text} (${left.hint})`
            : `${left.text} ↔ ${right.text}`,
        );

        if (isRoundComplete) {
          setFinished(true);
          const nextSeen = new Set(seenPairIds);
          for (const p of round.pairs) nextSeen.add(p.id);
          setSeenPairIds(nextSeen);

          if (!savedRef.current) {
            savedRef.current = true;
            const duration = Math.max(1, elapsedSec);
            const { score, accuracy } = computeMatchRoundScore(
              round.pairs.length,
              mistakes,
              duration,
            );
            void recordXpEvent('play_round');
            void GameScores.record({
              mode: 'memory_match',
              score,
              accuracy,
              bestStreak: nextBest,
              totalCards: round.pairs.length,
              durationSec: duration,
              detail: activeDeck.title,
            });
          }
        }
      } else {
        if (haptics) platform.haptic('warning');
        playSound('wrong');
        triggerHaptic('error');
        setMistakes((m) => m + 1);
        setStreak(0);
        setMismatchIds({ leftId: left.id, rightId: right.id });
        if (mismatchTimerRef.current != null) window.clearTimeout(mismatchTimerRef.current);
        mismatchTimerRef.current = window.setTimeout(() => {
          setMismatchIds(null);
          setSelectedLeft(null);
          setSelectedRight(null);
        }, 380);
      }
    },
    [
      activeDeck.title,
      bestStreak,
      elapsedSec,
      haptics,
      matchedIds,
      mistakes,
      round.pairs,
      seenPairIds,
      streak,
    ],
  );

  const handleTileTap = useCallback(
    (tile: MatchTile) => {
      if (finished || matchedIds.has(tile.pairId) || mismatchIds) return;
      if (tile.side === 'left') {
        if (selectedLeft?.id === tile.id) {
          setSelectedLeft(null);
          return;
        }
        setSelectedLeft(tile);
        if (selectedRight) {
          evaluatePair(tile, selectedRight);
        } else {
          playSound('tap');
          triggerHaptic('light');
        }
      } else {
        if (selectedRight?.id === tile.id) {
          setSelectedRight(null);
          return;
        }
        setSelectedRight(tile);
        if (selectedLeft) {
          evaluatePair(selectedLeft, tile);
        } else {
          playSound('tap');
          triggerHaptic('light');
        }
      }
    },
    [evaluatePair, finished, matchedIds, mismatchIds, selectedLeft, selectedRight],
  );

  const liveStats = useMemo(
    () => computeMatchRoundScore(matchedIds.size, mistakes, elapsedSec),
    [elapsedSec, matchedIds.size, mistakes],
  );

  const unseenCount = useMemo(
    () => activeDeck.pairs.filter((p) => !seenPairIds.has(p.id)).length,
    [activeDeck.pairs, seenPairIds],
  );

  return (
    <div className="qm-play-stage qm-play-enter" data-testid="memory-match-screen">
      {/* Top Bar */}
      <div className="qm-play-topbar">
        <FocusExit onExit={onBack} label="Oyunlardan çık" />

        <div className="qm-play-hud-pills">
          <span className="qm-play-hud-pill tabular" data-testid="match-timer">
            <Icon name="clock" size={14} />
            <span>{formatDuration(elapsedSec * 1000)}</span>
          </span>
          <span className="qm-play-hud-pill tabular" data-testid="match-progress">
            {matchedIds.size}/{round.pairs.length}
          </span>
          {streak >= 2 && (
            <span className="qm-play-hud-pill qm-play-hud-accent is-hot tabular">
              <Icon name="flame" size={14} />
              <span>{streak}x</span>
            </span>
          )}
          <span className="qm-play-hud-pill tabular">Hata: {mistakes}</span>
        </div>

        <div className="qm-play-topbar-right">
          <InfoTip text="Sol ve sağ sütundaki doğru eşleri sırayla dokunarak birleştir." />
          <Button
            variant="glass"
            size="sm"
            icon="refresh"
            onClick={() => startDeckRound(activeDeck)}
          >
            Karıştır
          </Button>
        </div>
      </div>

      {/* 5-Deck Picker Chips */}
      <div className="qm-match-deck-picker" role="tablist" aria-label="Eşleştirme desteleri">
        {MATCH_DECKS.map((deck) => (
          <Chip
            key={deck.id}
            selected={deck.id === activeDeck.id}
            tone="info"
            data-testid={`match-deck-${deck.id}`}
            onClick={() => startDeckRound(deck)}
          >
            <span>{deck.exam}</span>
            <span>·</span>
            <span>{deck.title}</span>
          </Chip>
        ))}
      </div>

      {finished ? (
        <Card glass className="qm-play-summary-card qm-pop-in" data-testid="memory-match-summary">
          <ConfettiBurst active />
          <div className="qm-play-summary-head">
            <QuestMascot mood={mistakes === 0 ? 'fire' : 'cheer'} size={72} />
            <div>
              <h2 className="qm-play-summary-title">{activeDeck.title}</h2>
              <Badge tone="warning">+{XP_EVENT_AMOUNTS.play_round} XP</Badge>
            </div>
          </div>

          <div className="qm-play-kpi-grid qm-stagger">
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Puan</span>
              <strong className="qm-play-kpi-val tabular">{liveStats.score}</strong>
            </div>
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Doğruluk</span>
              <strong className="qm-play-kpi-val tabular">%{liveStats.accuracy}</strong>
            </div>
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Seri</span>
              <strong className="qm-play-kpi-val tabular qm-accent-ink">{bestStreak}</strong>
            </div>
            <div className="qm-play-kpi">
              <span className="qm-play-kpi-label">Süre</span>
              <strong className="qm-play-kpi-val tabular">{formatDuration(elapsedSec * 1000)}</strong>
            </div>
          </div>

          <div className="qm-match-summary-pairs">
            {round.pairs.map((p) => (
              <div key={p.id} className="qm-match-summary-row">
                <strong>{p.left}</strong>
                <span className="qm-match-arrow">↔</span>
                <span>{p.right}</span>
              </div>
            ))}
          </div>

          <div className="qm-play-summary-actions">
            {unseenCount >= PAIRS_PER_ROUND ? (
              <Button
                variant="primary"
                icon="play"
                onClick={() => startDeckRound(activeDeck, seenPairIds)}
              >
                Devam Et
              </Button>
            ) : (
              <Button
                variant="primary"
                icon="refresh"
                onClick={() => startDeckRound(activeDeck)}
              >
                Tekrar Oyna
              </Button>
            )}
            <Button variant="glass" icon="gamepad" onClick={onBack}>
              Oyunlar
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {/* Deck title + last match feedback */}
          <div className="qm-match-banner">
            <h2 className="qm-match-deck-title">{activeDeck.title}</h2>
            {lastHint && (
              <Badge tone="success" className="qm-match-last-pill">
                <Icon name="check" size={12} />
                <span>{lastHint}</span>
              </Badge>
            )}
          </div>

          {/* 5-Pair (10-Tile) Two-Column Board */}
          <div className="qm-match-board-wrap">
            <XpPop amount={xpPop.amount} combo={xpPop.combo} triggerKey={xpPop.key} />
            <div className="qm-match-board" data-testid="memory-match-board">
            <div className="qm-match-col">
              <div className="qm-match-col-head">{activeDeck.leftLabel}</div>
              {round.leftTiles.map((tile) => {
                const isMatched = matchedIds.has(tile.pairId);
                const isSelected = selectedLeft?.id === tile.id;
                const isMismatch = mismatchIds?.leftId === tile.id;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    disabled={isMatched}
                    data-testid={`match-tile-${tile.id}`}
                    data-pair-id={tile.pairId}
                    className={[
                      'qm-match-tile',
                      isMatched ? 'is-matched' : '',
                      isSelected ? 'is-selected' : '',
                      isMismatch ? 'is-mismatch' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => handleTileTap(tile)}
                  >
                    <span className="qm-match-tile-text">{tile.text}</span>
                    {isMatched && <Icon name="check-circle" size={16} />}
                  </button>
                );
              })}
            </div>

            <div className="qm-match-col">
              <div className="qm-match-col-head">{activeDeck.rightLabel}</div>
              {round.rightTiles.map((tile) => {
                const isMatched = matchedIds.has(tile.pairId);
                const isSelected = selectedRight?.id === tile.id;
                const isMismatch = mismatchIds?.rightId === tile.id;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    disabled={isMatched}
                    data-testid={`match-tile-${tile.id}`}
                    data-pair-id={tile.pairId}
                    className={[
                      'qm-match-tile',
                      isMatched ? 'is-matched' : '',
                      isSelected ? 'is-selected' : '',
                      isMismatch ? 'is-mismatch' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => handleTileTap(tile)}
                  >
                    <span className="qm-match-tile-text">{tile.text}</span>
                    {isMatched && <Icon name="check-circle" size={16} />}
                  </button>
                );
              })}
            </div>
          </div>
          </div>
        </>
      )}
    </div>
  );
}
