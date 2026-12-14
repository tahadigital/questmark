import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { navigate } from '../../app/router';
import {
  CURRICULUM_METADATA,
  getCurriculumSubjects,
  getCurriculumTopics,
  type CurriculumStage,
  type CurriculumSystem,
  type CurriculumTopic,
  type QuizDifficulty,
  type YksField,
} from '../../core/curriculum';
import { norm } from '../../core/db/query';
import { TopicProgress } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { detectCurriculumSystem, updateSettings, useSettings } from '../../core/settings';
import { subjectById } from '../../core/taxonomy/subjects';
import type {
  CurriculumOverride,
  GradeLevel,
  TopicProgressRecord,
  TopicStatus,
} from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  Icon,
  InfoTip,
  PageHeader,
  ProgressBar,
  Sheet,
} from '../../ui';
import { TopicQuizModal } from './TopicQuizModal';
import './curriculum.css';

export type CurriculumStageTab = CurriculumStage | 'missing';

export interface CurriculumTrackerScreenProps {
  initialStage?: CurriculumStageTab;
  initialSubjectId?: string;
}

const FIELD_LABELS: Record<YksField, string> = {
  SAY: 'SAY',
  EA: 'EA',
  SOZ: 'SÖZ',
  DIL: 'DİL',
};

const FIELD_LIST: YksField[] = ['SAY', 'EA', 'SOZ', 'DIL'];

const GRADE_LABELS: Record<GradeLevel, string> = {
  '10': '10. Sınıf',
  '11': '11. Sınıf',
  '12': '12. Sınıf',
  mezun: 'Mezun',
};

const STAGE_BADGE_LABELS: Record<CurriculumStage, string> = {
  tyt: 'TYT',
  '11': '11. Sınıf',
  '12': '12. Sınıf',
  ydt: 'YDT',
};

const STATUS_OPTIONS: readonly { value: TopicStatus; label: string }[] = [
  { value: 'eksik', label: 'Eksik' },
  { value: 'calisiliyor', label: 'Sürüyor' },
  { value: 'tamamlandi', label: 'Bitti' },
  { value: 'tekrar_gerekli', label: 'Tekrar' },
];

function computeSmartDefaultStage(
  system: CurriculumSystem,
  gradeLevel: GradeLevel,
): CurriculumStageTab {
  if (system === 'maarif') {
    if (gradeLevel === '11') return '11';
    if (gradeLevel === '12') return '12';
    return 'tyt';
  }
  return 'tyt';
}

function getMissingStagesForGrade(
  gradeLevel: GradeLevel,
  yksField: YksField,
  includeGrade12: boolean,
): CurriculumStage[] {
  if (gradeLevel === '10') {
    return includeGrade12 ? ['tyt', '11', '12'] : ['tyt'];
  }
  if (gradeLevel === '11') {
    const base: CurriculumStage[] = yksField === 'DIL' ? ['11', 'tyt', 'ydt'] : ['11', 'tyt'];
    return includeGrade12 ? [...base, '12'] : base;
  }
  return yksField === 'DIL' ? ['tyt', '11', '12', 'ydt'] : ['tyt', '11', '12'];
}

interface ThemeGroup {
  theme: string | null;
  topics: CurriculumTopic[];
}

interface SubjectGroup {
  subjectId: string;
  subjectName: string;
  subjectShort: string;
  color: string;
  completedCount: number;
  totalCount: number;
  themeGroups: ThemeGroup[];
}

interface ActiveQuizState {
  topic: CurriculumTopic;
  difficulty: QuizDifficulty;
}

