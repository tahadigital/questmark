import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../../src/core/db/db';
import type { Deneme } from '../../../src/core/types';
import {
  AMBIENT_MODES,
  AmbientAudioEngine,
  createAmbientAudioEngine,
} from '../../../src/features/tools/ambientAudio';
import {
  CHECKLIST_KV_KEY,
  computeChecklistProgress,
  EXAM_CHECKLIST_PHASES,
  loadChecklistState,
  resetChecklistState,
  saveChecklistState,
  toggleChecklistItem,
  YKS_EXAM_CHECKLIST,
} from '../../../src/features/tools/examChecklist';
import {
  calculateYksScores,
  clampNet,
  computeObpContribution,
  estimateRankBand,
  netsFromDenemeler,
  pickLatestDenemelerByExam,
  RANK_ANCHORS,
  YKS_COEFFICIENTS,
  YKS_MAX_QUESTIONS,
} from '../../../src/features/tools/yksScoreModel';
import { formatCountdown } from '../../../src/features/tools/YksToolsScreen';

function makeDeneme(overrides: Partial<Deneme>): Deneme {
  return {
    id: overrides.id ?? `deneme-${Math.random().toString(36).slice(2)}`,
    createdAt: overrides.createdAt ?? 1_730_000_000_000,
    updatedAt: overrides.updatedAt ?? 1_730_000_000_000,
    deletedAt: overrides.deletedAt ?? null,
    name: overrides.name ?? 'Deneme',
    publisher: overrides.publisher ?? 'Özdebir',
    date: overrides.date ?? '2026-05-01',
    exam: overrides.exam ?? 'TYT',
    nets: overrides.nets ?? null,
    note: overrides.note ?? '',
  };
}

