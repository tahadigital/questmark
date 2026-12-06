import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { navigate } from '../../app/router';
import { platform } from '../../core/platform';
import { setAppTourDone } from '../../core/settings';
import { Button, Icon, type IconName } from '../../ui';
import './tour.css';

export interface TourStep {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  selectors: string[];
  badgeLabel: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'streak',
    icon: 'flame',
    badgeLabel: 'Günlük Seri',
    title: 'Tekrar & Günlük Seri',
    description:
      'Her gün en az bir aktivite yaparak serini büyüt; 10, 30, 50, 100, 150 ve 200. günlerde özel rozet animasyonları aç.',
    selectors: [
      '[data-testid="home-streak-pill"]',
      '[data-tour="streak"]',
      '.qm-home-header',
      '[data-tour="review"]',
    ],
  },
  {
    id: 'curriculum',
    icon: 'book-open',
    badgeLabel: 'Maarif & Klasik',
    title: 'Konular & Testler',
    description:
      'YKS yılına göre Maarif Modeli veya Klasik müfredatından eksik konularını işaretle, her konuda Basit Tekrar ve Zor Sorular çöz.',
    selectors: [
      '[data-tour="curriculum"]',
      '[data-testid="rail-tool-curriculum"]',
      '[data-testid="mobile-pill-curriculum"]',
      '[data-testid="home-quick-curriculum"]',
    ],
  },
  {
    id: 'planner',
    icon: 'calendar',
    badgeLabel: 'Plan & Sayaç',
    title: 'Program & Kronometre',
    description:
      'Kendi haftalık çalışma programını kur, günlük uyumunu takip et ve ders kronometresiyle hangi derse kaç saat çalıştığını gör.',
    selectors: [
      '[data-tour="planner"]',
      '[data-testid="rail-tool-planner"]',
      '[data-testid="mobile-pill-planner"]',
      '[data-testid="home-quick-planner"]',
    ],
  },
  {
    id: 'capture',
    icon: 'camera',
    badgeLabel: 'FSRS Kasa',
    title: 'Soru Kasası & Hızlı Ekle',
    description:
      "Yapamadığın soruları fotoğrafla veya PDF'ten kırp, FSRS akıllı tekrarla unutmadan önce önüne gelsin.",
    selectors: [
      '[data-tour="capture"]',
      '.qm-nav-fab',
      '[data-tour="vault"]',
    ],
  },
  {
    id: 'play',
    icon: 'gamepad',
    badgeLabel: 'Hızlı Mini Oyunlar',
    title: 'Instants & Mini Oyunlar',
    description:
      'Boş 2 dakikanda hızlı doğru-yanlış, tuzak avı ve eşleştirme oyunlarıyla bilgini tazele.',
    selectors: [
      '[data-tour="play"]',
      '[data-testid="rail-tool-play-arcade"]',
      '[data-testid="mobile-pill-play"]',
    ],
  },
  {
    id: 'community',
    icon: 'users',
    badgeLabel: 'Topluluk & Blog',
    title: 'Topluluk & Blog',
    description:
      'Diğer YKS adaylarının strateji yazılarını, notlarını ve ücretsiz PDF paylaşımlarını keşfet.',
    selectors: [
      '[data-tour="community"]',
      '[data-testid="community-banner"]',
      '[data-testid="rail-tool-community-beta"]',
      '[data-testid="mobile-pill-community"]',
    ],
  },
] as const;

export function startAppTour(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('qm-start-tour'));
  }
}

export interface AppTourProps {
  open?: boolean;
  onClose?: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function isElementVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  return true;
}

function findVisibleTarget(selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const matches = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const visible = matches.find((el) => isElementVisible(el));
    if (visible) return visible;
  }
  return null;
}

function computeCardStyle(spot: SpotlightRect | null): CSSProperties | undefined {
  if (!spot || typeof window === 'undefined') return undefined;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardW = Math.min(376, vw - 24);
  const estCardH = 248;
  const pad = 12;
  const gap = 14;

  // On compact mobile viewports, if spotlight is near middle or oversized, keep card anchored cleanly
  if (vw < 640) {
    const spaceBelow = vh - (spot.top + spot.height) - pad;
    const spaceAbove = spot.top - pad;
    const left = Math.round((vw - cardW) / 2);

    if (spaceBelow >= estCardH + gap) {
      return { top: Math.round(spot.top + spot.height + gap), left };
    }
    if (spaceAbove >= estCardH + gap) {
      return { top: Math.max(pad, Math.round(spot.top - estCardH - gap)), left };
    }
    // Fallback to centered card on mobile when target occupies most of viewport
    return undefined;
  }

  // Desktop / tablet: if target is inside the left rail, place card smoothly to its right
  const rightRoom = vw - (spot.left + spot.width) - pad;
  if (spot.left < 280 && spot.width < 300 && rightRoom >= cardW + gap) {
    const top = Math.max(
      pad,
      Math.min(vh - estCardH - pad, Math.round(spot.top + spot.height / 2 - estCardH / 2)),
    );
    return {
      top,
      left: Math.round(spot.left + spot.width + gap),
    };
  }

  const centeredLeft = Math.max(
    pad,
    Math.min(vw - cardW - pad, Math.round(spot.left + spot.width / 2 - cardW / 2)),
  );
  const spaceBelow = vh - (spot.top + spot.height) - pad;
  const spaceAbove = spot.top - pad;

  if (spaceBelow >= estCardH + gap) {
    return {
      top: Math.round(spot.top + spot.height + gap),
      left: centeredLeft,
    };
  }
  if (spaceAbove >= estCardH + gap) {
    return {
      top: Math.max(pad, Math.round(spot.top - estCardH - gap)),
      left: centeredLeft,
    };
  }

  return undefined;
}

