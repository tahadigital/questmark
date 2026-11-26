import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from '../core/events';
import { platform } from '../core/platform';
import { useSettings } from '../core/settings';
import { daysUntil } from '../core/time';
import { Button, Icon, type IconName, Sheet, ToastHost } from '../ui';
import { goBack, navigate, type RouteState } from './router';

interface NavTab {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  shortcut: string;
  matches(path: string): boolean;
}

const NAV_TABS: NavTab[] = [
  {
    id: 'review',
    label: 'Tekrar',
    href: '#/review',
    icon: 'repeat',
    shortcut: 'g r',
    matches: (p) => p === '/' || p.startsWith('/review'),
  },
  {
    id: 'vault',
    label: 'Kasa',
    href: '#/vault',
    icon: 'vault',
    shortcut: 'g k',
    matches: (p) => p.startsWith('/vault'),
  },
  {
    id: 'books',
    label: 'Kitap',
    href: '#/books',
    icon: 'book',
    shortcut: 'g b',
    matches: (p) => p.startsWith('/books'),
  },
  {
    id: 'settings',
    label: 'Ayarlar',
    href: '#/settings',
    icon: 'settings',
    shortcut: 'g s',
    matches: (p) => p.startsWith('/settings'),
  },
];

const ROOT_PATHS = new Set(['/review', '/vault', '/books', '/settings']);

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export interface ShellProps {
  route: RouteState;
  fullscreen?: boolean;
  children: ReactNode;
}

export function Shell({ route, fullscreen = false, children }: ShellProps) {
  const [addOpen, setAddOpen] = useState(false);
  const settings = useSettings();
  const lastBackRef = useRef<number>(0);
  const chordRef = useRef<{ key: string; at: number } | null>(null);

  // Desktop keyboard chords: g r / g k / g e / g b / g s
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;
      const key = e.key.toLowerCase();
      const now = Date.now();
      if (chordRef.current && chordRef.current.key === 'g' && now - chordRef.current.at < 900) {
        chordRef.current = null;
        if (key === 'r') navigate('#/review');
        else if (key === 'k') navigate('#/vault');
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

  return (
    <div className="qm-shell">
      {!fullscreen && (
        <aside className="qm-rail" aria-label="Ana menü">
          <div className="qm-rail-brand">
            <span className="qm-rail-logo" aria-hidden="true">
              Q
            </span>
            <span>Questmark</span>
          </div>

          <Button
            variant="primary"
            icon="plus"
            fullWidth
            onClick={() => setAddOpen(true)}
            style={{ marginBottom: 'var(--space-2)' }}
          >
            Soru Ekle
          </Button>

          <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {NAV_TABS.map((tab) => {
              const active = tab.matches(route.path);
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`qm-rail-link ${active ? 'active' : ''}`}
                  aria-current={active ? 'page' : undefined}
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

          <div className="qm-rail-footer">
            <span className="tabular" style={{ fontWeight: 600, color: 'var(--text-2)' }}>
              {remainingDays > 0 ? `YKS'ye ${remainingDays} gün` : 'YKS Hedef Tarihi'}
            </span>
            <span>%100 yerel · çevrimdışı</span>
          </div>
        </aside>
      )}

      <main className={`qm-main ${fullscreen ? 'qm-main-fullscreen' : ''}`}>{children}</main>

      {!fullscreen && (
        <nav className="qm-bottom-nav" aria-label="Alt gezinme">
          {leftTabs.map((tab) => {
            const active = tab.matches(route.path);
            return (
              <button
                key={tab.id}
                type="button"
                className={`qm-nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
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
            onClick={() => setAddOpen(true)}
          >
            <Icon name="plus" size={24} />
          </button>

          {rightTabs.map((tab) => {
            const active = tab.matches(route.path);
            return (
              <button
                key={tab.id}
                type="button"
                className={`qm-nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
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
                Fotoğraf çek veya seç, kırp ve 3 dokunuşta kaydet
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
                Perspektif düzelt, gölge temizle, tek sayfadan çoklu soru çıkar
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
                Dijital deneme veya ÖSYM çıkmış PDF dosyasından soru seç
              </div>
            </div>
          </button>
        </div>
      </Sheet>

      <ToastHost />
    </div>
  );
}
