import { computeOsymNet } from '../../core/db/repos';
import type { Deneme, Exam } from '../../core/types';

export type ScoreTrack = 'TYT' | 'SAY' | 'EA' | 'SOZ' | 'DIL';

export interface YksNetInputs {
  // TYT (120)
  tytTurkce: number; // max 40
  tytSosyal: number; // max 20
  tytMat: number; // max 40 (Mat + Geo)
  tytFen: number; // max 20
  // AYT SAY (80)
  aytMat: number; // max 40 (Mat + Geo)
  aytFiz: number; // max 14
  aytKim: number; // max 13
  aytBio: number; // max 13
  // AYT TDE-SOS1 (40)
  aytEdb: number; // max 24
  aytTar1: number; // max 10
  aytCog1: number; // max 6
  // AYT SOS2 (40)
  aytTar2: number; // max 11
  aytCog2: number; // max 11
  aytFel: number; // max 12
  aytDin: number; // max 6
  // YDT (80)
  ydt: number; // max 80
}

export interface TrackScoreResult {
  track: ScoreTrack;
  eligible: boolean;
  ineligibleReason?: string;
  hamPuan: number; // 100..500
  obpKatki: number; // 15..60
  yerlestirmePuan: number; // 115..560
  estimatedRankLow: number; // optimistic bound of band
  estimatedRankHigh: number; // conservative bound of band
  estimatedRankMid: number;
}

export const EMPTY_YKS_NETS: YksNetInputs = {
  tytTurkce: 0,
  tytSosyal: 0,
  tytMat: 0,
  tytFen: 0,
  aytMat: 0,
  aytFiz: 0,
  aytKim: 0,
  aytBio: 0,
  aytEdb: 0,
  aytTar1: 0,
  aytCog1: 0,
  aytTar2: 0,
  aytCog2: 0,
  aytFel: 0,
  aytDin: 0,
  ydt: 0,
};

export const YKS_MAX_QUESTIONS: Record<keyof YksNetInputs, number> = {
  tytTurkce: 40,
  tytSosyal: 20,
  tytMat: 40,
  tytFen: 20,
  aytMat: 40,
  aytFiz: 14,
  aytKim: 13,
  aytBio: 13,
  aytEdb: 24,
  aytTar1: 10,
  aytCog1: 6,
  aytTar2: 11,
  aytCog2: 11,
  aytFel: 12,
  aytDin: 6,
  ydt: 80,
};

export const YKS_BASE_SCORE = 100;

export const YKS_SCORE_DISCLAIMER =
  'Tahmini sıralama bandı (2024–2025 ÖSYM yığılma verilerine göre log-lineer kestirim). Gerçek ÖSYM katsayıları ve sıralamaları her yıl sınav zorluğu ve standart sapmaya göre değişir.';

/**
 * Calibrated linear ÖSYM net weights normalized to 100..500 Ham Puan
 * (40% TYT + 60% AYT/YDT for lisans tracks).
 */
export const YKS_COEFFICIENTS = {
  TYT: {
    tytTurkce: 3.3,
    tytSosyal: 3.4,
    tytMat: 3.3,
    tytFen: 3.4,
  },
  TYT_IN_AYT: {
    tytTurkce: 1.32,
    tytSosyal: 1.36,
    tytMat: 1.32,
    tytFen: 1.36,
  },
  SAY: {
    aytMat: 3.0,
    aytFiz: 2.85,
    aytKim: 3.07,
    aytBio: 3.09,
  },
  EA: {
    aytMat: 3.0,
    aytEdb: 3.0,
    aytTar1: 2.8,
    aytCog1: 3.33,
  },
  SOZ: {
    aytEdb: 3.0,
    aytTar1: 2.8,
    aytCog1: 3.33,
    aytTar2: 2.91,
    aytCog2: 2.91,
    aytFel: 3.0,
    aytDin: 3.33,
  },
  DIL: {
    ydt: 3.0,
  },
} as const;

/**
 * 2024–2025 ÖSYM Yerleştirme Puanı (130..560) -> Midpoint Rank anchors.
 * Cross-verified against ÖSYM 2024 cumulative distributions & YÖK Atlas placement cutoffs.
 * Sorted strictly descending by score.
 */
