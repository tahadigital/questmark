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
import { Badge, Button, Card, Chip, Icon, ProgressBar, type IconName } from '../../ui';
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

const STATUS_LABELS: Record<TopicMasteryStatus, string> = {
  untouched: 'Başlanmadı',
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

  const inner = (
    <div className="qm-cmap-root" data-testid="curriculum-map-view">
      {/* 1. Net Hedefi & Geri Sayım Progress Card */}
      <Card className="qm-target-card" data-testid="target-gap-card">
        <div className="qm-target-head">
          <div>
            <div className="qm-target-eyebrow">
              <Icon name="target" size={16} />
              <span>YKS Net Hedefi & Geri Sayım</span>
            </div>
            <p className="qm-section-sub">
              Sınav tarihi: {formatTrDate(targetGap.examDate, 'long')} · Günlük çalışma bütçesi:{' '}
              <strong className="tabular">{targetGap.dailyStudyMinutes} dk</strong>
            </p>
          </div>
          <div className="qm-target-head-right">
            <Badge tone="primary" className="tabular">
              <Icon name="calendar" size={13} />
              {targetGap.daysRemaining} gün kaldı
            </Badge>
            <Button variant="secondary" size="sm" icon="settings" onClick={() => navigate('#/settings')}>
              Hedefleri Düzenle
            </Button>
          </div>
        </div>

        <div className="qm-target-grid">
          {([targetGap.tyt, targetGap.ayt] as const).map((g) => {
            const reached = g.gap !== null && g.gap <= 0;
            return (
              <div key={g.exam} className="qm-target-box" data-testid={`target-box-${g.exam.toLowerCase()}`}>
                <div className="qm-target-box-top">
                  <div>
                    <strong className="qm-target-exam-name">{g.exam} Net Hedefi</strong>
                    <div className="qm-target-deneme-sub">
                      {g.latestDenemeName
                        ? `Son: ${g.latestDenemeName} (${formatTrDate(g.latestDenemeDate ?? '', 'short')})`
                        : 'Henüz net girilmiş deneme yok'}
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
                      ? `Hedef: ${g.targetNet} / ${g.maxNet} net`
                      : reached
                        ? `Hedefin ${Math.abs(g.gap).toFixed(2).replace(/\.00$/, '')} net üzerindesin!`
                        : `Hedefe ${g.gap.toFixed(2).replace(/\.00$/, '')} net kaldı (%${g.progressPct})`}
                  </span>
                  {g.trendDelta !== null && (
                    <Badge tone={g.trendDelta >= 0 ? 'success' : 'danger'} className="tabular">
                      {g.trendDelta >= 0 ? `+${g.trendDelta}` : g.trendDelta} net
                    </Badge>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 2. 7 Günlük Akıllı Çalışma Planı */}
      <section className="qm-cmap-section" data-testid="weekly-study-plan">
        <div className="qm-section-head" style={{ flexWrap: 'wrap', marginBottom: 'var(--space-3)' }}>
          <div>
            <h2 className="qm-section-title">7 Günlük Akıllı Çalışma Planı</h2>
            <p className="qm-section-sub">
              En zayıf konuların, FSRS tekrar kuyruğun, Kör Nokta kontrollerin ve Mini Deneme provaların günlük{' '}
              <strong className="tabular">{targetGap.dailyStudyMinutes} dk</strong> bütçene göre dengelendi.
            </p>
          </div>
          <Button variant="secondary" size="sm" icon="clipboard" onClick={() => navigate('#/review/exam')}>
            Mini Deneme Başlat
          </Button>
        </div>

        <div className="qm-plan-grid">
          {weeklyPlan.map((day) => (
            <Card
              key={day.dateIso}
              className={`qm-plan-day-card ${day.dayIndex === 0 ? 'is-today' : ''}`}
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
                        <div className="qm-plan-block-sub">{block.subtitle}</div>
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
                        {block.actionLabel}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* 3. 23-Ders ÖSYM Müfredat Hakimiyet Isı Haritası */}
      <section className="qm-cmap-section" data-testid="curriculum-heatmap">
        <div className="qm-section-head" style={{ flexWrap: 'wrap', marginBottom: 'var(--space-3)' }}>
          <div>
            <h2 className="qm-section-title">
              23-Ders Müfredat Hakimiyet Haritası
            </h2>
            <p className="qm-section-sub tabular">
              {mastery.totals.touchedTopics}/{mastery.totals.totalTopics} konuda soru var ·{' '}
              {mastery.totals.masteredTopics} hakim · {mastery.totals.learningTopics} gelişiyor ·{' '}
              {mastery.totals.weakTopics} zayıf · Genel hakimiyet %{mastery.totals.masteryPct}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Button variant="ghost" size="sm" onClick={() => setAllExpanded(true)}>
              Tümünü Aç
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAllExpanded(false)}>
              Tümünü Kapat
            </Button>
          </div>
        </div>

        {/* Filter & Legend Row */}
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

          <div className="qm-cmap-legend" aria-label="Hakimiyet renk göstergesi">
            {(['mastered', 'learning', 'weak', 'untouched'] as const).map((st) => (
              <span key={st} className="qm-cmap-legend-item">
                <span className={`qm-cmap-swatch is-${st}`} />
                <span>{STATUS_LABELS[st]}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Selected Topic Drill-Down Banner */}
        {selectedTopic && (
          <Card className="qm-topic-drill-card" data-testid="selected-topic-drill">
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
                  <span className="tabular" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>
                    {selectedTopic.totalQuestions} soru · Hakimiyet %{selectedTopic.masteryPct}
                    {selectedTopic.dueCount > 0 ? ` · ${selectedTopic.dueCount} vadesi gelen` : ''}
                  </span>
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
                      Konuyu Çalış
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="vault"
                      onClick={() => openTopicInVault(selectedTopic)}
                    >
                      Kasada Gör
                    </Button>
                  </>
                ) : (
                  <Button variant="primary" size="sm" icon="plus" onClick={() => navigate('#/capture')}>
                    Bu Konudan Soru Ekle
                  </Button>
                )}
                <Button variant="ghost" size="sm" icon="x" onClick={() => setSelectedTopic(null)}>
                  Kapat
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* 23 Subject Accordion Cards */}
        <div className="qm-cmap-subjects">
          {visibleSubjects.map((entry) => {
            const expanded = isSubjectExpanded(entry.subject.id, entry.totalQuestions);
            return (
              <Card
                key={entry.subject.id}
                padded={false}
                className="qm-cmap-subject-card"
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
                        {entry.totalQuestions > 0
                          ? `${entry.totalQuestions} soru · ${entry.touchedTopics}/${entry.totalTopics} konu`
                          : `${entry.totalTopics} müfredat konusu · Henüz soru yok`}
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
                  <div className="qm-cmap-topic-grid">
                    {entry.topics.map((topic) => {
                      const isSelected = selectedTopic?.topicId === topic.topicId;
                      return (
                        <button
                          key={topic.topicId}
                          type="button"
                          className={`qm-topic-cell is-${topic.status} ${isSelected ? 'is-selected' : ''}`}
                          onClick={() =>
                            setSelectedTopic((prev) =>
                              prev?.topicId === topic.topicId ? null : topic,
                            )
                          }
                          title={`${topic.name} — ${STATUS_LABELS[topic.status]} (${topic.totalQuestions} soru)`}
                          data-testid="curriculum-topic-cell"
                          data-status={topic.status}
                        >
                          <span className="qm-topic-cell-name">{topic.name}</span>
                          <span className="qm-topic-cell-meta tabular">
                            {topic.totalQuestions > 0
                              ? `${topic.totalQuestions} soru · %${topic.masteryPct}`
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
    </div>
  );

  if (embedded) return inner;

  return (
    <div className="qm-page">
      <header className="qm-page-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="qm-page-title">Müfredat Hakimiyet Haritası</h1>
          <p className="qm-page-subtitle">
            23 ÖSYM dersinde konu hakimiyetin, net hedef takibin ve 7 günlük akıllı çalışma planın
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="secondary" size="sm" icon="award" onClick={() => navigate('#/vault/rules')}>
            Altın Kurallar
          </Button>
          <Button variant="secondary" size="sm" icon="arrow-left" onClick={() => navigate('#/vault')}>
            Kasaya Dön
          </Button>
        </div>
      </header>
      {inner}
    </div>
  );
}

export default CurriculumMapView;
