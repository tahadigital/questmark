import { useEffect, useReducer, useRef, useState } from 'react';
import { ErrorLog, Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import {
  ERROR_TYPE_COLORS,
  ERROR_TYPE_LABELS,
  ERROR_TYPE_PRIMARY,
} from '../../core/taxonomy/labels';
import { formatTrDate } from '../../core/time';
import type { ErrorType, Question } from '../../core/types';
import { Badge, Button, Chip, Icon, InfoTip, Sheet, TextField } from '../../ui';
import { explainStep, getHintPack } from '../service';
import {
  canRevealFinalAnswer,
  getExposedFinalAnswer,
  getSocraticDotIndex,
  getVisibleSteps,
  initialSocraticState,
  socraticReducer,
} from '../socratic';
import type { SocraticResult } from '../types';
import './ai.css';

export type { SocraticResult };

export interface SocraticPanelProps {
  question: Question;
  onRevealSolution(): void;
  onResult(r: SocraticResult): void;
  onClose(): void;
}

export function SocraticPanel({
  question,
  onRevealSolution,
  onResult,
  onClose,
}: SocraticPanelProps): JSX.Element {
  const [state, dispatch] = useReducer(socraticReducer, undefined, initialSocraticState);
  const [saving, setSaving] = useState(false);
  const [followUpText, setFollowUpText] = useState('');
  const [followUpAnswer, setFollowUpAnswer] = useState<string | null>(null);
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const revealedNotifiedRef = useRef(false);

  // Load hint pack on mount / question change
  useEffect(() => {
    const ac = new AbortController();
    revealedNotifiedRef.current = false;
    setFollowUpAnswer(null);
    setFollowUpText('');
    dispatch({ type: 'OPEN' });

    getHintPack(question, { signal: ac.signal })
      .then((res) => {
        if (ac.signal.aborted) return;
        dispatch({
          type: 'LOADED',
          pack: res.pack,
          offline: res.offline,
          error: res.error,
        });
      })
      .catch((err) => {
        if (ac.signal.aborted) return;
        console.error('[SocraticPanel] getHintPack error:', err);
      });

    return () => {
      ac.abort();
    };
  }, [question]);

  const notifySolutionRevealed = () => {
    if (!revealedNotifiedRef.current) {
      revealedNotifiedRef.current = true;
      onRevealSolution();
    }
  };

  const handleSolvedAfterHint = () => {
    dispatch({ type: 'SOLVED_AFTER_HINT' });
    notifySolutionRevealed();
    dispatch({ type: 'START_REFLECT' });
  };

  const handleRevealSolution = () => {
    dispatch({ type: 'REVEAL_SOLUTION' });
    notifySolutionRevealed();
    dispatch({ type: 'START_REFLECT' });
  };

  const handleAddTakeaway = async () => {
    if (!state.pack?.takeaway || state.takeawayAdded) return;
    const ruleLine = `Altın Kural: ${state.pack.takeaway}`;
    const existing = question.note.trim();
    const nextNote = existing
      ? existing.includes(state.pack.takeaway)
        ? existing
        : `${existing}\n${ruleLine}`
      : ruleLine;
    await Questions.update(question.id, { note: nextNote });
    dispatch({ type: 'MARK_TAKEAWAY_ADDED' });
    toast('Altın Kural soru notuna eklendi', 'success');
  };

  const handleAskFollowUp = async () => {
    if (!state.pack || !followUpText.trim() || followUpLoading) return;
    setFollowUpLoading(true);
    try {
      const answer = await explainStep(question, state.pack, state.stepIndex, followUpText);
      setFollowUpAnswer(answer);
      setFollowUpText('');
    } catch {
      toast('Ek açıklama alınamadı', 'error');
    } finally {
      setFollowUpLoading(false);
    }
  };

  const handleSaveReflection = async (skipErrorTag = false) => {
    if (saving) return;
    setSaving(true);
    try {
      const chosenType: ErrorType | null = skipErrorTag ? null : state.selectedErrorType;
      const reflection = state.reflection.trim();

      if (chosenType) {
        await ErrorLog.add({
          questionId: question.id,
          errorType: chosenType,
          note: reflection,
          source: state.offline ? 'offline' : 'ai',
        });

        const dateStamp = formatTrDate(Date.now(), 'short');
        const label = ERROR_TYPE_LABELS[chosenType];
        const keyIdea = state.pack?.takeaway || state.pack?.strategy || '';
        const parts = [`[${dateStamp}] Takıldım: ${label}`];
        if (reflection) parts[0] += ` — ${reflection}`;
        if (keyIdea) parts.push(`Kilit fikir: ${keyIdea}`);
        const appendedLine = parts.join('. ');

        const prevAiNote = question.aiNote.trim();
        const nextAiNote = prevAiNote ? `${prevAiNote}\n${appendedLine}` : appendedLine;
        const nextErrorTypes = [
          chosenType,
          ...question.errorTypes.filter((e) => e !== chosenType),
        ];

        await Questions.update(question.id, {
          aiNote: nextAiNote,
          errorTypes: nextErrorTypes,
        });
      }

      dispatch({ type: 'SAVED' });
      onResult({
        hintLevel: state.hintLevel,
        solvedAfterHint: state.solvedAfterHint,
        errorType: chosenType,
        reflection,
      });
    } finally {
      setSaving(false);
    }
  };

  // Keyboard shortcuts inside SocraticPanel: H next level, 1-6 error tag in reflect, Enter confirm
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Enter' && state.phase === 'reflect' && !e.shiftKey) {
        if (state.selectedErrorType) {
          e.preventDefault();
          void handleSaveReflection(false);
        }
        return;
      }

      if (isInput) return;

      const lower = e.key.toLowerCase();
      if (lower === 'h') {
        e.preventDefault();
        if (state.phase === 'hint1' || state.phase === 'hint2') {
          dispatch({ type: 'NEXT_HINT' });
        } else if (state.phase === 'steps' && state.pack) {
          if (state.stepIndex < state.pack.steps.length - 1) {
            dispatch({ type: 'NEXT_STEP' });
          } else {
            handleRevealSolution();
          }
        }
        return;
      }

      if (state.phase === 'reflect') {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < ERROR_TYPE_PRIMARY.length) {
          e.preventDefault();
          dispatch({ type: 'SELECT_ERROR', errorType: ERROR_TYPE_PRIMARY[idx] });
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const dotIndex = getSocraticDotIndex(state);
  const visibleSteps = getVisibleSteps(state);
  const exposedAnswer = getExposedFinalAnswer(state);
  const answerReady = canRevealFinalAnswer(state);
  const totalSteps = state.pack?.steps.length ?? 0;
  const hasMoreSteps = state.phase === 'steps' && state.stepIndex < totalSteps - 1;
  const suggestedErrors = new Set(state.pack?.likelyErrorTypes ?? []);

  return (
    <Sheet
      open
      onClose={onClose}
      title="Kademeli Çözüm Rehberi"
      snap={state.phase === 'steps' || state.phase === 'reflect' ? 'full' : 'half'}
    >
      <div className="qm-soc" data-testid="socratic-panel">
        <div className="qm-soc-header-meta">
          <div className="qm-soc-dots" aria-label={`Aşama ${dotIndex} / 4`}>
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className={`qm-soc-dot ${dotIndex === n ? 'active' : dotIndex > n ? 'done' : ''}`}
              />
            ))}
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)', marginLeft: 4 }}>
              {dotIndex === 1 && '1/4 Mikro İpucu'}
              {dotIndex === 2 && '2/4 Strateji'}
              {dotIndex === 3 && '3/4 Adım Adım'}
              {dotIndex === 4 && '4/4 Neden Takıldım?'}
            </span>
          </div>

          <Badge tone={state.offline ? 'neutral' : 'primary'}>
            <Icon name={state.offline ? 'shield' : 'sparkles'} size={12} />
            {state.offline ? 'Çevrimdışı rehber' : state.pack?.model ?? 'AI Rehber'}
          </Badge>
        </div>

        {state.error && (
          <div className="qm-soc-banner warning" role="status">
            <Icon name="alert" size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{state.error}</span>
          </div>
        )}

        {state.phase === 'loading' && (
          <div className="qm-soc-loading">
            <span className="qm-spinner" aria-hidden="true" />
            <span>Sokratik ipucu hazırlanıyor…</span>
          </div>
        )}

        {state.pack && state.phase !== 'loading' && (
          <div className="qm-soc-bubbles">
            {/* Step 1: Mikro İpucu */}
            <div className="qm-soc-bubble primary" data-testid="socratic-micro-hint">
              <div className="qm-soc-bubble-label">
                <Icon name="lightbulb" size={14} />
                <span>Mikro İpucu</span>
              </div>
              <p>{state.pack.microHint}</p>
            </div>

            {/* Step 2: Strateji / Daha fazla ipucu */}
            {(state.phase === 'hint2' ||
              state.phase === 'steps' ||
              state.phase === 'reveal' ||
              state.phase === 'reflect' ||
              state.phase === 'saved') &&
              state.hintLevel >= 2 && (
                <div className="qm-soc-bubble" data-testid="socratic-strategy">
                  <div className="qm-soc-bubble-label">
                    <Icon name="sparkles" size={14} />
                    <span>Strateji ve Yöntem</span>
                  </div>
                  <p>{state.pack.strategy}</p>
                </div>
              )}

            {/* Step 3: Adım Adım Çözüm */}
            {visibleSteps.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                {visibleSteps.map((step, i) => (
                  <div key={i} className="qm-soc-step" data-testid={`socratic-step-${i}`}>
                    <div className="qm-soc-step-title">{step.title}</div>
                    <div className="qm-soc-step-body">{step.body}</div>
                  </div>
                ))}

                {/* Optional quick follow-up question on current step */}
                {state.phase === 'steps' && !state.offline && (
                  <div className="qm-ai-input-row" style={{ marginTop: 4 }}>
                    <TextField
                      placeholder="Bu adımla ilgili kısa soru sor…"
                      value={followUpText}
                      onChange={(e) => setFollowUpText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAskFollowUp();
                        }
                      }}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={followUpLoading}
                      disabled={!followUpText.trim()}
                      onClick={() => void handleAskFollowUp()}
                    >
                      Sor
                    </Button>
                  </div>
                )}

                {followUpAnswer && (
                  <div className="qm-soc-bubble">
                    <div className="qm-soc-bubble-label">
                      <Icon name="sparkles" size={13} />
                      <span>Adım Açıklaması</span>
                    </div>
                    <p>{followUpAnswer}</p>
                  </div>
                )}
              </div>
            )}

            {/* Final Answer + Distractor + Golden Rule: ONLY exposed when canRevealFinalAnswer(state) is true */}
            {answerReady && (
              <>
                {exposedAnswer && (
                  <div className="qm-soc-bubble success" data-testid="socratic-final-answer">
                    <div className="qm-soc-bubble-label">
                      <Icon name="check" size={14} />
                      <span>Sonuç / Doğru Cevap</span>
                    </div>
                    <p style={{ fontWeight: 700 }}>{exposedAnswer}</p>
                  </div>
                )}

                {state.pack.distractorNote && (
                  <div className="qm-soc-bubble">
                    <div className="qm-soc-bubble-label">
                      <Icon name="alert" size={14} />
                      <span>Çeldirici Analizi</span>
                    </div>
                    <p>{state.pack.distractorNote}</p>
                  </div>
                )}

                {state.pack.takeaway && (
                  <div className="qm-soc-takeaway">
                    <div className="qm-soc-bubble-label" style={{ color: 'var(--accent)', margin: 0 }}>
                      <Icon name="star" size={14} />
                      <span>Altın Kural</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 'var(--fs-s)', lineHeight: 1.45 }}>
                      {state.pack.takeaway}
                    </p>
                    <div>
                      <Button
                        variant={state.takeawayAdded ? 'ghost' : 'secondary'}
                        size="sm"
                        icon={state.takeawayAdded ? 'check' : 'plus'}
                        disabled={state.takeawayAdded}
                        onClick={() => void handleAddTakeaway()}
                      >
                        {state.takeawayAdded ? 'Nota eklendi' : 'Altın Kuralı nota ekle'}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Progressive Controls per Phase */}
            {state.phase === 'hint1' && (
              <div className="qm-soc-actions">
                <Button variant="primary" icon="check" onClick={handleSolvedAfterHint}>
                  Şimdi çözebildim
                </Button>
                <Button
                  variant="secondary"
                  icon="lightbulb"
                  onClick={() => dispatch({ type: 'NEXT_HINT' })}
                >
                  Biraz daha ipucu
                </Button>
                <Button
                  variant="ghost"
                  icon="list"
                  onClick={() => dispatch({ type: 'JUMP_TO_STEPS' })}
                >
                  Adım adım göster
                </Button>
              </div>
            )}

            {state.phase === 'hint2' && (
              <div className="qm-soc-actions">
                <Button variant="primary" icon="check" onClick={handleSolvedAfterHint}>
                  Şimdi çözebildim
                </Button>
                <Button
                  variant="secondary"
                  icon="list"
                  onClick={() => dispatch({ type: 'NEXT_HINT' })}
                >
                  Adım adım göster
                </Button>
              </div>
            )}

            {state.phase === 'steps' && (
              <div className="qm-soc-actions">
                {hasMoreSteps ? (
                  <>
                    <Button
                      variant="primary"
                      icon="chevron-right"
                      onClick={() => dispatch({ type: 'NEXT_STEP' })}
                    >
                      Sonraki adım ({state.stepIndex + 2}/{totalSteps})
                    </Button>
                    <Button variant="ghost" onClick={handleRevealSolution}>
                      Çözümü / cevabı göster
                    </Button>
                  </>
                ) : (
                  <Button variant="primary" icon="eye" onClick={handleRevealSolution}>
                    Çözümü / cevabı göster ve değerlendir
                  </Button>
                )}
              </div>
            )}

            {/* Step 4: Metacognitive Reflection ("Neden takıldım?") */}
            {state.phase === 'reflect' && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 'var(--space-3)',
                  paddingTop: 'var(--space-2)',
                  borderTop: '1px solid var(--border)',
                }}
                data-testid="socratic-reflect"
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <h3 style={{ margin: 0, fontSize: 'var(--fs-m)', fontWeight: 700 }}>
                    Neden takıldım?
                  </h3>
                  <InfoTip
                    text="Hata tipini işaretle — analiz ekranında zayıf noktalarını otomatik çıkaralım."
                    size={14}
                  />
                </div>

                <div className="qm-soc-error-grid">
                  {ERROR_TYPE_PRIMARY.map((errType, idx) => {
                    const selected = state.selectedErrorType === errType;
                    const isSuggested = suggestedErrors.has(errType);
                    return (
                      <button
                        key={errType}
                        type="button"
                        className={`qm-soc-error-btn ${selected ? 'selected' : ''} ${isSuggested && !selected ? 'suggested' : ''}`}
                        onClick={() => dispatch({ type: 'SELECT_ERROR', errorType: errType })}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span
                            className="qm-soc-error-dot"
                            style={{ backgroundColor: ERROR_TYPE_COLORS[errType] }}
                          />
                          <span>{ERROR_TYPE_LABELS[errType]}</span>
                        </span>
                        <span className="qm-kbd">{idx + 1}</span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <Chip
                    selected={state.selectedErrorType === 'diger'}
                    onClick={() => dispatch({ type: 'SELECT_ERROR', errorType: 'diger' })}
                  >
                    Diğer…
                  </Chip>
                </div>

                <TextField
                  label="Tek satırlık not (isteğe bağlı)"
                  placeholder="Örn: İkinci bölgede cos işaretini unuttum…"
                  value={state.reflection}
                  onChange={(e) => dispatch({ type: 'SET_REFLECTION', text: e.target.value })}
                />

                <div className="qm-soc-actions">
                  <Button
                    variant="primary"
                    icon="check"
                    loading={saving}
                    disabled={!state.selectedErrorType}
                    onClick={() => void handleSaveReflection(false)}
                  >
                    Kaydet ve Devam Et
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={saving}
                    onClick={() => void handleSaveReflection(true)}
                  >
                    Etiketsiz Geç
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