export const RANK_ANCHORS: Record<ScoreTrack, Array<[yerlestirmePuan: number, rankMid: number]>> = {
  TYT: [
    [560, 1],
    [550, 260],
    [530, 2_200],
    [500, 10_000],
    [470, 28_000],
    [440, 60_000],
    [400, 140_000],
    [350, 325_000],
    [300, 700_000],
    [250, 1_350_000],
    [200, 2_200_000],
    [150, 2_750_000],
  ],
  SAY: [
    [560, 1],
    [555, 95],
    [550, 230],
    [540, 1_350],
    [525, 4_400],
    [510, 9_200],
    [500, 14_000],
    [480, 25_000],
    [450, 42_000],
    [420, 65_000],
    [400, 84_000],
    [350, 160_000],
    [300, 265_000],
    [250, 470_000],
    [200, 760_000],
    [150, 1_050_000],
  ],
  EA: [
    [560, 1],
    [540, 35],
    [520, 240],
    [500, 880],
    [480, 2_400],
    [450, 7_800],
    [420, 21_500],
    [400, 40_000],
    [350, 118_000],
    [300, 285_000],
    [250, 580_000],
    [200, 980_000],
    [150, 1_350_000],
  ],
  SOZ: [
    [560, 1],
    [540, 25],
    [520, 170],
    [500, 650],
    [470, 2_400],
    [440, 7_000],
    [400, 27_000],
    [350, 115_000],
    [300, 290_000],
    [250, 560_000],
    [200, 920_000],
    [150, 1_250_000],
  ],
  DIL: [
    [560, 1],
    [545, 65],
    [525, 500],
    [500, 1_850],
    [470, 5_600],
    [440, 11_500],
    [400, 22_000],
    [350, 43_000],
    [300, 74_000],
    [250, 108_000],
    [200, 138_000],
    [150, 165_000],
  ],
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
}

export function clampNet(key: keyof YksNetInputs, value: number): number {
  const max = YKS_MAX_QUESTIONS[key];
  const min = -max / 4;
  const clamped = clamp(value, min, max);
  return Math.round(clamped * 100) / 100;
}

export function computeObpContribution(diplomaNotu: number, kirikObp: boolean): number {
  const effectiveDiploma = clamp(diplomaNotu, 50, 100);
  const factor = kirikObp ? 0.3 : 0.6; // OBP(diploma*5) * 0.06 or 0.12
  return Math.round(effectiveDiploma * factor * 1000) / 1000;
}

/**
 * Log-linear interpolation between anchors (ranks grow exponentially as score drops).
 * Returns a realistic ±15% estimation band so students never mistake estimates for exact ÖSYM ranks.
 */
export function estimateRankBand(
  track: ScoreTrack,
  yerlestirmePuan: number,
): { low: number; mid: number; high: number } {
  const anchors = RANK_ANCHORS[track];
  const score = clamp(yerlestirmePuan, anchors[anchors.length - 1][0], anchors[0][0]);

  let mid = anchors[anchors.length - 1][1];
  for (let i = 0; i < anchors.length - 1; i++) {
    const [sHigh, rHigh] = anchors[i];
    const [sLow, rLow] = anchors[i + 1];
    if (score <= sHigh && score >= sLow) {
      const t = (sHigh - score) / (sHigh - sLow);
      const logRank = Math.log(rHigh) + t * (Math.log(rLow) - Math.log(rHigh));
      mid = Math.max(1, Math.round(Math.exp(logRank)));
      break;
    }
  }

  const spread = mid < 500 ? 0.22 : 0.15;
  const low = Math.max(1, Math.round(mid * (1 - spread)));
  const high = Math.max(low + 1, Math.round(mid * (1 + spread)));
  return { low, mid, high };
}

