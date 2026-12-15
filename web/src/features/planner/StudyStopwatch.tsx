import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getCurriculumTopicById,
  getCurriculumTopics,
  type CurriculumStage,
} from '../../core/curriculum';
import { StudyStopwatchLogs } from '../../core/db/repos';
import { toast } from '../../core/events';
import { detectCurriculumSystem, useSettings } from '../../core/settings';
import { playSound, triggerHaptic } from '../../core/sound';
import {
  localDateKey,
  MIN_TIMED_STREAK_SEC,
  recordStreakActivity,
} from '../../core/streak';
import { SUBJECTS, subjectById } from '../../core/taxonomy/subjects';
import type { StudyStopwatchLog, Subject } from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfettiBurst,
  EmptyState,
  FocusExit,
  Icon,
  InfoTip,
  SegmentedControl,
  Select,
  TextField,
} from '../../ui';

export const ACTIVE_STOPWATCH_STORAGE_KEY = 'qm_active_stopwatch_v4';
export const STOPWATCH_STATE_EVENT = 'qm-stopwatch-state-changed';

export interface ActiveStopwatchState {
  running: boolean;
  startedAtMs: number | null;
  accumulatedSec: number;
  subjectId: string;
  topicId: string;
  label: string;
}

export interface StudyStopwatchProps {
  initialSubjectId?: string;
  preloadRequest?: {
    nonce: number;
    subjectId: string;
    topicId?: string | null;
    label?: string;
  } | null;
}

type AnalyticsPeriod = 'today' | 'week';

const DEFAULT_SUBJECT_ID = 'tyt-mat';
const MANUAL_MINUTE_PRESETS = [15, 30, 45, 60, 90] as const;

const STAGE_SHORT_LABELS: Record<CurriculumStage, string> = {
  tyt: 'TYT',
  '11': '11. Sınıf',
  '12': '12. Sınıf',
  ydt: 'YDT',
};

export function createIdleStopwatchState(subjectId: string = DEFAULT_SUBJECT_ID): ActiveStopwatchState {
  const validSubject = subjectById(subjectId)?.id ?? DEFAULT_SUBJECT_ID;
  return {
    running: false,
    startedAtMs: null,
    accumulatedSec: 0,
    subjectId: validSubject,
    topicId: '',
    label: '',
  };
}

export function loadActiveStopwatchState(fallbackSubjectId?: string): ActiveStopwatchState {
  const fallback = createIdleStopwatchState(fallbackSubjectId);
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return fallback;
  }
  try {
    const raw = localStorage.getItem(ACTIVE_STOPWATCH_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ActiveStopwatchState>;
    const validSubject =
      typeof parsed.subjectId === 'string' && subjectById(parsed.subjectId)
        ? parsed.subjectId
        : fallback.subjectId;
    const accumulatedSec =
      typeof parsed.accumulatedSec === 'number' && Number.isFinite(parsed.accumulatedSec)
        ? Math.max(0, Math.floor(parsed.accumulatedSec))
        : 0;
    const running = Boolean(parsed.running);
    const startedAtMs =
      running && typeof parsed.startedAtMs === 'number' && Number.isFinite(parsed.startedAtMs)
        ? parsed.startedAtMs
        : null;

    return {
      running: running && startedAtMs !== null,
      startedAtMs,
      accumulatedSec,
      subjectId: validSubject,
      topicId: typeof parsed.topicId === 'string' ? parsed.topicId : '',
      label: typeof parsed.label === 'string' ? parsed.label : '',
    };
  } catch {
    return fallback;
  }
}

export function saveActiveStopwatchState(state: ActiveStopwatchState): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_STOPWATCH_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(STOPWATCH_STATE_EVENT, { detail: state }));
  } catch {
    // Ignore restricted storage environments
  }
}

