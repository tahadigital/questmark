import { filesFromIncomingShareEvent } from '../incomingShare';
import { createNativePlatform } from './native';
import { createWebPlatform } from './web';

export interface PlatformAdapter {
  kind: 'web' | 'android' | 'desktop';
  saveFile(name: string, data: Blob, mime: string): Promise<{ ok: boolean; path?: string }>;
  shareFile(name: string, data: Blob, mime: string): Promise<void>;
  pickFiles(opts: { accept: string[]; multiple: boolean; capture?: 'environment' }): Promise<File[]>;
  haptic(kind: 'light' | 'medium' | 'success' | 'warning'): void;
  http(req: {
    url: string;
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
    signal?: AbortSignal;
  }): Promise<{ status: number; text: string }>;
  openExternal(url: string): Promise<void>;
  setTheme(mode: 'light' | 'dark', bg: string): void;
  onBack(handler: () => boolean): () => void;
  exitApp(): void;
  /**
   * Optional v2.0 listener for OS Share-Target / drag-in files (`qm-incoming-share`).
   * Backwards-compatible: `subscribePlatformIncomingShare` falls back to window events
   * when an adapter (e.g., native.ts prior to Wave 2) omits this method.
   */
  onIncomingShare?: (cb: (files: File[]) => void) => () => void;
  /**
   * Optional v4.0 notification permission & daily streak reminder bridge.
   */
  requestNotificationPermission?: () => Promise<'granted' | 'denied' | 'unsupported'>;
  scheduleStreakReminder?: (opts: {
    hour: number;
    minute: number;
    title: string;
    body: string;
  }) => Promise<boolean>;
  cancelStreakReminder?: () => Promise<void>;
}

declare global {
  interface Window {
    QuestmarkNative?: {
      postMessage(jsonString: string): void;
      setTheme?(mode: 'light' | 'dark'): void;
    };
    webkit?: {
      messageHandlers?: {
        questmarkNative?: {
          postMessage(message: unknown): void;
        };
        questmark?: {
          postMessage(message: unknown): void;
        };
      };
    };
  }
}

function detectPlatform(): PlatformAdapter {
  if (typeof window !== 'undefined') {
    if (window.QuestmarkNative) {
      return createNativePlatform('android');
    }
    if (window.webkit?.messageHandlers?.questmarkNative) {
      return createNativePlatform('desktop');
    }
  }
  return createWebPlatform('web');
}

export const platform: PlatformAdapter = detectPlatform();

/**
 * Subscribes to incoming shared files across Web, Android Share-Target, and macOS.
 * Delegates to `platform.onIncomingShare` if provided, otherwise attaches a safe
 * `window` listener for `qm-incoming-share` CustomEvents.
 */
export function subscribePlatformIncomingShare(cb: (files: File[]) => void): () => void {
  if (typeof platform.onIncomingShare === 'function') {
    return platform.onIncomingShare(cb);
  }
  if (typeof window === 'undefined') {
    return () => {};
  }
  const listener = (event: Event) => {
    const files = filesFromIncomingShareEvent(event);
    if (files.length > 0) {
      cb(files);
    }
  };
  window.addEventListener('qm-incoming-share', listener);
  return () => window.removeEventListener('qm-incoming-share', listener);
}
