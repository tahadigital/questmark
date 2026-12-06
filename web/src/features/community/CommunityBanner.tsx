import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import { setCommunityBannerDismissed } from '../../core/settings';
import { Icon } from '../../ui';
import './community.css';

interface CommunityBannerPrompt {
  id: string;
  tag: string;
  text: string;
  cta: string;
  href: string;
}

const COMMUNITY_PROMPTS: readonly CommunityBannerPrompt[] = [
  {
    id: 'blog-maarif',
    tag: 'Topluluk & Blog',
    text: 'YKS çalışma stratejileri, Maarif notları ve öğrenci paylaşımları seni bekliyor.',
    cta: "Blog'a Göz At",
    href: '#/community?category=blog',
  },
  {
    id: 'community-pdf',
    tag: 'Not Havuzu',
    text: 'Diğer YKS adaylarının paylaştığı ücretsiz özet PDF ve deneme stratejilerini keşfet.',
    cta: 'Topluluğu Aç',
    href: '#/community',
  },
  {
    id: 'blog-strategy',
    tag: 'YKS Blog',
    text: 'Sınav turlama teknikleri, odak rutinleri ve gerçek çalışma deneyimleri tek yerde.',
    cta: 'Yazıları Oku',
    href: '#/community?category=blog',
  },
] as const;

export interface CommunityBannerProps {
  className?: string;
}

export function CommunityBanner({ className = '' }: CommunityBannerProps): JSX.Element | null {
  const dismissed = useLiveQuery(
    async () => {
      const row = await db.kv.get('communityBannerDismissed');
      return row?.value === true;
    },
    [],
    false,
  );

  const prompt = useMemo(() => {
    const now = new Date();
    const dayIndex = now.getFullYear() * 366 + now.getMonth() * 31 + now.getDate();
    return COMMUNITY_PROMPTS[dayIndex % COMMUNITY_PROMPTS.length];
  }, []);

  if (dismissed) return null;

  return (
    <aside
      className={`qm-comm-banner ${className}`.trim()}
      data-testid="community-banner"
      data-tour="community"
      aria-label="Topluluk ve Blog duyurusu"
    >
      <div className="qm-comm-banner-main">
        <span className="qm-comm-banner-dot" aria-hidden="true" />
        <p className="qm-comm-banner-copy">
          <strong className="qm-comm-banner-tag">{prompt.tag}</strong>
          <span className="qm-comm-banner-sep" aria-hidden="true">
            ·
          </span>
          <span>{prompt.text}</span>
        </p>
      </div>

      <div className="qm-comm-banner-actions">
        <button
          type="button"
          className="qm-comm-banner-cta"
          onClick={() => navigate(prompt.href)}
        >
          <span>{prompt.cta}</span>
          <Icon name="arrow-right" size={13} />
        </button>
        <button
          type="button"
          className="qm-comm-banner-dismiss"
          data-testid="community-banner-dismiss"
          aria-label="Topluluk duyurusunu gizle"
          title="Gizle"
          onClick={() => void setCommunityBannerDismissed(true)}
        >
          <Icon name="x" size={14} />
        </button>
      </div>
    </aside>
  );
}
