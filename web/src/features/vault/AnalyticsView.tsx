import { navigate } from '../../app/router';
import { encodeFilter } from '../../core/db/query';
import {
  ERROR_TYPE_LABELS,
  ERROR_TYPE_PRIMARY,
  UNDERSTANDING_LABELS,
  UNDERSTANDING_LIST,
} from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import type { ErrorType } from '../../core/types';
import { Badge, Card } from '../../ui';
import type { AnalyticsSnapshot } from './analytics';
import { ActivityHeatmap, ErrorDonutChart, SubjectBarChart } from './charts';
import { WeakLinkMatrix } from './WeakLinkMatrix';

export interface AnalyticsViewProps {
  snapshot: AnalyticsSnapshot;
}

export function AnalyticsView({ snapshot }: AnalyticsViewProps) {
  const { totals, stuckBySubject, errorTypeDist, errorTypeBySubject, understandingDist, activity, weakTopics } =
    snapshot;

  const openFilteredVault = (f: Parameters<typeof encodeFilter>[0]) => {
    navigate(`#/vault?f=${encodeFilter(f)}`);
  };

  const matrixSubjects = Object.entries(errorTypeBySubject)
    .map(([subjectId, counts]) => ({
      subjectId,
      counts,
      total: Object.values(counts).reduce((a, b) => a + b, 0),
    }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);

  const maxMatrixCell = Math.max(
    1,
    ...matrixSubjects.flatMap((row) => ERROR_TYPE_PRIMARY.map((et) => row.counts[et] ?? 0)),
  );

  const totalUnder =
    understandingDist.tam + understandingDist.kismen + understandingDist.ezber + understandingDist.none;

  return (
    <div className="qm-analytics-root">
      {/* KPI strip */}
      <div className="qm-kpi-grid">
        <Card interactive className="qm-kpi-card" onClick={() => openFilteredVault({})}>
          <span className="qm-kpi-label">Toplam Soru</span>
          <strong className="qm-kpi-val tabular">{totals.questions}</strong>
          <span className="qm-kpi-hint tabular">{totals.due} vadesi gelen</span>
        </Card>

        <Card
          interactive
          className="qm-kpi-card"
          onClick={() => openFilteredVault({ intents: ['yanlis'] })}
        >
          <span className="qm-kpi-label">Açık Takılma</span>
          <strong className="qm-kpi-val tabular" style={{ color: 'var(--danger)' }}>
            {totals.stuckOpen}
          </strong>
          <span className="qm-kpi-hint">Çözülmeyi bekleyen</span>
        </Card>

        <Card
          interactive
          className="qm-kpi-card"
          onClick={() => openFilteredVault({ understandings: ['tam'] })}
        >
          <span className="qm-kpi-label">Tam Kavranan</span>
          <strong className="qm-kpi-val tabular" style={{ color: 'var(--success)' }}>
            {totals.mastered}
          </strong>
          <span className="qm-kpi-hint tabular">
            {totals.questions > 0 ? `%${Math.round((totals.mastered / totals.questions) * 100)}` : '%0'} oran
          </span>
        </Card>

        <Card
          interactive
          className="qm-kpi-card"
          onClick={() => openFilteredVault({ minLapses: 3 })}
        >
          <span className="qm-kpi-label">Kronik Hatalar</span>
          <strong className="qm-kpi-val tabular" style={{ color: 'var(--accent)' }}>
            {totals.leeches}
          </strong>
          <span className="qm-kpi-hint">≥3 takılma / ≥4 hata</span>
        </Card>

        <Card className="qm-kpi-card">
          <span className="qm-kpi-label">Kör Nokta Yakalama</span>
          <strong className="qm-kpi-val tabular" style={{ color: 'var(--violet)' }}>
            %{Math.round(totals.blindSpotCatchRate * 100)}
          </strong>
          <span className="qm-kpi-hint tabular">
            {totals.blindSpotCatches}/{totals.blindSpotChecks} kontrol
          </span>
        </Card>
      </div>

      {/* Weak Link Matrix (§14-A8) */}
      <WeakLinkMatrix items={weakTopics} />

      {/* Charts 2-column grid */}
      <div className="qm-analytics-two-col">
        <Card className="qm-analytics-card">
          <div className="qm-section-head">
            <div>
              <h3 className="qm-section-title">Ders Bazında Takılmalar</h3>
              <p className="qm-section-sub">Açık takılma / toplam soru — derse dokunarak filtrele</p>
            </div>
          </div>
          <SubjectBarChart
            data={stuckBySubject}
            onSelectSubject={(subjectId) => openFilteredVault({ subjectIds: [subjectId] })}
          />
        </Card>

        <Card className="qm-analytics-card">
          <div className="qm-section-head">
            <div>
              <h3 className="qm-section-title">Hata Tipi Dağılımı</h3>
              <p className="qm-section-sub">Hangi nedenle takılıyorsun? Dilime dokunarak soruları gör</p>
            </div>
          </div>
          <ErrorDonutChart
            dist={errorTypeDist}
            onSelectErrorType={(errorType) => openFilteredVault({ errorTypes: [errorType] })}
          />
        </Card>
      </div>

      {/* Understanding distribution bar */}
      {totalUnder > 0 && (
        <Card className="qm-analytics-card">
          <div className="qm-section-head">
            <div>
              <h3 className="qm-section-title">Kavrama Düzeyi Dağılımı</h3>
              <p className="qm-section-sub">Kartların güncel hakimiyet durumu</p>
            </div>
          </div>
          <div className="qm-under-bar">
            {understandingDist.tam > 0 && (
              <div
                style={{ width: `${(understandingDist.tam / totalUnder) * 100}%`, background: 'var(--u-tam)' }}
                title={`Tam Kavradım: ${understandingDist.tam}`}
              />
            )}
            {understandingDist.kismen > 0 && (
              <div
                style={{
                  width: `${(understandingDist.kismen / totalUnder) * 100}%`,
                  background: 'var(--u-kismen)',
                }}
                title={`Kısmen: ${understandingDist.kismen}`}
              />
            )}
            {understandingDist.ezber > 0 && (
              <div
                style={{ width: `${(understandingDist.ezber / totalUnder) * 100}%`, background: 'var(--u-ezber)' }}
                title={`Ezber / Net Değil: ${understandingDist.ezber}`}
              />
            )}
            {understandingDist.none > 0 && (
              <div
                style={{ width: `${(understandingDist.none / totalUnder) * 100}%`, background: 'var(--surface-3)' }}
                title={`Henüz Tekrar Edilmedi: ${understandingDist.none}`}
              />
            )}
          </div>
          <div className="qm-under-legend">
            {UNDERSTANDING_LIST.map((u) => (
              <button
                key={u}
                type="button"
                className="qm-under-pill"
                onClick={() => openFilteredVault({ understandings: [u] })}
              >
                <span className="qm-legend-dot" style={{ background: `var(--u-${u})` }} />
                <span>{UNDERSTANDING_LABELS[u]}</span>
                <strong className="tabular">{understandingDist[u]}</strong>
              </button>
            ))}
            <span className="qm-under-pill static">
              <span className="qm-legend-dot" style={{ background: 'var(--surface-3)' }} />
              <span>Tekrar Bekliyor</span>
              <strong className="tabular">{understandingDist.none}</strong>
            </span>
          </div>
        </Card>
      )}

      {/* Error Type x Subject heat table */}
      {matrixSubjects.length > 0 && (
        <Card className="qm-analytics-card">
          <div className="qm-section-head">
            <div>
              <h3 className="qm-section-title">Ders × Hata Tipi Isı Tablosu</h3>
              <p className="qm-section-sub">Hücrelere dokunarak o dersin ilgili hata tipindeki sorularına geç</p>
            </div>
          </div>
          <div className="qm-heat-table-scroll">
            <table className="qm-heat-table">
              <thead>
                <tr>
                  <th>Ders</th>
                  {ERROR_TYPE_PRIMARY.map((et) => (
                    <th key={et}>{ERROR_TYPE_LABELS[et].split(' ')[0]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrixSubjects.map((row) => {
                  const subj = subjectById(row.subjectId);
                  return (
                    <tr key={row.subjectId}>
                      <td className="qm-heat-subj">{subj ? `${subj.exam} ${subj.short}` : row.subjectId}</td>
                      {ERROR_TYPE_PRIMARY.map((et: ErrorType) => {
                        const val = row.counts[et] ?? 0;
                        const alpha = val > 0 ? 0.14 + (val / maxMatrixCell) * 0.65 : 0;
                        return (
                          <td key={et}>
                            {val > 0 ? (
                              <button
                                type="button"
                                className="qm-heat-cell tabular"
                                style={{ backgroundColor: `rgb(204 85 70 / ${alpha.toFixed(2)})` }}
                                onClick={() =>
                                  openFilteredVault({ subjectIds: [row.subjectId], errorTypes: [et] })
                                }
                                title={`${subj?.name ?? row.subjectId} · ${ERROR_TYPE_LABELS[et]}: ${val}`}
                              >
                                {val}
                              </button>
                            ) : (
                              <span className="qm-heat-zero">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* 120-day Activity Heatmap */}
      <Card className="qm-analytics-card">
        <div className="qm-section-head">
          <div>
            <h3 className="qm-section-title">Tekrar Aktivitesi (Son 120 Gün)</h3>
            <p className="qm-section-sub">Her kare bir günü temsil eder</p>
          </div>
          <Badge tone="primary" className="tabular">
            {activity.reduce((s, d) => s + d.reviews, 0)} tekrar
          </Badge>
        </div>
        <ActivityHeatmap data={activity} />
      </Card>
    </div>
  );
}
