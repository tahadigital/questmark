import { navigate } from '../../app/router';
import { COMMUNITY_WEB_URL } from '../../core/communityConfig';
import { platform } from '../../core/platform';
import {
  QUESTMARK_DEVELOPER_EMAIL,
  QUESTMARK_DEVELOPER_NAME,
  QUESTMARK_RELEASE_LABEL,
  QUESTMARK_SITE_URL,
  QUESTMARK_VERSION,
} from '../../core/version';
import { Badge, BrandWordmark, Button, Card, Icon } from '../../ui';

const PLATFORM_LABELS: Record<typeof platform.kind, string> = {
  android: 'Android Uygulaması',
  desktop: 'macOS Masaüstü',
  web: 'Web / PWA',
};

export function AboutSection() {
  return (
    <Card glass>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 'var(--space-3)',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <BrandWordmark size="lg" variant="tile" badge={QUESTMARK_RELEASE_LABEL} />
            <p style={{ margin: 0, fontSize: 'var(--fs-s)', color: 'var(--text-2)' }}>
              Sorularını işaretle, eksiklerini tamamla, serini büyüt.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Badge tone="primary" className="tabular">
              v{QUESTMARK_VERSION}
            </Badge>
            <Badge tone="neutral">{PLATFORM_LABELS[platform.kind]}</Badge>
          </div>
        </div>

        {/* Developer Attribution & Live Links */}
        <div
          style={{
            padding: 'var(--space-3)',
            borderRadius: 'var(--radius-m)',
            background: 'var(--glass-bg-subtle)',
            border: '1px solid var(--glass-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-2)',
          }}
          data-testid="about-developer-card"
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 'var(--space-2)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)', fontWeight: 600 }}>
                Geliştirici &amp; İletişim
              </span>
              <span style={{ fontSize: 'var(--fs-s)', fontWeight: 700, color: 'var(--text)' }}>
                {QUESTMARK_DEVELOPER_NAME}{' '}
                <span style={{ color: 'var(--text-3)', fontWeight: 500 }}>·</span>{' '}
                <a
                  href={`mailto:${QUESTMARK_DEVELOPER_EMAIL}`}
                  style={{ fontWeight: 600 }}
                >
                  {QUESTMARK_DEVELOPER_EMAIL}
                </a>
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <a
                href={QUESTMARK_SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="qm-btn qm-btn-secondary qm-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Icon name="globe" size={14} />
                <span>questmark.pages.dev</span>
              </a>
              <a
                href={COMMUNITY_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="qm-btn qm-btn-secondary qm-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Icon name="users" size={14} />
                <span>Topluluk Web (Beta)</span>
              </a>
            </div>
          </div>
        </div>

        {/* Privacy & Local-First Summary */}
        <div
          style={{
            padding: 'var(--space-3)',
            borderRadius: 'var(--radius-m)',
            background: 'var(--glass-bg-subtle)',
            border: '1px solid var(--glass-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-2)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 'var(--fs-s)',
              fontWeight: 700,
              color: 'var(--text)',
            }}
          >
            <Icon name="shield" size={16} style={{ color: 'var(--primary)' }} />
            <span>Gizlilik Özeti — {QUESTMARK_RELEASE_LABEL} %100 Yerel ve Çevrimdışı</span>
          </div>
          <ul
            style={{
              margin: 0,
              paddingLeft: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
              fontSize: 'var(--fs-xs)',
              color: 'var(--text-2)',
              lineHeight: 1.45,
            }}
          >
            <li>
              Tüm soruların, Maarif/Klasik konu ilerlemen, haftalık programın, ders kronometre
              kayıtların, seri rozetlerin ve sesli notların yalnızca bu cihazda (IndexedDB) saklanır.
            </li>
            <li>
              Hesap, abonelik, reklam veya kullanım takibi yoktur; kamera, mikrofon ve isteğe bağlı
              seri bildirimleri yalnızca cihaz içinde çalışır.
            </li>
            <li>
              İsteğe bağlı AI Rehberi ve ekstra konu soruları kendi anahtarınla seçtiğin sağlayıcıya
              bağlanır; Topluluk (Beta) yalnızca paylaştığın gönderileri iletir.
            </li>
          </ul>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
          <Button
            variant="secondary"
            size="sm"
            icon="book-open"
            onClick={() => navigate('#/curriculum')}
          >
            Konular &amp; Testler
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="calendar"
            onClick={() => navigate('#/planner')}
          >
            Program &amp; Kronometre
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="gamepad"
            onClick={() => navigate('#/play')}
          >
            Instants &amp; Oyunlar
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="calculator"
            onClick={() => navigate('#/tools')}
          >
            YKS Araçları
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="users"
            onClick={() => navigate('#/community')}
          >
            Topluluk (Beta)
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="clipboard"
            onClick={() => navigate('#/review/exam')}
          >
            Mini Deneme
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="award"
            onClick={() => navigate('#/vault/rules')}
          >
            Altın Kurallar
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="map"
            onClick={() => navigate('#/vault/map')}
          >
            Müfredat Haritası
          </Button>
        </div>
      </div>
    </Card>
  );
}