export function computeStopwatchElapsedSec(
  state: ActiveStopwatchState,
  nowMs: number = Date.now(),
): number {
  const base = Math.max(0, Math.floor(state.accumulatedSec));
  if (state.running && state.startedAtMs !== null) {
    const delta = Math.max(0, Math.floor((nowMs - state.startedAtMs) / 1000));
    return base + delta;
  }
  return base;
}

export function formatStopwatchClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatStudyDurationTr(totalSec: number, opts?: { showZeroAsMinutes?: boolean }): string {
  const safe = Math.max(0, Math.round(totalSec));
  if (safe === 0) {
    return opts?.showZeroAsMinutes === false ? '0 sn' : '0 dk';
  }
  if (safe < 60) {
    return `${safe} sn`;
  }
  const totalMin = Math.floor(safe / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) {
    return `${mins} dk`;
  }
  if (mins === 0) {
    return `${hours} sa`;
  }
  return `${hours} sa ${mins} dk`;
}

export function formatSubjectOptionLabel(subject: Subject): string {
  const cleanName = subject.name.replace(/^(TYT|AYT|YDT)\s+/i, '');
  return `${subject.exam} · ${cleanName}`;
}

function formatTimeRange(startedAt: number, endedAt: number): string {
  const fmt = (ms: number) =>
    new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return `${fmt(startedAt)} – ${fmt(endedAt)}`;
}

