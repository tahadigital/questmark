import { useCallback, useEffect, useState } from 'react';
import { CURRICULUM_METADATA } from '../../core/curriculum';
import { toast } from '../../core/events';
import { detectCurriculumSystem, useSettings } from '../../core/settings';
import { subjectById } from '../../core/taxonomy/subjects';
import { Badge, SegmentedControl } from '../../ui';
import {
  ACTIVE_STOPWATCH_STORAGE_KEY,
  computeStopwatchElapsedSec,
  formatStopwatchClock,
  loadActiveStopwatchState,
  saveActiveStopwatchState,
  STOPWATCH_STATE_EVENT,
  StudyStopwatch,
  type ActiveStopwatchState,
} from './StudyStopwatch';
import { WeeklyScheduleBuilder } from './WeeklyScheduleBuilder';
import './planner.css';

export type PlannerTab = 'schedule' | 'stopwatch';

export interface PlannerScreenProps {
  initialTab?: PlannerTab;
  initialSubjectId?: string;
}

export function PlannerScreen({ initialTab = 'schedule', initialSubjectId }: PlannerScreenProps) {
  const settings = useSettings();
  const curriculumSystem = detectCurriculumSystem(settings.yksYear, settings.curriculumOverride);

  const [activeTab, setActiveTab] = useState<PlannerTab>(initialTab);
  const [preloadRequest, setPreloadRequest] = useState<{
    nonce: number;
    subjectId: string;
    topicId?: string | null;
    label?: string;
  } | null>(null);

  // Track persisted stopwatch state so the live running badge works on both tabs
  const [liveSw, setLiveSw] = useState<ActiveStopwatchState>(() =>
    loadActiveStopwatchState(initialSubjectId),
  );
  const [liveNow, setLiveNow] = useState<number>(() => Date.now());

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const syncState = () => {
      setLiveSw(loadActiveStopwatchState(initialSubjectId));
      setLiveNow(Date.now());
    };
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<ActiveStopwatchState>).detail;
      if (detail) {
        setLiveSw(detail);
        setLiveNow(Date.now());
      } else {
        syncState();
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === ACTIVE_STOPWATCH_STORAGE_KEY) {
        syncState();
      }
    };

    window.addEventListener(STOPWATCH_STATE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(STOPWATCH_STATE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [initialSubjectId]);

  useEffect(() => {
    if (!liveSw.running) return;
    setLiveNow(Date.now());
    const id = window.setInterval(() => {
      setLiveNow(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [liveSw.running]);

  const liveElapsedSec = computeStopwatchElapsedSec(liveSw, liveNow);
  const liveSubject = subjectById(liveSw.subjectId);

  const handleStartBlock = useCallback(
    (subjectId: string, topicId: string | null, label: string) => {
      const current = loadActiveStopwatchState(initialSubjectId);
      if (current.running || current.accumulatedSec > 0) {
        setActiveTab('stopwatch');
        toast(
          'Aktif kronometre çalışıyor; yeni bloğu yüklemek için önce mevcut oturumu kaydet veya sıfırla.',
          'info',
        );
        return;
      }

      const next: ActiveStopwatchState = {
        running: false,
        startedAtMs: null,
        accumulatedSec: 0,
        subjectId,
        topicId: topicId ?? '',
        label,
      };
      saveActiveStopwatchState(next);
      setLiveSw(next);
      setPreloadRequest({
        nonce: Date.now(),
        subjectId,
        topicId,
        label,
      });
      setActiveTab('stopwatch');
      toast('Blok kronometreye yüklendi · Başlat ile süreyi ölçebilirsin', 'info');
    },
    [initialSubjectId],
  );

  return (
    <div className="qm-page qm-planner-page" data-testid="planner-screen">
      <header className="qm-page-header qm-planner-header">
        <div className="qm-planner-header-copy">
          <div className="qm-planner-title-row">
            <h1 className="qm-page-title">Program &amp; Kronometre</h1>
            <Badge tone={curriculumSystem === 'maarif' ? 'primary' : 'neutral'}>
              {CURRICULUM_METADATA[curriculumSystem].shortTitle}
            </Badge>
          </div>
          <p className="qm-page-subtitle">
            Haftalık çalışma planını kur, günlük uyumunu takip et ve ders kronometresiyle gerçek
            sürelerini ölç.
          </p>
        </div>

        {liveSw.running && (
          <button
            type="button"
            className="qm-planner-live-pill"
            data-testid="stopwatch-live-badge"
            onClick={() => setActiveTab('stopwatch')}
            aria-label={`Kronometre çalışıyor: ${formatStopwatchClock(liveElapsedSec)}`}
          >
            <span className="qm-planner-live-dot" aria-hidden="true" />
            <span className="qm-planner-live-time tabular">
              {formatStopwatchClock(liveElapsedSec)}
            </span>
            {liveSubject && <span className="qm-planner-live-subj">{liveSubject.short}</span>}
          </button>
        )}
      </header>

      <div className="qm-planner-switcher-bar">
        <div className="qm-planner-segmented-wrap">
          <SegmentedControl<PlannerTab>
            fullWidth
            ariaLabel="Program ve kronometre sekmeleri"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'schedule', label: 'Programım & Uyum' },
              { value: 'stopwatch', label: 'Ders Kronometresi' },
            ]}
          />
          {liveSw.running && (
            <span
              className="qm-planner-tab-indicator"
              aria-hidden="true"
              title="Kronometre çalışıyor"
            />
          )}
        </div>
      </div>

      {activeTab === 'schedule' ? (
        <WeeklyScheduleBuilder onStartBlock={handleStartBlock} />
      ) : (
        <StudyStopwatch
          initialSubjectId={initialSubjectId}
          preloadRequest={preloadRequest}
        />
      )}
    </div>
  );
}
