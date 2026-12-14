import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useMemo, useState } from 'react';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import { countActiveFilters, encodeDeckOptions, queryQuestions } from '../../core/db/query';
import { Denemeler, MiniExams } from '../../core/db/repos';
import { toast } from '../../core/events';
import { useSettings } from '../../core/settings';
import type { DeckFilter, DeckOptions } from '../../core/types';
import { seedDemoData } from '../../dev/seed';
import {
  Badge,
  Button,
  Card,
  Chip,
  FilterSheet,
  Icon,
  InfoTip,
  NavTile,
  SegmentedControl,
  Sheet,
  Switch,
  TileGrid,
} from '../../ui';
import { HomeHeader } from './HomeHeader';
import { computeSmartPresets } from './presets';
import { computeActivitySummary } from './StreakHeatmap';
import './review.css';

const LIMIT_CHOICES = [
  { value: 10, label: '10' },
  { value: 20, label: '20' },
  { value: 30, label: '30' },
  { value: 50, label: '50' },
  { value: 999, label: 'Tümü' },
];

export function ReviewSetupScreen(): JSX.Element {
  const settings = useSettings();
  const questions =
    useLiveQuery(
      async () => (await db.questions.toArray()).filter((q) => q.deletedAt === null && q.archived === 0),
      [],
      [],
    ) ?? [];
  const denemeler = useLiveQuery(() => Denemeler.list(), [], []) ?? [];
  const reviewLogs = useLiveQuery(() => db.reviewLogs.toArray(), [], []) ?? [];
  const latestMiniExams = useLiveQuery(() => MiniExams.listRecent(1), [], []) ?? [];
  const latestMiniExam = latestMiniExams[0] ?? null;

  const [decksOpen, setDecksOpen] = useState(false);
  const [decksTab, setDecksTab] = useState<'smart' | 'custom'>('smart');
  const [filterOpen, setFilterOpen] = useState(false);
  const [customFilter, setCustomFilter] = useState<DeckFilter>({});
  const [limit, setLimit] = useState<number>(30);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [blindSpotInjection, setBlindSpotInjection] = useState<boolean>(true);
  const [timer, setTimer] = useState<DeckOptions['timer']>('stopwatch');
  const [seeding, setSeeding] = useState<boolean>(false);

  const activity = useMemo(() => computeActivitySummary(reviewLogs), [reviewLogs]);

  const presets = useMemo(
    () => computeSmartPresets(questions, denemeler, settings),
    [questions, denemeler, settings],
  );

  const duePreset = presets[0];
  const readyCount = duePreset && duePreset.count > 0 ? duePreset.count : questions.length;
  const availableDecksCount = presets.filter((p) => p.count > 0).length;

  const customMatchCount = useLiveQuery(
    async () => (await queryQuestions(customFilter)).length,
    [customFilter, questions.length],
    questions.length,
  );

  const countFilterAsync = useCallback(async (f: DeckFilter) => {
    const rows = await queryQuestions(f);
    return rows.length;
  }, []);

  const launchDeck = (opts: DeckOptions) => {
    const merged: DeckOptions = {
      ...opts,
      timer,
    };
    const encoded = encodeDeckOptions(merged);
    setDecksOpen(false);
    navigate(`#/review/session?o=${encoded}`);
  };

  const handlePrimaryStart = () => {
    if (duePreset && duePreset.count > 0) {
      launchDeck(duePreset.options);
      return;
    }
    launchDeck({
      mode: 'standard',
      filter: {},
      limit: 30,
      shuffle: true,
      blindSpotInjection: true,
      timer,
    });
  };

  const handleStartCustom = () => {
    const opts: DeckOptions = {
      mode: countActiveFilters(customFilter) > 0 ? 'standard' : 'due',
      filter: customFilter,
      limit,
      shuffle,
      blindSpotInjection,
      timer,
    };
    launchDeck(opts);
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await seedDemoData();
      toast(`${res.questions} örnek soru yüklendi`, 'success');
    } catch {
      toast('Örnek veriler yüklenemedi', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const activeFilters = countActiveFilters(customFilter);

  return (
    <div className="qm-page qm-review-setup">
      <HomeHeader settings={settings} activity={activity} totalQuestions={questions.length} />

      {questions.length === 0 ? (
        <Card className="qm-review-empty-card qm-pop-in">
          <div className="qm-review-empty-icon">
            <Icon name="repeat" size={32} />
          </div>
          <div className="qm-review-empty-head">
            <h2 className="qm-review-empty-title">İlk Sorunu Ekle</h2>
            <InfoTip
              title="Başlangıç"
              text="Hatalı sorularının fotoğrafını ekle veya 20 örnek YKS sorusuyla sistemi hemen dene."
            />
          </div>
          <div className="qm-review-empty-actions">
            <Button variant="primary" size="lg" icon="camera" fullWidth onClick={() => navigate('#/capture')}>
              Soru Ekle
            </Button>
            <Button
              variant="secondary"
              size="lg"
              icon="sparkles"
              fullWidth
              loading={seeding}
              onClick={() => void handleSeed()}
            >
              Örnek Yükle
            </Button>
          </div>
        </Card>
      ) : (
        <div className="qm-review-home-body qm-stagger">
          {/* ONE big primary action */}
          <button
            type="button"
            className="qm-review-hero-cta qm-press"
            data-testid="preset-due"
            onClick={handlePrimaryStart}
          >
            <div className="qm-review-hero-top">
              <span className="qm-review-hero-badge tabular">
                {readyCount} kart
              </span>
              <span className="qm-review-hero-play" aria-hidden="true">
                <Icon name="play" size={26} />
              </span>
            </div>
            <div className="qm-review-hero-label">Başla</div>
          </button>

          {/* At most 2 secondary tiles */}
          <TileGrid columns={2}>
            <NavTile
              icon="layers"
              label="Desteler"
              tone="teal"
              badge={availableDecksCount}
              info="Kör nokta, kronik hatalar, son deneme ve özel filtreli desteler."
              data-testid="open-decks-tile"
              onClick={() => setDecksOpen(true)}
            />
            <div data-testid="mini-exam-entry-card" className="qm-tile-slot">
              <NavTile
                icon="clipboard"
                label="Deneme"
                tone="indigo"
                badge={latestMiniExam ? `${latestMiniExam.net.toFixed(1)}` : undefined}
                info="Hatalarından süreli ÖSYM mini denemesi çöz ve netini ölç."
                data-testid="open-mini-exam-btn"
                href="#/review/exam"
              />
            </div>
          </TileGrid>
        </div>
      )}

      {/* Desteler Sheet: Smart Presets + Custom Deck */}
      <Sheet
        open={decksOpen}
        onClose={() => setDecksOpen(false)}
        title="Desteler"
      >
        <div className="qm-decks-sheet">
          <div className="qm-decks-sheet-switch">
            <SegmentedControl<'smart' | 'custom'>
              fullWidth
              value={decksTab}
              onChange={setDecksTab}
              ariaLabel="Deste modu"
              options={[
                { value: 'smart', label: 'Akıllı' },
                { value: 'custom', label: 'Özel' },
              ]}
            />
          </div>

          {decksTab === 'smart' ? (
            <div className="qm-preset-grid qm-stagger" aria-label="Akıllı desteler">
              {presets.map((preset) => {
                const disabled = preset.count === 0;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    className={`qm-preset-card qm-press tone-${preset.tone}`}
                    data-testid={preset.id === 'due' ? 'preset-due-sheet' : `preset-${preset.id}`}
                    onClick={() => launchDeck(preset.options)}
                  >
                    <div className="qm-preset-top">
                      <span className={`qm-preset-icon tone-${preset.tone}`}>
                        <Icon name={preset.icon} size={18} />
                      </span>
                      <Badge tone={disabled ? 'neutral' : preset.tone} className="tabular">
                        {preset.count}
                      </Badge>
                    </div>
                    <div className="qm-preset-title">{preset.title}</div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="qm-custom-deck-card">
              <div className="qm-custom-deck-head">
                <div className="qm-custom-match-row">
                  <Badge tone="primary" className="tabular">
                    {customMatchCount} soru
                  </Badge>
                  {activeFilters > 0 && (
                    <button
                      type="button"
                      className="qm-inline-link"
                      onClick={() => setCustomFilter({})}
                    >
                      Temizle
                    </button>
                  )}
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  icon="filter"
                  onClick={() => setFilterOpen(true)}
                >
                  Filtrele{activeFilters > 0 ? ` (${activeFilters})` : ''}
                </Button>
              </div>

              <div className="qm-field">
                <span className="qm-field-label">Süre</span>
                <SegmentedControl<DeckOptions['timer']>
                  fullWidth
                  value={timer}
                  onChange={setTimer}
                  options={[
                    { value: 'off', label: 'Kapalı' },
                    { value: 'stopwatch', label: 'Sayaç' },
                    { value: 'pressure', label: 'Baskı' },
                  ]}
                />
              </div>

              <div className="qm-field">
                <span className="qm-field-label">Kart</span>
                <div className="qm-chip-group">
                  {LIMIT_CHOICES.map((opt) => (
                    <Chip
                      key={opt.value}
                      selected={limit === opt.value}
                      onClick={() => setLimit(opt.value)}
                    >
                      {opt.label}
                    </Chip>
                  ))}
                </div>
              </div>

              <div className="qm-custom-switches">
                <Switch
                  label="Kör Nokta"
                  checked={blindSpotInjection}
                  onChange={setBlindSpotInjection}
                />
                <Switch
                  label="Karıştır"
                  checked={shuffle}
                  onChange={setShuffle}
                />
              </div>

              <Button
                variant="primary"
                size="lg"
                icon="play"
                fullWidth
                disabled={customMatchCount === 0}
                onClick={handleStartCustom}
                data-testid="start-custom-deck"
              >
                Başla ({Math.min(limit, customMatchCount)})
              </Button>
            </div>
          )}
        </div>
      </Sheet>

      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={customFilter}
        onChange={setCustomFilter}
        counts={countFilterAsync}
        title="Filtre"
      />
    </div>
  );
}
