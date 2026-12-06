import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from '../core/events';
import { classifyIncomingFiles, enqueueIncomingShare } from '../core/incomingShare';
import { platform, subscribePlatformIncomingShare } from '../core/platform';
import { detectCurriculumSystem, useSettings } from '../core/settings';
import { daysUntil } from '../core/time';
import { QUESTMARK_RELEASE_LABEL } from '../core/version';
import { startAppTour } from '../features/tour';
import { BrandWordmark, Button, Icon, type IconName, Sheet, ToastHost } from '../ui';
import { goBack, navigate, type RouteState } from './router';

interface NavTab {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  shortcut: string;
  dataTour?: string;
  matchesRail(path: string): boolean;
  matchesMobile(path: string): boolean;
}

const NAV_TABS: NavTab[] = [
  {
    id: 'review',
    label: 'Tekrar',
    href: '#/review',
    icon: 'repeat',
    shortcut: 'g r',
    dataTour: 'review',
    matchesRail: (p) => p === '/' || p === '/review' || p === '/review/session',
    matchesMobile: (p) => p === '/' || p.startsWith('/review'),
  },
  {
    id: 'vault',
    label: 'Kasa',
    href: '#/vault',
    icon: 'vault',
    shortcut: 'g k',
    dataTour: 'vault',
    matchesRail: (p) => p.startsWith('/vault') && p !== '/vault/rules' && p !== '/vault/map',
    matchesMobile: (p) => p.startsWith('/vault'),
  },
  {
    id: 'books',
    label: 'Kitap',
    href: '#/books',
    icon: 'book',
    shortcut: 'g b',
    matchesRail: (p) => p.startsWith('/books'),
    matchesMobile: (p) => p.startsWith('/books'),
  },
  {
    id: 'settings',
    label: 'Ayarlar',
    href: '#/settings',
    icon: 'settings',
    shortcut: 'g s',
    matchesRail: (p) => p.startsWith('/settings'),
    matchesMobile: (p) => p.startsWith('/settings'),
  },
];

interface QuickToolLink {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  shortcut: string;
  dataTour?: string;
  matches(path: string): boolean;
}

const STUDY_TOOL_LINKS: QuickToolLink[] = [
  {
    id: 'curriculum',
    label: 'Konular & Testler',
    href: '#/curriculum',
    icon: 'book-open',
    shortcut: 'g u',
    dataTour: 'curriculum',
    matches: (p) => p === '/curriculum',
  },
  {
    id: 'planner',
    label: 'Program & Sayaç',
    href: '#/planner',
    icon: 'calendar',
    shortcut: 'g p',
    dataTour: 'planner',
    matches: (p) => p === '/planner',
  },
  {
    id: 'mini-exam',
    label: 'Mini Deneme',
    href: '#/review/exam',
    icon: 'clipboard',
    shortcut: 'g d',
    matches: (p) => p === '/review/exam',
  },
  {
    id: 'golden-rules',
    label: 'Altın Kurallar',
    href: '#/vault/rules',
    icon: 'award',
    shortcut: 'g a',
    matches: (p) => p === '/vault/rules',
  },
  {
    id: 'curriculum-map',
    label: 'Müfredat Haritası',
    href: '#/vault/map',
    icon: 'map',
    shortcut: 'g m',
    matches: (p) => p === '/vault/map',
  },
  {
    id: 'play-arcade',
    label: 'Instants & Oyunlar',
    href: '#/play',
    icon: 'gamepad',
    shortcut: 'g o',
    dataTour: 'play',
    matches: (p) => p === '/play',
  },
  {
    id: 'yks-tools',
    label: 'YKS Araçları',
    href: '#/tools',
    icon: 'calculator',
    shortcut: 'g t',
    matches: (p) => p === '/tools',
  },
  {
    id: 'community-beta',
    label: 'Topluluk · Beta',
    href: '#/community',
    icon: 'users',
    shortcut: 'g c',
    dataTour: 'community',
    matches: (p) => p === '/community',
  },
];

const ROOT_PATHS = new Set(['/review', '/vault', '/books', '/settings']);

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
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
  children: ReactNode;
}

