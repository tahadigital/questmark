import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { navigate } from '../../app/router';
import { GameScores, Questions } from '../../core/db/repos';
import { listGoldenRules } from '../../core/goldenRules';
import { platform } from '../../core/platform';
import { useSettings } from '../../core/settings';
import { formatDuration, formatTrDate } from '../../core/time';
import type { GameMode, GameScoreRecord } from '../../core/types';
import { Badge, Button, Card, Icon, type IconName } from '../../ui';
import { FlashHuntGame } from './FlashHuntGame';
import { InstantsGame } from './InstantsGame';
import { MATCH_DECKS, TRAP_STATEMENTS } from './knowledgeBank';
import { MemoryMatchGame } from './MemoryMatchGame';
import { TrapBlitzGame } from './TrapBlitzGame';
import './play.css';

export interface PlayArcadeScreenProps {
  initialMode?: GameMode;
}

const MODE_LABELS: Record<GameMode, { title: string; short: string; icon: IconName }> = {
  instants: { title: 'YKS Instants', short: 'Instants', icon: 'sparkles' },
  trap_blitz: { title: '60sn Doğru mu Tuzak mı?', short: 'Tuzak Avı', icon: 'zap' },
  memory_match: { title: 'Kavram & Formül Eşleştirme', short: 'Eşleştirme', icon: 'layers' },
  flash_hunt: { title: 'Flaş Avı', short: 'Flaş Avı', icon: 'target' },
};

const TOTAL_MATCH_PAIRS = MATCH_DECKS.reduce((sum, d) => sum + d.pairs.length, 0);

function BestScoreStrip({ record }: { record?: GameScoreRecord }) {
  if (!record) {
    return (
      <div className="qm-mode-best is-empty">
        <span>Henüz rekor yok — ilk turunu başlat</span>
      </div>
    );
  }
  return (
    <div className="qm-mode-best">
      <span className="qm-mode-best-badge tabular">
        <Icon name="trophy" size={13} />
        <strong>{record.score} puan</strong>
      </span>
      <span className="qm-mode-best-meta tabular">
        %{record.accuracy} isabet · {record.bestStreak} seri
      </span>
    </div>
  );
}

