import { navigate } from '../../app/router';
import { platform } from '../../core/platform';
import { QUESTMARK_RELEASE_LABEL, QUESTMARK_VERSION } from '../../core/version';
import { Badge, BrandWordmark, Button, Card, Icon } from '../../ui';

const PLATFORM_LABELS: Record<typeof platform.kind, string> = {
  android: 'Android Uygulaması',
  desktop: 'macOS Masaüstü',
  web: 'Web / PWA',
};

export function AboutSection() {
  return (
    <Card>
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
              Sorularını işaretle, eksiklerini kitaba dönüştür.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Badge tone="primary" className="tabular">
              v{QUESTMARK_VERSION}
            </Badge>
            <Badge tone="neutral">{PLATFORM_LABELS[platform.kind]}</Badge>
          </div>
        </div>

        {/* Privacy & Local-First Summary */}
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
            <span>Gizlilik Özeti — %100 Yerel ve Çevrimdışı</span>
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
              Tüm soruların, görsellerin, sesli çözüm notların ve mini deneme kayıtların yalnızca bu
              cihazdaki IndexedDB veritabanında saklanır.
            </li>
            <li>
              Hesap, abonelik, reklam veya kullanım takibi (analitik/telemetri) yoktur.
            </li>
            <li>
              Kamera ve mikrofon izinleri yalnızca soru taramak ve Feynman sesli notu kaydetmek için
              cihaz içinde kullanılır.
            </li>
            <li>
              İsteğe bağlı AI Rehberi yalnızca kendi girdiğin API anahtarıyla doğrudan seçtiğin
              sağlayıcıya bağlanır; dışa aktarılan .qmark yedeklerine anahtarların varsayılan olarak
              eklenmez.
            </li>
          </ul>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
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
