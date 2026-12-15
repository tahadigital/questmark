import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { on } from '../../core/events';
import { platform } from '../../core/platform';
import { useSettings } from '../../core/settings';
import { playSound, triggerHaptic } from '../../core/sound';
import {
  getNextMilestone,
  getTierForStreak,
  localDateKey,
  STREAK_MILESTONES,
  STREAK_TIERS,
} from '../../core/streak';
import type {
  StreakActivityKind,
  StreakBadgeTier,
  StreakUpgradeEvent,
} from '../../core/types';
import { Button, ConfettiBurst, Icon, IconButton, ProgressBar } from '../../ui';
import { StreakBadgeCrest } from './StreakBadgeCrest';
import './streak.css';

export const STREAK_PREVIEW_EVENT = 'qm-preview-streak-upgrade';

export interface BadgeUpgradeModalProps {
  previewEvent?: StreakUpgradeEvent | null;
  onPreviewClose?: () => void;
}

export interface StreakPreviewEventDetail extends Partial<StreakUpgradeEvent> {
  milestone?: number;
}

export function dispatchPreviewStreakUpgrade(
  detail: StreakUpgradeEvent | StreakPreviewEventDetail,
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(STREAK_PREVIEW_EVENT, { detail }));
}

function normalizePreviewDetail(raw: unknown): StreakUpgradeEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as StreakPreviewEventDetail;

  const requestedMilestone =
    typeof d.milestone === 'number' && Number.isFinite(d.milestone)
      ? Math.floor(d.milestone)
      : d.crossedMilestone?.milestone;

  const matchedMilestoneTier: StreakBadgeTier | null =
    requestedMilestone !== undefined
      ? STREAK_TIERS.find((t) => t.milestone === requestedMilestone) ?? null
      : null;

  const nextStreak =
    typeof d.nextStreak === 'number' && Number.isFinite(d.nextStreak)
      ? Math.max(1, Math.floor(d.nextStreak))
      : matchedMilestoneTier
        ? Math.max(1, matchedMilestoneTier.milestone)
        : 1;

  const prevStreak =
    typeof d.prevStreak === 'number' && Number.isFinite(d.prevStreak)
      ? Math.max(0, Math.floor(d.prevStreak))
      : Math.max(0, nextStreak - 1);

  let crossedMilestone: StreakBadgeTier | null =
    d.crossedMilestone !== undefined ? d.crossedMilestone : matchedMilestoneTier;

  if (d.crossedMilestone === undefined && crossedMilestone === null) {
    for (const m of STREAK_MILESTONES) {
      if (prevStreak < m && nextStreak >= m) {
        crossedMilestone = STREAK_TIERS.find((t) => t.milestone === m) ?? null;
      }
    }
  }

  const prevTier = d.prevTier ?? getTierForStreak(prevStreak);
  const nextTier = d.nextTier ?? crossedMilestone ?? getTierForStreak(nextStreak);
  const activityKind: StreakActivityKind = d.activityKind ?? 'review';

  return {
    prevStreak,
    nextStreak,
    isFirstActivityToday: d.isFirstActivityToday ?? true,
    crossedMilestone,
    prevTier,
    nextTier,
    shieldSavedStreak: Boolean(d.shieldSavedStreak),
    activityKind,
    date: typeof d.date === 'string' && d.date.length === 10 ? d.date : localDateKey(),
  };
}

interface ConfettiSpec {
  id: number;
  dx: number;
  dy: number;
  rot: number;
  delay: number;
  size: number;
  shape: 'dot' | 'pill' | 'diamond';
  colorIdx: 0 | 1 | 2 | 3;
}

