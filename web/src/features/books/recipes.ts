import { defaultPriorityOf } from '../../core/db/query';
import { extractRuleFromAiNote } from '../../core/goldenRules';
import { DAY_MS } from '../../core/time';
import type { BookConfig, Priority, Question } from '../../core/types';
import type { IconName } from '../../ui';
import { isBlindSpotEligible } from '../vault/analytics';

export interface BookRecipe {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  icon: IconName;
  tonerSaver?: boolean;
  configPatch: Partial<BookConfig>;
  selectQuestions: (allActiveQuestions: Question[], now?: number) => Question[];
}

const PRIORITY_RANK: Record<Priority, number> = {
  acil: 0,
  yuksek: 1,
  normal: 2,
  dusuk: 3,
};

export const BOOK_RECIPES: BookRecipe[] = [
  {
    id: 'kitap_seckim',
    title: 'Kitap Seçkim',
    subtitle: 'Yukarı kaydırarak kitap seçkine eklediğin özel sorular',
    badge: 'Seçki',
    icon: 'bookmark',
    configPatch: {
      title: 'Kişisel Kitap Seçkim',
      subtitle: 'Tekrar sırasında özel olarak işaretlediğim sorular',
      cover: 'minimal',
      accent: '#2F7A6B',
      ordering: 'subject_topic',
      mode: 'calisma',
      columns: 1,
      solutionSpace: 'medium',
      solutionGuide: 'dots',
      answerKey: 'book_end',
      solutions: 'none',
      toc: true,
    },
    selectQuestions: (qs) =>
      qs.filter((q) => q.bookmarked === 1).sort((a, b) => b.updatedAt - a.updatedAt),
  },
  {
    id: 'son_30_gun_yanlis',
    title: 'Son 30 Gün Yanlışlarım',
    subtitle: 'Son bir ayda yanlış yaptığın sorulardan ÖSYM 2 sütunlu fasikül',
    badge: 'ÖSYM 2-Sütun',
    icon: 'file-text',
    configPatch: {
      title: 'Son 30 Gün Yanlışlar Fasikülü',
      subtitle: 'ÖSYM kitapçık düzeninde aylık hata taraması',
      cover: 'osym',
      accent: '#4F74CF',
      ordering: 'subject_topic',
      mode: 'calisma',
      columns: 2,
      solutionSpace: 'small',
      solutionGuide: 'blank',
      answerKey: 'book_end',
      solutions: 'none',
      toc: true,
    },
    selectQuestions: (qs, now = Date.now()) =>
      qs
        .filter((q) => q.intent === 'yanlis' && now - q.createdAt <= 30 * DAY_MS)
        .sort((a, b) => b.createdAt - a.createdAt),
  },
  {
    id: 'son_48_saat',
    title: 'Son 48 Saat El Kitabı',
    subtitle: 'Kalıp/tuzak sorular ve kısmen/ezber kartların çözümlü cep özeti',
    badge: 'İnceleme',
    icon: 'flame',
    configPatch: {
      title: 'Son 48 Saat El Kitabı',
      subtitle: 'Sınav öncesi hızlı tekrar — çözümler, notlar ve tuzaklar',
      cover: 'band',
      accent: '#C98A1E',
      ordering: 'intent_difficulty',
      mode: 'inceleme',
      columns: 1,
      answerKey: 'none',
      solutions: 'inline',
      includeNotes: true,
      includeAiNotes: true,
      includeErrorTags: true,
      toc: true,
    },
    selectQuestions: (qs, now = Date.now()) =>
      qs
        .filter(
          (q) =>
            q.intent === 'kalip_tuzak' ||
            q.mastery.lastUnderstanding === 'kismen' ||
            q.mastery.lastUnderstanding === 'ezber' ||
            q.mastery.lastOutcome === 'stuck',
        )
        .sort(
          (a, b) =>
            PRIORITY_RANK[defaultPriorityOf(a, now)] - PRIORITY_RANK[defaultPriorityOf(b, now)] ||
            b.stuckCount - a.stuckCount,
        )
        .slice(0, 40),
  },
  {
    id: 'kor_nokta_testi',
    title: 'Kör Nokta Kontrol Testi',
    subtitle: 'Tam kavradım dediğin eski sorulardan gerçek ustalık testi',
    badge: 'Ters Anahtar',
    icon: 'eye',
    configPatch: {
      title: 'Kör Nokta Kontrol Testi',
      subtitle: 'Unutulmaya yüz tutmuş soruların yeniden doğrulaması',
      cover: 'grid',
      accent: '#9A5EB8',
      ordering: 'subject_topic',
      mode: 'calisma',
      columns: 2,
      solutionSpace: 'small',
      solutionGuide: 'dots',
      answerKey: 'page_footer_rotated',
      solutions: 'none',
      toc: false,
    },
    selectQuestions: (qs, now = Date.now()) => {
      const eligible = qs.filter((q) => isBlindSpotEligible(q, now));
      if (eligible.length > 0) {
        return eligible.sort((a, b) => (a.srs.lastReview ?? 0) - (b.srs.lastReview ?? 0)).slice(0, 25);
      }
      // Graceful fallback to mastered cards ordered by oldest review
      return qs
        .filter((q) => q.mastery.lastUnderstanding === 'tam')
        .sort((a, b) => (a.srs.lastReview ?? 0) - (b.srs.lastReview ?? 0))
        .slice(0, 25);
    },
  },
  {
    id: 'en_cok_takildigim_25',
    title: 'En Çok Takıldığım 25 Soru',
    subtitle: 'Kronik hatalardan kırtasiye dostu kompakt tekrar fasikülü',
    badge: 'Tasarruf',
    icon: 'alert',
    tonerSaver: true,
    configPatch: {
      title: 'En Çok Takıldığım 25 Soru',
      subtitle: 'Kronik hatalar ve tekrar tekrar takılınan kritik sorular',
      cover: 'none',
      accent: '#CC5546',
      ordering: 'manual',
      mode: 'calisma',
      columns: 1,
      solutionSpace: 'medium',
      solutionGuide: 'lines',
      answerKey: 'page_footer_rotated',
      solutions: 'book_end',
      toc: false,
    },
    selectQuestions: (qs) =>
      qs
        .filter((q) => q.stuckCount > 0 || q.srs.lapses > 0 || q.intent === 'yanlis')
        .sort(
          (a, b) =>
            b.stuckCount * 2 +
            b.srs.lapses -
            (a.stuckCount * 2 + a.srs.lapses) ||
            b.updatedAt - a.updatedAt,
        )
        .slice(0, 25),
  },
  {
    id: 'son_48_saat_cep_ozet',
    title: 'Son 48 Saat Cep Özet (Altın Kurallar)',
    subtitle: 'Altın kurallar, tuzak etiketleri ve kritik notlardan oluşan 2 sütunlu ultra kompakt cep özeti',
    badge: 'Cep Özet',
    icon: 'award',
    configPatch: {
      title: 'Son 48 Saat Cep Özet',
      subtitle: 'Altın Kurallar, Tuzaklar ve Kritik Çıkarımlar',
      cover: 'none',
      accent: '#C98A1E',
      ordering: 'subject_topic',
      mode: 'inceleme',
      columns: 2,
      paper: 'A5',
      answerKey: 'none',
      solutions: 'none',
      includeNotes: true,
      includeAiNotes: true,
      includeErrorTags: true,
      includeMeta: true,
      toc: false,
      presetKind: 'pocket_rules',
      includeOpticForm: false,
      includeGoldenRulesAppendix: false,
    },
    selectQuestions: (qs) => {
      const withRule = qs
        .filter((q) => Boolean(q.goldenRule?.trim() || extractRuleFromAiNote(q.aiNote)))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      if (withRule.length > 0) return withRule.slice(0, 60);
      return qs
        .filter((q) => Boolean(q.note.trim()) || q.intent === 'kalip_tuzak')
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 40);
    },
  },
];

export function slugifyFilename(title: string, now: number = Date.now()): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    I: 'i',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  const ascii = title
    .replace(/[çğıİöşüÇĞIOÖŞÜ]/g, (ch) => trMap[ch] ?? ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const d = new Date(now);
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `${ascii || 'questmark-kitap'}-${stamp}.pdf`;
}