export function Shell({ route, fullscreen = false, children }: ShellProps) {
  const [addOpen, setAddOpen] = useState(false);
  const settings = useSettings();
  const isDesktop = useIsDesktopRail();
  const lastBackRef = useRef<number>(0);
  const chordRef = useRef<{ key: string; at: number } | null>(null);

  // Desktop keyboard chords: g r / g u / g p / g d / g k / g a / g m / g o / g t / g c / g e / g b / g s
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
        else if (key === 's') navigate('#/settings');
        return;
      }
      if (key === 'g') {
        chordRef.current = { key: 'g', at: now };
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Incoming OS Share-Target bridge (`qm-incoming-share`):
  // Images -> `#/capture` (preloaded via core/incomingShare.ts)
  // PDFs   -> `#/scanner?mode=pdf` (PDF Importer)
  useEffect(() => {
    return subscribePlatformIncomingShare((files) => {
      const { pdfs, images } = classifyIncomingFiles(files);
      if (pdfs.length > 0) {
        enqueueIncomingShare(pdfs);
        toast(`Paylaşılan PDF açılıyor: ${pdfs[0].name}`, 'info');
        navigate('#/scanner?mode=pdf');
        return;
      }
      if (images.length > 0) {
        enqueueIncomingShare(images);
        toast(
          images.length === 1
            ? 'Paylaşılan görsel soru ekleme ekranına aktarıldı'
            : `${images.length} paylaşılan görsel soru ekleme ekranına aktarıldı`,
          'success',
        );
        navigate('#/capture');
        return;
      }
      toast('Paylaşılan dosya desteklenmiyor (görsel veya PDF seçin).', 'error');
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
      toast('Çıkmak için tekrar geri basın', 'info');
      return true;
    });
  }, [addOpen, route.path]);

  const leftTabs = NAV_TABS.slice(0, 2);
  const rightTabs = NAV_TABS.slice(2);
  const remainingDays = daysUntil(settings.examDate);
  const yksYear = settings.yksYear ?? 2027;
  const activeSystem = detectCurriculumSystem(yksYear, settings.curriculumOverride);
  const cohortChipLabel =
    activeSystem === 'maarif' ? `YKS ${yksYear} · Maarif` : `YKS ${yksYear} · Klasik`;

  return (
    <div className="qm-shell">
      {!fullscreen && (
        <aside className="qm-rail" aria-label="Ana menü">
          <button
            type="button"
            className="qm-rail-brand"
            onClick={() => navigate('#/review')}
            aria-label="Questmark Ana Sayfa"
          >
            <BrandWordmark size="md" variant="tile" />
          </button>

          <Button
            variant="primary"
            icon="plus"
            fullWidth
            data-tour="capture"
            onClick={() => setAddOpen(true)}
            style={{ marginBottom: 'var(--space-2)' }}
          >
            Soru Ekle
          </Button>

          <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {NAV_TABS.map((tab) => {
              const active = tab.matchesRail(route.path);
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`qm-rail-link ${active ? 'active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  data-tour={tab.dataTour}
                  onClick={() => navigate(tab.href)}
                >
                  <span className="qm-rail-link-left">
                    <Icon name={tab.icon} size={19} />
                    <span>{tab.label}</span>
                  </span>
                  <span className="qm-kbd">{tab.shortcut}</span>
                </button>
              );
            })}
          </nav>

          <div className="qm-rail-section-label">Çalışma Araçları</div>
          <nav
            aria-label="Çalışma araçları"
            style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}
          >
            {STUDY_TOOL_LINKS.map((tool) => {
              const active = tool.matches(route.path);
              return (
                <button
                  key={tool.id}
                  type="button"
                  className={`qm-rail-link qm-rail-sublink ${active ? 'active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  data-testid={`rail-tool-${tool.id}`}
                  data-tour={tool.dataTour}
                  onClick={() => navigate(tool.href)}
                >
                  <span className="qm-rail-link-left">
                    <Icon name={tool.icon} size={17} />
                    <span>{tool.label}</span>
                  </span>
                  <span className="qm-kbd">{tool.shortcut}</span>
                </button>
              );
            })}
          </nav>

          <div className="qm-rail-footer">
            <div className="qm-rail-footer-row">
              <div className="qm-rail-footer-meta">
                <span className="tabular" style={{ fontWeight: 600, color: 'var(--text-2)' }}>
                  {remainingDays > 0 ? `YKS'ye ${remainingDays} gün` : 'YKS Hedef Tarihi'}
                </span>
                <span>{QUESTMARK_RELEASE_LABEL} · %100 yerel</span>
              </div>
              <button
                type="button"
                className="qm-tour-help-btn"
                aria-label="Uygulama turu"
                title="Uygulama turu"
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
          <header className="qm-mobile-topbar" aria-label="Questmark üst çubuk">
            <div className="qm-mobile-topbar-row">
              <button
                type="button"
                className="qm-mobile-brand-btn"
                onClick={() => navigate('#/review')}
                aria-label="Questmark Ana Sayfa"
              >
                <BrandWordmark size="sm" variant="tile" />
              </button>

              <div className="qm-mobile-topbar-right">
                <button
                  type="button"
                  className="qm-mobile-cohort-chip"
                  onClick={() => navigate('#/curriculum')}
                  title="Müfredat ve konuları aç"
                >
                  <span>{cohortChipLabel}</span>
                </button>
                <button
                  type="button"
                  className="qm-tour-help-btn"
                  aria-label="Uygulama turu"
                  title="Uygulama turu"
                  data-testid={!isDesktop ? 'replay-tour-btn' : 'mobile-replay-tour-btn'}
                  onClick={() => startAppTour()}
                >
                  <Icon name="help-circle" size={16} />
                </button>
              </div>
            </div>

            <div className="qm-mobile-quick-links">
              <button
                type="button"
                className={`qm-mobile-quick-pill ${route.path === '/curriculum' ? 'active' : ''}`}
                data-testid="mobile-pill-curriculum"
                data-tour="curriculum"
                onClick={() => navigate('#/curriculum')}
              >
                <Icon name="book-open" size={12} />
                <span>Konular</span>
              </button>
              <button
                type="button"
                className={`qm-mobile-quick-pill ${route.path === '/planner' ? 'active' : ''}`}
                data-testid="mobile-pill-planner"
                data-tour="planner"
                onClick={() => navigate('#/planner')}
              >
                <Icon name="calendar" size={12} />
                <span>Program</span>
              </button>
              <button
                type="button"
                className={`qm-mobile-quick-pill ${route.path === '/play' ? 'active' : ''}`}
                data-testid="mobile-pill-play"
                data-tour="play"
                onClick={() => navigate('#/play')}
              >
                <Icon name="gamepad" size={12} />
                <span>Oyun</span>
              </button>
              <button
                type="button"
                className={`qm-mobile-quick-pill ${route.path === '/tools' ? 'active' : ''}`}
                data-testid="mobile-pill-tools"
                onClick={() => navigate('#/tools')}
              >
                <Icon name="calculator" size={12} />
                <span>Araçlar</span>
              </button>
              <button
                type="button"
                className={`qm-mobile-quick-pill ${route.path === '/community' ? 'active' : ''}`}
                data-testid="mobile-pill-community"
                data-tour="community"
                onClick={() => navigate('#/community')}
              >
                <Icon name="users" size={12} />
                <span>Topluluk</span>
              </button>
            </div>
          </header>
        )}
        {children}
      </main>

      {!fullscreen && (
        <nav className="qm-bottom-nav" aria-label="Alt gezinme">
          {leftTabs.map((tab) => {
            const active = tab.matchesMobile(route.path);
            return (
              <button
                key={tab.id}
                type="button"
                className={`qm-nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                data-tour={tab.dataTour}
                onClick={() => navigate(tab.href)}
              >
                <Icon name={tab.icon} size={20} />
                <span>{tab.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            className="qm-nav-fab"
            aria-label="Soru veya belge ekle"
            data-tour="capture"
            onClick={() => setAddOpen(true)}
          >
            <Icon name="plus" size={24} />
          </button>

          {rightTabs.map((tab) => {
            const active = tab.matchesMobile(route.path);
            return (
              <button
                key={tab.id}
                type="button"
                className={`qm-nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                data-tour={tab.dataTour}
                onClick={() => navigate(tab.href)}
              >
                <Icon name={tab.icon} size={20} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Yeni Soru veya Belge Ekle"
        snap="half"
      >
        <div className="qm-action-list">
          <button
            type="button"
            className="qm-action-tile"
            onClick={() => {
              setAddOpen(false);
              navigate('#/capture');
            }}
          >
            <span className="qm-action-tile-icon">
              <Icon name="camera" size={22} />
            </span>
            <div>
              <div className="qm-action-tile-title">Hızlı Soru Ekle</div>
              <div className="qm-action-tile-desc">
                Çek, kırp ve saniyeler içinde kaydet
              </div>
            </div>
          </button>

          <button
            type="button"
            className="qm-action-tile"
            onClick={() => {
              setAddOpen(false);
              navigate('#/scan');
            }}
          >
            <span className="qm-action-tile-icon">
              <Icon name="scan" size={22} />
            </span>
            <div>
              <div className="qm-action-tile-title">Belge Tara &amp; Sorulara Böl</div>
              <div className="qm-action-tile-desc">
                Perspektif düzelt, gölge temizle, sorulara böl
              </div>
            </div>
          </button>

          <button
            type="button"
            className="qm-action-tile"
            onClick={() => {
              setAddOpen(false);
              navigate('#/scan?mode=pdf');
            }}
          >
            <span className="qm-action-tile-icon">
              <Icon name="file-text" size={22} />
            </span>
            <div>
              <div className="qm-action-tile-title">PDF&apos;den Soru Kırp</div>
              <div className="qm-action-tile-desc">
                PDF deneme veya çıkmış sorudan kırp
              </div>
            </div>
          </button>

          <div className="qm-action-section-label">Hızlı Çalışma Araçları</div>
          <div className="qm-action-quick-grid">
            {STUDY_TOOL_LINKS.map((tool) => (
              <button
                key={tool.id}
                type="button"
                className={`qm-action-quick-btn ${tool.matches(route.path) ? 'active' : ''}`}
                onClick={() => {
                  setAddOpen(false);
                  navigate(tool.href);
                }}
              >
                <Icon name={tool.icon} size={16} />
                <span>{tool.label}</span>
              </button>
            ))}
          </div>
        </div>
      </Sheet>

      <ToastHost />
    </div>
  );
}
