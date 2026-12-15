import { useState } from 'react';
import { navigate } from '../../app/router';
import { useDailyQuests } from '../../core/quests';
import { useSettings } from '../../core/settings';
import { playSound, triggerHaptic } from '../../core/sound';
import { Icon, IconButton, NavTile, PageHeader, QuestMascot, TileGrid } from '../../ui';
import { StreakBadgesSheet } from '../streak';
import { formatStudyMinutes, useActivityStats } from './activityStats';
import './account.css';

const DEFAULT_PROFILE = { name: 'Öğrenci', avatar: '🎯' };

export function AccountScreen(): JSX.Element {
  const settings = useSettings();
  const stats = useActivityStats('all');
  const { xp } = useDailyQuests();
  const [badgesOpen, setBadgesOpen] = useState(false);

  const profile = settings.profile ?? DEFAULT_PROFILE;
  const displayName = profile.name.trim() || DEFAULT_PROFILE.name;
  const displayAvatar = profile.avatar.trim() || DEFAULT_PROFILE.avatar;
  const yksYear = settings.yksYear ?? 2027;
  const yksField = settings.yksField ?? 'SAY';

  const mascotMood = stats.currentStreak >= 3 ? 'fire' : 'happy';
  const xpPct = Math.round(xp.levelProgress * 100);

  return (
    <div className="qm-page qm-acc-page" data-testid="account-screen">
      <PageHeader
        title="Hesap"
        info="Profilin, seviye ve XP özetin, çalışma istatistiklerin, kişiselleştirme ve ayarların burada."
      />

      {/* Profile Hero with QuestMascot + Level/XP */}
      <section className="qm-acc-hero qm-pop-in" aria-label="Profil">
        <div className="qm-acc-hero-row">
          <div className="qm-acc-avatar" data-testid="account-avatar">
            {displayAvatar}
          </div>
          <div className="qm-acc-hero-info">
            <h2 className="qm-acc-hero-name" data-testid="account-profile-name">
              {displayName}
            </h2>
            <div className="qm-acc-hero-meta">
              <span className="qm-acc-pill tabular">
                YKS {yksYear} · {yksField}
              </span>
              <span className="qm-acc-pill qm-acc-pill-xp tabular" data-testid="account-level-pill">
                <Icon name="zap" size={12} />
                Seviye {xp.level} · {xp.totalXp} XP
              </span>
            </div>
          </div>
          <IconButton
            icon="edit"
            label="Kişiselleştir"
            onClick={() => navigate('#/account/personalize')}
            data-testid="account-edit-profile-btn"
          />
        </div>

        {/* Mascot + Level Progress Bar */}
        <div className="qm-acc-xp-strip" data-testid="account-xp-strip">
          <QuestMascot mood={mascotMood} size={56} />
          <div className="qm-acc-xp-bar-wrap">
            <div className="qm-acc-xp-bar-head tabular">
              <span>Seviye {xp.level}</span>
              <span>+{xp.todayXp} XP bugün</span>
            </div>
            <div className="qm-acc-xp-track" aria-label={`Seviye ${xp.level} ilerleme %${xpPct}`}>
              <div className="qm-acc-xp-fill" style={{ width: `${Math.max(4, xpPct)}%` }} />
            </div>
          </div>
        </div>
      </section>

      {/* 4 Quick Stat Chips */}
      <section className="qm-acc-stats-strip qm-stagger" aria-label="Özet">
        <button
          type="button"
          className="qm-acc-stat-chip qm-press"
          onClick={() => {
            playSound('tap');
            triggerHaptic('light');
            setBadgesOpen(true);
          }}
          data-testid="account-stat-streak"
        >
          <span className="qm-acc-stat-chip-label">
            <Icon name="flame" size={14} style={{ color: '#F97316' }} />
            Seri
          </span>
          <span className="qm-acc-stat-chip-val tabular">{stats.currentStreak} gün</span>
        </button>

        <button
          type="button"
          className="qm-acc-stat-chip qm-press"
          onClick={() => {
            playSound('tap');
            navigate('#/account/activity');
          }}
          data-testid="account-stat-questions"
        >
          <span className="qm-acc-stat-chip-label">
            <Icon name="vault" size={14} style={{ color: '#6366F1' }} />
            Soru
          </span>
          <span className="qm-acc-stat-chip-val tabular">{stats.totalQuestions}</span>
        </button>

        <button
          type="button"
          className="qm-acc-stat-chip qm-press"
          onClick={() => {
            playSound('tap');
            navigate('#/account/activity');
          }}
          data-testid="account-stat-reviews"
        >
          <span className="qm-acc-stat-chip-label">
            <Icon name="repeat" size={14} style={{ color: '#0D9488' }} />
            Tekrar
          </span>
          <span className="qm-acc-stat-chip-val tabular">{stats.reviewsDone}</span>
        </button>

        <button
          type="button"
          className="qm-acc-stat-chip qm-press"
          onClick={() => {
            playSound('tap');
            navigate('#/account/activity');
          }}
          data-testid="account-stat-time"
        >
          <span className="qm-acc-stat-chip-label">
            <Icon name="clock" size={14} style={{ color: '#E11D48' }} />
            Süre
          </span>
          <span className="qm-acc-stat-chip-val tabular">
            {formatStudyMinutes(stats.studyMinutes)}
          </span>
        </button>
      </section>

      {/* Big Navigation Tiles */}
      <TileGrid columns={2}>
        <NavTile
          icon="bar-chart"
          label="Aktivite"
          href="#/account/activity"
          tone="rose"
          badge={stats.activeDays > 0 ? `${stats.activeDays}g` : undefined}
          info="Eklenen soru, tekrar, doğruluk, çalışma süresi ve ders dağılımı."
          data-testid="account-tile-activity"
        />
        <NavTile
          icon="sparkles"
          label="Kişiselleştir"
          href="#/account/personalize"
          tone="sky"
          info="Tema, vurgu rengi, ses efektleri, hareket, arka plan rengi ve profilini seç."
          data-testid="account-tile-personalize"
        />
        <NavTile
          icon="settings"
          label="Ayarlar"
          href="#/account/settings"
          tone="slate"
          info="YKS yılı, çalışma hedefleri, yapay zeka ve yedekleme."
          data-testid="account-tile-settings"
        />
        <NavTile
          icon="award"
          label="Rozetler"
          onClick={() => setBadgesOpen(true)}
          tone="amber"
          badge={`${stats.currentStreak}g`}
          info="Seri rozetlerin, kilometre taşların ve haftalık seri kalkanın."
          data-testid="account-tile-badges"
        />
        <NavTile
          icon="download"
          label="Yedek"
          href="#/account/settings/backup"
          tone="teal"
          info="Tüm verilerini .qmark dosyasıyla dışa veya içe aktar."
          data-testid="account-tile-backup"
        />
      </TileGrid>

      <StreakBadgesSheet open={badgesOpen} onClose={() => setBadgesOpen(false)} />
    </div>
  );
}
