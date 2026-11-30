import type { BookConfig } from '../core/types';
import { formatTrDate } from '../core/time';
import { toTrUpperPdf, wrapText, type TextMeasurer } from './text';

export type LayoutBox =
  | {
      kind: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      strokeWidth?: number;
      dash?: number[];
    }
  | {
      kind: 'circle';
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: 'text';
      x: number;
      y: number;
      w: number;
      h: number;
      lines: string[];
      font: 'reg' | 'bold';
      size: number;
      lineHeight: number;
      color: string;
      align?: 'left' | 'center' | 'right';
    }
  | {
      kind: 'image';
      blobId: string;
      x: number;
      y: number;
      w: number;
      h: number;
      naturalW: number;
      naturalH: number;
      border?: boolean;
    }
  | {
      kind: 'solution_area';
      x: number;
      y: number;
      w: number;
      h: number;
      guide: BookConfig['solutionGuide'];
      label?: string;
    }
  | {
      kind: 'chip';
      x: number;
      y: number;
      w: number;
      h: number;
      text: string;
      bg: string;
      color: string;
      border?: string;
      size?: number;
    }
  | {
      kind: 'brand_mark';
      x: number;
      y: number;
      size: number;
      ringColor: string;
      tailColor: string;
      tileBg?: string;
      opacity?: number;
    };

export interface CoverBuildInput {
  config: BookConfig;
  width: number;
  height: number;
  questionCount: number;
  subjectLabels: string[];
  generatedAt: number;
  measure: TextMeasurer;
  tonerSaver?: boolean;
}

const MODE_LABELS: Record<BookConfig['mode'], string> = {
  calisma: 'Çalışma Fasikülü',
  inceleme: 'Çözümlü İnceleme Kitabı',
};

/**
 * Builds the full-page cover boxes for 'minimal' | 'band' | 'osym' | 'grid'.
 * When config.cover === 'none', use buildCompactHeaderBanner() instead.
 */
