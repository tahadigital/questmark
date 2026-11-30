import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { navigate } from '../../app/router';
import { toast } from '../../core/events';
import { updateSettings, useSettings } from '../../core/settings';
import { daysUntil } from '../../core/time';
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

export function GeneralSection() {
  const settings = useSettings();
  const seedPresent = useLiveQuery(() => isSeedLoaded(), [], false) ?? false;
  const [busyDemo, setBusyDemo] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const remainingDays = daysUntil(settings.examDate);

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
              Önerilen %90. Yüksek değer daha sık tekrar, daha güçlü kalıcılık demektir.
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
              Standart desteye &quot;Tam Kavradım&quot; kartlarından sessizce eklenen kontrol oranı.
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
            description="Kart uçuşu yerine sade geçiş kullan."
            checked={settings.reduceMotion === true}
            onChange={(reduce) => void updateSettings({ reduceMotion: reduce ? true : 'system' })}
          />
        </div>
      </Card>

      {/* YKS Net Targets & Study Plan (v2.0) */}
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
                Müfredat Hakimiyet Haritası ve 7 günlük akıllı çalışma planını kişiselleştirir.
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

      {/* Demo Data & Onboarding */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>Örnek Veri Seti &amp; Tanıtım</h2>
              <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                20 gerçekçi TYT/AYT sorusu, 3 deneme, 9 Altın Kural, 2 Mini Deneme ve 4 Kör Nokta
                kartı ile tüm v2.0 modüllerini hemen test et.
              </p>
            </div>
            {seedPresent && <Badge tone="success">Yüklü</Badge>}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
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