export function calculateYksScores(
  rawInputs: Partial<YksNetInputs>,
  diplomaNotu: number,
  kirikObp: boolean,
): Record<ScoreTrack, TrackScoreResult> {
  const n = (k: keyof YksNetInputs) =>
    clamp(rawInputs[k] ?? 0, -YKS_MAX_QUESTIONS[k] / 4, YKS_MAX_QUESTIONS[k]);

  const tytTr = n('tytTurkce');
  const tytSos = n('tytSosyal');
  const tytMat = n('tytMat');
  const tytFen = n('tytFen');

  const aytMat = n('aytMat');
  const aytFiz = n('aytFiz');
  const aytKim = n('aytKim');
  const aytBio = n('aytBio');
  const aytEdb = n('aytEdb');
  const aytTar1 = n('aytTar1');
  const aytCog1 = n('aytCog1');
  const aytTar2 = n('aytTar2');
  const aytCog2 = n('aytCog2');
  const aytFel = n('aytFel');
  const aytDin = n('aytDin');
  const ydt = n('ydt');

  const tytEligible = tytTr >= 0.5 || tytMat >= 0.5;
  const obpKatki = computeObpContribution(diplomaNotu, kirikObp);

  const tytInAyt =
    tytTr * YKS_COEFFICIENTS.TYT_IN_AYT.tytTurkce +
    tytSos * YKS_COEFFICIENTS.TYT_IN_AYT.tytSosyal +
    tytMat * YKS_COEFFICIENTS.TYT_IN_AYT.tytMat +
    tytFen * YKS_COEFFICIENTS.TYT_IN_AYT.tytFen;

  const build = (
    track: ScoreTrack,
    eligible: boolean,
    rawScore: number,
    reason?: string,
  ): TrackScoreResult => {
    const hamPuan = eligible ? Math.round(clamp(rawScore, 100, 500) * 1000) / 1000 : 0;
    const yerlestirmePuan = eligible
      ? Math.round(clamp(hamPuan + obpKatki, 100, 560) * 1000) / 1000
      : 0;
    const band = eligible ? estimateRankBand(track, yerlestirmePuan) : { low: 0, mid: 0, high: 0 };
    return {
      track,
      eligible,
      ...(eligible ? {} : { ineligibleReason: reason }),
      hamPuan,
      obpKatki: eligible ? obpKatki : 0,
      yerlestirmePuan,
      estimatedRankLow: band.low,
      estimatedRankMid: band.mid,
      estimatedRankHigh: band.high,
    };
  };

  const tytRaw =
    YKS_BASE_SCORE +
    tytTr * YKS_COEFFICIENTS.TYT.tytTurkce +
    tytSos * YKS_COEFFICIENTS.TYT.tytSosyal +
    tytMat * YKS_COEFFICIENTS.TYT.tytMat +
    tytFen * YKS_COEFFICIENTS.TYT.tytFen;

  const sayAytOk = aytMat >= 0.5 || aytFiz + aytKim + aytBio >= 0.5;
  const sayRaw =
    YKS_BASE_SCORE +
    tytInAyt +
    aytMat * YKS_COEFFICIENTS.SAY.aytMat +
    aytFiz * YKS_COEFFICIENTS.SAY.aytFiz +
    aytKim * YKS_COEFFICIENTS.SAY.aytKim +
    aytBio * YKS_COEFFICIENTS.SAY.aytBio;

  const eaAytOk = aytMat >= 0.5 || aytEdb + aytTar1 + aytCog1 >= 0.5;
  const eaRaw =
    YKS_BASE_SCORE +
    tytInAyt +
    aytMat * YKS_COEFFICIENTS.EA.aytMat +
    aytEdb * YKS_COEFFICIENTS.EA.aytEdb +
    aytTar1 * YKS_COEFFICIENTS.EA.aytTar1 +
    aytCog1 * YKS_COEFFICIENTS.EA.aytCog1;

  const sozAytOk =
    aytEdb + aytTar1 + aytCog1 >= 0.5 || aytTar2 + aytCog2 + aytFel + aytDin >= 0.5;
  const sozRaw =
    YKS_BASE_SCORE +
    tytInAyt +
    aytEdb * YKS_COEFFICIENTS.SOZ.aytEdb +
    aytTar1 * YKS_COEFFICIENTS.SOZ.aytTar1 +
    aytCog1 * YKS_COEFFICIENTS.SOZ.aytCog1 +
    aytTar2 * YKS_COEFFICIENTS.SOZ.aytTar2 +
    aytCog2 * YKS_COEFFICIENTS.SOZ.aytCog2 +
    aytFel * YKS_COEFFICIENTS.SOZ.aytFel +
    aytDin * YKS_COEFFICIENTS.SOZ.aytDin;

  const dilOk = ydt >= 0.5;
  const dilRaw = YKS_BASE_SCORE + tytInAyt + ydt * YKS_COEFFICIENTS.DIL.ydt;

  const noTytMsg = 'TYT Türkçe veya Temel Matematik testinden en az 0,5 net gereklidir.';
  return {
    TYT: build('TYT', tytEligible, tytRaw, noTytMsg),
    SAY: build(
      'SAY',
      tytEligible && sayAytOk,
      sayRaw,
      !tytEligible
        ? noTytMsg
        : 'AYT Matematik veya Fen Bilimlerinden en az 0,5 net gereklidir.',
    ),
    EA: build(
      'EA',
      tytEligible && eaAytOk,
      eaRaw,
      !tytEligible
        ? noTytMsg
        : 'AYT Matematik veya TDE-Sosyal-1 testinden en az 0,5 net gereklidir.',
    ),
    SOZ: build(
      'SOZ',
      tytEligible && sozAytOk,
      sozRaw,
      !tytEligible
        ? noTytMsg
        : 'AYT TDE-Sosyal-1 veya Sosyal-2 testinden en az 0,5 net gereklidir.',
    ),
    DIL: build(
      'DIL',
      tytEligible && dilOk,
      dilRaw,
      !tytEligible ? noTytMsg : 'YDT testinden en az 0,5 net gereklidir.',
    ),
  };
}

