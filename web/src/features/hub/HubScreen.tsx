import { NavTile, PageHeader, TileGrid, type IconName, type NavTileTone } from '../../ui';

interface HubTileItem {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  tone: NavTileTone;
  info: string;
  dataTour?: string;
}

const HUB_TILES: HubTileItem[] = [
  {
    id: 'curriculum',
    label: 'Konular',
    href: '#/curriculum',
    icon: 'book-open',
    tone: 'violet',
    info: 'YKS konularını takip et ve konu testleri çöz.',
    dataTour: 'curriculum',
  },
  {
    id: 'planner',
    label: 'Program',
    href: '#/planner',
    icon: 'calendar',
    tone: 'indigo',
    info: 'Haftalık çalışma planı ve odak kronometresi.',
    dataTour: 'planner',
  },
  {
    id: 'mini-exam',
    label: 'Deneme',
    href: '#/review/exam',
    icon: 'clipboard',
    tone: 'teal',
    info: 'Sorularından süreli mini deneme başlat.',
  },
  {
    id: 'golden-rules',
    label: 'Kurallar',
    href: '#/vault/rules',
    icon: 'award',
    tone: 'amber',
    info: 'Altın kurallar ve sık yapılan tuzak notları.',
  },
  {
    id: 'curriculum-map',
    label: 'Harita',
    href: '#/vault/map',
    icon: 'map',
    tone: 'sky',
    info: 'Ders ve konu bazlı hata yoğunluğu haritası.',
  },
  {
    id: 'play-arcade',
    label: 'Oyunlar',
    href: '#/play',
    icon: 'gamepad',
    tone: 'rose',
    info: 'Hızlı refleks ve hafıza tekrar oyunları.',
    dataTour: 'play',
  },
  {
    id: 'yks-tools',
    label: 'Araçlar',
    href: '#/tools',
    icon: 'calculator',
    tone: 'lime',
    info: 'Sınav sayacı, net hesaplama ve kontrol listesi.',
  },
  {
    id: 'community',
    label: 'Topluluk',
    href: '#/community',
    icon: 'users',
    tone: 'slate',
    info: 'YKS notları, soru paylaşımları ve stratejiler.',
    dataTour: 'community',
  },
  {
    id: 'books',
    label: 'Kitaplar',
    href: '#/books',
    icon: 'book',
    tone: 'amber',
    info: 'Hatalı sorularından yazdırılabilir PDF kitapçık üret.',
  },
];

export function HubScreen(): JSX.Element {
  return (
    <div className="qm-page qm-hub-page" data-testid="hub-screen">
      <PageHeader
        title="Araçlar"
        info="Çalışma programından oyunlara, mini denemeden kitapçık üretimine tüm YKS araçları burada."
      />
      <TileGrid columns={2}>
        {HUB_TILES.map((tile) => (
          <NavTile
            key={tile.id}
            icon={tile.icon}
            label={tile.label}
            href={tile.href}
            tone={tile.tone}
            info={tile.info}
            data-testid={`hub-tile-${tile.id}`}
            data-tour={tile.dataTour}
          />
        ))}
      </TileGrid>
    </div>
  );
}