export function buildCoverBoxes(input: CoverBuildInput): LayoutBox[] {
  const { config, width, height, questionCount, subjectLabels, generatedAt, measure, tonerSaver } = input;
  const accent = tonerSaver ? '#3A3E44' : config.accent || '#2F7A6B';
  const ink = '#1E2227';
  const muted = '#5A6270';
  const softBorder = '#D8D4CA';
  const dateStr = formatTrDate(generatedAt, 'long');
  const titleText = config.title.trim() || 'Questmark Soru Kitabı';
  const subtitleText = config.subtitle.trim();
  const authorText = config.author.trim();
  const isSmall = width < 480; // A5
  const pad = isSmall ? 34 : 52;
  const contentW = width - pad * 2;
  const boxes: LayoutBox[] = [];

  if (config.cover === 'minimal') {
    // Subtle paper top border accent bar
    boxes.push({ kind: 'rect', x: 0, y: 0, w: width, h: 10, fill: accent });

    // Questmark geometric vector brand mark + eyebrow
    const markSize = isSmall ? 24 : 32;
    const eyebrowY = isSmall ? 50 : 78;
    boxes.push({
      kind: 'brand_mark',
      x: pad,
      y: eyebrowY,
      size: markSize,
      ringColor: tonerSaver ? ink : accent,
      tailColor: tonerSaver ? muted : '#C98A1E',
    });
    boxes.push({
      kind: 'text',
      x: pad + markSize + 10,
      y: eyebrowY + (isSmall ? 6 : 9),
      w: contentW - markSize - 10,
      h: 16,
      lines: [toTrUpperPdf(`QUESTMARK · ${MODE_LABELS[config.mode]}`)],
      font: 'bold',
      size: isSmall ? 8.5 : 10,
      lineHeight: 14,
      color: accent,
    });

    // Big title
    const titleSize = isSmall ? 24 : 34;
    const titleLH = titleSize * 1.24;
    const titleLines = wrapText(titleText, contentW, 'bold', titleSize, measure);
    const titleY = isSmall ? 88 : 132;
    boxes.push({
      kind: 'text',
      x: pad,
      y: titleY,
      w: contentW,
      h: titleLines.length * titleLH,
      lines: titleLines,
      font: 'bold',
      size: titleSize,
      lineHeight: titleLH,
      color: ink,
    });

    let curY = titleY + titleLines.length * titleLH + 16;
    // Thin accent rule
    boxes.push({
      kind: 'rect',
      x: pad,
      y: curY,
      w: Math.min(96, contentW * 0.3),
      h: 3.5,
      fill: accent,
    });
    curY += 22;

    if (subtitleText) {
      const subSize = isSmall ? 11.5 : 14;
      const subLH = subSize * 1.45;
      const subLines = wrapText(subtitleText, contentW, 'reg', subSize, measure);
      boxes.push({
        kind: 'text',
        x: pad,
        y: curY,
        w: contentW,
        h: subLines.length * subLH,
        lines: subLines,
        font: 'reg',
        size: subSize,
        lineHeight: subLH,
        color: muted,
      });
      curY += subLines.length * subLH + 20;
    }

    // Subject chips
    let cx = pad;
    let cy = curY + 8;
    for (const label of subjectLabels.slice(0, 8)) {
      const tw = measure(label, 'bold', 8.5) + 16;
      if (cx + tw > width - pad) {
        cx = pad;
        cy += 24;
      }
      boxes.push({
        kind: 'chip',
        x: cx,
        y: cy,
        w: tw,
        h: 19,
        text: label,
        bg: '#F2F0EA',
        color: ink,
        border: softBorder,
        size: 8.5,
      });
      cx += tw + 6;
    }

    // Bottom metadata block
    const footerY = height - (isSmall ? 86 : 112);
    boxes.push({
      kind: 'line',
      x1: pad,
      y1: footerY - 14,
      x2: width - pad,
      y2: footerY - 14,
      stroke: softBorder,
      strokeWidth: 1,
    });
    const metaLines = [
      `${questionCount} Soru · ${config.columns === 2 ? '2 Sütun ÖSYM Düzeni' : 'Tek Sütun Çalışma Düzeni'}`,
      authorText ? `Hazırlayan: ${authorText}` : '',
      dateStr,
    ].filter(Boolean);
    boxes.push({
      kind: 'text',
      x: pad,
      y: footerY,
      w: contentW,
      h: metaLines.length * 16,
      lines: metaLines,
      font: 'reg',
      size: isSmall ? 9.5 : 10.5,
      lineHeight: 16,
      color: muted,
    });

    return boxes;
  }

  if (config.cover === 'band') {
    // Editorial vertical + geometric accent band
    const bandW = isSmall ? 58 : 88;
    if (tonerSaver) {
      boxes.push({ kind: 'rect', x: 0, y: 0, w: bandW, h: height, fill: '#F4F4F4', stroke: accent, strokeWidth: 1 });
    } else {
      boxes.push({ kind: 'rect', x: 0, y: 0, w: bandW, h: height, fill: accent });
      boxes.push({
        kind: 'circle',
        cx: width - 30,
        cy: 90,
        r: isSmall ? 65 : 110,
        fill: accent,
        opacity: 0.1,
      });
      boxes.push({
        kind: 'circle',
        cx: width - 10,
        cy: 150,
        r: isSmall ? 40 : 68,
        fill: accent,
        opacity: 0.14,
      });
    }

    // Questmark monogram anchored cleanly inside left editorial band
    const bandMarkSize = isSmall ? 26 : 36;
    boxes.push({
      kind: 'brand_mark',
      x: (bandW - bandMarkSize) / 2,
      y: isSmall ? 34 : 52,
      size: bandMarkSize,
      ringColor: tonerSaver ? ink : '#F6F5F1',
      tailColor: tonerSaver ? muted : '#E0A63F',
    });

    const leftX = bandW + (isSmall ? 26 : 42);
    const colW = width - leftX - pad;

    boxes.push({
      kind: 'chip',
      x: leftX,
      y: isSmall ? 58 : 86,
      w: measure(MODE_LABELS[config.mode], 'bold', 9) + 18,
      h: 22,
      text: MODE_LABELS[config.mode],
      bg: tonerSaver ? '#F0F0F0' : '#EBF4F1',
      color: accent,
      border: accent,
      size: 9,
    });

    const titleSize = isSmall ? 24 : 33;
    const titleLH = titleSize * 1.22;
    const titleLines = wrapText(titleText, colW, 'bold', titleSize, measure);
    const titleY = isSmall ? 104 : 140;
    boxes.push({
      kind: 'text',
      x: leftX,
      y: titleY,
      w: colW,
      h: titleLines.length * titleLH,
      lines: titleLines,
      font: 'bold',
      size: titleSize,
      lineHeight: titleLH,
      color: ink,
    });

    let curY = titleY + titleLines.length * titleLH + 16;
    if (subtitleText) {
      const subLines = wrapText(subtitleText, colW, 'reg', isSmall ? 11 : 13.5, measure);
      const subLH = isSmall ? 16 : 20;
      boxes.push({
        kind: 'text',
        x: leftX,
        y: curY,
        w: colW,
        h: subLines.length * subLH,
        lines: subLines,
        font: 'reg',
        size: isSmall ? 11 : 13.5,
        lineHeight: subLH,
        color: muted,
      });
      curY += subLines.length * subLH + 20;
    }

    // Subject chips
    let cx = leftX;
    let cy = curY + 6;
    for (const label of subjectLabels.slice(0, 8)) {
      const tw = measure(label, 'bold', 8.5) + 16;
      if (cx + tw > width - pad) {
        cx = leftX;
        cy += 24;
      }
      boxes.push({
        kind: 'chip',
        x: cx,
        y: cy,
        w: tw,
        h: 19,
        text: label,
        bg: '#FFFFFF',
        color: ink,
        border: softBorder,
        size: 8.5,
      });
      cx += tw + 6;
    }

    // Bottom info card
    const cardH = isSmall ? 72 : 86;
    const cardY = height - pad - cardH;
    boxes.push({
      kind: 'rect',
      x: leftX,
      y: cardY,
      w: colW,
      h: cardH,
      fill: '#F7F6F2',
      stroke: softBorder,
      strokeWidth: 1,
    });
    const infoLines = [
      `${questionCount} Soru · ${subjectLabels.length || 1} Ders`,
      authorText ? `Öğrenci / Hazırlayan: ${authorText}` : 'Kişisel Çalışma Kitabı',
      `Oluşturulma: ${dateStr}`,
    ];
    boxes.push({
      kind: 'text',
      x: leftX + 14,
      y: cardY + 14,
      w: colW - 28,
      h: cardH - 24,
      lines: infoLines,
      font: 'reg',
      size: isSmall ? 9 : 10,
      lineHeight: isSmall ? 16 : 19,
      color: ink,
    });

    return boxes;
  }

  if (config.cover === 'osym') {
    // Classic ÖSYM exam booklet frame (neutral, formal, high contrast)
    const framePad = isSmall ? 24 : 36;
    const frameW = width - framePad * 2;
    const frameH = height - framePad * 2;
    boxes.push({
      kind: 'rect',
      x: framePad,
      y: framePad,
      w: frameW,
      h: frameH,
      stroke: ink,
      strokeWidth: 1.5,
    });
    boxes.push({
      kind: 'rect',
      x: framePad + 4,
      y: framePad + 4,
      w: frameW - 8,
      h: frameH - 8,
      stroke: '#8B9099',
      strokeWidth: 0.6,
    });

    const innerPad = framePad + (isSmall ? 18 : 28);
    const innerW = width - innerPad * 2;

    // Header box
    const headerH = isSmall ? 56 : 70;
    boxes.push({
      kind: 'rect',
      x: innerPad,
      y: innerPad,
      w: innerW,
      h: headerH,
      fill: tonerSaver ? '#FFFFFF' : '#F4F3EE',
      stroke: ink,
      strokeWidth: 1,
    });
    const osymMarkSize = isSmall ? 24 : 32;
    boxes.push({
      kind: 'brand_mark',
      x: innerPad + (isSmall ? 10 : 16),
      y: innerPad + (headerH - osymMarkSize) / 2,
      size: osymMarkSize,
      ringColor: tonerSaver ? ink : accent,
      tailColor: tonerSaver ? muted : '#C98A1E',
    });
    boxes.push({
      kind: 'text',
      x: innerPad + 10,
      y: innerPad + (isSmall ? 10 : 14),
      w: innerW - 20,
      h: 16,
      lines: ['QUESTMARK YKS KİŞİSEL SORU FASİKÜLÜ'],
      font: 'bold',
      size: isSmall ? 9 : 11,
      lineHeight: 14,
      color: ink,
      align: 'center',
    });
    boxes.push({
      kind: 'text',
      x: innerPad + 10,
      y: innerPad + (isSmall ? 30 : 38),
      w: innerW - 20,
      h: 16,
      lines: [toTrUpperPdf(MODE_LABELS[config.mode])],
      font: 'reg',
      size: isSmall ? 8.5 : 10,
      lineHeight: 14,
      color: muted,
      align: 'center',
    });

    // Centered bold title
    const titleSize = isSmall ? 20 : 28;
    const titleLH = titleSize * 1.28;
    const titleLines = wrapText(toTrUpperPdf(titleText), innerW - 12, 'bold', titleSize, measure);
    const titleY = innerPad + headerH + (isSmall ? 46 : 74);
    boxes.push({
      kind: 'text',
      x: innerPad + 6,
      y: titleY,
      w: innerW - 12,
      h: titleLines.length * titleLH,
      lines: titleLines,
      font: 'bold',
      size: titleSize,
      lineHeight: titleLH,
      color: ink,
      align: 'center',
    });

    let curY = titleY + titleLines.length * titleLH + 14;
    if (subtitleText) {
      const subLines = wrapText(subtitleText, innerW - 20, 'reg', isSmall ? 10 : 12, measure);
      boxes.push({
        kind: 'text',
        x: innerPad + 10,
        y: curY,
        w: innerW - 20,
        h: subLines.length * 17,
        lines: subLines,
        font: 'reg',
        size: isSmall ? 10 : 12,
        lineHeight: 17,
        color: muted,
        align: 'center',
      });
      curY += subLines.length * 17 + 16;
    }

    // Metadata box (booklet info table)
    const tableY = Math.max(curY + 24, height * 0.52);
    const rowH = isSmall ? 24 : 28;
    const rows: [string, string][] = [
      ['SORU SAYISI', `${questionCount} Soru`],
      ['DERSLER', subjectLabels.slice(0, 4).join(', ') || 'Karma YKS'],
      ['HAZIRLAYAN', authorText || 'Questmark Öğrencisi'],
      ['TARİH', dateStr],
    ];
    boxes.push({
      kind: 'rect',
      x: innerPad,
      y: tableY,
      w: innerW,
      h: rows.length * rowH,
      stroke: ink,
      strokeWidth: 0.9,
    });
    rows.forEach(([k, v], idx) => {
      const ry = tableY + idx * rowH;
      if (idx > 0) {
        boxes.push({ kind: 'line', x1: innerPad, y1: ry, x2: innerPad + innerW, y2: ry, stroke: softBorder, strokeWidth: 0.7 });
      }
      boxes.push({
        kind: 'text',
        x: innerPad + 10,
        y: ry + 7,
        w: innerW * 0.34,
        h: 14,
        lines: [k],
        font: 'bold',
        size: isSmall ? 8 : 9,
        lineHeight: 12,
        color: muted,
      });
      boxes.push({
        kind: 'text',
        x: innerPad + innerW * 0.36,
        y: ry + 7,
        w: innerW * 0.61,
        h: 14,
        lines: [v],
        font: 'reg',
        size: isSmall ? 8.5 : 9.5,
        lineHeight: 12,
        color: ink,
      });
    });

    // Instructions footer
    const noteY = height - innerPad - (isSmall ? 54 : 66);
    boxes.push({
      kind: 'line',
      x1: innerPad,
      y1: noteY - 10,
      x2: innerPad + innerW,
      y2: noteY - 10,
      stroke: ink,
      strokeWidth: 0.8,
    });
    const instLines = wrapText(
      'DİKKAT: Bu fasikül kişisel tekrar ve hata analizi amacıyla Questmark tarafından yerel olarak üretilmiştir. Her soruyu süre tutarak çözüp çözümleri kontrol ediniz.',
      innerW,
      'reg',
      isSmall ? 7.5 : 8.5,
      measure,
    );
    boxes.push({
      kind: 'text',
      x: innerPad,
      y: noteY,
      w: innerW,
      h: instLines.length * 13,
      lines: instLines,
      font: 'reg',
      size: isSmall ? 7.5 : 8.5,
      lineHeight: 13,
      color: muted,
      align: 'center',
    });

    return boxes;
  }

  // config.cover === 'grid' (Notebook grid + bold dark-accent header block)
  const step = isSmall ? 18 : 22;
  const gridColor = tonerSaver ? '#E8E8E8' : '#E7E4DC';
  for (let gx = step; gx < width; gx += step) {
    boxes.push({ kind: 'line', x1: gx, y1: 0, x2: gx, y2: height, stroke: gridColor, strokeWidth: 0.45 });
  }
  for (let gy = step; gy < height; gy += step) {
    boxes.push({ kind: 'line', x1: 0, y1: gy, x2: width, y2: gy, stroke: gridColor, strokeWidth: 0.45 });
  }

  // Dark-accent label block
  const cardY = isSmall ? 88 : 136;
  const titleSize = isSmall ? 22 : 31;
  const titleLH = titleSize * 1.24;
  const titleLines = wrapText(titleText, contentW - 44, 'bold', titleSize, measure);
  const subLines = subtitleText ? wrapText(subtitleText, contentW - 44, 'reg', isSmall ? 10.5 : 13, measure) : [];
  const blockH = 54 + titleLines.length * titleLH + (subLines.length > 0 ? subLines.length * 18 + 12 : 0) + 28;

  boxes.push({
    kind: 'rect',
    x: pad,
    y: cardY,
    w: contentW,
    h: blockH,
    fill: tonerSaver ? '#FFFFFF' : '#1E2227',
    stroke: tonerSaver ? '#1E2227' : accent,
    strokeWidth: tonerSaver ? 1.5 : 0,
  });
  // Left accent bar inside dark block
  boxes.push({
    kind: 'rect',
    x: pad,
    y: cardY,
    w: 8,
    h: blockH,
    fill: accent,
  });

  const blockTextColor = tonerSaver ? ink : '#F6F5F1';
  const blockMutedColor = tonerSaver ? muted : '#C4C9D1';

  boxes.push({
    kind: 'text',
    x: pad + 24,
    y: cardY + 22,
    w: contentW - 84,
    h: 16,
    lines: [toTrUpperPdf(`QUESTMARK · ${MODE_LABELS[config.mode]}`)],
    font: 'bold',
    size: isSmall ? 8.5 : 9.5,
    lineHeight: 13,
    color: tonerSaver ? accent : '#7FD6C2',
  });

  const gridMarkSize = isSmall ? 22 : 28;
  boxes.push({
    kind: 'brand_mark',
    x: pad + contentW - gridMarkSize - 16,
    y: cardY + 14,
    size: gridMarkSize,
    ringColor: tonerSaver ? ink : '#F6F5F1',
    tailColor: tonerSaver ? muted : '#E0A63F',
  });

  boxes.push({
    kind: 'text',
    x: pad + 24,
    y: cardY + 46,
    w: contentW - 44,
    h: titleLines.length * titleLH,
    lines: titleLines,
    font: 'bold',
    size: titleSize,
    lineHeight: titleLH,
    color: blockTextColor,
  });

  if (subLines.length > 0) {
    boxes.push({
      kind: 'text',
      x: pad + 24,
      y: cardY + 56 + titleLines.length * titleLH,
      w: contentW - 44,
      h: subLines.length * 18,
      lines: subLines,
      font: 'reg',
      size: isSmall ? 10.5 : 13,
      lineHeight: 18,
      color: blockMutedColor,
    });
  }

  // Bottom white summary card over grid
  const bottomH = isSmall ? 78 : 94;
  const bottomY = height - pad - bottomH;
  boxes.push({
    kind: 'rect',
    x: pad,
    y: bottomY,
    w: contentW,
    h: bottomH,
    fill: '#FFFFFF',
    stroke: '#1E2227',
    strokeWidth: 1,
  });
  const summaryLines = [
    `${questionCount} Soru · ${subjectLabels.slice(0, 5).join(' · ') || 'YKS Seçkisi'}`,
    authorText ? `Hazırlayan: ${authorText}  |  ${dateStr}` : dateStr,
  ];
  boxes.push({
    kind: 'text',
    x: pad + 18,
    y: bottomY + 22,
    w: contentW - 36,
    h: bottomH - 36,
    lines: summaryLines,
    font: 'reg',
    size: isSmall ? 9.5 : 10.5,
    lineHeight: 20,
    color: ink,
  });

  return boxes;
}

