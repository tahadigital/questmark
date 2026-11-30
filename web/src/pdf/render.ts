import { degrees, PDFDocument, type PDFFont, type PDFImage, type PDFPage, rgb } from 'pdf-lib';
import type { BookConfig } from '../core/types';
import { BRAND_RING_PATH, BRAND_TAIL_PATH } from '../ui/BrandMark';
import type { LayoutBox } from './covers';
import { embedNotoSans, type FontBytes } from './fonts';
import { planBookLayout, type LayoutOptions, type LayoutPlan, type LayoutQuestionInput, type PagePlan } from './layout';
import { sanitizePdfText } from './text';

export interface PdfRenderProgress {
  phase: 'images' | 'layout' | 'render';
  done: number;
  total: number;
}

export interface BinaryImageEntry {
  bytes: Uint8Array;
  mime: string;
}

export interface RenderBookOptions {
  tonerSaver?: boolean;
  generatedAt?: number;
  answerUnderQuestion?: boolean;
  onProgress?: (p: PdfRenderProgress) => void;
}

function parseHexColor(hex: string) {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return rgb(0.12, 0.13, 0.15);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return rgb(r, g, b);
}

function drawSolutionArea(
  page: PDFPage,
  box: Extract<LayoutBox, { kind: 'solution_area' }>,
  pageH: number,
  regFont: PDFFont,
): void {
  const pdfY = pageH - box.y - box.h;
  const borderCol = rgb(0.84, 0.83, 0.79);
  const guideCol = rgb(0.82, 0.82, 0.80);

  // Subtle bounding frame
  page.drawRectangle({
    x: box.x,
    y: pdfY,
    width: box.w,
    height: box.h,
    borderColor: borderCol,
    borderWidth: 0.6,
    color: rgb(0.995, 0.995, 0.99),
  });

  if (box.label && box.h >= 24) {
    page.drawText(sanitizePdfText(box.label), {
      x: box.x + 6,
      y: pageH - box.y - 10,
      size: 6.8,
      font: regFont,
      color: rgb(0.62, 0.64, 0.68),
    });
  }

  if (box.guide === 'lines') {
    const step = 18;
    for (let ly = box.y + 20; ly < box.y + box.h - 6; ly += step) {
      const py = pageH - ly;
      page.drawLine({
        start: { x: box.x + 8, y: py },
        end: { x: box.x + box.w - 8, y: py },
        thickness: 0.45,
        color: guideCol,
      });
    }
  } else if (box.guide === 'grid') {
    const step = 14;
    for (let lx = box.x + step; lx < box.x + box.w - 4; lx += step) {
      page.drawLine({
        start: { x: lx, y: pdfY + 4 },
        end: { x: lx, y: pdfY + box.h - 14 },
        thickness: 0.35,
        color: guideCol,
      });
    }
    for (let ly = box.y + 16; ly < box.y + box.h - 4; ly += step) {
      const py = pageH - ly;
      page.drawLine({
        start: { x: box.x + 4, y: py },
        end: { x: box.x + box.w - 4, y: py },
        thickness: 0.35,
        color: guideCol,
      });
    }
  } else if (box.guide === 'dots') {
    const step = 14;
    for (let ly = box.y + 18; ly < box.y + box.h - 6; ly += step) {
      const py = pageH - ly;
      for (let lx = box.x + 10; lx < box.x + box.w - 6; lx += step) {
        page.drawCircle({
          x: lx,
          y: py,
          size: 0.75,
          color: rgb(0.75, 0.75, 0.73),
        });
      }
    }
  }
}

