import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/router';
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
    toast(
      `YKS ${year} seçildi · ${CURRICULUM_METADATA[sys].shortTitle} aktif.`,
      'success',
    );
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
        ? `Günlük seri hatırlatıcısı ${next.streakReminders?.reminderTime ?? '19:30'} için açıldı.`
        : 'Günlük seri hatırlatıcısı kapatıldı.',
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
    toast('Topluluk & Blog duyuru şeridi ana sayfada yeniden gösterilecek.', 'success');
  };

  const permBadge =
    permState === 'granted'
      ? { tone: 'success' as const, label: 'Bildirim İzni Açık' }
      : permState === 'denied'
        ? { tone: 'danger' as const, label: 'İzin Kapalı' }
        : permState === 'default'
          ? { tone: 'warning' as const, label: 'İzin Bekliyor' }
          : { tone: 'neutral' as const, label: 'Yerel Önizleme' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {/* Appearance & Exam Date */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>Genel Ayarlar</h2>
            <Badge tone="primary" className="tabular">
              {remainingDays > 0 ? `YKS'ye ${remainingDays} gün` : 'Sınav Tarihi'}
            </Badge>
          </div>

          <div className="qm-field">
            <span className="qm-field-label">Tema</span>
            <SegmentedControl
              ariaLabel="Tema seçimi"
              fullWidth
              value={settings.theme}
              options={[
                { value: 'system', label: 'Sistem' },
                { value: 'light', label: 'Aydınlık' },
                { value: 'dark', label: 'Karanlık' },
              ]}
              onChange={(theme) => void updateSettings({ theme })}
            />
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
              label="YKS (TYT) Sınav Tarihi"
              value={settings.examDate}
              onChange={(e) => {
                if (e.target.value) void updateSettings({ examDate: e.target.value });
              }}
              hint="Geri sayım ve FSRS maksimum aralık tavanını belirler."
            />
            <TextField
              type="text"
              label="Cihaz Adı"
              value={settings.deviceName}
              onChange={(e) => void updateSettings({ deviceName: e.target.value })}
              hint="Yedek (.qmark) ve kitap yazar bilgisinde kullanılır."
            />
          </div>
        </div>
      </Card>

      {/* v4.0 YKS Year, Field & Curriculum System */}
      <Card data-testid="settings-curriculum-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 'var(--space-2)',
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>YKS Yılı, Alan &amp; Müfredat</h2>
              <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                Konu takip havuzu ve testler seçili müfredata göre uyarlanır.
              </p>
            </div>
            <Badge tone={activeSystem === 'maarif' ? 'primary' : 'info'} data-testid="settings-active-curriculum-badge">
              {CURRICULUM_METADATA[activeSystem].shortTitle}
            </Badge>
          </div>

          <div className="qm-field">
            <span className="qm-field-label">Hedef YKS Yılı</span>
            <SegmentedControl<'2027' | '2028' | '2029'>
              ariaLabel="Hedef YKS yılı"
              fullWidth
              value={String(activeYksYear) as '2027' | '2028' | '2029'}
              options={[
                { value: '2027', label: 'YKS 2027' },
                { value: '2028', label: 'YKS 2028' },
                { value: '2029', label: 'YKS 2029' },
              ]}
              onChange={(yr) => void handleChangeYksYear(Number(yr) as YksYear)}
            />
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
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
              <span className="qm-field-label">Sınıf Düzeyi</span>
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
            <span className="qm-field-label">Müfredat Modu</span>
            <SegmentedControl<CurriculumOverride>
              ariaLabel="Müfredat modu"
              fullWidth
              value={activeOverride}
              options={[
                { value: 'auto', label: 'Otomatik Algıla' },
                { value: 'maarif', label: 'Maarif Modeli' },
                { value: 'klasik', label: 'Klasik MEB' },
              ]}
              onChange={(curriculumOverride) => void updateSettings({ curriculumOverride })}
            />
            <span className="qm-field-hint">
              Aktif sistem: <strong>{CURRICULUM_METADATA[activeSystem].title}</strong>. YKS 2028 ve
              sonrası otomatik olarak Türkiye Yüzyılı Maarif Modeli kullanır.
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
            <Button
              variant="secondary"
              size="sm"
              icon="book-open"
              onClick={() => navigate('#/curriculum')}
            >
              Konular &amp; Testleri Aç
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="calendar"
              onClick={() => navigate('#/planner')}
            >
              Program &amp; Kronometre
            </Button>
          </div>
        </div>
      </Card>

      {/* v4.0 Streak Reminder Notifications */}
      <Card data-testid="settings-streak-reminders-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 'var(--space-2)',
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>Seri Hatırlatma Bildirimleri</h2>
              <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                Günlük aktiviten henüz yoksa seçtiğin saatte tek bir nazik hatırlatma gönderir.
              </p>
            </div>
            <Badge tone={permBadge.tone} data-testid="reminder-permission-badge">
              {permBadge.label}
            </Badge>
          </div>

          <Switch
            label="Günlük seri & motivasyon hatırlatıcısı"
            description="İsteğe bağlıdır; dilediğin an tek dokunuşla kapatabilirsin."
            checked={reminders.enabled}
            onChange={(checked) => void handleReminderToggle(checked)}
          />

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: 'var(--space-3)',
              opacity: reminders.enabled ? 1 : 0.72,
            }}
          >
            <div className="qm-field">
              <label htmlFor="qm-settings-rem-time" className="qm-field-label">
                Hatırlatma Saati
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
              <span className="qm-field-label">Bildirim Tonu</span>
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

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Button
              variant="secondary"
              size="sm"
              icon="bell"
              loading={testingNotif}
              data-testid="send-test-notification-btn"
              onClick={() => void handleSendTestNotification()}
            >
              Test Bildirimi Gönder
            </Button>
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>
              Bugün zaten aktivite yaptıysan bildirim gönderilmez.
            </span>
          </div>
        </div>
      </Card>

      {/* Scheduler & Blind Spot */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>Tekrar &amp; Kör Nokta Planlayıcı</h2>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 'var(--space-3)',
            }}
          >
            <TextField
              type="number"
              min={5}
              max={200}
              label="Günlük Hedef (kart)"
              value={String(settings.dailyGoal)}
              onChange={(e) => {
                const v = Math.max(5, Math.min(200, Number(e.target.value) || 20));
                void updateSettings({ dailyGoal: v });
              }}
            />
            <TextField
              type="number"
              min={5}
              max={200}
              label="Günlük Yeni Kart Limiti"
              value={String(settings.dailyNewLimit)}
              onChange={(e) => {
                const v = Math.max(5, Math.min(200, Number(e.target.value) || 40));
                void updateSettings({ dailyNewLimit: v });
              }}
            />
          </div>

          <div className="qm-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="qm-retention" className="qm-field-label">
                FSRS Hedef Hatırlama Oranı
              </label>
              <span className="tabular" style={{ fontSize: 'var(--fs-s)', fontWeight: 700 }}>
                %{Math.round(settings.desiredRetention * 100)}
              </span>
            </div>
            <input
              id="qm-retention"
              type="range"
              min={0.8}
              max={0.95}
              step={0.01}
              value={settings.desiredRetention}
              onChange={(e) => void updateSettings({ desiredRetention: Number(e.target.value) })}
            />
            <span className="qm-field-hint">
              Önerilen %90. Yüksek değer daha sık tekrar demektir.
            </span>
          </div>

          <div className="qm-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="qm-bs-ratio" className="qm-field-label">
                Kör Nokta Kontrol Oranı
              </label>
              <span className="tabular" style={{ fontSize: 'var(--fs-s)', fontWeight: 700 }}>
                %{Math.round(settings.blindSpotRatio * 100)}
              </span>
            </div>
            <input
              id="qm-bs-ratio"
              type="range"
              min={0}
              max={0.3}
              step={0.02}
              value={settings.blindSpotRatio}
              onChange={(e) => void updateSettings({ blindSpotRatio: Number(e.target.value) })}
            />
            <span className="qm-field-hint">
              &quot;Tam Kavradım&quot; kartlarından eklenen gizli kontrol oranı.
            </span>
          </div>

          <Switch
            label="Dokunsal Geri Bildirim (Haptics)"
            description="Kaydırma eşiğinde hafif titreşim uygula (Android)."
            checked={settings.haptics}
            onChange={(haptics) => void updateSettings({ haptics })}
          />

          <Switch
            label="Yukarı Kaydırınca Çözümü de Aç"
            description="Kapalıyken yukarı kaydırmak soruyu kitap seçkisine ekleyip sonraki karta geçer."
            checked={settings.swipeUpContinues}
            onChange={(swipeUpContinues) => void updateSettings({ swipeUpContinues })}
          />

          <Switch
            label="Animasyonları Azalt"
            description="Kart uçuşu ve rozet efektleri yerine sade geçiş kullan."
            checked={settings.reduceMotion === true}
            onChange={(reduce) => void updateSettings({ reduceMotion: reduce ? true : 'system' })}
          />
        </div>
      </Card>

      {/* YKS Net Targets & Study Plan */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 'var(--space-2)',
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>YKS Net Hedefleri &amp; Çalışma Planı</h2>
              <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                Müfredat haritası ve haftalık plan için.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon="map"
              onClick={() => navigate('#/vault/map')}
            >
              Haritayı Aç
            </Button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 'var(--space-3)',
            }}
          >
            <TextField
              type="number"
              min={0}
              max={120}
              step={0.5}
              label="Hedef TYT Neti"
              value={String(settings.targetTytNet ?? 85)}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                const v = Math.max(0, Math.min(120, parsed));
                void updateSettings({ targetTytNet: v });
              }}
              hint="0 – 120 net arası"
            />
            <TextField
              type="number"
              min={0}
              max={80}
              step={0.5}
              label="Hedef AYT Neti"
              value={String(settings.targetAytNet ?? 55)}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                const v = Math.max(0, Math.min(80, parsed));
                void updateSettings({ targetAytNet: v });
              }}
              hint="0 – 80 net arası"
            />
            <TextField
              type="number"
              min={15}
              max={600}
              step={15}
              label="Günlük Çalışma Süresi (dk)"
              value={String(settings.dailyStudyMinutes ?? 90)}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                const v = Math.max(15, Math.min(600, Math.round(parsed)));
                void updateSettings({ dailyStudyMinutes: v });
              }}
              hint="Haftalık konu dağılımı için"
            />
          </div>
        </div>
      </Card>

      {/* Guide, Tour & Demo Data */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>Rehber, Görünüm &amp; Örnek Veri</h2>
              <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                6 adımlı uygulama turunu tekrar aç veya 20 örnek YKS sorusuyla tüm modülleri dene.
              </p>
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
              Uygulama Turunu Başlat
            </Button>
            {bannerDismissed && (
              <Button
                variant="secondary"
                icon="users"
                data-testid="settings-restore-banner-btn"
                onClick={() => void handleRestoreCommunityBanner()}
              >
                Topluluk Bannerını Göster
              </Button>
            )}
            <Button
              variant="secondary"
              icon="sparkles"
              loading={busyDemo}
              onClick={handleLoadSeed}
            >
              Örnek verileri yükle
            </Button>
            {seedPresent && (
              <Button
                variant="danger"
                icon="trash"
                disabled={busyDemo}
                onClick={() => setConfirmClear(true)}
              >
                Demo verilerini temizle
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => window.dispatchEvent(new Event('qm-open-onboarding'))}
            >
              Tanıtımı tekrar göster
            </Button>
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmClear}
        title="Demo Verilerini Temizle"
        description="Yalnızca örnek veri setiyle yüklenen sorular, denemeler ve kayıtlar silinir. Kendi eklediğin sorulara dokunulmaz."
        confirmLabel="Demo Verilerini Sil"
        danger
        loading={busyDemo}
        onConfirm={handleClearSeed}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
