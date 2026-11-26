// Phase 0 compiling stub — owner: `capture` worker (Phase 1)
import { Button, Card } from '../../ui';

export function CropEditor(p: {
  src: Blob;
  initial?: { x: number; y: number; w: number; h: number };
  onDone(r: {
    blob: Blob;
    rect: { x: number; y: number; w: number; h: number };
    rotation: 0 | 90 | 180 | 270;
  }): void;
  onCancel(): void;
}): JSX.Element {
  return (
    <Card>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <strong>Görsel Kırpma Düzenleyici (Stub)</strong>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <Button variant="ghost" onClick={p.onCancel}>
            Vazgeç
          </Button>
          <Button
            variant="primary"
            onClick={() =>
              p.onDone({
                blob: p.src,
                rect: p.initial ?? { x: 0, y: 0, w: 100, h: 100 },
                rotation: 0,
              })
            }
          >
            Kırpmayı Onayla
          </Button>
        </div>
      </div>
    </Card>
  );
}
