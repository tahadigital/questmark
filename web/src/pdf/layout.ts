import { ERROR_TYPE_LABELS, INTENT_LABELS } from '../core/taxonomy/labels';
import { SUBJECTS, subjectById } from '../core/taxonomy/subjects';
import { topicById } from '../core/taxonomy/topics';
import type { BookConfig, Intent, Question } from '../core/types';
import { buildCompactHeaderBanner, buildCoverBoxes, type LayoutBox } from './covers';
import { buildOpticFormPages } from './opticForm';
import { buildGoldenRulesAppendixPages, buildPocketRulesLayout } from './pocketRules';
import { createStubMeasurer, truncateLine, wrapText, type TextMeasurer } from './text';

export type PageKind =
  | 'cover'
  | 'toc'
  | 'section'
  | 'questions'
  | 'solutions'
  | 'answers'
  | 'golden_rules'
  | 'optic_form'
  | 'pocket_rules';

export interface TocEntry {
  title: string;
  subtitle?: string;
  pageNo: number;
  level: 0 | 1;
}

export interface AnswerKeyEntry {
  num: number;
  questionId: string;
  answer: string;
  sectionTitle: string;
}

export interface QuestionPlacement {
  questionId: string;
  num: number;
  pageNo: number;
  column: 0 | 1;
  y: number;
  h: number;
  sectionTitle: string;
}

export interface PagePlan {
  pageNo: number;
  kind: PageKind;
  width: number;
  height: number;
  headerLeft?: string;
  headerRight?: string;
  showPageNumber: boolean;
  columnDividerX?: number;
  columnDividerTop?: number;
  columnDividerBottom?: number;
  rotatedFooterAnswers?: { num: number; answer: string }[];
  boxes: LayoutBox[];
}

export interface LayoutPlan {
  pages: PagePlan[];
  toc: TocEntry[];
  answerKey: AnswerKeyEntry[];
  placements: QuestionPlacement[];
  pageCount: number;
  paper: { width: number; height: number };
}

export interface ImageDim {
  width: number;
  height: number;
}

export interface LayoutQuestionInput {
  question: Question;
  imageDims: ImageDim[];
  solutionDims: ImageDim[];
  subjectName?: string;
  subjectShort?: string;
  subjectColor?: string;
  topicName?: string | null;
  denemeName?: string | null;
  aiTakeaway?: string | null;
}

export interface LayoutOptions {
  measure?: TextMeasurer;
  generatedAt?: number;
  tonerSaver?: boolean;
  answerUnderQuestion?: boolean;
}

export const PAPER_SIZES: Record<BookConfig['paper'], { width: number; height: number }> = {
  A4: { width: 595.28, height: 841.89 },
  A5: { width: 419.53, height: 595.28 },
};

export const DEFAULT_BOOK_CONFIG: BookConfig = {
  title: 'YKS Çalışma Kitabım',
  subtitle: 'Kişisel hata ve tekrar fasikülü',
  author: '',
  cover: 'minimal',
  accent: '#2F7A6B',
  ordering: 'subject_topic',
  mode: 'calisma',
  columns: 1,
  solutionSpace: 'medium',
  solutionGuide: 'dots',
  answerKey: 'book_end',
  solutions: 'none',
  includeNotes: true,
  includeAiNotes: true,
  includeErrorTags: true,
  includeMeta: true,
  toc: true,
  pageNumbers: true,
  header: true,
  paper: 'A4',
};

const INTENT_ORDER: Record<Intent, number> = {
  yanlis: 0,
  kalip_tuzak: 1,
  guzel_cozum: 2,
  sevdim: 3,
};

const SUBJECT_ORDER_MAP = new Map<string, number>(SUBJECTS.map((s) => [s.id, s.order]));

interface EnrichedItem {
  question: Question;
  imageDims: ImageDim[];
  solutionDims: ImageDim[];
  subjectName: string;
  subjectShort: string;
  subjectColor: string;
  topicName: string | null;
  denemeName: string | null;
  aiTakeaway: string | null;
}

interface SectionGroup {
  key: string;
  title: string;
  subtitle?: string;
  items: EnrichedItem[];
}

function enrichItem(raw: LayoutQuestionInput): EnrichedItem {
  const subj = subjectById(raw.question.subjectId);
  const top = topicById(raw.question.topicId);
  return {
    question: raw.question,
    imageDims: raw.imageDims,
    solutionDims: raw.solutionDims,
    subjectName: raw.subjectName ?? subj?.name ?? raw.question.subjectId,
    subjectShort: raw.subjectShort ?? subj?.short ?? raw.question.subjectId,
    subjectColor: raw.subjectColor ?? subj?.color ?? '#2F7A6B',
    topicName: raw.topicName !== undefined ? raw.topicName : (top?.name ?? null),
    denemeName: raw.denemeName ?? null,
    aiTakeaway: raw.aiTakeaway ?? null,
  };
}

