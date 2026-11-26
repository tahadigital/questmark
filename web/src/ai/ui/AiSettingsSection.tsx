// Phase 0 compiling stub — owner: `ai` worker (Phase 1)
import { Badge, Card } from '../../ui';

export function AiSettingsSection(): JSX.Element {
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>AI Çözüm Rehberi</h2>
          <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
            Sağlayıcı ayarları (Gemini, OpenAI, Anthropic, OpenRouter, Ollama ve Çevrimdışı rehber)
            AI modülüyle etkinleşecek.
          </p>
        </div>
        <Badge tone="neutral">Çevrimdışı</Badge>
      </div>
    </Card>
  );
}
