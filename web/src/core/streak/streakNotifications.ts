import { toast } from '../events';
import { platform } from '../platform';
import { updateSettings } from '../settings';
import type { Settings, StreakState } from '../types';
import {
  computeEffectiveStreakSummary,
  getStreakState,
  localDateKey,
} from './streakEngine';

export const CALM_STREAK_MESSAGES: readonly string[] = [
  '{streak} günlük serin seni bekliyor. Bugün kısa bir tekrar bile ritmini korur.',
  'Sakin ve düzenli adımlar fark yaratır — {streak} günlük serini bugün de sürdür.',
  '{streak} gündür istikrarlısın. 5 dakikalık bir çalışma bile bugünü hanene yazar.',
  'Kendine ayıracağın kısa bir mola sonrası {streak} günlük serini güvenle devam ettir.',
] as const;

export const ENERGETIC_STREAK_MESSAGES: readonly string[] = [
  '{streak} günlük seri alev alev! Bugün de hedefi vur, zinciri kırma!',
  'Harika gidiyorsun! {streak} günlük seriyi +1 büyütmek için şimdi tam zamanı!',
  '{streak} gündür durmuyorsun — bugün de masaya otur ve yeni rozete bir adım daha yaklaş!',
  'Tempo yüksek! {streak} günlük serin kırılmasın, tek bir test veya 5 dk odak yeter!',
] as const;

export const CALM_START_MESSAGES: readonly string[] = [
  'Bugün yeni bir seri başlatmak için harika bir gün. Kısa bir tekrar bile yeterli.',
  'Küçük bir adım en zor kısımdır. Bugün 1 soru çözerek serini başlatabilirsin.',
] as const;

export const ENERGETIC_START_MESSAGES: readonly string[] = [
  'Kıvılcımı yakma zamanı! Bugün ilk çalışmanı tamamla ve 1. gününü aç!',
  'Yeni bir seri başlıyor! 5 dakikalık odak ya da hızlı bir konu testiyle sahneye çık!',
] as const;

export interface ReminderTimeParts {
  hour: number;
  minute: number;
}

export function parseReminderTime(hhmm: string | undefined): ReminderTimeParts {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm ?? '').trim());
  if (!m) return { hour: 19, minute: 30 };
  return {
    hour: Math.max(0, Math.min(23, Number(m[1]))),
    minute: Math.max(0, Math.min(59, Number(m[2]))),
  };
}

export function formatStreakReminderMessage(
  tone: 'calm' | 'energetic',
  streakCount: number,
  seed?: number,
): { title: string; body: string } {
  const safeStreak = Math.max(0, Math.floor(streakCount));
  const pool =
    safeStreak > 0
      ? tone === 'energetic'
        ? ENERGETIC_STREAK_MESSAGES
        : CALM_STREAK_MESSAGES
      : tone === 'energetic'
        ? ENERGETIC_START_MESSAGES
        : CALM_START_MESSAGES;

  const daySeed = seed ?? Number(localDateKey().replace(/-/g, ''));
  const idx = Math.abs(daySeed) % pool.length;
  const body = pool[idx].replace(/\{streak\}/g, String(safeStreak));

  const title =
    safeStreak > 0
      ? tone === 'energetic'
        ? `${safeStreak} Günlük Serini Koru!`
        : `Questmark · ${safeStreak} Günlük Seri Hatırlatması`
      : tone === 'energetic'
        ? 'Serini Başlat!'
        : 'Questmark · Günlük Çalışma Hatırlatması';

  return { title, body };
}

let webSessionTimer: ReturnType<typeof setTimeout> | null = null;

export function stopWebStreakReminderTimer(): void {
  if (webSessionTimer !== null) {
    clearTimeout(webSessionTimer);
    webSessionTimer = null;
  }
}

export async function requestStreakNotificationPermission(): Promise<
  'granted' | 'denied' | 'unsupported'
