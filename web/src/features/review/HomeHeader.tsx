import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/router';
import { detectCurriculumSystem } from '../../core/settings';
import { getEffectiveStreakSummary, getTierForStreak } from '../../core/streak';
import { daysUntil, formatTrDate } from '../../core/time';
import type { Settings } from '../../core/types';
import { Card, Icon } from '../../ui';
import { StreakBadgeCrest, StreakBadgesSheet } from '../streak';
import { StreakHeatmap, type ActivitySummary } from './StreakHeatmap';

export interface HomeHeaderProps {
  settings: Settings;
  activity: ActivitySummary;
  totalQuestions: number;
}

function greetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 18) return 'İyi çalışmalar';
  return 'İyi akşamlar';
}

export function HomeHeader({ settings, activity, totalQuestions }: HomeHeaderProps): JSX.Element {
  const [badgesOpen, setBadgesOpen] = useState(false);
  const streakSummary = useLiveQuery(() => getEffectiveStreakSummary(), []);

  const displayStreak = Math.max(streakSummary?.displayStreak ?? 0, activity.currentStreak);
  const longestStreak = Math.max(
    streakSummary?.longestStreak ?? 0,
    activity.longestStreak,
    displayStreak,
  );
  const displayTier = getTierForStreak(displayStreak);
  const shieldAvailable = streakSummary?.shieldAvailableThisWeek ?? true;

  const curriculumSystem = detectCurriculumSystem(settings.yksYear, settings.curriculumOverride);
  const yksYear = settings.yksYear ?? 2027;
  const cohortLabel = `YKS ${yksYear} · ${curriculumSystem === 'maarif' ? 'Maarif' : 'Klasik'}`;

  const remainingDays = daysUntil(settings.examDate);
  const dailyGoal = Math.max(1, settings.dailyGoal || 20);
  const ratio = Math.min(1, activity.todayCount / dailyGoal);
  const goalDone = activity.todayCount >= dailyGoal;

  // SVG progress ring geometry
  const radius = 25;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  const greeting = greetingForHour(new Date().getHours());

  return (
    <>
      <Card className="qm-home-header">
        <div className="qm-home-header-top">
          <div className="qm-home-greeting">
            <div className="qm-home-kicker">
              <button
                type="button"
                className="qm-countdown-pill"
                onClick={() => navigate('#/settings')}
                title={`YKS tarihi: ${formatTrDate(settings.examDate, 'long')} — değiştirmek için dokun`}
              >
                <Icon name="clock" size={13} />
                <span className="tabular">
                  {remainingDays > 0
                    ? `YKS'ye ${remainingDays} gün`
                    : remainingDays === 0
                      ? 'YKS Günü — Başarılar!'
                      : 'YKS Tarihini Güncelle'}
                </span>
              </button>

              <button
                type="button"
                className="qm-streak-pill qm-streak-pill-btn tabular"
                data-testid="home-streak-pill"
                data-tour="streak"
                onClick={() => setBadgesOpen(true)}
                title={`En uzun seri: ${longestStreak} gün · Rozetleri görmek için dokun`}
              >
                {displayStreak > 0 ? (
                  <StreakBadgeCrest tier={displayTier} size={18} />
                ) : (
                  <Icon name="flame" size={13} />
                )}
                <span>{displayStreak} gün seri</span>
                {shieldAvailable && (
                  <span
                    className="qm-streak-pill-shield"
                    aria-label="Haftalık Seri Kalkanı aktif"
                  >
                    <Icon name="shield" size={12} />
                  </span>
                )}
              </button>

              <button
                type="button"
                className={`qm-cohort-pill ${curriculumSystem === 'maarif' ? 'is-maarif' : ''}`}
                data-testid="home-cohort-pill"
                onClick={() => navigate('#/curriculum')}
                title={
                  curriculumSystem === 'maarif'
                    ? 'Türkiye Yüzyılı Maarif Modeli — Konu takibine git'
                    : 'Klasik MEB Müfredatı — Konu takibine git'
                }
              >
                <Icon name="book-open" size={12} />
                <span>{cohortLabel}</span>
              </button>
            </div>

            <h1 className="qm-page-title">{greeting}</h1>
            <p className="qm-page-subtitle">
              {totalQuestions > 0
                ? `${totalQuestions} aktif soru · Hedef ${dailyGoal} kart`
                : 'Sorularını ekle, aktif tekrarla öğren.'}
            </p>
          </div>

          {/* Daily Goal SVG Progress Ring */}
          <div
            className={`qm-goal-ring ${goalDone ? 'done' : ''}`}
            aria-label={`Günlük hedef: ${activity.todayCount} / ${dailyGoal} kart`}
          >
            <svg width="64" height="64" viewBox="0 0 64 64">
              <circle cx="32" cy="32" r={radius} className="qm-goal-ring-bg" />
              <circle
                cx="32"
                cy="32"
                r={radius}
                className="qm-goal-ring-fill"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 32 32)"
              />
            </svg>
            <div className="qm-goal-ring-text tabular">
              <strong>{activity.todayCount}</strong>
              <span>/{dailyGoal}</span>
            </div>
          </div>
        </div>

        {/* 17-week Streak Heatmap */}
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
      </Card>

      <StreakBadgesSheet open={badgesOpen} onClose={() => setBadgesOpen(false)} />
    </>
  );
}
