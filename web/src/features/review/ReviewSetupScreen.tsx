import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useMemo, useState } from 'react';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import { countActiveFilters, encodeDeckOptions, queryQuestions } from '../../core/db/query';
import { Denemeler, MiniExams } from '../../core/db/repos';
import { toast } from '../../core/events';
import { detectCurriculumSystem, useSettings } from '../../core/settings';
import type { DeckFilter, DeckOptions } from '../../core/types';
import { seedDemoData } from '../../dev/seed';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  FilterSheet,
  Icon,
  SegmentedControl,
  Switch,
} from '../../ui';
import { CommunityBanner } from '../community/CommunityBanner';
import { HomeHeader } from './HomeHeader';
import { MINI_EXAM_TYPE_LABELS } from './miniExam';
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
    navigate(`#/review/session?o=${encoded}`);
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
      toast(`${res.questions} örnek YKS sorusu yüklendi`, 'success');
    } catch {
      toast('Örnek veriler yüklenemedi', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const activeFilters = countActiveFilters(customFilter);
  const yksYear = settings.yksYear ?? 2027;
  const activeSystem = detectCurriculumSystem(yksYear, settings.curriculumOverride);
  const curriculumSubtitle =
    activeSystem === 'maarif'
      ? `YKS ${yksYear} · Maarif Modeli & Testler`
      : `YKS ${yksYear} · Klasik Müfredat & Testler`;

  return (
    <div className="qm-page qm-review-setup">
      <div data-tour="streak">
        <HomeHeader settings={settings} activity={activity} totalQuestions={questions.length} />
      </div>

      {/* v4.0 Quick Launcher: Konular & Testler + Program & Kronometre */}
      <section className="qm-v4-quick-launch" aria-label="Hızlı modüller">
        <button
          type="button"
          className="qm-v4-launch-card"
          data-testid="home-quick-curriculum"
          data-tour="curriculum"
          onClick={() => navigate('#/curriculum')}
        >
          <span className="qm-v4-launch-icon tone-primary">
            <Icon name="book-open" size={18} />
          </span>
          <span className="qm-v4-launch-copy">
            <span className="qm-v4-launch-title">Konular &amp; Testler</span>
            <span className="qm-v4-launch-sub">{curriculumSubtitle}</span>
          </span>
          <Icon name="chevron-right" size={16} className="qm-v4-launch-arrow" />
        </button>

        <button
          type="button"
          className="qm-v4-launch-card"
          data-testid="home-quick-planner"
          data-tour="planner"
          onClick={() => navigate('#/planner')}
        >
          <span className="qm-v4-launch-icon tone-accent">
            <Icon name="calendar" size={18} />
          </span>
          <span className="qm-v4-launch-copy">
            <span className="qm-v4-launch-title">Program &amp; Kronometre</span>
            <span className="qm-v4-launch-sub">Haftalık uyum &amp; ders sayacı</span>
          </span>
          <Icon name="chevron-right" size={16} className="qm-v4-launch-arrow" />
        </button>
      </section>

      {/* v4.0 Calm, Dismissible Blog & Community Banner */}
      <CommunityBanner />

      {questions.length === 0 ? (
        <Card>
          <EmptyState
            icon="repeat"
            title="Tekrar Desten Boş"
            description="İlk soruyu ekle veya 20 örnek YKS sorusuyla hemen dene."
            action={
              <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', justifyContent: 'center' }}>
                <Button variant="primary" icon="camera" onClick={() => navigate('#/capture')}>
                  Hızlı Soru Ekle
                </Button>
                <Button variant="secondary" icon="sparkles" loading={seeding} onClick={() => void handleSeed()}>
                  Örnek Verilerle Dene
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          {/* Smart Presets Grid */}
          <section className="qm-review-section" aria-label="Akıllı hazır desteler">
            <div className="qm-review-section-head">
              <h2 className="qm-review-section-title">Akıllı Desteler</h2>
            </div>

            <div className="qm-preset-grid">
              {presets.map((preset) => {
                const disabled = preset.count === 0;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    className={`qm-preset-card tone-${preset.tone}`}
                    data-testid={`preset-${preset.id}`}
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
                    <div className="qm-preset-sub">{preset.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* ÖSYM Mini Deneme Spotlight Card */}
          <section className="qm-review-section" aria-label="ÖSYM Mini Deneme">
            <Card className="qm-miniexam-spotlight" data-testid="mini-exam-entry-card">
              <div className="qm-miniexam-spotlight-left">
                <span className="qm-miniexam-spotlight-icon">
                  <Icon name="clipboard" size={22} />
                </span>
                <div className="qm-miniexam-spotlight-copy">
                  <div className="qm-miniexam-spotlight-title-row">
                    <h2 className="qm-miniexam-spotlight-title">ÖSYM Mini Deneme</h2>
                    {latestMiniExam && (
                      <Badge tone="primary" className="tabular">
                        Son: {latestMiniExam.net.toFixed(2)} net ({MINI_EXAM_TYPE_LABELS[latestMiniExam.examType]})
                      </Badge>
                    )}
                  </div>
                  <p className="qm-miniexam-spotlight-desc">
                    Hatalarından süreli ÖSYM denemesi çöz ve netini ölç.
                  </p>
                </div>
              </div>
              <Button
                variant="primary"
                size="md"
                icon="play"
                onClick={() => navigate('#/review/exam')}
                data-testid="open-mini-exam-btn"
              >
                Mini Deneme Başlat
              </Button>
            </Card>
          </section>

          {/* Custom Deck & Session Options */}
          <section className="qm-review-section" aria-label="Özel deste ve oturum ayarları">
            <Card className="qm-custom-deck-card">
              <div className="qm-custom-deck-head">
                <div>
                  <h2 className="qm-review-section-title" style={{ margin: 0 }}>
                    Özel Deste
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                    <strong className="tabular">{customMatchCount}</strong> soru eşleşiyor
                  </p>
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

              {activeFilters > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  <Badge tone="primary">{activeFilters} aktif filtre</Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setCustomFilter({})}
                  >
                    Filtreleri Temizle
                  </Button>
                </div>
              )}

              {/* Timer mode */}
              <div className="qm-field">
                <span className="qm-field-label">Zamanlayıcı Modu</span>
                <SegmentedControl<DeckOptions['timer']>
                  fullWidth
                  value={timer}
                  onChange={setTimer}
                  options={[
                    { value: 'off', label: 'Kapalı' },
                    { value: 'stopwatch', label: 'Kronometre' },
                    { value: 'pressure', label: 'Baskı Süresi' },
                  ]}
                />
              </div>

              {/* Card limit */}
              <div className="qm-field">
                <span className="qm-field-label">Kart Sayısı</span>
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

              {/* Toggles */}
              <div className="qm-custom-switches">
                <Switch
                  label="Kör Nokta enjeksiyonu"
                  description="Tam kavranan kartlardan gizli kontrol soruları ekler."
                  checked={blindSpotInjection}
                  onChange={setBlindSpotInjection}
                />
                <Switch
                  label="Kartları karıştır"
                  description="Dersleri dengeli sırayla harmanlar."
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
                Başla ({Math.min(limit, customMatchCount)} soru)
              </Button>
            </Card>
          </section>
        </>
      )}

      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={customFilter}
        onChange={setCustomFilter}
        counts={countFilterAsync}
        title="Özel Deste Filtresi"
      />
    </div>
  );
}