const CONFETTI_PIECES: readonly ConfettiSpec[] = [
  { id: 0, dx: -118, dy: -94, rot: 220, delay: 0, size: 8, shape: 'diamond', colorIdx: 0 },
  { id: 1, dx: -76, dy: -124, rot: -180, delay: 30, size: 7, shape: 'pill', colorIdx: 1 },
  { id: 2, dx: -28, dy: -136, rot: 140, delay: 50, size: 6, shape: 'dot', colorIdx: 2 },
  { id: 3, dx: 24, dy: -134, rot: -210, delay: 20, size: 8, shape: 'diamond', colorIdx: 3 },
  { id: 4, dx: 78, dy: -120, rot: 250, delay: 40, size: 7, shape: 'pill', colorIdx: 0 },
  { id: 5, dx: 122, dy: -88, rot: -160, delay: 10, size: 8, shape: 'diamond', colorIdx: 1 },
  { id: 6, dx: 138, dy: -30, rot: 190, delay: 65, size: 6, shape: 'dot', colorIdx: 2 },
  { id: 7, dx: 132, dy: 28, rot: -240, delay: 35, size: 7, shape: 'pill', colorIdx: 3 },
  { id: 8, dx: 102, dy: 82, rot: 170, delay: 55, size: 8, shape: 'diamond', colorIdx: 0 },
  { id: 9, dx: 52, dy: 108, rot: -150, delay: 25, size: 6, shape: 'dot', colorIdx: 1 },
  { id: 10, dx: -48, dy: 110, rot: 210, delay: 45, size: 7, shape: 'pill', colorIdx: 2 },
  { id: 11, dx: -100, dy: 84, rot: -200, delay: 15, size: 8, shape: 'diamond', colorIdx: 3 },
  { id: 12, dx: -134, dy: 30, rot: 165, delay: 60, size: 6, shape: 'dot', colorIdx: 0 },
  { id: 13, dx: -138, dy: -28, rot: -190, delay: 30, size: 7, shape: 'pill', colorIdx: 1 },
  { id: 14, dx: -56, dy: -82, rot: 280, delay: 75, size: 5, shape: 'dot', colorIdx: 3 },
  { id: 15, dx: 58, dy: -80, rot: -270, delay: 80, size: 5, shape: 'dot', colorIdx: 2 },
  { id: 16, dx: 84, dy: 36, rot: 130, delay: 70, size: 6, shape: 'diamond', colorIdx: 1 },
  { id: 17, dx: -82, dy: 38, rot: -145, delay: 70, size: 6, shape: 'diamond', colorIdx: 0 },
];

const ACTIVITY_LABELS: Record<StreakActivityKind, string> = {
  review: 'Soru Tekrarı',
  mini_exam: 'Mini Deneme',
  topic_quiz: 'Konu Testi',
  game: 'Mini Oyun',
  stopwatch: 'Ders Kronometresi',
  focus: 'Odak Kronometresi',
  plan_block: 'Program Görevi',
};

function StarburstRays({
  from,
  to,
}: {
  from: string;
  to: string;
}): JSX.Element {
  const uid = useId().replace(/:/g, '');
  const gradId = `qm-rays-${uid}`;
  const rays = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

  return (
    <svg
      viewBox="0 0 200 200"
      className="qm-streak-starburst"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={to} stopOpacity="0.65" />
          <stop offset="55%" stopColor={from} stopOpacity="0.22" />
          <stop offset="100%" stopColor={from} stopOpacity="0" />
        </radialGradient>
      </defs>
      {rays.map((deg) => (
        <polygon
          key={deg}
          points="100,100 94,6 106,6"
          fill={`url(#${gradId})`}
          transform={`rotate(${deg} 100 100)`}
        />
      ))}
    </svg>
  );
}