> {
  if (typeof platform.requestNotificationPermission === 'function') {
    return platform.requestNotificationPermission();
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const res = await Notification.requestPermission();
    return res === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

/**
 * Synchronizes daily streak reminder scheduling with the current platform.
 * - Disabled reminders cancel native alarms and clear web timers cleanly.
 * - Android schedules an OS-level daily alarm via `platform.scheduleStreakReminder`.
 * - Web uses a clean single in-session timer ONLY when permission is already granted
 *   and the user has not yet recorded qualifying activity today (no nagging!).
 */
export async function syncStreakReminderSchedule(
  settings: Settings,
  streakState?: StreakState,
): Promise<boolean> {
  stopWebStreakReminderTimer();

  const reminders = settings.streakReminders;
  if (!reminders?.enabled) {
    if (typeof platform.cancelStreakReminder === 'function') {
      await platform.cancelStreakReminder();
    }
    return false;
  }

  const today = localDateKey();
  const state = streakState ?? (await getStreakState());
  const summary = computeEffectiveStreakSummary(state, today);
  const { hour, minute } = parseReminderTime(reminders.reminderTime);
  const { title, body } = formatStreakReminderMessage(
    reminders.motivationalTone,
    summary.displayStreak,
  );

  // Native (Android / Desktop) handles persistent daily scheduling in OS layer
  if (platform.kind !== 'web') {
    if (typeof platform.scheduleStreakReminder === 'function') {
      return platform.scheduleStreakReminder({ hour, minute, title, body });
    }
    return false;
  }

  // Web: never nag if Notifications unsupported or not granted
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  // Already active today or already notified today -> skip firing today
  if (summary.activeToday || reminders.lastNotifiedDate === today) {
    if (typeof platform.cancelStreakReminder === 'function') {
      await platform.cancelStreakReminder();
    }
    return true;
  }

  const now = new Date();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    minute,
    0,
    0,
  );

  const delayMs = target.getTime() - now.getTime();
  if (delayMs <= 0) {
    // Past reminder time today while still inactive -> do not spam immediately on boot; wait for next sync
    return true;
  }

  webSessionTimer = setTimeout(() => {
    webSessionTimer = null;
    void (async () => {
      try {
        const latestSummary = computeEffectiveStreakSummary(await getStreakState(), localDateKey());
        if (latestSummary.activeToday) return;
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const freshMsg = formatStreakReminderMessage(
            reminders.motivationalTone,
            latestSummary.displayStreak,
          );
          new Notification(freshMsg.title, {
            body: freshMsg.body,
            tag: 'questmark-streak-reminder',
          });
          await updateSettings({
            streakReminders: {
              ...reminders,
              lastNotifiedDate: localDateKey(),
            },
          });
        }
      } catch {
        // Ignore browser notification errors
      }
    })();
  }, delayMs);

  return true;
}

export async function sendTestStreakNotification(
  streakCount: number,
  tone: 'calm' | 'energetic' = 'calm',
): Promise<{ ok: boolean; reason?: string }> {
  const { title, body } = formatStreakReminderMessage(tone, streakCount, Date.now());

  if (typeof window !== 'undefined' && typeof Notification !== 'undefined') {
    let perm: NotificationPermission | 'unsupported' = Notification.permission;
    if (perm === 'default') {
      const requested = await requestStreakNotificationPermission();
      perm = requested === 'granted' ? 'granted' : 'denied';
    }
    if (perm === 'granted') {
      try {
        new Notification(title, {
          body,
          tag: 'questmark-streak-test',
        });
        toast('Test bildirimi gönderildi.', 'success');
        return { ok: true };
      } catch {
        // Fall through to in-app preview toast
      }
    } else if (perm === 'denied') {
      toast('Bildirim izni tarayıcıda kapalı. Tarayıcı ayarlarından izin verebilirsin.', 'error');
      return { ok: false, reason: 'denied' };
    }
  }

  // Fallback for native WebView without Web Notification API: schedule immediate or show toast preview
  if (platform.kind === 'android' && typeof platform.requestNotificationPermission === 'function') {
    const status = await platform.requestNotificationPermission();
    if (status === 'denied') {
      toast('Android bildirim izni kapalı. Uygulama ayarlarından açabilirsin.', 'error');
      return { ok: false, reason: 'denied' };
    }
    toast(`Bildirim önizlemesi: ${body}`, 'info');
    return { ok: true, reason: 'preview_toast' };
  }

  toast(`Bildirim önizlemesi: ${body}`, 'info');
  return { ok: false, reason: 'unsupported' };
}
