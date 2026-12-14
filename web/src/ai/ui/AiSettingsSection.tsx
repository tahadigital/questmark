import { useState } from 'react';
import { AiCache } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { updateSettings, useSettings } from '../../core/settings';
import type { AiProviderId } from '../../core/types';
import { Badge, Button, Card, Chip, Icon, InfoTip, Switch, TextField } from '../../ui';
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
        toast('Anahtar yapıştırıldı', 'success');
      }
    } catch {
      toast('Panodan yapıştırılamadı', 'info');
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
        toast('Model listesi boş', 'info');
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
    toast('Önbellek temizlendi', 'success');
  };

  const modelSuggestions = Array.from(
    new Set([...activeProvider.suggestedModels, ...fetchedModels]),
  ).slice(0, 14);

  const customUrlInfo =
    platform.kind === 'web'
      ? 'Yerel Ollama için OLLAMA_ORIGINS=* ile başlatın; macOS/Android uygulamasında CORS kısıtı yoktur.'
      : 'Yerel Ollama veya LM Studio uç noktasına doğrudan bağlanır.';

  return (
    <Card>
      <div className="qm-ai-settings">
        <div className="qm-set-card-head">
          <div className="qm-set-card-title">
            <h2>AI Rehber</h2>
            <InfoTip
              title="AI Çözüm Rehberi"
              text="Kademeli Sokratik ipuçları sunar ve yanıtları cihazda önbellekler. API anahtarların yalnızca cihazında saklanır; çevrimdışı rehber tüm 23 YKS dersinde ücretsiz çalışır."
              size={15}
            />
          </div>
          <Badge tone={activeId === 'offline' ? 'neutral' : 'primary'}>
            {activeProvider.label}
          </Badge>
        </div>

        {/* Provider Radio Cards */}
        <div
          className="qm-ai-provider-grid qm-stagger"
          role="radiogroup"
          aria-label="AI Sağlayıcı"
        >
          {AI_PROVIDER_LIST.map((prov) => {
            const selected = prov.id === activeId;
            return (
              <button
                key={prov.id}
                type="button"
                role="radio"
                aria-checked={selected}
                title={prov.shortDesc}
                className={`qm-ai-provider-card qm-press ${selected ? 'active' : ''}`}
                onClick={() => void setActiveProvider(prov.id)}
              >
                <div className="qm-ai-provider-top">
                  <span>{prov.label}</span>
                  {selected && <Icon name="check" size={16} />}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Online/Custom Provider Configuration */}
        {isOnline && entry && (
          <div className="qm-ai-config-box qm-fade-in">
            {(activeId === 'custom' || activeId === 'openrouter') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                <div className="qm-set-row-label">
                  <span className="qm-field-label">Temel URL</span>
                  {activeId === 'custom' && <InfoTip text={customUrlInfo} size={14} />}
                </div>
                <TextField
                  aria-label="Temel URL"
                  value={entry.baseUrl ?? activeProvider.defaultBaseUrl ?? ''}
                  onChange={(e) =>
                    void patchProviderEntry(activeId as OnlineProviderId, {
                      baseUrl: e.target.value,
                    })
                  }
                  placeholder={activeProvider.defaultBaseUrl}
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
                      Ollama
                    </Chip>
                    <Chip
                      selected={(entry.baseUrl ?? '') === LM_STUDIO_DEFAULT_BASE}
                      onClick={() =>
                        void patchProviderEntry('custom', {
                          baseUrl: LM_STUDIO_DEFAULT_BASE,
                        })
                      }
                    >
                      LM Studio
                    </Chip>
                  </div>
                )}
              </div>
            )}

            {/* API Key */}
            <div className="qm-ai-input-row">
              <TextField
                label="API Anahtarı"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                placeholder={activeProvider.needsKey ? 'Anahtar…' : 'İsteğe bağlı'}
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
                aria-label={showKey ? 'Gizle' : 'Göster'}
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
                  label="Model"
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
                    Modeller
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
                Test Et
              </Button>
              <Button variant="ghost" size="sm" icon="trash" onClick={() => void handleClearCache()}>
                Önbelleği Sil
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
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <Switch
                label="Görsel Gönder"
                checked={ai.sendImages}
                disabled={!isOnline}
                onChange={(checked) =>
                  void updateSettings({
                    ai: { ...ai, sendImages: checked },
                  })
                }
              />
            </div>
            <InfoTip
              text="Açıkken soru fotoğrafı 1280 px'e küçültülerek seçili AI sağlayıcısına analiz için gönderilir."
              size={14}
            />
          </div>

          <div className="qm-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="qm-set-row-label">
                <label htmlFor="qm-ai-temp" className="qm-field-label">
                  Sıcaklık
                </label>
                <InfoTip
                  text="0.0 daha kesin ve tutarlı, 1.0 daha esnek ve yaratıcı yanıtlar üretir."
                  size={14}
                />
              </span>
              <span className="tabular" style={{ fontSize: 'var(--fs-xs)', fontWeight: 700 }}>
                {ai.temperature.toFixed(1)}
              </span>
            </div>
            <div className="qm-ai-slider-row">
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Kesin</span>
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
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Esnek</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <Switch
                label="Anahtarları Yedekle"
                checked={ai.includeKeysInBackup}
                onChange={(checked) =>
                  void updateSettings({
                    ai: { ...ai, includeKeysInBackup: checked },
                  })
                }
              />
            </div>
            <InfoTip
              text="Güvenlik için kapalı kalması önerilir. Açıkken API anahtarları .qmark yedeğine yazılır."
              size={14}
            />
          </div>
        </div>
      </div>
    </Card>
  );
}
