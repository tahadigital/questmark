import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { navigate } from '../../app/router';
import { Denemeler, FocusSessions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { useSettings } from '../../core/settings';
import { playSound, triggerHaptic } from '../../core/sound';
import { MIN_TIMED_STREAK_SEC, recordStreakActivity } from '../../core/streak';
import { SUBJECTS, subjectById } from '../../core/taxonomy/subjects';
import { daysUntil, formatRelativeDays, formatTrDate } from '../../core/time';
import type { FocusPreset, FocusSessionRecord } from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfettiBurst,
  FocusExit,
  Icon,
  InfoTip,
  NavTile,
  PageHeader,
  ProgressBar,
  Select,
  Switch,
  TextField,
  TileGrid,
} from '../../ui';
import {
  AMBIENT_MODES,
  AmbientAudioEngine,
  createAmbientAudioEngine,
  type AmbientMode,
} from './ambientAudio';
import {
  computeChecklistProgress,
  EXAM_CHECKLIST_PHASES,
  loadChecklistState,
  resetChecklistState,
  saveChecklistState,
  toggleChecklistItem,
  YKS_EXAM_CHECKLIST,
  type ChecklistState,
} from './examChecklist';
import {
  calculateYksScores,
  clampNet,
  computeObpContribution,
  EMPTY_YKS_NETS,
  netsFromDenemeler,
  pickLatestDenemelerByExam,
  YKS_MAX_QUESTIONS,
  YKS_SCORE_DISCLAIMER,
  type ScoreTrack,
  type YksNetInputs,
} from './yksScoreModel';
import './tools.css';

export type YksToolsTab = 'timer' | 'calculator' | 'checklist';

export interface YksToolsScreenProps {
  initialTab?: YksToolsTab;
}

export interface FocusPresetOption {
  id: FocusPreset;
  label: string;
  shortLabel: string;
  minutes: number;
}

export const FOCUS_PRESETS: FocusPresetOption[] = [
  { id: 'pomodoro_25', label: 'Pomodoro 25 dk', shortLabel: 'Pomodoro', minutes: 25 },
  { id: 'deep_50', label: 'Derin Odak 50 dk', shortLabel: 'Derin Odak', minutes: 50 },
  { id: 'tyt_165', label: 'TYT 165 dk', shortLabel: 'TYT Süresi', minutes: 165 },
  { id: 'ayt_180', label: 'AYT 180 dk', shortLabel: 'AYT Süresi', minutes: 180 },
  { id: 'custom', label: 'Özel', shortLabel: 'Özel', minutes: 30 },
];

const TRACK_OPTIONS: Array<{ id: ScoreTrack; label: string; fullName: string }> = [
  { id: 'TYT', label: 'TYT', fullName: 'TYT · Temel Yeterlilik' },
  { id: 'SAY', label: 'SAY', fullName: 'SAY · Sayısal' },
  { id: 'EA', label: 'EA', fullName: 'EA · Eşit Ağırlık' },
  { id: 'SOZ', label: 'SÖZ', fullName: 'SÖZ · Sözel' },
  { id: 'DIL', label: 'DİL', fullName: 'DİL · Yabancı Dil (YDT)' },
];

interface NetFieldSpec {
  key: keyof YksNetInputs;
  label: string;
  hint?: string;
}

const TYT_NET_FIELDS: NetFieldSpec[] = [
  { key: 'tytTurkce', label: 'Türkçe' },
  { key: 'tytSosyal', label: 'Sosyal Bilimler', hint: 'Tar + Coğ + Fel + Din' },
  { key: 'tytMat', label: 'Temel Matematik', hint: 'Mat + Geo' },
  { key: 'tytFen', label: 'Fen Bilimleri', hint: 'Fiz + Kim + Biyo' },
];

const TRACK_EXTRA_FIELDS: Record<Exclude<ScoreTrack, 'TYT'>, { title: string; subtitle: string; fields: NetFieldSpec[] }> = {
  SAY: {
    title: 'AYT Sayısal (80 Soru)',
    subtitle: '%60 ağırlık',
    fields: [
      { key: 'aytMat', label: 'AYT Matematik', hint: 'Mat + Geo' },
      { key: 'aytFiz', label: 'AYT Fizik' },
      { key: 'aytKim', label: 'AYT Kimya' },
      { key: 'aytBio', label: 'AYT Biyoloji' },
    ],
  },
  EA: {
    title: 'AYT Eşit Ağırlık (80 Soru)',
    subtitle: '%60 ağırlık',
    fields: [
      { key: 'aytMat', label: 'AYT Matematik', hint: 'Mat + Geo' },
      { key: 'aytEdb', label: 'Türk Dili ve Edebiyatı' },
      { key: 'aytTar1', label: 'Tarih-1' },
      { key: 'aytCog1', label: 'Coğrafya-1' },
    ],
  },
  SOZ: {
    title: 'AYT Sözel (80 Soru)',
    subtitle: '%60 ağırlık',
    fields: [
      { key: 'aytEdb', label: 'Türk Dili ve Edebiyatı' },
      { key: 'aytTar1', label: 'Tarih-1' },
      { key: 'aytCog1', label: 'Coğrafya-1' },
      { key: 'aytTar2', label: 'Tarih-2' },
      { key: 'aytCog2', label: 'Coğrafya-2' },
      { key: 'aytFel', label: 'Felsefe Grubu' },
      { key: 'aytDin', label: 'Din Kültürü / Ek Fel.' },
    ],
  },
  DIL: {
    title: 'YDT Yabancı Dil (80 Soru)',
    subtitle: '%60 ağırlık',
    fields: [{ key: 'ydt', label: 'YDT Neti' }],
  },
};

const SCORE_FMT = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});

const NET_FMT = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const RANK_FMT = new Intl.NumberFormat('tr-TR');

