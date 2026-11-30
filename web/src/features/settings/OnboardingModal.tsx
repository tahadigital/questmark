import { useState } from 'react';
import { navigate } from '../../app/router';
import { toast } from '../../core/events';
import { setOnboardingDone, updateSettings, useSettings } from '../../core/settings';
import { daysUntil } from '../../core/time';
import { seedDemoData } from '../../dev/seed';
import { Badge, BrandMark, Button, Icon, type IconName, Modal, TextField } from '../../ui';

interface Slide {
  icon: IconName;
  badge: string;
  title: string;
  body: string;
  bullets: string[];
}

const SLIDES: Slide[] = [
  {
    icon: 'repeat',
    badge: '1 / 3 · Aktif Tekrar',
    title: 'Kaydırarak Hatırla, Kalıcı Öğren',
    body: 'Soruları pasifçe izlemek yerine kartı önce kendin çözmeye çalış; tek kaydırmayla FSRS planına al.',
    bullets: [
      'Sağa kaydır (Çözdüm) → kavrama düzeyini seç, aralık otomatik uzasın.',
      'Sola kaydır (Takıldım) → kademeli Sokratik ipucu + hata etiketi.',
      'Yukarı kaydır → kişisel PDF kitap seçkine ekle.',
    ],
  },
  {
    icon: 'sparkles',
    badge: '2 / 3 · Kör Nokta',
    title: 'Sahte Özgüveni Yakalayan Kör Nokta',
    body: '"Tam kavradım" dediğin ama uzun süredir görmediğin sorular, unutulmadan hemen önce sessizce tekrar karşına çıkar.',
    bullets: [
      'Sınav tarihine göre aralık tavanı — YKS sonrasına kart sarkmaz.',
      'Kronik takıldığın soruları tek dokunuşla fasikül PDF olarak bas.',
      'Deneme bazlı hata analizi ve Zayıf Halka matrisi.',
    ],
  },
  {
    icon: 'shield',
    badge: '3 / 3 · Yerel & Gizli',
    title: '%100 Cihazında, Aboneliksiz ve Çevrimdışı',
    body: 'Hesap yok, reklam yok, bulut kilidi yok. Tüm soruların ve görsellerin yalnızca cihazında saklanır.',
    bullets: [
      'Kütüphanede, metroda internetsiz tam hızla çalış.',
      'Tek dosya .qmark yedeğiyle Android ⇄ Masaüstü kolayca eşitle.',
      'İstersen kendi AI anahtarını ekle ya da çevrimdışı rehberle devam et.',
    ],
  },
];

export interface OnboardingModalProps {
  open: boolean;
  onClose(): void;
}

export function OnboardingModal({ open, onClose }: OnboardingModalProps) {
  const settings = useSettings();
  const [step, setStep] = useState(0);
  const [examDate, setExamDate] = useState(settings.examDate);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const slide = SLIDES[step];
  const isLast = step === SLIDES.length - 1;
  const remaining = daysUntil(examDate);

  const finishEmpty = async () => {
    if (examDate && examDate !== settings.examDate) {
      await updateSettings({ examDate });
    }
    await setOnboardingDone(true);
    onClose();
  };

  const finishWithDemo = async () => {
    setLoadingDemo(true);
    try {
      if (examDate && examDate !== settings.examDate) {
        await updateSettings({ examDate });
      }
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

  return (
    <Modal open={open} onClose={finishEmpty} title="Questmark'a Hoş Geldin" dismissible={!loadingDemo}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <BrandMark size={24} variant="tile" />
            <Badge tone="primary">{slide.badge}</Badge>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            {SLIDES.map((_, idx) => (
              <span
                key={idx}
                style={{
                  width: idx === step ? 20 : 8,
                  height: 8,
                  borderRadius: 999,
                  background: idx === step ? 'var(--primary)' : 'var(--border)',
                  transition: 'width 180ms ease',
                }}
              />
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--space-3)',
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 'var(--radius-m)',
              background: 'var(--primary-soft)',
              color: 'var(--primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon name={slide.icon} size={24} />
          </div>
          <h3 style={{ margin: 0, fontSize: 'var(--fs-l)', lineHeight: 1.3 }}>{slide.title}</h3>
        </div>

        <p style={{ margin: 0, color: 'var(--text-2)', fontSize: 'var(--fs-s)' }}>{slide.body}</p>

        <ul
          style={{
            margin: 0,
            paddingLeft: 18,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: 'var(--fs-s)',
            color: 'var(--text)',
          }}
        >
          {slide.bullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>

        {isLast && (
          <div
            style={{
              padding: 'var(--space-3)',
              borderRadius: 'var(--radius-m)',
              background: 'var(--surface-2)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-2)',
            }}
          >
            <TextField
              type="date"
              label="Hedef YKS (TYT) Sınav Tarihin"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              hint={
                remaining > 0
                  ? `Geri sayım: YKS'ye ${remaining} gün. ÖSYM takvimine göre istediğin zaman Ayarlar'dan güncelleyebilirsin.`
                  : 'ÖSYM takvimine göre hedef tarihini seç.'
              }
            />
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--space-2)',
            paddingTop: 'var(--space-2)',
            borderTop: '1px solid var(--border)',
          }}
        >
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={loadingDemo}>
              Geri
            </Button>
          ) : (
            <Button variant="ghost" onClick={finishEmpty} disabled={loadingDemo}>
              Atla
            </Button>
          )}

          {!isLast ? (
            <Button variant="primary" onClick={() => setStep((s) => s + 1)}>
              Devam
            </Button>
          ) : (
            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={finishEmpty} disabled={loadingDemo}>
                Boş başla
              </Button>
              <Button
                variant="primary"
                icon="sparkles"
                loading={loadingDemo}
                onClick={finishWithDemo}
              >
                Örnek verilerle dene
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
