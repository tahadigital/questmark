// Phase 0 compiling stub — owner: `ai` worker (Phase 1)
import type { ErrorType, Question } from '../../core/types';
import { Button, Sheet } from '../../ui';

export interface SocraticResult {
  hintLevel: 0 | 1 | 2 | 3;
  solvedAfterHint: boolean;
  errorType: ErrorType | null;
  reflection: string;
}

export function SocraticPanel(p: {
  question: Question;
  onRevealSolution(): void;
  onResult(r: SocraticResult): void;
  onClose(): void;
}): JSX.Element {
  return (
    <Sheet open onClose={p.onClose} title="Sokratik Rehber (Stub)" snap="half">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <p style={{ margin: 0, color: 'var(--text-2)', fontSize: 'var(--fs-s)' }}>
          Kademeli AI / çevrimdışı Sokratik rehber `ai` modülü tarafından sağlanır.
        </p>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <Button variant="secondary" onClick={p.onRevealSolution}>
            Çözümü Göster
          </Button>
          <Button
            variant="primary"
            onClick={() =>
              p.onResult({
                hintLevel: 1,
                solvedAfterHint: false,
                errorType: 'kavram',
                reflection: '',
              })
            }
          >
            Tamamla
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