function groupQuestions(items: EnrichedItem[], ordering: BookConfig['ordering']): SectionGroup[] {
  if (items.length === 0) return [];

  if (ordering === 'manual') {
    return [{ key: 'manual', title: 'Seçilen Sorular', items: [...items] }];
  }

  if (ordering === 'subject_topic') {
    const bySubj = new Map<string, EnrichedItem[]>();
    for (const item of items) {
      const k = item.question.subjectId;
      const list = bySubj.get(k) ?? [];
      list.push(item);
      bySubj.set(k, list);
    }

    const keys = Array.from(bySubj.keys()).sort((a, b) => {
      const oa = SUBJECT_ORDER_MAP.get(a) ?? 999;
      const ob = SUBJECT_ORDER_MAP.get(b) ?? 999;
      return oa - ob || a.localeCompare(b, 'tr-TR');
    });

    return keys.map((key) => {
      const list = (bySubj.get(key) ?? []).sort((a, b) => {
        const ta = a.topicName ?? 'ZZZ';
        const tb = b.topicName ?? 'ZZZ';
        return (
          ta.localeCompare(tb, 'tr-TR') ||
          (a.question.questionNo ?? 9999) - (b.question.questionNo ?? 9999) ||
          a.question.createdAt - b.question.createdAt
        );
      });
      const first = list[0];
      return {
        key,
        title: `${first.question.exam} · ${first.subjectName}`,
        subtitle: `${list.length} soru`,
        items: list,
      };
    });
  }

  if (ordering === 'intent_difficulty') {
    const byIntent = new Map<Intent, EnrichedItem[]>();
    for (const item of items) {
      const list = byIntent.get(item.question.intent) ?? [];
      list.push(item);
      byIntent.set(item.question.intent, list);
    }

    const keys = Array.from(byIntent.keys()).sort((a, b) => INTENT_ORDER[a] - INTENT_ORDER[b]);
    return keys.map((intent) => {
      const list = (byIntent.get(intent) ?? []).sort(
        (a, b) =>
          (b.question.difficulty ?? 0) - (a.question.difficulty ?? 0) ||
          b.question.stuckCount - a.question.stuckCount ||
          b.question.createdAt - a.question.createdAt,
      );
      return {
        key: intent,
        title: INTENT_LABELS[intent],
        subtitle: `${list.length} soru`,
        items: list,
      };
    });
  }

  // ordering === 'deneme'
  const byDeneme = new Map<string, { title: string; list: EnrichedItem[] }>();
  for (const item of items) {
    const key = item.question.denemeId ?? '__general__';
    const title = item.denemeName || item.question.source || 'Genel Sorular';
    const entry = byDeneme.get(key) ?? { title, list: [] };
    entry.list.push(item);
    byDeneme.set(key, entry);
  }

  return Array.from(byDeneme.entries())
    .sort((a, b) => {
      if (a[0] === '__general__') return 1;
      if (b[0] === '__general__') return -1;
      return a[1].title.localeCompare(b[1].title, 'tr-TR');
    })
    .map(([key, val]) => {
      const sorted = val.list.sort(
        (a, b) =>
          (a.question.questionNo ?? 9999) - (b.question.questionNo ?? 9999) ||
          (SUBJECT_ORDER_MAP.get(a.question.subjectId) ?? 999) -
            (SUBJECT_ORDER_MAP.get(b.question.subjectId) ?? 999),
      );
      return {
        key,
        title: val.title,
        subtitle: `${sorted.length} soru`,
        items: sorted,
      };
    });
}

function fitImageDims(
  natural: ImageDim | undefined,
  maxW: number,
  maxH: number,
): { w: number; h: number; naturalW: number; naturalH: number } {
  const naturalW = Math.max(1, natural?.width ?? 800);
  const naturalH = Math.max(1, natural?.height ?? 480);

  // Never upscale beyond ~200 DPI equivalent (naturalPx * 72 / 200),
  // while keeping small synthetic images legible (at least min(maxW, 180pt)).
  const dpiCapW = Math.max(Math.min(maxW, 180), (naturalW * 72) / 200);
  const targetMaxW = Math.min(maxW, dpiCapW);

  const scale = Math.min(targetMaxW / naturalW, maxH / naturalH);
  return {
    w: Math.max(24, naturalW * scale),
    h: Math.max(24, naturalH * scale),
    naturalW,
    naturalH,
  };
}

function solutionSpaceRatio(space: BookConfig['solutionSpace']): number {
  switch (space) {
    case 'small':
      return 0.16;
    case 'medium':
      return 0.27;
    case 'large':
      return 0.40;
    case 'half_page':
      return 0.47;
  }
}

interface QuestionBlockBuild {
  boxes: LayoutBox[]; // relative y starting at 0
  height: number;
}

