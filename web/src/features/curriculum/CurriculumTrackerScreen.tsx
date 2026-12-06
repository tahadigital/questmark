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
import { Badge, Button, Card, Chip, EmptyState, Icon, ProgressBar } from '../../ui';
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
  { value: 'calisiliyor', label: 'Çalışılıyor' },
  { value: 'tamamlandi', label: 'Tamamlandı' },
  { value: 'tekrar_gerekli', label: 'Tekrar Gerekli' },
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

  // Sync with route prop changes if provided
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

  // Keep cohort-smart default synced while Dexie settings load asynchronously (unless user already clicked a tab)
  useEffect(() => {
    if (!userPickedStageRef.current && !initialStage) {
      setActiveStage(computeSmartDefaultStage(system, gradeLevel));
    }
  }, [system, gradeLevel, initialStage]);

  // Live TopicProgress records for the active curriculum system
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

  // Ensure initialSubjectId is visible even if outside the user's default field
  useEffect(() => {
    if (!initialSubjectId || showAllSubjects) return;
    const fieldSubjects = getCurriculumSubjects(system, 'all', yksField);
    if (!fieldSubjects.includes(initialSubjectId)) {
      setShowAllSubjects(true);
    }
  }, [initialSubjectId, showAllSubjects, system, yksField]);

  const effectiveField: YksField | 'ALL' = showAllSubjects ? 'ALL' : yksField;

  // All topics in the student's current curriculum scope (drives Hero KPIs & progress bar)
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

  // Missing / Needs-review topics for the Eksiklerim tab (strictly 11. sınıf + TYT by default for 11th graders)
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

  // Topics for the currently active stage tab (before subject pill & search filtering)
  const stageTopics = useMemo(() => {
    if (activeStage === 'missing') {
      return missingPoolTopics;
    }
    // Always show YDT topics when user explicitly selects the YDT tab
    const stageField: YksField | 'ALL' = activeStage === 'ydt' ? 'ALL' : effectiveField;
    return getCurriculumTopics({ system, stage: activeStage, field: stageField });
  }, [activeStage, missingPoolTopics, effectiveField, system]);

  // Subject filter pills with completion counters for the active stage
  const subjectPills = useMemo(() => {
    const stageField: YksField | 'ALL' =
      activeStage === 'ydt' ? 'ALL' : effectiveField;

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
        return {
          id,
          name: subj?.name ?? id,
          short: subj?.short ?? id,
          color: subj?.color ?? 'var(--primary)',
          order: subj?.order ?? 999,
          total: counts.total,
          done: counts.done,
        };
      })
      .filter((item) => item.total > 0)
      .sort((a, b) => a.order - b.order);
  }, [activeStage, effectiveField, stageTopics, system, progressByTopicId]);

  // Clear selectedSubjectId if switching stage leaves it absent
  useEffect(() => {
    if (!selectedSubjectId) return;
    if (subjectPills.length > 0 && !subjectPills.some((p) => p.id === selectedSubjectId)) {
      setSelectedSubjectId(null);
    }
  }, [subjectPills, selectedSubjectId]);

  // Apply subject pill filter & Turkish-insensitive search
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

  // Group filtered topics cleanly by Subject -> Maarif Theme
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
        color: subj?.color ?? 'var(--primary)',
        completedCount: stageCounts.done,
        totalCount: stageCounts.total,
        themeGroups,
      });
    }

    return out;
  }, [filteredTopics, stageTopics, activeStage, progressByTopicId]);

  // Stage tab metadata tailored to Maarif vs Klasik & student's grade
  const stageTabs = useMemo(() => {
    if (system === 'maarif') {
      const maarifTabs: { id: CurriculumStageTab; label: string; count?: number }[] =
        gradeLevel === '11'
          ? [
              { id: '11', label: '11. Sınıf Maarif' },
              { id: 'tyt', label: 'TYT (YKS 2028)' },
              { id: '12', label: '12. Sınıf / AYT' },
              { id: 'ydt', label: 'YDT' },
              { id: 'missing', label: 'Eksiklerim', count: missingPoolTopics.length },
            ]
          : [
              { id: 'tyt', label: 'TYT (YKS 2028)' },
              { id: '11', label: '11. Sınıf Maarif' },
              { id: '12', label: '12. Sınıf / AYT' },
              { id: 'ydt', label: 'YDT' },
              { id: 'missing', label: 'Eksiklerim', count: missingPoolTopics.length },
            ];
      return maarifTabs;
    }

    return [
      { id: 'tyt' as const, label: 'TYT' },
      { id: '11' as const, label: '11. Sınıf AYT' },
      { id: '12' as const, label: '12. Sınıf AYT' },
      { id: 'ydt' as const, label: 'YDT' },
      { id: 'missing' as const, label: 'Eksiklerim', count: missingPoolTopics.length },
    ];
  }, [system, gradeLevel, missingPoolTopics.length]);

  const handleSelectStage = useCallback((stage: CurriculumStageTab) => {
    userPickedStageRef.current = true;
    setActiveStage(stage);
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
        toast('Konu durumu güncellenemedi.', 'error');
      }
    },
    [system, settings.haptics],
  );

  const handleOverrideChange = useCallback(async (override: CurriculumOverride) => {
    await updateSettings({ curriculumOverride: override });
    const nextSys = detectCurriculumSystem(yksYear, override);
    toast(
      nextSys === 'maarif'
        ? 'Türkiye Yüzyılı Maarif Modeli (YKS 2028+) aktif.'
        : 'Klasik YKS 2027 Müfredatı aktif.',
      'info',
    );
  }, [yksYear]);

  const handleFieldChange = useCallback(async (field: YksField) => {
    await updateSettings({ yksField: field });
    setSelectedSubjectId(null);
    toast(`Alan ${FIELD_LABELS[field]} olarak güncellendi.`, 'info');
  }, []);

  const openTopicQuiz = useCallback((topic: CurriculumTopic, difficulty: QuizDifficulty) => {
    setActiveQuiz({ topic, difficulty });
  }, []);

  const handleQuickMissingQuiz = useCallback(() => {
    // Prefer Tekrar Gerekli / high-yield Eksik topics from active missing pool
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

  const cohortHeadline =
    system === 'maarif'
      ? `YKS ${yksYear >= 2028 ? yksYear : 2028} · Türkiye Yüzyılı Maarif Modeli`
      : `YKS ${yksYear < 2028 ? yksYear : 2027} · Klasik Müfredat`;

  const activeQuizCurrentStatus = activeQuiz
    ? getStatus(activeQuiz.topic.id)
    : 'eksik';

  return (
    <div className="qm-page qm-curriculum-page" data-testid="curriculum-screen">
      {/* 1. Editorial Liquid Glass Hero & Live KPI Strip */}
      <Card glass className="qm-curr-hero">
        <div className="qm-curr-hero-top">
          <div className="qm-curr-hero-identity">
            <div className="qm-curr-cohort-row">
              <span
                className={`qm-curr-system-pill ${system === 'klasik' ? 'is-klasik' : ''}`}
                data-testid="curriculum-system-badge"
              >
                <Icon name="compass" size={14} />
                {cohortHeadline}
              </span>
              <Badge className="qm-curr-field-badge" data-testid="curriculum-field-badge">
                {FIELD_LABELS[yksField]}
              </Badge>
              <Badge tone="neutral">{GRADE_LABELS[gradeLevel]}</Badge>
            </div>

            <h1 className="qm-curr-title">YKS Konu Takibi & Eksik Analizi</h1>
            <p className="qm-curr-subtitle">{meta.summary}</p>
          </div>

          <div className="qm-curr-hero-actions">
            <Button
              variant="secondary"
              size="sm"
              icon={switcherOpen ? 'chevron-down' : 'refresh'}
              onClick={() => setSwitcherOpen((prev) => !prev)}
              aria-expanded={switcherOpen}
              data-testid="curriculum-switch-btn"
            >
              Müfredat Değiştir
            </Button>
          </div>
        </div>

        {/* Quick Inline Curriculum & Field Switcher */}
        {switcherOpen && (
          <div className="qm-curr-switcher" data-testid="curriculum-switcher-panel">
            <div className="qm-curr-switcher-row">
              <div className="qm-curr-switcher-group">
                <span className="qm-curr-switcher-label">Müfredat Önizleme / Seçim</span>
                <div className="qm-curr-switcher-chips">
                  <Chip
                    selected={curriculumOverride === 'auto'}
                    onClick={() => void handleOverrideChange('auto')}
                    data-testid="curriculum-override-auto"
                  >
                    Otomatik (YKS {yksYear})
                  </Chip>
                  <Chip
                    selected={curriculumOverride === 'maarif'}
                    onClick={() => void handleOverrideChange('maarif')}
                    data-testid="curriculum-override-maarif"
                  >
                    Maarif Modeli (YKS 2028+)
                  </Chip>
                  <Chip
                    selected={curriculumOverride === 'klasik'}
                    onClick={() => void handleOverrideChange('klasik')}
                    data-testid="curriculum-override-klasik"
                  >
                    Klasik Müfredat (YKS 2027)
                  </Chip>
                </div>
              </div>

              <div className="qm-curr-switcher-group">
                <span className="qm-curr-switcher-label">Alan</span>
                <div className="qm-curr-switcher-chips">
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
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="settings"
                    onClick={() => navigate('#/settings')}
                  >
                    Ayarlar
                  </Button>
                </div>
              </div>
            </div>

            <ul className="qm-curr-switcher-highlights">
              {meta.highlights.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Live 4-KPI Strip */}
        <div className="qm-curr-kpi-grid" data-testid="curriculum-kpi-strip">
          <button
            type="button"
            className="qm-curr-kpi is-tamamlandi"
            onClick={() => handleSelectStage(computeSmartDefaultStage(system, gradeLevel))}
          >
            <span className="qm-curr-kpi-head">
              <span>Tamamlandı</span>
              <Icon name="check-circle" size={16} className="qm-curr-kpi-icon" />
            </span>
            <span className="qm-curr-kpi-val tabular" data-testid="kpi-tamamlandi">
              {kpiStats.tamamlandi}
            </span>
          </button>

          <button
            type="button"
            className="qm-curr-kpi is-calisiliyor"
            onClick={() => handleSelectStage(computeSmartDefaultStage(system, gradeLevel))}
          >
            <span className="qm-curr-kpi-head">
              <span>Çalışılıyor</span>
              <Icon name="book-open" size={16} className="qm-curr-kpi-icon" />
            </span>
            <span className="qm-curr-kpi-val tabular" data-testid="kpi-calisiliyor">
              {kpiStats.calisiliyor}
            </span>
          </button>

          <button
            type="button"
            className="qm-curr-kpi is-eksik"
            onClick={() => handleSelectStage('missing')}
          >
            <span className="qm-curr-kpi-head">
              <span>Eksik Konu</span>
              <Icon name="alert" size={16} className="qm-curr-kpi-icon" />
            </span>
            <span className="qm-curr-kpi-val tabular" data-testid="kpi-eksik">
              {kpiStats.eksik}
            </span>
          </button>

          <button
            type="button"
            className="qm-curr-kpi is-tekrar"
            onClick={() => handleSelectStage('missing')}
          >
            <span className="qm-curr-kpi-head">
              <span>Tekrar Gerekli</span>
              <Icon name="repeat" size={16} className="qm-curr-kpi-icon" />
            </span>
            <span className="qm-curr-kpi-val tabular" data-testid="kpi-tekrar">
              {kpiStats.tekrarGerekli}
            </span>
          </button>
        </div>

        {/* Overall Progress + Quick CTA */}
        <div className="qm-curr-progress-row">
          <div className="qm-curr-progress-col">
            <div className="qm-curr-progress-labels tabular">
              <span className="qm-curr-progress-pct">%{kpiStats.pct} tamamlandı</span>
              <span>
                {kpiStats.tamamlandi} / {kpiStats.total} konu ({showAllSubjects ? 'Tüm Dersler' : FIELD_LABELS[yksField]})
              </span>
            </div>
            <ProgressBar
              value={kpiStats.tamamlandi}
              max={Math.max(1, kpiStats.total)}
              ariaLabel={`Genel müfredat ilerlemesi %${kpiStats.pct}`}
            />
          </div>

          <Button
            variant="primary"
            size="md"
            icon="play"
            className="qm-curr-quick-cta"
            onClick={handleQuickMissingQuiz}
            disabled={scopedAllTopics.length === 0}
            data-testid="curriculum-quick-missing-quiz"
          >
            Eksik Konudan Basit Test Başlat
          </Button>
        </div>
      </Card>

      {/* 2. Cohort-Smart Stage Tabs */}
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
              className={`qm-curr-stage-tab ${isActive ? 'active' : ''} ${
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

      {/* 3. Subject Filter Pills + Search */}
      <div className="qm-curr-controls">
        <div className="qm-curr-search-row">
          <div className="qm-curr-search-wrap">
            <span className="qm-curr-search-icon" aria-hidden="true">
              <Icon name="search" size={16} />
            </span>
            <input
              type="search"
              className="qm-curr-search-input"
              placeholder="Konu veya tema ara..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Konu veya tema ara"
              data-testid="curriculum-search-input"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                className="qm-curr-search-clear"
                aria-label="Aramayı temizle"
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
            Tüm Dersler
          </Chip>
        </div>

        {/* Eksiklerim scope context banner */}
        {activeStage === 'missing' && (
          <div className="qm-curr-missing-banner" data-testid="curriculum-missing-banner">
            <span>
              <strong>Eksiklerim odağı:</strong>{' '}
              {gradeLevel === '11' && !includeGrade12InMissing
                ? '11. Sınıf + TYT kapsamındaki Eksik ve Tekrar Gerekli konular listeleniyor.'
                : 'Seçili kapsamdaki Eksik ve Tekrar Gerekli konular listeleniyor.'}
            </span>
            {(gradeLevel === '11' || gradeLevel === '10') && (
              <Chip
                selected={includeGrade12InMissing}
                onClick={() => setIncludeGrade12InMissing((prev) => !prev)}
              >
                12. Sınıfı da göster
              </Chip>
            )}
          </div>
        )}

        {/* Color-Coded Subject Pills */}
        {subjectPills.length > 1 && (
          <div
            className="qm-curr-subject-strip"
            role="group"
            aria-label="Ders filtreleri"
            data-testid="curriculum-subject-pills"
          >
            <button
              type="button"
              className={`qm-curr-subj-pill ${selectedSubjectId === null ? 'selected' : ''}`}
              onClick={() => setSelectedSubjectId(null)}
              aria-pressed={selectedSubjectId === null}
            >
              <span>Tümü</span>
              <span className="qm-curr-subj-ratio tabular">{stageTopics.length}</span>
            </button>

            {subjectPills.map((subj) => {
              const isSelected = selectedSubjectId === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  className={`qm-curr-subj-pill ${isSelected ? 'selected' : ''}`}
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
                  <span className="qm-curr-subj-ratio tabular">
                    · {activeStage === 'missing' ? subj.total : `${subj.done}/${subj.total}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Topic Groups (Subject -> Maarif Theme -> Topic Cards) */}
      {groupedSubjects.length === 0 ? (
        <Card>
          {activeStage === 'missing' && !searchQuery.trim() && !selectedSubjectId ? (
            <EmptyState
              icon="trophy"
              title="Harika! Eksik veya tekrar bekleyen konun yok"
              description="Bu kapsamdaki tüm konuları Çalışılıyor veya Tamamlandı seviyesine taşıdın. Dilersen diğer aşamalardan zor sorularla kendini sınayabilirsin."
              action={
                <Button
                  variant="primary"
                  size="md"
                  icon="compass"
                  onClick={() => handleSelectStage(computeSmartDefaultStage(system, gradeLevel))}
                >
                  Tüm Konulara Dön
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon="search"
              title="Eşleşen konu bulunamadı"
              description="Arama metnini veya ders filtresini temizleyerek tüm müfredat konularını görebilirsin."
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
                  Filtreleri Temizle
                </Button>
              }
            />
          )}
        </Card>
      ) : (
        <div className="qm-curr-groups" data-testid="curriculum-topic-groups">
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

                <div className="qm-curr-subject-meta tabular">
                  <span>
                    {activeStage === 'missing'
                      ? `${group.totalCount} eksik/tekrar`
                      : `${group.completedCount} / ${group.totalCount} tamamlandı`}
                  </span>
                  {activeStage !== 'missing' && (
                    <div className="qm-curr-subject-mini-bar">
                      <ProgressBar
                        value={group.completedCount}
                        max={Math.max(1, group.totalCount)}
                        ariaLabel={`${group.subjectName} ilerlemesi`}
                      />
                    </div>
                  )}
                </div>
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

                  <div className="qm-curr-topic-list">
                    {themeGroup.topics.map((topic) => {
                      const rec = progressByTopicId.get(topic.id);
                      const status: TopicStatus = rec?.status ?? 'eksik';
                      const easyPct = rec?.easyBestPct ?? null;
                      const hardPct = rec?.hardBestPct ?? null;
                      const savedNote = rec?.notes?.trim();

                      return (
                        <article
                          key={topic.id}
                          className={`qm-topic-card status-${status}`}
                          data-testid={`topic-row-${topic.id}`}
                        >
                          <div className="qm-topic-top">
                            <div className="qm-topic-info">
                              <div className="qm-topic-pills">
                                {activeStage === 'missing' && (
                                  <Badge tone="info">{STAGE_BADGE_LABELS[topic.stage]}</Badge>
                                )}
                                {topic.theme && (
                                  <span className="qm-topic-theme-pill">{topic.theme}</span>
                                )}
                                {topic.weight === 3 && (
                                  <Badge tone="warning">
                                    <Icon name="star" size={11} />
                                    Yüksek Önem
                                  </Badge>
                                )}
                              </div>

                              <h3 className="qm-topic-name">{topic.name}</h3>

                              {topic.maarifNote && (
                                <div className="qm-topic-maarif-note">
                                  <Icon name="sparkles" size={14} />
                                  <span>{topic.maarifNote}</span>
                                </div>
                              )}

                              {savedNote && (
                                <div className="qm-topic-saved-note">
                                  <Icon name="bookmark" size={13} />
                                  <span>{savedNote}</span>
                                </div>
                              )}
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
                            {/* 1-Tap Status Selector */}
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
                                    className={`qm-status-pill is-${opt.value} ${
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

                            {/* Basit Tekrar & Zor Sorular Quiz Actions */}
                            <div className="qm-topic-quiz-actions">
                              <Button
                                variant="secondary"
                                size="sm"
                                icon="book-open"
                                className="qm-quiz-btn-easy"
                                onClick={() => openTopicQuiz(topic, 'easy')}
                                data-testid={`quiz-easy-${topic.id}`}
                              >
                                Basit Tekrar
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                icon="zap"
                                className="qm-quiz-btn-hard"
                                onClick={() => openTopicQuiz(topic, 'hard')}
                                data-testid={`quiz-hard-${topic.id}`}
                              >
                                Zor Sorular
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

      {/* 5. Topic Quiz Modal (Basit Tekrar + Zor Sorular + Optional BYOK AI) */}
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