export function CurriculumTrackerScreen({
  initialStage,
  initialSubjectId,
}: CurriculumTrackerScreenProps) {
  const settings = useSettings();
  const yksYear = settings.yksYear ?? 2027;
  const yksField: YksField = settings.yksField ?? 'SAY';
  const gradeLevel: GradeLevel = settings.gradeLevel ?? '11';
  const curriculumOverride: CurriculumOverride = settings.curriculumOverride ?? 'auto';
  const system: CurriculumSystem = detectCurriculumSystem(yksYear, curriculumOverride);
  const meta = CURRICULUM_METADATA[system];

  const userPickedStageRef = useRef<boolean>(Boolean(initialStage));
  const [activeStage, setActiveStage] = useState<CurriculumStageTab>(() =>
    initialStage ?? computeSmartDefaultStage(system, gradeLevel),
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(
    initialSubjectId ?? null,
  );
  const [showAllSubjects, setShowAllSubjects] = useState<boolean>(false);
  const [includeGrade12InMissing, setIncludeGrade12InMissing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [switcherOpen, setSwitcherOpen] = useState<boolean>(false);
  const [activeQuiz, setActiveQuiz] = useState<ActiveQuizState | null>(null);

  useEffect(() => {
    if (initialStage) {
      userPickedStageRef.current = true;
      setActiveStage(initialStage);
    }
  }, [initialStage]);

  useEffect(() => {
    if (initialSubjectId) {
      setSelectedSubjectId(initialSubjectId);
    }
  }, [initialSubjectId]);

  useEffect(() => {
    if (!userPickedStageRef.current && !initialStage) {
      setActiveStage(computeSmartDefaultStage(system, gradeLevel));
    }
  }, [system, gradeLevel, initialStage]);

  const progressRows =
    useLiveQuery(() => TopicProgress.listBySystem(system), [system], []) ?? [];

  const progressByTopicId = useMemo(() => {
    const map = new Map<string, TopicProgressRecord>();
    for (const row of progressRows) {
      map.set(row.topicId, row);
    }
    return map;
  }, [progressRows]);

  const getStatus = useCallback(
    (topicId: string): TopicStatus => progressByTopicId.get(topicId)?.status ?? 'eksik',
    [progressByTopicId],
  );

  useEffect(() => {
    if (!initialSubjectId || showAllSubjects) return;
    const fieldSubjects = getCurriculumSubjects(system, 'all', yksField);
    if (!fieldSubjects.includes(initialSubjectId)) {
      setShowAllSubjects(true);
    }
  }, [initialSubjectId, showAllSubjects, system, yksField]);

  const effectiveField: YksField | 'ALL' = showAllSubjects ? 'ALL' : yksField;

  const scopedAllTopics = useMemo(
    () => getCurriculumTopics({ system, stage: 'all', field: effectiveField }),
    [system, effectiveField],
  );

  const kpiStats = useMemo(() => {
    let tamamlandi = 0;
    let calisiliyor = 0;
    let eksik = 0;
    let tekrarGerekli = 0;

    for (const t of scopedAllTopics) {
      const st = progressByTopicId.get(t.id)?.status ?? 'eksik';
      if (st === 'tamamlandi') tamamlandi += 1;
      else if (st === 'calisiliyor') calisiliyor += 1;
      else if (st === 'tekrar_gerekli') tekrarGerekli += 1;
      else eksik += 1;
    }

    const total = scopedAllTopics.length;
    const pct = total > 0 ? Math.round((tamamlandi / total) * 100) : 0;
    return { tamamlandi, calisiliyor, eksik, tekrarGerekli, total, pct };
  }, [scopedAllTopics, progressByTopicId]);

  const missingStages = useMemo(
    () => getMissingStagesForGrade(gradeLevel, yksField, includeGrade12InMissing),
    [gradeLevel, yksField, includeGrade12InMissing],
  );

  const missingPoolTopics = useMemo(() => {
    const allowedStages = new Set<CurriculumStage>(missingStages);
    return scopedAllTopics.filter((t) => {
      if (!allowedStages.has(t.stage)) return false;
      const st = progressByTopicId.get(t.id)?.status ?? 'eksik';
      return st === 'eksik' || st === 'tekrar_gerekli';
    });
  }, [scopedAllTopics, missingStages, progressByTopicId]);

  const stageTopics = useMemo(() => {
    if (activeStage === 'missing') {
      return missingPoolTopics;
    }
    const stageField: YksField | 'ALL' = activeStage === 'ydt' ? 'ALL' : effectiveField;
    return getCurriculumTopics({ system, stage: activeStage, field: stageField });
  }, [activeStage, missingPoolTopics, effectiveField, system]);

  const subjectTiles = useMemo(() => {
    const stageField: YksField | 'ALL' = activeStage === 'ydt' ? 'ALL' : effectiveField;
    const subjectIds =
      activeStage === 'missing'
        ? Array.from(new Set(stageTopics.map((t) => t.subjectId)))
        : getCurriculumSubjects(system, activeStage, stageField);

    const bySubject = new Map<string, { total: number; done: number }>();
    for (const t of stageTopics) {
      const entry = bySubject.get(t.subjectId) ?? { total: 0, done: 0 };
      entry.total += 1;
      if ((progressByTopicId.get(t.id)?.status ?? 'eksik') === 'tamamlandi') {
        entry.done += 1;
      }
      bySubject.set(t.subjectId, entry);
    }

    return subjectIds
      .map((id) => {
        const subj = subjectById(id);
        const counts = bySubject.get(id) ?? { total: 0, done: 0 };
        const pct = counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;
        return {
          id,
          name: subj?.name ?? id,
          short: subj?.short ?? id,
          color: subj?.color ?? 'var(--section-accent)',
          order: subj?.order ?? 999,
          total: counts.total,
          done: counts.done,
          pct,
        };
      })
      .filter((item) => item.total > 0)
      .sort((a, b) => a.order - b.order);
  }, [activeStage, effectiveField, stageTopics, system, progressByTopicId]);

  useEffect(() => {
    if (!selectedSubjectId) return;
    if (subjectTiles.length > 0 && !subjectTiles.some((p) => p.id === selectedSubjectId)) {
      setSelectedSubjectId(null);
    }
  }, [subjectTiles, selectedSubjectId]);

  const filteredTopics = useMemo(() => {
    const needle = norm(searchQuery);
    const tokens = needle ? needle.split(' ').filter(Boolean) : [];

    return stageTopics.filter((topic) => {
      if (selectedSubjectId && topic.subjectId !== selectedSubjectId) return false;
      if (tokens.length === 0) return true;

      const subj = subjectById(topic.subjectId);
      const haystack = norm(
        [
          topic.name,
          topic.theme ?? '',
          topic.maarifNote ?? '',
          subj?.name ?? '',
          subj?.short ?? '',
        ].join(' '),
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [stageTopics, selectedSubjectId, searchQuery]);

  const groupedSubjects = useMemo<SubjectGroup[]>(() => {
    const stageCountBySubject = new Map<string, { total: number; done: number }>();
    for (const t of stageTopics) {
      const entry = stageCountBySubject.get(t.subjectId) ?? { total: 0, done: 0 };
      entry.total += 1;
      if ((progressByTopicId.get(t.id)?.status ?? 'eksik') === 'tamamlandi') {
        entry.done += 1;
      }
      stageCountBySubject.set(t.subjectId, entry);
    }

    const subjMap = new Map<string, CurriculumTopic[]>();
    for (const topic of filteredTopics) {
      const list = subjMap.get(topic.subjectId);
      if (list) list.push(topic);
      else subjMap.set(topic.subjectId, [topic]);
    }

    const out: SubjectGroup[] = [];
    for (const [subjectId, topics] of subjMap.entries()) {
      const subj = subjectById(subjectId);
      const orderedTopics =
        activeStage === 'missing'
          ? [...topics].sort((a, b) => {
              const stA = progressByTopicId.get(a.id)?.status ?? 'eksik';
              const stB = progressByTopicId.get(b.id)?.status ?? 'eksik';
              if (stA !== stB) return stA === 'tekrar_gerekli' ? -1 : 1;
              return (b.weight ?? 1) - (a.weight ?? 1) || a.order - b.order;
            })
          : topics;

      const themeGroups: ThemeGroup[] = [];
      const themeIndex = new Map<string, number>();

      for (const t of orderedTopics) {
        const key = t.theme ?? '__none__';
        const idx = themeIndex.get(key);
        if (idx !== undefined) {
          themeGroups[idx].topics.push(t);
        } else {
          themeIndex.set(key, themeGroups.length);
          themeGroups.push({ theme: t.theme ?? null, topics: [t] });
        }
      }

      const stageCounts = stageCountBySubject.get(subjectId) ?? {
        total: topics.length,
        done: 0,
      };

      out.push({
        subjectId,
        subjectName: subj?.name ?? subjectId,
        subjectShort: subj?.short ?? subjectId,
        color: subj?.color ?? 'var(--section-accent)',
        completedCount: stageCounts.done,
        totalCount: stageCounts.total,
        themeGroups,
      });
    }

    return out;
  }, [filteredTopics, stageTopics, activeStage, progressByTopicId]);

  const stageTabs = useMemo(() => {
    if (system === 'maarif' && gradeLevel === '11') {
      return [
        { id: '11' as const, label: '11.' },
        { id: 'tyt' as const, label: 'TYT' },
        { id: '12' as const, label: '12.' },
        { id: 'ydt' as const, label: 'YDT' },
        { id: 'missing' as const, label: 'Eksikler', count: missingPoolTopics.length },
      ];
    }

    return [
      { id: 'tyt' as const, label: 'TYT' },
      { id: '11' as const, label: '11.' },
      { id: '12' as const, label: '12.' },
      { id: 'ydt' as const, label: 'YDT' },
      { id: 'missing' as const, label: 'Eksikler', count: missingPoolTopics.length },
    ];
  }, [system, gradeLevel, missingPoolTopics.length]);

  const handleSelectStage = useCallback((stage: CurriculumStageTab) => {
    userPickedStageRef.current = true;
    setActiveStage(stage);
    setSelectedSubjectId(null);
  }, []);

  const handleStatusChange = useCallback(
    async (topic: CurriculumTopic, nextStatus: TopicStatus) => {
      try {
        await TopicProgress.setStatus(system, topic.subjectId, topic.id, nextStatus);
        if (settings.haptics) {
          platform.haptic(nextStatus === 'tamamlandi' ? 'success' : 'light');
        }
      } catch (err) {
        console.error('[CurriculumTrackerScreen] Failed to update topic status:', err);
        toast('Güncellenemedi', 'error');
      }
    },
    [system, settings.haptics],
  );

  const handleOverrideChange = useCallback(
    async (override: CurriculumOverride) => {
      await updateSettings({ curriculumOverride: override });
      const nextSys = detectCurriculumSystem(yksYear, override);
      toast(nextSys === 'maarif' ? 'Maarif aktif' : 'Klasik aktif', 'info');
    },
    [yksYear],
  );

  const handleFieldChange = useCallback(async (field: YksField) => {
    await updateSettings({ yksField: field });
    setSelectedSubjectId(null);
    toast(`Alan: ${FIELD_LABELS[field]}`, 'info');
  }, []);

  const openTopicQuiz = useCallback((topic: CurriculumTopic, difficulty: QuizDifficulty) => {
    setActiveQuiz({ topic, difficulty });
  }, []);

  const handleQuickMissingQuiz = useCallback(() => {
    const candidates =
      missingPoolTopics.length > 0
        ? missingPoolTopics
        : scopedAllTopics.filter((t) => {
            const st = progressByTopicId.get(t.id)?.status ?? 'eksik';
            return st === 'eksik' || st === 'tekrar_gerekli';
          });

    const pool = candidates.length > 0 ? candidates : scopedAllTopics;
    if (pool.length === 0) return;

    const sorted = [...pool].sort((a, b) => {
      const stA = progressByTopicId.get(a.id)?.status ?? 'eksik';
      const stB = progressByTopicId.get(b.id)?.status ?? 'eksik';
      if (stA !== stB) {
        if (stA === 'tekrar_gerekli') return -1;
        if (stB === 'tekrar_gerekli') return 1;
      }
      if ((b.weight ?? 1) !== (a.weight ?? 1)) {
        return (b.weight ?? 1) - (a.weight ?? 1);
      }
      return a.order - b.order;
    });

    setActiveQuiz({ topic: sorted[0], difficulty: 'easy' });
  }, [missingPoolTopics, scopedAllTopics, progressByTopicId]);

  const cohortBadgeLabel =
    system === 'maarif'
      ? `YKS ${yksYear >= 2028 ? yksYear : 2028} · Maarif`
      : `YKS ${yksYear < 2028 ? yksYear : 2027} · Klasik`;

  const activeQuizCurrentStatus = activeQuiz ? getStatus(activeQuiz.topic.id) : 'eksik';
  const activeSubjectMeta = selectedSubjectId
    ? subjectTiles.find((s) => s.id === selectedSubjectId) ?? null
    : null;

  // Show big colorful subject picker tiles when no subject is drilled into (and not searching or on missing tab)
  const showSubjectPicker =
    activeStage !== 'missing' &&
    !selectedSubjectId &&
    !searchQuery.trim() &&
    subjectTiles.length > 1;

  return (
    <div className="qm-page qm-curriculum-page" data-testid="curriculum-screen">
      <PageHeader
        title={activeSubjectMeta ? activeSubjectMeta.short : 'Konular'}
        back={activeSubjectMeta ? undefined : '#/hub'}
        info={meta.summary}
        actions={
          <div style={{ display: 'flex', gap: 6 }}>
            {activeSubjectMeta && (
              <Button
                variant="secondary"
                size="sm"
                icon="arrow-left"
                onClick={() => setSelectedSubjectId(null)}
              >
                Dersler
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon="refresh"
              onClick={() => setSwitcherOpen(true)}
              data-testid="curriculum-switch-btn"
            >
              Müfredat
            </Button>
          </div>
        }
      />

      {/* Compact Identity & KPI Card (shown on main overview) */}
      {!activeSubjectMeta && (
        <Card className="qm-curr-hero qm-section-card qm-fade-in">
          <div className="qm-curr-cohort-row">
            <span
              className={`qm-curr-system-pill ${system === 'klasik' ? 'is-klasik' : ''}`}
              data-testid="curriculum-system-badge"
            >
              <Icon name="compass" size={14} />
              {cohortBadgeLabel}
            </span>
            <Badge className="qm-curr-field-badge" data-testid="curriculum-field-badge">
              {FIELD_LABELS[yksField]}
            </Badge>
            <Badge tone="neutral">{GRADE_LABELS[gradeLevel]}</Badge>
          </div>

          <div className="qm-curr-kpi-grid qm-stagger" data-testid="curriculum-kpi-strip">
            <button
              type="button"
              className="qm-curr-kpi qm-press is-tamamlandi"
              onClick={() => handleSelectStage(computeSmartDefaultStage(system, gradeLevel))}
            >
              <span className="qm-curr-kpi-head">
                <span>Bitti</span>
                <Icon name="check-circle" size={15} className="qm-curr-kpi-icon" />
              </span>
              <span className="qm-curr-kpi-val tabular" data-testid="kpi-tamamlandi">
                {kpiStats.tamamlandi}
              </span>
            </button>

            <button
              type="button"
              className="qm-curr-kpi qm-press is-calisiliyor"
              onClick={() => handleSelectStage(computeSmartDefaultStage(system, gradeLevel))}
            >
              <span className="qm-curr-kpi-head">
                <span>Sürüyor</span>
                <Icon name="book-open" size={15} className="qm-curr-kpi-icon" />
              </span>
              <span className="qm-curr-kpi-val tabular" data-testid="kpi-calisiliyor">
                {kpiStats.calisiliyor}
              </span>
            </button>

            <button
              type="button"
              className="qm-curr-kpi qm-press is-eksik"
              onClick={() => handleSelectStage('missing')}
            >
              <span className="qm-curr-kpi-head">
                <span>Eksik</span>
                <Icon name="alert" size={15} className="qm-curr-kpi-icon" />
              </span>
              <span className="qm-curr-kpi-val tabular" data-testid="kpi-eksik">
                {kpiStats.eksik}
              </span>
            </button>

            <button
              type="button"
              className="qm-curr-kpi qm-press is-tekrar"
              onClick={() => handleSelectStage('missing')}
            >
              <span className="qm-curr-kpi-head">
                <span>Tekrar</span>
                <Icon name="repeat" size={15} className="qm-curr-kpi-icon" />
              </span>
              <span className="qm-curr-kpi-val tabular" data-testid="kpi-tekrar">
                {kpiStats.tekrarGerekli}
              </span>
            </button>
          </div>

          <div className="qm-curr-progress-row">
            <div className="qm-curr-progress-col">
              <div className="qm-curr-progress-labels tabular">
                <span className="qm-curr-progress-pct">%{kpiStats.pct}</span>
                <span>
                  {kpiStats.tamamlandi}/{kpiStats.total} konu
                </span>
              </div>
              <ProgressBar
                value={kpiStats.tamamlandi}
                max={Math.max(1, kpiStats.total)}
                ariaLabel={`Müfredat ilerlemesi %${kpiStats.pct}`}
              />
            </div>

            <Button
              variant="primary"
              size="md"
              icon="play"
              className="qm-curr-quick-cta qm-press"
              onClick={handleQuickMissingQuiz}
              disabled={scopedAllTopics.length === 0}
              data-testid="curriculum-quick-missing-quiz"
            >
              Hızlı Test
            </Button>
          </div>
        </Card>
      )}

      {/* Stage Picker Bar */}
      <div
        className="qm-curr-stage-bar"
        role="tablist"
        aria-label="Müfredat aşamaları"
        data-testid="curriculum-stage-tabs"
      >
        {stageTabs.map((tab) => {
          const isActive = activeStage === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`qm-curr-stage-tab qm-press ${isActive ? 'active' : ''} ${
                tab.id === 'missing' ? 'is-missing' : ''
              }`.trim()}
              onClick={() => handleSelectStage(tab.id)}
              data-testid={`stage-tab-${tab.id}`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <Badge tone={tab.count > 0 ? (isActive ? 'danger' : 'warning') : 'success'}>
                  {tab.count}
                </Badge>
              )}
            </button>
          );
        })}
      </div>

      {/* Search + All Subjects toggle */}
      <div className="qm-curr-search-row">
        <div className="qm-curr-search-wrap">
          <span className="qm-curr-search-icon" aria-hidden="true">
            <Icon name="search" size={16} />
          </span>
          <input
            type="search"
            className="qm-curr-search-input"
            placeholder="Konu ara..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Konu ara"
            data-testid="curriculum-search-input"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              className="qm-curr-search-clear"
              aria-label="Temizle"
              onClick={() => setSearchQuery('')}
            >
              <Icon name="x" size={15} />
            </button>
          )}
        </div>

        <Chip
          selected={showAllSubjects}
          onClick={() => setShowAllSubjects((prev) => !prev)}
          data-testid="curriculum-all-subjects-toggle"
        >
          <Icon name="layers" size={14} />
          Tümü
        </Chip>
      </div>

      {/* Missing Stage Filter Row */}
      {activeStage === 'missing' && (
        <div className="qm-curr-missing-banner qm-fade-in" data-testid="curriculum-missing-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <strong>Eksikler</strong>
            <InfoTip
              text={
                gradeLevel === '11' && !includeGrade12InMissing
                  ? '11. Sınıf ve TYT kapsamındaki Eksik ve Tekrar Gerekli konular.'
                  : 'Seçili kapsamdaki Eksik ve Tekrar Gerekli konular.'
              }
            />
          </div>
          {(gradeLevel === '11' || gradeLevel === '10') && (
            <Chip
              selected={includeGrade12InMissing}
              onClick={() => setIncludeGrade12InMissing((prev) => !prev)}
            >
              +12. Sınıf
            </Chip>
          )}
        </div>
      )}

      {/* VIEW A: Big Colorful Subject Picker Tiles (1 focus: choose subject) */}
      {showSubjectPicker ? (
        <div
          className="qm-curr-subj-tile-grid qm-stagger"
          data-testid="curriculum-subject-pills"
        >
          {subjectTiles.map((subj) => (
            <button
              key={subj.id}
              type="button"
              className="qm-curr-subj-tile qm-press"
              style={{ ['--subj-color' as string]: subj.color }}
              onClick={() => setSelectedSubjectId(subj.id)}
              data-testid={`subject-pill-${subj.id}`}
            >
              <div className="qm-curr-subj-tile-top">
                <span
                  className="qm-curr-subj-tile-dot"
                  style={{ backgroundColor: subj.color }}
                />
                <Badge tone={subj.pct === 100 ? 'success' : 'neutral'} className="tabular">
                  {subj.done}/{subj.total}
                </Badge>
              </div>
              <div className="qm-curr-subj-tile-name">{subj.name}</div>
              <div className="qm-curr-subj-tile-bar">
                <span style={{ width: `${subj.pct}%`, backgroundColor: subj.color }} />
              </div>
            </button>
          ))}
        </div>
      ) : (
        /* VIEW B: Focused Topic List (selected subject, search results, or missing) */
        <>
          {activeStage === 'missing' && subjectTiles.length > 1 && (
            <div
              className="qm-curr-subject-strip"
              role="group"
              aria-label="Ders filtreleri"
              data-testid="curriculum-subject-pills"
            >
              <button
                type="button"
                className={`qm-curr-subj-pill qm-press ${selectedSubjectId === null ? 'selected' : ''}`}
                onClick={() => setSelectedSubjectId(null)}
                aria-pressed={selectedSubjectId === null}
              >
                <span>Tümü</span>
                <span className="qm-curr-subj-ratio tabular">{stageTopics.length}</span>
              </button>

              {subjectTiles.map((subj) => {
                const isSelected = selectedSubjectId === subj.id;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    className={`qm-curr-subj-pill qm-press ${isSelected ? 'selected' : ''}`}
                    onClick={() =>
                      setSelectedSubjectId((prev) => (prev === subj.id ? null : subj.id))
                    }
                    aria-pressed={isSelected}
                    data-testid={`subject-pill-${subj.id}`}
                  >
                    <span
                      className="qm-curr-subj-dot"
                      style={{ backgroundColor: subj.color }}
                      aria-hidden="true"
                    />
                    <span>{subj.short}</span>
                    <span className="qm-curr-subj-ratio tabular">{subj.total}</span>
                  </button>
                );
              })}
            </div>
          )}

          {groupedSubjects.length === 0 ? (
            <Card className="qm-section-card">
              {activeStage === 'missing' && !searchQuery.trim() && !selectedSubjectId ? (
                <EmptyState
                  icon="trophy"
                  title="Eksik konu yok"
                  action={
                    <Button
                      variant="primary"
                      icon="compass"
                      onClick={() => handleSelectStage(computeSmartDefaultStage(system, gradeLevel))}
                    >
                      Tüm Konular
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon="search"
                  title="Konu bulunamadı"
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="refresh"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedSubjectId(null);
                      }}
                    >
                      Temizle
                    </Button>
                  }
                />
              )}
            </Card>
          ) : (
            <div className="qm-curr-groups qm-slide-up" data-testid="curriculum-topic-groups">
              {groupedSubjects.map((group) => (
                <section
                  key={group.subjectId}
                  className="qm-curr-subject-section"
                  aria-label={group.subjectName}
                >
                  <div className="qm-curr-subject-header">
                    <div className="qm-curr-subject-title-wrap">
                      <span
                        className="qm-curr-subject-accent"
                        style={{ backgroundColor: group.color }}
                        aria-hidden="true"
                      />
                      <h2 className="qm-curr-subject-name">{group.subjectName}</h2>
                    </div>

                    <Badge tone="neutral" className="tabular">
                      {activeStage === 'missing'
                        ? `${group.totalCount} eksik`
                        : `${group.completedCount}/${group.totalCount}`}
                    </Badge>
                  </div>

                  {group.themeGroups.map((themeGroup) => (
                    <div
                      key={`${group.subjectId}-${themeGroup.theme ?? 'default'}`}
                      className="qm-curr-theme-group"
                    >
                      {themeGroup.theme && (
                        <div className="qm-curr-theme-heading">
                          <span>{themeGroup.theme}</span>
                        </div>
                      )}

                      <div className="qm-curr-topic-list qm-stagger">
                        {themeGroup.topics.map((topic) => {
                          const rec = progressByTopicId.get(topic.id);
                          const status: TopicStatus = rec?.status ?? 'eksik';
                          const easyPct = rec?.easyBestPct ?? null;
                          const hardPct = rec?.hardBestPct ?? null;

                          return (
                            <article
                              key={topic.id}
                              className={`qm-topic-card status-${status}`}
                              data-testid={`topic-row-${topic.id}`}
                            >
                              <div className="qm-topic-top">
                                <div className="qm-topic-info">
                                  <div className="qm-topic-title-line">
                                    <h3 className="qm-topic-name">{topic.name}</h3>
                                    {topic.maarifNote && <InfoTip text={topic.maarifNote} />}
                                    {topic.weight === 3 && (
                                      <Badge tone="warning">
                                        <Icon name="star" size={11} />
                                        Önemli
                                      </Badge>
                                    )}
                                    {activeStage === 'missing' && (
                                      <Badge tone="info">{STAGE_BADGE_LABELS[topic.stage]}</Badge>
                                    )}
                                  </div>
                                </div>

                                {(easyPct !== null || hardPct !== null) && (
                                  <div className="qm-topic-scores tabular">
                                    {easyPct !== null && (
                                      <Badge
                                        tone={
                                          easyPct >= 80
                                            ? 'success'
                                            : easyPct >= 60
                                              ? 'info'
                                              : 'danger'
                                        }
                                        data-testid={`topic-easy-score-${topic.id}`}
                                      >
                                        Basit %{easyPct}
                                      </Badge>
                                    )}
                                    {hardPct !== null && (
                                      <Badge
                                        tone={
                                          hardPct >= 80
                                            ? 'success'
                                            : hardPct >= 60
                                              ? 'violet'
                                              : 'warning'
                                        }
                                        data-testid={`topic-hard-score-${topic.id}`}
                                      >
                                        Zor %{hardPct}
                                      </Badge>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="qm-topic-footer">
                                <div
                                  className="qm-topic-status-group"
                                  role="radiogroup"
                                  aria-label={`${topic.name} durumu`}
                                  data-testid={`topic-status-${topic.id}`}
                                  data-status={status}
                                >
                                  {STATUS_OPTIONS.map((opt) => {
                                    const isActive = status === opt.value;
                                    return (
                                      <button
                                        key={opt.value}
                                        type="button"
                                        role="radio"
                                        aria-checked={isActive}
                                        className={`qm-status-pill qm-press is-${opt.value} ${
                                          isActive ? 'active' : ''
                                        }`.trim()}
                                        onClick={() => void handleStatusChange(topic, opt.value)}
                                        data-testid={`topic-status-${topic.id}-${opt.value}`}
                                      >
                                        {opt.label}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="qm-topic-quiz-actions">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    icon="book-open"
                                    className="qm-quiz-btn-easy qm-press"
                                    onClick={() => openTopicQuiz(topic, 'easy')}
                                    data-testid={`quiz-easy-${topic.id}`}
                                  >
                                    Basit
                                  </Button>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    icon="zap"
                                    className="qm-quiz-btn-hard qm-press"
                                    onClick={() => openTopicQuiz(topic, 'hard')}
                                    data-testid={`quiz-hard-${topic.id}`}
                                  >
                                    Zor
                                  </Button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {/* Curriculum & Field Switcher Sheet */}
      <Sheet open={switcherOpen} onClose={() => setSwitcherOpen(false)} title="Müfredat">
        <div className="qm-sheet-stack" data-testid="curriculum-switcher-panel">
          <div className="qm-sheet-section">
            <div className="qm-field-label">Sistem</div>
            <div className="qm-chip-group">
              <Chip
                selected={curriculumOverride === 'auto'}
                onClick={() => void handleOverrideChange('auto')}
                data-testid="curriculum-override-auto"
              >
                Otomatik ({yksYear})
              </Chip>
              <Chip
                selected={curriculumOverride === 'maarif'}
                onClick={() => void handleOverrideChange('maarif')}
                data-testid="curriculum-override-maarif"
              >
                Maarif
              </Chip>
              <Chip
                selected={curriculumOverride === 'klasik'}
                onClick={() => void handleOverrideChange('klasik')}
                data-testid="curriculum-override-klasik"
              >
                Klasik
              </Chip>
            </div>
          </div>

          <div className="qm-sheet-section">
            <div className="qm-field-label">Alan</div>
            <div className="qm-chip-group">
              {FIELD_LIST.map((f) => (
                <Chip
                  key={f}
                  selected={yksField === f}
                  tone="warning"
                  onClick={() => void handleFieldChange(f)}
                >
                  {FIELD_LABELS[f]}
                </Chip>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <Button
              variant="ghost"
              size="sm"
              icon="settings"
              onClick={() => {
                setSwitcherOpen(false);
                navigate('#/account/settings/study');
              }}
            >
              Ayarlar
            </Button>
            <Button variant="primary" size="sm" onClick={() => setSwitcherOpen(false)}>
              Tamam
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Full-Screen Focus Topic Quiz */}
      <TopicQuizModal
        open={activeQuiz !== null}
        topic={activeQuiz?.topic ?? null}
        system={system}
        difficulty={activeQuiz?.difficulty ?? 'easy'}
        currentStatus={activeQuizCurrentStatus}
        onClose={() => setActiveQuiz(null)}
        onSwitchDifficulty={(nextDiff) =>
          setActiveQuiz((prev) => (prev ? { ...prev, difficulty: nextDiff } : null))
        }
      />
    </div>
  );
}
