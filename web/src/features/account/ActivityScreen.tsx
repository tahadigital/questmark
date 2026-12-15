import { useEffect, useState } from 'react';
import { navigate } from '../../app/router';
import { useDailyQuests } from '../../core/quests';
import { formatTrDate } from '../../core/time';
import {
  Button,
  Card,
  Icon,
  InfoTip,
  PageHeader,
  QuestMascot,
  SegmentedControl,
  type IconName,
} from '../../ui';
import {
  formatStudyMinutes,
  useActivityStats,
  type ActivityDayPoint,
  type ActivityPeriod,
} from './activityStats';
import { useAnimatedNumber } from './useAnimatedNumber';
import './account.css';

interface MetricCardProps {
  label: string;
  valueText: string;
  icon: IconName;
  tone: string;
  info: string;
  testId: string;
}

function MetricCard({ label, valueText, icon, tone, info, testId }: MetricCardProps): JSX.Element {
  return (
    <div
      className="qm-act-metric-card"
      style={{ ['--metric-tone' as string]: tone }}
      data-testid={testId}
    >
      <div className="qm-act-metric-top">
        <span className="qm-act-metric-label">
          <Icon name={icon} size={15} className="qm-act-metric-icon" />
          {label}
        </span>
        <InfoTip text={info} size={15} />
      </div>
      <div className="qm-act-metric-value tabular">{valueText}</div>
    </div>
  );
}

