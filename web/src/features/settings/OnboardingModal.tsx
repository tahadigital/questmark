import { useEffect, useState } from 'react';
import { navigate } from '../../app/router';
import { toast } from '../../core/events';
import {
  DEFAULT_STREAK_REMINDERS,
  defaultExamDateForYksYear,
  detectCurriculumSystem,
  setOnboardingDone,
  updateSettings,
  useSettings,
} from '../../core/settings';
import {
  requestStreakNotificationPermission,
  syncStreakReminderSchedule,
} from '../../core/streak';
import { daysUntil } from '../../core/time';
import type { GradeLevel, YksField, YksYear } from '../../core/types';
import { seedDemoData } from '../../dev/seed';
import {
  Badge,
  BrandMark,
  Button,
  Chip,
  Icon,
  Modal,
  SegmentedControl,
  Switch,
  TextField,
  type IconName,
} from '../../ui';
import { startAppTour } from '../tour';

interface YearOption {
  year: YksYear;
  label: string;
  gradeLabel: string;
  curriculumLabel: string;
  defaultGrade: GradeLevel;
}

const YEAR_OPTIONS: readonly YearOption[] = [
  {
    year: 2027,
    label: 'YKS 2027',
    gradeLabel: '12. Sınıf / Mezun',
    curriculumLabel: 'Klasik MEB Müfredatı',
    defaultGrade: '12',
  },
  {
    year: 2028,
    label: 'YKS 2028',
    gradeLabel: '11. Sınıf',
    curriculumLabel: 'Türkiye Yüzyılı Maarif Modeli',
    defaultGrade: '11',
  },
  {
    year: 2029,
    label: 'YKS 2029',
    gradeLabel: '10. Sınıf',
    curriculumLabel: 'Türkiye Yüzyılı Maarif Modeli',
    defaultGrade: '10',
  },
] as const;

const FIELD_OPTIONS: ReadonlyArray<{ value: YksField; label: string }> = [
  { value: 'SAY', label: 'SAY (Sayısal)' },
  { value: 'EA', label: 'EA (Eşit Ağırlık)' },
  { value: 'SOZ', label: 'SÖZ (Sözel)' },
  { value: 'DIL', label: 'DİL (YDT)' },
];

const DAILY_GOAL_PRESETS = [10, 20, 30, 50] as const;
const STUDY_MINUTE_PRESETS = [45, 90, 120, 180] as const;

const STEP_BADGES = [
  '1 / 3 · Aktif Tekrar',
  '2 / 3 · Kör Nokta',
  '3 / 3 · Yerel & Gizli',
] as const;

function defaultGradeForYear(year: YksYear): GradeLevel {
  if (year === 2028) return '11';
  if (year === 2029) return '10';
  return '12';
}

export interface OnboardingModalProps {
  open: boolean;
  onClose(): void;
}

