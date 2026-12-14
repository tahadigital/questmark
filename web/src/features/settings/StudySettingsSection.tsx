import { updateSettings, useSettings } from '../../core/settings';
import { Card, InfoTip, Switch, TextField } from '../../ui';

export function StudySettingsSection(): JSX.Element {
  const settings = useSettings();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {/* FSRS & Blind Spot */}
      <Card data-testid="settings-study-scheduler-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Tekrar Planlayıcı</h2>
              <InfoTip
                text="FSRS aralıklı tekrar algoritması, günlük kart limitleri ve Kör Nokta kontrol oranını ayarlar."
                size={15}
              />
            </div>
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
              min={5}
              max={200}
              label="Günlük Hedef"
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
              label="Yeni Kart"
              value={String(settings.dailyNewLimit)}
              onChange={(e) => {
                const v = Math.max(5, Math.min(200, Number(e.target.value) || 40));
                void updateSettings({ dailyNewLimit: v });
              }}
            />
          </div>

          <div className="qm-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="qm-set-row-label">
                <label htmlFor="qm-retention" className="qm-field-label">
                  Hatırlama Oranı
                </label>
                <InfoTip
                  text="Önerilen %90. Yüksek değer kartları daha sık tekrar ettirir."
                  size={14}
                />
              </span>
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
          </div>

          <div className="qm-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="qm-set-row-label">
                <label htmlFor="qm-bs-ratio" className="qm-field-label">
                  Kör Nokta
                </label>
                <InfoTip
                  text="Tam kavranan kartlardan gizli doğrulama için araya eklenen oran."
                  size={14}
                />
              </span>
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
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <Switch
                label="Dokunsal Titreşim"
                checked={settings.haptics}
                onChange={(haptics) => void updateSettings({ haptics })}
              />
            </div>
            <InfoTip text="Kaydırma eşiğinde hafif titreşim verir (Android)." size={14} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <Switch
                label="Yukarı Çözüm"
                checked={settings.swipeUpContinues}
                onChange={(swipeUpContinues) => void updateSettings({ swipeUpContinues })}
              />
            </div>
            <InfoTip
              text="Açıkken yukarı kaydırınca çözüm de açılır; kapalıyken soruyu kitap seçkisine ekler."
              size={14}
            />
          </div>
        </div>
      </Card>

      {/* Net Targets */}
      <Card data-testid="settings-net-targets-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Net Hedefleri</h2>
              <InfoTip
                text="Müfredat haritası ve haftalık çalışma planı dağılımında kullanılır."
                size={15}
              />
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: 'var(--space-3)',
            }}
          >
            <TextField
              type="number"
              min={0}
              max={120}
              step={0.5}
              label="TYT Neti"
              value={String(settings.targetTytNet ?? 85)}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                void updateSettings({ targetTytNet: Math.max(0, Math.min(120, parsed)) });
              }}
            />
            <TextField
              type="number"
              min={0}
              max={80}
              step={0.5}
              label="AYT Neti"
              value={String(settings.targetAytNet ?? 55)}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                void updateSettings({ targetAytNet: Math.max(0, Math.min(80, parsed)) });
              }}
            />
            <TextField
              type="number"
              min={15}
              max={600}
              step={15}
              label="Günlük Süre (dk)"
              value={String(settings.dailyStudyMinutes ?? 90)}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                void updateSettings({
                  dailyStudyMinutes: Math.max(15, Math.min(600, Math.round(parsed))),
                });
              }}
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