export function ActivityScreen(): JSX.Element {
  const [period, setPeriod] = useState<ActivityPeriod>('week');
  const stats = useActivityStats(period);
  const { xp } = useDailyQuests();
  const [selectedDay, setSelectedDay] = useState<ActivityDayPoint | null>(null);

  useEffect(() => {
    setSelectedDay(null);
  }, [period]);

  const animQuestions = useAnimatedNumber(stats.questionsAdded);
  const animReviews = useAnimatedNumber(stats.reviewsDone);
  const animAccuracy = useAnimatedNumber(stats.accuracyPct ?? 0);
  const animMinutes = useAnimatedNumber(stats.studyMinutes);
  const animStreak = useAnimatedNumber(stats.currentStreak);
  const animActiveDays = useAnimatedNumber(stats.activeDays);
  const animTotalXp = useAnimatedNumber(xp.totalXp);

  const maxBarValue = Math.max(
    1,
    ...stats.chartDays.map((d) => d.reviewsDone + d.questionsAdded + Math.ceil(d.studyMinutes / 10)),
  );
  const maxSubjectScore = Math.max(1, ...stats.subjects.map((s) => s.score));

  const inspectedDay = selectedDay ?? stats.chartDays[stats.chartDays.length - 1] ?? null;
  const mascotMood =
    stats.currentStreak >= 3 ? 'fire' : stats.reviewsDone > 0 ? 'cheer' : 'think';
  const xpPct = Math.round(xp.levelProgress * 100);

  return (
    <div className="qm-page qm-acc-page" data-testid="activity-screen">
      <PageHeader
        title="Aktivite"
        back="#/account"
        info="Yerel veritabanındaki gerçek soru, tekrar, kronometre ve odak kayıtlarından hesaplanır."
      />

      {/* Level & XP Card with QuestMascot */}
      <section className="qm-act-level-card qm-pop-in" aria-label="XP" data-testid="activity-xp-card">
        <QuestMascot mood={mascotMood} size={56} />
        <div className="qm-acc-xp-bar-wrap">
          <div className="qm-acc-xp-bar-head tabular">
            <span className="qm-acc-pill qm-acc-pill-xp">
              <Icon name="zap" size={12} />
              Seviye {xp.level}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>+{xp.todayXp} XP bugün</span>
              <InfoTip
                text={`Tekrar, soru ekleme, oyun ve günlük görevlerden XP kazanırsın. Sonraki seviye için ${xp.nextLevelXp} XP kaldı.`}
                size={14}
              />
            </span>
          </div>
          <div
            className="qm-act-metric-value tabular"
            style={{ fontSize: 'var(--fs-xl, 1.45rem)' }}
            data-testid="activity-metric-xp"
          >
            {animTotalXp} XP
          </div>
          <div className="qm-acc-xp-track" aria-label={`Seviye ${xp.level} ilerleme %${xpPct}`}>
            <div className="qm-acc-xp-fill" style={{ width: `${Math.max(4, xpPct)}%` }} />
          </div>
        </div>
      </section>

      {/* Period Switch */}
      <div data-testid="activity-period-switch">
        <SegmentedControl<ActivityPeriod>
          ariaLabel="Dönem"
          fullWidth
          value={period}
          options={[
            { value: 'week', label: 'Hafta' },
            { value: 'month', label: 'Ay' },
            { value: 'all', label: 'Tümü' },
          ]}
          onChange={setPeriod}
        />
      </div>

      {/* 6 Measured Metric Cards */}
      <section className="qm-act-metrics qm-stagger" aria-label="Metrikler">
        <MetricCard
          label="Soru"
          valueText={String(animQuestions)}
          icon="plus"
          tone="#6366F1"
          info={`Seçili dönemde eklediğin soru sayısı. Toplam kasa: ${stats.totalQuestions} soru.`}
          testId="activity-metric-questions"
        />
        <MetricCard
          label="Tekrar"
          valueText={String(animReviews)}
          icon="repeat"
          tone="#0D9488"
          info="Seçili dönemde tamamladığın aktif kart tekrar sayısı."
          testId="activity-metric-reviews"
        />
        <MetricCard
          label="Doğruluk"
          valueText={stats.accuracyPct !== null ? `%${animAccuracy}` : '—'}
          icon="check-circle"
          tone="#16A34A"
          info={
            stats.gradedReviews > 0
              ? `${stats.solvedReviews} / ${stats.gradedReviews} değerlendirilen tekrarda doğru çözüm.`
              : 'Henüz değerlendirilen tekrar yok.'
          }
          testId="activity-metric-accuracy"
        />
        <MetricCard
          label="Süre"
          valueText={formatStudyMinutes(animMinutes)}
          icon="clock"
          tone="#E11D48"
          info="Planlayıcı kronometresi, odak seansları ve kart tekrar sürelerinin toplamı."
          testId="activity-metric-minutes"
        />
        <MetricCard
          label="Seri"
          valueText={`${animStreak} gün`}
          icon="flame"
          tone="#F97316"
          info={`Kesintisiz günlük çalışma serin. En uzun seri: ${stats.longestStreak} gün.`}
          testId="activity-metric-streak"
        />
        <MetricCard
          label="Aktif Gün"
          valueText={String(animActiveDays)}
          icon="calendar"
          tone="#8B5CF6"
          info="Seçili dönemde en az bir soru, tekrar veya çalışma kaydı olan gün sayısı."
          testId="activity-metric-days"
        />
      </section>

      {/* Per-Day Bar Chart */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div className="qm-act-card-head">
            <div className="qm-act-card-title-row">
              <h2 className="qm-act-card-title">Günlük Grafik</h2>
              <InfoTip
                text="Her çubuk o günkü tekrar, eklenen soru ve çalışma yoğunluğunu gösterir. Detay için bir güne dokun."
                size={15}
              />
            </div>
          </div>

          <div
            className={`qm-act-bars ${stats.chartDays.length > 10 ? 'is-dense' : ''}`}
            key={`bars-${period}`}
            data-testid="activity-bar-chart"
          >
            {stats.chartDays.map((day, idx) => {
              const weight = day.reviewsDone + day.questionsAdded + Math.ceil(day.studyMinutes / 10);
              const pct = weight > 0 ? Math.max(10, Math.round((weight / maxBarValue) * 100)) : 4;
              const isSelected = inspectedDay?.date === day.date;
              const showLabel =
                stats.chartDays.length <= 7 ||
                idx === 0 ||
                idx === stats.chartDays.length - 1 ||
                idx % 5 === 0;

              return (
                <button
                  key={day.date}
                  type="button"
                  className={`qm-act-bar-col ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedDay(day)}
                  aria-label={`${formatTrDate(day.date, 'short')}: ${day.reviewsDone} tekrar`}
                >
                  <div className="qm-act-bar-track">
                    <div
                      className={`qm-act-bar-fill ${weight === 0 ? 'is-empty' : ''}`}
                      style={{
                        height: `${pct}%`,
                        animationDelay: `${Math.min(idx * 18, 280)}ms`,
                      }}
                    />
                  </div>
                  <span className="qm-act-bar-label tabular">
                    {showLabel ? day.shortLabel : ''}
                  </span>
                </button>
              );
            })}
          </div>

          {inspectedDay && (
            <div className="qm-act-day-detail tabular" data-testid="activity-day-detail">
              <span>{formatTrDate(inspectedDay.date, 'short')}</span>
              <div className="qm-act-day-pills">
                <span>{inspectedDay.reviewsDone} tekrar</span>
                <span>·</span>
                <span>{inspectedDay.questionsAdded} soru</span>
                <span>·</span>
                <span>{formatStudyMinutes(inspectedDay.studyMinutes)}</span>
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* 12-Week Heatmap */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div className="qm-act-card-head">
            <div className="qm-act-card-title-row">
              <h2 className="qm-act-card-title">Isı Haritası</h2>
              <InfoTip
                text="Son 12 haftanın günlük aktivite yoğunluğu. Koyu kareler daha yoğun çalışmayı gösterir."
                size={15}
              />
            </div>
          </div>

          <div className="qm-act-heatmap" data-testid="activity-heatmap">
            {stats.heatmapDays.map((day) => (
              <button
                key={day.date}
                type="button"
                className={`qm-act-heat-cell lv-${day.level} ${
                  inspectedDay?.date === day.date ? 'selected' : ''
                }`}
                title={`${formatTrDate(day.date, 'short')} · ${day.reviewsDone} tekrar · ${day.studyMinutes} dk`}
                aria-label={`${formatTrDate(day.date, 'short')}: ${day.reviewsDone} tekrar`}
                onClick={() => setSelectedDay(day)}
              />
            ))}
          </div>
        </div>
      </Card>

      {/* Per-Subject Breakdown */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div className="qm-act-card-head">
            <div className="qm-act-card-title-row">
              <h2 className="qm-act-card-title">Ders Dağılımı</h2>
              <InfoTip
                text="Seçili dönemde tekrar, soru ekleme ve kronometre sürelerine göre ders bazlı dağılım."
                size={15}
              />
            </div>
          </div>

          {stats.subjects.length === 0 ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--space-3)',
                flexWrap: 'wrap',
                padding: 'var(--space-2) 0',
              }}
            >
              <span style={{ fontSize: 'var(--fs-s)', fontWeight: 600, color: 'var(--text-2)' }}>
                Henüz kayıt yok
              </span>
              <Button variant="primary" size="sm" icon="play" onClick={() => navigate('#/review')}>
                Tekrara Başla
              </Button>
            </div>
          ) : (
            <div className="qm-act-subj-list qm-stagger" data-testid="activity-subject-breakdown">
              {stats.subjects.slice(0, 10).map((subj, idx) => {
                const widthPct = Math.max(8, Math.round((subj.score / maxSubjectScore) * 100));
                return (
                  <div key={subj.subjectId} className="qm-act-subj-row">
                    <div className="qm-act-subj-head">
                      <span className="qm-act-subj-name">
                        <span
                          className="qm-act-subj-dot"
                          style={{ backgroundColor: subj.color }}
                        />
                        {subj.short}
                      </span>
                      <span className="qm-act-subj-meta tabular">
                        {subj.reviewsDone > 0 && <span>{subj.reviewsDone} tekrar</span>}
                        {subj.questionsAdded > 0 && <span>{subj.questionsAdded} soru</span>}
                        {subj.studyMinutes > 0 && (
                          <span>{formatStudyMinutes(subj.studyMinutes)}</span>
                        )}
                        {subj.accuracyPct !== null && <span>%{subj.accuracyPct}</span>}
                      </span>
                    </div>
                    <div className="qm-act-subj-track">
                      <div
                        className="qm-act-subj-fill"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: subj.color,
                          animationDelay: `${Math.min(idx * 40, 260)}ms`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
