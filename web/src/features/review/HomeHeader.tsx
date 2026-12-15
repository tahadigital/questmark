import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/router';
import type { XpSummary } from '../../core/quests';
import { playSound, triggerHaptic } from '../../core/sound';
import { getEffectiveStreakSummary, getTierForStreak } from '../../core/streak';
import { daysUntil, formatTrDate } from '../../core/time';
import type { Settings } from '../../core/types';
import { Icon, InfoTip, Sheet } from '../../ui';
import { StreakBadgeCrest, StreakBadgesSheet } from '../streak';
import { StreakHeatmap, type ActivitySummary } from './StreakHeatmap';

export interface HomeHeaderProps {
  settings: Settings;
  activity: ActivitySummary;
  totalQuestions: number;
  xp: XpSummary;
}

function greetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 18) return 'Tekrar';
  return 'İyi akşamlar';
}

export function HomeHeader({
  settings,
  activity,
  totalQuestions,
  xp,
}: HomeHeaderProps): JSX.Element {
  const [badgesOpen, setBadgesOpen] = useState(false);
  const [heatmapOpen, setHeatmapOpen] = useState(false);
  const streakSummary = useLiveQuery(() => getEffectiveStreakSummary(), []);

  const displayStreak = Math.max(streakSummary?.displayStreak ?? 0, activity.currentStreak);
  const longestStreak = Math.max(
    streakSummary?.longestStreak ?? 0,
    activity.longestStreak,
    displayStreak,
  );
  const displayTier = getTierForStreak(displayStreak);
  const shieldAvailable = streakSummary?.shieldAvailableThisWeek ?? true;

  const remainingDays = daysUntil(settings.examDate);
  const dailyGoal = Math.max(1, settings.dailyGoal || 20);
  const ratio = Math.min(1, activity.todayCount / dailyGoal);
  const goalDone = activity.todayCount >= dailyGoal;

  const radius = 25;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  const greeting = greetingForHour(new Date().getHours());
  const infoText =
    totalQuestions > 0
      ? `${totalQuestions} aktif soru · Hedef ${dailyGoal} kart · Seviye ${xp.level} (${xp.totalXp} XP) · Rekor ${longestStreak} gün.`
      : 'Hatalı sorularını ekle, aralıklı aktif tekrarla kalıcı öğren.';

  return (
    <>
      <header className="qm-home-header qm-fade-in">
        <div className="qm-home-header-top">
          <div className="qm-home-greeting">
            <div className="qm-home-title-row">
              <h1 className="qm-home-title">{greeting}</h1>
              <InfoTip title="Tekrar" text={infoText} />
            </div>

            <div className="qm-home-kicker">
              <button
                type="button"
                className={`qm-streak-pill qm-streak-pill-btn qm-press tabular ${displayStreak > 0 ? 'is-hot' : ''}`}
                data-testid="home-streak-pill"
                data-tour="streak"
                onClick={() => {
                  playSound('tap');
                  triggerHaptic('light');
                  setBadgesOpen(true);
                }}
                aria-label={`${displayStreak} gün seri`}
              >
                <span className={displayStreak > 0 ? 'qm-flame-live' : undefined}>
                  {displayStreak > 0 ? (
                    <StreakBadgeCrest tier={displayTier} size={17} />
                  ) : (
                    <Icon name="flame" size={13} />
                  )}
                </span>
                <span>{displayStreak} gün</span>
                {shieldAvailable && (
                  <span className="qm-streak-pill-shield" aria-label="Seri kalkanı aktif">
                    <Icon name="shield" size={11} />
                  </span>
                )}
              </button>

              <button
                type="button"
                className="qm-xp-pill qm-press tabular"
                data-testid="home-xp-pill"
                onClick={() => {
                  playSound('tap');
                  navigate('#/account/activity');
                }}
                aria-label={`Seviye ${xp.level}, ${xp.todayXp} XP`}
              >
                <Icon name="zap" size={13} />
                <span>{xp.todayXp} XP</span>
                <span className="qm-xp-pill-lvl">Sv.{xp.level}</span>
              </button>

              <button
                type="button"
                className="qm-countdown-pill qm-press tabular"
                onClick={() => {
                  playSound('tap');
                  navigate('#/account/settings/general');
                }}
                title={formatTrDate(settings.examDate, 'long')}
              >
                <Icon name="clock" size={13} />
                <span>
                  {remainingDays > 0
                    ? `YKS ${remainingDays}g`
                    : remainingDays === 0
                      ? 'YKS Günü'
                      : 'Tarih Seç'}
                </span>
              </button>
            </div>
          </div>

          <button
            type="button"
            className={`qm-goal-ring qm-press ${goalDone ? 'done' : ''}`}
            onClick={() => {
              playSound('tap');
              setHeatmapOpen(true);
            }}
            aria-label={`Günlük hedef: ${activity.todayCount} / ${dailyGoal}`}
            data-testid="home-goal-ring"
          >
            <svg width="66" height="66" viewBox="0 0 66 66">
              <circle cx="33" cy="33" r={radius} className="qm-goal-ring-bg" />
              <circle
                cx="33"
                cy="33"
                r={radius}
                className="qm-goal-ring-fill"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 33 33)"
              />
            </svg>
            <div className="qm-goal-ring-text tabular">
              <strong>{activity.todayCount}</strong>
              <span>/{dailyGoal}</span>
            </div>
          </button>
        </div>
      </header>

      <StreakBadgesSheet open={badgesOpen} onClose={() => setBadgesOpen(false)} />

      <Sheet
        open={heatmapOpen}
        onClose={() => setHeatmapOpen(false)}
        title="Çalışma Haritası"
      >
        <div className="qm-heatmap-sheet">
          <div className="qm-heatmap-stats-row tabular">
            <div className="qm-heatmap-stat">
              <strong>{activity.todayCount}</strong>
              <span>Bugün</span>
            </div>
            <div className="qm-heatmap-stat">
              <strong>{displayStreak}</strong>
              <span>Seri</span>
            </div>
            <div className="qm-heatmap-stat">
              <strong>{longestStreak}</strong>
              <span>Rekor</span>
            </div>
          </div>

          <div className="qm-home-heatmap-row">
            <div className="qm-home-heatmap-meta">
              <span>Son 17 hafta</span>
              <span className="qm-heatmap-legend">
                <span>Az</span>
                <span className="qm-legend-box lvl-0" />
                <span className="qm-legend-box lvl-1" />
                <span className="qm-legend-box lvl-2" />
                <span className="qm-legend-box lvl-3" />
                <span className="qm-legend-box lvl-4" />
                <span>Çok</span>
              </span>
            </div>
            <StreakHeatmap byDay={activity.byDay} />
          </div>
        </div>
      </Sheet>
    </>
  );
}