function buildQuestionBlock(
  item: EnrichedItem,
  num: number,
  colX: number,
  colW: number,
  maxBlockH: number,
  contentH: number,
  config: BookConfig,
  measure: TextMeasurer,
  options: LayoutOptions,
): QuestionBlockBuild {
  const boxes: LayoutBox[] = [];
  const isTwoCol = config.columns === 2;
  const accent = options.tonerSaver ? '#3A3E44' : config.accent || '#2F7A6B';
  const ink = '#1E2227';
  const muted = '#5C6470';
  const q = item.question;

  let curY = 0;

  // 1. Question number header + optional answer pill
  const labelSize = isTwoCol ? 9.5 : 10.5;
  const labelText = `Soru ${num}`;
  boxes.push({
    kind: 'text',
    x: colX,
    y: curY,
    w: colW * 0.65,
    h: 14,
    lines: [labelText],
    font: 'bold',
    size: labelSize,
    lineHeight: 13,
    color: accent,
  });

  const showAnswerInline =
    Boolean(q.correctAnswer) &&
    (options.answerUnderQuestion || config.mode === 'inceleme' || config.solutions === 'inline');

  if (showAnswerInline && q.correctAnswer) {
    const chipText = `Cevap: ${q.correctAnswer}`;
    const cw = measure(chipText, 'bold', 7.5) + 12;
    boxes.push({
      kind: 'chip',
      x: colX + colW - cw,
      y: curY - 1,
      w: cw,
      h: 14,
      text: chipText,
      bg: '#E8F3EE',
      color: '#215E49',
      border: '#B9DCCB',
      size: 7.5,
    });
  }
  curY += 14;

  // 2. Meta line (ders · konu · deneme · soru no)
  if (config.includeMeta) {
    const metaParts = [
      `${q.exam} ${item.subjectShort}`,
      item.topicName ?? '',
      item.denemeName ?? q.source ?? '',
      q.questionNo != null ? `S.${q.questionNo}` : '',
    ].filter(Boolean);
    const metaText = truncateLine(metaParts.join(' · '), colW, 'reg', isTwoCol ? 7.2 : 8, measure);
    if (metaText) {
      boxes.push({
        kind: 'text',
        x: colX,
        y: curY,
        w: colW,
        h: 11,
        lines: [metaText],
        font: 'reg',
        size: isTwoCol ? 7.2 : 8,
        lineHeight: 10.5,
        color: muted,
      });
      curY += 12;
    }
  }

  // Subtle top rule under question header
  boxes.push({
    kind: 'line',
    x1: colX,
    y1: curY,
    x2: colX + colW,
    y2: curY,
    stroke: '#E0DDD4',
    strokeWidth: 0.6,
  });
  curY += 6;

  // Compute remaining vertical budget for images + workspace/review extras
  const isCalisma = config.mode === 'calisma';
  const desiredWorkspaceH = isCalisma
    ? Math.max(46, Math.round(contentH * solutionSpaceRatio(config.solutionSpace)))
    : 0;

  // Pre-calculate extras height in İnceleme / inline mode
  const extraBoxes: { build: (startY: number) => { added: LayoutBox[]; h: number } }[] = [];
  let estimatedExtraH = desiredWorkspaceH > 0 ? desiredWorkspaceH + 8 : 0;

  if (!isCalisma || config.solutions === 'inline') {
    // Error tags
    if (config.includeErrorTags && q.errorTypes.length > 0) {
      estimatedExtraH += 22;
      extraBoxes.push({
        build(startY) {
          const added: LayoutBox[] = [];
          let cx = colX;
          let cy = startY;
          for (const err of q.errorTypes.slice(0, 4)) {
            const label = ERROR_TYPE_LABELS[err];
            const cw = measure(label, 'bold', 7.2) + 12;
            if (cx + cw > colX + colW && cx > colX) {
              cx = colX;
              cy += 17;
            }
            added.push({
              kind: 'chip',
              x: cx,
              y: cy,
              w: Math.min(cw, colW),
              h: 14.5,
              text: label,
              bg: '#FBECE9',
              color: '#9C372B',
              border: '#EAC5BE',
              size: 7.2,
            });
            cx += cw + 5;
          }
          return { added, h: cy - startY + 18 };
        },
      });
    }

    // Personal note
    if (config.includeNotes && q.note.trim()) {
      const noteSize = isTwoCol ? 7.8 : 8.5;
      const noteLH = noteSize * 1.38;
      const noteLines = wrapText(`Not: ${q.note.trim()}`, colW - 14, 'reg', noteSize, measure).slice(0, 8);
      const boxH = noteLines.length * noteLH + 10;
      estimatedExtraH += boxH + 6;
      extraBoxes.push({
        build(startY) {
          return {
            added: [
              {
                kind: 'rect',
                x: colX,
                y: startY,
                w: colW,
                h: boxH,
                fill: '#F7F6F2',
                stroke: '#E2DFD6',
                strokeWidth: 0.6,
              },
              {
                kind: 'text',
                x: colX + 7,
                y: startY + 5,
                w: colW - 14,
                h: noteLines.length * noteLH,
                lines: noteLines,
                font: 'reg',
                size: noteSize,
                lineHeight: noteLH,
                color: ink,
              },
            ],
            h: boxH + 6,
          };
        },
      });
    }

    // AI note / takeaway
    if (config.includeAiNotes && q.aiNote.trim()) {
      const aiSize = isTwoCol ? 7.5 : 8.2;
      const aiLH = aiSize * 1.38;
      const aiLines = wrapText(`Rehber Notu: ${q.aiNote.trim()}`, colW - 14, 'reg', aiSize, measure).slice(0, 6);
      const boxH = aiLines.length * aiLH + 10;
      estimatedExtraH += boxH + 6;
      extraBoxes.push({
        build(startY) {
          return {
            added: [
              {
                kind: 'rect',
                x: colX,
                y: startY,
                w: colW,
                h: boxH,
                fill: '#EEF5F3',
                stroke: '#C9E2DA',
                strokeWidth: 0.6,
              },
              {
                kind: 'text',
                x: colX + 7,
                y: startY + 5,
                w: colW - 14,
                h: aiLines.length * aiLH,
                lines: aiLines,
                font: 'reg',
                size: aiSize,
                lineHeight: aiLH,
                color: '#1E3A34',
              },
            ],
            h: boxH + 6,
          };
        },
      });
    }
  }

  // Inline solution images (when mode === 'inceleme' and solutions === 'inline', or calisma + solutions === 'inline')
  const includeInlineSolImages =
    config.solutions === 'inline' && q.solutionImageIds.length > 0;

  const imgCount = Math.max(1, q.imageIds.length);
  const availForAllImages = Math.max(
    80,
    maxBlockH - curY - Math.min(estimatedExtraH, maxBlockH * 0.55) - (includeInlineSolImages ? 100 : 0) - 10,
  );
  const perQuestionImgMaxH = Math.min(
    contentH * (isTwoCol ? 0.48 : 0.58),
    availForAllImages / imgCount,
  );

  // 3. Question image(s)
  if (q.imageIds.length > 0) {
    for (let i = 0; i < q.imageIds.length; i++) {
      const blobId = q.imageIds[i];
      const fitted = fitImageDims(item.imageDims[i], colW, Math.max(60, perQuestionImgMaxH));
      boxes.push({
        kind: 'image',
        blobId,
        x: colX,
        y: curY,
        w: fitted.w,
        h: fitted.h,
        naturalW: fitted.naturalW,
        naturalH: fitted.naturalH,
        border: true,
      });
      curY += fitted.h + 6;
    }
  } else {
    // Graceful placeholder if a question somehow has no image
    boxes.push({
      kind: 'rect',
      x: colX,
      y: curY,
      w: colW,
      h: 48,
      fill: '#F7F6F2',
      stroke: '#D8D4CA',
      strokeWidth: 0.6,
    });
    boxes.push({
      kind: 'text',
      x: colX + 10,
      y: curY + 18,
      w: colW - 20,
      h: 14,
      lines: ['(Soru görseli bulunamadı)'],
      font: 'reg',
      size: 8.5,
      lineHeight: 12,
      color: muted,
      align: 'center',
    });
    curY += 54;
  }

  // 4. Inline solution image(s)
  if (includeInlineSolImages) {
    const remainingForSol = Math.max(64, maxBlockH - curY - estimatedExtraH - 22);
    boxes.push({
      kind: 'text',
      x: colX,
      y: curY,
      w: colW,
      h: 11,
      lines: ['ÇÖZÜM'],
      font: 'bold',
      size: 7.5,
      lineHeight: 10,
      color: accent,
    });
    curY += 12;

    const perSolMaxH = Math.min(contentH * 0.36, remainingForSol / q.solutionImageIds.length);
    for (let i = 0; i < q.solutionImageIds.length; i++) {
      const sBlobId = q.solutionImageIds[i];
      const fitted = fitImageDims(item.solutionDims[i], colW, Math.max(54, perSolMaxH));
      boxes.push({
        kind: 'image',
        blobId: sBlobId,
        x: colX,
        y: curY,
        w: fitted.w,
        h: fitted.h,
        naturalW: fitted.naturalW,
        naturalH: fitted.naturalH,
        border: true,
      });
      curY += fitted.h + 6;
    }
  }

  // 5. Extra blocks (error tags, notes, AI notes)
  for (const extra of extraBoxes) {
    if (curY + 24 > maxBlockH) break;
    const res = extra.build(curY);
    if (curY + res.h <= maxBlockH + 4) {
      boxes.push(...res.added);
      curY += res.h;
    }
  }

  // 6. Çalışma mode blank/ruled/grid/dot solution workspace
  if (isCalisma && desiredWorkspaceH > 0) {
    const maxAllowedWS = Math.max(36, maxBlockH - curY - 4);
    const wsH = Math.min(desiredWorkspaceH, maxAllowedWS);
    boxes.push({
      kind: 'solution_area',
      x: colX,
      y: curY,
      w: colW,
      h: wsH,
      guide: config.solutionGuide,
      label: 'Çözüm Alanı',
    });
    curY += wsH + 6;
  }

  curY += 8; // breathing room after block
  return { boxes, height: Math.min(curY, maxBlockH) };
}