export function BadgeUpgradeModal({
  previewEvent = null,
  onPreviewClose,
}: BadgeUpgradeModalProps): JSX.Element | null {
  const settings = useSettings();
  const [liveEvent, setLiveEvent] = useState<StreakUpgradeEvent | null>(null);
  const [runKey, setRunKey] = useState<number>(0);
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    setOsReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const motionOffAttr =
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-motion') === 'off';

  const reduceMotion =
    motionOffAttr ||
    settings.personalization?.motion === 'off' ||
    settings.reduceMotion === true ||
    (settings.reduceMotion === 'system' && osReducedMotion);

  // Subscribe to global 'streak:upgraded' events from streakEngine
  useEffect(() => {
    return on('streak:upgraded', (ev) => {
      setLiveEvent(ev);
      setRunKey((k) => k + 1);
    });
  }, []);

  // Subscribe to window custom event 'qm-preview-streak-upgrade' for Badges Sheet & E2E previews
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      const normalized = normalizePreviewDetail(detail);
      if (normalized) {
        setLiveEvent(normalized);
        setRunKey((k) => k + 1);
      }
    };
    window.addEventListener(STREAK_PREVIEW_EVENT, handler);
    return () => window.removeEventListener(STREAK_PREVIEW_EVENT, handler);
  }, []);

  // Bump runKey whenever controlled previewEvent changes to a new object
  useEffect(() => {
    if (previewEvent) {
      setRunKey((k) => k + 1);
    }
  }, [previewEvent]);

  const activeEvent = previewEvent ?? liveEvent;
  const isSpecial = Boolean(activeEvent?.crossedMilestone);

  const [stage, setStage] = useState<'charging' | 'evolved'>('evolved');
  const [displayCount, setDisplayCount] = useState<number>(activeEvent?.nextStreak ?? 0);

  const handleClose = useCallback(() => {
    setLiveEvent(null);
    onPreviewClose?.();
  }, [onPreviewClose]);

  // Escape key (capture phase so topmost modal closes before underlying Sheet) & Android hardware back
  useEffect(() => {
    if (!activeEvent) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    const offBack = platform.onBack(() => {
      handleClose();
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      offBack();
    };
  }, [activeEvent, handleClose]);

  // Orchestrate Stage 1 (0-650ms) -> Stage 2 (650ms+) evolution & counter roll
  useEffect(() => {
    if (!activeEvent) return;

    const target = activeEvent.nextStreak;
    const start = activeEvent.prevStreak;

    if (reduceMotion) {
      setStage('evolved');
      setDisplayCount(target);
      playSound('celebrate');
      triggerHaptic('success');
      if (settings.haptics) {
        platform.haptic('success');
      }
      return;
    }

    let stageTimer: number | null = null;
    let rafId: number | null = null;

    if (activeEvent.crossedMilestone) {
      setStage('charging');
      setDisplayCount(start);
      playSound('pop');
      triggerHaptic('light');
      if (settings.haptics) {
        platform.haptic('light');
      }

      stageTimer = window.setTimeout(() => {
        setStage('evolved');
        setDisplayCount(target);
        playSound('celebrate');
        triggerHaptic('success');
        if (settings.haptics) {
          platform.haptic('success');
        }
      }, 650);
    } else {
      setStage('evolved');
      playSound('celebrate');
      triggerHaptic('success');
      if (settings.haptics) {
        platform.haptic('success');
      }

      if (start === target) {
        setDisplayCount(target);
      } else {
        setDisplayCount(start);
        const startedAt = performance.now();
        const duration = 420;
        const tick = (now: number) => {
          const progress = Math.min(1, (now - startedAt) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          const nextVal = Math.round(start + (target - start) * eased);
          setDisplayCount(nextVal);
          if (progress < 1) {
            rafId = window.requestAnimationFrame(tick);
          } else {
            setDisplayCount(target);
          }
        };
        rafId = window.requestAnimationFrame(tick);
      }
    }

    return () => {
      if (stageTimer !== null) window.clearTimeout(stageTimer);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [activeEvent, runKey, reduceMotion, settings.haptics]);

  const confettiPalette = useMemo(() => {
    const tier = activeEvent?.crossedMilestone ?? activeEvent?.nextTier;
    if (!tier) return ['#F97316', '#F59E0B', '#2F7A6B', '#FFFFFF'];
    return [tier.gradientFrom, tier.gradientTo, tier.accent, '#F8FAFC'];
  }, [activeEvent]);

  if (!activeEvent) return null;

  const crossed = activeEvent.crossedMilestone;
  const activeTier = crossed ?? activeEvent.nextTier;
  const nextMilestone = getNextMilestone(activeEvent.nextStreak);
  const daysRemaining = nextMilestone
    ? Math.max(0, nextMilestone.milestone - activeEvent.nextStreak)
    : 0;

  const tierClass = crossed ? `qm-milestone-tier-${crossed.milestone}` : '';
  const showingEvolved = !isSpecial || stage === 'evolved';

  const kickerText = crossed
    ? `${crossed.milestone} Gün`
    : activeEvent.shieldSavedStreak
      ? 'Kalkan Aktif'
      : 'Seri +1';

  const headingText = crossed
    ? crossed.title
    : activeEvent.nextStreak === 1
      ? 'İlk Kıvılcım'
      : activeEvent.nextTier.title;

  const subtitleText = crossed
    ? stage === 'charging'
      ? `${activeEvent.prevStreak} → ${activeEvent.nextStreak} gün`
      : 'Yeni Rozet'
    : activeEvent.shieldSavedStreak
      ? 'Seri Korundu'
      : ACTIVITY_LABELS[activeEvent.activityKind] ?? 'Çalışma';

  const progressCurrent = nextMilestone
    ? Math.min(activeEvent.nextStreak, nextMilestone.milestone)
    : 1;
  const progressMax = nextMilestone ? nextMilestone.milestone : 1;

  return (
    <div
      className={`qm-streak-modal-backdrop ${tierClass} ${reduceMotion ? 'is-reduced-motion' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="qm-streak-upgrade-heading"
      data-testid="badge-upgrade-modal"
      data-milestone={crossed ? String(crossed.milestone) : undefined}
      data-special-upgrade={crossed ? 'true' : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        key={runKey}
        className={`qm-streak-modal-card ${isSpecial ? 'is-special' : ''} ${tierClass} ${reduceMotion ? 'is-reduced-motion' : ''}`}
        style={{
          ['--tier-from' as string]: activeTier.gradientFrom,
          ['--tier-to' as string]: activeTier.gradientTo,
          ['--tier-accent' as string]: activeTier.accent,
        }}
      >
        <div className="qm-streak-modal-aura" aria-hidden="true" />
        <ConfettiBurst active={!reduceMotion && showingEvolved} count={isSpecial ? 32 : 18} />

        <div className="qm-streak-modal-close">
          <IconButton icon="x" label="Kapat" onClick={handleClose} />
        </div>

        <span className="qm-streak-modal-kicker">
          <Icon
            name={
              crossed
                ? 'award'
                : activeEvent.shieldSavedStreak
                  ? 'shield'
                  : 'flame'
            }
            size={14}
          />
          <span>{kickerText}</span>
        </span>

        {/* Animated Emblem Stage */}
        <div className="qm-streak-stage" data-stage={stage}>
          {isSpecial && stage === 'charging' && !reduceMotion && (
            <>
              <span className="qm-streak-energy-ring" aria-hidden="true" />
              <span className="qm-streak-energy-ring ring-delay" aria-hidden="true" />
              <div className="qm-streak-crest-charging">
                <StreakBadgeCrest tier={activeEvent.prevTier} size={114} />
              </div>
            </>
          )}

          {isSpecial && showingEvolved && (
            <>
              {!reduceMotion && (
                <>
                  <StarburstRays
                    from={activeTier.gradientFrom}
                    to={activeTier.gradientTo}
                  />
                  <span className="qm-streak-shockwave" aria-hidden="true" />
                  <div className="qm-confetti-layer" aria-hidden="true">
                    {CONFETTI_PIECES.map((p) => (
                      <span
                        key={p.id}
                        className={`qm-confetti-piece shape-${p.shape}`}
                        style={{
                          ['--dx' as string]: `${p.dx}px`,
                          ['--dy' as string]: `${p.dy}px`,
                          ['--rot' as string]: `${p.rot}deg`,
                          ['--p-delay' as string]: `${p.delay}ms`,
                          ['--p-size' as string]: `${p.size}px`,
                          ['--p-color' as string]: confettiPalette[p.colorIdx],
                        }}
                      />
                    ))}
                  </div>
                </>
              )}
              <div className="qm-streak-crest-evolved">
                <StreakBadgeCrest
                  tier={activeTier}
                  size={132}
                  animated={!reduceMotion}
                />
              </div>
            </>
          )}

          {!isSpecial && (
            <div className="qm-streak-crest-enter">
              <StreakBadgeCrest
                tier={activeTier}
                size={112}
                animated={!reduceMotion}
              />
            </div>
          )}
        </div>

        {/* Special Milestone Leap Pill (e.g. 9 → 10) */}
        {isSpecial && (
          <div className="qm-streak-leap-pill tabular" data-testid="streak-milestone-leap">
            <span>{activeEvent.prevStreak}</span>
            <Icon name="arrow-right" size={13} />
            <span>{activeEvent.nextStreak} gün</span>
          </div>
        )}

        {/* Rolling Day Counter */}
        <div className="qm-streak-count-row tabular" data-testid="streak-upgrade-count">
          <span className="qm-streak-count-num">{displayCount}</span>
          <span className="qm-streak-count-unit">gün seri</span>
          <span className="qm-streak-delta-badge">+1</span>
        </div>

        <h2
          id="qm-streak-upgrade-heading"
          className={`qm-streak-modal-title ${crossed ? 'is-metallic' : ''}`}
        >
          {headingText}
        </h2>

        <p className="qm-streak-modal-sub">{subtitleText}</p>

        {activeEvent.shieldSavedStreak && (
          <div className="qm-streak-shield-banner" data-testid="streak-shield-saved-banner">
            <Icon name="shield" size={16} />
            <span>Seri Kalkanı korudu (1/1)</span>
          </div>
        )}

        {/* Progress Toward Next Milestone */}
        <div className="qm-streak-progress-box">
          {nextMilestone ? (
            <>
              <div className="qm-streak-progress-head tabular">
                <span>
                  <strong>{nextMilestone.milestone} güne</strong> {daysRemaining} gün
                </span>
                <span>
                  {activeEvent.nextStreak}/{nextMilestone.milestone}
                </span>
              </div>
              <ProgressBar
                value={progressCurrent}
                max={progressMax}
                ariaLabel={`${nextMilestone.milestone} gün rozeti ilerlemesi`}
              />
            </>
          ) : (
            <div className="qm-streak-progress-head">
              <strong>Elmas Zirve</strong>
              <Icon name="trophy" size={15} />
            </div>
          )}
        </div>

        <div className="qm-streak-modal-actions">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={handleClose}
            data-testid="streak-upgrade-close-btn"
          >
            Devam Et
          </Button>
        </div>
      </div>
    </div>
  );
}
