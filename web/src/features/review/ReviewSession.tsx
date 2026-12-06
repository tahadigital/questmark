import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SocraticPanel, type SocraticResult } from '../../ai/ui/SocraticPanel';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import { decodeDeckOptions } from '../../core/db/query';
import { Denemeler, Questions, Reviews, Sessions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { useSettings } from '../../core/settings';
import { recordStreakActivity } from '../../core/streak';
import { CHOICE_LIST } from '../../core/taxonomy/labels';
import type { Choice, DeckOptions, ErrorType, Question, SwipeDir, Understanding } from '../../core/types';
import { applyReviewOutcome, buildDeck, dueTodayOptions, priorityOf, type DeckCard } from '../../scheduler';
import { Button, ConfirmDialog, EmptyState, Icon, IconButton, ProgressBar } from '../../ui';
import { consumePendingReviewQuestionIds, readReviewIdsFromHash } from './pendingReviewIds';
import { PressureTimer } from './PressureTimer';
import { SessionSummary } from './SessionSummary';
import { useSessionStore } from './sessionStore';
import { Stage2Sheet } from './Stage2Sheet';
import { SwipeCard } from './SwipeCard';
import { useSwipe } from './useSwipe';
import './review.css';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export interface ReviewSessionProps {
  encodedOptions?: string;
}

export function ReviewSession({ encodedOptions }: ReviewSessionProps): JSX.Element {
  const settings = useSettings();
  const store = useSessionStore();
  const [denemeNames, setDenemeNames] = useState<Map<string, string>>(() => new Map());
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const committingRef = useRef(false);
  const explicitIdsRef = useRef<string[] | null>(null);
  const streakRecordedSessionRef = useRef<string | null>(null);

  const deckOptions: DeckOptions = useMemo(
    () => decodeDeckOptions(encodedOptions) ?? dueTodayOptions(30),
    [encodedOptions],
  );

  // Load deck & start persistent session
  const loadDeck = useCallback(
    async (opts: DeckOptions, explicitCards?: DeckCard[]) => {
      store.reset();
      let resolvedCards = explicitCards;
      if (!resolvedCards && explicitIdsRef.current && explicitIdsRef.current.length > 0) {
        const fetched = await db.questions.bulkGet(explicitIdsRef.current);
        const now = Date.now();
        const active = fetched.filter(
          (q): q is Question => q !== undefined && q.deletedAt === null && q.archived === 0,
        );
        if (active.length > 0) {
          resolvedCards = active.map((question) => ({
            question,
            isBlindSpot: false,
            priority: priorityOf(question, now),
            reason: 'Mini deneme yanlışı',
          }));
        }
      }
      const [cards, denemeList] = await Promise.all([
        resolvedCards ? Promise.resolve(resolvedCards) : buildDeck(opts),
        Denemeler.list(),
      ]);
      setDenemeNames(new Map(denemeList.map((d) => [d.id, d.name])));
      const session = await Sessions.start(opts);
      useSessionStore.getState().startLoaded(session.id, opts, cards);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    explicitIdsRef.current = consumePendingReviewQuestionIds() ?? readReviewIdsFromHash();
    void loadDeck(deckOptions);
    return () => {
      useSessionStore.getState().reset();
    };
  }, [deckOptions, loadDeck]);

  // Credit daily streak once when a review session completes and shows SessionSummary
  useEffect(() => {
    if (
      store.stage === 'summary' &&
      store.sessionId &&
      store.stats.total > 0 &&
      streakRecordedSessionRef.current !== store.sessionId
    ) {
      streakRecordedSessionRef.current = store.sessionId;
      void recordStreakActivity('review');
    }
  }, [store.stage, store.sessionId, store.stats.total]);

  const currentCard: DeckCard | undefined = store.cards[store.index];
  const nextCards = store.cards.slice(store.index + 1, store.index + 3);

  const handleUndo = useCallback(async () => {
    const entry = useSessionStore.getState().popUndo();
    if (!entry) return;
    if (entry.logId) {
      await Reviews.undo(entry.logId);
      const fresh = await Questions.get(entry.card.question.id);
      if (fresh) {
        useSessionStore.getState().patchCardQuestion(fresh.id, fresh);
      }
    }
    toast('Son işlem geri alındı', 'info');
  }, []);

  const commitFinalUnderstanding = useCallback(
    async (understanding: Understanding, extraErrorType: ErrorType | null) => {
      if (committingRef.current) return;
      const state = useSessionStore.getState();
      const card = state.cards[state.index];
      if (!card || !state.sessionId) return;

      committingRef.current = true;
      try {
        const outcome = state.pendingOutcome ?? 'solved';
        const durationMs = Math.max(500, Date.now() - state.cardStartedAt);
        const errorType = extraErrorType ?? state.socraticErrorType;

        const applied = applyReviewOutcome(
          card.question,
          {
            sessionId: state.sessionId,
            outcome,
            understanding,
            hintLevel: state.hintLevel,
            solvedAfterHint: state.solvedAfterHint,
            solutionAssisted: state.solutionAssisted,
            durationMs,
            isBlindSpot: card.isBlindSpot,
            errorType,
          },
          settings,
        );

        await Reviews.log(applied.log, {
          srs: applied.nextSrs,
          mastery: applied.nextMastery,
          errorTypes: applied.nextErrorTypes,
          bookmarked: applied.nextBookmarked,
          stuckCount: applied.nextStuckCount,
        });

        state.patchCardQuestion(card.question.id, {
          srs: applied.nextSrs,
          mastery: applied.nextMastery,
          errorTypes: applied.nextErrorTypes,
          bookmarked: applied.nextBookmarked,
          stuckCount: applied.nextStuckCount,
        });

        if (applied.blindSpotCaught) {
          toast('Kör nokta yakalandı 🎯', 'info', {
            label: 'Geri al',
            run: () => void handleUndo(),
          });
        }

        const { finished, finalStats } = state.advanceAfterCommit({
          logId: applied.log.id,
          outcome,
          understanding: applied.decision.effectiveUnderstanding,
          durationMs,
          blindSpotChecked: card.isBlindSpot,
          blindSpotCaught: applied.blindSpotCaught,
        });

        if (finished && state.sessionId) {
          await Sessions.end(state.sessionId, finalStats);
        }
      } finally {
        committingRef.current = false;
      }
    },
    [settings, handleUndo],
  );

  const handleBookmarkAction = useCallback(async () => {
    if (committingRef.current) return;
    const state = useSessionStore.getState();
    const card = state.cards[state.index];
    if (!card || !state.sessionId) return;

    committingRef.current = true;
    try {
      const wasBookmarked = card.question.bookmarked === 1;
      const durationMs = Math.max(300, Date.now() - state.cardStartedAt);

      if (wasBookmarked) {
        // Toggle off bookmark with clean Undo
        await Questions.update(card.question.id, { bookmarked: 0 });
        state.patchCardQuestion(card.question.id, { bookmarked: 0 });
        toast('Kitap seçkisinden çıkarıldı', 'info', {
          label: 'Geri al',
          run: () => {
            void Questions.update(card.question.id, { bookmarked: 1 });
            useSessionStore.getState().patchCardQuestion(card.question.id, { bookmarked: 1 });
          },
        });
        if (!settings.swipeUpContinues) {
          const { finished, finalStats } = state.advanceAfterCommit({
            logId: null,
            outcome: 'bookmark',
            understanding: null,
            durationMs,
            blindSpotChecked: false,
            blindSpotCaught: false,
          });
          if (finished && state.sessionId) {
            await Sessions.end(state.sessionId, finalStats);
          }
        }
        return;
      }

      const applied = applyReviewOutcome(
        card.question,
        {
          sessionId: state.sessionId,
          outcome: 'bookmark',
          understanding: null,
          hintLevel: 0,
          durationMs,
          isBlindSpot: false,
          errorType: null,
        },
        settings,
      );

      await Reviews.log(applied.log, {
        srs: applied.nextSrs,
        mastery: applied.nextMastery,
        errorTypes: applied.nextErrorTypes,
        bookmarked: 1,
        stuckCount: applied.nextStuckCount,
      });

      state.patchCardQuestion(card.question.id, { bookmarked: 1 });

      toast('Kitap seçkisine eklendi', 'success', {
        label: 'Geri al',
        run: () => void handleUndo(),
      });

      if (settings.swipeUpContinues) {
        // Stay on card and open Stage 2 solution (§5.3)
        state.advanceAfterCommit({
          logId: applied.log.id,
          outcome: 'bookmark',
          understanding: null,
          durationMs,
          blindSpotChecked: false,
          blindSpotCaught: false,
          advanceCard: false,
        });
        state.beginSolved();
      } else {
        const { finished, finalStats } = state.advanceAfterCommit({
          logId: applied.log.id,
          outcome: 'bookmark',
          understanding: null,
          durationMs,
          blindSpotChecked: false,
          blindSpotCaught: false,
          advanceCard: true,
        });
        if (finished && state.sessionId) {
          await Sessions.end(state.sessionId, finalStats);
        }
      }
    } finally {
      committingRef.current = false;
    }
  }, [settings, handleUndo]);

  const handleSkipAction = useCallback(async () => {
    if (committingRef.current) return;
    const state = useSessionStore.getState();
    const card = state.cards[state.index];
    if (!card || !state.sessionId) return;

    committingRef.current = true;
    try {
      const durationMs = Math.max(200, Date.now() - state.cardStartedAt);
      const applied = applyReviewOutcome(
        card.question,
        {
          sessionId: state.sessionId,
          outcome: 'skip',
          understanding: null,
          hintLevel: 0,
          durationMs,
          isBlindSpot: false,
          errorType: null,
        },
        settings,
      );

      await Reviews.log(applied.log, {
        srs: applied.nextSrs,
        mastery: applied.nextMastery,
        errorTypes: applied.nextErrorTypes,
        bookmarked: applied.nextBookmarked,
        stuckCount: applied.nextStuckCount,
      });

      const willRequeue = !state.requeuedIds[card.question.id];
      const { finished, finalStats } = state.advanceAfterCommit({
        logId: applied.log.id,
        outcome: 'skip',
        understanding: null,
        durationMs,
        blindSpotChecked: false,
        blindSpotCaught: false,
        requeueOnSkip: true,
      });

      toast(willRequeue ? 'Şimdilik pas geçildi (sona eklendi)' : 'Kart pas geçildi', 'info', {
        label: 'Geri al',
        run: () => void handleUndo(),
      });

      if (finished && state.sessionId) {
        await Sessions.end(state.sessionId, finalStats);
      }
    } finally {
      committingRef.current = false;
    }
  }, [settings, handleUndo]);

  const handleSwipeDir = useCallback(
    (dir: SwipeDir) => {
      if (dir === 'right') {
        useSessionStore.getState().beginSolved();
      } else if (dir === 'left') {
        useSessionStore.getState().beginStuck();
      } else if (dir === 'up') {
        void handleBookmarkAction();
      } else if (dir === 'down') {
        void handleSkipAction();
      }
    },
    [handleBookmarkAction, handleSkipAction],
  );

  const reduceMotion = settings.reduceMotion === true;
  const swipeDisabled =
    store.stage !== 'front' || store.scratchpadOpen || store.zoomMode || exitConfirmOpen;

  const swipe = useSwipe({
    disabled: swipeDisabled,
    haptics: settings.haptics,
    reduceMotion,
    onSwipe: handleSwipeDir,
  });

  const handleAnswerPick = useCallback(
    (choice: Choice, correct: boolean) => {
      useSessionStore.getState().setAnswerPick({ choice, correct });
      if (settings.haptics) {
        platform.haptic(correct ? 'success' : 'warning');
      }
      swipe.nudge(correct ? 'right' : 'left');
    },
    [settings.haptics, swipe],
  );

  const handleRequestExit = useCallback(() => {
    const state = useSessionStore.getState();
    if (state.stage === 'summary' || state.stage === 'empty' || state.reviewedCount === 0) {
      navigate('#/review');
      return;
    }
    setExitConfirmOpen(true);
  }, []);

  const handleConfirmExit = useCallback(async () => {
    const state = useSessionStore.getState();
    setExitConfirmOpen(false);
    if (state.sessionId && state.reviewedCount > 0) {
      await Sessions.end(state.sessionId, state.stats);
      if (streakRecordedSessionRef.current !== state.sessionId) {
        streakRecordedSessionRef.current = state.sessionId;
        void recordStreakActivity('review');
      }
    }
    navigate('#/review');
  }, []);

  // Android hardware back handler inside fullscreen review session
  useEffect(() => {
    return platform.onBack(() => {
      const state = useSessionStore.getState();
      if (exitConfirmOpen) {
        setExitConfirmOpen(false);
        return true;
      }
      if (state.scratchpadOpen) {
        state.setScratchpadOpen(false);
        return true;
      }
      if (state.zoomMode) {
        state.toggleZoomMode();
        return true;
      }
      if (state.stage === 'socratic') {
        state.setStage('front');
        return true;
      }
      if (state.stage === 'solution') {
        state.setStage('front');
        return true;
      }
      handleRequestExit();
      return true;
    });
  }, [exitConfirmOpen, handleRequestExit]);

  // Desktop keyboard shortcuts (§5.4 + §14 A3/A4)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableElement(e.target)) return;
      if (exitConfirmOpen) return;

      const state = useSessionStore.getState();
      if (state.stage === 'socratic' || state.stage === 'summary' || state.stage === 'empty') {
        return;
      }

      const key = e.key;
      const lower = key.toLowerCase();

      if (key === 'Escape') {
        e.preventDefault();
        if (state.scratchpadOpen) {
          state.setScratchpadOpen(false);
        } else if (state.zoomMode) {
          state.toggleZoomMode();
        } else if (state.stage === 'solution') {
          state.setStage('front');
        } else {
          handleRequestExit();
        }
        return;
      }

      if (lower === 'u') {
        e.preventDefault();
        void handleUndo();
        return;
      }

      if (state.stage === 'front') {
        const card = state.cards[state.index];
        if (!card) return;

        if (key === 'd') {
          e.preventDefault();
          state.setScratchpadOpen(!state.scratchpadOpen);
          return;
        }
        if (state.scratchpadOpen) return;

        if (key === 'ArrowRight') {
          e.preventDefault();
          swipe.triggerSwipe('right');
        } else if (key === 'ArrowLeft') {
          e.preventDefault();
          swipe.triggerSwipe('left');
        } else if (key === 'ArrowUp') {
          e.preventDefault();
          swipe.triggerSwipe('up');
        } else if (key === 'ArrowDown') {
          e.preventDefault();
          swipe.triggerSwipe('down');
        } else if (key === ' ') {
          e.preventDefault();
          state.beginSolved();
        } else if (lower === 'h') {
          e.preventDefault();
          state.openHintFromFront();
        } else if (lower === 'z') {
          e.preventDefault();
          state.toggleZoomMode();
        } else if (card.question.correctAnswer && !state.answerPick) {
          // 1-5 or A/B/C/E or Shift+D pick A-E answer strip
          const numIdx = ['1', '2', '3', '4', '5'].indexOf(key);
          const letterMap: Record<string, Choice> = {
            a: 'A',
            b: 'B',
            c: 'C',
            D: 'D',
            e: 'E',
          };
          const pickedChoice: Choice | undefined =
            numIdx >= 0 ? CHOICE_LIST[numIdx] : letterMap[key] ?? letterMap[lower];
          if (pickedChoice) {
            e.preventDefault();
            handleAnswerPick(pickedChoice, pickedChoice === card.question.correctAnswer);
          }
        }
      } else if (state.stage === 'solution') {
        if (key === '1') {
          e.preventDefault();
          void commitFinalUnderstanding('tam', null);
        } else if (key === '2') {
          e.preventDefault();
          void commitFinalUnderstanding('kismen', null);
        } else if (key === '3') {
          e.preventDefault();
          void commitFinalUnderstanding('ezber', null);
        } else if (lower === 'h') {
          e.preventDefault();
          state.markSolutionAssisted();
          state.setStage('socratic');
        } else if (key === ' ') {
          e.preventDefault();
          state.setStage('front');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitConfirmOpen, handleAnswerPick, handleRequestExit, handleUndo, commitFinalUnderstanding, swipe]);

  const handleSocraticResult = async (result: SocraticResult) => {
    const state = useSessionStore.getState();
    const card = state.cards[state.index];
    if (card) {
      const fresh = await Questions.get(card.question.id);
      if (fresh) {
        state.patchCardQuestion(fresh.id, fresh);
      }
    }
    state.recordSocraticResult(result);
  };

  const handleRetryStuck = () => {
    const stuckSet = new Set(store.stuckCardIds);
    const seen = new Set<string>();
    const stuckDeck: DeckCard[] = [];
    for (const c of store.cards) {
      if (stuckSet.has(c.question.id) && !seen.has(c.question.id)) {
        seen.add(c.question.id);
        stuckDeck.push({ ...c, isBlindSpot: false, reason: 'Takıldığın soru — tekrar' });
      }
    }
    if (stuckDeck.length > 0) {
      void loadDeck(
        {
          mode: 'cram',
          filter: {},
          limit: stuckDeck.length,
          shuffle: false,
          blindSpotInjection: false,
          timer: deckOptions.timer,
        },
        stuckDeck,
      );
    }
  };

  const stuckQuestionList: Question[] = useMemo(() => {
    const stuckSet = new Set(store.stuckCardIds);
    const seen = new Set<string>();
    const out: Question[] = [];
    for (const c of store.cards) {
      if (stuckSet.has(c.question.id) && !seen.has(c.question.id)) {
        seen.add(c.question.id);
        out.push(c.question);
      }
    }
    return out;
  }, [store.cards, store.stuckCardIds]);

  // Empty or Loading states
  if (store.stage === 'loading') {
    return (
      <div className="qm-session-shell">
        <div className="qm-session-center-msg">
          <span className="qm-spinner" aria-hidden="true" />
          <span>Deste hazırlanıyor…</span>
        </div>
      </div>
    );
  }

  if (store.stage === 'empty') {
    return (
      <div className="qm-session-shell">
        <div className="qm-session-empty-wrap">
          <EmptyState
            icon="check"
            title="Bu Destede Çalışılacak Soru Yok"
            description="Seçtiğin filtre veya mod için şu an uygun soru bulunamadı. Başka bir hazır deste seçebilir veya yeni soru ekleyebilirsin."
            action={
              <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                <Button variant="primary" onClick={() => navigate('#/review')}>
                  Tekrar Kurulumuna Dön
                </Button>
                <Button variant="secondary" icon="plus" onClick={() => navigate('#/capture')}>
                  Soru Ekle
                </Button>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  if (store.stage === 'summary') {
    return (
      <div className="qm-session-shell qm-session-summary-shell">
        <SessionSummary
          stats={store.stats}
          totalDurationMs={store.totalDurationMs}
          reviewedCount={store.reviewedCount}
          stuckCards={stuckQuestionList}
          onRetryStuck={handleRetryStuck}
          onRepeatDeck={() => void loadDeck(deckOptions)}
          onDone={() => navigate('#/review')}
        />
      </div>
    );
  }

  const totalCards = store.cards.length;
  const displayPos = Math.min(totalCards, store.index + 1);

  return (
    <div className="qm-session-shell" data-testid="review-session">
      {/* Top Safe-Area Progress & Tools Bar */}
      <header className="qm-session-topbar">
        <IconButton
          icon="x"
          label="Oturumdan çık"
          onClick={handleRequestExit}
        />

        <div className="qm-session-progress-col">
          <ProgressBar
            value={displayPos}
            max={totalCards}
            segments={store.segments}
            ariaLabel={`İlerleme: ${displayPos} / ${totalCards}`}
          />
          <div className="qm-session-counter-row">
            <span className="tabular qm-session-counter-text" data-testid="session-progress-text">
              {store.reviewedCount}/{totalCards} tamamlandı · Kart {displayPos}/{totalCards}
            </span>
            {currentCard && (
              <span className="qm-session-reason">
                {currentCard.isBlindSpot && store.stage !== 'solution'
                  ? 'Planlı tekrar'
                  : currentCard.reason}
              </span>
            )}
          </div>
        </div>

        <div className="qm-session-tools">
          {currentCard && (
            <PressureTimer
              mode={deckOptions.timer}
              exam={currentCard.question.exam}
              pressureSecondsPerQuestion={settings.pressureSecondsPerQuestion}
              startedAt={store.cardStartedAt}
              paused={store.stage !== 'front'}
            />
          )}

          <IconButton
            icon="undo"
            label="Geri Al (U)"
            disabled={store.undoStack.length === 0}
            onClick={() => void handleUndo()}
            data-testid="undo-btn"
          />

          {store.stage === 'front' && (
            <IconButton
              icon="pen"
              label="Karalama Tahtası (D)"
              surface={store.scratchpadOpen}
              onClick={() => store.setScratchpadOpen(!store.scratchpadOpen)}
              data-testid="scratchpad-toggle-btn"
            />
          )}

          <IconButton
            icon={store.dimPaper ? 'sun' : 'moon'}
            label={store.dimPaper ? 'Normal sayfa' : 'Sayfayı karart'}
            surface={store.dimPaper}
            onClick={() => store.toggleDimPaper()}
            data-testid="dim-paper-btn"
          />
        </div>
      </header>

      {/* Main Centered Deck Area (560px max on desktop) */}
      <div className="qm-session-stage">
        {currentCard && store.stage !== 'solution' && (
          <SwipeCard
            key={`${currentCard.question.id}-${store.index}`}
            card={currentCard}
            nextCards={nextCards}
            denemeName={
              currentCard.question.denemeId
                ? denemeNames.get(currentCard.question.denemeId)
                : undefined
            }
            dimPaper={store.dimPaper}
            zoomMode={store.zoomMode}
            scratchpadOpen={store.scratchpadOpen}
            answerPick={store.answerPick}
            swipe={swipe}
            onToggleZoom={() => store.toggleZoomMode()}
            onCloseScratchpad={() => store.setScratchpadOpen(false)}
            onSolutionSaved={(blobId) => {
              const prevIds = currentCard.question.solutionImageIds;
              if (!prevIds.includes(blobId)) {
                store.patchCardQuestion(currentCard.question.id, {
                  solutionImageIds: [...prevIds, blobId],
                });
              }
            }}
            onAnswerPick={handleAnswerPick}
            onPromptLeft={() => swipe.triggerSwipe('left')}
            onPromptRight={() => swipe.triggerSwipe('right')}
          />
        )}

        {currentCard && store.stage === 'solution' && (
          <Stage2Sheet
            card={currentCard}
            outcome={store.pendingOutcome ?? 'solved'}
            hintLevel={store.hintLevel}
            solvedAfterHint={store.solvedAfterHint}
            solutionAssisted={store.solutionAssisted}
            durationMs={Math.max(500, Date.now() - store.cardStartedAt)}
            settings={settings}
            dimPaper={store.dimPaper}
            initialErrorType={store.socraticErrorType}
            onSelectUnderstanding={(u, err) => void commitFinalUnderstanding(u, err)}
            onOpenAiGuide={() => {
              store.markSolutionAssisted();
              store.setStage('socratic');
            }}
            onQuestionPatched={(patch) => store.patchCardQuestion(currentCard.question.id, patch)}
            onBackToFront={() => store.setStage('front')}
          />
        )}
      </div>

      {/* Explicit Accessible Action Bar (Front stage) */}
      {store.stage === 'front' && (
        <footer className="qm-session-actionbar" aria-label="Kart aksiyonları">
          <div className="qm-action-row-main">
            <button
              type="button"
              className="qm-swipe-btn btn-left"
              onClick={() => swipe.triggerSwipe('left')}
              data-testid="action-stuck"
            >
              <Icon name="arrow-left" size={18} />
              <span>Takıldım</span>
            </button>

            <button
              type="button"
              className="qm-swipe-btn btn-up"
              onClick={() => swipe.triggerSwipe('up')}
              data-testid="action-bookmark"
              title="Kitap seçkisine ekle / çıkar (↑)"
            >
              <Icon name="arrow-up" size={18} />
              <span>Kitaba</span>
            </button>

            <button
              type="button"
              className="qm-swipe-btn btn-down"
              onClick={() => swipe.triggerSwipe('down')}
              data-testid="action-skip"
              title="Şimdilik pas geç (↓)"
            >
              <Icon name="arrow-down" size={18} />
              <span>Pas</span>
            </button>

            <button
              type="button"
              className="qm-swipe-btn btn-right"
              onClick={() => swipe.triggerSwipe('right')}
              data-testid="action-solved"
            >
              <span>Çözdüm</span>
              <Icon name="arrow-right" size={18} />
            </button>
          </div>

          {/* Desktop Keyboard Legend */}
          <div className="qm-kbd-legend" aria-hidden="true">
            <span>
              <kbd className="qm-kbd">←</kbd> Takıldım
            </span>
            <span>
              <kbd className="qm-kbd">→</kbd> Çözdüm
            </span>
            <span>
              <kbd className="qm-kbd">↑</kbd> Kitaba
            </span>
            <span>
              <kbd className="qm-kbd">↓</kbd> Pas
            </span>
            <span>
              <kbd className="qm-kbd">Space</kbd> Çözüm
            </span>
            <span>
              <kbd className="qm-kbd">1-5</kbd> Şık
            </span>
            <span>
              <kbd className="qm-kbd">D</kbd> Karalama
            </span>
            <span>
              <kbd className="qm-kbd">H</kbd> İpucu
            </span>
            <span>
              <kbd className="qm-kbd">U</kbd> Geri al
            </span>
          </div>
        </footer>
      )}

      {/* Progressive Socratic AI Panel (on Left swipe or H key) */}
      {currentCard && store.stage === 'socratic' && (
        <SocraticPanel
          question={currentCard.question}
          onRevealSolution={() => {
            if (useSessionStore.getState().pendingOutcome !== 'stuck') {
              useSessionStore.getState().markSolutionAssisted();
            }
          }}
          onResult={(r) => void handleSocraticResult(r)}
          onClose={() => {
            useSessionStore.getState().setStage('front');
          }}
        />
      )}

      <ConfirmDialog
        open={exitConfirmOpen}
        title="Oturumdan çıkılsın mı?"
        description={`Şimdiye kadar ${store.reviewedCount} soru işlendi ve kaydedildi. İstediğin zaman tekrar devam edebilirsin.`}
        confirmLabel="Oturumu Bitir"
        cancelLabel="Devam Et"
        onConfirm={() => void handleConfirmExit()}
        onCancel={() => setExitConfirmOpen(false)}
      />
    </div>
  );
}