function shiftBoxesY(boxes: LayoutBox[], dy: number): LayoutBox[] {
  return boxes.map((b) => {
    if (b.kind === 'line') {
      return { ...b, y1: b.y1 + dy, y2: b.y2 + dy };
    }
    if (b.kind === 'circle') {
      return { ...b, cy: b.cy + dy };
    }
    return { ...b, y: b.y + dy };
  });
}

function buildAnswerGridBoxes(
  title: string,
  entries: { num: number; answer: string }[],
  x: number,
  startY: number,
  w: number,
  accent: string,
): { boxes: LayoutBox[]; height: number } {
  const boxes: LayoutBox[] = [];
  let curY = startY;

  boxes.push({
    kind: 'text',
    x,
    y: curY,
    w,
    h: 15,
    lines: [title],
    font: 'bold',
    size: 10.5,
    lineHeight: 14,
    color: accent,
  });
  curY += 18;

  const cols = 5;
  const cellW = w / cols;
  const rowH = 18;
  const rows = Math.ceil(entries.length / cols);

  for (let r = 0; r < rows; r++) {
    const ry = curY + r * rowH;
    boxes.push({
      kind: 'rect',
      x,
      y: ry,
      w,
      h: rowH,
      fill: r % 2 === 0 ? '#F7F6F2' : '#FFFFFF',
      stroke: '#E4E1D8',
      strokeWidth: 0.5,
    });
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (idx >= entries.length) break;
      const e = entries[idx];
      boxes.push({
        kind: 'text',
        x: x + c * cellW + 6,
        y: ry + 4.5,
        w: cellW - 12,
        h: 12,
        lines: [`${e.num} - ${e.answer}`],
        font: 'bold',
        size: 8.5,
        lineHeight: 11,
        color: '#1E2227',
        align: 'center',
      });
    }
  }

  return { boxes, height: curY - startY + rows * rowH + 12 };
}

interface BodyPassResult {
  pages: PagePlan[];
  toc: TocEntry[];
  answerKey: AnswerKeyEntry[];
  placements: QuestionPlacement[];
}