function drawTextBox(
  page: PDFPage,
  box: Extract<LayoutBox, { kind: 'text' }>,
  pageH: number,
  regFont: PDFFont,
  boldFont: PDFFont,
): void {
  const font = box.font === 'bold' ? boldFont : regFont;
  const color = parseHexColor(box.color);

  for (let i = 0; i < box.lines.length; i++) {
    const line = sanitizePdfText(box.lines[i]);
    if (!line) continue;
    const baselineY = pageH - (box.y + i * box.lineHeight + box.size * 0.85);
    let drawX = box.x;
    if (box.align === 'center' || box.align === 'right') {
      let lineW = 0;
      try {
        lineW = font.widthOfTextAtSize(line, box.size);
      } catch {
        lineW = line.length * box.size * 0.52;
      }
      if (box.align === 'center') {
        drawX = box.x + Math.max(0, (box.w - lineW) / 2);
      } else {
        drawX = box.x + Math.max(0, box.w - lineW);
      }
    }
    page.drawText(line, {
      x: drawX,
      y: baselineY,
      size: box.size,
      font,
      color,
    });
  }
}

function drawPageChrome(
  page: PDFPage,
  plan: PagePlan,
  regFont: PDFFont,
  boldFont: PDFFont,
): void {
  const { width, height } = plan;
  const marginX = width < 480 ? 30 : 42;
  const muted = rgb(0.45, 0.48, 0.53);
  const hairline = rgb(0.84, 0.83, 0.79);

  // Header
  if (plan.headerLeft || plan.headerRight) {
    const hy = height - (width < 480 ? 24 : 30);
    if (plan.headerLeft) {
      page.drawText(sanitizePdfText(plan.headerLeft), {
        x: marginX,
        y: hy,
        size: 8,
        font: boldFont,
        color: muted,
      });
    }
    if (plan.headerRight) {
      const rightTxt = sanitizePdfText(plan.headerRight);
      const rw = regFont.widthOfTextAtSize(rightTxt, 8);
      page.drawText(rightTxt, {
        x: Math.max(marginX, width - marginX - rw),
        y: hy,
        size: 8,
        font: regFont,
        color: muted,
      });
    }
    page.drawLine({
      start: { x: marginX, y: hy - 5 },
      end: { x: width - marginX, y: hy - 5 },
      thickness: 0.5,
      color: hairline,
    });
  }

  // 2-column vertical ÖSYM divider
  if (
    plan.columnDividerX != null &&
    plan.columnDividerTop != null &&
    plan.columnDividerBottom != null
  ) {
    page.drawLine({
      start: { x: plan.columnDividerX, y: height - plan.columnDividerTop },
      end: { x: plan.columnDividerX, y: height - plan.columnDividerBottom },
      thickness: 0.75,
      color: rgb(0.80, 0.79, 0.75),
    });
  }

  // 180°-rotated compact page-footer answer strip (§14-A14)
  if (plan.rotatedFooterAnswers && plan.rotatedFooterAnswers.length > 0) {
    const strip = `CEVAP ANAHTARI: ${plan.rotatedFooterAnswers.map((a) => `${a.num}-${a.answer}`).join(' · ')}`;
    const cleanStrip = sanitizePdfText(strip);
    const fontSize = 7.2;
    const textW = regFont.widthOfTextAtSize(cleanStrip, fontSize);
    const lineY = 34;

    page.drawLine({
      start: { x: marginX, y: lineY + 4 },
      end: { x: width - marginX, y: lineY + 4 },
      thickness: 0.45,
      dashArray: [2, 2],
      color: hairline,
    });

    // When rotated 180 degrees around (x, y), text flows right-to-left & upside-down
    const startX = Math.min(width - marginX, marginX + Math.min(width - marginX * 2, textW));
    page.drawText(cleanStrip, {
      x: startX,
      y: lineY - 5,
      size: fontSize,
      font: regFont,
      color: muted,
      rotate: degrees(180),
    });
  }

  // Page number
  if (plan.showPageNumber) {
    const numStr = String(plan.pageNo);
    const nw = boldFont.widthOfTextAtSize(numStr, 8.5);
    page.drawText(numStr, {
      x: (width - nw) / 2,
      y: 14,
      size: 8.5,
      font: boldFont,
      color: muted,
    });
  }
}

