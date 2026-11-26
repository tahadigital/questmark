import type { DeckOptions, Deneme, Question, Settings } from '../../core/types';
import {
  blindSpotOptions,
  bookmarkedOptions,
  dueTodayOptions,
  errorDeckForDeneme,
  isBlindSpotEligible,
  isLeech,
  last48Options,
  leechOptions,
} from '../../scheduler';
import type { IconName } from '../../ui';

export interface SmartPresetItem {
  id: string;
  title: string;
  subtitle: string;
  count: number;
  icon: IconName;
  tone: 'primary' | 'danger' | 'warning' | 'info' | 'violet' | 'success';
  options: DeckOptions;
}

export function computeSmartPresets(
  questions: Question[],
  denemeler: Deneme[],
  settings: Pick<Settings, 'dailyNewLimit' | 'blindSpotMinGapDays'>,
  now: number = Date.now(),
): SmartPresetItem[] {
  const active = questions.filter((q) => q.deletedAt === null && q.archived === 0);

  // 1. Bugünün Tekrarı (FSRS due + new capped by dailyNewLimit)
  const dueCount = active.filter((q) => q.srs.state !== 0 && q.srs.due <= now).length;
  const newCount = Math.min(
    settings.dailyNewLimit,
    active.filter((q) => q.srs.state === 0).length,
  );
  const todayTotal = dueCount + newCount;

  // 2. Kör Nokta Kontrolü
  const bsCount = active.filter((q) =>
    isBlindSpotEligible(q, now, settings.blindSpotMinGapDays),
  ).length;

  // 3. Son 48 Saat Seçkisi (kalip_tuzak | kismen | ezber | stuck)
  const last48Count = active.filter(
    (q) =>
      q.intent === 'kalip_tuzak' ||
      q.mastery.lastUnderstanding === 'kismen' ||
      q.mastery.lastUnderstanding === 'ezber' ||
      q.mastery.lastOutcome === 'stuck',
  ).length;

  // 4. Kronik Hatalar (leech: lapses >= 4 or stuckCount >= 3)
  const leechCount = active.filter((q) => isLeech(q, 3)).length;

  // 5. Son Deneme Hataları (most recent deneme with >= 1 error question, or most recent deneme)
  let latestDeneme: Deneme | null = null;
  let latestDenemeCount = 0;
  for (const d of denemeler) {
    if (d.deletedAt !== null) continue;
    const errCount = active.filter(
      (q) =>
        q.denemeId === d.id &&
        (q.intent === 'yanlis' || q.mastery.lastOutcome === 'stuck' || q.errorTypes.length > 0),
    ).length;
    if (errCount > 0) {
      latestDeneme = d;
      latestDenemeCount = errCount;
      break;
    }
  }
  if (!latestDeneme && denemeler.length > 0) {
    latestDeneme = denemeler.find((d) => d.deletedAt === null) ?? null;
  }

  // 6. Kitap Seçkim (bookmarked)
  const bookmarkedCount = active.filter((q) => q.bookmarked === 1).length;

  const presets: SmartPresetItem[] = [
    {
      id: 'due',
      title: 'Bugünün Tekrarı',
      subtitle: dueCount > 0 ? `${dueCount} vadesi gelmiş · ${newCount} yeni` : `${newCount} yeni kart hazır`,
      count: todayTotal,
      icon: 'repeat',
      tone: 'primary',
      options: dueTodayOptions(30),
    },
    {
      id: 'blindspot',
      title: 'Kör Nokta Kontrolü',
      subtitle: 'Tam kavrananlarda gizli unutma testi',
      count: bsCount,
      icon: 'eye',
      tone: 'violet',
      options: blindSpotOptions(),
    },
    {
      id: 'last48',
      title: 'Son 48 Saat Seçkisi',
      subtitle: 'Kalıp/tuzak, kısmen ve ezber kartları',
      count: last48Count,
      icon: 'flame',
      tone: 'warning',
      options: last48Options(),
    },
    {
      id: 'leech',
      title: 'Kronik Hatalar',
      subtitle: '3+ kez takılınan inatçı sorular',
      count: leechCount,
      icon: 'alert',
      tone: 'danger',
      options: leechOptions(3),
    },
    {
      id: 'deneme',
      title: latestDeneme ? `Son Deneme: ${latestDeneme.name}` : 'Son Deneme Hataları',
      subtitle: latestDeneme ? `${latestDeneme.exam} deneme yanlışları` : 'Henüz deneme kaydı yok',
      count: latestDenemeCount,
      icon: 'file-text',
      tone: 'info',
      options: latestDeneme
        ? errorDeckForDeneme(latestDeneme.id)
        : {
            mode: 'deneme',
            filter: {},
            limit: 60,
            shuffle: false,
            blindSpotInjection: false,
            timer: 'stopwatch',
          },
    },
    {
      id: 'bookmarked',
      title: 'Kitap Seçkim',
      subtitle: 'Yukarı kaydırıp işaretlediğin sorular',
      count: bookmarkedCount,
      icon: 'bookmark',
      tone: 'success',
      options: bookmarkedOptions(),
    },
  ];

  return presets;
}
