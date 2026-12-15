import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/db';
import { emit } from './events';
import { newId } from './ids';
import type {
  CurriculumOverride,
  CurriculumSystem,
  PersonalizationSettings,
  ProfileSettings,
  Settings,
  StreakReminderSettings,
  YksYear,
} from './types';

export const DEFAULT_PROFILE: ProfileSettings = {
  name: 'Öğrenci',
  avatar: '🎯',
};

export const DEFAULT_PERSONALIZATION: PersonalizationSettings = {
  accent: 'teal',
  motion: 'full',
  colorfulBackgrounds: true,
  textSize: 'm',
  soundEffects: true,
};

export const DEFAULT_STREAK_REMINDERS: StreakReminderSettings = {
  enabled: false,
  permissionAsked: false,
  reminderTime: '19:30',
  motivationalTone: 'calm',
  lastNotifiedDate: null,
};

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  examDate: '2027-06-19',
  dailyGoal: 20,
  desiredRetention: 0.9,
  dailyNewLimit: 40,
  blindSpotRatio: 0.12,
  blindSpotMinGapDays: 7,
  swipeUpContinues: false,
  haptics: true,
  reduceMotion: 'system',
  pressureSecondsPerQuestion: {
    TYT: 75,
    AYT: 90,
    YDT: 60,
  },
  ai: {
    activeProvider: 'offline',
    providers: {
      gemini: { apiKey: '', model: 'gemini-2.5-flash', enabled: false },
      openai: { apiKey: '', model: 'gpt-4o-mini', enabled: false },
      anthropic: { apiKey: '', model: 'claude-haiku-4-5-20251001', enabled: false },
      openrouter: {
        apiKey: '',
        model: 'google/gemini-2.5-flash',
        baseUrl: 'https://openrouter.ai/api/v1',
        enabled: false,
      },
      custom: {
        apiKey: '',
        model: 'qwen2.5vl',
        baseUrl: 'http://127.0.0.1:11434/v1',
        enabled: false,
      },
    },
    sendImages: true,
    temperature: 0.3,
    includeKeysInBackup: false,
  },
  lastBackupAt: null,
  backupReminderDays: 7,
  deviceName: 'Questmark Cihazım',
  targetTytNet: 85,
  targetAytNet: 55,
  dailyStudyMinutes: 90,
  yksYear: 2027,
  yksField: 'SAY',
  gradeLevel: '11',
  curriculumOverride: 'auto',
  streakReminders: {
    ...DEFAULT_STREAK_REMINDERS,
  },
  profile: {
    ...DEFAULT_PROFILE,
  },
  personalization: {
    ...DEFAULT_PERSONALIZATION,
  },
};

function mergeSettings(raw: Partial<Settings> | undefined): Settings {
  if (!raw) return structuredClone(DEFAULT_SETTINGS);
  const rawMotion = raw.personalization?.motion;
  const fallbackMotion =
    rawMotion ?? (raw.reduceMotion === true ? 'reduced' : DEFAULT_PERSONALIZATION.motion);

  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    pressureSecondsPerQuestion: {
      ...DEFAULT_SETTINGS.pressureSecondsPerQuestion,
      ...(raw.pressureSecondsPerQuestion ?? {}),
    },
    streakReminders: {
      ...DEFAULT_STREAK_REMINDERS,
      ...(raw.streakReminders ?? {}),
    },
    profile: {
      ...DEFAULT_PROFILE,
      ...(raw.profile ?? {}),
    },
    personalization: {
      ...DEFAULT_PERSONALIZATION,
      ...(raw.personalization ?? {}),
      motion: fallbackMotion,
      soundEffects: raw.personalization?.soundEffects ?? DEFAULT_PERSONALIZATION.soundEffects,
    },
    ai: {
      ...DEFAULT_SETTINGS.ai,
      ...(raw.ai ?? {}),
      providers: {
        gemini: { ...DEFAULT_SETTINGS.ai.providers.gemini, ...(raw.ai?.providers?.gemini ?? {}) },
        openai: { ...DEFAULT_SETTINGS.ai.providers.openai, ...(raw.ai?.providers?.openai ?? {}) },
        anthropic: {
          ...DEFAULT_SETTINGS.ai.providers.anthropic,
          ...(raw.ai?.providers?.anthropic ?? {}),
        },
        openrouter: {
          ...DEFAULT_SETTINGS.ai.providers.openrouter,
          ...(raw.ai?.providers?.openrouter ?? {}),
        },
        custom: { ...DEFAULT_SETTINGS.ai.providers.custom, ...(raw.ai?.providers?.custom ?? {}) },
      },
    },
  };
}

