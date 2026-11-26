import { useState } from 'react';
import { AiCache } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { updateSettings, useSettings } from '../../core/settings';
import type { AiProviderId } from '../../core/types';
import { Badge, Button, Card, Chip, Icon, Switch, TextField } from '../../ui';
import { LM_STUDIO_DEFAULT_BASE, OLLAMA_DEFAULT_BASE } from '../providers/custom';
import { AI_PROVIDER_LIST, getProvider } from '../service';
import './ai.css';

type OnlineProviderId = Exclude<AiProviderId, 'offline'>;

export function AiSettingsSection(): JSX.Element {
  const settings = useSettings();
  const ai = settings.ai;
  const activeId = ai.activeProvider;
  const activeProvider = getProvider(activeId);

  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);

  const isOnline = activeId !== 'offline';
  const entry = isOnline ? ai.providers[activeId as OnlineProviderId] : null;

  const setActiveProvider = async (id: AiProviderId) => {
    setTestResult(null);
    setFetchedModels([]);
    await updateSettings({
      ai: {
        ...ai,
        activeProvider: id,
      },
    });
  };

  const patchProviderEntry = async (
    id: OnlineProviderId,
    patch: Partial<{ apiKey: string; model: string; baseUrl: string; enabled: boolean }>,
  ) => {
    const current = ai.providers[id];
    await updateSettings({
      ai: {
        ...ai,
        providers: {
          ...ai.providers,
          [id]: {
            ...current,
            ...patch,
          },
        },
      },
    });
  };

  const handlePasteKey = async () => {
    if (!isOnline) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        await patchProviderEntry(activeId as OnlineProviderId, {
          apiKey: text.trim(),
          enabled: true,
        });
        toast('API anahtarı yapıştırıldı', 'success');
      }
    } catch {
      toast('Panodan yapıştırılamadı — elle yapıştırabilirsiniz', 'info');
    }
  };

  const handleFetchModels = async () => {
    if (!isOnline || !entry || !activeProvider.listModels) return;
    setFetchingModels(true);
    try {
      const models = await activeProvider.listModels({
        apiKey: entry.apiKey,
        model: entry.model,
        baseUrl: entry.baseUrl || activeProvider.defaultBaseUrl,
      });
      setFetchedModels(models);
      if (models.length === 0) {
        toast('Model listesi boş döndü', 'info');
      } else {
        toast(`${models.length} model getirildi`, 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Modeller getirilemedi', 'error');
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const cfg =
        isOnline && entry
          ? {
              apiKey: entry.apiKey,
              model: entry.model || activeProvider.defaultModel,
              baseUrl: entry.baseUrl || activeProvider.defaultBaseUrl,
            }
          : { apiKey: '', model: 'hintbank-v1' };
      const res = await activeProvider.test(cfg);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleClearCache = async () => {
    await AiCache.clearAll();
    toast('AI ipucu önbelleği temizlendi', 'success');
  };

  const modelSuggestions = Array.from(
    new Set([...activeProvider.suggestedModels, ...fetchedModels]),
  ).slice(0, 14);

  return (
    <Card>
      <div className="qm-ai-settings">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>AI Çözüm Rehberi</h2>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
              Takıldığın sorularda kademeli Sokratik ipucu sağlar. Her soru için tek JSON çağrısı
              yapılır ve cihazda önbelleklenir.
            </p>
          </div>
          <Badge tone={activeId === 'offline' ? 'neutral' : 'primary'}>
            {activeProvider.label}
          </Badge>
        </div>

        {/* Provider Radio Cards */}
        <div className="qm-ai-provider-grid" role="radiogroup" aria-label="AI Sağlayıcı Seçimi">
          {AI_PROVIDER_LIST.map((prov) => {
            const selected = prov.id === activeId;
            return (
              <button
                key={prov.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`qm-ai-provider-card ${selected ? 'active' : ''}`}
                onClick={() => void setActiveProvider(prov.id)}
              >
                <div className="qm-ai-provider-top">
                  <span>{prov.label}</span>
                  {selected && <Icon name="check" size={16} />}
                </div>
                <span className="qm-ai-provider-desc">{prov.shortDesc}</span>
              </button>
            );
          })}
        </div>

        {/* Selected Online/Custom Provider Configuration */}
        {isOnline && entry && (
          <div className="qm-ai-config-box">
            {/* Base URL for custom / openrouter */}
            {(activeId === 'custom' || activeId === 'openrouter') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                <TextField
                  label="Temel URL (Base URL)"
                  value={entry.baseUrl ?? activeProvider.defaultBaseUrl ?? ''}
                  onChange={(e) =>
                    void patchProviderEntry(activeId as OnlineProviderId, {
                      baseUrl: e.target.value,
                    })
                  }
                  placeholder={activeProvider.defaultBaseUrl}
                  hint={
                    activeId === 'custom'
                      ? platform.kind === 'web'
                        ? 'Yerel Ollama için OLLAMA_ORIGINS=* ile başlatın; macOS/Android uygulamasında CORS kısıtı yoktur.'
                        : 'Yerel Ollama veya LM Studio uç noktasına doğrudan (CORS olmadan) bağlanır.'
                      : undefined
                  }
                />
                {activeId === 'custom' && (
                  <div className="qm-chip-group">
                    <Chip
                      selected={(entry.baseUrl ?? '') === OLLAMA_DEFAULT_BASE}
                      onClick={() =>
                        void patchProviderEntry('custom', {
                          baseUrl: OLLAMA_DEFAULT_BASE,
                          model: entry.model || 'qwen2.5vl',
                        })
                      }
                    >
                      Ollama ({OLLAMA_DEFAULT_BASE})
                    </Chip>
                    <Chip
                      selected={(entry.baseUrl ?? '') === LM_STUDIO_DEFAULT_BASE}
                      onClick={() =>
                        void patchProviderEntry('custom', {
                          baseUrl: LM_STUDIO_DEFAULT_BASE,
                        })
                      }
                    >
                      LM Studio (127.0.0.1:1234)
                    </Chip>
                  </div>
                )}
              </div>
            )}

            {/* API Key */}
            <div className="qm-ai-input-row">
              <TextField
                label={activeProvider.needsKey ? 'API Anahtarı' : 'API Anahtarı (isteğe bağlı)'}
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                placeholder={activeProvider.needsKey ? 'Anahtarınızı yapıştırın…' : 'Yerel Ollama için boş bırakılabilir'}
                value={entry.apiKey}
                onChange={(e) =>
                  void patchProviderEntry(activeId as OnlineProviderId, {
                    apiKey: e.target.value,
                    enabled: true,
                  })
                }
              />
              <Button
                variant="secondary"
                size="md"
                icon={showKey ? 'eye-off' : 'eye'}
                aria-label={showKey ? 'Anahtarı gizle' : 'Anahtarı göster'}
                onClick={() => setShowKey((s) => !s)}
              />
              <Button
                variant="secondary"
                size="md"
                icon="copy"
                onClick={() => void handlePasteKey()}
              >
                Yapıştır
              </Button>
            </div>

            {/* Model name + Fetch Models + Suggestions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              <div className="qm-ai-input-row">
                <TextField
                  label="Model Adı"
                  value={entry.model}
                  placeholder={activeProvider.defaultModel}
                  onChange={(e) =>
                    void patchProviderEntry(activeId as OnlineProviderId, {
                      model: e.target.value,
                    })
                  }
                />
                {activeProvider.listModels && (
                  <Button
                    variant="secondary"
                    size="md"
                    icon="refresh"
                    loading={fetchingModels}
                    onClick={() => void handleFetchModels()}
                  >
                    Modelleri Getir
                  </Button>
                )}
              </div>

              {modelSuggestions.length > 0 && (
                <div className="qm-chip-group">
                  {modelSuggestions.map((m) => (
                    <Chip
                      key={m}
                      selected={entry.model === m}
                      onClick={() =>
                        void patchProviderEntry(activeId as OnlineProviderId, { model: m })
                      }
                    >
                      {m}
                    </Chip>
                  ))}
                </div>
              )}
            </div>

            {/* Connection Test */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <Button
                variant="primary"
                size="md"
                icon="sparkles"
                loading={testing}
                onClick={() => void handleTestConnection()}
              >
                Bağlantıyı Test Et
              </Button>
              <Button variant="ghost" size="sm" icon="trash" onClick={() => void handleClearCache()}>
                AI Önbelleğini Temizle
              </Button>
            </div>

            {testResult && (
              <div
                className={`qm-ai-test-result ${testResult.ok ? 'ok' : 'fail'}`}
                role="status"
                data-testid="ai-test-result"
              >
                <Icon name={testResult.ok ? 'check' : 'alert'} size={16} />
                <span>{testResult.message}</span>
              </div>
            )}
          </div>
        )}

        {/* Global AI Preferences */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <Switch
            label="Soru görselini AI'a gönder"
            description="Görsel gönderimi açıkken fotoğraf 1280 px'e küçültülüp analiz edilir."
            checked={ai.sendImages}
            disabled={!isOnline}
            onChange={(checked) =>
              void updateSettings({
                ai: { ...ai, sendImages: checked },
              })
            }
          />

          <div className="qm-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="qm-ai-temp" className="qm-field-label">
                Yanıt Sıcaklığı (Temperature)
              </label>
              <span className="tabular" style={{ fontSize: 'var(--fs-xs)', fontWeight: 700 }}>
                {ai.temperature.toFixed(1)}
              </span>
            </div>
            <div className="qm-ai-slider-row">
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Kesin (0.0)</span>
              <input
                id="qm-ai-temp"
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={ai.temperature}
                disabled={!isOnline}
                onChange={(e) =>
                  void updateSettings({
                    ai: { ...ai, temperature: Number(e.target.value) },
                  })
                }
              />
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Esnek (1.0)</span>
            </div>
          </div>

          <Switch
            label="API anahtarlarını .qmark yedeğine dahil et"
            description="Güvenlik için kapalı kalması önerilir. Açarsanız yedek dosyasını başkalarıyla paylaşmayın."
            checked={ai.includeKeysInBackup}
            onChange={(checked) =>
              void updateSettings({
                ai: { ...ai, includeKeysInBackup: checked },
              })
            }
          />
        </div>

        {/* Privacy Notice */}
        <div className="qm-ai-privacy">
          <Icon name="shield" size={18} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 1 }} />
          <span>
            <strong>Gizlilik notu:</strong> API anahtarların yalnızca bu cihazdaki yerel
            veritabanında (IndexedDB) saklanır; Questmark sunucusu yoktur ve yedekleme dosyalarına
            isteğin dışında eklenmez. Çevrimdışı modda tüm 23 YKS dersi için yerel Sokratik rehber
            ücretsiz çalışır.
          </span>
        </div>
      </div>
    </Card>
  );
}
