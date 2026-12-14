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
  InfoTip,
  Modal,
  SegmentedControl,
  Switch,
  TextField,
} from '../../ui';
import { startAppTour } from '../tour';

interface YearOption {
  year: YksYear;
  label: string;
  tag: string;
  defaultGrade: GradeLevel;
}

const YEAR_OPTIONS: readonly YearOption[] = [
  { year: 2027, label: 'YKS 2027', tag: 'Klasik', defaultGrade: '12' },
  { year: 2028, label: 'YKS 2028', tag: 'Maarif', defaultGrade: '11' },
  { year: 2029, label: 'YKS 2029', tag: 'Maarif', defaultGrade: '10' },
] as const;

const FIELD_OPTIONS: ReadonlyArray<{ value: YksField; label: string }> = [
  { value: 'SAY', label: 'SAY' },
  { value: 'EA', label: 'EA' },
  { value: 'SOZ', label: 'SÖZ' },
  { value: 'DIL', label: 'DİL' },
];

const DAILY_GOAL_PRESETS = [10, 20, 30, 50] as const;
const TOTAL_STEPS = 3;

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
  const [loadingDemo, setLoadingDemo] = useState(false);

  useEffect(() => {
    if (!open) return;
    const yr = settings.yksYear ?? 2027;
    setStep(0);
    setYksYear(yr);
    setYksField(settings.yksField ?? 'SAY');
    setGradeLevel(settings.gradeLevel ?? defaultGradeForYear(yr));
    setExamDate(settings.examDate);
    setDailyGoal(settings.dailyGoal);
    setRemindersEnabled(settings.streakReminders?.enabled ?? false);
    setPermissionAsked(settings.streakReminders?.permissionAsked ?? false);
    setReminderTime(settings.streakReminders?.reminderTime ?? '19:30');
    setReminderTone(settings.streakReminders?.motivationalTone ?? 'calm');
  }, [open]);

  const detectedSystem = detectCurriculumSystem(yksYear, 'auto');
  const isMaarif = detectedSystem === 'maarif';
  const isLast = step === TOTAL_STEPS - 1;
  const remaining = daysUntil(examDate);

  const handleSelectYear = (year: YksYear) => {
    setYksYear(year);
    setExamDate(defaultExamDateForYksYear(year));
    setGradeLevel(defaultGradeForYear(year));
  };

  const handleToggleReminders = async (enabled: boolean) => {
    setRemindersEnabled(enabled);
    if (!enabled) return;
    setPermissionAsked(true);
    const status = await requestStreakNotificationPermission();
    if (status === 'denied') {
      toast('Tarayıcı bildirim izni kapalı.', 'info');
    } else if (status === 'granted') {
      toast('Hatırlatıcı hazır.', 'success');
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
      toast(`${counts.questions} örnek soru yüklendi.`, 'success');
      onClose();
      navigate('#/review');
    } catch (err) {
      console.error('[onboarding] seed failed:', err);
      toast('Örnek veriler yüklenemedi.', 'error');
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <Modal open={open} onClose={finishEmpty} title="Questmark" dismissible={!loadingDemo}>
      <div className="qm-onb-wrap">
        {/* Progress Header */}
        <div className="qm-onb-top">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <BrandMark size={24} variant="tile" />
            <Badge tone="primary" className="tabular">
              {step + 1} / {TOTAL_STEPS}
            </Badge>
          </div>
          <div className="qm-onb-dots" aria-hidden="true">
            {[0, 1, 2].map((idx) => (
              <span
                key={idx}
                className={`qm-onb-dot ${idx === step ? 'active' : idx < step ? 'done' : ''}`}
              />
            ))}
          </div>
        </div>

        {/* STEP 1 — YKS Year & Field */}
        {step === 0 && (
          <div key="step-0" className="qm-onb-v5-step">
            <div className="qm-onb-v5-head">
              <h3 className="qm-onb-v5-title">YKS Yılın?</h3>
              <InfoTip
                text="Sınav yılına göre müfredat havuzun (YKS 2028+ Maarif Modeli, 2027 Klasik MEB) ve geri sayımın otomatik ayarlanır."
                size={16}
              />
            </div>

            <div className="qm-onb-year-grid qm-stagger" role="radiogroup" aria-label="YKS Yılı">
              {YEAR_OPTIONS.map((opt) => {
                const selected = yksYear === opt.year;
                return (
                  <button
                    key={opt.year}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`onboarding-year-${opt.year}`}
                    className={`qm-onb-year-card qm-press ${selected ? 'selected' : ''}`}
                    onClick={() => handleSelectYear(opt.year)}
                  >
                    <span className="qm-onb-year-label tabular">{opt.label}</span>
                    <span className="qm-onb-year-grade">{opt.tag}</span>
                  </button>
                );
              })}
            </div>

            <div className="qm-field">
              <span className="qm-field-label">Alan</span>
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
              style={{ display: 'flex', alignItems: 'center', gap: 8 }}
              data-testid="onboarding-curriculum-detected"
            >
              <Badge tone={isMaarif ? 'primary' : 'info'}>
                <Icon name={isMaarif ? 'sparkles' : 'book-open'} size={13} />
                <span>{isMaarif ? 'Maarif Modeli' : 'Klasik MEB'}</span>
              </Badge>
            </div>
          </div>
        )}

        {/* STEP 2 — Daily Goal & Reminder */}
        {step === 1 && (
          <div key="step-1" className="qm-onb-v5-step">
            <div className="qm-onb-v5-head">
              <h3 className="qm-onb-v5-title">Günlük Hedefin?</h3>
              <InfoTip
                text="Günlük tekrar hedefin FSRS planlayıcısını dengeler. İstersen günlük seri hatırlatıcısı da açabilirsin."
                size={16}
              />
            </div>

            <div className="qm-field">
              <span className="qm-field-label">Günlük Kart</span>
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

            <div className="qm-onb-reminder-box">
              <Switch
                label="Seri Hatırlatıcı"
                checked={remindersEnabled}
                onChange={(checked) => void handleToggleReminders(checked)}
              />

              {remindersEnabled && (
                <div className="qm-onb-reminder-controls qm-fade-in">
                  <div className="qm-onb-reminder-row">
                    <div className="qm-field" style={{ flex: '1 1 120px' }}>
                      <label htmlFor="qm-onb-rem-time" className="qm-field-label">
                        Saat
                      </label>
                      <input
                        id="qm-onb-rem-time"
                        type="time"
                        className="qm-input tabular"
                        value={reminderTime}
                        onChange={(e) => setReminderTime(e.target.value || '19:30')}
                      />
                    </div>
                    <div className="qm-field" style={{ flex: '1.2 1 150px' }}>
                      <span className="qm-field-label">Ton</span>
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
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 3 — Ready */}
        {step === 2 && (
          <div key="step-2" className="qm-onb-v5-step">
            <div className="qm-onb-v5-head">
              <h3 className="qm-onb-v5-title">Hazırsın!</h3>
              <InfoTip
                text="Hesap yok, reklam yok, abonelik yok. Tüm soruların ve çalışma verilerin yalnızca bu cihazda saklanır."
                size={16}
              />
            </div>

            <div className="qm-onb-date-box">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <span className="qm-field-label">Sınav Tarihi</span>
                {remaining > 0 && (
                  <Badge tone="primary" className="tabular">
                    {remaining} gün
                  </Badge>
                )}
              </div>
              <TextField
                type="date"
                aria-label="Sınav Tarihi"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Badge tone="neutral">YKS {yksYear}</Badge>
              <Badge tone="neutral">{yksField}</Badge>
              <Badge tone="neutral">{dailyGoal} kart/gün</Badge>
              <Badge tone="success">%100 Yerel</Badge>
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
                Örnek Veri
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon="compass"
                data-testid="onboarding-start-tour"
                onClick={() => void finishWithTour()}
                disabled={loadingDemo}
              >
                Turla Başla
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
