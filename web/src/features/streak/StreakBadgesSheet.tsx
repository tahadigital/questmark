import { useLiveQuery } from 'dexie-react-hooks';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import {
  computeEffectiveStreakSummary,
  emptyStreakState,
  getEffectiveStreakSummary,
  getNextMilestone,
  getTierForStreak,
  localDateKey,
  STREAK_TIERS,
} from '../../core/streak';
import type { StreakBadgeTier } from '../../core/types';
import { Badge, Button, Icon, ProgressBar, Sheet } from '../../ui';
import { computeActivitySummary } from '../review/StreakHeatmap';
import { dispatchPreviewStreakUpgrade } from './BadgeUpgradeModal';
import { StreakBadgeCrest } from './StreakBadgeCrest';
import './streak.css';

export interface StreakBadgesSheetProps {
  open: boolean;
  onClose: () => void;
}

const MILESTONE_TIERS: readonly StreakBadgeTier[] = STREAK_TIERS.filter(
  (t) => t.milestone >= 10,
);

const FALLBACK_SUMMARY = computeEffectiveStreakSummary(emptyStreakState());

export function StreakBadgesSheet({ open, onClose }: StreakBadgesSheetProps): JSX.Element {
  const data = useLiveQuery(
    async () => {
      const [summary, reviewLogs] = await Promise.all([
        getEffectiveStreakSummary(),
        db.reviewLogs.toArray(),
      ]);
      const reviewActivity = computeActivitySummary(reviewLogs);
      return { summary, reviewActivity };
    },
    [],
  );

  const summary = data?.summary ?? FALLBACK_SUMMARY;
  const fallbackStreak = data?.reviewActivity.currentStreak ?? 0;
  const fallbackLongest = data?.reviewActivity.longestStreak ?? 0;

  const displayStreak = Math.max(summary.displayStreak, fallbackStreak);
  const longestStreak = Math.max(summary.longestStreak, fallbackLongest, displayStreak);
  const activeTier = getTierForStreak(displayStreak);
  const nextMilestone = getNextMilestone(displayStreak);
  const daysToNext = nextMilestone
    ? Math.max(0, nextMilestone.milestone - displayStreak)
    : 0;

  const unlockedSet = new Set<number>(summary.unlockedMilestones);
  for (const tier of MILESTONE_TIERS) {
    if (longestStreak >= tier.milestone || displayStreak >= tier.milestone) {
      unlockedSet.add(tier.milestone);
    }
  }
  const unlockedCount = MILESTONE_TIERS.filter((t) => unlockedSet.has(t.milestone)).length;

  const handlePreviewMilestone = (tier: StreakBadgeTier) => {
    const prevStreak = Math.max(0, tier.milestone - 1);
    dispatchPreviewStreakUpgrade({
      prevStreak,
      nextStreak: tier.milestone,
      isFirstActivityToday: true,
      crossedMilestone: tier,
      prevTier: getTierForStreak(prevStreak),
      nextTier: tier,
      shieldSavedStreak: false,
      activityKind: 'review',
      date: localDateKey(),
    });
  };

  const handleGoSettings = () => {
    onClose();
    navigate('#/settings');
  };

  return (
    <Sheet open={open} onClose={onClose} title="Seri & Rozetler" snap="full">
      <div className="qm-badges-sheet-body" data-testid="streak-badges-sheet">
        {/* Active Streak Hero Card */}
        <section className="qm-badges-hero" aria-label="Aktif seri özeti">
          <div className="qm-badges-hero-top">
            <StreakBadgeCrest
              tier={activeTier}
              size={84}
              animated={displayStreak > 0}
            />
            <div className="qm-badges-hero-meta">
              <div className="qm-badges-hero-streak tabular" data-testid="sheet-current-streak">
                {displayStreak} gün seri
              </div>
              <div className="qm-badges-hero-tier">{activeTier.title}</div>
              <div className="qm-badges-hero-sub">{activeTier.subtitle}</div>
            </div>
          </div>

          <div className="qm-badges-stats-row">
            <div className="qm-badges-stat-pill tabular">
              <span>En Uzun Seri</span>
              <strong>{longestStreak} gün</strong>
            </div>
            <div className="qm-badges-stat-pill tabular">
              <span>Açılan Rozet</span>
              <strong>
                {unlockedCount} / {MILESTONE_TIERS.length}
              </strong>
            </div>
          </div>

          {/* Weekly Streak Shield Status */}
          <div
            className={`qm-badges-shield-card ${summary.shieldAvailableThisWeek ? 'is-active' : 'is-used'}`}
            data-testid="streak-shield-status"
          >
            <Icon name="shield" size={18} />
            <div className="qm-badges-shield-text">
              <strong>
                {summary.shieldAvailableThisWeek
                  ? 'Haftalık Seri Kalkanı: Aktif (1/1)'
                  : 'Haftalık Seri Kalkanı: Bu hafta kullanıldı'}
              </strong>
              <span>
                {summary.shieldWouldSaveToday
                  ? 'Bugün tek bir aktivite tamamlarsan kalkanın dünkü boşluğu koruyacak.'
                  : summary.shieldAvailableThisWeek
                    ? 'Haftada 1 gün kaçırsan bile serin bozulmadan devam eder.'
                    : 'Pazartesi günü yeni haftalık kalkanın otomatik yenilenir.'}
              </span>
            </div>
          </div>

          {/* Next Milestone Countdown */}
          <div className="qm-badges-next-box">
            {nextMilestone ? (
              <>
                <div className="qm-badges-next-head tabular">
                  <span>
                    Sıradaki: <strong>{nextMilestone.title} ({nextMilestone.milestone} gün)</strong>
                  </span>
                  <strong>{daysToNext} gün kaldı</strong>
                </div>
                <ProgressBar
                  value={Math.min(displayStreak, nextMilestone.milestone)}
                  max={nextMilestone.milestone}
                  ariaLabel={`${nextMilestone.milestone} gün rozeti ilerlemesi`}
                />
              </>
            ) : (
              <div className="qm-badges-next-head">
                <span>
                  <strong>Elmas Zirve ·</strong> Tüm kilometre taşı rozetlerini açtın!
                </span>
                <Badge tone="success">Tamamlandı</Badge>
              </div>
            )}
          </div>
        </section>

        {/* 6 Milestone Badges Grid (10, 30, 50, 100, 150, 200 gün) */}
        <section aria-label="Kilometre taşı rozetleri">
          <h3 className="qm-badges-section-title">
            <span>Kilometre Taşı Rozetleri</span>
            <Badge tone="neutral" className="tabular">
              {unlockedCount}/{MILESTONE_TIERS.length}
            </Badge>
          </h3>
        </section>

        <div className="qm-badges-grid" data-testid="streak-milestones-grid">
          {MILESTONE_TIERS.map((tier) => {
            const unlocked = unlockedSet.has(tier.milestone);
            const progressDays = Math.min(displayStreak, tier.milestone);
            return (
              <div
                key={tier.id}
                className={`qm-badge-tile ${unlocked ? 'is-unlocked' : 'is-locked'}`}
                style={{
                  ['--tile-from' as string]: tier.gradientFrom,
                  ['--tile-to' as string]: tier.gradientTo,
                  ['--tile-accent' as string]: tier.accent,
                }}
                data-testid={`streak-badge-card-${tier.milestone}`}
                data-unlocked={unlocked ? 'true' : 'false'}
              >
                <StreakBadgeCrest
                  tier={tier}
                  size={68}
                  locked={!unlocked}
                  animated={unlocked}
                />
                <span className="qm-badge-tile-days tabular">{tier.milestone} Gün</span>
                <h4 className="qm-badge-tile-title">{tier.title}</h4>

                {unlocked ? (
                  <button
                    type="button"
                    className="qm-badge-preview-btn"
                    onClick={() => handlePreviewMilestone(tier)}
                    data-testid={`preview-milestone-${tier.milestone}`}
                  >
                    <Icon name="sparkles" size={13} />
                    <span>Açıldı · Animasyonu İzle</span>
                  </button>
                ) : (
                  <div className="qm-badge-tile-progress">
                    <span className="qm-badge-tile-progress-label tabular">
                      {progressDays} / {tier.milestone} gün
                    </span>
                    <ProgressBar
                      value={progressDays}
                      max={tier.milestone}
                      ariaLabel={`${tier.title} ilerlemesi`}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Short Calm Footer */}
        <footer className="qm-badges-footer-card">
          <p>
            <strong>Seriyi hangi aktiviteler artırır?</strong> Soru Tekrarı, Konu Testi,
            Mini Deneme, Mini Oyun, ≥5 dk Kronometre/Odak veya Program Görevi.
          </p>
          <div className="qm-badges-footer-actions">
            <Button
              variant="ghost"
              size="sm"
              icon="bell"
              onClick={handleGoSettings}
              data-testid="streak-settings-link"
            >
              Hatırlatma Bildirimlerini Ayarla
            </Button>
          </div>
        </footer>
      </div>
    </Sheet>
  );
}
