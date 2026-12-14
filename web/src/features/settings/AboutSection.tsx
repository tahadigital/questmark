import { COMMUNITY_WEB_URL } from '../../core/communityConfig';
import { platform } from '../../core/platform';
import {
  QUESTMARK_DEVELOPER_EMAIL,
  QUESTMARK_DEVELOPER_NAME,
  QUESTMARK_RELEASE_LABEL,
  QUESTMARK_SITE_URL,
  QUESTMARK_VERSION,
} from '../../core/version';
import { Badge, BrandWordmark, Card, Icon, InfoTip } from '../../ui';

const PLATFORM_LABELS: Record<typeof platform.kind, string> = {
  android: 'Android',
  desktop: 'macOS',
  web: 'Web / PWA',
};

const PRIVACY_INFO =
  'Tüm soruların, konu ilerlemen, programın, kronometre kayıtların ve sesli notların yalnızca bu cihazda (IndexedDB) saklanır. Hesap, reklam veya takip yoktur; AI anahtarların sadece seçtiğin sağlayıcıya gönderilir.';

export function AboutSection() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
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
            <BrandWordmark size="lg" variant="tile" badge={QUESTMARK_RELEASE_LABEL} />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <Badge tone="primary" className="tabular">
                v{QUESTMARK_VERSION}
              </Badge>
              <Badge tone="neutral">{PLATFORM_LABELS[platform.kind]}</Badge>
            </div>
          </div>

          {/* Developer Card */}
          <div
            style={{
              padding: 'var(--space-3)',
              borderRadius: 'var(--radius-m)',
              background: 'var(--section-soft, var(--surface-2))',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 'var(--space-3)',
            }}
            data-testid="about-developer-card"
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)', fontWeight: 700 }}>
                Geliştirici
              </span>
              <span style={{ fontSize: 'var(--fs-s)', fontWeight: 700, color: 'var(--text)' }}>
                {QUESTMARK_DEVELOPER_NAME}{' '}
                <span style={{ color: 'var(--text-3)', fontWeight: 500 }}>·</span>{' '}
                <a href={`mailto:${QUESTMARK_DEVELOPER_EMAIL}`} style={{ fontWeight: 600 }}>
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
                <span>Web Sitesi</span>
              </a>
              <a
                href={COMMUNITY_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="qm-btn qm-btn-secondary qm-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Icon name="users" size={14} />
                <span>Topluluk</span>
              </a>
            </div>
          </div>

          {/* Local-First Privacy Row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 'var(--space-2)',
              padding: 'var(--space-3)',
              borderRadius: 'var(--radius-m)',
              background: 'var(--section-soft, var(--surface-2))',
              border: '1px solid var(--border)',
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 'var(--fs-s)',
                fontWeight: 700,
                color: 'var(--text)',
              }}
            >
              <Icon name="shield" size={16} style={{ color: 'var(--section-accent, var(--primary))' }} />
              <span>%100 Yerel</span>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Badge tone="success">Çevrimdışı</Badge>
              <InfoTip title="Gizlilik" text={PRIVACY_INFO} size={15} />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
