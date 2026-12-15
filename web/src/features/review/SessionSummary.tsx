import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db } from '../../core/db/db';
import { Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { playSound, triggerHaptic } from '../../core/sound';
import { ERROR_TYPE_LABELS, ERROR_TYPE_PRIMARY } from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import { formatDuration } from '../../core/time';
import type { ErrorType, Question, SessionStats } from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfettiBurst,
  FocusExit,
  Icon,
  InfoTip,
  QuestMascot,
  QuestionThumb,
} from '../../ui';
import { computeActivitySummary } from './StreakHeatmap';

export interface SessionSummaryProps {
  stats: SessionStats;
  totalDurationMs: number;
  reviewedCount: number;
  xpEarned?: number;
  stuckCards: Question[];
  onRetryStuck(): void;
  onRepeatDeck(): void;
  onDone(): void;
}

export function SessionSummary({
  stats,
  totalDurationMs,
  reviewedCount,
  xpEarned,
  stuckCards,
  onRetryStuck,
  onRepeatDeck,
  onDone,
}: SessionSummaryProps): JSX.Element {
  const reviewLogs = useLiveQuery(() => db.reviewLogs.toArray(), [], []) ?? [];
  const activity = computeActivitySummary(reviewLogs);
  const displayXp = xpEarned ?? Math.max(reviewedCount * 5, 0);

  useEffect(() => {
    playSound('celebrate');
    triggerHaptic('success');
  }, []);

  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(
    () => new Set(stuckCards.filter((q) => q.bookmarked === 1).map((q) => q.id)),
  );
  const [stuckOpen, setStuckOpen] = useState(false);
  const [editingErrorId, setEditingErrorId] = useState<string | null>(null);
  const [localErrorMap, setLocalErrorMap] = useState<Record<string, ErrorType[]>>({});

  const avgMs = reviewedCount > 0 ? Math.round(totalDurationMs / reviewedCount) : 0;
  const uTotal = Math.max(1, stats.tam + stats.kismen + stats.ezber);

  const toggleBookmark = async (q: Question) => {
    const next = bookmarkedIds.has(q.id) ? 0 : 1;
    await Questions.update(q.id, { bookmarked: next });
    setBookmarkedIds((prev) => {
      const copy = new Set(prev);
      if (next === 1) copy.add(q.id);
      else copy.delete(q.id);
      return copy;
    });
    toast(next === 1 ? 'Kitaba eklendi' : 'Kitaptan çıkarıldı', 'info');
  };

  const toggleErrorTag = async (q: Question, errType: ErrorType) => {
    const cur = localErrorMap[q.id] ?? q.errorTypes;
    const next = cur.includes(errType)
      ? cur.filter((e) => e !== errType)
      : [errType, ...cur];
    await Questions.update(q.id, { errorTypes: next });
    setLocalErrorMap((prev) => ({ ...prev, [q.id]: next }));
    toast('Güncellendi', 'success');
  };

  return (
    <div className="qm-summary-page qm-fade-in" data-testid="session-summary">
      <ConfettiBurst active count={32} />

      <div className="qm-summary-topbar">
        <FocusExit onExit={onDone} />
      </div>

      {/* Celebratory Animated Hero with QuestMascot */}
      <div className="qm-summary-hero qm-pop-in">
        <div className="qm-summary-mascot-wrap">
          <QuestMascot mood="cheer" size={84} />
        </div>
        <h1>Oturum Tamamlandı</h1>
        <div className="qm-summary-badges-row tabular">
          <div className="qm-summary-hero-count">
            <strong>{reviewedCount}</strong>
            <span>kart · {activity.currentStreak}g seri</span>
          </div>
          {displayXp > 0 && (
            <span className="qm-summary-xp-pill" data-testid="summary-xp-badge">
              <Icon name="zap" size={14} />
              <span>+{displayXp} XP</span>
            </span>
          )}
        </div>
      </div>

      {/* Few Crisp Numbers */}
      <Card className="qm-summary-card qm-slide-up">
        <div className="qm-summary-pill-row tabular">
          <div className="qm-summary-stat-pill tone-solved">
            <strong>{stats.solved}</strong>
            <span>Çözdüm</span>
          </div>
          <div className="qm-summary-stat-pill tone-stuck">
            <strong>{stats.stuck}</strong>
            <span>Takıldım</span>
          </div>
          <div className="qm-summary-stat-pill tone-time">
            <strong>{avgMs > 0 ? formatDuration(avgMs) : '—'}</strong>
            <span>Ort.</span>
          </div>
        </div>

        {/* Slim Understanding Bar */}
        {stats.tam + stats.kismen + stats.ezber > 0 && (
          <div className="qm-summary-u-section">
            <div className="qm-u-bar">
              {stats.tam > 0 && (
                <div
                  className="qm-u-bar-seg"
                  style={{ width: `${(stats.tam / uTotal) * 100}%`, background: 'var(--u-tam)' }}
                />
              )}
              {stats.kismen > 0 && (
                <div
                  className="qm-u-bar-seg"
                  style={{ width: `${(stats.kismen / uTotal) * 100}%`, background: 'var(--u-kismen)' }}
                />
              )}
              {stats.ezber > 0 && (
                <div
                  className="qm-u-bar-seg"
                  style={{ width: `${(stats.ezber / uTotal) * 100}%`, background: 'var(--u-ezber)' }}
                />
              )}
            </div>
          </div>
        )}

        {stats.blindSpotChecks > 0 && (
          <div className="qm-summary-bs-banner">
            <Icon name="eye" size={16} />
            <strong className="tabular">
              Kör Nokta: {stats.blindSpotCatches}/{stats.blindSpotChecks}
            </strong>
            <InfoTip
              title="Kör Nokta"
              text={
                stats.blindSpotCatches > 0
                  ? 'Yakalanan sahte ustalık kartları tekrar kuyruğuna geri alındı.'
                  : 'Kontrol edilen tüm kör nokta kartlarında bilgin sağlam çıktı.'
              }
            />
          </div>
        )}
      </Card>

      {/* Collapsible Stuck Cards */}
      {stuckCards.length > 0 && (
        <Card className="qm-summary-card">
          <button
            type="button"
            className="qm-summary-collapse-btn"
            aria-expanded={stuckOpen}
            onClick={() => setStuckOpen((o) => !o)}
          >
            <span>Takıldıklarım ({stuckCards.length})</span>
            <Icon
              name="chevron-down"
              size={18}
              className={stuckOpen ? 'qm-rot-180' : ''}
            />
          </button>

          {stuckOpen && (
            <div className="qm-stuck-list qm-stagger">
              {stuckCards.map((q) => {
                const subj = subjectById(q.subjectId);
                const isBookmarked = bookmarkedIds.has(q.id);
                const errs = localErrorMap[q.id] ?? q.errorTypes;
                const isEditing = editingErrorId === q.id;
                return (
                  <div key={q.id} className="qm-stuck-item">
                    <div className="qm-stuck-row">
                      <QuestionThumb question={q} size="sm" />
                      <div className="qm-stuck-info">
                        <div className="qm-stuck-title">
                          {q.exam} · {subj?.short ?? q.subjectId}
                        </div>
                        {errs.length > 0 && (
                          <div className="qm-stuck-badges">
                            {errs.slice(0, 2).map((et) => (
                              <Badge key={et} tone="danger">
                                {ERROR_TYPE_LABELS[et]}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="qm-stuck-actions">
                        <Button
                          variant={isBookmarked ? 'primary' : 'secondary'}
                          size="sm"
                          icon="bookmark"
                          onClick={() => void toggleBookmark(q)}
                        >
                          {isBookmarked ? 'Kitapta' : 'Kitaba'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="edit"
                          onClick={() => setEditingErrorId(isEditing ? null : q.id)}
                        >
                          Hata
                        </Button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="qm-chip-group" style={{ paddingTop: 8 }}>
                        {ERROR_TYPE_PRIMARY.map((et) => (
                          <Chip
                            key={et}
                            tone="danger"
                            selected={errs.includes(et)}
                            onClick={() => void toggleErrorTag(q, et)}
                          >
                            {ERROR_TYPE_LABELS[et]}
                          </Chip>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Clean CTAs */}
      <div className="qm-summary-ctas">
        {stuckCards.length > 0 ? (
          <Button variant="primary" size="lg" icon="repeat" fullWidth onClick={onRetryStuck}>
            Takıldıklarım ({stuckCards.length})
          </Button>
        ) : (
          <Button variant="primary" size="lg" icon="check" fullWidth onClick={onDone}>
            Tamam
          </Button>
        )}
        <div className="qm-summary-cta-row">
          <Button variant="secondary" size="lg" icon="refresh" fullWidth onClick={onRepeatDeck}>
            Tekrarla
          </Button>
          {stuckCards.length > 0 && (
            <Button variant="ghost" size="lg" fullWidth onClick={onDone}>
              Tamam
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
