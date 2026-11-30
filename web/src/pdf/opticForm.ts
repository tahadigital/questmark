import { formatTrDate } from '../core/time';
import type { BookConfig } from '../core/types';
import type { LayoutBox } from './covers';
import type { PagePlan } from './layout';
import { toTrUpperPdf, truncateLine, type TextMeasurer } from './text';

export interface OpticFormBuildInput {
  config: BookConfig;
  width: number;
  height: number;
  questionCount: number;
  subjectLabels: string[];
  startPageNo: number;
  generatedAt: number;
  measure: TextMeasurer;
  tonerSaver?: boolean;
}

const CHOICES = ['A', 'B', 'C', 'D', 'E'] as const;

/**
 * Builds one or more crisp, print-ready ÖSYM A–E Optical Answer Sheet pages
 * (`includeOpticForm: true`) with 100% Noto Sans Turkish UTF-8 labels,
 * balanced 2–3 column bubble grids, and a Doğru/Yanlış/Boş/Net summary box.
 */
export function buildOpticFormPages(input: OpticFormBuildInput): PagePlan[] {
  const {
    config,
    width,
    height,
    questionCount,
    subjectLabels,
    startPageNo,
    generatedAt,
    measure,
    tonerSaver,
  } = input;

  const isA5 = width < 480;
  const accent = tonerSaver ? '#2A2E34' : config.accent || '#2F7A6B';
  const ink = '#1E2227';
  const muted = '#5A6270';
  const border = '#C9C4B8';
  const subtleBg = tonerSaver ? '#F7F7F7' : '#F6F4EE';
  const rowAlt = tonerSaver ? '#FAFAFA' : '#F9F8F4';

  const marginX = isA5 ? 24 : 38;
  const marginTop = config.header ? (isA5 ? 38 : 48) : isA5 ? 24 : 34;
  const marginBottom = config.pageNumbers ? (isA5 ? 32 : 38) : isA5 ? 22 : 28;
  const contentW = width - marginX * 2;
  const totalQuestions = Math.max(1, questionCount);

  // Determine column count and max rows per column so everything fits comfortably
  const maxCols = isA5 ? 2 : totalQuestions <= 40 ? 2 : 3;
  const maxRowsPerCol = isA5 ? 16 : maxCols === 2 ? 20 : 25;
  const capacityPerPage = maxCols * maxRowsPerCol;
  const totalPages = Math.max(1, Math.ceil(totalQuestions / capacityPerPage));

  const bookTitle = config.title.trim() || 'Questmark Soru Fasikülü';
  const authorText = config.author.trim();
  const dateStr = formatTrDate(generatedAt, 'short');
  const subjectSummary =
    subjectLabels.length > 0 ? subjectLabels.slice(0, 4).join(', ') : 'YKS Karma';

  const pages: PagePlan[] = [];

  for (let p = 0; p < totalPages; p++) {
    const startQ = p * capacityPerPage + 1;
    const endQ = Math.min(totalQuestions, (p + 1) * capacityPerPage);
    const pageCountHere = endQ - startQ + 1;
    const isLastPage = p === totalPages - 1;

    const boxes: LayoutBox[] = [];
    let curY = marginTop;

    // 1. Header frame (brand mark + title + student/exam info fields)
    const headerH = isA5 ? 86 : 102;
    boxes.push({
      kind: 'rect',
      x: marginX,
      y: curY,
      w: contentW,
      h: headerH,
      fill: subtleBg,
      stroke: ink,
      strokeWidth: 1,
    });
    boxes.push({
      kind: 'rect',
      x: marginX,
      y: curY,
      w: contentW,
      h: isA5 ? 24 : 28,
      fill: tonerSaver ? '#EFEFEF' : accent,
    });

    const markSize = isA5 ? 15 : 18;
    boxes.push({
      kind: 'brand_mark',
      x: marginX + 8,
      y: curY + ((isA5 ? 24 : 28) - markSize) / 2,
      size: markSize,
      ringColor: tonerSaver ? '#1E2227' : '#F6F5F1',
      tailColor: tonerSaver ? '#5A6270' : '#E0A63F',
    });

    const headerTitle =
      totalPages > 1
        ? `ÖSYM TİPİ OPTİK CEVAP FORMU (${p + 1}/${totalPages})`
        : 'ÖSYM TİPİ OPTİK CEVAP FORMU';

    boxes.push({
      kind: 'text',
      x: marginX + 8 + markSize + 8,
      y: curY + (isA5 ? 6 : 7),
      w: contentW - 24 - markSize,
      h: 16,
      lines: [headerTitle],
      font: 'bold',
      size: isA5 ? 9.5 : 11,
      lineHeight: 14,
      color: tonerSaver ? ink : '#FFFFFF',
    });

    // Metadata fields inside header (2 rows × 2 columns)
    const fieldTop = curY + (isA5 ? 28 : 34);
    const fieldColW = (contentW - 20) / 2;
    const fieldRowH = isA5 ? 18 : 22;
    const fSize = isA5 ? 7.4 : 8.4;

    const metaFields: { col: 0 | 1; row: 0 | 1; label: string; value: string }[] = [
      { col: 0, row: 0, label: 'AD SOYAD:', value: authorText },
      { col: 1, row: 0, label: 'TARİH:', value: dateStr },
      { col: 0, row: 1, label: 'KİTAP:', value: truncateLine(bookTitle, fieldColW - 44, 'reg', fSize, measure) },
      {
        col: 1,
        row: 1,
        label: 'DERS / SORU:',
        value: truncateLine(`${subjectSummary} (${totalQuestions} soru)`, fieldColW - 64, 'reg', fSize, measure),
      },
    ];

    for (const mf of metaFields) {
      const fx = marginX + 10 + mf.col * (fieldColW + 6);
      const fy = fieldTop + mf.row * fieldRowH;
      const lw = measure(mf.label, 'bold', fSize) + 4;
      boxes.push({
        kind: 'text',
        x: fx,
        y: fy + 2,
        w: lw + 4,
        h: 12,
        lines: [mf.label],
        font: 'bold',
        size: fSize,
        lineHeight: 11,
        color: muted,
      });
      if (mf.value) {
        boxes.push({
          kind: 'text',
          x: fx + lw,
          y: fy + 2,
          w: Math.max(20, fieldColW - lw - 4),
          h: 12,
          lines: [mf.value],
          font: 'reg',
          size: fSize,
          lineHeight: 11,
          color: ink,
        });
      }
      boxes.push({
        kind: 'line',
        x1: fx + lw,
        y1: fy + (isA5 ? 13 : 15),
        x2: fx + fieldColW - 4,
        y2: fy + (isA5 ? 13 : 15),
        stroke: border,
        strokeWidth: 0.6,
        dash: mf.value ? undefined : [1.5, 2],
      });
    }

    // Marking instruction footer inside header
    const instY = curY + headerH - (isA5 ? 14 : 17);
    boxes.push({
      kind: 'text',
      x: marginX + 10,
      y: instY,
      w: contentW - 20,
      h: 12,
      lines: [
        'İşaretleme: İlgili şıkkın dairesini taşmadan doldurunuz. ÖSYM kuralı: 4 Yanlış 1 Doğruyu götürür.',
      ],
      font: 'reg',
      size: isA5 ? 6.6 : 7.5,
      lineHeight: 10,
      color: muted,
    });

    curY += headerH + (isA5 ? 10 : 14);

    // 2. Bubble Grid (2 or 3 balanced columns)
    const summaryH = isLastPage ? (isA5 ? 64 : 78) : 0;
    const summaryGap = isLastPage ? (isA5 ? 10 : 14) : 0;
    const availGridH = height - marginBottom - curY - summaryH - summaryGap;

    const colCount = pageCountHere <= 10 ? Math.min(2, maxCols) : maxCols;
    const rowsPerCol = Math.ceil(pageCountHere / colCount);
    const colGap = isA5 ? 10 : 14;
    const colW = (contentW - colGap * (colCount - 1)) / colCount;
    const colHeaderH = isA5 ? 18 : 21;
    const rowH = Math.min(
      isA5 ? 18 : 22,
      Math.max(isA5 ? 14.5 : 16.5, (availGridH - colHeaderH - 4) / Math.max(1, rowsPerCol)),
    );
    const bubbleR = Math.min(isA5 ? 4.6 : 5.8, rowH * 0.34);
    const letterSize = isA5 ? 5.6 : 6.6;

    const numColW = isA5 ? 24 : 30;
    const bubblesAreaW = colW - numColW - 8;
    const bubbleStep = bubblesAreaW / 5;

    for (let c = 0; c < colCount; c++) {
      const colStartIdx = c * rowsPerCol;
      if (colStartIdx >= pageCountHere) break;
      const colEndIdx = Math.min(pageCountHere, (c + 1) * rowsPerCol);
      const colRows = colEndIdx - colStartIdx;
      const cx = marginX + c * (colW + colGap);
      const colBoxH = colHeaderH + colRows * rowH;

      // Column outer frame
      boxes.push({
        kind: 'rect',
        x: cx,
        y: curY,
        w: colW,
        h: colBoxH,
        fill: '#FFFFFF',
        stroke: ink,
        strokeWidth: 0.85,
      });

      // Column header bar
      boxes.push({
        kind: 'rect',
        x: cx,
        y: curY,
        w: colW,
        h: colHeaderH,
        fill: subtleBg,
        stroke: border,
        strokeWidth: 0.6,
      });

      boxes.push({
        kind: 'text',
        x: cx + 4,
        y: curY + (colHeaderH - (isA5 ? 8 : 9)) / 2,
        w: numColW - 4,
        h: 11,
        lines: ['NO'],
        font: 'bold',
        size: isA5 ? 7 : 8,
        lineHeight: 10,
        color: muted,
        align: 'center',
      });

      for (let b = 0; b < CHOICES.length; b++) {
        const bx = cx + numColW + 4 + b * bubbleStep;
        boxes.push({
          kind: 'text',
          x: bx,
          y: curY + (colHeaderH - (isA5 ? 8 : 9)) / 2,
          w: bubbleStep,
          h: 11,
          lines: [CHOICES[b]],
          font: 'bold',
          size: isA5 ? 7.2 : 8.2,
          lineHeight: 10,
          color: accent,
          align: 'center',
        });
      }

      // Vertical separator between question no and bubbles
      boxes.push({
        kind: 'line',
        x1: cx + numColW + 2,
        y1: curY,
        x2: cx + numColW + 2,
        y2: curY + colBoxH,
        stroke: border,
        strokeWidth: 0.6,
      });

      // Numbered question rows with A-E circles
      for (let r = 0; r < colRows; r++) {
        const qNo = startQ + colStartIdx + r;
        const ry = curY + colHeaderH + r * rowH;

        if (r % 2 === 1) {
          boxes.push({
            kind: 'rect',
            x: cx + 0.5,
            y: ry,
            w: colW - 1,
            h: rowH,
            fill: rowAlt,
          });
        }

        // Subtle horizontal divider every 5 rows for visual scanning (ÖSYM standard)
        if (r > 0 && r % 5 === 0) {
          boxes.push({
            kind: 'line',
            x1: cx,
            y1: ry,
            x2: cx + colW,
            y2: ry,
            stroke: '#B5AFA2',
            strokeWidth: 0.65,
          });
        }

        // Question number
        const numFontSize = isA5 ? 7.4 : 8.4;
        boxes.push({
          kind: 'text',
          x: cx + 2,
          y: ry + (rowH - numFontSize) / 2 - 0.4,
          w: numColW - 4,
          h: 11,
          lines: [`${qNo}.`],
          font: 'bold',
          size: numFontSize,
          lineHeight: 10,
          color: ink,
          align: 'right',
        });

        // A, B, C, D, E bubbles
        const cy = ry + rowH / 2;
        for (let b = 0; b < CHOICES.length; b++) {
          const bCenterX = cx + numColW + 4 + (b + 0.5) * bubbleStep;
          boxes.push({
            kind: 'circle',
            cx: bCenterX,
            cy,
            r: bubbleR,
            fill: '#FFFFFF',
            stroke: '#3D444E',
            strokeWidth: 0.85,
          });
          boxes.push({
            kind: 'text',
            x: bCenterX - bubbleR,
            y: cy - letterSize * 0.54,
            w: bubbleR * 2,
            h: letterSize + 2,
            lines: [CHOICES[b]],
            font: 'bold',
            size: letterSize,
            lineHeight: letterSize + 1,
            color: '#5A6270',
            align: 'center',
          });
        }
      }
    }

    // 3. Bottom Doğru / Yanlış / Boş / Net Summary Box (on last optic page)
    if (isLastPage) {
      const boxY = height - marginBottom - summaryH;
      boxes.push({
        kind: 'rect',
        x: marginX,
        y: boxY,
        w: contentW,
        h: summaryH,
        fill: '#FFFFFF',
        stroke: ink,
        strokeWidth: 1,
      });

      const titleBarH = isA5 ? 18 : 21;
      boxes.push({
        kind: 'rect',
        x: marginX,
        y: boxY,
        w: contentW,
        h: titleBarH,
        fill: subtleBg,
        stroke: border,
        strokeWidth: 0.6,
      });
      boxes.push({
        kind: 'text',
        x: marginX + 10,
        y: boxY + (isA5 ? 4 : 5),
        w: contentW - 20,
        h: 12,
        lines: [toTrUpperPdf('DEĞERLENDİRME & NET HESAPLAMA TABLOSU (NET = DOĞRU − YANLIŞ / 4)')],
        font: 'bold',
        size: isA5 ? 7 : 8.2,
        lineHeight: 11,
        color: accent,
      });

      const cols: { label: string; hint: string; highlight?: boolean }[] = [
        { label: 'DOĞRU (D)', hint: 'Doğru sayısı' },
        { label: 'YANLIŞ (Y)', hint: 'Yanlış sayısı' },
        { label: 'BOŞ (B)', hint: 'Boş bırakılan' },
        { label: 'TOPLAM NET', hint: 'D − (Y / 4)', highlight: true },
      ];
      const cellW = contentW / cols.length;
      const cellTop = boxY + titleBarH;
      const cellH = summaryH - titleBarH;

      cols.forEach((colInfo, idx) => {
        const cellX = marginX + idx * cellW;
        if (colInfo.highlight && !tonerSaver) {
          boxes.push({
            kind: 'rect',
            x: cellX,
            y: cellTop,
            w: cellW,
            h: cellH,
            fill: '#EBF4F1',
          });
        }
        if (idx > 0) {
          boxes.push({
            kind: 'line',
            x1: cellX,
            y1: cellTop,
            x2: cellX,
            y2: boxY + summaryH,
            stroke: border,
            strokeWidth: 0.75,
          });
        }
        boxes.push({
          kind: 'text',
          x: cellX + 6,
          y: cellTop + (isA5 ? 5 : 7),
          w: cellW - 12,
          h: 12,
          lines: [colInfo.label],
          font: 'bold',
          size: isA5 ? 7.4 : 8.5,
          lineHeight: 10,
          color: colInfo.highlight ? accent : ink,
          align: 'center',
        });
        boxes.push({
          kind: 'text',
          x: cellX + 6,
          y: boxY + summaryH - (isA5 ? 11 : 13),
          w: cellW - 12,
          h: 10,
          lines: [colInfo.hint],
          font: 'reg',
          size: isA5 ? 6.2 : 7,
          lineHeight: 9,
          color: muted,
          align: 'center',
        });
      });
    }

    pages.push({
      pageNo: startPageNo + p,
      kind: 'optic_form',
      width,
      height,
      headerLeft: config.header ? bookTitle : undefined,
      headerRight: config.header ? 'ÖSYM Optik Cevap Formu' : undefined,
      showPageNumber: config.pageNumbers,
      boxes,
    });
  }

  return pages;
}
