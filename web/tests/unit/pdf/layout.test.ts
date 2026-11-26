import { describe, expect, it } from 'vitest';
import type { BookConfig, Question } from '../../../src/core/types';
import {
  createStubMeasurer,
  DEFAULT_BOOK_CONFIG,
  planBookLayout,
  toTrUpperPdf,
  wrapText,
  type LayoutQuestionInput,
} from '../../../src/pdf';

const FIXED_TIME = new Date('2026-11-26T10:00:00Z').getTime();

function makeInput(idx: number, overrides: Partial<Question> = {}): LayoutQuestionInput {
  const q: Question = {
    id: `q-${idx}`,
    createdAt: FIXED_TIME - idx * 3600_000,
    updatedAt: FIXED_TIME,
    deletedAt: null,
    exam: idx % 2 === 0 ? 'TYT' : 'AYT',
    subjectId: idx % 2 === 0 ? 'tyt-mat' : 'ayt-fiz',
    topicId: idx % 2 === 0 ? 'tyt-mat-sayi-kesir-problemleri' : 'ayt-fiz-newton-yasalari',
    intent: idx % 3 === 0 ? 'kalip_tuzak' : 'yanlis',
    denemeId: null,
    questionNo: idx + 1,
    source: 'Özdebir TG-3',
    imageIds: [`img-${idx}`],
    solutionImageIds: idx % 2 === 0 ? [`sol-${idx}`] : [],
    audioNoteId: null,
    correctAnswer: (['A', 'B', 'C', 'D', 'E'] as const)[idx % 5],
    userAnswer: 'A',
    note: `Kişisel not ${idx + 1}: İşlem sırasına ve soru köküne dikkat et.`,
    aiNote: `Rehber ${idx + 1}: Denklem kurarken birimleri kontrol et.`,
    tags: ['deneme', 'tekrar'],
    errorTypes: ['kavram', 'dikkat'],
    difficulty: ((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5,
    bookmarked: 1,
    stuckCount: idx % 4,
    favorite: 0,
    archived: 0,
    srs: {
      due: FIXED_TIME,
      stability: 2,
      difficulty: 5,
      elapsedDays: 1,
      scheduledDays: 2,
      reps: 1,
      lapses: 0,
      state: 2,
      lastReview: FIXED_TIME - 86400_000,
    },
    mastery: {
      lastUnderstanding: 'kismen',
      lastOutcome: 'stuck',
      tamStreak: 0,
      lastTamAt: null,
      blindSpotDueAt: null,
      blindSpotChecks: 0,
      blindSpotCatches: 0,
      avgDurationMs: 55000,
    },
    ...overrides,
  };

  return {
    question: q,
    imageDims: [{ width: 840, height: 480 }],
    solutionDims: q.solutionImageIds.map(() => ({ width: 800, height: 360 })),
    denemeName: 'Özdebir TYT TG-3',
  };
}

describe('PDF two-pass layout engine', () => {
  it('wraps text deterministically and handles Turkish uppercase (i->İ, ı->I)', () => {
    const measure = createStubMeasurer();
    expect(toTrUpperPdf('istanbul ışık çalışma ğüşıöç')).toBe('İSTANBUL IŞIK ÇALIŞMA ĞÜŞIÖÇ');

    const wrapped = wrapText(
      'Bir depodaki suyun önce çeyreği sonra kalanın beşte ikisi kullanılıyor.',
      160,
      'reg',
      10,
      measure,
    );
    expect(wrapped.length).toBeGreaterThan(1);
    for (const line of wrapped) {
      expect(measure(line, 'reg', 10)).toBeLessThanOrEqual(162);
    }

    // Long unspaced token must be hard-broken cleanly
    const broken = wrapText('ÇOKUZUNBOŞLUKSUZTURKÇEKELİME1234567890', 80, 'bold', 10, measure);
    expect(broken.length).toBeGreaterThan(1);
  });

  it('is 100% deterministic across repeated runs', () => {
    const items = Array.from({ length: 8 }, (_, i) => makeInput(i));
    const cfg: BookConfig = {
      ...DEFAULT_BOOK_CONFIG,
      title: 'Deterministik Test Kitabı',
      cover: 'band',
      columns: 2,
      toc: true,
      answerKey: 'book_end',
      solutions: 'book_end',
    };

    const planA = planBookLayout(items, cfg, { generatedAt: FIXED_TIME });
    const planB = planBookLayout(items, cfg, { generatedAt: FIXED_TIME });
    expect(JSON.stringify(planA)).toBe(JSON.stringify(planB));
  });

  it('enforces keep-together rules and exact TOC page references for 1-col and 2-col', () => {
    const items = Array.from({ length: 10 }, (_, i) => makeInput(i));

    const plan1Col = planBookLayout(
      items,
      {
        ...DEFAULT_BOOK_CONFIG,
        title: 'Tek Sütun Kitap',
        cover: 'minimal',
        columns: 1,
        solutionSpace: 'medium',
        toc: true,
        answerKey: 'book_end',
        solutions: 'book_end',
      },
      { generatedAt: FIXED_TIME },
    );

    const plan2Col = planBookLayout(
      items,
      {
        ...DEFAULT_BOOK_CONFIG,
        title: 'ÖSYM 2 Sütun Kitap',
        cover: 'osym',
        columns: 2,
        solutionSpace: 'small',
        toc: true,
        answerKey: 'page_footer_rotated',
        solutions: 'none',
      },
      { generatedAt: FIXED_TIME },
    );

    // Every question placed exactly once and strictly inside page vertical bounds
    expect(plan1Col.placements).toHaveLength(10);
    expect(plan2Col.placements).toHaveLength(10);

    for (const plan of [plan1Col, plan2Col]) {
      const pageByNo = new Map(plan.pages.map((p) => [p.pageNo, p]));
      for (const pl of plan.placements) {
        const page = pageByNo.get(pl.pageNo);
        expect(page).toBeDefined();
        expect(pl.y).toBeGreaterThanOrEqual(0);
        expect(pl.y + pl.h).toBeLessThanOrEqual(page!.height);
      }

      // TOC page numbers must match actual pages in plan
      expect(plan.toc.length).toBeGreaterThan(0);
      for (const entry of plan.toc) {
        const target = pageByNo.get(entry.pageNo);
        expect(target).toBeDefined();
        expect(target!.pageNo).toBe(entry.pageNo);
      }
    }

    // 2-column mode must utilize both columns 0 and 1, draw divider, and use fewer pages
    const colsUsed = new Set(plan2Col.placements.map((p) => p.column));
    expect(colsUsed.has(0)).toBe(true);
    expect(colsUsed.has(1)).toBe(true);
    const qPages2 = plan2Col.pages.filter((p) => p.kind === 'questions');
    expect(qPages2.every((p) => p.columnDividerX != null)).toBe(true);
    expect(qPages2.every((p) => (p.rotatedFooterAnswers?.length ?? 0) > 0)).toBe(true);
    expect(plan2Col.pageCount).toBeLessThan(plan1Col.pageCount);
  });

  it('supports Kırtasiye Tasarruf cover:none compact banner mode without adding a cover page', () => {
    const items = Array.from({ length: 3 }, (_, i) => makeInput(i));
    const plan = planBookLayout(
      items,
      {
        ...DEFAULT_BOOK_CONFIG,
        title: 'Kırtasiye Tasarruf Fasikülü',
        cover: 'none',
        toc: false,
        answerKey: 'page_footer_rotated',
      },
      { generatedAt: FIXED_TIME },
    );

    expect(plan.pages[0].kind).toBe('questions');
    expect(plan.pages.some((p) => p.kind === 'cover')).toBe(false);
    expect(plan.pages[0].rotatedFooterAnswers?.length).toBeGreaterThan(0);
  });
});