function layoutBodyPass(
  groups: SectionGroup[],
  config: BookConfig,
  startPageNo: number,
  totalQuestionCount: number,
  measure: TextMeasurer,
  options: LayoutOptions,
): BodyPassResult {
  const paper = PAPER_SIZES[config.paper];
  const isA5 = config.paper === 'A5';
  const marginX = isA5 ? 30 : 42;
  const marginTop = config.header ? (isA5 ? 42 : 54) : isA5 ? 30 : 42;
  const marginBottom =
    config.answerKey === 'page_footer_rotated'
      ? isA5
        ? 48
        : 56
      : config.pageNumbers
        ? isA5
          ? 38
          : 44
        : isA5
          ? 30
          : 38;

  const contentX = marginX;
  const contentW = paper.width - marginX * 2;
  const contentTop = marginTop;
  const contentBottom = paper.height - marginBottom;
  const contentH = contentBottom - contentTop;

  const isTwoCol = config.columns === 2;
  const gutter = isA5 ? 12 : 18;
  const colW = isTwoCol ? (contentW - gutter) / 2 : contentW;
  const colXs: [number, number] = [contentX, contentX + colW + gutter];

  const accent = options.tonerSaver ? '#3A3E44' : config.accent || '#2F7A6B';
  const generatedAt = options.generatedAt ?? Date.now();
  const bookTitle = config.title.trim() || 'Questmark Soru Kitabı';

  const pages: PagePlan[] = [];
  const toc: TocEntry[] = [];
  const answerKey: AnswerKeyEntry[] = [];
  const placements: QuestionPlacement[] = [];

  let nextPageNo = startPageNo;
  const state: { currentPage: PagePlan | null } = { currentPage: null };
  let col: 0 | 1 = 0;
  let colTopY = contentTop;
  let curY = contentTop;
  let bannerPlaced = config.cover !== 'none';

  const openPage = (kind: PageKind, headerRight?: string): PagePlan => {
    const page: PagePlan = {
      pageNo: nextPageNo++,
      kind,
      width: paper.width,
      height: paper.height,
      headerLeft: config.header ? bookTitle : undefined,
      headerRight: config.header ? headerRight : undefined,
      showPageNumber: config.pageNumbers,
      boxes: [],
    };
    if (kind === 'questions' && config.answerKey === 'page_footer_rotated') {
      page.rotatedFooterAnswers = [];
    }
    pages.push(page);
    state.currentPage = page;
    col = 0;
    colTopY = contentTop;
    curY = contentTop;

    // For 'none' cover ("Kırtasiye Tasarruf"), put compact banner at top of first page
    if (!bannerPlaced && kind === 'questions') {
      const banner = buildCompactHeaderBanner(
        config,
        contentX,
        contentTop,
        contentW,
        totalQuestionCount,
        generatedAt,
        measure,
      );
      page.boxes.push(...banner.boxes);
      colTopY = contentTop + banner.height + 12;
      curY = colTopY;
      bannerPlaced = true;
    }

    if (kind === 'questions' && isTwoCol) {
      page.columnDividerX = contentX + colW + gutter / 2;
      page.columnDividerTop = colTopY;
      page.columnDividerBottom = contentBottom;
    }

    return page;
  };

  let questionNum = 0;
  const numberedItems: { num: number; sectionTitle: string; item: EnrichedItem }[] = [];

  for (const group of groups) {
    // Start a fresh page for each section (or reuse current if empty/compact and room exists)
    const sectionHeaderH = 30;
    if (
      !state.currentPage ||
      state.currentPage.kind !== 'questions' ||
      (col === 1 && curY > colTopY) ||
      curY + sectionHeaderH + 140 > contentBottom
    ) {
      openPage('questions', group.title);
    } else if (col === 0 && curY > colTopY + 12) {
      // In 2-col mode, start a new full-width section on a clean row or new page
      if (isTwoCol) {
        openPage('questions', group.title);
      } else {
        curY += 10;
      }
    }

    const pageForSection = state.currentPage!;
    toc.push({
      title: group.title,
      subtitle: group.subtitle,
      pageNo: pageForSection.pageNo,
      level: 0,
    });

    // Draw full-width section banner bar
    const secY = curY;
    pageForSection.boxes.push(
      {
        kind: 'rect',
        x: contentX,
        y: secY,
        w: contentW,
        h: 24,
        fill: options.tonerSaver ? '#F4F4F4' : '#EFEDE7',
        stroke: '#DEDAD0',
        strokeWidth: 0.6,
      },
      {
        kind: 'rect',
        x: contentX,
        y: secY,
        w: 4,
        h: 24,
        fill: accent,
      },
      {
        kind: 'text',
        x: contentX + 12,
        y: secY + 6,
        w: contentW - 74,
        h: 14,
        lines: [truncateLine(group.title, contentW - 74, 'bold', 10, measure)],
        font: 'bold',
        size: 10,
        lineHeight: 13,
        color: '#1E2227',
      },
      {
        kind: 'text',
        x: contentX + contentW - 64,
        y: secY + 7,
        w: 56,
        h: 12,
        lines: [`${group.items.length} soru`],
        font: 'reg',
        size: 8.5,
        lineHeight: 11,
        color: '#5C6470',
        align: 'right',
      },
    );

    if (isTwoCol) {
      colTopY = secY + 32;
      curY = colTopY;
      col = 0;
      pageForSection.columnDividerTop = colTopY;
    } else {
      curY = secY + 32;
    }

    const sectionAnswers: { num: number; answer: string }[] = [];

    for (const item of group.items) {
      questionNum += 1;
      const ans = item.question.correctAnswer ?? '—';
      answerKey.push({
        num: questionNum,
        questionId: item.question.id,
        answer: ans,
        sectionTitle: group.title,
      });
      sectionAnswers.push({ num: questionNum, answer: ans });
      numberedItems.push({ num: questionNum, sectionTitle: group.title, item });

      // Build block at colX = 0 first? No, build for current column width, then check fit!
      const maxBlockH = Math.max(120, contentBottom - colTopY);
      const colX = colXs[col];
      let block = buildQuestionBlock(
        item,
        questionNum,
        colX,
        colW,
        maxBlockH,
        contentH,
        config,
        measure,
        options,
      );

      // Keep-together check: if block doesn't fit in current column/page, advance!
      if (curY + block.height > contentBottom && curY > colTopY) {
        if (isTwoCol && col === 0) {
          col = 1;
          curY = colTopY;
          block = buildQuestionBlock(
            item,
            questionNum,
            colXs[1],
            colW,
            Math.max(120, contentBottom - colTopY),
            contentH,
            config,
            measure,
            options,
          );
        } else {
          openPage('questions', group.title);
          block = buildQuestionBlock(
            item,
            questionNum,
            colXs[0],
            colW,
            Math.max(120, contentBottom - contentTop),
            contentH,
            config,
            measure,
            options,
          );
        }
      }

      const targetPage = state.currentPage!;
      const placedY = curY;
      targetPage.boxes.push(...shiftBoxesY(block.boxes, placedY));
      if (config.answerKey === 'page_footer_rotated' && targetPage.rotatedFooterAnswers) {
        targetPage.rotatedFooterAnswers.push({ num: questionNum, answer: ans });
      }
      placements.push({
        questionId: item.question.id,
        num: questionNum,
        pageNo: targetPage.pageNo,
        column: col,
        y: placedY,
        h: block.height,
        sectionTitle: group.title,
      });
      curY += block.height;
    }

    // Section-end answer key
    if (config.answerKey === 'section_end' && sectionAnswers.length > 0) {
      const gridEst = buildAnswerGridBoxes(
        `${group.title} — Cevap Anahtarı`,
        sectionAnswers,
        contentX,
        0,
        contentW,
        accent,
      );
      if (isTwoCol || curY + gridEst.height > contentBottom) {
        openPage('answers', `${group.title} · Cevap Anahtarı`);
        const grid = buildAnswerGridBoxes(
          `${group.title} — Cevap Anahtarı`,
          sectionAnswers,
          contentX,
          curY,
          contentW,
          accent,
        );
        state.currentPage!.boxes.push(...grid.boxes);
        curY += grid.height;
      } else {
        curY += 8;
        const grid = buildAnswerGridBoxes(
          `${group.title} — Cevap Anahtarı`,
          sectionAnswers,
          contentX,
          curY,
          contentW,
          accent,
        );
        state.currentPage!.boxes.push(...grid.boxes);
        curY += grid.height;
      }
    }
  }

  // Book-end Solutions section
  if (config.solutions === 'book_end') {
    const solvable = numberedItems.filter(
      ({ item }) =>
        item.question.solutionImageIds.length > 0 ||
        (config.includeNotes && item.question.note.trim().length > 0) ||
        (config.includeAiNotes && item.question.aiNote.trim().length > 0) ||
        item.question.correctAnswer != null,
    );

    if (solvable.length > 0) {
      const solPage = openPage('solutions', 'Çözümler');
      toc.push({
        title: 'Çözümler ve Notlar',
        subtitle: `${solvable.length} çözüm`,
        pageNo: solPage.pageNo,
        level: 0,
      });

      solPage.boxes.push(
        {
          kind: 'text',
          x: contentX,
          y: curY,
          w: contentW,
          h: 22,
          lines: ['ÇÖZÜMLER VE NOTLAR'],
          font: 'bold',
          size: 15,
          lineHeight: 20,
          color: accent,
        },
        {
          kind: 'line',
          x1: contentX,
          y1: curY + 24,
          x2: contentX + contentW,
          y2: curY + 24,
          stroke: accent,
          strokeWidth: 1.5,
        },
      );
      curY += 34;

      for (const { num, item } of solvable) {
        const q = item.question;
        const blockBoxes: LayoutBox[] = [];
        let by = 0;

        const headerStr = `Soru ${num} — Çözüm${q.correctAnswer ? ` (Doğru Cevap: ${q.correctAnswer})` : ''}`;
        blockBoxes.push({
          kind: 'text',
          x: contentX,
          y: by,
          w: contentW,
          h: 14,
          lines: [headerStr],
          font: 'bold',
          size: 10,
          lineHeight: 13,
          color: '#1E2227',
        });
        by += 16;

        for (let i = 0; i < q.solutionImageIds.length; i++) {
          const fitted = fitImageDims(item.solutionDims[i], contentW, contentH * 0.42);
          blockBoxes.push({
            kind: 'image',
            blobId: q.solutionImageIds[i],
            x: contentX,
            y: by,
            w: fitted.w,
            h: fitted.h,
            naturalW: fitted.naturalW,
            naturalH: fitted.naturalH,
            border: true,
          });
          by += fitted.h + 6;
        }

        if (config.includeNotes && q.note.trim()) {
          const lines = wrapText(`Not: ${q.note.trim()}`, contentW - 12, 'reg', 8.8, measure);
          const lh = 12.5;
          blockBoxes.push({
            kind: 'text',
            x: contentX + 6,
            y: by,
            w: contentW - 12,
            h: lines.length * lh,
            lines,
            font: 'reg',
            size: 8.8,
            lineHeight: lh,
            color: '#2B3038',
          });
          by += lines.length * lh + 5;
        }

        if (config.includeAiNotes && q.aiNote.trim()) {
          const lines = wrapText(`Rehber: ${q.aiNote.trim()}`, contentW - 12, 'reg', 8.4, measure);
          const lh = 12;
          blockBoxes.push({
            kind: 'text',
            x: contentX + 6,
            y: by,
            w: contentW - 12,
            h: lines.length * lh,
            lines,
            font: 'reg',
            size: 8.4,
            lineHeight: lh,
            color: '#234F43',
          });
          by += lines.length * lh + 5;
        }

        blockBoxes.push({
          kind: 'line',
          x1: contentX,
          y1: by + 2,
          x2: contentX + contentW,
          y2: by + 2,
          stroke: '#E4E1D8',
          strokeWidth: 0.6,
        });
        by += 12;

        if (curY + by > contentBottom && curY > contentTop) {
          openPage('solutions', 'Çözümler');
        }
        state.currentPage!.boxes.push(...shiftBoxesY(blockBoxes, curY));
        curY += by;
      }
    }
  }

  // Book-end Answer Key
  if (config.answerKey === 'book_end' && answerKey.length > 0) {
    const ansPage = openPage('answers', 'Cevap Anahtarı');
    toc.push({
      title: 'Cevap Anahtarı',
      subtitle: `${answerKey.length} soru`,
      pageNo: ansPage.pageNo,
      level: 0,
    });

    ansPage.boxes.push(
      {
        kind: 'text',
        x: contentX,
        y: curY,
        w: contentW,
        h: 22,
        lines: ['CEVAP ANAHTARI'],
        font: 'bold',
        size: 15,
        lineHeight: 20,
        color: accent,
      },
      {
        kind: 'line',
        x1: contentX,
        y1: curY + 24,
        x2: contentX + contentW,
        y2: curY + 24,
        stroke: accent,
        strokeWidth: 1.5,
      },
    );
    curY += 34;

    // Group answer key by section
    const bySec = new Map<string, { num: number; answer: string }[]>();
    for (const e of answerKey) {
      const list = bySec.get(e.sectionTitle) ?? [];
      list.push({ num: e.num, answer: e.answer });
      bySec.set(e.sectionTitle, list);
    }

    for (const [secTitle, list] of bySec.entries()) {
      const est = buildAnswerGridBoxes(secTitle, list, contentX, 0, contentW, accent);
      if (curY + est.height > contentBottom && curY > contentTop) {
        openPage('answers', 'Cevap Anahtarı');
      }
      const grid = buildAnswerGridBoxes(secTitle, list, contentX, curY, contentW, accent);
      state.currentPage!.boxes.push(...grid.boxes);
      curY += grid.height;
    }
  }

  // v2.0 Golden Rules Appendix ("ALTIN KURALLAR & KRİTİK NOTLAR EKİ")
  if (config.includeGoldenRulesAppendix && numberedItems.length > 0) {
    const appendixPages = buildGoldenRulesAppendixPages(
      numberedItems.map(({ num, item }) => ({
        question: item.question,
        num,
        subjectName: item.subjectName,
        subjectShort: item.subjectShort,
        subjectColor: item.subjectColor,
        topicName: item.topicName,
        denemeName: item.denemeName,
        aiTakeaway: item.aiTakeaway,
      })),
      config,
      nextPageNo,
      measure,
      options,
    );
    if (appendixPages.length > 0) {
      toc.push({
        title: 'Altın Kurallar & Kritik Notlar Eki',
        subtitle: `${appendixPages.length} sayfa`,
        pageNo: appendixPages[0].pageNo,
        level: 0,
      });
      pages.push(...appendixPages);
      nextPageNo += appendixPages.length;
    }
  }

  // v2.0 Printable ÖSYM A–E Optical Answer Sheet ("ÖSYM Optik Cevap Formu")
  if (config.includeOpticForm && totalQuestionCount > 0) {
    const subjectLabels = Array.from(
      new Set(numberedItems.map(({ item }) => `${item.question.exam} ${item.subjectShort}`)),
    );
    const opticPages = buildOpticFormPages({
      config,
      width: paper.width,
      height: paper.height,
      questionCount: totalQuestionCount,
      subjectLabels,
      startPageNo: nextPageNo,
      generatedAt,
      measure,
      tonerSaver: options.tonerSaver,
    });
    if (opticPages.length > 0) {
      toc.push({
        title: 'ÖSYM Optik Cevap Formu',
        subtitle: `${totalQuestionCount} soru`,
        pageNo: opticPages[0].pageNo,
        level: 0,
      });
      pages.push(...opticPages);
      nextPageNo += opticPages.length;
    }
  }

  return { pages, toc, answerKey, placements };
}