/**
 * Picks the most recent non-deleted deneme with populated `nets` for each Exam (TYT, AYT, YDT).
 */
export function pickLatestDenemelerByExam(denemeler: Deneme[]): Partial<Record<Exam, Deneme>> {
  const sorted = denemeler
    .filter((d) => d.deletedAt === null && d.nets != null && Object.keys(d.nets).length > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  const latest: Partial<Record<Exam, Deneme>> = {};
  for (const d of sorted) {
    if (!latest[d.exam]) {
      latest[d.exam] = d;
    }
  }
  return latest;
}

function sumDenemeSubjectNets(
  nets: Record<string, { d: number; y: number; b: number }>,
  subjectIds: string[],
): number | undefined {
  let found = false;
  let total = 0;
  for (const id of subjectIds) {
    const entry = nets[id];
    if (!entry) continue;
    const d = Number.isFinite(entry.d) ? entry.d : 0;
    const y = Number.isFinite(entry.y) ? entry.y : 0;
    total += computeOsymNet(d, y);
    found = true;
  }
  return found ? Math.round(total * 100) / 100 : undefined;
}

/**
 * Maps latest TYT, AYT and YDT `Deneme.nets` cleanly into calculator net inputs:
 * - `tyt-mat` + `tyt-geo` → `tytMat`
 * - `tyt-tar` + `tyt-cog` + `tyt-fel` + `tyt-din` → `tytSosyal`
 * - `tyt-fiz` + `tyt-kim` + `tyt-bio` → `tytFen`
 * - `ayt-mat` + `ayt-geo` → `aytMat`
 * - single subjects map 1-to-1 (`tyt-turkce`, `ayt-fiz`, `ayt-kim`, `ayt-bio`,
 *   `ayt-edb`, `ayt-tar1`, `ayt-cog1`, `ayt-tar2`, `ayt-cog2`, `ayt-fel`, `ayt-din`, `ydt-ing`).
 */
export function netsFromDenemeler(denemeler: Deneme[]): Partial<YksNetInputs> {
  const latest = pickLatestDenemelerByExam(denemeler);
  const out: Partial<YksNetInputs> = {};

  const assign = (key: keyof YksNetInputs, val: number | undefined) => {
    if (val !== undefined) {
      out[key] = clampNet(key, val);
    }
  };

  if (latest.TYT?.nets) {
    const n = latest.TYT.nets;
    assign('tytTurkce', sumDenemeSubjectNets(n, ['tyt-turkce']));
    assign('tytSosyal', sumDenemeSubjectNets(n, ['tyt-tar', 'tyt-cog', 'tyt-fel', 'tyt-din']));
    assign('tytMat', sumDenemeSubjectNets(n, ['tyt-mat', 'tyt-geo']));
    assign('tytFen', sumDenemeSubjectNets(n, ['tyt-fiz', 'tyt-kim', 'tyt-bio']));
  }

  if (latest.AYT?.nets) {
    const n = latest.AYT.nets;
    assign('aytMat', sumDenemeSubjectNets(n, ['ayt-mat', 'ayt-geo']));
    assign('aytFiz', sumDenemeSubjectNets(n, ['ayt-fiz']));
    assign('aytKim', sumDenemeSubjectNets(n, ['ayt-kim']));
    assign('aytBio', sumDenemeSubjectNets(n, ['ayt-bio']));
    assign('aytEdb', sumDenemeSubjectNets(n, ['ayt-edb']));
    assign('aytTar1', sumDenemeSubjectNets(n, ['ayt-tar1']));
    assign('aytCog1', sumDenemeSubjectNets(n, ['ayt-cog1']));
    assign('aytTar2', sumDenemeSubjectNets(n, ['ayt-tar2']));
    assign('aytCog2', sumDenemeSubjectNets(n, ['ayt-cog2']));
    assign('aytFel', sumDenemeSubjectNets(n, ['ayt-fel']));
    assign('aytDin', sumDenemeSubjectNets(n, ['ayt-din']));
  }

  if (latest.YDT?.nets) {
    const n = latest.YDT.nets;
    assign('ydt', sumDenemeSubjectNets(n, ['ydt-ing']));
  }

  return out;
}