export function PlayArcadeScreen({ initialMode }: PlayArcadeScreenProps) {
  const settings = useSettings();
  const [activeMode, setActiveMode] = useState<GameMode | null>(initialMode ?? null);

  useEffect(() => {
    setActiveMode(initialMode ?? null);
  }, [initialMode]);

  const reduceMotion =
    settings.reduceMotion === true ||
    (settings.reduceMotion === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const hubData = useLiveQuery(async () => {
    const [bestByMode, recentScores] = await Promise.all([
      GameScores.bestByMode(),
      GameScores.listRecent(6),
    ]);
    return { bestByMode, recentScores };
  }, []);

  const vaultData = useLiveQuery(async () => {
    const [rules, questions] = await Promise.all([
      listGoldenRules(),
      Questions.listAll(),
    ]);
    return { rules, questions };
  }, []);

  const openMode = useCallback((mode: GameMode) => {
    setActiveMode(mode);
    navigate(`#/play?mode=${mode}`);
  }, []);

  const backToHub = useCallback(() => {
    setActiveMode(null);
    navigate('#/play', { replace: true });
  }, []);

  // Android / native back button returns from an active mini-game to the Hub
  useEffect(() => {
    return platform.onBack(() => {
      if (activeMode !== null) {
        backToHub();
        return true;
      }
      return false;
    });
  }, [activeMode, backToHub]);

  if (activeMode === 'instants') {
    if (!vaultData) {
      return (
        <div className="qm-page qm-play-page" data-testid="play-arcade-screen">
          <Card glass className="qm-play-loading-card">
            <span className="qm-spinner" aria-hidden="true" />
            <span>Instants destesi hazırlanıyor…</span>
          </Card>
        </div>
      );
    }
    return (
      <div className="qm-page qm-play-page" data-testid="play-arcade-screen">
        <InstantsGame
          userRules={vaultData.rules}
          haptics={settings.haptics}
          reduceMotion={reduceMotion}
          onBack={backToHub}
        />
      </div>
    );
  }

  if (activeMode === 'trap_blitz') {
    return (
      <div className="qm-page qm-play-page" data-testid="play-arcade-screen">
        <TrapBlitzGame
          haptics={settings.haptics}
          reduceMotion={reduceMotion}
          onBack={backToHub}
        />
      </div>
    );
  }

  if (activeMode === 'memory_match') {
    return (
      <div className="qm-page qm-play-page" data-testid="play-arcade-screen">
        <MemoryMatchGame haptics={settings.haptics} onBack={backToHub} />
      </div>
    );
  }

  if (activeMode === 'flash_hunt') {
    if (!vaultData) {
      return (
        <div className="qm-page qm-play-page" data-testid="play-arcade-screen">
          <Card glass className="qm-play-loading-card">
            <span className="qm-spinner" aria-hidden="true" />
            <span>Flaş Avı soruları hazırlanıyor…</span>
          </Card>
        </div>
      );
    }
    return (
      <div className="qm-page qm-play-page" data-testid="play-arcade-screen">
        <FlashHuntGame
          userQuestions={vaultData.questions}
          userRules={vaultData.rules}
          haptics={settings.haptics}
          onBack={backToHub}
        />
      </div>
    );
  }

  const best = hubData?.bestByMode ?? {};
  const recent = hubData?.recentScores ?? [];
  const personalRuleCount = vaultData?.rules.length ?? 0;

  return (
    <div className="qm-page qm-play-page" data-testid="play-arcade-screen">
      {/* Header */}
      <div className="qm-page-header qm-play-header">
        <div>
          <h1 className="qm-page-title">Instants &amp; YKS Oyunları</h1>
          <p className="qm-page-subtitle">
            Hikâye akışında hızlı hatırlama, 60 saniyelik ÖSYM tuzak sprinti ve kavram eşleştirme
          </p>
        </div>
        <div className="qm-play-header-badges">
          <Badge tone="primary">
            <Icon name="gamepad" size={14} />
            <span>
              {TRAP_STATEMENTS.length} Tuzak · {TOTAL_MATCH_PAIRS} Eşleştirme
            </span>
          </Badge>
          {personalRuleCount > 0 && (
            <Badge tone="warning">
              <Icon name="sparkles" size={13} />
              <span>+{personalRuleCount} Altın Kuralın</span>
            </Badge>
          )}
        </div>
      </div>

      {/* Featured Hero Card: YKS Instants (Instagram Instants-style swipe recall) */}
      <Card
        glass
        interactive
        className="qm-play-hero-card"
        data-testid="mode-card-instants"
        role="button"
        tabIndex={0}
        onClick={() => openMode('instants')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openMode('instants');
          }
        }}
      >
        <div className="qm-play-hero-main">
          <div className="qm-play-hero-top">
            <span className="qm-play-mode-icon qm-tone-emerald">
              <Icon name="sparkles" size={22} />
            </span>
            <Badge tone="primary">Öne Çıkan · Hikâye Akışı</Badge>
            {personalRuleCount > 0 && (
              <Badge tone="warning">Kişisel Altın Kuralların Dahil</Badge>
            )}
          </div>

          <h2 className="qm-play-hero-title">YKS Instants — Kaydırarak Hatırla</h2>
          <p className="qm-play-hero-desc">
            Instagram Instants gibi dikey cam kartlar: karta dokunup cevabı aç,{' '}
            <strong>sola kaydırırsan</strong> tekrar turuna eklenir,{' '}
            <strong>sağa kaydırırsan</strong> seri çarpanın (×2, ×3, ×5) yükselir.
          </p>

          <div className="qm-play-gesture-pills" aria-hidden="true">
            <span className="qm-gesture-pill is-left">← Hâlâ Anlamadım (Tekrara Al)</span>
            <span className="qm-gesture-pill is-right">Anladım / Doğru (Seri +1) →</span>
          </div>
        </div>

        <div className="qm-play-hero-aside">
          <BestScoreStrip record={best.instants} />
          <Button
            variant="primary"
            size="lg"
            icon="play"
            fullWidth
            data-testid="start-instants-btn"
            onClick={(e) => {
              e.stopPropagation();
              openMode('instants');
            }}
          >
            Instants Başlat
          </Button>
        </div>
      </Card>

      {/* 3 YKS Mini-Game Liquid Glass Cards */}
      <div className="qm-play-mode-grid">
        {/* 60sn Doğru mu Tuzak mı? */}
        <Card
          glass
          interactive
          className="qm-play-mode-card"
          data-testid="mode-card-trap_blitz"
          role="button"
          tabIndex={0}
          onClick={() => openMode('trap_blitz')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openMode('trap_blitz');
            }
          }}
        >
          <div className="qm-play-mode-head">
            <span className="qm-play-mode-icon qm-tone-amber">
              <Icon name="zap" size={20} />
            </span>
            <Badge tone="warning">60 Saniye · TYT / AYT</Badge>
          </div>
          <h3 className="qm-play-mode-title">60sn Doğru mu Tuzak mı?</h3>
          <p className="qm-play-mode-desc">
            {TRAP_STATEMENTS.length} gerçek ÖSYM çeldiricisi. Sola kaydır = Tuzak, sağa kaydır =
            Doğru; her cevapta 1 satırlık net açıklama!
          </p>
          <BestScoreStrip record={best.trap_blitz} />
          <Button
            variant="glass"
            fullWidth
            icon="flame"
            onClick={(e) => {
              e.stopPropagation();
              openMode('trap_blitz');
            }}
          >
            Sprinte Başla
          </Button>
        </Card>

        {/* Kavram & Formül Eşleştirme */}
        <Card
          glass
          interactive
          className="qm-play-mode-card"
          data-testid="mode-card-memory_match"
          role="button"
          tabIndex={0}
          onClick={() => openMode('memory_match')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openMode('memory_match');
            }
          }}
        >
          <div className="qm-play-mode-head">
            <span className="qm-play-mode-icon qm-tone-info">
              <Icon name="layers" size={20} />
            </span>
            <Badge tone="info">{MATCH_DECKS.length} Deste · {TOTAL_MATCH_PAIRS} Çift</Badge>
          </div>
          <h3 className="qm-play-mode-title">Kavram &amp; Formül Eşleştirme</h3>
          <p className="qm-play-mode-desc">
            Edebiyat Eser–Yazar, Fizik SI Birimleri, Kimya Yaygın Adlar, Matematik Formülleri ve
            Biyoloji Yapı–Görev masası.
          </p>
          <BestScoreStrip record={best.memory_match} />
          <Button
            variant="glass"
            fullWidth
            icon="layers"
            onClick={(e) => {
              e.stopPropagation();
              openMode('memory_match');
            }}
          >
            Deste Seç &amp; Oyna
          </Button>
        </Card>

        {/* Flaş Avı */}
        <Card
          glass
          interactive
          className="qm-play-mode-card"
          data-testid="mode-card-flash_hunt"
          role="button"
          tabIndex={0}
          onClick={() => openMode('flash_hunt')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openMode('flash_hunt');
            }
          }}
        >
          <div className="qm-play-mode-head">
            <span className="qm-play-mode-icon qm-tone-violet">
              <Icon name="target" size={20} />
            </span>
            <Badge tone="violet">15sn / Kart · 4 Şık</Badge>
          </div>
          <h3 className="qm-play-mode-title">Flaş Avı</h3>
          <p className="qm-play-mode-desc">
            Kendi kasandaki Altın Kurallar ve soru görselleriyle (veya ÖSYM bankasıyla) 4 şıklı
            hızlı hatırlama testi.
          </p>
          <BestScoreStrip record={best.flash_hunt} />
          <Button
            variant="glass"
            fullWidth
            icon="target"
            onClick={(e) => {
              e.stopPropagation();
              openMode('flash_hunt');
            }}
          >
            Flaş Avını Başlat
          </Button>
        </Card>
      </div>

      {/* Recent Scores Strip */}
      <Card glass className="qm-play-recent-card" data-testid="play-recent-scores">
        <div className="qm-play-recent-head">
          <div>
            <h3 className="qm-play-section-heading">Son Skorların</h3>
            <p className="qm-play-recent-sub">
              Tüm oyun skorların cihazında çevrimdışı saklanır.
            </p>
          </div>
          {recent.length > 0 && (
            <Badge tone="neutral">{recent.length} son tur</Badge>
          )}
        </div>

        {recent.length === 0 ? (
          <p className="qm-play-recent-empty">
            Henüz tamamlanmış bir oyun yok. Yukarıdan YKS Instants veya mini oyunlardan birini
            seçerek ilk skorunu kaydet!
          </p>
        ) : (
          <div className="qm-play-recent-list">
            {recent.map((row) => {
              const meta = MODE_LABELS[row.mode];
              return (
                <div key={row.id} className="qm-play-recent-row">
                  <div className="qm-play-recent-left">
                    <span className="qm-play-recent-icon">
                      <Icon name={meta.icon} size={15} />
                    </span>
                    <div className="qm-play-recent-info">
                      <strong>{meta.short}</strong>
                      <span>
                        {row.detail ? `${row.detail} · ` : ''}
                        {formatTrDate(row.createdAt)} · {formatDuration(row.durationSec * 1000)}
                      </span>
                    </div>
                  </div>
                  <div className="qm-play-recent-right tabular">
                    <strong className="qm-play-recent-score">{row.score} p</strong>
                    <span>
                      %{row.accuracy} · 🔥 {row.bestStreak}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

export default PlayArcadeScreen;