export function OnboardingModal({ open, onClose }: OnboardingModalProps) {
  const settings = useSettings();
  const [step, setStep] = useState(0);
  const [yksYear, setYksYear] = useState<YksYear>(settings.yksYear ?? 2027);
  const [yksField, setYksField] = useState<YksField>(settings.yksField ?? 'SAY');
  const [gradeLevel, setGradeLevel] = useState<GradeLevel>(
    settings.gradeLevel ?? defaultGradeForYear(settings.yksYear ?? 2027),
  );
  const [examDate, setExamDate] = useState(settings.examDate);
  const [dailyGoal, setDailyGoal] = useState(settings.dailyGoal);
  const [dailyStudyMinutes, setDailyStudyMinutes] = useState(settings.dailyStudyMinutes ?? 90);

  const [remindersEnabled, setRemindersEnabled] = useState(
    settings.streakReminders?.enabled ?? false,
  );
  const [permissionAsked, setPermissionAsked] = useState(
    settings.streakReminders?.permissionAsked ?? false,
  );
  const [reminderTime, setReminderTime] = useState(
    settings.streakReminders?.reminderTime ?? DEFAULT_STREAK_REMINDERS.reminderTime,
  );
  const [reminderTone, setReminderTone] = useState<'calm' | 'energetic'>(
    settings.streakReminders?.motivationalTone ?? DEFAULT_STREAK_REMINDERS.motivationalTone,
  );
  const [permHint, setPermHint] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  // Sync local state cleanly whenever the onboarding modal opens
  useEffect(() => {
    if (!open) return;
    const yr = settings.yksYear ?? 2027;
    setStep(0);
    setYksYear(yr);
    setYksField(settings.yksField ?? 'SAY');
    setGradeLevel(settings.gradeLevel ?? defaultGradeForYear(yr));
    setExamDate(settings.examDate);
    setDailyGoal(settings.dailyGoal);
    setDailyStudyMinutes(settings.dailyStudyMinutes ?? 90);
    setRemindersEnabled(settings.streakReminders?.enabled ?? false);
    setPermissionAsked(settings.streakReminders?.permissionAsked ?? false);
    setReminderTime(settings.streakReminders?.reminderTime ?? '19:30');
    setReminderTone(settings.streakReminders?.motivationalTone ?? 'calm');
    setPermHint(null);
  }, [open]);

  const detectedSystem = detectCurriculumSystem(yksYear, 'auto');
  const isMaarif = detectedSystem === 'maarif';
  const isLast = step === STEP_BADGES.length - 1;
  const remaining = daysUntil(examDate);

  const handleSelectYear = (year: YksYear) => {
    setYksYear(year);
    setExamDate(defaultExamDateForYksYear(year));
    setGradeLevel(defaultGradeForYear(year));
  };

  const handleToggleReminders = async (enabled: boolean) => {
    setRemindersEnabled(enabled);
    setPermHint(null);
    if (!enabled) return;

    setPermissionAsked(true);
    const status = await requestStreakNotificationPermission();
    if (status === 'denied') {
      setPermHint('Tarayıcı bildirim izni kapalı; dilediğinde Ayarlar’dan izin verebilirsin.');
    } else if (status === 'unsupported') {
      setPermHint('Bu tarayıcı yerel bildirimleri desteklemiyor; uygulama içi seri takibin aktif kalır.');
    } else {
      setPermHint('Harika! Her gün seçtiğin saatte sakin bir hatırlatma hazır.');
    }
  };

  const persistOnboardingSettings = async () => {
    const saved = await updateSettings({
      yksYear,
      yksField,
      gradeLevel,
      curriculumOverride: 'auto',
      examDate: examDate || defaultExamDateForYksYear(yksYear),
      dailyGoal,
      dailyStudyMinutes,
      streakReminders: {
        ...DEFAULT_STREAK_REMINDERS,
        ...(settings.streakReminders ?? {}),
        enabled: remindersEnabled,
        permissionAsked,
        reminderTime,
        motivationalTone: reminderTone,
      },
    });
    void syncStreakReminderSchedule(saved);
  };

  const finishEmpty = async () => {
    await persistOnboardingSettings();
    await setOnboardingDone(true);
    onClose();
  };

  const finishWithTour = async () => {
    await persistOnboardingSettings();
    await setOnboardingDone(true);
    onClose();
    navigate('#/review');
    window.setTimeout(() => {
      startAppTour();
    }, 120);
  };

  const finishWithDemo = async () => {
    setLoadingDemo(true);
    try {
      await persistOnboardingSettings();
      const counts = await seedDemoData();
      await setOnboardingDone(true);
      toast(`${counts.questions} örnek YKS sorusu ve ${counts.denemeler} deneme yüklendi.`, 'success');
      onClose();
      navigate('#/review');
    } catch (err) {
      console.error('[onboarding] seed failed:', err);
      toast('Örnek veriler yüklenirken hata oluştu.', 'error');
    } finally {
      setLoadingDemo(false);
    }
  };

  const readyPills: ReadonlyArray<{ icon: IconName; title: string; sub: string }> = [
    { icon: 'flame', title: 'Seri Rozetleri', sub: '10–200 gün ödülleri' },
    {
      icon: 'book-open',
      title: isMaarif ? 'Maarif Konuları' : 'Klasik Konular',
      sub: isMaarif ? `YKS ${yksYear} Maarif` : 'YKS 2027 TYT–AYT',
    },
    { icon: 'calendar', title: 'Program & Kronometre', sub: 'Uyum + ders sayacı' },
    { icon: 'vault', title: 'Soru Kasası', sub: 'FSRS & Kör Nokta' },
  ];

  return (
    <Modal open={open} onClose={finishEmpty} title="Questmark'a Hoş Geldin" dismissible={!loadingDemo}>
      <div className="qm-onb-wrap">
        {/* Progress Header */}
        <div className="qm-onb-top">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <BrandMark size={24} variant="tile" />
            <Badge tone="primary">{STEP_BADGES[step]}</Badge>
          </div>
          <div className="qm-onb-dots" aria-hidden="true">
            {STEP_BADGES.map((_, idx) => (
              <span
                key={idx}
                className={`qm-onb-dot ${idx === step ? 'active' : idx < step ? 'done' : ''}`}
              />
            ))}
          </div>
        </div>

        {/* STEP 1 — YKS Year & Auto Curriculum Detection */}
        {step === 0 && (
          <div className="qm-onb-step">
            <div>
              <h3 className="qm-onb-title">Hangi YKS&apos;ye Giriyorsun?</h3>
              <p className="qm-onb-sub">
                Sınav yılına göre müfredat havuzun ve geri sayımın otomatik ayarlanır.
              </p>
            </div>

            <div className="qm-onb-year-grid" role="radiogroup" aria-label="YKS Sınav Yılı">
              {YEAR_OPTIONS.map((opt) => {
                const selected = yksYear === opt.year;
                return (
                  <button
                    key={opt.year}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`onboarding-year-${opt.year}`}
                    className={`qm-onb-year-card ${selected ? 'selected' : ''}`}
                    onClick={() => handleSelectYear(opt.year)}
                  >
                    <div className="qm-onb-year-head">
                      <span className="qm-onb-year-label tabular">{opt.label}</span>
                      <span className="qm-onb-year-grade">{opt.gradeLabel}</span>
                    </div>
                    <span className="qm-onb-year-curr">{opt.curriculumLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="qm-field">
              <span className="qm-field-label">Hedef Alanın</span>
              <div className="qm-chip-group">
                {FIELD_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.value}
                    selected={yksField === opt.value}
                    onClick={() => setYksField(opt.value)}
                  >
                    {opt.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div
              className={`qm-onb-callout ${isMaarif ? 'is-maarif' : 'is-klasik'}`}
              data-testid="onboarding-curriculum-detected"
            >
              <span className="qm-onb-callout-icon">
                <Icon name={isMaarif ? 'sparkles' : 'book-open'} size={18} />
              </span>
              <div className="qm-onb-callout-copy">
                <strong className="qm-onb-callout-title">
                  {isMaarif
                    ? 'Türkiye Yüzyılı Maarif Modeli algılandı'
                    : 'Klasik MEB Müfredatı (YKS 2027) seçildi'}
                </strong>
                <p className="qm-onb-callout-desc">
                  {yksYear === 2028
                    ? '11. sınıf Maarif konuları + YKS 2028 TYT havuzu senin için otomatik hazırlandı.'
                    : yksYear === 2029
                      ? '10. sınıf Maarif temeli + YKS 2029 TYT havuzu senin için otomatik hazırlandı.'
                      : 'Güncel YKS 2027 TYT ve AYT konu havuzu aktif.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2 — Daily Goal & Opt-In Streak Reminder */}
        {step === 1 && (
          <div className="qm-onb-step">
            <div>
              <h3 className="qm-onb-title">Günlük Hedef &amp; Seri Hatırlatıcı</h3>
              <p className="qm-onb-sub">
                Kendi temponu seç. Kör Nokta kontrolü ve FSRS tekrarların bu hedefe göre dengelenir.
              </p>
            </div>

            <div className="qm-field">
              <span className="qm-field-label">Günlük Tekrar Hedefi (Kart)</span>
              <div className="qm-chip-group">
                {DAILY_GOAL_PRESETS.map((goal) => (
                  <Chip
                    key={goal}
                    selected={dailyGoal === goal}
                    onClick={() => setDailyGoal(goal)}
                  >
                    {goal} kart
                  </Chip>
                ))}
              </div>
            </div>

            <div className="qm-field">
              <span className="qm-field-label">Günlük Çalışma Süresi</span>
              <div className="qm-chip-group">
                {STUDY_MINUTE_PRESETS.map((mins) => (
                  <Chip
                    key={mins}
                    selected={dailyStudyMinutes === mins}
                    onClick={() => setDailyStudyMinutes(mins)}
                  >
                    {mins} dk
                  </Chip>
                ))}
              </div>
            </div>

            <div className="qm-onb-reminder-box">
              <Switch
                label="Günlük seri & motivasyon hatırlatıcısı"
                description="İsteğe bağlı — gün içinde çalışmadıysan nazikçe hatırlatır."
                checked={remindersEnabled}
                onChange={(checked) => void handleToggleReminders(checked)}
              />

              {remindersEnabled && (
                <div className="qm-onb-reminder-controls">
                  <div className="qm-onb-reminder-row">
                    <div className="qm-field" style={{ flex: '1 1 130px' }}>
                      <label htmlFor="qm-onb-rem-time" className="qm-field-label">
                        Hatırlatma Saati
                      </label>
                      <input
                        id="qm-onb-rem-time"
                        type="time"
                        className="qm-input tabular"
                        value={reminderTime}
                        onChange={(e) => setReminderTime(e.target.value || '19:30')}
                      />
                    </div>
                    <div className="qm-field" style={{ flex: '1.2 1 160px' }}>
                      <span className="qm-field-label">Mesaj Tonu</span>
                      <SegmentedControl<'calm' | 'energetic'>
                        ariaLabel="Hatırlatma tonu"
                        fullWidth
                        value={reminderTone}
                        options={[
                          { value: 'calm', label: 'Sakin' },
                          { value: 'energetic', label: 'Enerjik' },
                        ]}
                        onChange={setReminderTone}
                      />
                    </div>
                  </div>
                  {permHint && <p className="qm-onb-perm-hint">{permHint}</p>}
                </div>
              )}

              <p className="qm-onb-reminder-note">
                İstemediğin an Ayarlar&apos;dan tek dokunuşla kapatabilirsin.
              </p>
            </div>
          </div>
        )}

        {/* STEP 3 — Ready Preview & Launch Tour / Direct / Demo */}
        {step === 2 && (
          <div className="qm-onb-step">
            <div>
              <h3 className="qm-onb-title">%100 Cihazında · Başlamaya Hazırsın</h3>
              <p className="qm-onb-sub">
                Hesap yok, reklam yok, abonelik yok. Tüm soruların ve programın yalnızca sende saklanır.
              </p>
            </div>

            <div className="qm-onb-ready-grid">
              {readyPills.map((item) => (
                <div key={item.title} className="qm-onb-ready-pill">
                  <span className="qm-onb-ready-icon">
                    <Icon name={item.icon} size={17} />
                  </span>
                  <div className="qm-onb-ready-copy">
                    <strong>{item.title}</strong>
                    <span>{item.sub}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="qm-onb-date-box">
              <TextField
                type="date"
                label="Hedef YKS (TYT) Sınav Tarihin"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                hint={
                  remaining > 0
                    ? `Geri sayım: YKS ${yksYear}'ye ${remaining} gün. İstediğin zaman Ayarlar'dan güncelleyebilirsin.`
                    : 'ÖSYM takvimine göre hedef tarihini seç.'
                }
              />
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="qm-onb-footer">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={loadingDemo}>
              Geri
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => void finishEmpty()} disabled={loadingDemo}>
              Atla
            </Button>
          )}

          {!isLast ? (
            <Button variant="primary" onClick={() => setStep((s) => s + 1)}>
              Devam
            </Button>
          ) : (
            <div className="qm-onb-finish-actions">
              <Button
                variant="ghost"
                size="sm"
                data-testid="onboarding-finish-direct"
                onClick={() => void finishEmpty()}
                disabled={loadingDemo}
              >
                Direkt Başla
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="sparkles"
                loading={loadingDemo}
                onClick={() => void finishWithDemo()}
              >
                Örnek verilerle dene
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon="compass"
                data-testid="onboarding-start-tour"
                onClick={() => void finishWithTour()}
                disabled={loadingDemo}
              >
                Uygulama Turuyla Başla
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
