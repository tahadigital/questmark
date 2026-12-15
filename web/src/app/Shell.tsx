import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from '../core/events';
import { classifyIncomingFiles, enqueueIncomingShare } from '../core/incomingShare';
import { platform, subscribePlatformIncomingShare } from '../core/platform';
import { useSettings } from '../core/settings';
import { playSound, triggerHaptic } from '../core/sound';
import { daysUntil } from '../core/time';
import { startAppTour } from '../features/tour';
import { BrandWordmark, Button, Icon, type IconName, Sheet, ToastHost } from '../ui';
import { goBack, navigate, type RouteState } from './router';
import { getSectionForPath, type SectionId } from './routes';

interface NavTab {
  id: 'review' | 'vault' | 'hub' | 'account';
  order: number;
  label: string;
  href: string;
  icon: IconName;
  shortcut: string;
  dataTour: string;
  matches(path: string): boolean;
}

const NAV_TABS: NavTab[] = [
  {
    id: 'review',
    order: 0,
    label: 'Tekrar',
    href: '#/review',
    icon: 'repeat',
    shortcut: 'g r',
    dataTour: 'review',
    matches: (p) => p === '/' || p === '/review' || p.startsWith('/review/'),
  },
  {
    id: 'vault',
    order: 1,
    label: 'Kasa',
    href: '#/vault',
    icon: 'vault',
    shortcut: 'g k',
    dataTour: 'vault',
    matches: (p) => p.startsWith('/vault') && p !== '/vault/rules' && p !== '/vault/map',
  },
  {
    id: 'hub',
    order: 2,
    label: 'Araçlar',
    href: '#/hub',
    icon: 'grid',
    shortcut: 'g h',
    dataTour: 'hub',
    matches: (p) =>
      p === '/hub' ||
      p === '/curriculum' ||
      p === '/planner' ||
      p === '/play' ||
      p === '/tools' ||
      p === '/community' ||
      p.startsWith('/books') ||
      p === '/vault/rules' ||
      p === '/vault/map',
  },
  {
    id: 'account',
    order: 3,
    label: 'Hesap',
    href: '#/account',
    icon: 'user',
    shortcut: 'g s',
    dataTour: 'account',
    matches: (p) => p === '/account' || p.startsWith('/account/') || p === '/settings',
  },
];

const ADD_CHOICES: {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  tone: 'amber' | 'teal' | 'indigo';
}[] = [
  { id: 'photo', label: 'Fotoğraf', href: '#/capture', icon: 'camera', tone: 'amber' },
  { id: 'scan', label: 'Tara', href: '#/scan', icon: 'scan', tone: 'teal' },
  { id: 'pdf', label: 'PDF', href: '#/scan?mode=pdf', icon: 'file-text', tone: 'indigo' },
];

const ROOT_PATHS = new Set(['/review', '/vault', '/hub', '/account']);

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function getTabOrder(path: string): number {
  const found = NAV_TABS.find((t) => t.matches(path));
  return found ? found.order : -1;
}

function getPathDepth(path: string): number {
  return path.split('/').filter(Boolean).length;
}

function computeDirection(prevPath: string | null, nextPath: string): '' | 'is-forward' | 'is-back' {
  if (!prevPath || prevPath === nextPath) return '';
  const prevTab = getTabOrder(prevPath);
  const nextTab = getTabOrder(nextPath);
  if (prevTab >= 0 && nextTab >= 0 && prevTab !== nextTab) {
    return nextTab > prevTab ? 'is-forward' : 'is-back';
  }
  const prevDepth = getPathDepth(prevPath);
  const nextDepth = getPathDepth(nextPath);
  if (nextDepth !== prevDepth) {
    return nextDepth > prevDepth ? 'is-forward' : 'is-back';
  }
  return '';
}

