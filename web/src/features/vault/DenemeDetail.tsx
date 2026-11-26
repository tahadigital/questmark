import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { goBack, navigate } from '../../app/router';
import { encodeDeckOptions, encodeFilter } from '../../core/db/query';
import { Denemeler, Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import {
  ERROR_TYPE_COLORS,
  ERROR_TYPE_LABELS,
  INTENT_LABELS,
  INTENT_TONES,
} from '../../core/taxonomy/labels';
import { subjectById, subjectsByExam } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import { formatTrDate } from '../../core/time';
import { errorDeckForDeneme } from '../../scheduler/deck';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  QuestionThumb,
  TextArea,
} from '../../ui';
import {
  computeDenemeNetSummary,
  computeSubjectNet,
  type DenemeTrendPoint,
} from './analytics';
import { NetSparkline } from './charts';

export interface DenemeDetailProps {
  denemeId: string;
}

type NetEntry = { d: number; y: number; b: number };

export function DenemeDetail({ denemeId }: DenemeDetailProps) {
  const deneme = useLiveQuery(() => Denemeler.get(denemeId), [denemeId]);
  const allDenemeler = useLiveQuery(() => Denemeler.list(), [], []) ?? [];
  const allQuestions = useLiveQuery(() => Questions.listAll(false), [], []) ?? [];

  const [netsDraft, setNetsDraft] = useState<Record<string, NetEntry>>({});
  const [noteDraft, setNoteDraft] = useState('');
  const [dirty, setDirty] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (deneme && !dirty) {
      setNetsDraft(deneme.nets ? structuredClone(deneme.nets) : {});
      setNoteDraft(deneme.note ?? '');
    }
  }, [deneme, dirty]);

  const denemeQuestions = useMemo(
    () =>
      allQuestions
        .filter((q) => q.denemeId === denemeId)
        .sort((a, b) => (a.questionNo ?? 9999) - (b.questionNo ?? 9999) || a.createdAt - b.createdAt),
    [allQuestions, denemeId],
  );

  const sameExamTrend = useMemo<DenemeTrendPoint[]>(() => {
    if (!deneme) return [];
    return allDenemeler
      .filter((d) => d.exam === deneme.exam)
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
      .map((d) => {
        const summary =
          d.id === deneme.id
            ? computeDenemeNetSummary({ ...d, nets: netsDraft })
            : computeDenemeNetSummary(d);
        return summary.totalNet !== null
          ? { denemeId: d.id, name: d.name, date: d.date, net: summary.totalNet }
          : null;
      })
      .filter((x): x is DenemeTrendPoint => x !== null);
  }, [allDenemeler, deneme, netsDraft]);

  if (deneme === undefined) {
    return (
      <div className="qm-page">
        <Card>
          <p className="qm-vault-muted">Deneme yükleniyor...</p>
        </Card>
      </div>
    );
  }

  if (!deneme || deneme.deletedAt !== null) {
    return (
      <div className="qm-page">
        <Card>
          <EmptyState
            icon="alert"
            title="Deneme bulunamadı"
            description="Bu deneme silinmiş veya mevcut değil."
            action={
              <Button variant="secondary" onClick={() => navigate('#/vault/denemeler')}>
                Denemelere Dön
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const subjects = subjectsByExam(deneme.exam);
  const summary = computeDenemeNetSummary({ ...deneme, nets: netsDraft });

  const updateNetField = (subjectId: string, field: keyof NetEntry, rawVal: string) => {
    const num = Math.max(0, Math.floor(Number(rawVal) || 0));
    setNetsDraft((prev) => ({
      ...prev,
      [subjectId]: {
        d: prev[subjectId]?.d ?? 0,
        y: prev[subjectId]?.y ?? 0,
        b: prev[subjectId]?.b ?? 0,
        [field]: num,
      },
    }));
    setDirty(true);
  };

  const handleSaveNets = async () => {
    await Denemeler.update(deneme.id, {
      nets: netsDraft,
      note: noteDraft,
    });
    setDirty(false);
    toast('Deneme netleri kaydedildi', 'success');
  };

  const handleDelete = async () => {
    await Denemeler.softDelete(deneme.id);
    setDeleteOpen(false);
    toast('Deneme silindi', 'info');
    navigate('#/vault/denemeler', { replace: true });
  };

  return (
    <div className="qm-page">
      <div style={{ marginBottom: 'var(--space-3)' }}>
        <Button
          variant="ghost"
          size="sm"
          icon="arrow-left"
          onClick={() => goBack('#/vault/denemeler')}
          style={{ marginLeft: -8 }}
        >
          Denemelere Dön
        </Button>
      </div>

      <header className="qm-page-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Badge tone="primary">{deneme.exam}</Badge>
            {summary.totalNet !== null && (
              <Badge tone="success" className="tabular">
                Toplam: {summary.totalNet.toFixed(2)} Net
              </Badge>
            )}
            <Badge tone="neutral" className="tabular">
              {denemeQuestions.length} soru
            </Badge>
          </div>
          <h1 className="qm-page-title">{deneme.name}</h1>
          <p className="qm-page-subtitle">
            {[deneme.publisher, formatTrDate(deneme.date, 'long')].filter(Boolean).join(' · ')}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button
            variant="secondary"
            size="sm"
            icon="vault"
            onClick={() => navigate(`#/vault?f=${encodeFilter({ denemeIds: [deneme.id] })}`)}
          >
            Hatalarına Dön
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon="play"
            disabled={denemeQuestions.length === 0}
            onClick={() =>
              navigate(`#/review/session?o=${encodeDeckOptions(errorDeckForDeneme(deneme.id))}`)
            }
          >
            Hatalarını Çalış
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="book"
            disabled={denemeQuestions.length === 0}
            onClick={() => navigate(`#/books/new?f=${encodeFilter({ denemeIds: [deneme.id] })}`)}
          >
            Deneme Hata Fasikülü
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            style={{ color: 'var(--danger)' }}
            onClick={() => setDeleteOpen(true)}
          >
            Sil
          </Button>
        </div>
      </header>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        {/* Net Trend Sparkline for same exam */}
        {sameExamTrend.length > 0 && (
          <Card>
            <div className="qm-section-head" style={{ marginBottom: 8 }}>
              <div>
                <h3 className="qm-section-title">{deneme.exam} Net Gelişimi</h3>
                <p className="qm-section-sub">Turuncu nokta bu denemeyi gösterir (4 yanlış 1 doğruyu götürür)</p>
              </div>
              {summary.totalNet !== null && (
                <strong style={{ fontSize: 'var(--fs-l)', color: 'var(--primary)' }} className="tabular">
                  {summary.totalNet.toFixed(2)} net
                </strong>
              )}
            </div>
            <NetSparkline points={sameExamTrend} highlightId={deneme.id} />
          </Card>
        )}

        {/* Deneme Net Takipçisi (§14-A15) */}
        <Card>
          <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
            <div>
              <h3 className="qm-section-title">Deneme Net Takipçisi</h3>
              <p className="qm-section-sub">Doğru / Yanlış / Boş sayılarını gir — netler otomatik hesaplanır</p>
            </div>
            <Button variant="primary" size="sm" disabled={!dirty} onClick={handleSaveNets}>
              Netleri Kaydet
            </Button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="qm-net-table">
              <thead>
                <tr>
                  <th>Ders</th>
                  <th>Doğru</th>
                  <th>Yanlış</th>
                  <th>Boş</th>
                  <th>Net</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((subj) => {
                  const row = netsDraft[subj.id] ?? { d: 0, y: 0, b: 0 };
                  const net = computeSubjectNet(row.d, row.y);
                  return (
                    <tr key={subj.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{subj.name}</div>
                        {subj.questionCount && (
                          <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
                            {subj.questionCount} soru
                          </div>
                        )}
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={subj.questionCount ?? 120}
                          className="qm-net-input"
                          value={row.d || ''}
                          placeholder="0"
                          aria-label={`${subj.name} doğru`}
                          onChange={(e) => updateNetField(subj.id, 'd', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={subj.questionCount ?? 120}
                          className="qm-net-input"
                          value={row.y || ''}
                          placeholder="0"
                          aria-label={`${subj.name} yanlış`}
                          onChange={(e) => updateNetField(subj.id, 'y', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={subj.questionCount ?? 120}
                          className="qm-net-input"
                          value={row.b || ''}
                          placeholder="0"
                          aria-label={`${subj.name} boş`}
                          onChange={(e) => updateNetField(subj.id, 'b', e.target.value)}
                        />
                      </td>
                      <td className="tabular" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                        {row.d > 0 || row.y > 0 ? net.toFixed(2) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td style={{ fontWeight: 800 }}>TOPLAM</td>
                  <td className="tabular" style={{ fontWeight: 700 }}>
                    {summary.totalD}
                  </td>
                  <td className="tabular" style={{ fontWeight: 700 }}>
                    {summary.totalY}
                  </td>
                  <td className="tabular" style={{ fontWeight: 700 }}>
                    {summary.totalB}
                  </td>
                  <td className="tabular" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                    {summary.totalNet !== null ? summary.totalNet.toFixed(2) : '—'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div style={{ marginTop: 'var(--space-3)' }}>
            <TextArea
              label="Deneme Değerlendirme Notu"
              value={noteDraft}
              onChange={(e) => {
                setNoteDraft(e.target.value);
                setDirty(true);
              }}
              placeholder="Süre yönetimi, dikkat hataları, genel değerlendirme..."
            />
          </div>
        </Card>

        {/* Questions of this Deneme */}
        <Card>
          <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
            <div>
              <h3 className="qm-section-title">Bu Denemedeki Sorular ({denemeQuestions.length})</h3>
              <p className="qm-section-sub">Detayını görmek için bir soruya tıkla</p>
            </div>
          </div>

          {denemeQuestions.length === 0 ? (
            <EmptyState
              icon="image"
              title="Bu denemeye bağlı soru yok"
              description="Soru eklerken bu denemeyi seçtiğinde tüm yanlışların burada toplanır."
              action={
                <Button variant="primary" icon="plus" onClick={() => navigate('#/capture')}>
                  Soru Ekle
                </Button>
              }
            />
          ) : (
            <div className="qm-qlist">
              {denemeQuestions.map((q) => {
                const subj = subjectById(q.subjectId);
                const topic = topicById(q.topicId);
                return (
                  <div
                    key={q.id}
                    role="button"
                    tabIndex={0}
                    className="qm-qrow"
                    onClick={() => navigate(`#/vault/q/${q.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`#/vault/q/${q.id}`);
                      }
                    }}
                  >
                    <QuestionThumb question={q} size="sm" />
                    <div className="qm-qrow-main">
                      <div className="qm-qrow-top">
                        {q.questionNo != null && <Badge tone="primary">Soru {q.questionNo}</Badge>}
                        <Badge tone="neutral">{subj?.short ?? q.subjectId}</Badge>
                        <Badge tone={INTENT_TONES[q.intent]}>{INTENT_LABELS[q.intent]}</Badge>
                      </div>
                      <div className="qm-qrow-title">{topic?.name ?? 'Konu belirtilmedi'}</div>
                      {q.note && <div className="qm-qrow-sub">{q.note}</div>}
                    </div>
                    <div className="qm-qrow-right">
                      {q.errorTypes.slice(0, 1).map((et) => (
                        <span
                          key={et}
                          className="qm-err-pill"
                          style={{ borderColor: ERROR_TYPE_COLORS[et], color: ERROR_TYPE_COLORS[et] }}
                        >
                          {ERROR_TYPE_LABELS[et].split(' ')[0]}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Denemeyi sil"
        description={`"${deneme.name}" denemesi silinecek (bağlı sorular kasada kalır). Devam edilsin mi?`}
        confirmLabel="Sil"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
