import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { navigate } from '../../app/router';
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
  InfoTip,
  PageHeader,
  QuestionThumb,
  Sheet,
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
type DenemeSection = 'nets' | 'questions' | 'note';

export function DenemeDetail({ denemeId }: DenemeDetailProps) {
  const deneme = useLiveQuery(() => Denemeler.get(denemeId), [denemeId]);
  const allDenemeler = useLiveQuery(() => Denemeler.list(), [], []) ?? [];
  const allQuestions = useLiveQuery(() => Questions.listAll(false), [], []) ?? [];

  const [netsDraft, setNetsDraft] = useState<Record<string, NetEntry>>({});
  const [noteDraft, setNoteDraft] = useState('');
  const [dirty, setDirty] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openSection, setOpenSection] = useState<DenemeSection>('nets');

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
      <div className="qm-page qm-vault-page">
        <Card className="qm-section-card">
          <p className="qm-vault-muted">Yükleniyor...</p>
        </Card>
      </div>
    );
  }

  if (!deneme || deneme.deletedAt !== null) {
    return (
      <div className="qm-page qm-vault-page">
        <Card className="qm-section-card">
          <EmptyState
            icon="alert"
            title="Deneme bulunamadı"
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
    toast('Kaydedildi', 'success');
  };

  const handleDelete = async () => {
    await Denemeler.softDelete(deneme.id);
    setDeleteOpen(false);
    toast('Deneme silindi', 'info');
    navigate('#/vault/denemeler', { replace: true });
  };

  const sectionToggles: { id: DenemeSection; label: string; count?: number }[] = [
    { id: 'nets', label: 'Netler' },
    { id: 'questions', label: 'Sorular', count: denemeQuestions.length },
    { id: 'note', label: 'Not' },
  ];

  return (
    <div className="qm-page qm-vault-page">
      <PageHeader
        title={deneme.name}
        back="#/vault/denemeler"
        info="Doğru, yanlış ve boş sayılarını gir; netlerin otomatik hesaplansın (4 yanlış 1 doğruyu götürür)."
        actions={
          <Button
            variant="secondary"
            size="sm"
            aria-label="Diğer işlemler"
            onClick={() => setMenuOpen(true)}
            className="qm-overflow-btn qm-press"
          >
            ⋯
          </Button>
        }
      />

      {/* Key facts as chips */}
      <div className="qm-qdetail-facts qm-stagger" style={{ marginBottom: 'var(--space-3)' }}>
        <Badge tone="primary">{deneme.exam}</Badge>
        {summary.totalNet !== null && (
          <Badge tone="success" className="tabular">
            {summary.totalNet.toFixed(2)} Net
          </Badge>
        )}
        <Badge tone="neutral" className="tabular">
          {denemeQuestions.length} soru
        </Badge>
        {deneme.publisher && <Badge tone="neutral">{deneme.publisher}</Badge>}
        <Badge tone="neutral">{formatTrDate(deneme.date, 'short')}</Badge>
      </div>

      {/* Primary 1 Action */}
      <div className="qm-qdetail-primary-bar" style={{ marginBottom: 'var(--space-4)' }}>
        <Button
          variant="primary"
          size="md"
          icon="play"
          disabled={denemeQuestions.length === 0}
          onClick={() =>
            navigate(`#/review/session?o=${encodeDeckOptions(errorDeckForDeneme(deneme.id))}`)
          }
          className="qm-press"
          style={{ flex: 1 }}
        >
          Hataları Çalış
        </Button>
        {dirty && (
          <Button variant="primary" size="md" icon="check" onClick={handleSaveNets} className="qm-press">
            Kaydet
          </Button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        {/* Net Trend Sparkline */}
        {sameExamTrend.length > 0 && (
          <Card className="qm-section-card qm-fade-in">
            <div className="qm-section-head" style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <h3 className="qm-section-title">{deneme.exam} Trendi</h3>
                <InfoTip text="Turuncu nokta bu denemeyi gösterir (4 yanlış 1 doğruyu götürür)." />
              </div>
              {summary.totalNet !== null && (
                <strong style={{ fontSize: 'var(--fs-l)', color: 'var(--section-accent)' }} className="tabular">
                  {summary.totalNet.toFixed(2)} net
                </strong>
              )}
            </div>
            <NetSparkline points={sameExamTrend} accent="var(--section-accent)" highlightId={deneme.id} />
          </Card>
        )}

        {/* 1-word section toggles */}
        <div className="qm-detail-toggles" role="tablist" aria-label="Deneme bölümleri">
          {sectionToggles.map((sec) => (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={openSection === sec.id}
              className={`qm-detail-toggle-btn qm-press ${openSection === sec.id ? 'active' : ''}`}
              onClick={() => setOpenSection(sec.id)}
            >
              <span>{sec.label}</span>
              {sec.count !== undefined && sec.count > 0 && (
                <span className="qm-detail-toggle-count tabular">{sec.count}</span>
              )}
            </button>
          ))}
        </div>

        {/* Section: Netler */}
        {openSection === 'nets' && (
          <Card className="qm-section-card qm-fade-in">
            <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <h3 className="qm-section-title">Net Tablosu</h3>
                <InfoTip text="Doğru, yanlış ve boş sayılarını gir; net otomatik hesaplanır." />
              </div>
              <Button variant="primary" size="sm" disabled={!dirty} onClick={handleSaveNets}>
                Kaydet
              </Button>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="qm-net-table">
                <thead>
                  <tr>
                    <th>Ders</th>
                    <th>D</th>
                    <th>Y</th>
                    <th>B</th>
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
                          <div style={{ fontWeight: 700 }}>{subj.short}</div>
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
                        <td className="tabular" style={{ fontWeight: 700, color: 'var(--section-accent)' }}>
                          {row.d > 0 || row.y > 0 ? net.toFixed(2) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td style={{ fontWeight: 800 }}>TOPLAM</td>
                    <td className="tabular" style={{ fontWeight: 700 }}>{summary.totalD}</td>
                    <td className="tabular" style={{ fontWeight: 700 }}>{summary.totalY}</td>
                    <td className="tabular" style={{ fontWeight: 700 }}>{summary.totalB}</td>
                    <td className="tabular" style={{ fontWeight: 800, color: 'var(--section-accent)' }}>
                      {summary.totalNet !== null ? summary.totalNet.toFixed(2) : '—'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        )}

        {/* Section: Sorular */}
        {openSection === 'questions' && (
          <Card className="qm-section-card qm-fade-in">
            {denemeQuestions.length === 0 ? (
              <EmptyState
                icon="image"
                title="Soru yok"
                action={
                  <Button variant="primary" icon="plus" onClick={() => navigate('#/capture')}>
                    Soru Ekle
                  </Button>
                }
              />
            ) : (
              <div className="qm-qlist qm-stagger">
                {denemeQuestions.map((q) => {
                  const subj = subjectById(q.subjectId);
                  const topic = topicById(q.topicId);
                  return (
                    <div
                      key={q.id}
                      role="button"
                      tabIndex={0}
                      className="qm-qrow qm-press"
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
                          {q.questionNo != null && <Badge tone="primary">S.{q.questionNo}</Badge>}
                          <Badge tone="neutral">{subj?.short ?? q.subjectId}</Badge>
                          <Badge tone={INTENT_TONES[q.intent]}>{INTENT_LABELS[q.intent]}</Badge>
                        </div>
                        <div className="qm-qrow-title">{topic?.name ?? 'Konu yok'}</div>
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
        )}

        {/* Section: Not */}
        {openSection === 'note' && (
          <Card className="qm-section-card qm-fade-in">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <TextArea
                label="Not"
                value={noteDraft}
                onChange={(e) => {
                  setNoteDraft(e.target.value);
                  setDirty(true);
                }}
                placeholder="Süre, dikkat, genel not..."
              />
              {dirty && (
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button variant="primary" size="sm" onClick={handleSaveNets}>
                    Kaydet
                  </Button>
                </div>
              )}
            </div>
          </Card>
        )}
      </div>

      {/* Overflow Actions Sheet */}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="İşlemler">
        <div className="qm-sheet-actions-list">
          <Button
            variant="secondary"
            icon="vault"
            onClick={() => {
              setMenuOpen(false);
              navigate(`#/vault?f=${encodeFilter({ denemeIds: [deneme.id] })}`);
            }}
          >
            Kasada Gör
          </Button>
          <Button
            variant="secondary"
            icon="book"
            disabled={denemeQuestions.length === 0}
            onClick={() => {
              setMenuOpen(false);
              navigate(`#/books/new?f=${encodeFilter({ denemeIds: [deneme.id] })}`);
            }}
          >
            Fasikül Üret
          </Button>
          <Button
            variant="ghost"
            icon="trash"
            style={{ color: 'var(--danger)' }}
            onClick={() => {
              setMenuOpen(false);
              setDeleteOpen(true);
            }}
          >
            Sil
          </Button>
        </div>
      </Sheet>

      <ConfirmDialog
        open={deleteOpen}
        title="Denemeyi sil"
        description={`"${deneme.name}" silinecek, sorular kasada kalır.`}
        confirmLabel="Sil"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