describe('YKS Score & Rank Band Model (yksScoreModel)', () => {
  it('computes OBP contribution for normal (×0.6) vs kırık OBP (×0.3) and clamps <50 → 50 and >100 → 100', () => {
    expect(computeObpContribution(85, false)).toBe(51);
    expect(computeObpContribution(85, true)).toBe(25.5);
    expect(computeObpContribution(100, false)).toBe(60);
    expect(computeObpContribution(100, true)).toBe(30);
    expect(computeObpContribution(50, false)).toBe(30);
    expect(computeObpContribution(50, true)).toBe(15);

    // Clamping <50 → 50
    expect(computeObpContribution(35, false)).toBe(30);
    expect(computeObpContribution(0, true)).toBe(15);
    expect(computeObpContribution(-20, false)).toBe(30);
    expect(computeObpContribution(Number.NaN, false)).toBe(30);

    // Clamping >100 → 100
    expect(computeObpContribution(115, false)).toBe(60);
    expect(computeObpContribution(150, true)).toBe(30);
  });

  it('enforces ÖSYM 0.5 net eligibility rules across TYT, SAY, EA, SOZ, and DIL', () => {
    // Empty inputs → all tracks ineligible
    const empty = calculateYksScores({}, 85, false);
    for (const track of ['TYT', 'SAY', 'EA', 'SOZ', 'DIL'] as const) {
      expect(empty[track].eligible).toBe(false);
      expect(empty[track].hamPuan).toBe(0);
      expect(empty[track].yerlestirmePuan).toBe(0);
      expect(empty[track].ineligibleReason).toBeTruthy();
    }

    // Sosyal + Fen alone without >=0.5 in Türkçe or Temel Mat → still ineligible
    const onlySosFen = calculateYksScores(
      { tytSosyal: 18, tytFen: 15, tytTurkce: 0.25, tytMat: 0.25, aytMat: 30 },
      90,
      false,
    );
    expect(onlySosFen.TYT.eligible).toBe(false);
    expect(onlySosFen.SAY.eligible).toBe(false);
    expect(onlySosFen.EA.eligible).toBe(false);

    // 0.5 in TYT Türkçe unlocks TYT only; AYT/YDT tracks remain ineligible until their own 0.5 net
    const onlyTyt = calculateYksScores({ tytTurkce: 0.5 }, 80, false);
    expect(onlyTyt.TYT.eligible).toBe(true);
    expect(onlyTyt.SAY.eligible).toBe(false);
    expect(onlyTyt.EA.eligible).toBe(false);
    expect(onlyTyt.SOZ.eligible).toBe(false);
    expect(onlyTyt.DIL.eligible).toBe(false);

    // Adding 0.5 in each AYT/YDT test unlocks that exact track
    const unlocked = calculateYksScores(
      { tytMat: 0.5, aytFiz: 0.5, aytEdb: 0.5, ydt: 0.5 },
      80,
      false,
    );
    expect(unlocked.TYT.eligible).toBe(true);
    expect(unlocked.SAY.eligible).toBe(true);
    expect(unlocked.EA.eligible).toBe(true);
    expect(unlocked.SOZ.eligible).toBe(true);
    expect(unlocked.DIL.eligible).toBe(true);
  });

  it('respects full-score ceiling (500 Ham / 560 Yerleştirme) and clamps over-max nets safely', () => {
    const full = calculateYksScores(
      {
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
      },
      100,
      false,
    );

    expect(full.TYT.hamPuan).toBe(500);
    expect(full.TYT.yerlestirmePuan).toBe(560);
    expect(full.TYT.estimatedRankLow).toBe(1);

    expect(full.DIL.hamPuan).toBe(500);
    expect(full.DIL.yerlestirmePuan).toBe(560);

    for (const track of ['SAY', 'EA', 'SOZ'] as const) {
      expect(full[track].hamPuan).toBeGreaterThan(499.9);
      expect(full[track].hamPuan).toBeLessThanOrEqual(500);
      expect(full[track].yerlestirmePuan).toBeGreaterThan(559.9);
      expect(full[track].yerlestirmePuan).toBeLessThanOrEqual(560);
      expect(full[track].estimatedRankLow).toBe(1);
    }

    // Over-max inputs must still clamp cleanly
    const overMax = calculateYksScores(
      { tytTurkce: 999, tytMat: 999, tytSosyal: 999, tytFen: 999, aytMat: 999, ydt: 999 },
      120,
      false,
    );
    expect(overMax.TYT.hamPuan).toBe(500);
    expect(overMax.TYT.yerlestirmePuan).toBe(560);
    expect(overMax.DIL.yerlestirmePuan).toBe(560);
    expect(clampNet('tytTurkce', -99)).toBe(-10);
    expect(clampNet('tytTurkce', 99)).toBe(40);
  });

  it('produces realistic scores and rank bands for 80 TYT + 60 AYT SAY and reflects Kırık OBP accurately', () => {
    const inputs = {
      tytTurkce: 32,
      tytSosyal: 14,
      tytMat: 24,
      tytFen: 10,
      aytMat: 30,
      aytFiz: 10,
      aytKim: 10,
      aytBio: 10,
    };

    const normal = calculateYksScores(inputs, 90, false);
    const kirik = calculateYksScores(inputs, 90, true);

    expect(normal.TYT.hamPuan).toBeCloseTo(366.4, 2);
    expect(normal.TYT.obpKatki).toBe(54);
    expect(normal.TYT.yerlestirmePuan).toBeCloseTo(420.4, 2);
    expect(normal.TYT.estimatedRankLow).toBeGreaterThan(60_000);
    expect(normal.TYT.estimatedRankHigh).toBeLessThan(140_000);

    expect(normal.SAY.hamPuan).toBeCloseTo(386.66, 2);
    expect(normal.SAY.yerlestirmePuan).toBeCloseTo(440.66, 2);
    expect(normal.SAY.estimatedRankLow).toBeGreaterThan(35_000);
    expect(normal.SAY.estimatedRankHigh).toBeLessThan(65_000);
    expect(normal.SAY.estimatedRankLow).toBeLessThan(normal.SAY.estimatedRankMid);
    expect(normal.SAY.estimatedRankMid).toBeLessThan(normal.SAY.estimatedRankHigh);

    // Kırık OBP halves 54 -> 27, dropping Yerleştirme by 27 points and worsening rank
    expect(kirik.SAY.obpKatki).toBe(27);
    expect(kirik.SAY.yerlestirmePuan).toBeCloseTo(normal.SAY.yerlestirmePuan - 27, 3);
    expect(kirik.SAY.estimatedRankMid).toBeGreaterThan(normal.SAY.estimatedRankMid);
  });

  it('exposes strictly descending RANK_ANCHORS, monotonic estimateRankBand, and verified YKS_COEFFICIENTS', () => {
    expect(YKS_MAX_QUESTIONS.tytTurkce).toBe(40);
    expect(YKS_MAX_QUESTIONS.ydt).toBe(80);
    expect(YKS_COEFFICIENTS.SAY.aytMat).toBe(3.0);

    for (const track of ['TYT', 'SAY', 'EA', 'SOZ', 'DIL'] as const) {
      const anchors = RANK_ANCHORS[track];
      for (let i = 0; i < anchors.length - 1; i++) {
        expect(anchors[i][0]).toBeGreaterThan(anchors[i + 1][0]);
        expect(anchors[i][1]).toBeLessThan(anchors[i + 1][1]);
      }
      const highScoreBand = estimateRankBand(track, 510);
      const lowScoreBand = estimateRankBand(track, 340);
      expect(highScoreBand.mid).toBeLessThan(lowScoreBand.mid);
    }
  });

  it('maps latest non-deleted TYT, AYT, and YDT Deneme.nets cleanly via netsFromDenemeler', () => {
    const denemeler: Deneme[] = [
      makeDeneme({
        id: 'old-tyt',
        exam: 'TYT',
        date: '2026-04-01',
        name: 'Eski TYT',
        nets: {
          'tyt-turkce': { d: 20, y: 8, b: 12 },
          'tyt-mat': { d: 10, y: 4, b: 16 },
        },
      }),
      makeDeneme({
        id: 'deleted-tyt',
        exam: 'TYT',
        date: '2026-05-20',
        deletedAt: 1_730_000_999_999,
        name: 'Silinmiş TYT',
        nets: { 'tyt-turkce': { d: 40, y: 0, b: 0 } },
      }),
      makeDeneme({
        id: 'latest-tyt',
        exam: 'TYT',
        date: '2026-05-10',
        name: 'Orijinal TYT Deneme 1',
        nets: {
          'tyt-turkce': { d: 34, y: 4, b: 2 }, // 33
          'tyt-mat': { d: 26, y: 3, b: 1 }, // 25.25
          'tyt-geo': { d: 8, y: 1, b: 1 }, // 7.75 -> tytMat = 33
          'tyt-fiz': { d: 6, y: 1, b: 0 }, // 5.75
          'tyt-kim': { d: 6, y: 1, b: 0 }, // 5.75
          'tyt-bio': { d: 5, y: 1, b: 0 }, // 4.75 -> tytFen = 16.25
          'tyt-tar': { d: 4, y: 1, b: 0 }, // 3.75
          'tyt-cog': { d: 4, y: 1, b: 0 }, // 3.75
          'tyt-fel': { d: 4, y: 0, b: 1 }, // 4
          'tyt-din': { d: 4, y: 1, b: 0 }, // 3.75 -> tytSosyal = 15.25
        },
      }),
      makeDeneme({
        id: 'latest-ayt',
        exam: 'AYT',
        date: '2026-05-08',
        name: '3D AYT Deneme 2',
        nets: {
          'ayt-mat': { d: 23, y: 5, b: 2 }, // 21.75
          'ayt-geo': { d: 7, y: 1, b: 2 }, // 6.75 -> aytMat = 28.5
          'ayt-fiz': { d: 10, y: 3, b: 1 }, // 9.25
          'ayt-kim': { d: 10, y: 2, b: 1 }, // 9.5
          'ayt-bio': { d: 11, y: 2, b: 0 }, // 10.5
        },
      }),
      makeDeneme({
        id: 'latest-ydt',
        exam: 'YDT',
        date: '2026-05-05',
        name: 'YDS Deneme 1',
        nets: {
          'ydt-ing': { d: 68, y: 8, b: 4 }, // 66
        },
      }),
    ];

    const picked = pickLatestDenemelerByExam(denemeler);
    expect(picked.TYT?.id).toBe('latest-tyt');
    expect(picked.AYT?.id).toBe('latest-ayt');
    expect(picked.YDT?.id).toBe('latest-ydt');

    const mapped = netsFromDenemeler(denemeler);
    expect(mapped).toEqual({
      tytTurkce: 33,
      tytSosyal: 15.25,
      tytMat: 33,
      tytFen: 16.25,
      aytMat: 28.5,
      aytFiz: 9.25,
      aytKim: 9.5,
      aytBio: 10.5,
      ydt: 66,
    });

    expect(netsFromDenemeler([])).toEqual({});
  });
});

