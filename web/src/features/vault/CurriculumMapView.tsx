import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import { encodeDeckOptions, encodeFilter } from '../../core/db/query';
import { Denemeler } from '../../core/db/repos';
import { useSettings } from '../../core/settings';
import { EXAM_LIST } from '../../core/taxonomy/labels';
import { formatTrDate } from '../../core/time';
import type { DeckOptions, Exam } from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  Icon,
  InfoTip,
  NavTile,
  PageHeader,
  ProgressBar,
  TileGrid,
  type IconName,
} from '../../ui';
import {
  computeCurriculumMastery,
  computeTargetGap,
  generateWeeklyStudyPlan,
  type StudyBlockKind,
  type TopicMasteryEntry,
  type TopicMasteryStatus,
} from './curriculumPlan';
import './vault.css';

export interface CurriculumMapViewProps {
  embedded?: boolean;
}

type MapSubView = 'menu' | 'heatmap' | 'plan' | 'targets';

const STATUS_LABELS: Record<TopicMasteryStatus, string> = {
  untouched: 'Yeni',
  weak: 'Zayıf',
  learning: 'Gelişiyor',
  mastered: 'Hakim',
};

const BLOCK_ICONS: Record<StudyBlockKind, IconName> = {
  weak_topic: 'flame',
  due_review: 'repeat',
  blind_spot: 'eye',
  mini_exam: 'clipboard',
  subject_sweep: 'target',
};