export function AppTour({ open: controlledOpen, onClose }: AppTourProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [spotRect, setSpotRect] = useState<SpotlightRect | null>(null);

  const isOpen = controlledOpen ?? internalOpen;
  const currentStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const closeTour = useCallback(() => {
    void setAppTourDone(true);
    setInternalOpen(false);
    setSpotRect(null);
    onClose?.();
  }, [onClose]);

  const handleNext = useCallback(() => {
    if (stepIndex >= TOUR_STEPS.length - 1) {
      closeTour();
    } else {
      setStepIndex((prev) => prev + 1);
    }
  }, [stepIndex, closeTour]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  // Listen to global `'qm-start-tour'` trigger (from Onboarding, Settings, or `?` topbar/rail icon)
  useEffect(() => {
    const onStart = () => {
      if (typeof window !== 'undefined' && window.location.hash.startsWith('#/review/session')) {
        navigate('#/review');
      }
      setStepIndex(0);
      setInternalOpen(true);
    };
    window.addEventListener('qm-start-tour', onStart);
    return () => window.removeEventListener('qm-start-tour', onStart);
  }, []);

  // Measure and spotlight target element whenever open or step changes
  const measureTarget = useCallback(() => {
    if (!isOpen) {
      setSpotRect(null);
      return;
    }
    const target = findVisibleTarget(currentStep.selectors);
    if (!target) {
      setSpotRect(null);
      return;
    }
    const rect = target.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // If element is offscreen vertically inside page content, scroll it gently into view
    if (rect.top < 12 || rect.bottom > vh - 12) {
      try {
        target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch {
        // ignore
      }
    }

    const refreshed = target.getBoundingClientRect();
    if (
      refreshed.bottom < 0 ||
      refreshed.top > vh ||
      refreshed.right < 0 ||
      refreshed.left > vw
    ) {
      setSpotRect(null);
      return;
    }

    const inset = 6;
    const clampedTop = Math.max(4, refreshed.top - inset);
    const clampedLeft = Math.max(4, refreshed.left - inset);
    const maxWidth = Math.max(24, vw - clampedLeft - 4);
    const maxHeight = Math.max(24, vh - clampedTop - 4);

    setSpotRect({
      top: clampedTop,
      left: clampedLeft,
      width: Math.min(maxWidth, refreshed.width + inset * 2),
      height: Math.min(maxHeight, refreshed.height + inset * 2),
    });
  }, [isOpen, currentStep]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    let rafId = window.requestAnimationFrame(measureTarget);
    const settleId = window.setTimeout(measureTarget, 240);

    const onViewportChange = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(measureTarget);
    };

    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleId);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [isOpen, measureTarget]);

  // Keyboard & hardware back support
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeTour();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const offBack = platform.onBack(() => {
      closeTour();
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      offBack();
    };
  }, [isOpen, closeTour, handleNext, handlePrev]);

  if (!isOpen) return null;

  const cardStyle = computeCardStyle(spotRect);
  const isCentered = !cardStyle;

  return (
    <div
      className="qm-tour-root"
      data-testid="app-tour"
      role="dialog"
      aria-modal="true"
      aria-label={`Uygulama turu: ${currentStep.title}`}
    >
      {/* Dimmed backdrop when no spotlight target is visible; spotlight box-shadow dims otherwise */}
      <div
        className="qm-tour-backdrop"
        style={spotRect ? { background: 'transparent' } : undefined}
        onClick={closeTour}
        aria-hidden="true"
      />

      {spotRect && (
        <div
          className="qm-tour-spotlight"
          aria-hidden="true"
          style={{
            top: `${spotRect.top}px`,
            left: `${spotRect.left}px`,
            width: `${spotRect.width}px`,
            height: `${spotRect.height}px`,
          }}
        />
      )}

      <div
        className={`qm-tour-card ${isCentered ? 'is-centered' : ''}`}
        style={cardStyle}
      >
        <div className="qm-tour-header">
          <span className="qm-tour-step-pill tabular" data-testid="tour-step-progress">
            {stepIndex + 1} / {TOUR_STEPS.length} · {currentStep.badgeLabel}
          </span>
          <button
            type="button"
            className="qm-tour-skip-btn"
            data-testid="tour-skip-btn"
            onClick={closeTour}
          >
            Turu Atla
          </button>
        </div>

        <div className="qm-tour-body-row">
          <span className="qm-tour-icon">
            <Icon name={currentStep.icon} size={20} />
          </span>
          <div className="qm-tour-copy">
            <h3 className="qm-tour-title">{currentStep.title}</h3>
            <p className="qm-tour-desc">{currentStep.description}</p>
          </div>
        </div>

        <div className="qm-tour-dots" aria-hidden="true">
          {TOUR_STEPS.map((s, idx) => (
            <span
              key={s.id}
              className={`qm-tour-dot ${idx === stepIndex ? 'active' : idx < stepIndex ? 'done' : ''}`}
            />
          ))}
        </div>

        <div className="qm-tour-footer">
          {!isFirst && (
            <Button
              variant="ghost"
              size="sm"
              data-testid="tour-prev-btn"
              onClick={handlePrev}
            >
              Geri
            </Button>
          )}
          <div className="qm-tour-footer-actions">
            <Button
              variant="primary"
              size="sm"
              icon={isLast ? 'check' : 'arrow-right'}
              data-testid="tour-next-btn"
              onClick={handleNext}
            >
              {isLast ? 'Turu Bitir' : 'İleri'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