describe('YKS Exam Checklist Persistence (examChecklist)', () => {
  beforeEach(async () => {
    await db.kv.clear();
  });

  it('contains all 9 verified items across all 3 phases with unique IDs and critical flags', () => {
    expect(EXAM_CHECKLIST_PHASES.map((p) => p.id)).toEqual([
      'son_hafta',
      'bir_gun_once',
      'sinav_sabahi',
    ]);
    expect(YKS_EXAM_CHECKLIST).toHaveLength(9);
    const ids = new Set(YKS_EXAM_CHECKLIST.map((i) => i.id));
    expect(ids.size).toBe(9);
    expect(YKS_EXAM_CHECKLIST.filter((i) => i.critical)).toHaveLength(4);
  });

  it('persists checked items in db.kv under yksExamChecklist and supports toggle & reset', async () => {
    expect(await loadChecklistState()).toEqual({});

    let state = toggleChecklistItem({}, 'chk-giris-belgesi');
    state = toggleChecklistItem(state, 'chk-kapi-10');
    // Unknown ID is ignored cleanly
    state = toggleChecklistItem(state, 'chk-nonexistent');

    await saveChecklistState({ ...state, 'unknown-key': true, 'chk-uyku': false });

    const rawKv = await db.kv.get(CHECKLIST_KV_KEY);
    expect(rawKv?.value).toEqual({
      'chk-giris-belgesi': true,
      'chk-kapi-10': true,
    });

    const reloaded = await loadChecklistState();
    expect(reloaded).toEqual({
      'chk-giris-belgesi': true,
      'chk-kapi-10': true,
    });

    const prog = computeChecklistProgress(reloaded);
    expect(prog).toEqual({
      done: 2,
      total: 9,
      percent: 22,
      criticalDone: 2,
      criticalTotal: 4,
    });

    // Toggling an already-checked item unchecks it
    const unchecked = toggleChecklistItem(reloaded, 'chk-kapi-10');
    await saveChecklistState(unchecked);
    expect(await loadChecklistState()).toEqual({ 'chk-giris-belgesi': true });

    // Reset clears persisted state
    await resetChecklistState();
    expect(await loadChecklistState()).toEqual({});
  });
});