async function embedImageEntry(
  pdfDoc: PDFDocument,
  entry: BinaryImageEntry,
): Promise<PDFImage | null> {
  const bytes = entry.bytes;
  if (!bytes || bytes.length < 4) return null;
  const isPng =
    entry.mime.includes('png') ||
    (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47);
  const isJpg =
    entry.mime.includes('jpeg') ||
    entry.mime.includes('jpg') ||
    (bytes[0] === 0xff && bytes[1] === 0xd8);

  try {
    if (isPng) return await pdfDoc.embedPng(bytes);
    if (isJpg) return await pdfDoc.embedJpg(bytes);
    // Fallback attempt
    try {
      return await pdfDoc.embedPng(bytes);
    } catch {
      return await pdfDoc.embedJpg(bytes);
    }
  } catch {
    return null;
  }
}

/**
 * Full two-pass renderer: embeds Noto Sans Turkish fonts, calculates exact layout
 * using the embedded font metrics, and renders every page to a PDF Uint8Array.
 */
export async function renderBookPdf(
  items: LayoutQuestionInput[],
  config: BookConfig,
  blobs: Map<string, BinaryImageEntry>,
  fonts: FontBytes,
  options: RenderBookOptions = {},
): Promise<{ bytes: Uint8Array; plan: LayoutPlan; pageCount: number }> {
  const onProgress = options.onProgress;
  const pdfDoc = await PDFDocument.create();

  pdfDoc.setTitle(config.title.trim() || 'Questmark Soru Kitabı');
  if (config.author.trim()) pdfDoc.setAuthor(config.author.trim());
  if (config.subtitle.trim()) pdfDoc.setSubject(config.subtitle.trim());
  pdfDoc.setCreator('Questmark');
  pdfDoc.setProducer('Questmark PDF Book Engine (Noto Sans)');

  // Embed Noto Sans Regular & Bold with subsetting
  const { reg, bold, measure } = await embedNotoSans(pdfDoc, fonts);

  // Pass 1+2 Layout using exact embedded font measurements
  onProgress?.({ phase: 'layout', done: 0, total: 1 });
  const layoutOpts: LayoutOptions = {
    measure,
    generatedAt: options.generatedAt,
    tonerSaver: options.tonerSaver,
    answerUnderQuestion: options.answerUnderQuestion,
  };
  const plan = planBookLayout(items, config, layoutOpts);
  onProgress?.({ phase: 'layout', done: 1, total: 1 });

  // Embed each referenced blob image at most once (cache by blobId)
  const imageCache = new Map<string, PDFImage | null>();
  const uniqueBlobIds = new Set<string>();
  for (const page of plan.pages) {
    for (const box of page.boxes) {
      if (box.kind === 'image') uniqueBlobIds.add(box.blobId);
    }
  }

  let imgDone = 0;
  const imgTotal = Math.max(1, uniqueBlobIds.size);
  for (const blobId of uniqueBlobIds) {
    const entry = blobs.get(blobId);
    if (entry) {
      imageCache.set(blobId, await embedImageEntry(pdfDoc, entry));
    } else {
      imageCache.set(blobId, null);
    }
    imgDone += 1;
    onProgress?.({ phase: 'images', done: imgDone, total: imgTotal });
  }

  // Render pages
  const totalPages = plan.pages.length;
  for (let pIdx = 0; pIdx < totalPages; pIdx++) {
    const pagePlan = plan.pages[pIdx];
    const page = pdfDoc.addPage([pagePlan.width, pagePlan.height]);
    const pageH = pagePlan.height;

    for (const box of pagePlan.boxes) {
      switch (box.kind) {
        case 'rect': {
          page.drawRectangle({
            x: box.x,
            y: pageH - box.y - box.h,
            width: box.w,
            height: box.h,
            ...(box.fill ? { color: parseHexColor(box.fill) } : {}),
            ...(box.stroke ? { borderColor: parseHexColor(box.stroke), borderWidth: box.strokeWidth ?? 0.75 } : {}),
            ...(box.opacity != null ? { opacity: box.opacity } : {}),
          });
          break;
        }
        case 'line': {
          page.drawLine({
            start: { x: box.x1, y: pageH - box.y1 },
            end: { x: box.x2, y: pageH - box.y2 },
            thickness: box.strokeWidth ?? 0.75,
            color: parseHexColor(box.stroke),
            ...(box.dash ? { dashArray: box.dash } : {}),
          });
          break;
        }
        case 'circle': {
          page.drawCircle({
            x: box.cx,
            y: pageH - box.cy,
            size: box.r,
            ...(box.fill ? { color: parseHexColor(box.fill) } : {}),
            ...(box.stroke ? { borderColor: parseHexColor(box.stroke), borderWidth: box.strokeWidth ?? 1 } : {}),
            ...(box.opacity != null ? { opacity: box.opacity } : {}),
          });
          break;
        }
        case 'text': {
          drawTextBox(page, box, pageH, reg, bold);
          break;
        }
        case 'chip': {
          const pdfY = pageH - box.y - box.h;
          page.drawRectangle({
            x: box.x,
            y: pdfY,
            width: box.w,
            height: box.h,
            color: parseHexColor(box.bg),
            ...(box.border ? { borderColor: parseHexColor(box.border), borderWidth: 0.6 } : {}),
          });
          const fSize = box.size ?? 8;
          const clean = sanitizePdfText(box.text);
          const tw = bold.widthOfTextAtSize(clean, fSize);
          page.drawText(clean, {
            x: box.x + Math.max(4, (box.w - tw) / 2),
            y: pdfY + (box.h - fSize * 0.75) / 2,
            size: fSize,
            font: bold,
            color: parseHexColor(box.color),
          });
          break;
        }
        case 'image': {
          const pdfImg = imageCache.get(box.blobId);
          const pdfY = pageH - box.y - box.h;
          if (pdfImg) {
            page.drawImage(pdfImg, {
              x: box.x,
              y: pdfY,
              width: box.w,
              height: box.h,
            });
          } else {
            page.drawRectangle({
              x: box.x,
              y: pdfY,
              width: box.w,
              height: box.h,
              color: rgb(0.96, 0.96, 0.94),
              borderColor: rgb(0.84, 0.83, 0.79),
              borderWidth: 0.6,
            });
          }
          if (box.border) {
            page.drawRectangle({
              x: box.x,
              y: pdfY,
              width: box.w,
              height: box.h,
              borderColor: rgb(0.87, 0.86, 0.83),
              borderWidth: 0.5,
            });
          }
          break;
        }
        case 'solution_area': {
          drawSolutionArea(page, box, pageH, reg);
          break;
        }
        case 'brand_mark': {
          const inset = box.tileBg ? box.size * 0.08 : 0;
          const innerSize = box.tileBg ? box.size * 0.84 : box.size;
          const scale = innerSize / 100;
          if (box.tileBg) {
            page.drawRectangle({
              x: box.x,
              y: pageH - box.y - box.size,
              width: box.size,
              height: box.size,
              color: parseHexColor(box.tileBg),
              ...(box.opacity != null ? { opacity: box.opacity } : {}),
            });
          }
          page.drawSvgPath(BRAND_RING_PATH, {
            x: box.x + inset,
            y: pageH - (box.y + inset),
            scale,
            color: parseHexColor(box.ringColor),
            ...(box.opacity != null ? { opacity: box.opacity } : {}),
          });
          page.drawSvgPath(BRAND_TAIL_PATH, {
            x: box.x + inset,
            y: pageH - (box.y + inset),
            scale,
            color: parseHexColor(box.tailColor),
            ...(box.opacity != null ? { opacity: box.opacity } : {}),
          });
          break;
        }
      }
    }

    drawPageChrome(page, pagePlan, reg, bold);
    onProgress?.({ phase: 'render', done: pIdx + 1, total: totalPages });
  }

  const bytes = await pdfDoc.save({ useObjectStreams: false });
  return { bytes, plan, pageCount: plan.pageCount };
}
