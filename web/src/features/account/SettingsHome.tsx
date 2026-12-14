import { NavTile, PageHeader, TileGrid } from '../../ui';
import './account.css';

export function SettingsHome(): JSX.Element {
  return (
    <div className="qm-page qm-acc-page" data-testid="settings-home">
      <PageHeader
        title="Ayarlar"
        back="#/account"
        info="YKS müfredatı, çalışma hedefleri, yapay zeka rehberi, yerel yedek ve uygulama bilgileri."
      />

      <TileGrid columns={2}>
        <NavTile
          icon="calendar"
          label="Genel"
          href="#/account/settings/general"
          tone="slate"
          info="YKS yılı, alan, müfredat, sınav tarihi, bildirimler ve örnek veri."
          data-testid="settings-tile-general"
        />
        <NavTile
          icon="target"
          label="Çalışma"
          href="#/account/settings/study"
          tone="teal"
          info="Günlük tekrar hedefi, FSRS hatırlama oranı, kör nokta ve net hedefleri."
          data-testid="settings-tile-study"
        />
        <NavTile
          icon="sparkles"
          label="Yapay Zeka"
          href="#/account/settings/ai"
          tone="violet"
          info="Sokratik çözüm rehberi sağlayıcısı, model ve API anahtarı ayarları."
          data-testid="settings-tile-ai"
        />
        <NavTile
          icon="download"
          label="Yedek"
          href="#/account/settings/backup"
          tone="amber"
          info=".qmark arşivi oluştur, cihazlar arası aktar veya geri yükle."
          data-testid="settings-tile-backup"
        />
        <NavTile
          icon="shield"
          label="Hakkında"
          href="#/account/settings/about"
          tone="indigo"
          info="Sürüm, geliştirici bağlantıları ve gizlilik bilgileri."
          data-testid="settings-tile-about"
        />
      </TileGrid>
    </div>
  );
}
