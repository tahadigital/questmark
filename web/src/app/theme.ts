import { useEffect } from 'react';
import { platform } from '../core/platform';
import type { Settings } from '../core/types';

export function resolveTheme(theme: Settings['theme']): 'light' | 'dark' {
  if (theme === 'light' || theme === 'dark') return theme;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyTheme(theme: Settings['theme'], reduceMotion: Settings['reduceMotion']): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(theme);
  const bg = resolved === 'dark' ? '#111315' : '#F6F5F1';
  document.documentElement.setAttribute('data-theme', resolved);
  if (reduceMotion === true) {
    document.documentElement.setAttribute('data-reduce-motion', 'true');
  } else {
    document.documentElement.removeAttribute('data-reduce-motion');
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('qm_theme', theme);
    }
  } catch {
    // ignore storage errors
  }
  platform.setTheme(resolved, bg);
  if (typeof window !== 'undefined') {
    try {
      window.QuestmarkNative?.setTheme?.(resolved);
    } catch {
      // ignore Android native theme bridge errors
    }
    try {
      window.webkit?.messageHandlers?.questmark?.postMessage({
        type: 'theme',
        theme: resolved,
        bg,
      });
    } catch {
      // ignore macOS native theme bridge errors
    }
  }
}

export function useThemeSync(settings: Settings): void {
  useEffect(() => {
    applyTheme(settings.theme, settings.reduceMotion);

    if (
      settings.theme !== 'system' ||
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system', settings.reduceMotion);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [settings.theme, settings.reduceMotion]);
}
