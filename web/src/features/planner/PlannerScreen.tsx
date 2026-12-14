import { useCallback, useEffect, useState } from 'react';
import { navigate } from '../../app/router';
import { CURRICULUM_METADATA } from '../../core/curriculum';
import { toast } from '../../core/events';
import { detectCurriculumSystem, useSettings } from '../../core/settings';
import { subjectById } from '../../core/taxonomy/subjects';
import { Badge, NavTile, PageHeader, TileGrid } from '../../ui';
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

export function PlannerScreen({ initialTab, initialSubjectId }: PlannerScreenProps) {
  const settings = useSettings();
  const curriculumSystem = detectCurriculumSystem(settings.yksYear, settings.curriculumOverride);

  const [activeView, setActiveView] = useState<PlannerTab | null>(initialTab ?? null);
  const [preloadRequest, setPreloadRequest] = useState<{
    nonce: number;
    subjectId: string;
    topicId?: string | null;
    label?: string;
  } | null>(null);

  // Track persisted stopwatch state so the live running badge works everywhere in Planner
  const [liveSw, setLiveSw] = useState<ActiveStopwatchState>(() =>
    loadActiveStopwatchState(initialSubjectId),
  );
  const [liveNow, setLiveNow] = useState<number>(() => Date.now());

  useEffect(() => {
    setActiveView(initialTab ?? null);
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

  const openView = useCallback((view: PlannerTab) => {
    setActiveView(view);
    navigate(`#/planner?tab=${view}`);
  }, []);

  const handleStartBlock = useCallback(
    (subjectId: string, topicId: string | null, label: string) => {
      const current = loadActiveStopwatchState(initialSubjectId);
      if (current.running || current.accumulatedSec > 0) {
        openView('stopwatch');
        toast('Aktif kronometre çalışıyor; önce mevcut oturumu bitir.', 'info');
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
      openView('stopwatch');
      toast('Blok kronometreye yüklendi', 'info');
    },
    [initialSubjectId, openView],
  );

  const livePill = liveSw.running ? (
    <button
      type="button"
      className="qm-planner-live-pill qm-press"
      data-testid="stopwatch-live-badge"
      onClick={() => openView('stopwatch')}
      aria-label={`Kronometre çalışıyor: ${formatStopwatchClock(liveElapsedSec)}`}
    >
      <span className="qm-planner-live-dot" aria-hidden="true" />
      <span className="qm-planner-live-time tabular">
        {formatStopwatchClock(liveElapsedSec)}
      </span>
      {liveSubject && <span className="qm-planner-live-subj">{liveSubject.short}</span>}
    </button>
  ) : null;

  if (activeView === null) {
    return (
      <div className="qm-page qm-planner-page" data-testid="planner-screen">
        <PageHeader
          title="Program"
          info="Haftalık çalışma planını kur veya ders kronometresiyle süreni ölç."
          back="#/hub"
          actions={
            <div className="qm-planner-header-actions">
              <Badge tone={curriculumSystem === 'maarif' ? 'primary' : 'neutral'}>
                {CURRICULUM_METADATA[curriculumSystem].shortTitle}
              </Badge>
              {livePill}
            </div>
          }
        />

        <TileGrid columns={2}>
          <NavTile
            icon="calendar"
            label="Haftalık Plan"
            tone="violet"
            info="Günlük çalışma bloklarını ekle ve 7 günlük uyumunu takip et."
            onClick={() => openView('schedule')}
            data-testid="planner-tile-schedule"
          />
          <NavTile
            icon="timer"
            label="Kronometre"
            tone="teal"
            badge={liveSw.running ? formatStopwatchClock(liveElapsedSec) : undefined}
            info="Ders bazlı çalışma süreni tam ekran odak modunda ölç ve kaydet."
            onClick={() => openView('stopwatch')}
            data-testid="planner-tile-stopwatch"
          />
        </TileGrid>
      </div>
    );
  }

  return (
    <div className="qm-page qm-planner-page" data-testid="planner-screen">
      {activeView === 'schedule' ? (
        <>
          <PageHeader
            title="Haftalık Plan"
            info="Bugünkü bloklarını tamamla, haftalık programını düzenle veya hazır şablon ekle."
            back="#/planner"
            actions={livePill}
          />
          <WeeklyScheduleBuilder onStartBlock={handleStartBlock} />
        </>
      ) : (
        <>
          <PageHeader
            title="Kronometre"
            info="Başlattığında tam ekran odak moduna geçer. 5 dk ve üzeri çalışma günlük seriyi artırır; arka planda da kesintisiz çalışır."
            back="#/planner"
          />
          <StudyStopwatch
            initialSubjectId={initialSubjectId}
            preloadRequest={preloadRequest}
          />
        </>
      )}
    </div>
  );
}
