export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

export function nowMs(): number {
  return Date.now();
}

export function toLocalDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayIso(now: number = Date.now()): string {
  return toLocalDayKey(now);
}

/**
 * Days from today (local midnight) to target ISO date ('YYYY-MM-DD').
 * Returns 0 if same day, negative if past.
 */
export function daysUntil(dateIso: string, now: number = Date.now()): number {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  const [y, m, d] = parts;
  const target = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  const cur = new Date(now);
  const curMidnight = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 0, 0, 0, 0).getTime();
  return Math.round((target - curMidnight) / DAY_MS);
}

export function formatTrDate(value: number | string, style: 'short' | 'long' = 'short'): string {
  let d: Date;
  if (typeof value === 'string') {
    const parts = value.split('-').map(Number);
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      d = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
      d = new Date(value);
    }
  } else {
    d = new Date(value);
  }
  if (Number.isNaN(d.getTime())) return String(value);
  if (style === 'long') {
    return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function formatRelativeDays(ms: number, now: number = Date.now()): string {
  const diffDays = Math.round((ms - now) / DAY_MS);
  if (diffDays === 0) return 'Bugün';
  if (diffDays === 1) return 'Yarın';
  if (diffDays === -1) return 'Dün';
  if (diffDays > 1) return `${diffDays} gün sonra`;
  return `${Math.abs(diffDays)} gün önce`;
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function toTrUpper(s: string): string {
  return s.toLocaleUpperCase('tr-TR');
}

export function toTrLower(s: string): string {
  return s.toLocaleLowerCase('tr-TR');
}
