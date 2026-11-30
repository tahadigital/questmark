import { extractRuleFromAiNote } from '../core/goldenRules';
import { ERROR_TYPE_LABELS, INTENT_LABELS } from '../core/taxonomy/labels';
import { SUBJECTS, subjectById } from '../core/taxonomy/subjects';
import { topicById } from '../core/taxonomy/topics';
import { formatTrDate } from '../core/time';
import type { BookConfig, Exam, Question } from '../core/types';
import { buildCoverBoxes, type LayoutBox } from './covers';
import type {
  AnswerKeyEntry,
  LayoutOptions,
  LayoutPlan,
  LayoutQuestionInput,
  PagePlan,
  QuestionPlacement,
  TocEntry,
} from './layout';
import { buildOpticFormPages } from './opticForm';
import { createStubMeasurer, toTrUpperPdf, truncateLine, wrapText, type TextMeasurer } from './text';

const POCKET_PAPER_SIZES: Record<BookConfig['paper'], { width: number; height: number }> = {
  A4: { width: 595.28, height: 841.89 },
  A5: { width: 419.53, height: 595.28 },
};

const SUBJECT_ORDER_MAP = new Map<string, number>(SUBJECTS.map((s) => [s.id, s.order]));

export interface PocketRuleSourceItem {
  question: Question;
  num?: number;
  subjectName?: string;
  subjectShort?: string;
  subjectColor?: string;
  topicName?: string | null;
  denemeName?: string | null;
  aiTakeaway?: string | null;
}

export interface PocketRuleEntry {
  questionId: string;
  num?: number;
  exam: Exam;
  subjectId: string;
  subjectName: string;
  subjectShort: string;
  subjectColor: string;
  topicName: string | null;
  ruleText: string;
  noteSnippet: string | null;
  sourceLabel: string;
  errorLabels: string[];
  tags: string[];
  intentLabel: string;
  questionNo: number | null;
  denemeOrSource: string | null;
}

/**
 * Extracts Golden Rules (personal goldenRule, AI takeaway, Socratic rule line,
 * or fallback personal note) grouped cleanly for printable appendix & pocket PDF.
 */
export function extractPocketRules(items: PocketRuleSourceItem[]): PocketRuleEntry[] {
  const entries: PocketRuleEntry[] = [];

  for (const item of items) {
    const q = item.question;
    const subj = subjectById(q.subjectId);
    const top = topicById(q.topicId);

    const personalRule = q.goldenRule?.trim() || '';
    const aiTakeaway = item.aiTakeaway?.trim() || '';
    const aiNoteRule = extractRuleFromAiNote(q.aiNote) || '';
    const fallbackNote = q.note.trim();

    let ruleText = '';
    let sourceLabel = 'Altın Kural';
    if (personalRule) {
      ruleText = personalRule;
      sourceLabel = 'Kişisel Altın Kural';
    } else if (aiTakeaway) {
      ruleText = aiTakeaway;
      sourceLabel = 'AI Rehber';
    } else if (aiNoteRule) {
      ruleText = aiNoteRule;
      sourceLabel = 'Sokratik Özet';
    } else if (fallbackNote) {
      ruleText = fallbackNote;
      sourceLabel = 'Kritik Not';
    } else {
      continue;
    }

    const noteSnippet =
      fallbackNote && fallbackNote.toLowerCase() !== ruleText.toLowerCase()
        ? fallbackNote
        : null;

    entries.push({
      questionId: q.id,
      num: item.num,
      exam: q.exam,
      subjectId: q.subjectId,
      subjectName: item.subjectName ?? subj?.name ?? q.subjectId,
      subjectShort: item.subjectShort ?? subj?.short ?? q.subjectId,
      subjectColor: item.subjectColor ?? subj?.color ?? '#2F7A6B',
      topicName: item.topicName !== undefined ? item.topicName : (top?.name ?? null),
      ruleText,
      noteSnippet,
      sourceLabel,
      errorLabels: q.errorTypes.slice(0, 3).map((et) => ERROR_TYPE_LABELS[et]),
      tags: q.tags.slice(0, 3),
      intentLabel: INTENT_LABELS[q.intent],
      questionNo: q.questionNo,
      denemeOrSource: item.denemeName ?? q.source ?? null,
    });
  }

  return entries;
}

