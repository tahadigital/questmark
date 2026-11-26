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
}

declare global {
  interface Window {
    QuestmarkNative?: {
      postMessage(jsonString: string): void;
    };
    webkit?: {
      messageHandlers?: {
        questmarkNative?: {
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