function useIsDesktopRail(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(min-width: 900px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 900px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export interface ShellProps {
  route: RouteState;
  fullscreen?: boolean;
  section?: SectionId;
  children: ReactNode;
}

export function Shell({ route, fullscreen = false, section, children }: ShellProps) {
  const [addOpen, setAddOpen] = useState(false);
  const settings = useSettings();
  const isDesktop = useIsDesktopRail();
  const lastBackRef = useRef<number>(0);
  const chordRef = useRef<{ key: string; at: number } | null>(null);
  const prevPathRef = useRef<string | null>(null);

  const activeSection = section ?? getSectionForPath(route.path);
  const transitionDir = computeDirection(prevPathRef.current, route.path);

  useEffect(() => {
    prevPathRef.current = route.path;
  }, [route.path]);

  // Sync data-section onto <html> as well as .qm-shell
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-section', activeSection);
  }, [activeSection]);

  // Close add sheet on route change
  useEffect(() => {
    setAddOpen(false);
  }, [route.path]);

  // Desktop keyboard chords: g r / g u / g p / g d / g k / g a / g m / g o / g t / g c / g e / g b / g s / g h / g y
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;
      const key = e.key.toLowerCase();
      const now = Date.now();
      if (chordRef.current && chordRef.current.key === 'g' && now - chordRef.current.at < 900) {
        chordRef.current = null;
        if (key === 'r') navigate('#/review');
        else if (key === 'u') navigate('#/curriculum');
        else if (key === 'p') navigate('#/planner');
        else if (key === 'd') navigate('#/review/exam');
        else if (key === 'k') navigate('#/vault');
        else if (key === 'a') navigate('#/vault/rules');
        else if (key === 'm') navigate('#/vault/map');
        else if (key === 'o') navigate('#/play');
        else if (key === 't') navigate('#/tools');
        else if (key === 'c') navigate('#/community');
        else if (key === 'e') navigate('#/capture');
        else if (key === 'b') navigate('#/books');
        else if (key === 'h') navigate('#/hub');
        else if (key === 'y') navigate('#/account');
        else if (key === 's') navigate('#/account/settings');
        return;
      }
      if (key === 'g') {
        chordRef.current = { key: 'g', at: now };
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Incoming OS Share-Target bridge (`qm-incoming-share`)
  useEffect(() => {
    return subscribePlatformIncomingShare((files) => {
      const { pdfs, images } = classifyIncomingFiles(files);
      if (pdfs.length > 0) {
        enqueueIncomingShare(pdfs);
        toast(`PDF açılıyor: ${pdfs[0].name}`, 'info');
        navigate('#/scanner?mode=pdf');
        return;
      }
      if (images.length > 0) {
        enqueueIncomingShare(images);
        toast(
          images.length === 1 ? 'Görsel aktarıldı' : `${images.length} görsel aktarıldı`,
          'success',
        );
        navigate('#/capture');
        return;
      }
      toast('Desteklenmeyen dosya türü', 'error');
    });
  }, []);

  // Hardware / native back button handling (qm-back)
  useEffect(() => {
    return platform.onBack(() => {
      if (addOpen) {
        setAddOpen(false);
        return true;
      }
      if (!ROOT_PATHS.has(route.path)) {
        goBack('#/review');
        return true;
      }
      const now = Date.now();
      if (now - lastBackRef.current < 2000) {
        platform.exitApp();
        return true;
      }
      lastBackRef.current = now;
      toast('Çıkmak için tekrar basın', 'info');
      return true;
    });
  }, [addOpen, route.path]);

  const leftTabs = NAV_TABS.slice(0, 2);
  const rightTabs = NAV_TABS.slice(2);
  const remainingDays = daysUntil(settings.examDate);

  return (
    <div className="qm-shell" data-section={activeSection}>
      {!fullscreen && (
        <aside className="qm-rail" aria-label="Ana menü">
          <button
            type="button"
            className="qm-rail-brand"
            onClick={() => navigate('#/review')}
            aria-label="Questmark"
          >
            <BrandWordmark size="md" variant="tile" />
          </button>

          <Button
            variant="primary"
            icon="plus"
            fullWidth
            data-tour="capture"
            data-testid="nav-add"
            onClick={() => setAddOpen(true)}
            style={{ marginBottom: 'var(--space-2)' }}
          >
            Ekle
          </Button>

          <nav className="qm-rail-nav" aria-label="Bölümler">
            {NAV_TABS.map((tab) => {
              const active = tab.matches(route.path);
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`qm-rail-link qm-press ${active ? 'active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  data-tour={tab.dataTour}
                  data-testid={`nav-${tab.id}`}
                  onClick={() => {
                    playSound('tap');
                    navigate(tab.href);
                  }}
                >
                  <span className="qm-rail-link-left">
                    <Icon name={tab.icon} size={20} />
                    <span>{tab.label}</span>
                  </span>
                  <span className="qm-kbd">{tab.shortcut}</span>
                </button>
              );
            })}
          </nav>

          <div className="qm-rail-footer">
            <div className="qm-rail-footer-row">
              <span className="qm-rail-countdown tabular">
                {remainingDays > 0 ? `YKS · ${remainingDays} gün` : 'YKS'}
              </span>
              <button
                type="button"
                className="qm-tour-help-btn qm-press"
                aria-label="Tur"
                title="Tur"
                data-testid={isDesktop ? 'replay-tour-btn' : 'rail-replay-tour-btn'}
                onClick={() => startAppTour()}
              >
                <Icon name="help-circle" size={16} />
              </button>
            </div>
          </div>
        </aside>
      )}

      <main className={`qm-main ${fullscreen ? 'qm-main-fullscreen' : ''}`}>
        {!fullscreen && (
          <header className="qm-mobile-topbar" aria-label="Üst çubuk">
            <div className="qm-mobile-topbar-row">
              <button
                type="button"
                className="qm-mobile-brand-btn"
                onClick={() => navigate('#/review')}
                aria-label="Questmark"
              >
                <BrandWordmark size="sm" variant="tile" />
              </button>

              <button
                type="button"
                className="qm-tour-help-btn qm-press"
                aria-label="Tur"
                title="Tur"
                data-testid={!isDesktop ? 'replay-tour-btn' : 'mobile-replay-tour-btn'}
                onClick={() => startAppTour()}
              >
                <Icon name="help-circle" size={16} />
              </button>
            </div>
          </header>
        )}

        <div
          key={route.path}
          className={`qm-page-transition ${transitionDir}`.trim()}
        >
          {children}
        </div>
      </main>

      {!fullscreen && (
        <nav className="qm-bottom-nav" aria-label="Alt gezinme">
          {leftTabs.map((tab) => {
            const active = tab.matches(route.path);
            return (
              <button
                key={tab.id}
                type="button"
                className={`qm-nav-item qm-press ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                data-tour={tab.dataTour}
                data-testid={`mobile-nav-${tab.id}`}
                onClick={() => {
                  playSound('tap');
                  triggerHaptic('light');
                  navigate(tab.href);
                }}
              >
                <Icon key={`${tab.id}-${active ? 'on' : 'off'}`} name={tab.icon} size={21} />
                <span>{tab.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            className="qm-nav-fab qm-press"
            aria-label="Ekle"
            data-tour="capture"
            data-testid="mobile-nav-add"
            onClick={() => {
              playSound('pop');
              triggerHaptic('light');
              setAddOpen(true);
            }}
          >
            <Icon name="plus" size={25} />
          </button>

          {rightTabs.map((tab) => {
            const active = tab.matches(route.path);
            return (
              <button
                key={tab.id}
                type="button"
                className={`qm-nav-item qm-press ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                data-tour={tab.dataTour}
                data-testid={`mobile-nav-${tab.id}`}
                onClick={() => {
                  playSound('tap');
                  triggerHaptic('light');
                  navigate(tab.href);
                }}
              >
                <Icon key={`${tab.id}-${active ? 'on' : 'off'}`} name={tab.icon} size={21} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title="Ekle" snap="half">
        <div className="qm-add-choices qm-stagger" data-testid="add-sheet-choices">
          {ADD_CHOICES.map((choice) => (
            <button
              key={choice.id}
              type="button"
              className={`qm-add-choice qm-tile-tone-${choice.tone} qm-press`}
              data-testid={`add-choice-${choice.id}`}
              onClick={() => {
                playSound('tap');
                triggerHaptic('light');
                setAddOpen(false);
                navigate(choice.href);
              }}
            >
              <span className="qm-add-choice-icon" aria-hidden="true">
                <Icon name={choice.icon} size={28} />
              </span>
              <span className="qm-add-choice-label">{choice.label}</span>
            </button>
          ))}
        </div>
      </Sheet>

      <ToastHost />
    </div>
  );
}