interface SubjectRuleGroup {
  subjectId: string;
  title: string;
  color: string;
  entries: PocketRuleEntry[];
}

function groupRulesBySubject(entries: PocketRuleEntry[]): SubjectRuleGroup[] {
  const map = new Map<string, PocketRuleEntry[]>();
  for (const e of entries) {
    const list = map.get(e.subjectId) ?? [];
    list.push(e);
    map.set(e.subjectId, list);
  }

  const keys = Array.from(map.keys()).sort((a, b) => {
    const oa = SUBJECT_ORDER_MAP.get(a) ?? 999;
    const ob = SUBJECT_ORDER_MAP.get(b) ?? 999;
    return oa - ob || a.localeCompare(b, 'tr-TR');
  });

  return keys.map((key) => {
    const list = map.get(key) ?? [];
    const first = list[0];
    return {
      subjectId: key,
      title: `${first.exam} · ${first.subjectName}`,
      color: first.subjectColor,
      entries: list,
    };
  });
}

function shiftBoxListY(boxes: LayoutBox[], dy: number): LayoutBox[] {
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

function buildRuleCard(
  entry: PocketRuleEntry,
  x: number,
  w: number,
  measure: TextMeasurer,
  opts: { compact: boolean; tonerSaver?: boolean },
): { boxes: LayoutBox[]; height: number } {
  const { compact, tonerSaver } = opts;
  const boxes: LayoutBox[] = [];
  const ink = '#1E2227';
  const muted = '#5A6270';
  const amber = tonerSaver ? '#3A3E44' : '#C98A1E';
  const cardBg = tonerSaver ? '#FFFFFF' : '#FCFBF7';
  const cardBorder = tonerSaver ? '#C9C9C9' : '#E5DFCE';
  const padX = compact ? 9 : 11;
  const padY = compact ? 6 : 8;
  const innerW = w - padX * 2 - 4;

  let curY = padY;

  // Eyebrow row: [Soru N · ] Topic + source pill
  const headParts = [
    entry.num != null ? `Soru ${entry.num}` : '',
    entry.topicName ?? entry.subjectShort,
    entry.denemeOrSource
      ? `${entry.denemeOrSource}${entry.questionNo != null ? ` S.${entry.questionNo}` : ''}`
      : '',
  ].filter(Boolean);

  const metaFontSize = compact ? 7.2 : 8;
  const srcPillSize = compact ? 6.4 : 7;
  const srcPillW = Math.min(innerW * 0.42, measure(entry.sourceLabel, 'bold', srcPillSize) + 10);
  const titleMaxW = Math.max(40, innerW - srcPillW - 6);
  const headLine = truncateLine(headParts.join(' · '), titleMaxW, 'bold', metaFontSize, measure);

  boxes.push({
    kind: 'text',
    x: x + padX + 3,
    y: curY,
    w: titleMaxW,
    h: 11,
    lines: [headLine],
    font: 'bold',
    size: metaFontSize,
    lineHeight: metaFontSize * 1.3,
    color: tonerSaver ? ink : entry.subjectColor,
  });

  boxes.push({
    kind: 'chip',
    x: x + w - padX - srcPillW,
    y: curY - 1,
    w: srcPillW,
    h: compact ? 12 : 13.5,
    text: truncateLine(entry.sourceLabel, srcPillW - 6, 'bold', srcPillSize, measure),
    bg: tonerSaver ? '#F0F0F0' : '#F6EAD2',
    color: tonerSaver ? ink : '#8B5B0A',
    border: tonerSaver ? '#CCCCCC' : '#E4C98C',
    size: srcPillSize,
  });

  curY += compact ? 13 : 15;

  // Main Golden Rule body
  const ruleSize = compact ? 8.1 : 9.2;
  const ruleLH = ruleSize * 1.38;
  const ruleLines = wrapText(entry.ruleText, innerW, 'reg', ruleSize, measure).slice(0, compact ? 7 : 10);
  boxes.push({
    kind: 'text',
    x: x + padX + 3,
    y: curY,
    w: innerW,
    h: ruleLines.length * ruleLH,
    lines: ruleLines,
    font: 'reg',
    size: ruleSize,
    lineHeight: ruleLH,
    color: ink,
  });
  curY += ruleLines.length * ruleLH + (compact ? 3 : 4);

  // Optional distinct note snippet
  if (entry.noteSnippet) {
    const nSize = compact ? 7.2 : 8;
    const nLH = nSize * 1.35;
    const nLines = wrapText(`Not: ${entry.noteSnippet}`, innerW, 'reg', nSize, measure).slice(0, 3);
    boxes.push({
      kind: 'text',
      x: x + padX + 3,
      y: curY,
      w: innerW,
      h: nLines.length * nLH,
      lines: nLines,
      font: 'reg',
      size: nSize,
      lineHeight: nLH,
      color: muted,
    });
    curY += nLines.length * nLH + (compact ? 3 : 4);
  }

  // Error / trap pills & tags footer strip
  const pills: { text: string; trap: boolean }[] = [
    ...entry.errorLabels.map((l) => ({ text: l, trap: true })),
    ...entry.tags.map((t) => ({ text: `#${t}`, trap: false })),
  ];
  if (pills.length > 0) {
    const pSize = compact ? 6.4 : 7;
    const pH = compact ? 12 : 13.5;
    let px = x + padX + 3;
    let py = curY + 1;
    let linesUsed = 1;
    for (const pill of pills.slice(0, compact ? 4 : 6)) {
      const pw = Math.min(innerW, measure(pill.text, 'bold', pSize) + 10);
      if (px + pw > x + w - padX && px > x + padX + 3) {
        if (linesUsed >= 2) break;
        px = x + padX + 3;
        py += pH + 3;
        linesUsed += 1;
      }
      boxes.push({
        kind: 'chip',
        x: px,
        y: py,
        w: pw,
        h: pH,
        text: pill.text,
        bg: pill.trap ? (tonerSaver ? '#F0F0F0' : '#FBECE9') : '#EFEDE7',
        color: pill.trap ? (tonerSaver ? ink : '#9C372B') : '#4E5561',
        border: pill.trap ? (tonerSaver ? '#CCCCCC' : '#EAC5BE') : '#DCD8CE',
        size: pSize,
      });
      px += pw + 4;
    }
    curY = py + pH + 2;
  }

  const cardH = curY + padY;

  // Prepend card container & amber accent left bar so they render underneath text
  const containerBoxes: LayoutBox[] = [
    {
      kind: 'rect',
      x,
      y: 0,
      w,
      h: cardH,
      fill: cardBg,
      stroke: cardBorder,
      strokeWidth: 0.65,
    },
    {
      kind: 'rect',
      x,
      y: 0,
      w: 3.2,
      h: cardH,
      fill: amber,
    },
    ...boxes,
  ];

  return { boxes: containerBoxes, height: cardH + (compact ? 6 : 8) };
}

/**
 * Builds the "ALTIN KURALLAR & KRİTİK NOTLAR EKİ" appendix pages appended to
 * standard books when `config.includeGoldenRulesAppendix === true`.
 */
export function buildGoldenRulesAppendixPages(
  items: PocketRuleSourceItem[],
  config: BookConfig,
  startPageNo: number,
  measure: TextMeasurer,
  options: LayoutOptions = {},
): PagePlan[] {
  const paper = POCKET_PAPER_SIZES[config.paper];
  const isA5 = config.paper === 'A5';
  const marginX = isA5 ? 28 : 42;
  const marginTop = config.header ? (isA5 ? 40 : 52) : isA5 ? 28 : 38;
  const marginBottom = config.pageNumbers ? (isA5 ? 36 : 42) : isA5 ? 26 : 34;
  const contentW = paper.width - marginX * 2;
  const contentBottom = paper.height - marginBottom;

  const accent = options.tonerSaver ? '#2A2E34' : '#C98A1E';
  const bookTitle = config.title.trim() || 'Questmark Soru Kitabı';
  const entries = extractPocketRules(items);
  const groups = groupRulesBySubject(entries);

  const pages: PagePlan[] = [];
  let nextPageNo = startPageNo;
  let currentPage: PagePlan | null = null;
  let curY = marginTop;

  const openPage = (): PagePlan => {
    const page: PagePlan = {
      pageNo: nextPageNo++,
      kind: 'golden_rules',
      width: paper.width,
      height: paper.height,
      headerLeft: config.header ? bookTitle : undefined,
      headerRight: config.header ? 'Altın Kurallar Eki' : undefined,
      showPageNumber: config.pageNumbers,
      boxes: [],
    };
    pages.push(page);
    currentPage = page;
    curY = marginTop;
    return page;
  };

  const first = openPage();
  first.boxes.push(
    {
      kind: 'text',
      x: marginX,
      y: curY,
      w: contentW,
      h: 22,
      lines: ['ALTIN KURALLAR & KRİTİK NOTLAR EKİ'],
      font: 'bold',
      size: isA5 ? 13 : 15,
      lineHeight: 18,
      color: accent,
    },
    {
      kind: 'text',
      x: marginX,
      y: curY + 20,
      w: contentW,
      h: 13,
      lines: [
        entries.length > 0
          ? `${entries.length} kritik kural ve çıkarım · ${groups.length} ders — sınav öncesi son kontrol`
          : 'Bu kitapçıkta kayıtlı altın kural bulunamadı — kendi çıkarımlarını aşağıya not alabilirsin.',
      ],
      font: 'reg',
      size: isA5 ? 8 : 9,
      lineHeight: 12,
      color: '#5A6270',
    },
    {
      kind: 'line',
      x1: marginX,
      y1: curY + 36,
      x2: marginX + contentW,
      y2: curY + 36,
      stroke: accent,
      strokeWidth: 1.5,
    },
  );
  curY += 46;

  if (groups.length === 0) {
    // Provide clean lined write-in space for personal golden rules
    const boxH = Math.max(120, contentBottom - curY - 12);
    first.boxes.push({
      kind: 'solution_area',
      x: marginX,
      y: curY,
      w: contentW,
      h: boxH,
      guide: 'lines',
      label: 'Kendi Altın Kuralların & Sınav Öncesi Notların',
    });
    return pages;
  }

  for (const group of groups) {
    const headerH = 24;
    if (curY + headerH + 64 > contentBottom && curY > marginTop + 50) {
      openPage();
    }

    currentPage!.boxes.push(
      {
        kind: 'rect',
        x: marginX,
        y: curY,
        w: contentW,
        h: 20,
        fill: options.tonerSaver ? '#F2F2F2' : '#EFEDE7',
        stroke: '#DEDAD0',
        strokeWidth: 0.6,
      },
      {
        kind: 'rect',
        x: marginX,
        y: curY,
        w: 4,
        h: 20,
        fill: options.tonerSaver ? '#2A2E34' : group.color,
      },
      {
        kind: 'text',
        x: marginX + 10,
        y: curY + 4.5,
        w: contentW - 64,
        h: 12,
        lines: [truncateLine(group.title, contentW - 64, 'bold', 9.2, measure)],
        font: 'bold',
        size: 9.2,
        lineHeight: 12,
        color: '#1E2227',
      },
      {
        kind: 'text',
        x: marginX + contentW - 56,
        y: curY + 5,
        w: 48,
        h: 11,
        lines: [`${group.entries.length} kural`],
        font: 'reg',
        size: 8,
        lineHeight: 10,
        color: '#5A6270',
        align: 'right',
      },
    );
    curY += headerH + 4;

    for (const entry of group.entries) {
      const card = buildRuleCard(entry, marginX, contentW, measure, {
        compact: isA5,
        tonerSaver: options.tonerSaver,
      });
      if (curY + card.height > contentBottom && curY > marginTop + 20) {
        openPage();
      }
      currentPage!.boxes.push(...shiftBoxListY(card.boxes, curY));
      curY += card.height;
    }

    curY += 6;
  }

  return pages;
}

/**
 * Builds an ultra-compact 2-column "Son 48 Saat Cep Özet PDF" layout (`presetKind: 'pocket_rules'`)
 * packing Golden Rules, trap/error tags, and concise key notes with zero wasted whitespace.
 */
export function buildPocketRulesLayout(
  rawItems: LayoutQuestionInput[],
  config: BookConfig,
  options: LayoutOptions = {},
): LayoutPlan {
  const measure = options.measure ?? createStubMeasurer();
  const generatedAt = options.generatedAt ?? Date.now();
  const paper = POCKET_PAPER_SIZES[config.paper];
  const isA5 = config.paper === 'A5';

  const marginX = isA5 ? 20 : 30;
  const marginTop = config.header ? (isA5 ? 34 : 44) : isA5 ? 20 : 28;
  const marginBottom = config.pageNumbers ? (isA5 ? 28 : 34) : isA5 ? 18 : 24;
  const contentW = paper.width - marginX * 2;
  const contentTop = marginTop;
  const contentBottom = paper.height - marginBottom;

  const gutter = isA5 ? 10 : 14;
  const colW = (contentW - gutter) / 2;
  const colXs: [number, number] = [marginX, marginX + colW + gutter];

  const accent = options.tonerSaver ? '#2A2E34' : config.accent || '#C98A1E';
  const primary = options.tonerSaver ? '#2A2E34' : '#2F7A6B';
  const bookTitle = config.title.trim() || 'Son 48 Saat Cep Özet';
  const subtitle = config.subtitle.trim() || 'Altın Kurallar, Tuzaklar ve Kritik Çıkarımlar';

  const entries = extractPocketRules(
    rawItems.map((it, idx) => ({
      question: it.question,
      num: idx + 1,
      subjectName: it.subjectName,
      subjectShort: it.subjectShort,
      subjectColor: it.subjectColor,
      topicName: it.topicName,
      denemeName: it.denemeName,
      aiTakeaway: it.aiTakeaway,
    })),
  );
  const groups = groupRulesBySubject(entries);

  const pages: PagePlan[] = [];
  const toc: TocEntry[] = [];
  const placements: QuestionPlacement[] = [];
  const answerKey: AnswerKeyEntry[] = rawItems.map((it, idx) => ({
    num: idx + 1,
    questionId: it.question.id,
    answer: it.question.correctAnswer ?? '—',
    sectionTitle: subjectById(it.question.subjectId)?.name ?? it.question.subjectId,
  }));

  let nextPageNo = 1;

  // Optional full cover page if explicitly requested (recipe defaults to cover: 'none')
  if (config.cover !== 'none') {
    const subjectLabels = groups.map((g) => g.title);
    pages.push({
      pageNo: nextPageNo++,
      kind: 'cover',
      width: paper.width,
      height: paper.height,
      showPageNumber: false,
      boxes: buildCoverBoxes({
        config,
        width: paper.width,
        height: paper.height,
        questionCount: entries.length || rawItems.length,
        subjectLabels,
        generatedAt,
        measure,
        tonerSaver: options.tonerSaver,
      }),
    });
  }

  let currentPage: PagePlan | null = null;
  let col: 0 | 1 = 0;
  let colTopY = contentTop;
  let curY = contentTop;
  let bannerPlaced = false;

  const openPocketPage = (headerRight?: string): PagePlan => {
    const page: PagePlan = {
      pageNo: nextPageNo++,
      kind: 'pocket_rules',
      width: paper.width,
      height: paper.height,
      headerLeft: config.header ? bookTitle : undefined,
      headerRight: config.header ? (headerRight || 'Son 48 Saat Cep Özet') : undefined,
      showPageNumber: config.pageNumbers,
      boxes: [],
    };
    pages.push(page);
    currentPage = page;
    col = 0;
    colTopY = contentTop;
    curY = contentTop;

    if (!bannerPlaced) {
      const bannerH = isA5 ? 46 : 54;
      const markSize = isA5 ? 20 : 24;
      page.boxes.push(
        {
          kind: 'rect',
          x: marginX,
          y: contentTop,
          w: contentW,
          h: bannerH,
          fill: options.tonerSaver ? '#F4F4F4' : '#1E2227',
          stroke: options.tonerSaver ? '#1E2227' : undefined,
          strokeWidth: options.tonerSaver ? 1 : 0,
        },
        {
          kind: 'rect',
          x: marginX,
          y: contentTop,
          w: 4.5,
          h: bannerH,
          fill: accent,
        },
        {
          kind: 'brand_mark',
          x: marginX + 12,
          y: contentTop + (bannerH - markSize) / 2,
          size: markSize,
          ringColor: options.tonerSaver ? '#1E2227' : '#F6F5F1',
          tailColor: options.tonerSaver ? '#5A6270' : '#E0A63F',
        },
        {
          kind: 'text',
          x: marginX + 12 + markSize + 10,
          y: contentTop + (isA5 ? 8 : 10),
          w: contentW - markSize - 110,
          h: 16,
          lines: [truncateLine(toTrUpperPdf(bookTitle), contentW - markSize - 110, 'bold', isA5 ? 10.5 : 12.5, measure)],
          font: 'bold',
          size: isA5 ? 10.5 : 12.5,
          lineHeight: 15,
          color: options.tonerSaver ? '#1E2227' : '#F6F5F1',
        },
        {
          kind: 'text',
          x: marginX + 12 + markSize + 10,
          y: contentTop + (isA5 ? 25 : 29),
          w: contentW - markSize - 110,
          h: 12,
          lines: [truncateLine(subtitle, contentW - markSize - 110, 'reg', isA5 ? 7.4 : 8.4, measure)],
          font: 'reg',
          size: isA5 ? 7.4 : 8.4,
          lineHeight: 11,
          color: options.tonerSaver ? '#5A6270' : '#C8CDD4',
        },
        {
          kind: 'text',
          x: marginX + contentW - 96,
          y: contentTop + (isA5 ? 10 : 12),
          w: 86,
          h: 26,
          lines: [
            `${entries.length} Altın Kural`,
            formatTrDate(generatedAt, 'short'),
          ],
          font: 'bold',
          size: isA5 ? 7.5 : 8.2,
          lineHeight: isA5 ? 11 : 12.5,
          color: options.tonerSaver ? '#1E2227' : '#E0A63F',
          align: 'right',
        },
      );
      colTopY = contentTop + bannerH + 10;
      curY = colTopY;
      bannerPlaced = true;
    }

    page.columnDividerX = marginX + colW + gutter / 2;
    page.columnDividerTop = colTopY;
    page.columnDividerBottom = contentBottom;

    return page;
  };

  const advanceColumnOrPage = (headerRight?: string) => {
    if (col === 0) {
      col = 1;
      curY = colTopY;
    } else {
      openPocketPage(headerRight);
    }
  };

  openPocketPage('Son 48 Saat Cep Özet');

  if (groups.length === 0) {
    currentPage!.columnDividerX = undefined;
    currentPage!.boxes.push({
      kind: 'text',
      x: marginX + 12,
      y: curY + 24,
      w: contentW - 24,
      h: 36,
      lines: [
        'Henüz Altın Kural veya not eklenmiş bir soru bulunamadı.',
        'Soru detayından Altın Kural ekleyip tekrar Son 48 Saat Cep Özet PDF üretebilirsin.',
      ],
      font: 'reg',
      size: 9.5,
      lineHeight: 15,
      color: '#5A6270',
      align: 'center',
    });
  } else {
    let seq = 0;
    for (const group of groups) {
      // Subject header ribbon inside active column (keep with first card!)
      const ribbonH = isA5 ? 17 : 19;
      const firstCardPreview = buildRuleCard(group.entries[0], colXs[col], colW, measure, {
        compact: true,
        tonerSaver: options.tonerSaver,
      });

      if (curY + ribbonH + 4 + firstCardPreview.height > contentBottom && curY > colTopY) {
        advanceColumnOrPage(group.title);
      }

      toc.push({
        title: group.title,
        subtitle: `${group.entries.length} kural`,
        pageNo: currentPage!.pageNo,
        level: 0,
      });

      const ribbonX = colXs[col];
      currentPage!.boxes.push(
        {
          kind: 'rect',
          x: ribbonX,
          y: curY,
          w: colW,
          h: ribbonH,
          fill: options.tonerSaver ? '#EFEFEF' : primary,
        },
        {
          kind: 'text',
          x: ribbonX + 7,
          y: curY + (isA5 ? 3.5 : 4.5),
          w: colW - 44,
          h: 12,
          lines: [truncateLine(toTrUpperPdf(group.title), colW - 44, 'bold', isA5 ? 7.4 : 8.2, measure)],
          font: 'bold',
          size: isA5 ? 7.4 : 8.2,
          lineHeight: 10.5,
          color: options.tonerSaver ? '#1E2227' : '#FFFFFF',
        },
        {
          kind: 'text',
          x: ribbonX + colW - 38,
          y: curY + (isA5 ? 4 : 5),
          w: 32,
          h: 11,
          lines: [`${group.entries.length}`],
          font: 'bold',
          size: isA5 ? 7.2 : 8,
          lineHeight: 10,
          color: options.tonerSaver ? '#1E2227' : '#F6EAD2',
          align: 'right',
        },
      );
      curY += ribbonH + 4;

      for (const entry of group.entries) {
        seq += 1;
        let card = buildRuleCard(entry, colXs[col], colW, measure, {
          compact: true,
          tonerSaver: options.tonerSaver,
        });

        if (curY + card.height > contentBottom && curY > colTopY) {
          advanceColumnOrPage(group.title);
          card = buildRuleCard(entry, colXs[col], colW, measure, {
            compact: true,
            tonerSaver: options.tonerSaver,
          });
        }

        const placedY = curY;
        currentPage!.boxes.push(...shiftBoxListY(card.boxes, placedY));
        placements.push({
          questionId: entry.questionId,
          num: entry.num ?? seq,
          pageNo: currentPage!.pageNo,
          column: col,
          y: placedY,
          h: card.height,
          sectionTitle: group.title,
        });
        curY += card.height;
      }

      curY += 4;
    }
  }

  // Optional ÖSYM Optic Form even on pocket_rules if explicitly enabled
  if (config.includeOpticForm && rawItems.length > 0) {
    const subjectLabels = groups.map((g) => g.title);
    const opticPages = buildOpticFormPages({
      config,
      width: paper.width,
      height: paper.height,
      questionCount: rawItems.length,
      subjectLabels,
      startPageNo: nextPageNo,
      generatedAt,
      measure,
      tonerSaver: options.tonerSaver,
    });
    if (opticPages.length > 0) {
      toc.push({
        title: 'ÖSYM Optik Cevap Formu',
        subtitle: `${rawItems.length} soru`,
        pageNo: opticPages[0].pageNo,
        level: 0,
      });
      pages.push(...opticPages);
      nextPageNo += opticPages.length;
    }
  }

  return {
    pages,
    toc,
    answerKey,
    placements,
    pageCount: pages.length,
    paper,
  };
}