function buildTocPages(
  toc: TocEntry[],
  startPageNo: number,
  config: BookConfig,
  measure: TextMeasurer,
  tonerSaver?: boolean,
): PagePlan[] {
  const paper = PAPER_SIZES[config.paper];
  const isA5 = config.paper === 'A5';
  const marginX = isA5 ? 30 : 42;
  const marginTop = config.header ? (isA5 ? 42 : 54) : isA5 ? 30 : 42;
  const contentW = paper.width - marginX * 2;
  const accent = tonerSaver ? '#3A3E44' : config.accent || '#2F7A6B';
  const perPage = isA5 ? 20 : 28;
  const totalPages = Math.max(1, Math.ceil(toc.length / perPage));
  const pages: PagePlan[] = [];

  for (let p = 0; p < totalPages; p++) {
    const slice = toc.slice(p * perPage, (p + 1) * perPage);
    const boxes: LayoutBox[] = [];
    let curY = marginTop;

    if (p === 0) {
      boxes.push(
        {
          kind: 'text',
          x: marginX,
          y: curY,
          w: contentW,
          h: 24,
          lines: ['İÇİNDEKİLER'],
          font: 'bold',
          size: isA5 ? 15 : 18,
          lineHeight: 22,
          color: accent,
        },
        {
          kind: 'line',
          x1: marginX,
          y1: curY + 26,
          x2: marginX + contentW,
          y2: curY + 26,
          stroke: accent,
          strokeWidth: 1.5,
        },
      );
      curY += 38;
    }

    for (const entry of slice) {
      const pageLabel = String(entry.pageNo);
      const pageW = Math.max(24, measure(pageLabel, 'bold', 10) + 6);
      const titleMaxW = contentW - pageW - 20;
      const label = entry.subtitle ? `${entry.title}  (${entry.subtitle})` : entry.title;
      const truncated = truncateLine(label, titleMaxW, 'bold', 10, measure);

      boxes.push(
        {
          kind: 'text',
          x: marginX,
          y: curY,
          w: titleMaxW,
          h: 15,
          lines: [truncated],
          font: entry.level === 0 ? 'bold' : 'reg',
          size: isA5 ? 9.5 : 10,
          lineHeight: 14,
          color: '#1E2227',
        },
        {
          kind: 'line',
          x1: marginX + Math.min(titleMaxW, measure(truncated, 'bold', 10) + 8),
          y1: curY + 11,
          x2: marginX + contentW - pageW - 4,
          y2: curY + 11,
          stroke: '#CBC7BC',
          strokeWidth: 0.7,
          dash: [1.5, 3],
        },
        {
          kind: 'text',
          x: marginX + contentW - pageW,
          y: curY,
          w: pageW,
          h: 15,
          lines: [pageLabel],
          font: 'bold',
          size: isA5 ? 9.5 : 10,
          lineHeight: 14,
          color: accent,
          align: 'right',
        },
      );
      curY += 22;
    }

    pages.push({
      pageNo: startPageNo + p,
      kind: 'toc',
      width: paper.width,
      height: paper.height,
      headerLeft: config.header ? config.title.trim() || 'Questmark Soru Kitabı' : undefined,
      headerRight: config.header ? 'İçindekiler' : undefined,
      showPageNumber: config.pageNumbers,
      boxes,
    });
  }

  return pages;
}