export function StudyStopwatch({ initialSubjectId, preloadRequest }: StudyStopwatchProps) {
  const settings = useSettings();
  const curriculumSystem = useMemo(
    () => detectCurriculumSystem(settings.yksYear, settings.curriculumOverride),
    [settings.yksYear, settings.curriculumOverride],
  );

  const [sw, setSw] = useState<ActiveStopwatchState>(() =>
    loadActiveStopwatchState(initialSubjectId),
  );
  const swRef = useRef<ActiveStopwatchState>(sw);
  swRef.current = sw;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [focusDismissed, setFocusDismissed] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const celebrateTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (celebrateTimerRef.current != null) window.clearTimeout(celebrateTimerRef.current);
    };
  }, []);

  // Analytics period & manual entry state
  const [period, setPeriod] = useState<AnalyticsPeriod>('today');
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSubjectId, setManualSubjectId] = useState<string>(
    () => (initialSubjectId && subjectById(initialSubjectId) ? initialSubjectId : sw.subjectId),
  );
  const [manualMinutes, setManualMinutes] = useState<string>('45');
  const [manualLabel, setManualLabel] = useState<string>('');
  const [manualSaving, setManualSaving] = useState(false);

  const updateSw = useCallback(
    (updater: ActiveStopwatchState | ((prev: ActiveStopwatchState) => ActiveStopwatchState)) => {
      const next = typeof updater === 'function' ? updater(swRef.current) : updater;
      swRef.current = next;
      setSw(next);
      saveActiveStopwatchState(next);
    },
    [],
  );

  const prevInitialSubjectRef = useRef<string | undefined>(initialSubjectId);

  // Sync initialSubjectId only if stopwatch is idle and no block preload overrides it
  useEffect(() => {
    const changed = prevInitialSubjectRef.current !== initialSubjectId;
    prevInitialSubjectRef.current = initialSubjectId;
    if (!initialSubjectId || !subjectById(initialSubjectId)) return;
    if (!changed && preloadRequest) return;

    const prev = swRef.current;
    if (
      !prev.running &&
      prev.accumulatedSec === 0 &&
      prev.subjectId !== initialSubjectId &&
      (changed || (prev.label.trim().length === 0 && prev.topicId.length === 0))
    ) {
      const next: ActiveStopwatchState = {
        ...prev,
        subjectId: initialSubjectId,
        topicId: '',
      };
      swRef.current = next;
      setSw(next);
      saveActiveStopwatchState(next);
    }
    setManualSubjectId(initialSubjectId);
  }, [initialSubjectId, preloadRequest]);

  // Handle direct preload from a Schedule block
  useEffect(() => {
    if (!preloadRequest) return;
    const validSubj = subjectById(preloadRequest.subjectId)?.id;
    if (!validSubj) return;

    const prev = swRef.current;
    if (!prev.running && prev.accumulatedSec === 0) {
      const next: ActiveStopwatchState = {
        running: false,
        startedAtMs: null,
        accumulatedSec: 0,
        subjectId: validSubj,
        topicId: preloadRequest.topicId ?? '',
        label: preloadRequest.label ?? '',
      };
      swRef.current = next;
      setSw(next);
      saveActiveStopwatchState(next);
    }
    setManualSubjectId(validSubj);
  }, [preloadRequest]);

  // Live ticker while running + visibility sync
  useEffect(() => {
    if (!sw.running) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sw.running]);

  const elapsedSec = computeStopwatchElapsedSec(sw, nowMs);
  const qualifiesForStreak = elapsedSec >= MIN_TIMED_STREAK_SEC;
  const streakPrepPct = Math.min(100, Math.round((elapsedSec / MIN_TIMED_STREAK_SEC) * 100));
  const selectedSubject = useMemo(() => subjectById(sw.subjectId) ?? SUBJECTS[1], [sw.subjectId]);

  const subjectOptions = useMemo(
    () =>
      SUBJECTS.map((s) => ({
        value: s.id,
        label: formatSubjectOptionLabel(s),
      })),
    [],
  );

  const availableTopics = useMemo(
    () =>
      getCurriculumTopics({
        system: curriculumSystem,
        subjectId: sw.subjectId,
      }),
    [curriculumSystem, sw.subjectId],
  );

  const topicOptions = useMemo(
    () =>
      availableTopics.map((t) => ({
        value: t.id,
        label: `${STAGE_SHORT_LABELS[t.stage]} · ${t.name}`,
      })),
    [availableTopics],
  );

  // Live queries for daily/weekly subject breakdown & today's sessions
  const todayKey = localDateKey(nowMs);

  const todayBySubject = useLiveQuery(
    async () => StudyStopwatchLogs.todaySecondsBySubject(Date.now()),
    [todayKey],
    {} as Record<string, number>,
  );

  const weekBySubject = useLiveQuery(
    async () => StudyStopwatchLogs.weekSecondsBySubject(Date.now()),
    [todayKey],
    {} as Record<string, number>,
  );

  const todaySessions = useLiveQuery(
    async () => StudyStopwatchLogs.listByDate(todayKey),
    [todayKey],
    [] as StudyStopwatchLog[],
  );

  const todayTotalSec = useMemo(
    () => Object.values(todayBySubject).reduce((acc, s) => acc + Math.max(0, s), 0),
    [todayBySubject],
  );

  const weekTotalSec = useMemo(
    () => Object.values(weekBySubject).reduce((acc, s) => acc + Math.max(0, s), 0),
    [weekBySubject],
  );

  const activeBreakdown = useMemo(() => {
    const source = period === 'today' ? todayBySubject : weekBySubject;
    const total = period === 'today' ? todayTotalSec : weekTotalSec;
    return Object.entries(source)
      .filter(([, sec]) => sec > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([subjectId, sec]) => {
        const subject = subjectById(subjectId);
        const pct = total > 0 ? Math.round((sec / total) * 100) : 0;
        return {
          subjectId,
          subject,
          seconds: sec,
          pct,
        };
      });
  }, [period, todayBySubject, weekBySubject, todayTotalSec, weekTotalSec]);

  // Controls
  const handleStartOrResume = () => {
    const now = Date.now();
    setNowMs(now);
    setFocusDismissed(false);
    playSound('pop');
    triggerHaptic('light');
    updateSw((prev) => ({
      ...prev,
      running: true,
      startedAtMs: now,
    }));
  };

  const handlePause = () => {
    const now = Date.now();
    setNowMs(now);
    setFocusDismissed(false);
    playSound('pop');
    triggerHaptic('light');
    updateSw((prev) => ({
      ...prev,
      running: false,
      startedAtMs: null,
      accumulatedSec: computeStopwatchElapsedSec(prev, now),
    }));
  };

  const handleReset = () => {
    setNowMs(Date.now());
    setFocusDismissed(false);
    updateSw((prev) => ({
      ...prev,
      running: false,
      startedAtMs: null,
      accumulatedSec: 0,
    }));
  };

  const handleSaveAndFinish = async () => {
    if (saving) return;
    const now = Date.now();
    const rawElapsed = computeStopwatchElapsedSec(sw, now);
    const durationSec = sw.running ? Math.max(1, rawElapsed) : rawElapsed;
    if (durationSec <= 0) return;

    setSaving(true);
    try {
      const endedAt = now;
      const startedAt = Math.max(0, endedAt - durationSec * 1000);
      const counted = durationSec >= MIN_TIMED_STREAK_SEC;
      const date = localDateKey(endedAt);

      await StudyStopwatchLogs.record({
        date,
        subjectId: sw.subjectId,
        topicId: sw.topicId || null,
        label: sw.label.trim() || undefined,
        durationSec,
        startedAt,
        endedAt,
        countedForStreak: counted,
      });

      await recordStreakActivity('stopwatch', { durationSec });

      const subjLabel = selectedSubject?.name ?? 'Ders';
      const durText = formatStudyDurationTr(durationSec);
      playSound('celebrate');
      triggerHaptic('success');
      setShowCelebration(true);
      if (celebrateTimerRef.current != null) window.clearTimeout(celebrateTimerRef.current);
      celebrateTimerRef.current = window.setTimeout(() => setShowCelebration(false), 1400);
      toast(`${durText} ${subjLabel} kaydedildi`, 'success');

      setNowMs(Date.now());
      updateSw((prev) => ({
        ...prev,
        running: false,
        startedAtMs: null,
        accumulatedSec: 0,
        label: '',
      }));
    } catch (err) {
      console.error('[StudyStopwatch] save failed:', err);
      toast('Oturum kaydedilirken bir hata oluştu.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubjectChange = (nextSubjectId: string) => {
    updateSw((prev) => {
      const topicValid = getCurriculumTopics({
        system: curriculumSystem,
        subjectId: nextSubjectId,
      }).some((t) => t.id === prev.topicId);
      return {
        ...prev,
        subjectId: nextSubjectId,
        topicId: topicValid ? prev.topicId : '',
      };
    });
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualSaving) return;
    const parsedMin = Number(manualMinutes);
    if (!Number.isFinite(parsedMin) || parsedMin < 1 || parsedMin > 600) {
      toast('Lütfen 1 ile 600 dakika arasında geçerli bir süre gir.', 'error');
      return;
    }

    setManualSaving(true);
    try {
      const durationSec = Math.round(parsedMin) * 60;
      const endedAt = Date.now();
      const startedAt = Math.max(0, endedAt - durationSec * 1000);
      const date = localDateKey(endedAt);
      const counted = durationSec >= MIN_TIMED_STREAK_SEC;

      await StudyStopwatchLogs.record({
        date,
        subjectId: manualSubjectId,
        topicId: null,
        label: manualLabel.trim() || 'Manuel çalışma kaydı',
        durationSec,
        startedAt,
        endedAt,
        countedForStreak: counted,
      });

      await recordStreakActivity('stopwatch', { durationSec });

      const subj = subjectById(manualSubjectId);
      toast(`${formatStudyDurationTr(durationSec)} ${subj?.name ?? 'Ders'} kaydedildi`, 'success');
      setManualLabel('');
      setManualOpen(false);
    } catch (err) {
      console.error('[StudyStopwatch] manual save failed:', err);
      toast('Manuel süre kaydedilirken bir hata oluştu.', 'error');
    } finally {
      setManualSaving(false);
    }
  };

  const handleDeleteLog = async (log: StudyStopwatchLog) => {
    try {
      await StudyStopwatchLogs.delete(log.id);
      toast('Çalışma kaydı silindi', 'info');
    } catch (err) {
      console.error('[StudyStopwatch] delete failed:', err);
      toast('Kayıt silinemedi.', 'error');
    }
  };

  const canSave = sw.running || elapsedSec > 0;
  const canReset = sw.running || elapsedSec > 0;
  const showFocusLayer = sw.running && !focusDismissed;

  // Animated 60-second sweeping ring for stopwatch focus mode
  const ringRadius = 104;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const minuteProgress = (elapsedSec % 60) / 60;
  const ringDashOffset = ringCircumference * (1 - (minuteProgress === 0 && sw.running ? 0.02 : minuteProgress));

  if (showFocusLayer) {
    return (
      <div className="qm-focus-layer qm-sw-focus-layer" data-testid="stopwatch-focus-layer">
        <div className="qm-sw-focus-top">
          <FocusExit onExit={() => setFocusDismissed(true)} label="Odak modundan çık" />
        </div>

        <div className="qm-sw-focus-content">
          <div className="qm-sw-subject-pill qm-sw-focus-subject">
            <span
              className="qm-planner-dot"
              style={{ backgroundColor: selectedSubject?.color ?? 'var(--section-accent, var(--primary))' }}
            />
            <span>{selectedSubject ? formatSubjectOptionLabel(selectedSubject) : 'Ders'}</span>
          </div>

          <div className="qm-sw-ring-wrap is-running">
            <svg viewBox="0 0 240 240" className="qm-sw-ring-svg" aria-hidden="true">
              <circle cx="120" cy="120" r={ringRadius} className="qm-sw-ring-track" />
              <circle
                cx="120"
                cy="120"
                r={ringRadius}
                className={`qm-sw-ring-fill ${qualifiesForStreak ? 'is-ready' : ''}`}
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
              />
            </svg>
            <div className="qm-sw-ring-center">
              <div
                className="qm-sw-clock qm-sw-focus-clock tabular"
                data-testid="stopwatch-display"
                aria-live="off"
                aria-label={`Kronometre süresi ${formatStopwatchClock(elapsedSec)}`}
              >
                {formatStopwatchClock(elapsedSec)}
              </div>
              {sw.label.trim().length > 0 && (
                <div className="qm-sw-active-note">{sw.label.trim()}</div>
              )}
            </div>
          </div>

          <div
            className={`qm-sw-streak-pill ${qualifiesForStreak ? 'is-ready' : ''}`}
            data-testid="stopwatch-streak-status"
          >
            <Icon
              name={qualifiesForStreak ? 'check-circle' : 'flame'}
              size={15}
              className="qm-sw-streak-icon"
            />
            <span>{qualifiesForStreak ? 'Seri hazır' : `5 dk hedef · %${streakPrepPct}`}</span>
          </div>

          <div className="qm-sw-controls">
            <Button
              variant="secondary"
              size="lg"
              icon="pause"
              data-testid="stopwatch-pause-btn"
              onClick={handlePause}
            >
              Duraklat
            </Button>
            <Button
              variant="primary"
              size="lg"
              icon="check"
              data-testid="stopwatch-save-btn"
              disabled={!canSave}
              loading={saving}
              onClick={handleSaveAndFinish}
            >
              Kaydet
            </Button>
            <Button
              variant="ghost"
              size="md"
              icon="rotate-ccw"
              data-testid="stopwatch-reset-btn"
              disabled={!canReset || saving}
              onClick={handleReset}
            >
              Sıfırla
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="qm-planner-stopwatch-grid">
      <ConfettiBurst active={showCelebration} />
      {/* Left Column: Persistent Stopwatch + Manual Entry */}
      <div className="qm-planner-col">
        <Card glass className="qm-sw-hero-card">
          <div className="qm-sw-hero-top">
            <div className="qm-sw-subject-pill">
              <span
                className="qm-planner-dot"
                style={{ backgroundColor: selectedSubject?.color ?? 'var(--section-accent, var(--primary))' }}
              />
              <span>{selectedSubject ? formatSubjectOptionLabel(selectedSubject) : 'Ders Seç'}</span>
            </div>
            <div className="qm-sw-hero-badges">
              {sw.running && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon="zoom-in"
                  onClick={() => setFocusDismissed(false)}
                >
                  Tam Ekran
                </Button>
              )}
              <Badge tone={sw.running ? 'success' : elapsedSec > 0 ? 'warning' : 'neutral'}>
                {sw.running ? 'Çalışıyor' : elapsedSec > 0 ? 'Duraklatıldı' : 'Hazır'}
              </Badge>
            </div>
          </div>

          {/* Monospace Tabular Display */}
          <div className={`qm-sw-clock-stage ${sw.running ? 'is-running' : ''}`}>
            <div
              className="qm-sw-clock tabular"
              data-testid="stopwatch-display"
              aria-live="off"
              aria-label={`Kronometre süresi ${formatStopwatchClock(elapsedSec)}`}
            >
              {formatStopwatchClock(elapsedSec)}
            </div>
            {sw.label.trim().length > 0 && (
              <div className="qm-sw-active-note">{sw.label.trim()}</div>
            )}
          </div>

          {/* Streak Status Pill */}
          <div
            className={`qm-sw-streak-pill ${qualifiesForStreak ? 'is-ready' : ''}`}
            data-testid="stopwatch-streak-status"
          >
            <Icon
              name={qualifiesForStreak ? 'check-circle' : 'flame'}
              size={15}
              className="qm-sw-streak-icon"
            />
            <span>{qualifiesForStreak ? 'Seri hazır' : '5 dk hedef'}</span>
            <InfoTip text="5 dakika ve üzeri çalışma günlük serini de artırır. Kısa süreler yine toplamına eklenir." />
          </div>

          {!qualifiesForStreak && elapsedSec > 0 && (
            <div className="qm-sw-streak-mini-bar" aria-hidden="true">
              <div
                className="qm-sw-streak-mini-fill"
                style={{ width: `${Math.max(4, streakPrepPct)}%` }}
              />
            </div>
          )}

          {/* Primary Controls */}
          <div className="qm-sw-controls">
            {!sw.running ? (
              <Button
                variant="primary"
                size="lg"
                icon="play"
                data-testid="stopwatch-start-btn"
                onClick={handleStartOrResume}
              >
                {elapsedSec > 0 ? 'Devam Et' : 'Başlat'}
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="lg"
                icon="pause"
                data-testid="stopwatch-pause-btn"
                onClick={handlePause}
              >
                Duraklat
              </Button>
            )}

            <Button
              variant={qualifiesForStreak ? 'primary' : 'secondary'}
              size="lg"
              icon="check"
              data-testid="stopwatch-save-btn"
              disabled={!canSave}
              loading={saving}
              onClick={handleSaveAndFinish}
            >
              Kaydet
            </Button>

            <Button
              variant="ghost"
              size="md"
              icon="rotate-ccw"
              data-testid="stopwatch-reset-btn"
              disabled={!canReset || saving}
              onClick={handleReset}
            >
              Sıfırla
            </Button>
          </div>

          {/* Subject / Topic / Note Selectors */}
          <div className="qm-sw-fields">
            <Select
              label="Ders"
              data-testid="stopwatch-subject-select"
              options={subjectOptions}
              value={sw.subjectId}
              onChange={handleSubjectChange}
            />

            <Select
              label="Konu"
              data-testid="stopwatch-topic-select"
              placeholder="İsteğe bağlı"
              options={topicOptions}
              value={sw.topicId}
              onChange={(topicId) => updateSw((prev) => ({ ...prev, topicId }))}
            />

            <TextField
              label="Not"
              data-testid="stopwatch-label-input"
              placeholder="Örn. Logaritma 25 soru"
              value={sw.label}
              maxLength={120}
              onChange={(e) => updateSw((prev) => ({ ...prev, label: e.target.value }))}
            />
          </div>
        </Card>

        {/* Expandable Manual Study Time Entry */}
        <Card glass className="qm-sw-manual-card">
          <button
            type="button"
            className="qm-sw-manual-toggle qm-press"
            data-testid="manual-study-toggle"
            aria-expanded={manualOpen}
            onClick={() => setManualOpen((v) => !v)}
          >
            <div className="qm-sw-manual-toggle-left">
              <div className="qm-sw-manual-icon">
                <Icon name="plus" size={16} />
              </div>
              <div className="qm-sw-manual-title">Manuel Ekle</div>
            </div>
            <Icon
              name="chevron-down"
              size={18}
              className={`qm-sw-chevron ${manualOpen ? 'is-open' : ''}`}
            />
          </button>

          {manualOpen && (
            <form className="qm-sw-manual-form qm-fade-in" onSubmit={handleManualSubmit}>
              <Select
                label="Ders"
                data-testid="manual-subject-select"
                options={subjectOptions}
                value={manualSubjectId}
                onChange={setManualSubjectId}
              />

              <div className="qm-sw-manual-presets">
                {MANUAL_MINUTE_PRESETS.map((min) => (
                  <Chip
                    key={min}
                    selected={Number(manualMinutes) === min}
                    onClick={() => setManualMinutes(String(min))}
                  >
                    {min} dk
                  </Chip>
                ))}
              </div>

              <div className="qm-sw-manual-row">
                <TextField
                  label="Dakika"
                  type="number"
                  min={1}
                  max={600}
                  step={1}
                  data-testid="manual-minutes-input"
                  value={manualMinutes}
                  onChange={(e) => setManualMinutes(e.target.value)}
                />
                <TextField
                  label="Not"
                  placeholder="İsteğe bağlı"
                  data-testid="manual-label-input"
                  maxLength={100}
                  value={manualLabel}
                  onChange={(e) => setManualLabel(e.target.value)}
                />
              </div>

              <div className="qm-sw-manual-actions">
                <InfoTip text="5 dakika ve üzeri manuel kayıtlar günlük serini de besler." />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  icon="check"
                  loading={manualSaving}
                  data-testid="manual-submit-btn"
                >
                  Kaydet
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>

      {/* Right Column: Daily / Weekly Subject Breakdown & Today's Logged Sessions */}
      <div className="qm-planner-col">
        <Card glass className="qm-sw-analytics-card" data-testid="daily-subject-breakdown">
          <div className="qm-planner-card-head">
            <div className="qm-planner-title-inline">
              <h2 className="qm-planner-section-title">Ders Dağılımı</h2>
              <InfoTip text="Kronometre ve odak oturumlarının ders bazlı dağılımı." />
            </div>
            <SegmentedControl<AnalyticsPeriod>
              ariaLabel="Süre analizi dönemi"
              value={period}
              onChange={setPeriod}
              options={[
                { value: 'today', label: 'Bugün' },
                { value: 'week', label: 'Hafta' },
              ]}
            />
          </div>

          {/* Hero Totals */}
          <div className="qm-sw-totals-row">
            <div className={`qm-sw-total-tile ${period === 'today' ? 'is-active' : ''}`}>
              <span className="qm-sw-total-label">Bugün</span>
              <strong className="qm-sw-total-value tabular" data-testid="stopwatch-today-total">
                {formatStudyDurationTr(todayTotalSec)}
              </strong>
            </div>
            <div className={`qm-sw-total-tile ${period === 'week' ? 'is-active' : ''}`}>
              <span className="qm-sw-total-label">Bu Hafta</span>
              <strong className="qm-sw-total-value tabular" data-testid="stopwatch-week-total">
                {formatStudyDurationTr(weekTotalSec)}
              </strong>
            </div>
          </div>

          {/* Horizontal Subject Bars */}
          {activeBreakdown.length === 0 ? (
            <EmptyState
              icon="bar-chart"
              title="Kayıt yok"
            />
          ) : (
            <div className="qm-sw-bars qm-stagger">
              {activeBreakdown.map((item) => {
                const color = item.subject?.color ?? 'var(--section-accent, var(--primary))';
                const barWidth = Math.max(4, item.pct);
                return (
                  <div key={item.subjectId} className="qm-sw-bar-item">
                    <div className="qm-sw-bar-head">
                      <div className="qm-sw-bar-name">
                        <span className="qm-planner-dot" style={{ backgroundColor: color }} />
                        <span>
                          {item.subject
                            ? formatSubjectOptionLabel(item.subject)
                            : item.subjectId}
                        </span>
                      </div>
                      <span className="qm-sw-bar-meta tabular">
                        {formatStudyDurationTr(item.seconds)} · %{item.pct}
                      </span>
                    </div>
                    <div className="qm-sw-bar-track" aria-hidden="true">
                      <div
                        className="qm-sw-bar-fill"
                        style={{
                          width: `${barWidth}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Today's Logged Sessions */}
        <Card glass className="qm-sw-sessions-card">
          <div className="qm-planner-card-head">
            <h3 className="qm-planner-section-title">Oturumlar</h3>
            {todaySessions.length > 0 && (
              <Badge tone="primary" className="tabular">
                {todaySessions.length}
              </Badge>
            )}
          </div>

          {todaySessions.length === 0 ? (
            <div className="qm-sw-sessions-empty">
              <Icon name="clock" size={18} />
              <span>Bugün kayıt yok</span>
            </div>
          ) : (
            <ul className="qm-sw-session-list qm-stagger">
              {todaySessions.map((log) => {
                const subj = subjectById(log.subjectId);
                const topic = log.topicId
                  ? getCurriculumTopicById(log.topicId, curriculumSystem) ??
                    getCurriculumTopicById(log.topicId)
                  : undefined;
                return (
                  <li key={log.id} className="qm-sw-session-item">
                    <span
                      className="qm-planner-dot qm-sw-session-dot"
                      style={{ backgroundColor: subj?.color ?? 'var(--section-accent, var(--primary))' }}
                    />
                    <div className="qm-sw-session-body">
                      <div className="qm-sw-session-top">
                        <span className="qm-sw-session-subj">
                          {subj ? formatSubjectOptionLabel(subj) : log.subjectId}
                        </span>
                        <span className="qm-sw-session-time tabular">
                          {formatTimeRange(log.startedAt, log.endedAt)}
                        </span>
                      </div>
                      {(log.label || topic) && (
                        <div className="qm-sw-session-detail">
                          {log.label && <span>{log.label}</span>}
                          {log.label && topic && <span aria-hidden="true"> · </span>}
                          {topic && <span className="qm-sw-session-topic">{topic.name}</span>}
                        </div>
                      )}
                    </div>
                    <div className="qm-sw-session-right">
                      <span className="qm-sw-session-dur tabular">
                        {formatStudyDurationTr(log.durationSec)}
                      </span>
                      {log.countedForStreak && (
                        <Badge tone="success" className="qm-sw-session-streak-badge">
                          Seri
                        </Badge>
                      )}
                      <button
                        type="button"
                        className="qm-planner-icon-btn qm-planner-icon-btn-danger qm-press"
                        aria-label="Oturumu sil"
                        title="Sil"
                        onClick={() => handleDeleteLog(log)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
