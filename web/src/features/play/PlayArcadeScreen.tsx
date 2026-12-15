import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { navigate } from '../../app/router';
import { GameScores, Questions } from '../../core/db/repos';
import { on } from '../../core/events';
import { listGoldenRules } from '../../core/goldenRules';
import { platform } from '../../core/platform';
import { useSettings } from '../../core/settings';
import { recordStreakActivity } from '../../core/streak';
import { formatDuration, formatTrDate } from '../../core/time';
import type { GameMode } from '../../core/types';
import { Badge, Card, FocusExit, Icon, NavTile, PageHeader, QuestMascot, TileGrid, type IconName } from '../../ui';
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
  instants: { title: 'Instants', short: 'Instants', icon: 'sparkles' },
  trap_blitz: { title: 'Tuzak Avı', short: 'Tuzak Avı', icon: 'zap' },
  memory_match: { title: 'Eşleştirme', short: 'Eşleştirme', icon: 'layers' },
  flash_hunt: { title: 'Flaş Avı', short: 'Flaş Avı', icon: 'target' },
};

const TOTAL_MATCH_PAIRS = MATCH_DECKS.reduce((sum, d) => sum + d.pairs.length, 0);

export function PlayArcadeScreen({ initialMode }: PlayArcadeScreenProps) {
  const settings = useSettings();
  const [activeMode, setActiveMode] = useState<GameMode | null>(initialMode ?? null);

  useEffect(() => {
    setActiveMode(initialMode ?? null);
  }, [initialMode]);

  // Credit daily streak whenever any Play Arcade mini-game finishes and records its score
  useEffect(() => {
    return on('gameScore:saved', () => {
      void recordStreakActivity('game');
    });
  }, []);

  const reduceMotion =
    settings.personalization?.motion === 'off' ||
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
        <div className="qm-focus-layer qm-play-focus-layer" data-testid="play-arcade-screen">
          <FocusExit onExit={backToHub} label="Oyunlardan çık" />
          <Card glass className="qm-play-loading-card">
            <span className="qm-spinner" aria-hidden="true" />
            <span>Hazırlanıyor…</span>
          </Card>
        </div>
      );
    }
    return (
      <div className="qm-focus-layer qm-play-focus-layer qm-fade-in" data-testid="play-arcade-screen">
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
      <div className="qm-focus-layer qm-play-focus-layer qm-fade-in" data-testid="play-arcade-screen">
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
      <div className="qm-focus-layer qm-play-focus-layer qm-fade-in" data-testid="play-arcade-screen">
        <MemoryMatchGame haptics={settings.haptics} onBack={backToHub} />
      </div>
    );
  }

  if (activeMode === 'flash_hunt') {
    if (!vaultData) {
      return (
        <div className="qm-focus-layer qm-play-focus-layer" data-testid="play-arcade-screen">
          <FocusExit onExit={backToHub} label="Oyunlardan çık" />
          <Card glass className="qm-play-loading-card">
            <span className="qm-spinner" aria-hidden="true" />
            <span>Hazırlanıyor…</span>
          </Card>
        </div>
      );
    }
    return (
      <div className="qm-focus-layer qm-play-focus-layer qm-fade-in" data-testid="play-arcade-screen">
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
      <PageHeader
        title="Oyunlar"
        info="Hızlı hatırlama, 60sn tuzak avı, kavram eşleştirme ve flaş avı. Her oyun tam ekranda açılır."
        back="#/hub"
        actions={
          personalRuleCount > 0 ? (
            <Badge tone="warning">
              <Icon name="sparkles" size={13} />
              <span>+{personalRuleCount} Kural</span>
            </Badge>
          ) : undefined
        }
      />

      {/* Big Colorful 4-Mode Tile Menu */}
      <TileGrid columns={2}>
        <NavTile
          icon="sparkles"
          label="Instants"
          tone="teal"
          badge={best.instants ? `${best.instants.score}p` : 'Popüler'}
          info="Dokun cevabı gör. Sola kaydır tekrara al, sağa kaydır seriyi büyüt."
          onClick={() => openMode('instants')}
          data-testid="mode-card-instants"
        />
        <NavTile
          icon="zap"
          label="Tuzak Avı"
          tone="amber"
          badge={best.trap_blitz ? `${best.trap_blitz.score}p` : '60sn'}
          info={`${TRAP_STATEMENTS.length} ÖSYM çeldiricisi. 60 saniyede sola tuzak, sağa doğru.`}
          onClick={() => openMode('trap_blitz')}
          data-testid="mode-card-trap_blitz"
        />
        <NavTile
          icon="layers"
          label="Eşleştirme"
          tone="sky"
          badge={best.memory_match ? `${best.memory_match.score}p` : `${MATCH_DECKS.length}`}
          info={`${TOTAL_MATCH_PAIRS} çift: eser-yazar, SI birimleri, formüller ve kavramlar.`}
          onClick={() => openMode('memory_match')}
          data-testid="mode-card-memory_match"
        />
        <NavTile
          icon="target"
          label="Flaş Avı"
          tone="violet"
          badge={best.flash_hunt ? `${best.flash_hunt.score}p` : '15sn'}
          info="Altın kuralların ve soru görsellerinle 15 saniyelik 4 şıklı hızlı test."
          onClick={() => openMode('flash_hunt')}
          data-testid="mode-card-flash_hunt"
        />
      </TileGrid>

      {/* Compact Recent Scores */}
      <Card glass className="qm-play-recent-card" data-testid="play-recent-scores">
        <div className="qm-play-recent-head">
          <div className="qm-play-recent-title-wrap">
            <QuestMascot mood={recent.length > 0 ? 'fire' : 'happy'} size={36} />
            <h3 className="qm-play-section-heading">Son Skorlar</h3>
          </div>
          {recent.length > 0 && (
            <Badge tone="neutral">{recent.length}</Badge>
          )}
        </div>

        {recent.length === 0 ? (
          <p className="qm-play-recent-empty">Henüz skor yok.</p>
        ) : (
          <div className="qm-play-recent-list qm-stagger">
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