export function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSessionDuration(actualSec: number): string {
  const safe = Math.max(0, Math.round(actualSec));
  if (safe < 60) return `${safe} sn`;
  const mins = Math.round(safe / 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} sa ${m} dk` : `${h} sa`;
  }
  return `${mins} dk`;
}

function parseLocaleNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function presetLabelOf(preset: FocusPreset): string {
  return FOCUS_PRESETS.find((p) => p.id === preset)?.shortLabel ?? 'Odak';
}

export function YksToolsScreen({ initialTab }: YksToolsScreenProps) {
  const settings = useSettings();
  const [tab, setTab] = useState<YksToolsTab | null>(initialTab ?? null);
  const [focusDismissed, setFocusDismissed] = useState<boolean>(false);

  useEffect(() => {
    setTab(initialTab ?? null);
  }, [initialTab]);

  const handleOpenTab = (next: YksToolsTab) => {
    setTab(next);
    navigate(`#/tools?tab=${next}`);
  };

  // Live DB queries
  const recentFocusSessions = useLiveQuery(() => FocusSessions.listRecent(8), [], []) ?? [];
  const todayFocusMin = useLiveQuery(() => FocusSessions.todayMinutes(), [], 0) ?? 0;
  const storedChecklist = useLiveQuery(() => loadChecklistState(), [], null);

  // ===== TAB 1: Focus Timer State =====
  const [preset, setPreset] = useState<FocusPreset>('pomodoro_25');
  const [customMinutes, setCustomMinutes] = useState<number>(30);
  const [subjectId, setSubjectId] = useState<string>('');
  const [sessionLabel, setSessionLabel] = useState<string>('');
  const [running, setRunning] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [completedNaturally, setCompletedNaturally] = useState<boolean>(false);
  const [savingSession, setSavingSession] = useState<boolean>(false);
  const [showCelebration, setShowCelebration] = useState<boolean>(false);
  const celebrateTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (celebrateTimerRef.current != null) window.clearTimeout(celebrateTimerRef.current);
    };
  }, []);

  const accumulatedSecRef = useRef<number>(0);
  const startedAtMsRef = useRef<number | null>(null);
  const autoSavedRunRef = useRef<boolean>(false);

  // Offline Ambient Audio engine
  const audioRef = useRef<AmbientAudioEngine | null>(null);
  const [ambientMode, setAmbientMode] = useState<AmbientMode>('off');
  const [ambientVolume, setAmbientVolume] = useState<number>(0.35);

  useEffect(() => {
    const engine = createAmbientAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  const plannedMin = useMemo(() => {
    if (preset === 'custom') {
      return Math.max(1, Math.min(300, Math.round(customMinutes || 1)));
    }
    return FOCUS_PRESETS.find((p) => p.id === preset)?.minutes ?? 25;
  }, [preset, customMinutes]);

  const plannedSec = plannedMin * 60;
  const remainingSec = Math.max(0, plannedSec - elapsedSec);
  const timerProgress = plannedSec > 0 ? Math.min(1, elapsedSec / plannedSec) : 0;

  const subjectOptions = useMemo(
    () =>
      SUBJECTS.map((s) => ({
        value: s.id,
        label: `${s.exam} · ${s.name}`,
      })),
    [],
  );

  const resolveSessionLabel = useCallback((): string => {
    const trimmed = sessionLabel.trim();
    if (trimmed) return trimmed;
    const subj = subjectId ? subjectById(subjectId) : undefined;
    if (subj) return `${presetLabelOf(preset)} · ${subj.name}`;
    return FOCUS_PRESETS.find((p) => p.id === preset)?.label ?? 'Odak Oturumu';
  }, [preset, sessionLabel, subjectId]);

  const persistFocusSession = useCallback(
    async (actualSeconds: number, completed: boolean, successMessage?: string) => {
      setSavingSession(true);
      try {
        const saved = await FocusSessions.record({
          preset,
          label: resolveSessionLabel(),
          plannedMin,
          actualSec: Math.max(1, Math.round(actualSeconds)),
          ...(subjectId ? { subjectId } : {}),
          completed,
        });
        if (saved.actualSec >= MIN_TIMED_STREAK_SEC) {
          void recordStreakActivity('focus', { durationSec: saved.actualSec });
        }
        playSound('celebrate');
        triggerHaptic('success');
        setShowCelebration(true);
        if (celebrateTimerRef.current != null) window.clearTimeout(celebrateTimerRef.current);
        celebrateTimerRef.current = window.setTimeout(() => setShowCelebration(false), 1400);
        toast(
          successMessage ??
            `${formatSessionDuration(saved.actualSec)} odak oturumu kaydedildi.`,
          'success',
        );
      } finally {
        setSavingSession(false);
      }
    },
    [plannedMin, preset, resolveSessionLabel, subjectId],
  );

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const start = startedAtMsRef.current;
      if (start == null) return;
      const nextElapsed = Math.min(
        plannedSec,
        accumulatedSecRef.current + Math.floor((Date.now() - start) / 1000),
      );
      setElapsedSec(nextElapsed);

      if (nextElapsed >= plannedSec) {
        accumulatedSecRef.current = plannedSec;
        startedAtMsRef.current = null;
        setRunning(false);
        setCompletedNaturally(true);
        if (!autoSavedRunRef.current) {
          autoSavedRunRef.current = true;
          audioRef.current?.playCompletionChime();
          void persistFocusSession(
            plannedSec,
            true,
            `Tebrikler! ${plannedMin} dk odak oturumu tamamlandı ve kaydedildi.`,
          );
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [running, plannedSec, plannedMin, persistFocusSession]);

  const resetTimerState = useCallback(() => {
    setRunning(false);
    setFocusDismissed(false);
    accumulatedSecRef.current = 0;
    startedAtMsRef.current = null;
    autoSavedRunRef.current = false;
    setElapsedSec(0);
    setCompletedNaturally(false);
  }, []);

  const handleSelectPreset = (nextPreset: FocusPreset) => {
    setPreset(nextPreset);
    resetTimerState();
  };

  const handleToggleTimer = () => {
    playSound('pop');
    triggerHaptic('light');
    if (running) {
      if (startedAtMsRef.current != null) {
        const delta = Math.floor((Date.now() - startedAtMsRef.current) / 1000);
        accumulatedSecRef.current = Math.min(plannedSec, accumulatedSecRef.current + delta);
        startedAtMsRef.current = null;
        setElapsedSec(accumulatedSecRef.current);
      }
      setRunning(false);
      setFocusDismissed(false);
      return;
    }

    if (remainingSec === 0) {
      accumulatedSecRef.current = 0;
      setElapsedSec(0);
      setCompletedNaturally(false);
      autoSavedRunRef.current = false;
    }
    startedAtMsRef.current = Date.now();
    setFocusDismissed(false);
    setRunning(true);
  };

  const handleFinishAndSave = async () => {
    let currentElapsed = accumulatedSecRef.current;
    if (running && startedAtMsRef.current != null) {
      currentElapsed = Math.min(
        plannedSec,
        accumulatedSecRef.current + Math.floor((Date.now() - startedAtMsRef.current) / 1000),
      );
    }
    if (completedNaturally && autoSavedRunRef.current) {
      resetTimerState();
      toast('Oturum zaten kaydedildi, kronometre yeni tur için sıfırlandı.', 'info');
      return;
    }

    const actualToSave = currentElapsed > 0 ? currentElapsed : plannedSec;
    const isComplete = currentElapsed === 0 || currentElapsed >= plannedSec;
    resetTimerState();
    await persistFocusSession(actualToSave, isComplete);
  };

  const handleSelectAmbient = async (nextMode: AmbientMode) => {
    const engine = audioRef.current;
    if (!engine) return;
    if (nextMode === 'off') {
      engine.stop();
      setAmbientMode('off');
      return;
    }
    if (!engine.isSupported()) {
      toast('Bu tarayıcıda çevrimdışı WebAudio ortam sesi desteklenmiyor.', 'info');
      setAmbientMode('off');
      return;
    }
    const ok = await engine.setMode(nextMode);
    setAmbientMode(ok ? nextMode : 'off');
  };

  const handleAmbientVolume = (val: number) => {
    setAmbientVolume(val);
    audioRef.current?.setVolume(val);
  };

  // ===== TAB 2: YKS Score & Rank Calculator State =====
  const [track, setTrack] = useState<ScoreTrack>('SAY');
  const [nets, setNets] = useState<YksNetInputs>({ ...EMPTY_YKS_NETS });
  const [netDrafts, setNetDrafts] = useState<Partial<Record<keyof YksNetInputs, string>>>({});
  const [diplomaInput, setDiplomaInput] = useState<string>('85');
  const [kirikObp, setKirikObp] = useState<boolean>(false);
  const [importedSource, setImportedSource] = useState<string | null>(null);
  const [importingDeneme, setImportingDeneme] = useState<boolean>(false);

  const diplomaRaw = parseLocaleNumber(diplomaInput);
  const diplomaValue = diplomaRaw ?? 85;
  const obpPreview = useMemo(
    () => computeObpContribution(diplomaValue, kirikObp),
    [diplomaValue, kirikObp],
  );
  const scores = useMemo(
    () => calculateYksScores(nets, diplomaValue, kirikObp),
    [nets, diplomaValue, kirikObp],
  );
  const activeResult = scores[track];

  const tytTotalNet = useMemo(
    () => Math.round((nets.tytTurkce + nets.tytSosyal + nets.tytMat + nets.tytFen) * 100) / 100,
    [nets.tytTurkce, nets.tytSosyal, nets.tytMat, nets.tytFen],
  );

  const activeFieldTotalNet = useMemo(() => {
    if (track === 'TYT') return tytTotalNet;
    const fields = TRACK_EXTRA_FIELDS[track].fields;
    const sum = fields.reduce((acc, f) => acc + nets[f.key], 0);
    return Math.round(sum * 100) / 100;
  }, [nets, track, tytTotalNet]);

  const handleNetInputChange = (key: keyof YksNetInputs, raw: string) => {
    setNetDrafts((prev) => ({ ...prev, [key]: raw }));
    setImportedSource(null);
    const parsed = parseLocaleNumber(raw);
    if (parsed === null) {
      setNets((prev) => ({ ...prev, [key]: 0 }));
      return;
    }
    setNets((prev) => ({ ...prev, [key]: clampNet(key, parsed) }));
  };

  const handleNetInputBlur = (key: keyof YksNetInputs) => {
    setNetDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleFillFromDeneme = async () => {
    setImportingDeneme(true);
    try {
      const all = await Denemeler.list();
      const imported = netsFromDenemeler(all);
      const keys = Object.keys(imported);
      if (keys.length === 0) {
        toast('Henüz net girilmiş deneme bulunamadı. Kasa › Denemeler üzerinden ekleyebilirsin.', 'info');
        return;
      }
      const nextNets: YksNetInputs = { ...EMPTY_YKS_NETS, ...imported };
      setNets(nextNets);
      setNetDrafts({});

      const latestByExam = pickLatestDenemelerByExam(all);
      const sourceNames = [latestByExam.TYT?.name, latestByExam.AYT?.name, latestByExam.YDT?.name]
        .filter((name): name is string => Boolean(name))
        .join(' · ');
      setImportedSource(sourceNames || 'Son Deneme');
      toast('Son deneme netlerin hesaplayıcıya aktarıldı.', 'success');
    } finally {
      setImportingDeneme(false);
    }
  };

  const handleResetCalculator = () => {
    setNets({ ...EMPTY_YKS_NETS });
    setNetDrafts({});
    setImportedSource(null);
  };

  // ===== TAB 3: Exam Checklist State =====
  const [checklist, setChecklist] = useState<ChecklistState>({});
  const checklistRef = useRef<ChecklistState>({});
  const checklistWritesInFlightRef = useRef<number>(0);

  useEffect(() => {
    if (storedChecklist !== null && checklistWritesInFlightRef.current === 0) {
      checklistRef.current = storedChecklist;
      setChecklist(storedChecklist);
    }
  }, [storedChecklist]);

  const checklistProgress = useMemo(() => computeChecklistProgress(checklist), [checklist]);

  const handleToggleChecklist = async (id: string) => {
    const next = toggleChecklistItem(checklistRef.current, id);
    if (next[id]) {
      playSound('tap');
      triggerHaptic('light');
    }
    checklistRef.current = next;
    setChecklist(next);
    checklistWritesInFlightRef.current += 1;
    try {
      await saveChecklistState(next);
    } finally {
      checklistWritesInFlightRef.current = Math.max(0, checklistWritesInFlightRef.current - 1);
    }
  };

  const handleResetChecklist = async () => {
    checklistRef.current = {};
    setChecklist({});
    checklistWritesInFlightRef.current += 1;
    try {
      await resetChecklistState();
    } finally {
      checklistWritesInFlightRef.current = Math.max(0, checklistWritesInFlightRef.current - 1);
    }
    toast('Sınav kontrol listesi sıfırlandı.', 'info');
  };

  // Shared header countdown badge
  const daysLeft = useMemo(() => daysUntil(settings.examDate), [settings.examDate]);
  const dailyGoalMin = settings.dailyStudyMinutes ?? 90;
  const focusGoalPct = dailyGoalMin > 0 ? Math.min(100, Math.round((todayFocusMin / dailyGoalMin) * 100)) : 0;

  // SVG ring geometry
  const ringRadius = 104;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const visualProgress = running && timerProgress === 0 ? 0.012 : timerProgress;
  const ringDashOffset = ringCircumference * (1 - visualProgress);

  const selectedSubject = subjectId ? subjectById(subjectId) : undefined;
  const activeTrackMeta = TRACK_OPTIONS.find((t) => t.id === track) ?? TRACK_OPTIONS[0];
  const otherEligibleTracks = TRACK_OPTIONS.filter(
    (t) => t.id !== track && scores[t.id].eligible,
  );

  const showTimerFocus = tab === 'timer' && running && !focusDismissed;

  if (showTimerFocus) {
    return (
      <div className="qm-focus-layer qm-timer-focus-layer" data-testid="timer-focus-layer">
        <div className="qm-timer-focus-top">
          <FocusExit onExit={() => setFocusDismissed(true)} label="Odak modundan çık" />
          <div className="qm-timer-hero-tags">
            <Badge tone="primary">
              <Icon name="clock" size={12} />
              <span>{presetLabelOf(preset)} · {plannedMin} dk</span>
            </Badge>
            {selectedSubject && <Badge tone="neutral">{selectedSubject.short}</Badge>}
          </div>
        </div>

        <div className="qm-timer-focus-content" data-testid="tools-timer-panel">
          <div className="qm-timer-ring-wrap qm-timer-focus-ring">
            <svg
              className="qm-timer-ring-svg"
              viewBox="0 0 240 240"
              role="img"
              aria-label={`Kalan süre ${formatCountdown(remainingSec)}`}
            >
              <circle className="qm-timer-ring-track" cx="120" cy="120" r={ringRadius} />
              <circle
                className={`qm-timer-ring-progress ${completedNaturally ? 'done' : ''}`}
                cx="120"
                cy="120"
                r={ringRadius}
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
              />
            </svg>
            <div className="qm-timer-ring-center">
              <div className="qm-timer-clock tabular" data-testid="timer-display">
                {formatCountdown(remainingSec)}
              </div>
              <div className="qm-timer-clock-sub tabular">
                {formatCountdown(elapsedSec)}
              </div>
            </div>
          </div>

          <div className="qm-timer-controls">
            <Button
              variant="secondary"
              size="lg"
              icon="pause"
              onClick={handleToggleTimer}
              data-testid="timer-toggle-btn"
            >
              Duraklat
            </Button>
            <Button
              variant="primary"
              size="lg"
              icon="check-circle"
              loading={savingSession}
              onClick={() => void handleFinishAndSave()}
              data-testid="timer-save-btn"
            >
              Bitir
            </Button>
            <Button
              variant="ghost"
              size="md"
              icon="refresh"
              onClick={resetTimerState}
              data-testid="timer-reset-btn"
            >
              Sıfırla
            </Button>
          </div>

          <div className="qm-ambient-pills" role="group" aria-label="Ortam sesi">
            {AMBIENT_MODES.map((m) => (
              <Chip
                key={m.id}
                selected={ambientMode === m.id}
                onClick={() => void handleSelectAmbient(m.id)}
                title={m.description}
                data-testid={`ambient-btn-${m.id}`}
              >
                {m.label}
              </Chip>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (tab === null) {
    return (
      <div className="qm-page qm-tools-page" data-testid="yks-tools-screen">
        <PageHeader
          title="YKS Araçları"
          info="Odak sayacı, puan hesaplayıcı ve sınav kontrol listesi."
          back="#/hub"
          actions={
            daysLeft > 0 ? (
              <Badge className="qm-tools-exam-badge">
                <Icon name="calendar" size={13} />
                <span className="tabular">{daysLeft} gün</span>
              </Badge>
            ) : undefined
          }
        />

        <TileGrid columns={2}>
          <NavTile
            icon="timer"
            label="Odak Sayacı"
            tone="violet"
            badge={todayFocusMin > 0 ? `${todayFocusMin}dk` : undefined}
            info="Pomodoro, TYT/AYT süresi, tam ekran odak modu ve çevrimdışı ortam sesleri."
            onClick={() => handleOpenTab('timer')}
            data-testid="tools-tile-timer"
          />
          <NavTile
            icon="calculator"
            label="Puan Hesapla"
            tone="indigo"
            info="TYT, AYT ve YDT netlerinle tahmini yerleştirme puanı ve sıralama bandı."
            onClick={() => handleOpenTab('calculator')}
            data-testid="tools-tile-calculator"
          />
          <NavTile
            icon="check-circle"
            label="Sınav Kontrolü"
            tone="teal"
            badge={`${checklistProgress.done}/${checklistProgress.total}`}
            info="Sınav haftası ve sınav sabahı için kritik hazırlık kontrol listesi."
            onClick={() => handleOpenTab('checklist')}
            data-testid="tools-tile-checklist"
          />
        </TileGrid>
      </div>
    );
  }

  return (
    <div className="qm-page qm-tools-page" data-testid="yks-tools-screen">
      <ConfettiBurst active={showCelebration} />
      {tab === 'timer' && (
        <PageHeader
          title="Odak Sayacı"
          info="Süreyi seçip başlat. Çalışırken tam ekran odak moduna geçer."
          back="#/tools"
          actions={
            running ? (
              <Button variant="secondary" size="sm" icon="zoom-in" onClick={() => setFocusDismissed(false)}>
                Tam Ekran
              </Button>
            ) : undefined
          }
        />
      )}
      {tab === 'calculator' && (
        <PageHeader
          title="Puan Hesapla"
          info={YKS_SCORE_DISCLAIMER}
          back="#/tools"
        />
      )}
      {tab === 'checklist' && (
        <PageHeader
          title="Sınav Kontrolü"
          info={
            settings.examDate
              ? `Hedef sınav: ${formatTrDate(settings.examDate, 'long')}. İşaretler cihazında çevrimdışı saklanır.`
              : 'İşaretler cihazında çevrimdışı saklanır.'
          }
          back="#/tools"
        />
      )}

      {/* ==================== TAB 1: ODAK KRONOMETRESİ ==================== */}
      {tab === 'timer' && (
        <div className="qm-tools-grid" data-testid="tools-timer-panel">
          <div className="qm-tools-col">
            <div className="qm-timer-presets" role="group" aria-label="Odak süresi şablonları">
              {FOCUS_PRESETS.map((p) => (
                <Chip
                  key={p.id}
                  selected={preset === p.id}
                  onClick={() => handleSelectPreset(p.id)}
                  data-testid={`preset-chip-${p.id}`}
                >
                  {p.label}
                </Chip>
              ))}
            </div>

            {preset === 'custom' && (
              <div className="qm-timer-custom-bar">
                <div className="qm-timer-custom-field">
                  <TextField
                    type="number"
                    label="Dakika"
                    min={1}
                    max={300}
                    step={1}
                    inputMode="numeric"
                    value={String(customMinutes)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCustomMinutes(Number.isFinite(val) ? Math.max(1, Math.min(300, val)) : 1);
                      resetTimerState();
                    }}
                    data-testid="timer-custom-minutes"
                  />
                </div>
                <div className="qm-timer-custom-quick">
                  {[15, 45, 90, 120].map((m) => (
                    <Chip
                      key={m}
                      selected={customMinutes === m}
                      onClick={() => {
                        setCustomMinutes(m);
                        resetTimerState();
                      }}
                    >
                      {m} dk
                    </Chip>
                  ))}
                </div>
              </div>
            )}

            <Card glass className="qm-timer-hero">
              <div className="qm-timer-hero-top">
                <div className="qm-timer-hero-tags">
                  <Badge tone="primary">
                    <Icon name="clock" size={12} />
                    <span>{presetLabelOf(preset)} · {plannedMin} dk</span>
                  </Badge>
                  {selectedSubject && (
                    <Badge tone="neutral">{selectedSubject.short}</Badge>
                  )}
                </div>

                <span
                  className={`qm-timer-status-pill ${
                    running ? 'running' : completedNaturally ? 'done' : ''
                  }`}
                >
                  <span className="qm-timer-status-dot" aria-hidden="true" />
                  <span>
                    {running
                      ? 'Aktif'
                      : completedNaturally
                        ? 'Bitti'
                        : elapsedSec > 0
                          ? 'Duraklatıldı'
                          : 'Hazır'}
                  </span>
                </span>
              </div>

              <div className="qm-timer-ring-wrap">
                <svg
                  className="qm-timer-ring-svg"
                  viewBox="0 0 240 240"
                  role="img"
                  aria-label={`Kalan süre ${formatCountdown(remainingSec)}`}
                >
                  <circle
                    className="qm-timer-ring-track"
                    cx="120"
                    cy="120"
                    r={ringRadius}
                  />
                  <circle
                    className={`qm-timer-ring-progress ${completedNaturally ? 'done' : ''}`}
                    cx="120"
                    cy="120"
                    r={ringRadius}
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                  />
                </svg>
                <div className="qm-timer-ring-center">
                  <div className="qm-timer-clock tabular" data-testid="timer-display">
                    {formatCountdown(remainingSec)}
                  </div>
                  <div className="qm-timer-clock-sub tabular">
                    {elapsedSec > 0
                      ? formatCountdown(elapsedSec)
                      : `${plannedMin} dk`}
                  </div>
                </div>
              </div>

              <div className="qm-timer-controls">
                <Button
                  variant="primary"
                  size="lg"
                  icon={running ? 'pause' : 'play'}
                  onClick={handleToggleTimer}
                  data-testid="timer-toggle-btn"
                >
                  {running ? 'Duraklat' : elapsedSec > 0 && remainingSec > 0 ? 'Devam Et' : 'Başlat'}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  icon="refresh"
                  onClick={resetTimerState}
                  disabled={elapsedSec === 0 && !running}
                  data-testid="timer-reset-btn"
                >
                  Sıfırla
                </Button>
              </div>

              <div className="qm-timer-save-row">
                <Button
                  variant="glass"
                  size="md"
                  icon="check-circle"
                  loading={savingSession}
                  onClick={() => void handleFinishAndSave()}
                  data-testid="timer-save-btn"
                >
                  Kaydet
                </Button>
              </div>

              <div className="qm-ambient-bar">
                <div className="qm-ambient-head">
                  <span className="qm-ambient-label">
                    <Icon name="volume" size={14} />
                    <span>Ortam Sesi</span>
                  </span>
                  <div className="qm-ambient-pills" role="group" aria-label="Ortam sesi seçimi">
                    {AMBIENT_MODES.map((m) => (
                      <Chip
                        key={m.id}
                        selected={ambientMode === m.id}
                        onClick={() => void handleSelectAmbient(m.id)}
                        title={m.description}
                        data-testid={`ambient-btn-${m.id}`}
                      >
                        {m.label}
                      </Chip>
                    ))}
                  </div>
                </div>

                {ambientMode !== 'off' && (
                  <div className="qm-ambient-vol">
                    <span>Ses</span>
                    <input
                      type="range"
                      className="qm-ambient-slider"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={ambientVolume}
                      aria-label="Ortam sesi düzeyi"
                      onChange={(e) => handleAmbientVolume(Number(e.target.value))}
                    />
                    <span className="tabular">{Math.round(ambientVolume * 100)}%</span>
                  </div>
                )}
              </div>
            </Card>
          </div>

          <div className="qm-tools-col">
            <Card>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                <h2 className="qm-tools-section-title">Oturum</h2>
                <Select
                  label="Ders"
                  placeholder="İsteğe bağlı"
                  options={subjectOptions}
                  value={subjectId}
                  onChange={setSubjectId}
                />
                <TextField
                  label="Etiket"
                  placeholder="İsteğe bağlı"
                  maxLength={80}
                  value={sessionLabel}
                  onChange={(e) => setSessionLabel(e.target.value)}
                  data-testid="timer-label-input"
                />
              </div>
            </Card>

            <Card>
              <div className="qm-focus-progress-head">
                <div>
                  <h2 className="qm-tools-section-title">Bugün</h2>
                  <div className="qm-focus-progress-val tabular">
                    {todayFocusMin} / {dailyGoalMin} dk
                  </div>
                </div>
                <Badge tone={todayFocusMin >= dailyGoalMin ? 'success' : 'primary'}>
                  <span className="tabular">%{focusGoalPct}</span>
                </Badge>
              </div>
              <ProgressBar
                value={todayFocusMin}
                max={dailyGoalMin}
                ariaLabel="Bugünkü odak süresi ilerlemesi"
              />
            </Card>

            <Card>
              <div className="qm-net-card-head" style={{ marginBottom: 0 }}>
                <h2 className="qm-tools-section-title">Son Oturumlar</h2>
                <Badge tone="neutral">{recentFocusSessions.length}</Badge>
              </div>

              {recentFocusSessions.length === 0 ? (
                <p className="qm-focus-progress-cap" style={{ marginTop: 'var(--space-3)' }}>
                  Kayıt yok.
                </p>
              ) : (
                <div className="qm-focus-list qm-stagger">
                  {recentFocusSessions.map((sess: FocusSessionRecord) => {
                    const subj = sess.subjectId ? subjectById(sess.subjectId) : undefined;
                    return (
                      <div
                        key={sess.id}
                        className="qm-focus-row"
                        data-testid="focus-session-row"
                      >
                        <div className="qm-focus-row-main">
                          <span className="qm-focus-row-title">{sess.label}</span>
                          <div className="qm-focus-row-meta">
                            <span>{presetLabelOf(sess.preset)}</span>
                            {subj && <span>· {subj.short}</span>}
                            <span>· {formatRelativeDays(sess.completedAt)}</span>
                          </div>
                        </div>
                        <div className="qm-focus-row-right">
                          <span className="qm-focus-row-dur tabular">
                            {formatSessionDuration(sess.actualSec)}
                          </span>
                          <Badge tone={sess.completed ? 'success' : 'neutral'}>
                            {sess.completed ? 'Tamam' : 'Kısmi'}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: PUAN & SIRALAMA ==================== */}
      {tab === 'calculator' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }} data-testid="tools-calculator-panel">
          <div className="qm-calc-toolbar">
            <div className="qm-track-bar" role="radiogroup" aria-label="YKS puan türü">
              {TRACK_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={track === opt.id}
                  className={`qm-track-btn qm-press ${track === opt.id ? 'active' : ''}`}
                  onClick={() => setTrack(opt.id)}
                  data-testid={`track-btn-${opt.id}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="qm-calc-actions">
              <Button
                variant="glass"
                size="md"
                icon="sparkles"
                loading={importingDeneme}
                onClick={() => void handleFillFromDeneme()}
                data-testid="fill-from-deneme-btn"
              >
                Denemeden Al
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon="refresh"
                onClick={handleResetCalculator}
                data-testid="calc-reset-btn"
              >
                Temizle
              </Button>
            </div>
          </div>

          {importedSource && (
            <div>
              <span className="qm-imported-banner" data-testid="imported-deneme-banner">
                <Icon name="check-circle" size={14} />
                <span>{importedSource}</span>
              </span>
            </div>
          )}

          <div className="qm-calc-layout">
            <div className="qm-calc-inputs-col">
              {/* OBP Card */}
              <Card>
                <div className="qm-obp-card-grid">
                  <div className="qm-tools-title-inline">
                    <h2 className="qm-tools-section-title">Diploma &amp; OBP</h2>
                    <InfoTip text="ÖSYM kuralı gereği 50 altı diploma notu 50 kabul edilir. Kırık OBP geçen yıl yerleşenler için katsayıyı yarıya (×0,3) düşürür." />
                  </div>

                  <div className="qm-obp-top-row">
                    <TextField
                      type="number"
                      label="Diploma Notu"
                      min={50}
                      max={100}
                      step={0.5}
                      inputMode="decimal"
                      value={diplomaInput}
                      onChange={(e) => setDiplomaInput(e.target.value)}
                      onBlur={() => {
                        const clamped = Math.min(100, Math.max(50, diplomaValue));
                        setDiplomaInput(String(clamped));
                      }}
                      data-testid="diploma-input"
                    />
                    <div className="qm-obp-preview">
                      <span className="qm-obp-preview-label">OBP</span>
                      <span className={`qm-obp-preview-val tabular ${kirikObp ? 'kirik' : ''}`}>
                        +{SCORE_FMT.format(obpPreview)}
                      </span>
                    </div>
                  </div>

                  <Switch
                    label="Kırık OBP (×0,3)"
                    checked={kirikObp}
                    onChange={setKirikObp}
                  />
                </div>
              </Card>

              {/* TYT Nets Card */}
              <Card>
                <div className="qm-net-card-head">
                  <div className="qm-tools-title-inline">
                    <h2 className="qm-tools-section-title">TYT Netleri</h2>
                    <InfoTip text={track === 'TYT' ? 'TYT puanına %100 ağırlık.' : `${activeTrackMeta.label} puanına %40 katkı.`} />
                  </div>
                  <Badge tone="primary">
                    <span className="tabular">{NET_FMT.format(tytTotalNet)} / 120</span>
                  </Badge>
                </div>

                <div className="qm-net-grid">
                  {TYT_NET_FIELDS.map((field) => {
                    const max = YKS_MAX_QUESTIONS[field.key];
                    const currentVal = nets[field.key];
                    const draft = netDrafts[field.key];
                    const fillPct = Math.max(0, Math.min(100, (currentVal / max) * 100));
                    return (
                      <div key={field.key} className="qm-net-field">
                        <div className="qm-net-field-head">
                          <label htmlFor={`net-${field.key}`} className="qm-net-field-label">
                            {field.label}
                          </label>
                          <span className="qm-net-field-max tabular">/{max}</span>
                        </div>
                        <input
                          id={`net-${field.key}`}
                          type="number"
                          className="qm-input qm-tools-net-input tabular"
                          min={-max / 4}
                          max={max}
                          step={0.25}
                          inputMode="decimal"
                          value={draft !== undefined ? draft : String(currentVal)}
                          onChange={(e) => handleNetInputChange(field.key, e.target.value)}
                          onBlur={() => handleNetInputBlur(field.key)}
                          data-testid={`net-input-${field.key}`}
                        />
                        <div className="qm-net-bar" aria-hidden="true">
                          <div className="qm-net-bar-fill" style={{ width: `${fillPct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>

              {/* AYT / YDT Nets Card */}
              {track !== 'TYT' && (
                <Card>
                  <div className="qm-net-card-head">
                    <div className="qm-tools-title-inline">
                      <h2 className="qm-tools-section-title">{activeTrackMeta.label} Netleri</h2>
                      <InfoTip text={`${TRACK_EXTRA_FIELDS[track].title} · ${TRACK_EXTRA_FIELDS[track].subtitle}`} />
                    </div>
                    <Badge tone="primary">
                      <span className="tabular">{NET_FMT.format(activeFieldTotalNet)} / 80</span>
                    </Badge>
                  </div>

                  <div className="qm-net-grid">
                    {TRACK_EXTRA_FIELDS[track].fields.map((field) => {
                      const max = YKS_MAX_QUESTIONS[field.key];
                      const currentVal = nets[field.key];
                      const draft = netDrafts[field.key];
                      const fillPct = Math.max(0, Math.min(100, (currentVal / max) * 100));
                      return (
                        <div key={field.key} className="qm-net-field">
                          <div className="qm-net-field-head">
                            <label htmlFor={`net-${field.key}`} className="qm-net-field-label">
                              {field.label}
                            </label>
                            <span className="qm-net-field-max tabular">/{max}</span>
                          </div>
                          <input
                            id={`net-${field.key}`}
                            type="number"
                            className="qm-input qm-tools-net-input tabular"
                            min={-max / 4}
                            max={max}
                            step={0.25}
                            inputMode="decimal"
                            value={draft !== undefined ? draft : String(currentVal)}
                            onChange={(e) => handleNetInputChange(field.key, e.target.value)}
                            onBlur={() => handleNetInputBlur(field.key)}
                            data-testid={`net-input-${field.key}`}
                          />
                          <div className="qm-net-bar" aria-hidden="true">
                            <div className="qm-net-bar-fill" style={{ width: `${fillPct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}
            </div>

            {/* Live Result Card */}
            <div className="qm-calc-result-col">
              <Card glass className="qm-score-result-card" data-testid="score-result-card">
                <div className="qm-score-hero-top">
                  <span className="qm-score-track-name">{activeTrackMeta.label}</span>
                  <Badge className={kirikObp ? 'qm-obp-chip-kirik' : ''} tone={kirikObp ? 'warning' : 'primary'}>
                    {kirikObp ? 'Kırık OBP' : 'Normal OBP'}
                  </Badge>
                </div>

                {activeResult.eligible ? (
                  <>
                    <div className="qm-score-primary-block">
                      <span className="qm-score-label">Yerleştirme</span>
                      <div className="qm-score-big tabular" data-testid="yerlestirme-puan-value">
                        {SCORE_FMT.format(activeResult.yerlestirmePuan)}
                        <span className="qm-score-big-denom">/ 560</span>
                      </div>
                    </div>

                    <div className="qm-rank-band-box">
                      <span className="qm-rank-band-label">Tahmini Sıralama</span>
                      <span className="qm-rank-band-value tabular" data-testid="rank-band-value">
                        {RANK_FMT.format(activeResult.estimatedRankLow)} –{' '}
                        {RANK_FMT.format(activeResult.estimatedRankHigh)}
                      </span>
                    </div>

                    <div className="qm-score-stats-grid">
                      <div className="qm-score-stat">
                        <span className="qm-score-stat-label">Ham</span>
                        <span className="qm-score-stat-val tabular" data-testid="ham-puan-value">
                          {SCORE_FMT.format(activeResult.hamPuan)}
                        </span>
                      </div>
                      <div className="qm-score-stat">
                        <span className="qm-score-stat-label">OBP</span>
                        <span className="qm-score-stat-val tabular" data-testid="obp-katki-value">
                          +{SCORE_FMT.format(activeResult.obpKatki)}
                        </span>
                      </div>
                      <div className="qm-score-stat">
                        <span className="qm-score-stat-label">Net</span>
                        <span className="qm-score-stat-val tabular">
                          {NET_FMT.format(activeFieldTotalNet)}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="qm-score-ineligible" data-testid="score-ineligible-notice">
                    <Icon name="alert" size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{activeResult.ineligibleReason}</span>
                  </div>
                )}

                {otherEligibleTracks.length > 0 && (
                  <div className="qm-score-other-tracks">
                    <span className="qm-score-label">Diğer Puanlar</span>
                    <div className="qm-score-other-grid">
                      {otherEligibleTracks.map((opt) => {
                        const r = scores[opt.id];
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className="qm-score-mini-track qm-press"
                            onClick={() => setTrack(opt.id)}
                          >
                            <strong>{opt.label}</strong>
                            <span className="tabular">{SCORE_FMT.format(r.yerlestirmePuan)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="qm-score-disclaimer" data-testid="yks-score-disclaimer">
                  <Icon name="alert" size={14} />
                  <span>Tahmini hesap</span>
                  <InfoTip title="Puan Hesaplama" text={YKS_SCORE_DISCLAIMER} />
                </div>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: SINAV KONTROL LİSTESİ ==================== */}
      {tab === 'checklist' && (
        <div className="qm-checklist-wrap" data-testid="tools-checklist-panel">
          <Card glass className="qm-checklist-hero">
            <div className="qm-checklist-hero-head">
              <div className="qm-checklist-hero-stats">
                <Badge tone={checklistProgress.done === checklistProgress.total ? 'success' : 'primary'}>
                  <span className="tabular">
                    {checklistProgress.done} / {checklistProgress.total} tamamlandı
                  </span>
                </Badge>
                <Badge className="qm-tools-critical-badge">
                  <Icon name="alert" size={12} />
                  <span className="tabular">
                    Kritik: {checklistProgress.criticalDone}/{checklistProgress.criticalTotal}
                  </span>
                </Badge>
              </div>
            </div>

            <ProgressBar
              value={checklistProgress.done}
              max={checklistProgress.total}
              ariaLabel="Sınav kontrol listesi ilerleme çubuğu"
            />

            <div className="qm-checklist-hero-actions">
              <Button
                variant="primary"
                size="md"
                icon="file-text"
                onClick={() => navigate('#/vault/rules')}
                data-testid="checklist-pocket-pdf-cta"
              >
                Cep Özet PDF
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon="refresh"
                disabled={checklistProgress.done === 0}
                onClick={() => void handleResetChecklist()}
                data-testid="checklist-reset-btn"
              >
                Sıfırla
              </Button>
            </div>
          </Card>

          {EXAM_CHECKLIST_PHASES.map((phase) => {
            const phaseItems = YKS_EXAM_CHECKLIST.filter((i) => i.phase === phase.id);
            const phaseDone = phaseItems.filter((i) => Boolean(checklist[i.id])).length;

            return (
              <section key={phase.id} className="qm-checklist-phase">
                <div className="qm-checklist-phase-head">
                  <div className="qm-tools-title-inline">
                    <h3 className="qm-tools-section-title">{phase.label}</h3>
                    <InfoTip text={phase.subtitle} title={phase.label} />
                  </div>
                  <Badge tone={phaseDone === phaseItems.length ? 'success' : 'neutral'}>
                    <span className="tabular">
                      {phaseDone}/{phaseItems.length}
                    </span>
                  </Badge>
                </div>

                <div className="qm-checklist-items qm-stagger">
                  {phaseItems.map((item) => {
                    const checked = Boolean(checklist[item.id]);
                    return (
                      <div
                        key={item.id}
                        className={`qm-checklist-row ${checked ? 'checked' : ''}`}
                        data-testid={`checklist-item-${item.id}`}
                      >
                        <label className="qm-checklist-label-hit">
                          <input
                            type="checkbox"
                            className="qm-checklist-checkbox"
                            checked={checked}
                            onChange={() => void handleToggleChecklist(item.id)}
                          />
                          <span className="qm-checklist-title">{item.title}</span>
                        </label>
                        <div className="qm-checklist-row-end">
                          {item.critical && (
                            <Badge className="qm-tools-critical-badge">
                              <Icon name="alert" size={11} />
                              <span>Kritik</span>
                            </Badge>
                          )}
                          <InfoTip text={item.detail} title={item.title} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default YksToolsScreen;
