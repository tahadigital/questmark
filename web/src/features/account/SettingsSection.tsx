import { AiSettingsSection } from '../../ai/ui/AiSettingsSection';
import { BackupSection } from '../../archive/ui/BackupSection';
import { PageHeader } from '../../ui';
import { AboutSection } from '../settings/AboutSection';
import { GeneralSection } from '../settings/GeneralSection';
import { StudySettingsSection } from '../settings/StudySettingsSection';
import './account.css';

export type SettingsSectionId = 'general' | 'study' | 'ai' | 'backup' | 'about';

const SECTION_META: Record<SettingsSectionId, { title: string; info: string }> = {
  general: {
    title: 'Genel',
    info: 'YKS yılı, müfredat sistemi, sınav tarihi, seri hatırlatıcıları ve uygulama turu.',
  },
  study: {
    title: 'Çalışma',
    info: 'Günlük kart hedefi, FSRS hatırlama oranı, kör nokta kontrolü ve YKS net hedefleri.',
  },
  ai: {
    title: 'Yapay Zeka',
    info: 'Sokratik çözüm rehberi sağlayıcısı, model, görsel gönderimi ve önbellek.',
  },
  backup: {
    title: 'Yedek',
    info: 'Tüm verilerini tek .qmark dosyasıyla dışa aktar, paylaş veya başka cihazla birleştir.',
  },
  about: {
    title: 'Hakkında',
    info: 'Uygulama sürümü, platform bilgisi, geliştirici ve yerel gizlilik ilkeleri.',
  },
};

export function SettingsSection({ section }: { section: SettingsSectionId }): JSX.Element {
  const meta = SECTION_META[section] ?? SECTION_META.general;

  return (
    <div className="qm-page qm-acc-page" data-testid={`settings-section-${section}`}>
      <PageHeader title={meta.title} back="#/account/settings" info={meta.info} />

      <div className="qm-fade-in">
        {section === 'general' && <GeneralSection />}
        {section === 'study' && <StudySettingsSection />}
        {section === 'ai' && <AiSettingsSection />}
        {section === 'backup' && <BackupSection />}
        {section === 'about' && <AboutSection />}
      </div>
    </div>
  );
}
