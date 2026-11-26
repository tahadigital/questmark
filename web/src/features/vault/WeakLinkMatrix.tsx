import { navigate } from '../../app/router';
import { encodeFilter } from '../../core/db/query';
import { ERROR_TYPE_COLORS, ERROR_TYPE_LABELS, ERROR_TYPE_ORDER } from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import { Badge, Card } from '../../ui';
import type { WeakTopicItem } from './analytics';
import { TopicActions } from './TopicActions';

export interface WeakLinkMatrixProps {
  items: WeakTopicItem[];
  maxItems?: number;
}

export function WeakLinkMatrix({ items, maxItems = 10 }: WeakLinkMatrixProps) {
  const shown = items.slice(0, maxItems);

  return (
    <Card className="qm-analytics-card">
      <div className="qm-section-head">
        <div>
          <h3 className="qm-section-title">Zayıf Halka Matrisi</h3>
          <p className="qm-section-sub">
            En çok takıldığın konular ve baskın hata türleri — tek dokunuşla çalış veya fasikül üret
          </p>
        </div>
        {items.length > 0 && <Badge tone="danger">{items.length} zayıf konu</Badge>}
      </div>

      {shown.length === 0 ? (
        <p className="qm-vault-muted">
          Şu an kritik zayıf konu tespit edilmedi. Sorular çözdükçe zayıf halkalar burada sıralanır.
        </p>
      ) : (
        <div className="qm-weak-list">
          {shown.map((item, idx) => {
            const subj = subjectById(item.subjectId);
            const topic = topicById(item.topicId);
            const totalErrs = ERROR_TYPE_ORDER.reduce((sum, et) => sum + item.errorBreakdown[et], 0);
            const filterUrl = `#/vault?f=${encodeFilter({
              subjectIds: [item.subjectId],
              topicIds: [item.topicId],
            })}`;

            return (
              <div key={item.topicId} className="qm-weak-row">
                <div className="qm-weak-rank tabular">#{idx + 1}</div>
                <div className="qm-weak-info">
                  <button
                    type="button"
                    className="qm-weak-title-btn"
                    onClick={() => navigate(filterUrl)}
                  >
                    <span
                      className="qm-subj-dot"
                      style={{ backgroundColor: subj?.color ?? 'var(--primary)' }}
                    />
                    <span className="qm-weak-subj">{subj ? `${subj.exam} ${subj.short}` : item.subjectId}</span>
                    <span className="qm-weak-sep">·</span>
                    <span className="qm-weak-topic">{topic?.name ?? item.topicId}</span>
                  </button>

                  <div className="qm-weak-meta">
                    <Badge tone="danger" className="tabular">
                      {item.stuck}/{item.total} takılma
                    </Badge>
                    {item.dominantErrorType && (
                      <span
                        className="qm-err-pill"
                        style={{
                          borderColor: ERROR_TYPE_COLORS[item.dominantErrorType],
                          color: ERROR_TYPE_COLORS[item.dominantErrorType],
                        }}
                      >
                        <span
                          className="qm-err-pill-dot"
                          style={{ backgroundColor: ERROR_TYPE_COLORS[item.dominantErrorType] }}
                        />
                        {ERROR_TYPE_LABELS[item.dominantErrorType]} · %{item.dominantErrorPct}
                      </span>
                    )}
                    {item.lapses > 0 && (
                      <span className="qm-weak-lapses tabular">{item.lapses} tekrar hatası</span>
                    )}
                  </div>

                  {totalErrs > 0 && (
                    <div className="qm-err-strip" aria-hidden="true">
                      {ERROR_TYPE_ORDER.map((et) => {
                        const c = item.errorBreakdown[et];
                        if (c <= 0) return null;
                        return (
                          <div
                            key={et}
                            style={{
                              width: `${(c / totalErrs) * 100}%`,
                              backgroundColor: ERROR_TYPE_COLORS[et],
                            }}
                            title={`${ERROR_TYPE_LABELS[et]}: ${c}`}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>

                <TopicActions subjectId={item.subjectId} topicId={item.topicId} />
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