export async function getSettings(): Promise<Settings> {
  const entry = await db.kv.get('settings');
  return mergeSettings(entry?.value as Partial<Settings> | undefined);
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings();
  const next = mergeSettings({
    ...current,
    ...patch,
    pressureSecondsPerQuestion: patch.pressureSecondsPerQuestion
      ? { ...current.pressureSecondsPerQuestion, ...patch.pressureSecondsPerQuestion }
      : current.pressureSecondsPerQuestion,
    streakReminders: patch.streakReminders
      ? {
          ...DEFAULT_STREAK_REMINDERS,
          ...(current.streakReminders ?? {}),
          ...patch.streakReminders,
        }
      : current.streakReminders,
    profile: patch.profile
      ? {
          ...DEFAULT_PROFILE,
          ...(current.profile ?? {}),
          ...patch.profile,
        }
      : current.profile,
    personalization: patch.personalization
      ? {
          ...DEFAULT_PERSONALIZATION,
          ...(current.personalization ?? {}),
          ...patch.personalization,
        }
      : current.personalization,
    ai: patch.ai
      ? {
          ...current.ai,
          ...patch.ai,
          providers: patch.ai.providers
            ? {
                ...current.ai.providers,
                ...patch.ai.providers,
              }
            : current.ai.providers,
        }
      : current.ai,
  });
  await db.kv.put({ key: 'settings', value: next });
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('qm_theme', next.theme);
      localStorage.setItem('qm_accent', next.personalization.accent);
      localStorage.setItem('qm_motion', next.personalization.motion);
      localStorage.setItem('qm_colorful', String(next.personalization.colorfulBackgrounds));
      localStorage.setItem('qm_text_size', next.personalization.textSize);
      localStorage.setItem('qm_sound', String(next.personalization.soundEffects !== false));
      localStorage.setItem('qm_haptics', String(next.haptics !== false));
    }
  } catch {
    // ignore storage errors
  }
  const keys = Object.keys(patch) as (keyof Settings)[];
  emit('settings:changed', { keys });
  return next;
}

export function useSettings(): Settings {
  const value = useLiveQuery(async () => getSettings(), [], DEFAULT_SETTINGS);
  return value ?? DEFAULT_SETTINGS;
}

export async function getDeviceId(): Promise<string> {
  const entry = await db.kv.get('deviceId');
  if (typeof entry?.value === 'string' && entry.value.length > 0) {
    return entry.value;
  }
  const id = newId();
  await db.kv.put({ key: 'deviceId', value: id });
  return id;
}

export async function isOnboardingDone(): Promise<boolean> {
  const entry = await db.kv.get('onboardingDone');
  return entry?.value === true;
}

export async function setOnboardingDone(done: boolean): Promise<void> {
  await db.kv.put({ key: 'onboardingDone', value: done });
}

export function detectCurriculumSystem(
  yksYear?: YksYear,
  override?: CurriculumOverride,
): CurriculumSystem {
  if (override === 'maarif' || override === 'klasik') {
    return override;
  }
  return (yksYear ?? 2027) >= 2028 ? 'maarif' : 'klasik';
}

const DEFAULT_EXAM_DATES_BY_YEAR: Record<YksYear, string> = {
  2027: '2027-06-19',
  2028: '2028-06-17',
  2029: '2029-06-16',
};

export function defaultExamDateForYksYear(yksYear: YksYear): string {
  return DEFAULT_EXAM_DATES_BY_YEAR[yksYear] ?? '2027-06-19';
}

export async function isAppTourDone(): Promise<boolean> {
  const entry = await db.kv.get('appTourDone');
  return entry?.value === true;
}

export async function setAppTourDone(done: boolean): Promise<void> {
  await db.kv.put({ key: 'appTourDone', value: done });
}

export async function isCommunityBannerDismissed(): Promise<boolean> {
  const entry = await db.kv.get('communityBannerDismissed');
  return entry?.value === true;
}

export async function setCommunityBannerDismissed(dismissed: boolean): Promise<void> {
  await db.kv.put({ key: 'communityBannerDismissed', value: dismissed });
}