/**
 * Compact page-1 banner for 'none' ("Kırtasiye Tasarruf" mode, §14-A14).
 * Saves a whole cover page + ink for print shops.
 */
export function buildCompactHeaderBanner(
  config: BookConfig,
  x: number,
  y: number,
  w: number,
  questionCount: number,
  generatedAt: number,
  measure: TextMeasurer,
): { boxes: LayoutBox[]; height: number } {
  const accent = config.accent || '#2F7A6B';
  const title = config.title.trim() || 'Questmark Soru Fasikülü';
  const metaParts = [
    MODE_LABELS[config.mode],
    `${questionCount} Soru`,
    config.author.trim() ? config.author.trim() : '',
    formatTrDate(generatedAt, 'short'),
  ].filter(Boolean);

  const titleLines = wrapText(title, w - 48, 'bold', 14, measure).slice(0, 2);
  const bannerH = 26 + titleLines.length * 18 + (config.subtitle.trim() ? 14 : 0);
  const bannerMarkSize = 22;

  const boxes: LayoutBox[] = [
    {
      kind: 'rect',
      x,
      y,
      w,
      h: bannerH,
      fill: '#F7F6F2',
      stroke: '#D8D4CA',
      strokeWidth: 0.8,
    },
    {
      kind: 'rect',
      x,
      y,
      w: 4,
      h: bannerH,
      fill: accent,
    },
    {
      kind: 'brand_mark',
      x: x + w - bannerMarkSize - 10,
      y: y + (bannerH - bannerMarkSize) / 2,
      size: bannerMarkSize,
      ringColor: accent,
      tailColor: '#C98A1E',
    },
    {
      kind: 'text',
      x: x + 12,
      y: y + 8,
      w: w - bannerMarkSize - 28,
      h: titleLines.length * 18,
      lines: titleLines,
      font: 'bold',
      size: 14,
      lineHeight: 18,
      color: '#1E2227',
    },
  ];

  let metaY = y + 10 + titleLines.length * 18;
  if (config.subtitle.trim()) {
    boxes.push({
      kind: 'text',
      x: x + 12,
      y: metaY,
      w: w - 20,
      h: 13,
      lines: [config.subtitle.trim()],
      font: 'reg',
      size: 8.5,
      lineHeight: 12,
      color: '#4E5561',
    });
    metaY += 13;
  }

  boxes.push({
    kind: 'text',
    x: x + 12,
    y: metaY,
    w: w - 20,
    h: 12,
    lines: [metaParts.join(' · ')],
    font: 'reg',
    size: 8,
    lineHeight: 11,
    color: '#6C7380',
  });

  return { boxes, height: bannerH };
}