describe('Offline Ambient Audio Engine & Timer Formatting', () => {
  const originalAudioCtx = (globalThis as Record<string, unknown>).AudioContext;
  const originalWebkitCtx = (globalThis as Record<string, unknown>).webkitAudioContext;

  afterEach(() => {
    (globalThis as Record<string, unknown>).AudioContext = originalAudioCtx;
    (globalThis as Record<string, unknown>).webkitAudioContext = originalWebkitCtx;
    vi.restoreAllMocks();
  });

  it('no-ops gracefully when AudioContext is unavailable', async () => {
    delete (globalThis as Record<string, unknown>).AudioContext;
    delete (globalThis as Record<string, unknown>).webkitAudioContext;

    expect(AMBIENT_MODES.map((m) => m.id)).toEqual(['off', 'rain', 'library']);

    const engine = createAmbientAudioEngine();
    expect(engine.isSupported()).toBe(false);
    expect(await engine.setMode('rain')).toBe(false);
    expect(engine.getMode()).toBe('off');
    expect(() => engine.setVolume(0.7)).not.toThrow();
    expect(() => engine.playCompletionChime()).not.toThrow();
    expect(() => engine.stop()).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it('synthesizes rain & library noise buffers and ramps gain cleanly with WebAudio API', async () => {
    const startSpy = vi.fn();
    const stopSpy = vi.fn();
    const rampSpy = vi.fn();
    const closeSpy = vi.fn().mockResolvedValue(undefined);

    class MockAudioContext {
      sampleRate = 8000;
      currentTime = 0;
      state = 'running';
      destination = {};

      createBuffer(channels: number, length: number) {
        const buffers = Array.from({ length: channels }, () => new Float32Array(length));
        return {
          getChannelData: (ch: number) => buffers[ch],
        };
      }

      createBufferSource() {
        return {
          buffer: null as unknown,
          loop: false,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: startSpy,
          stop: stopSpy,
        };
      }

      createBiquadFilter() {
        return {
          type: 'lowpass',
          frequency: { value: 0 },
          Q: { value: 0 },
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
      }

      createGain() {
        return {
          gain: {
            value: 0.2,
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: rampSpy,
            exponentialRampToValueAtTime: vi.fn(),
            cancelScheduledValues: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
      }

      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
      }

      close = closeSpy;
    }

    (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;

    const engine = new AmbientAudioEngine();
    expect(engine.isSupported()).toBe(true);

    expect(await engine.setMode('rain')).toBe(true);
    expect(engine.getMode()).toBe('rain');
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(rampSpy).toHaveBeenCalled();

    engine.setVolume(0.6);
    expect(engine.getVolume()).toBe(0.6);

    expect(await engine.setMode('library')).toBe(true);
    expect(engine.getMode()).toBe('library');
    expect(startSpy).toHaveBeenCalledTimes(2);

    engine.playCompletionChime();
    engine.stop();
    expect(engine.getMode()).toBe('off');

    engine.dispose();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('formats countdowns cleanly as MM:SS under 1 hour and HH:MM:SS for TYT/AYT exam durations', () => {
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(-5)).toBe('00:00');
    expect(formatCountdown(25 * 60)).toBe('25:00');
    expect(formatCountdown(59 * 60 + 59)).toBe('59:59');
    expect(formatCountdown(60 * 60)).toBe('01:00:00');
    expect(formatCountdown(165 * 60)).toBe('02:45:00');
    expect(formatCountdown(180 * 60)).toBe('03:00:00');
  });
});
