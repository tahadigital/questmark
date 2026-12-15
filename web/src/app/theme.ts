import { useEffect } from 'react';
import { platform } from '../core/platform';
import { setHapticsEnabledCache, setSoundEnabledCache } from '../core/sound';
import type { MotionLevel, Settings } from '../core/types';
import type { SectionId } from './routes';

const SECTION_META_BG: Record<'light' | 'dark', Record<SectionId, string>> = {
  light: {
    review: '#E2F2EE',
    vault: '#E5E8FA',
    add: '#FAF0DC',
    tools: '#EDE5FA',
    account: '#FAE6EA',
    personalize: '#E2F1FA',
    settings: '#E6ECF2',
  },
  dark: {
    review: '#0B1918',
    vault: '#0F1224',
    add: '#1B130B',
    tools: '#151024',
    account: '#1D1015',
    personalize: '#0B1622',
    settings: '#10161E',
  },
};

export function getSectionMetaBg(
  section: SectionId,
  resolvedTheme: 'light' | 'dark',
  colorful: boolean,
): string {
  if (!colorful) {
    return resolvedTheme === 'dark' ? '#0D1117' : '#EEEBE2';
  }
  return SECTION_META_BG[resolvedTheme][section] ?? SECTION_META_BG[resolvedTheme].review;
}

export function resolveTheme(theme: Settings['theme']): 'light' | 'dark' {
  if (theme === 'light' || theme === 'dark') return theme;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function resolveMotion(
  settings: Pick<Settings, 'reduceMotion' | 'personalization'>,
): MotionLevel {
  const pref = settings.personalization?.motion;
  if (pref === 'off') return 'off';
  if (pref === 'reduced') return 'reduced';
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
    settings.reduceMotion !== false
  ) {
    return 'off';
  }
  return pref ?? 'full';
}

export function syncChromeBg(resolvedTheme: 'light' | 'dark', bg: string): void {
  if (typeof document === 'undefined') return;
  document.documentElement.style.backgroundColor = '';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', bg);
  }
  platform.setTheme(resolvedTheme, bg);
  if (typeof window !== 'undefined') {
    try {
      window.QuestmarkNative?.setTheme?.(resolvedTheme);
    } catch {
      // ignore Android native theme bridge errors
    }
    try {
      window.webkit?.messageHandlers?.questmark?.postMessage({
        type: 'theme',
        theme: resolvedTheme,
        bg,
      });
    } catch {
      // ignore macOS native theme bridge errors
    }
  }
}

export function applyTheme(
  theme: Settings['theme'],
  reduceMotion: Settings['reduceMotion'],
  personalization?: Settings['personalization'],
  section: SectionId = 'review',
): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(theme);
  const accent = personalization?.accent ?? 'teal';
  const motion = resolveMotion({
    reduceMotion,
    personalization: personalization ?? {
      accent,
      motion: reduceMotion === true ? 'reduced' : 'full',
      colorfulBackgrounds: true,
      textSize: 'm',
    },
  });
  const colorful = personalization?.colorfulBackgrounds ?? true;
  const textSize = personalization?.textSize ?? 'm';

  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-accent', accent);
  root.setAttribute('data-motion', motion);
  root.setAttribute('data-colorful', String(colorful));
  root.setAttribute('data-text-size', textSize);

  if (motion === 'off' || reduceMotion === true) {
    root.setAttribute('data-reduce-motion', 'true');
  } else {
    root.removeAttribute('data-reduce-motion');
  }

  const soundEffects = personalization?.soundEffects !== false;
  setSoundEnabledCache(soundEffects);

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('qm_theme', theme);
      localStorage.setItem('qm_accent', accent);
      localStorage.setItem('qm_motion', personalization?.motion ?? motion);
      localStorage.setItem('qm_colorful', String(colorful));
      localStorage.setItem('qm_text_size', textSize);
      localStorage.setItem('qm_sound', String(soundEffects));
    }
  } catch {
    // ignore storage errors
  }

  const bg = getSectionMetaBg(section, resolved, colorful);
  syncChromeBg(resolved, bg);
}

export function useThemeSync(settings: Settings, section: SectionId = 'review'): void {
  const accent = settings.personalization?.accent ?? 'teal';
  const motion = settings.personalization?.motion ?? 'full';
  const colorful = settings.personalization?.colorfulBackgrounds ?? true;
  const textSize = settings.personalization?.textSize ?? 'm';
  const soundEffects = settings.personalization?.soundEffects !== false;
  const haptics = settings.haptics !== false;

  useEffect(() => {
    setSoundEnabledCache(soundEffects);
    setHapticsEnabledCache(haptics);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('qm_sound', String(soundEffects));
        localStorage.setItem('qm_haptics', String(haptics));
      }
    } catch {
      // ignore storage errors
    }

    const personalization = {
      accent,
      motion,
      colorfulBackgrounds: colorful,
      textSize,
      soundEffects,
    };
    applyTheme(settings.theme, settings.reduceMotion, personalization, section);

    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const cleanups: (() => void)[] = [];

    if (settings.theme === 'system') {
      const mqDark = window.matchMedia('(prefers-color-scheme: dark)');
      const onDarkChange = () =>
        applyTheme('system', settings.reduceMotion, personalization, section);
      mqDark.addEventListener?.('change', onDarkChange);
      cleanups.push(() => mqDark.removeEventListener?.('change', onDarkChange));
    }

    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = () =>
      applyTheme(settings.theme, settings.reduceMotion, personalization, section);
    mqMotion.addEventListener?.('change', onMotionChange);
    cleanups.push(() => mqMotion.removeEventListener?.('change', onMotionChange));

    return () => {
      for (const fn of cleanups) fn();
    };
  }, [
    settings.theme,
    settings.reduceMotion,
    accent,
    motion,
    colorful,
    textSize,
    soundEffects,
    haptics,
    section,
  ]);
}
