import { toast } from '../events';
import { filesFromIncomingShareEvent } from '../incomingShare';
import type { PlatformAdapter } from './index';

export function createWebPlatform(kind: PlatformAdapter['kind'] = 'web'): PlatformAdapter {
  let streakReminderTimer: ReturnType<typeof setTimeout> | null = null;

  const clearWebReminderTimer = () => {
    if (streakReminderTimer !== null) {
      clearTimeout(streakReminderTimer);
      streakReminderTimer = null;
    }
  };

  return {
    kind,

    async saveFile(name: string, data: Blob, _mime: string): Promise<{ ok: boolean; path?: string }> {
      try {
        const url = URL.createObjectURL(data);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast(`Kaydedildi: ${name}`, 'success');
        return { ok: true, path: name };
      } catch (err) {
        console.error('[platform.web] saveFile failed:', err);
        toast('Dosya kaydedilemedi.', 'error');
        return { ok: false };
      }
    },

    async shareFile(name: string, data: Blob, mime: string): Promise<void> {
      try {
        const file = new File([data], name, { type: mime });
        if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: name });
          return;
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
      await this.saveFile(name, data, mime);
    },

    async pickFiles(opts: {
      accept: string[];
      multiple: boolean;
      capture?: 'environment';
    }): Promise<File[]> {
      return await new Promise<File[]>((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = opts.accept.join(',');
        input.multiple = opts.multiple;
        if (opts.capture) {
          input.setAttribute('capture', opts.capture);
        }
        input.style.position = 'fixed';
        input.style.left = '-9999px';
        input.style.opacity = '0';
        document.body.appendChild(input);

        let settled = false;
        const finish = (files: File[]) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('focus', onFocus);
          input.remove();
          resolve(files);
        };

        const onFocus = () => {
          setTimeout(() => {
            if (!settled) {
              finish(Array.from(input.files ?? []));
            }
          }, 400);
        };

        input.addEventListener('change', () => {
          finish(Array.from(input.files ?? []));
        });
        input.addEventListener('cancel', () => {
          finish([]);
        });

        window.addEventListener('focus', onFocus);
        input.click();
      });
    },

    haptic(kind: 'light' | 'medium' | 'success' | 'warning'): void {
      try {
        if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
        const map: Record<typeof kind, number | number[]> = {
          light: 12,
          medium: 24,
          success: [14, 30, 18],
          warning: [30, 40, 30],
        };
        navigator.vibrate(map[kind]);
      } catch {
        // ignore vibration failure
      }
    },

    async http(req: {
      url: string;
      method: 'GET' | 'POST';
      headers: Record<string, string>;
      body?: string;
      timeoutMs: number;
      signal?: AbortSignal;
    }): Promise<{ status: number; text: string }> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(1000, req.timeoutMs));
      const onExternalAbort = () => controller.abort();
      req.signal?.addEventListener('abort', onExternalAbort, { once: true });

      try {
        const res = await fetch(req.url, {
          method: req.method,
          headers: req.headers,
          body: req.body,
          signal: controller.signal,
        });
        const text = await res.text();
        return { status: res.status, text };
      } finally {
        clearTimeout(timer);
        req.signal?.removeEventListener('abort', onExternalAbort);
      }
    },

    async openExternal(url: string): Promise<void> {
      if (typeof window === 'undefined') return;
      try {
        const parsed = new URL(url.trim());
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'mailto:') {
          return;
        }
        window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
      } catch {
        // Ignore malformed external URLs
      }
    },

    setTheme(_mode: 'light' | 'dark', bg: string): void {
      if (typeof document === 'undefined') return;
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'theme-color');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', bg);
    },

    onBack(handler: () => boolean): () => void {
      if (typeof window === 'undefined') return () => {};
      const listener = (e: Event) => {
        if (handler()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      };
      window.addEventListener('qm-back', listener);
      return () => window.removeEventListener('qm-back', listener);
    },

    exitApp(): void {
      // No-op on web browser
    },

    onIncomingShare(cb: (files: File[]) => void): () => void {
      if (typeof window === 'undefined') return () => {};
      const listener = (event: Event) => {
        const files = filesFromIncomingShareEvent(event);
        if (files.length > 0) {
          cb(files);
        }
      };
      window.addEventListener('qm-incoming-share', listener);
      return () => window.removeEventListener('qm-incoming-share', listener);
    },

    async requestNotificationPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
      if (typeof window === 'undefined' || typeof Notification === 'undefined') {
        return 'unsupported';
      }
      if (Notification.permission === 'granted') return 'granted';
      if (Notification.permission === 'denied') return 'denied';
      try {
        const result = await Notification.requestPermission();
        return result === 'granted' ? 'granted' : 'denied';
      } catch {
        return 'denied';
      }
    },

    async scheduleStreakReminder(opts: {
      hour: number;
      minute: number;
      title: string;
      body: string;
    }): Promise<boolean> {
      clearWebReminderTimer();
      if (typeof window === 'undefined' || typeof Notification === 'undefined') {
        return false;
      }
      if (Notification.permission !== 'granted') {
        return false;
      }

      const now = new Date();
      const target = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        Math.max(0, Math.min(23, Math.floor(opts.hour))),
        Math.max(0, Math.min(59, Math.floor(opts.minute))),
        0,
        0,
      );
      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      const delayMs = Math.max(1000, target.getTime() - now.getTime());

      streakReminderTimer = setTimeout(() => {
        streakReminderTimer = null;
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(opts.title, {
              body: opts.body,
              tag: 'questmark-streak-reminder',
            });
          }
        } catch {
          // Ignore browser notification runtime errors
        }
      }, delayMs);

      return true;
    },

    async cancelStreakReminder(): Promise<void> {
      clearWebReminderTimer();
    },
  };
}
