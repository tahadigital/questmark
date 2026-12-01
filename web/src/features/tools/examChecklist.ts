import { db } from '../../core/db/db';

export type ExamChecklistPhase = 'son_hafta' | 'bir_gun_once' | 'sinav_sabahi';

export interface ExamChecklistItem {
  id: string;
  phase: ExamChecklistPhase;
  title: string;
  detail: string;
  critical?: boolean;
}

export interface ExamChecklistPhaseMeta {
  id: ExamChecklistPhase;
  label: string;
  subtitle: string;
}

export const EXAM_CHECKLIST_PHASES: ExamChecklistPhaseMeta[] = [
  {
    id: 'son_hafta',
    label: 'Son Hafta',
    subtitle: 'Belge, kimlik, ulaşım ve son tekrar hazırlığı',
  },
  {
    id: 'bir_gun_once',
    label: 'Sınavdan 1 Gün Önce',
    subtitle: 'Zihinsel dinlenme ve eksiksiz çanta kontrolü',
  },
  {
    id: 'sinav_sabahi',
    label: 'Sınav Sabahı',
    subtitle: 'Sakin başlangıç, 10:00 kuralı ve sınav içi ritim',
  },
];

export const YKS_EXAM_CHECKLIST: ExamChecklistItem[] = [
  {
    id: 'chk-giris-belgesi',
    phase: 'son_hafta',
    title: 'ÖSYM Sınav Giriş Belgesini renkli/siyah-beyaz yazdır',
    detail:
      'Fotoğrafın net görünmeli; belge üzerinde hiçbir not veya işaret olmamalı (yedek kopya al).',
    critical: true,
  },
  {
    id: 'chk-kimlik',
    phase: 'son_hafta',
    title: 'T.C. Kimlik Kartı veya geçerli pasaportu kontrol et',
    detail:
      'Fotoğraflı, soğuk damgalı, güncel T.C. Kimlik Kartı zorunludur (ehliyet ve öğrenci kartı geçersizdir).',
    critical: true,
  },
  {
    id: 'chk-okul-kesfi',
    phase: 'son_hafta',
    title: 'Sınav binasını ve ulaşım süresini önceden gör',
    detail:
      'Sınav günü trafik payı ekleyerek en geç 09:15–09:30 arası okul bahçesinde olacak şekilde rota planla.',
  },
  {
    id: 'chk-cep-ozet',
    phase: 'son_hafta',
    title: 'Questmark "Son 48 Saat Cep Özet PDF"ini son kez gözden geçir',
    detail:
      'Yeni ağır deneme çözmek yerine yalnızca kendi Altın Kurallarını ve kronik tuzaklarını tara.',
  },
  {
    id: 'chk-uyku',
    phase: 'bir_gun_once',
    title: 'Uyku düzenini sabitle (en geç 23:00)',
    detail:
      'Son akşam ağır konu çalışmasını bırak; ekran parlaklığını düşür ve zihnini dinlendir.',
  },
  {
    id: 'chk-canta-hazir',
    phase: 'bir_gun_once',
    title: 'Kimlik, giriş belgesi ve etiketsiz şeffaf su şişesini hazırla',
    detail:
      'ÖSYM kalem, silgi ve kalemtıraşı salonda verir; takı, saat, metal aksesuar ve telefon bırakılmalıdır.',
    critical: true,
  },
  {
    id: 'chk-kahvalti',
    phase: 'sinav_sabahi',
    title: 'Alışık olduğun dengeli bir kahvaltı yap',
    detail: 'Aşırı şekerli veya mideni yoracak alışılmadık yiyeceklerden kaçın.',
  },
  {
    id: 'chk-kapi-10',
    phase: 'sinav_sabahi',
    title: 'Saat 10:00 kuralını unutma — en geç 09:30’da binada ol',
    detail:
      'TYT ve AYT oturumlarında saat 10:00’dan sonra (YDT’de 15:30’dan sonra) adaylar binalara kesinlikle alınmaz.',
    critical: true,
  },
  {
    id: 'chk-turlama',
    phase: 'sinav_sabahi',
    title: 'Sınav içi "Turlama Tekniği"ni hatırla',
    detail:
      '90 saniyeyi aşan soruya işaret koyup geç; optik kodlamayı sayfa sayfa yaparak kaydırma riskini sıfırla.',
  },
];

export const CHECKLIST_KV_KEY = 'yksExamChecklist';

export type ChecklistState = Record<string, boolean>;

const KNOWN_IDS = new Set(YKS_EXAM_CHECKLIST.map((item) => item.id));

function normalizeChecklistState(raw: unknown): ChecklistState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: ChecklistState = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (KNOWN_IDS.has(key) && val === true) {
      out[key] = true;
    }
  }
  return out;
}

export async function loadChecklistState(): Promise<ChecklistState> {
  const entry = await db.kv.get(CHECKLIST_KV_KEY);
  return normalizeChecklistState(entry?.value);
}

export async function saveChecklistState(state: ChecklistState): Promise<ChecklistState> {
  const normalized = normalizeChecklistState(state);
  await db.kv.put({ key: CHECKLIST_KV_KEY, value: normalized });
  return normalized;
}

export async function resetChecklistState(): Promise<ChecklistState> {
  return saveChecklistState({});
}

export function toggleChecklistItem(state: ChecklistState, id: string): ChecklistState {
  if (!KNOWN_IDS.has(id)) return { ...state };
  const next = { ...state };
  if (next[id]) {
    delete next[id];
  } else {
    next[id] = true;
  }
  return next;
}

export interface ChecklistProgress {
  done: number;
  total: number;
  percent: number;
  criticalDone: number;
  criticalTotal: number;
}

export function computeChecklistProgress(
  state: ChecklistState,
  items: ExamChecklistItem[] = YKS_EXAM_CHECKLIST,
): ChecklistProgress {
  const total = items.length;
  let done = 0;
  let criticalTotal = 0;
  let criticalDone = 0;

  for (const item of items) {
    const checked = Boolean(state[item.id]);
    if (checked) done += 1;
    if (item.critical) {
      criticalTotal += 1;
      if (checked) criticalDone += 1;
    }
  }

  return {
    done,
    total,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
    criticalDone,
    criticalTotal,
  };
}