export function CurriculumMapView({ embedded = false }: CurriculumMapViewProps): JSX.Element {
  const settings = useSettings();
  const questions = useLiveQuery(() => db.questions.toArray(), [], []) ?? [];
  const reviewLogs = useLiveQuery(() => db.reviewLogs.toArray(), [], []) ?? [];
  const denemeler = useLiveQuery(() => Denemeler.list(), [], []) ?? [];

  const [subView, setSubView] = useState<MapSubView>('menu');
  const [examFilter, setExamFilter] = useState<Exam | 'ALL'>('ALL');
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [selectedTopic, setSelectedTopic] = useState<TopicMasteryEntry | null>(null);

  const now = useMemo(() => Date.now(), [questions.length, reviewLogs.length, denemeler.length]);

  const mastery = useMemo(
    () => computeCurriculumMastery(questions, reviewLogs, now),
    [questions, reviewLogs, now],
  );

  const targetGap = useMemo(
    () => computeTargetGap(denemeler, settings, now),
    [denemeler, settings, now],
  );

  const weeklyPlan = useMemo(
    () => generateWeeklyStudyPlan(mastery, questions, settings, now),
    [mastery, questions, settings, now],
  );

  const visibleSubjects = useMemo(
    () =>
      examFilter === 'ALL'
        ? mastery.subjects
        : mastery.subjects.filter((s) => s.subject.exam === examFilter),
    [mastery.subjects, examFilter],
  );

  const isSubjectExpanded = (subjectId: string, totalQuestions: number): boolean => {
    if (subjectId in expandedSubjects) {
      return expandedSubjects[subjectId];
    }
    return totalQuestions > 0;
  };

  const toggleSubject = (subjectId: string, current: boolean) => {
    setExpandedSubjects((prev) => ({ ...prev, [subjectId]: !current }));
  };

  const setAllExpanded = (expanded: boolean) => {
    const next: Record<string, boolean> = {};
    for (const s of visibleSubjects) {
      next[s.subject.id] = expanded;
    }
    setExpandedSubjects((prev) => ({ ...prev, ...next }));
  };

  const startTopicReview = (topic: TopicMasteryEntry) => {
    const opts: DeckOptions = {
      mode: 'cram',
      filter: {
        exams: [topic.exam],
        subjectIds: [topic.subjectId],
        topicIds: [topic.topicId],
      },
      limit: Math.max(15, topic.totalQuestions),
      shuffle: false,
      blindSpotInjection: false,
      timer: 'stopwatch',
    };
    navigate(`#/review/session?o=${encodeDeckOptions(opts)}`);
  };

  const openTopicInVault = (topic: TopicMasteryEntry) => {
    const encoded = encodeFilter({
      exams: [topic.exam],
      subjectIds: [topic.subjectId],
      topicIds: [topic.topicId],
    });
    navigate(`#/vault?f=${encoded}`);
  };

  const subTitle =
    subView === 'heatmap'
      ? 'Hakimiyet Haritası'
      : subView === 'plan'
        ? 'Haftalık Plan'
        : subView === 'targets'
          ? 'Net Hedefleri'
          : 'Müfredat Haritası';

  const subInfo =
    subView === 'heatmap'
      ? `${mastery.totals.touchedTopics}/${mastery.totals.totalTopics} konuda soru var. Genel hakimiyet %${mastery.totals.masteryPct}.`
      : subView === 'plan'
        ? `Günlük ${targetGap.dailyStudyMinutes} dk bütçene göre 7 günlük otomatik çalışma dağılımı.`
        : subView === 'targets'
          ? `Sınav tarihi: ${formatTrDate(targetGap.examDate, 'long')} (${targetGap.daysRemaining} gün kaldı).`
          : '23 ÖSYM dersi, haftalık çalışma planı ve net hedeflerin tek yerde.';

  const inner = (
    <div className="qm-cmap-root" data-testid="curriculum-map-view">
      {/* MENU VIEW: Big colorful tiles → one focus per sub-view */}
      {subView === 'menu' && (
        <div className="qm-cmap-menu qm-fade-in">
          <div className="qm-cmap-menu-chips qm-stagger">
            <Badge tone="primary" className="tabular">
              %{mastery.totals.masteryPct} hakimiyet
            </Badge>
            <Badge tone="neutral" className="tabular">
              {targetGap.daysRemaining} gün
            </Badge>
            <Badge tone="neutral" className="tabular">
              {targetGap.dailyStudyMinutes} dk/gün
            </Badge>
          </div>

          <TileGrid columns={2}>
            <NavTile
              icon="map"
              label="Ders Haritası"
              tone="indigo"
              badge={`${mastery.totals.subjectCount}`}
              onClick={() => setSubView('heatmap')}
              info="23 ÖSYM dersindeki konu hakimiyet ısı haritası."
              data-testid="cmap-tile-heatmap"
            />
            <NavTile
              icon="calendar"
              label="7 Gün Plan"
              tone="teal"
              badge="7 gün"
              onClick={() => setSubView('plan')}
              info="Günlük çalışma sürene göre otomatik oluşturulan haftalık plan."
              data-testid="cmap-tile-plan"
            />
            <NavTile
              icon="target"
              label="Net Hedefi"
              tone="amber"
              badge={`${targetGap.daysRemaining}g`}
              onClick={() => setSubView('targets')}
              info="TYT ve AYT net hedeflerin ile son deneme ilerlemen."
              data-testid="cmap-tile-targets"
            />
            <NavTile
              icon="award"
              label="Altın Kurallar"
              tone="violet"
              href="#/vault/rules"
              info="Sorulardan çıkardığın kritik kurallar ve cep özet PDF."
            />
          </TileGrid>
        </div>
      )}

      {/* SUB-VIEW 1: Net Hedefleri */}
      {subView === 'targets' && (
        <Card className="qm-target-card qm-section-card qm-slide-up" data-testid="target-gap-card">
          <div className="qm-target-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Badge tone="primary" className="tabular">
                <Icon name="calendar" size={13} />
                {targetGap.daysRemaining} gün
              </Badge>
              <Badge tone="neutral" className="tabular">
                {targetGap.dailyStudyMinutes} dk/gün
              </Badge>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon="settings"
              onClick={() => navigate('#/account/settings/study')}
            >
              Düzenle
            </Button>
          </div>

          <div className="qm-target-grid qm-stagger">
            {([targetGap.tyt, targetGap.ayt] as const).map((g) => {
              const reached = g.gap !== null && g.gap <= 0;
              return (
                <div key={g.exam} className="qm-target-box" data-testid={`target-box-${g.exam.toLowerCase()}`}>
                  <div className="qm-target-box-top">
                    <div>
                      <strong className="qm-target-exam-name">{g.exam}</strong>
                      <div className="qm-target-deneme-sub">
                        {g.latestDenemeName ? g.latestDenemeName : 'Deneme yok'}
                      </div>
                    </div>
                    <div className="qm-target-numbers tabular">
                      <span className="qm-target-current">
                        {g.currentNet !== null ? g.currentNet.toFixed(2).replace(/\.00$/, '') : '—'}
                      </span>
                      <span className="qm-target-slash">/</span>
                      <span className="qm-target-goal">{g.targetNet} net</span>
                    </div>
                  </div>

                  <ProgressBar
                    value={g.progressPct}
                    ariaLabel={`${g.exam} net hedefi ilerlemesi`}
                  />

                  <div className="qm-target-box-foot">
                    <span className="tabular">
                      {g.gap === null
                        ? `Hedef ${g.targetNet}`
                        : reached
                          ? `+${Math.abs(g.gap).toFixed(1)} net`
                          : `${g.gap.toFixed(1)} net kaldı`}
                    </span>
                    {g.trendDelta !== null && (
                      <Badge tone={g.trendDelta >= 0 ? 'success' : 'danger'} className="tabular">
                        {g.trendDelta >= 0 ? `+${g.trendDelta}` : g.trendDelta}
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* SUB-VIEW 2: 7 Günlük Plan */}
      {subView === 'plan' && (
        <section className="qm-cmap-section qm-slide-up" data-testid="weekly-study-plan">
          <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Badge tone="primary" className="tabular">
                {targetGap.dailyStudyMinutes} dk/gün
              </Badge>
              <InfoTip text="Zayıf konular, vadesi gelen sorular ve kör nokta kontrollerine göre oluşturulur." />
            </div>
            <Button variant="primary" size="sm" icon="clipboard" onClick={() => navigate('#/review/exam')}>
              Mini Deneme
            </Button>
          </div>

          <div className="qm-plan-grid qm-stagger">
            {weeklyPlan.map((day) => (
              <Card
                key={day.dateIso}
                className={`qm-plan-day-card qm-section-card ${day.dayIndex === 0 ? 'is-today' : ''}`}
                data-testid="study-plan-day"
              >
                <div className="qm-plan-day-head">
                  <div>
                    <div className="qm-plan-day-title">{day.dayLabel}</div>
                    <div className="qm-plan-day-date">{formatTrDate(day.dateIso, 'short')}</div>
                  </div>
                  <Badge tone={day.dayIndex === 0 ? 'primary' : 'neutral'} className="tabular">
                    <Icon name="clock" size={12} />
                    {day.totalMinutes} dk
                  </Badge>
                </div>

                <div className="qm-plan-blocks">
                  {day.blocks.map((block) => (
                    <div key={block.id} className={`qm-plan-block is-${block.kind}`}>
                      <div className="qm-plan-block-top">
                        <span className="qm-plan-block-icon">
                          <Icon name={BLOCK_ICONS[block.kind]} size={14} />
                        </span>
                        <div className="qm-plan-block-text">
                          <div className="qm-plan-block-title">{block.title}</div>
                        </div>
                        <span className="qm-plan-block-min tabular">{block.minutes} dk</span>
                      </div>
                      <div className="qm-plan-block-foot">
                        <Button
                          variant={day.dayIndex === 0 && block.kind === 'weak_topic' ? 'primary' : 'secondary'}
                          size="sm"
                          icon="play"
                          onClick={() => navigate(block.href)}
                        >
                          Başla
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* SUB-VIEW 3: 23-Ders Harita */}
      {subView === 'heatmap' && (
        <section className="qm-cmap-section qm-slide-up" data-testid="curriculum-heatmap">
          <div className="qm-cmap-controls">
            <div className="qm-chip-group" role="group" aria-label="Müfredat sınav filtresi">
              <Chip selected={examFilter === 'ALL'} onClick={() => setExamFilter('ALL')}>
                Tümü ({mastery.totals.subjectCount})
              </Chip>
              {EXAM_LIST.map((ex) => (
                <Chip key={ex} selected={examFilter === ex} onClick={() => setExamFilter(ex)}>
                  {ex} ({mastery.byExam[ex].subjectCount})
                </Chip>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="qm-cmap-legend" aria-label="Hakimiyet renk göstergesi">
                {(['mastered', 'learning', 'weak', 'untouched'] as const).map((st) => (
                  <span key={st} className="qm-cmap-legend-item">
                    <span className={`qm-cmap-swatch is-${st}`} />
                    <span>{STATUS_LABELS[st]}</span>
                  </span>
                ))}
              </div>
              <Button variant="ghost" size="sm" onClick={() => setAllExpanded(true)}>
                Aç
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setAllExpanded(false)}>
                Kapat
              </Button>
            </div>
          </div>

          {selectedTopic && (
            <Card className="qm-topic-drill-card qm-fade-in" data-testid="selected-topic-drill">
              <div className="qm-topic-drill-top">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Badge tone="primary">{selectedTopic.exam}</Badge>
                    <Badge
                      tone={
                        selectedTopic.status === 'mastered'
                          ? 'success'
                          : selectedTopic.status === 'weak'
                            ? 'danger'
                            : selectedTopic.status === 'learning'
                              ? 'warning'
                              : 'neutral'
                      }
                    >
                      {STATUS_LABELS[selectedTopic.status]}
                    </Badge>
                    <Badge tone="neutral" className="tabular">
                      {selectedTopic.totalQuestions} soru · %{selectedTopic.masteryPct}
                    </Badge>
                  </div>
                  <h3 style={{ margin: '6px 0 0', fontSize: 'var(--fs-m)' }}>{selectedTopic.name}</h3>
                </div>

                <div className="qm-topic-drill-actions">
                  {selectedTopic.totalQuestions > 0 ? (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        icon="play"
                        onClick={() => startTopicReview(selectedTopic)}
                      >
                        Çalış
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="vault"
                        onClick={() => openTopicInVault(selectedTopic)}
                      >
                        Kasa
                      </Button>
                    </>
                  ) : (
                    <Button variant="primary" size="sm" icon="plus" onClick={() => navigate('#/capture')}>
                      Soru Ekle
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" icon="x" onClick={() => setSelectedTopic(null)}>
                    Kapat
                  </Button>
                </div>
              </div>
            </Card>
          )}

          <div className="qm-cmap-subjects qm-stagger">
            {visibleSubjects.map((entry) => {
              const expanded = isSubjectExpanded(entry.subject.id, entry.totalQuestions);
              return (
                <Card
                  key={entry.subject.id}
                  padded={false}
                  className="qm-cmap-subject-card qm-section-card"
                  data-testid="curriculum-subject-card"
                  data-subject-id={entry.subject.id}
                >
                  <button
                    type="button"
                    className="qm-cmap-subject-head"
                    aria-expanded={expanded}
                    onClick={() => toggleSubject(entry.subject.id, expanded)}
                  >
                    <div className="qm-cmap-subject-left">
                      <span
                        className="qm-subj-dot"
                        style={{ backgroundColor: entry.subject.color, width: 11, height: 11 }}
                      />
                      <div className="qm-cmap-subject-titles">
                        <div className="qm-cmap-subject-name">
                          <span className="qm-cmap-exam-tag">{entry.subject.exam}</span>
                          <span>{entry.subject.name}</span>
                        </div>
                        <div className="qm-cmap-subject-meta tabular">
                          {entry.touchedTopics}/{entry.totalTopics} konu
                        </div>
                      </div>
                    </div>

                    <div className="qm-cmap-subject-right">
                      <div className="qm-cmap-subject-bar-wrap">
                        <span className="qm-cmap-pct tabular">%{entry.masteryPct}</span>
                        <div className="qm-cmap-mini-bar" aria-hidden="true">
                          <span
                            className="qm-cmap-mini-bar-fill"
                            style={{
                              width: `${entry.masteryPct}%`,
                              backgroundColor: entry.subject.color,
                            }}
                          />
                        </div>
                      </div>
                      <span className={`qm-cmap-chevron ${expanded ? 'is-open' : ''}`}>
                        <Icon name="chevron-down" size={16} />
                      </span>
                    </div>
                  </button>

                  {expanded && (
                    <div className="qm-cmap-topic-grid qm-fade-in">
                      {entry.topics.map((topic) => {
                        const isSelected = selectedTopic?.topicId === topic.topicId;
                        return (
                          <button
                            key={topic.topicId}
                            type="button"
                            className={`qm-topic-cell qm-press is-${topic.status} ${isSelected ? 'is-selected' : ''}`}
                            onClick={() =>
                              setSelectedTopic((prev) =>
                                prev?.topicId === topic.topicId ? null : topic,
                              )
                            }
                            title={`${topic.name} — ${STATUS_LABELS[topic.status]}`}
                            data-testid="curriculum-topic-cell"
                            data-status={topic.status}
                          >
                            <span className="qm-topic-cell-name">{topic.name}</span>
                            <span className="qm-topic-cell-meta tabular">
                              {topic.totalQuestions > 0
                                ? `${topic.totalQuestions} · %${topic.masteryPct}`
                                : '—'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );

  if (embedded) return inner;

  return (
    <div className="qm-page qm-vault-page">
      <PageHeader
        title={subTitle}
        info={subInfo}
        back={subView === 'menu' ? '#/hub' : undefined}
        actions={
          subView !== 'menu' ? (
            <Button
              variant="secondary"
              size="sm"
              icon="arrow-left"
              onClick={() => setSubView('menu')}
            >
              Menü
            </Button>
          ) : undefined
        }
      />
      {inner}
    </div>
  );
}

export default CurriculumMapView;
