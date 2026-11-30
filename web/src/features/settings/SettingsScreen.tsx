import { AiSettingsSection } from '../../ai/ui/AiSettingsSection';
import { BackupSection } from '../../archive/ui/BackupSection';
import { AboutSection } from './AboutSection';
import { GeneralSection } from './GeneralSection';

export function SettingsScreen() {
  return (
    <div className="qm-page">
      <header className="qm-page-header">
        <div>
          <h1 className="qm-page-title">Ayarlar</h1>
          <p className="qm-page-subtitle">
            Tema, YKS hedef tarihi, net hedefleri, tekrar planı, AI rehberi ve yerel yedekleme.
          </p>
        </div>
      </header>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        <GeneralSection />
        <AiSettingsSection />
        <BackupSection />
        <AboutSection />
      </div>
    </div>
  );
}

export default SettingsScreen;
