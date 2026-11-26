import { navigate } from '../../app/router';
import { daysUntil, formatTrDate } from '../../core/time';
import type { Settings } from '../../core/types';
import { Card, Icon } from '../../ui';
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

            <span className="qm-streak-pill tabular" title={`En uzun seri: ${activity.longestStreak} gün`}>
              <Icon name="flame" size={13} />
              <span>{activity.currentStreak} gün seri</span>
            </span>
          </div>

          <h1 className="qm-page-title">{greeting}</h1>
          <p className="qm-page-subtitle">
            {totalQuestions > 0
              ? `Kasanda ${totalQuestions} aktif soru var. Günlük hedefin ${dailyGoal} kart.`
              : 'Hatalı sorularını ekle, FSRS + Kör Nokta ile kalıcı öğren.'}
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
  );
}
