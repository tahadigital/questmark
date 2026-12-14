import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { CURRICULUM_METADATA } from '../../core/curriculum';
import { db } from '../../core/db/db';
import { toast } from '../../core/events';
import {
  DEFAULT_STREAK_REMINDERS,
  defaultExamDateForYksYear,
  detectCurriculumSystem,
  setCommunityBannerDismissed,
  updateSettings,
  useSettings,
} from '../../core/settings';
import {
  getEffectiveStreakSummary,
  requestStreakNotificationPermission,
  sendTestStreakNotification,
  syncStreakReminderSchedule,
} from '../../core/streak';
import { daysUntil } from '../../core/time';
import type { CurriculumOverride, GradeLevel, YksField, YksYear } from '../../core/types';
import { clearSeed, isSeedLoaded, seedDemoData } from '../../dev/seed';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  InfoTip,
  SegmentedControl,
  Switch,
  TextField,
} from '../../ui';
import { startAppTour } from '../tour';

function getBrowserNotificationPermission(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export function GeneralSection() {
  const settings = useSettings();
  const seedPresent = useLiveQuery(() => isSeedLoaded(), [], false) ?? false;
  const bannerDismissed = useLiveQuery(
    async () => {
      const row = await db.kv.get('communityBannerDismissed');
      return row?.value === true;
    },
    [],
    false,
  );
  const [busyDemo, setBusyDemo] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [testingNotif, setTestingNotif] = useState(false);
  const [permState, setPermState] = useState<'granted' | 'denied' | 'default' | 'unsupported'>(() =>
    getBrowserNotificationPermission(),
  );

  const remainingDays = daysUntil(settings.examDate);
  const activeYksYear: YksYear = settings.yksYear ?? 2027;
  const activeField: YksField = settings.yksField ?? 'SAY';
  const activeGrade: GradeLevel = settings.gradeLevel ?? '11';
  const activeOverride: CurriculumOverride = settings.curriculumOverride ?? 'auto';
  const activeSystem = detectCurriculumSystem(activeYksYear, activeOverride);
  const reminders = settings.streakReminders ?? DEFAULT_STREAK_REMINDERS;

  const handleLoadSeed = async () => {
    setBusyDemo(true);
    try {
      const res = await seedDemoData();
      toast(`${res.questions} örnek soru ve ${res.denemeler} deneme yüklendi.`, 'success');
    } catch {
      toast('Örnek veriler yüklenemedi.', 'error');
    } finally {
      setBusyDemo(false);
    }
  };

  const handleClearSeed = async () => {
    setBusyDemo(true);
    try {
      const res = await clearSeed();
      setConfirmClear(false);
      toast(`${res.questions} örnek soru temizlendi. Kendi soruların korundu.`, 'success');
    } catch {
      toast('Örnek veriler temizlenemedi.', 'error');
    } finally {
      setBusyDemo(false);
    }
  };

  const handleChangeYksYear = async (year: YksYear) => {
    const nextGrade: GradeLevel = year === 2028 ? '11' : year === 2029 ? '10' : '12';
    const nextExamDate = defaultExamDateForYksYear(year);
    await updateSettings({
      yksYear: year,
      gradeLevel: nextGrade,
      examDate: nextExamDate,
    });
    const sys = detectCurriculumSystem(year, activeOverride);
    toast(`YKS ${year} · ${CURRICULUM_METADATA[sys].shortTitle} aktif.`, 'success');
  };

  const handleReminderToggle = async (enabled: boolean) => {
    let permissionAsked = reminders.permissionAsked;
    if (enabled) {
      permissionAsked = true;
      const result = await requestStreakNotificationPermission();
      setPermState(result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'unsupported');
    }
    const next = await updateSettings({
      streakReminders: {
        ...reminders,
        enabled,
        permissionAsked,
      },
    });
    await syncStreakReminderSchedule(next);
    toast(
      enabled
        ? `Hatırlatıcı ${next.streakReminders?.reminderTime ?? '19:30'} için açıldı.`
        : 'Hatırlatıcı kapatıldı.',
      'info',
    );
  };

  const handleReminderPatch = async (patch: Partial<typeof DEFAULT_STREAK_REMINDERS>) => {
    const next = await updateSettings({
      streakReminders: {
        ...reminders,
        ...patch,
      },
    });
    await syncStreakReminderSchedule(next);
  };

  const handleSendTestNotification = async () => {
    setTestingNotif(true);
    try {
      const summary = await getEffectiveStreakSummary();
      await sendTestStreakNotification(summary.displayStreak, reminders.motivationalTone);
      setPermState(getBrowserNotificationPermission());
    } finally {
      setTestingNotif(false);
    }
  };

  const handleRestoreCommunityBanner = async () => {
    await setCommunityBannerDismissed(false);
    toast('Topluluk duyuru şeridi yeniden açıldı.', 'success');
  };

  const permBadge =
    permState === 'granted'
      ? { tone: 'success' as const, label: 'Açık' }
      : permState === 'denied'
        ? { tone: 'danger' as const, label: 'Kapalı' }
        : permState === 'default'
          ? { tone: 'warning' as const, label: 'Bekliyor' }
          : { tone: 'neutral' as const, label: 'Yerel' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {/* Exam Date & Device */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Sınav &amp; Cihaz</h2>
              <InfoTip
                text="Sınav tarihi geri sayımı ve FSRS tavanını belirler. Cihaz adı .qmark yedeklerinde ve kitaplarda görünür."
                size={15}
              />
            </div>
            <Badge tone="primary" className="tabular">
              {remainingDays > 0 ? `${remainingDays} gün` : 'Sınav'}
            </Badge>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 'var(--space-3)',
            }}
          >
            <TextField
              type="date"
              label="Sınav Tarihi"
              value={settings.examDate}
              onChange={(e) => {
                if (e.target.value) void updateSettings({ examDate: e.target.value });
              }}
            />
            <TextField
              type="text"
              label="Cihaz Adı"
              value={settings.deviceName}
              onChange={(e) => void updateSettings({ deviceName: e.target.value })}
            />
          </div>
        </div>
      </Card>

      {/* YKS Year, Field & Curriculum */}
      <Card data-testid="settings-curriculum-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>YKS &amp; Müfredat</h2>
              <InfoTip
                text={`Konu havuzu ve testler seçili müfredata göre uyarlanır. Aktif: ${CURRICULUM_METADATA[activeSystem].title}. YKS 2028 ve sonrası otomatik Maarif Modeli kullanır.`}
                size={15}
              />
            </div>
            <Badge
              tone={activeSystem === 'maarif' ? 'primary' : 'info'}
              data-testid="settings-active-curriculum-badge"
            >
              {CURRICULUM_METADATA[activeSystem].shortTitle}
            </Badge>
          </div>

          <div className="qm-field">
            <span className="qm-field-label">YKS Yılı</span>
            <SegmentedControl<'2027' | '2028' | '2029'>
              ariaLabel="Hedef YKS yılı"
              fullWidth
              value={String(activeYksYear) as '2027' | '2028' | '2029'}
              options={[
                { value: '2027', label: '2027' },
                { value: '2028', label: '2028' },
                { value: '2029', label: '2029' },
              ]}
              onChange={(yr) => void handleChangeYksYear(Number(yr) as YksYear)}
            />
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 'var(--space-3)',
            }}
          >
            <div className="qm-field">
              <span className="qm-field-label">Alan</span>
              <SegmentedControl<YksField>
                ariaLabel="YKS alanı"
                fullWidth
                value={activeField}
                options={[
                  { value: 'SAY', label: 'SAY' },
                  { value: 'EA', label: 'EA' },
                  { value: 'SOZ', label: 'SÖZ' },
                  { value: 'DIL', label: 'DİL' },
                ]}
                onChange={(yksField) => void updateSettings({ yksField })}
              />
            </div>

            <div className="qm-field">
              <span className="qm-field-label">Sınıf</span>
              <SegmentedControl<GradeLevel>
                ariaLabel="Sınıf düzeyi"
                fullWidth
                value={activeGrade}
                options={[
                  { value: '10', label: '10' },
                  { value: '11', label: '11' },
                  { value: '12', label: '12' },
                  { value: 'mezun', label: 'Mezun' },
                ]}
                onChange={(gradeLevel) => void updateSettings({ gradeLevel })}
              />
            </div>
          </div>

          <div className="qm-field">
            <span className="qm-field-label">Müfredat</span>
            <SegmentedControl<CurriculumOverride>
              ariaLabel="Müfredat modu"
              fullWidth
              value={activeOverride}
              options={[
                { value: 'auto', label: 'Otomatik' },
                { value: 'maarif', label: 'Maarif' },
                { value: 'klasik', label: 'Klasik' },
              ]}
              onChange={(curriculumOverride) => void updateSettings({ curriculumOverride })}
            />
          </div>
        </div>
      </Card>

      {/* Streak Reminders */}
      <Card data-testid="settings-streak-reminders-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Hatırlatıcı</h2>
              <InfoTip
                text="Günlük aktiviten henüz yoksa seçtiğin saatte tek bir hatırlatma gönderir. Bugün çalıştıysan gönderilmez."
                size={15}
              />
            </div>
            <Badge tone={permBadge.tone} data-testid="reminder-permission-badge">
              {permBadge.label}
            </Badge>
          </div>

          <Switch
            label="Seri Hatırlatıcı"
            checked={reminders.enabled}
            onChange={(checked) => void handleReminderToggle(checked)}
          />

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 'var(--space-3)',
              opacity: reminders.enabled ? 1 : 0.72,
            }}
          >
            <div className="qm-field">
              <label htmlFor="qm-settings-rem-time" className="qm-field-label">
                Saat
              </label>
              <input
                id="qm-settings-rem-time"
                type="time"
                className="qm-input tabular"
                value={reminders.reminderTime}
                onChange={(e) => {
                  const val = e.target.value || '19:30';
                  void handleReminderPatch({ reminderTime: val });
                }}
              />
            </div>

            <div className="qm-field">
              <span className="qm-field-label">Ton</span>
              <SegmentedControl<'calm' | 'energetic'>
                ariaLabel="Seri bildirim tonu"
                fullWidth
                value={reminders.motivationalTone}
                options={[
                  { value: 'calm', label: 'Sakin' },
                  { value: 'energetic', label: 'Enerjik' },
                ]}
                onChange={(motivationalTone) => void handleReminderPatch({ motivationalTone })}
              />
            </div>
          </div>

          <div>
            <Button
              variant="secondary"
              size="sm"
              icon="bell"
              loading={testingNotif}
              data-testid="send-test-notification-btn"
              onClick={() => void handleSendTestNotification()}
            >
              Test Bildirimi
            </Button>
          </div>
        </div>
      </Card>

      {/* Tour & Demo Data */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Rehber &amp; Veri</h2>
              <InfoTip
                text="Uygulama turunu yeniden başlatabilir veya 20 örnek YKS sorusuyla tüm ekranları deneyebilirsin."
                size={15}
              />
            </div>
            {seedPresent && <Badge tone="success">Yüklü</Badge>}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
            <Button
              variant="secondary"
              icon="compass"
              data-testid="settings-start-tour-btn"
              onClick={() => startAppTour()}
            >
              Uygulama Turu
            </Button>
            {bannerDismissed && (
              <Button
                variant="secondary"
                icon="users"
                data-testid="settings-restore-banner-btn"
                onClick={() => void handleRestoreCommunityBanner()}
              >
                Topluluk Bandı
              </Button>
            )}
            <Button
              variant="secondary"
              icon="sparkles"
              loading={busyDemo}
              onClick={handleLoadSeed}
            >
              Örnek Veri
            </Button>
            {seedPresent && (
              <Button
                variant="danger"
                icon="trash"
                disabled={busyDemo}
                onClick={() => setConfirmClear(true)}
              >
                Demoyu Sil
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => window.dispatchEvent(new Event('qm-open-onboarding'))}
            >
              Tanıtım
            </Button>
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmClear}
        title="Demoyu Sil"
        description="Yalnızca örnek veri setiyle yüklenen kayıtlar silinir. Kendi soruların korunur."
        confirmLabel="Sil"
        danger
        loading={busyDemo}
        onConfirm={handleClearSeed}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