/**
 * Pure, deterministic two-pass book layout calculator.
 * Pass 1 computes all body pages + exact TOC entries;
 * Pass 2 reconciles TOC page count so every TOC page reference matches the exact physical page number.
 */
export function planBookLayout(
  rawItems: LayoutQuestionInput[],
  config: BookConfig,
  options: LayoutOptions = {},
): LayoutPlan {
  if (config.presetKind === 'pocket_rules') {
    return buildPocketRulesLayout(rawItems, config, options);
  }

  const measure = options.measure ?? createStubMeasurer();
  const generatedAt = options.generatedAt ?? Date.now();
  const paper = PAPER_SIZES[config.paper];
  const items = rawItems.map(enrichItem);
  const groups = groupQuestions(items, config.ordering);

  const hasCoverPage = config.cover !== 'none';
  const coverPageCount = hasCoverPage ? 1 : 0;

  // Estimate TOC page count before Pass 1
  const perTocPage = config.paper === 'A5' ? 20 : 28;
  const estimatedTocEntries =
    groups.length +
    (config.solutions === 'book_end' ? 1 : 0) +
    (config.answerKey === 'book_end' ? 1 : 0) +
    (config.includeGoldenRulesAppendix ? 1 : 0) +
    (config.includeOpticForm ? 1 : 0);
  let tocPageCount = config.toc && items.length > 0 ? Math.max(1, Math.ceil(estimatedTocEntries / perTocPage)) : 0;

  // Pass 1: compute body with estimated start page
  let body = layoutBodyPass(groups, config, coverPageCount + tocPageCount + 1, items.length, measure, {
    ...options,
    generatedAt,
  });

  // Pass 2: if actual TOC entry count requires a different number of TOC pages, re-run body with exact offset
  const actualTocPageCount =
    config.toc && body.toc.length > 0 ? Math.max(1, Math.ceil(body.toc.length / perTocPage)) : 0;
  if (actualTocPageCount !== tocPageCount) {
    tocPageCount = actualTocPageCount;
    body = layoutBodyPass(groups, config, coverPageCount + tocPageCount + 1, items.length, measure, {
      ...options,
      generatedAt,
    });
  }

  const pages: PagePlan[] = [];

  if (hasCoverPage) {
    const subjectLabels = Array.from(new Set(items.map((it) => `${it.question.exam} ${it.subjectShort}`)));
    pages.push({
      pageNo: 1,
      kind: 'cover',
      width: paper.width,
      height: paper.height,
      showPageNumber: false,
      boxes: buildCoverBoxes({
        config,
        width: paper.width,
        height: paper.height,
        questionCount: items.length,
        subjectLabels,
        generatedAt,
        measure,
        tonerSaver: options.tonerSaver,
      }),
    });
  }

  if (tocPageCount > 0) {
    pages.push(...buildTocPages(body.toc, coverPageCount + 1, config, measure, options.tonerSaver));
  }

  pages.push(...body.pages);

  // If 0 questions and cover === 'none', emit 1 empty notice page so PDF is always valid
  if (pages.length === 0) {
    pages.push({
      pageNo: 1,
      kind: 'questions',
      width: paper.width,
      height: paper.height,
      showPageNumber: false,
      boxes: [
        {
          kind: 'text',
          x: 42,
          y: 120,
          w: paper.width - 84,
          h: 24,
          lines: [config.title || 'Questmark Soru Kitabı'],
          font: 'bold',
          size: 16,
          lineHeight: 22,
          color: '#1E2227',
          align: 'center',
        },
        {
          kind: 'text',
          x: 42,
          y: 152,
          w: paper.width - 84,
          h: 16,
          lines: ['Bu kitapta henüz seçili soru bulunmuyor.'],
          font: 'reg',
          size: 10.5,
          lineHeight: 15,
          color: '#5C6470',
          align: 'center',
        },
      ],
    });
  }

  return {
    pages,
    toc: body.toc,
    answerKey: body.answerKey,
    placements: body.placements,
    pageCount: pages.length,
    paper,
  };
}
