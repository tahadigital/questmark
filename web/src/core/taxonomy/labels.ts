import type {
  Choice,
  CleanMode,
  DeckMode,
  ErrorType,
  Exam,
  Intent,
  Priority,
  Stage1Outcome,
  Understanding,
} from '../types';

export const EXAM_LIST: Exam[] = ['TYT', 'AYT', 'YDT'];

export const EXAM_LABELS: Record<Exam, string> = {
  TYT: 'TYT',
  AYT: 'AYT',
  YDT: 'YDT',
};

export const EXAM_FULL_LABELS: Record<Exam, string> = {
  TYT: 'TYT — Temel Yeterlilik Testi',
  AYT: 'AYT — Alan Yeterlilik Testi',
  YDT: 'YDT — Yabancı Dil Testi',
};

export const INTENT_LIST: Intent[] = ['yanlis', 'kalip_tuzak', 'guzel_cozum', 'sevdim'];

export const INTENT_LABELS: Record<Intent, string> = {
  yanlis: 'Yanlış',
  guzel_cozum: 'Güzel Çözüm',
  kalip_tuzak: 'Kalıp / Tuzak',
  sevdim: 'Sadece Sevdim',
};

export const INTENT_TONES: Record<Intent, 'danger' | 'success' | 'warning' | 'info'> = {
  yanlis: 'danger',
  guzel_cozum: 'success',
  kalip_tuzak: 'warning',
  sevdim: 'info',
};

// The 4 mandated types always appear first; kalip & sure follow; 'diger' last.
export const ERROR_TYPE_ORDER: ErrorType[] = [
  'kavram',
  'islem',
  'dikkat',
  'yorum',
  'kalip',
  'sure',
  'diger',
];

export const ERROR_TYPE_PRIMARY: ErrorType[] = [
  'kavram',
  'islem',
  'dikkat',
  'yorum',
  'kalip',
  'sure',
];

export const ERROR_TYPE_LABELS: Record<ErrorType, string> = {
  kavram: 'Kavram Eksiği',
  islem: 'İşlem Hatası',
  dikkat: 'Soru Kökü / Dikkat',
  yorum: 'Eksik Yorum',
  kalip: 'Kalıp / Yeni Tip',
  sure: 'Zaman / Stres',
  diger: 'Diğer',
};

export const ERROR_TYPE_COLORS: Record<ErrorType, string> = {
  kavram: 'var(--err-kavram)',
  islem: 'var(--err-islem)',
  dikkat: 'var(--err-dikkat)',
  yorum: 'var(--err-yorum)',
  kalip: 'var(--err-kalip)',
  sure: 'var(--err-sure)',
  diger: 'var(--err-diger)',
};

export const UNDERSTANDING_LIST: Understanding[] = ['tam', 'kismen', 'ezber'];

export const UNDERSTANDING_LABELS: Record<Understanding, string> = {
  tam: 'Tam Kavradım',
  kismen: 'Kısmen / İpucuyla',
  ezber: 'Ezber / Net Değil',
};

export const PRIORITY_LIST: Priority[] = ['acil', 'yuksek', 'normal', 'dusuk'];

export const PRIORITY_LABELS: Record<Priority, string> = {
  acil: 'Acil',
  yuksek: 'Yüksek',
  normal: 'Normal',
  dusuk: 'Düşük',
};

export const OUTCOME_LABELS: Record<Stage1Outcome, string> = {
  solved: 'Çözdüm',
  stuck: 'Takıldım',
  bookmark: 'Kitaba Eklendi',
  skip: 'Pas Geçildi',
};

export const DECK_MODE_LABELS: Record<DeckMode, string> = {
  standard: 'Standart Tekrar',
  due: 'Bugünün Tekrarı',
  blindspot: 'Kör Nokta Kontrolü',
  last48: 'Son 48 Saat Seçkisi',
  deneme: 'Deneme Hataları',
  cram: 'Serbest Çalışma',
  leech: 'Kronik Hatalar',
};

export const CLEAN_MODE_LABELS: Record<CleanMode, string> = {
  original: 'Orijinal',
  enhanced: 'Akıllı Belge',
  gray: 'Gri Ton',
  bw: 'Siyah-Beyaz',
};

export const CHOICE_LIST: Choice[] = ['A', 'B', 'C', 'D', 'E'];
