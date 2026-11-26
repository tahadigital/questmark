import { useState } from 'react';
import { navigate } from '../../app/router';
import { encodeDeckOptions, encodeFilter } from '../../core/db/query';
import { Denemeler } from '../../core/db/repos';
import { toast } from '../../core/events';
import {
  ERROR_TYPE_COLORS,
  ERROR_TYPE_LABELS,
  ERROR_TYPE_ORDER,
  EXAM_LIST,
} from '../../core/taxonomy/labels';
import { PUBLISHERS } from '../../core/taxonomy/publishers';
import { formatTrDate, todayIso } from '../../core/time';
import type { Exam } from '../../core/types';
import { errorDeckForDeneme } from '../../scheduler/deck';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  SegmentedControl,
  TextField,
} from '../../ui';
import type { DenemeGroupStat, DenemeTrendPoint } from './analytics';
import { NetSparkline } from './charts';

export interface DenemeListProps {
  groups: DenemeGroupStat[];
  trends: Record<Exam, DenemeTrendPoint[]>;
}

export function DenemeList({ groups, trends }: DenemeListProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [publisher, setPublisher] = useState('');
  const [date, setDate] = useState(() => todayIso());
  const [exam, setExam] = useState<Exam>('TYT');

  const handleCreate = async () => {
    if (!name.trim()) return;
    const created = await Denemeler.create({
      name: name.trim(),
      publisher: publisher.trim() || null,
      date: date || todayIso(),
      exam,
    });
    setCreateOpen(false);
    setName('');
    setPublisher('');
    toast(`"${created.name}" denemesi oluşturuldu`, 'success');
    navigate(`#/vault/deneme/${created.id}`);
  };

  const activeTrends = EXAM_LIST.map((ex) => ({ exam: ex, points: trends[ex] })).filter(
    (t) => t.points.length > 0,
  );

  return (
    <div>
      <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
        <div>
          <h2 className="qm-section-title">Denemeler & Net Takibi</h2>
          <p className="qm-section-sub">
            Her denemenin hatalarına dön, tek dokunuşla çalış veya hata fasikülü üret
          </p>
        </div>
        <Button variant="primary" size="sm" icon="plus" onClick={() => setCreateOpen(true)}>
          Yeni Deneme
        </Button>
      </div>

      {/* Per-exam Net Trend Sparklines (§14-A15) */}
      {activeTrends.length > 0 && (
        <div className="qm-deneme-trends">
          {activeTrends.map(({ exam: ex, points }) => {
            const latest = points[points.length - 1];
            const prev = points.length >= 2 ? points[points.length - 2] : null;
            const delta = prev ? Math.round((latest.net - prev.net) * 100) / 100 : null;
            return (
              <Card key={ex}>
                <div className="qm-section-head" style={{ marginBottom: 8 }}>
                  <div>
                    <Badge tone="primary">{ex} Net Trendi</Badge>
                    <div style={{ marginTop: 4, fontSize: 'var(--fs-l)', fontWeight: 800 }} className="tabular">
                      {latest.net.toFixed(2)} net
                      {delta !== null && (
                        <span
                          style={{
                            marginLeft: 8,
                            fontSize: 'var(--fs-xs)',
                            color: delta >= 0 ? 'var(--success)' : 'var(--danger)',
                          }}
                        >
                          {delta >= 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                  <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>
                    {points.length} deneme
                  </span>
                </div>
                <NetSparkline
                  points={points}
                  accent={ex === 'TYT' ? 'var(--primary)' : ex === 'AYT' ? 'var(--info)' : 'var(--violet)'}
                />
              </Card>
            );
          })}
        </div>
      )}

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon="bar-chart"
            title="Henüz deneme kaydı yok"
            description="Çözdüğün denemeleri ekleyip netlerini takip edebilir, tüm hatalarını tek yerden çalışabilirsin."
            action={
              <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
                İlk Denemeni Ekle
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="qm-deneme-grid">
          {groups.map((g) => {
            const totalErrs = ERROR_TYPE_ORDER.reduce((sum, et) => sum + g.errorTypes[et], 0);
            return (
              <Card
                key={g.deneme.id}
                interactive
                className="qm-deneme-card"
                onClick={() => navigate(`#/vault/deneme/${g.deneme.id}`)}
              >
                <div className="qm-deneme-card-head">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Badge tone="primary">{g.deneme.exam}</Badge>
                      {g.totalNet !== null && (
                        <Badge tone="success" className="tabular">
                          {g.totalNet.toFixed(2)} net
                        </Badge>
                      )}
                      {g.stuck > 0 && (
                        <Badge tone="danger" className="tabular">
                          {g.stuck} açık hata
                        </Badge>
                      )}
                    </div>
                    <h3 className="qm-deneme-name">{g.deneme.name}</h3>
                    <div className="qm-deneme-meta">
                      {[g.deneme.publisher, formatTrDate(g.deneme.date, 'short'), `${g.total} kayıtlı soru`]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>

                {totalErrs > 0 && (
                  <div className="qm-err-strip" title="Hata tipi dağılımı">
                    {ERROR_TYPE_ORDER.map((et) => {
                      const c = g.errorTypes[et];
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

                <div className="qm-deneme-actions" onClick={(e) => e.stopPropagation()}>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="vault"
                    onClick={() =>
                      navigate(`#/vault?f=${encodeFilter({ denemeIds: [g.deneme.id] })}`)
                    }
                  >
                    Hatalarına Dön
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    icon="play"
                    disabled={g.total === 0}
                    onClick={() =>
                      navigate(`#/review/session?o=${encodeDeckOptions(errorDeckForDeneme(g.deneme.id))}`)
                    }
                  >
                    Hatalarını Çalış
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="book"
                    disabled={g.total === 0}
                    onClick={() =>
                      navigate(`#/books/new?f=${encodeFilter({ denemeIds: [g.deneme.id] })}`)
                    }
                  >
                    Deneme Hata Fasikülü
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Deneme Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Deneme Ekle"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Vazgeç
            </Button>
            <Button variant="primary" disabled={!name.trim()} onClick={handleCreate}>
              Oluştur
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <SegmentedControl<Exam>
            fullWidth
            value={exam}
            options={EXAM_LIST.map((e) => ({ value: e, label: e }))}
            onChange={setExam}
          />
          <TextField
            label="Deneme Adı"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Örn: Özdebir TYT TG-4"
            autoFocus
          />
          <TextField
            label="Yayınevi (opsiyonel)"
            value={publisher}
            onChange={(e) => setPublisher(e.target.value)}
            list="qm-vault-publishers"
            placeholder="Örn: Özdebir, 3D, Orijinal..."
          />
          <datalist id="qm-vault-publishers">
            {PUBLISHERS.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <TextField
            label="Tarih"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
