// Phase 0 compiling stub — owner: `platform` worker (Phase 1)
import { Badge, Card } from '../../ui';

export function BackupSection(): JSX.Element {
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>Yedekleme &amp; Aktarım (.qmark)</h2>
          <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
            Android ⇄ Masaüstü çevrimdışı arşiv dışa/içe aktarımı Platform modülüyle etkinleşecek.
          </p>
        </div>
        <Badge tone="neutral">Yerel</Badge>
      </div>
    </Card>
  );
}
