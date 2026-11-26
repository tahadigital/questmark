import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import { Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import {
  ERROR_TYPE_LABELS,
  ERROR_TYPE_PRIMARY,
  UNDERSTANDING_LABELS,
} from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import { formatDuration } from '../../core/time';
import type { ErrorType, Question, SessionStats } from '../../core/types';
import { Badge, Button, Card, Chip, Icon, QuestionThumb } from '../../ui';
import { computeActivitySummary } from './StreakHeatmap';

export interface SessionSummaryProps {
  stats: SessionStats;
  totalDurationMs: number;
  reviewedCount: number;
  stuckCards: Question[];
  onRetryStuck(): void;
  onRepeatDeck(): void;
  onDone(): void;
}

export function SessionSummary({
  stats,
  totalDurationMs,
  reviewedCount,
  stuckCards,
  onRetryStuck,
  onRepeatDeck,
  onDone,
}: SessionSummaryProps): JSX.Element {
  const reviewLogs = useLiveQuery(() => db.reviewLogs.toArray(), [], []) ?? [];
  const activity = computeActivitySummary(reviewLogs);

  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(
    () => new Set(stuckCards.filter((q) => q.bookmarked === 1).map((q) => q.id)),
  );
  const [editingErrorId, setEditingErrorId] = useState<string | null>(null);
  const [localErrorMap, setLocalErrorMap] = useState<Record<string, ErrorType[]>>({});

  const avgMs = reviewedCount > 0 ? Math.round(totalDurationMs / reviewedCount) : 0;

  // Outcome donut slices
  const donutTotal = Math.max(1, stats.solved + stats.stuck + stats.bookmarked + stats.skipped);
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const slices = [
    { key: 'solved', val: stats.solved, color: 'var(--swipe-right)', label: 'Çözdüm' },
    { key: 'stuck', val: stats.stuck, color: 'var(--swipe-left)', label: 'Takıldım' },
    { key: 'bookmark', val: stats.bookmarked, color: 'var(--swipe-up)', label: 'Kitaba' },
    { key: 'skip', val: stats.skipped, color: 'var(--swipe-down)', label: 'Pas' },
  ];

  let accOffset = 0;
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
    toast(next === 1 ? 'Kitap seçkisine eklendi' : 'Kitap seçkisinden çıkarıldı', 'info');
  };

  const toggleErrorTag = async (q: Question, errType: ErrorType) => {
    const cur = localErrorMap[q.id] ?? q.errorTypes;
    const next = cur.includes(errType)
      ? cur.filter((e) => e !== errType)
      : [errType, ...cur];
    await Questions.update(q.id, { errorTypes: next });
    setLocalErrorMap((prev) => ({ ...prev, [q.id]: next }));
    toast('Hata etiketi güncellendi', 'success');
  };

  return (
    <div className="qm-summary-page" data-testid="session-summary">
      <div className="qm-summary-hero">
        <div className="qm-summary-check">
          <Icon name="check" size={28} />
        </div>
        <h1>Oturum Tamamlandı!</h1>
        <p>
          <strong className="tabular">{reviewedCount}</strong> soru değerlendirildi ·{' '}
          <span className="tabular">{activity.currentStreak} gün seri</span>
        </p>
      </div>

      {/* Main Stats + Outcome Donut */}
      <Card className="qm-summary-card">
        <div className="qm-summary-donut-row">
          <div className="qm-donut-wrap">
            <svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label="Oturum dağılımı">
              <circle cx="56" cy="56" r={radius} fill="none" stroke="var(--surface-3)" strokeWidth="12" />
              {slices.map((s) => {
                if (s.val <= 0) return null;
                const len = (s.val / donutTotal) * circ;
                const dashArray = `${len} ${circ - len}`;
                const offset = -accOffset;
                accOffset += len;
                return (
                  <circle
                    key={s.key}
                    cx="56"
                    cy="56"
                    r={radius}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="12"
                    strokeDasharray={dashArray}
                    strokeDashoffset={offset}
                    transform="rotate(-90 56 56)"
                  />
                );
              })}
            </svg>
            <div className="qm-donut-center tabular">
              <strong>{stats.solved + stats.stuck}</strong>
              <span>kart</span>
            </div>
          </div>

          <div className="qm-summary-kpi-grid">
            <div className="qm-kpi-item">
              <span className="qm-kpi-dot" style={{ background: 'var(--swipe-right)' }} />
              <span className="qm-kpi-label">Çözdüm</span>
              <strong className="tabular">{stats.solved}</strong>
            </div>
            <div className="qm-kpi-item">
              <span className="qm-kpi-dot" style={{ background: 'var(--swipe-left)' }} />
              <span className="qm-kpi-label">Takıldım</span>
              <strong className="tabular">{stats.stuck}</strong>
            </div>
            <div className="qm-kpi-item">
              <span className="qm-kpi-dot" style={{ background: 'var(--swipe-up)' }} />
              <span className="qm-kpi-label">Kitaba</span>
              <strong className="tabular">{stats.bookmarked}</strong>
            </div>
            <div className="qm-kpi-item">
              <span className="qm-kpi-dot" style={{ background: 'var(--accent)' }} />
              <span className="qm-kpi-label">Ort. süre</span>
              <strong className="tabular">{avgMs > 0 ? formatDuration(avgMs) : '—'}</strong>
            </div>
          </div>
        </div>

        {/* Understanding Distribution Bar */}
        <div className="qm-summary-u-section">
          <div className="qm-summary-subhead">Kavrama Dağılımı</div>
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
          <div className="qm-u-legend tabular">
            <span>
              <i style={{ background: 'var(--u-tam)' }} /> {UNDERSTANDING_LABELS.tam}:{' '}
              <strong>{stats.tam}</strong>
            </span>
            <span>
              <i style={{ background: 'var(--u-kismen)' }} /> {UNDERSTANDING_LABELS.kismen}:{' '}
              <strong>{stats.kismen}</strong>
            </span>
            <span>
              <i style={{ background: 'var(--u-ezber)' }} /> {UNDERSTANDING_LABELS.ezber}:{' '}
              <strong>{stats.ezber}</strong>
            </span>
          </div>
        </div>

        {/* Kör Nokta Callout */}
        {stats.blindSpotChecks > 0 && (
          <div className="qm-summary-bs-banner">
            <Icon name="eye" size={18} />
            <div>
              <strong>
                Kör Nokta Kontrolü: {stats.blindSpotChecks} test · {stats.blindSpotCatches}{' '}
                yakalanan
              </strong>
              <p>
                {stats.blindSpotCatches > 0
                  ? 'Sahte ustalık tespit edilen kartlar tekrar kuyruğuna alındı!'
                  : 'Kontrol edilen tüm kör nokta kartlarında bilgin sağlam çıktı.'}
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* Stuck Cards Quick Review List */}
      {stuckCards.length > 0 && (
        <Card className="qm-summary-card">
          <div className="qm-summary-subhead">Takıldığın Sorular ({stuckCards.length})</div>
          <div className="qm-stuck-list">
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
                      <div style={{ fontWeight: 700, fontSize: 'var(--fs-s)' }}>
                        {q.exam} · {subj?.name ?? q.subjectId}
                      </div>
                      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                        {q.source ?? 'Soru'}
                        {q.questionNo != null ? ` · S.${q.questionNo}` : ''}
                      </div>
                      {errs.length > 0 && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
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
                        {isBookmarked ? 'Kitapta' : 'Kitaba ekle'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="edit"
                        onClick={() => setEditingErrorId(isEditing ? null : q.id)}
                      >
                        Hata tipi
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
        </Card>
      )}

      {/* CTAs */}
      <div className="qm-summary-ctas">
        {stuckCards.length > 0 && (
          <Button variant="primary" size="lg" icon="repeat" fullWidth onClick={onRetryStuck}>
            Takıldıklarını Tekrar Çalış ({stuckCards.length})
          </Button>
        )}
        <div className="qm-summary-cta-row">
          <Button variant="secondary" size="lg" icon="refresh" fullWidth onClick={onRepeatDeck}>
            Desteyi Tekrar Et
          </Button>
          <Button variant="ghost" size="lg" fullWidth onClick={onDone}>
            Ana Ekrana Dön
          </Button>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon="bar-chart"
          onClick={() => navigate('#/vault/analytics')}
        >
          Hata Analizini İncele
        </Button>
      </div>
    </div>
  );
}
