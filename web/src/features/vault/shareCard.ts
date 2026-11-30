import { extractRuleFromAiNote } from '../../core/goldenRules';
import { INTENT_LABELS } from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import { formatTrDate } from '../../core/time';
import type { Question } from '../../core/types';
import { BRAND_RING_PATH, BRAND_TAIL_PATH } from '../../ui/BrandMark';

export type ShareCardTheme = 'light' | 'dark';

export interface ShareCardOptions {
  theme?: ShareCardTheme;
  denemeName?: string | null;
  showAnswer?: boolean;
  aiTakeaway?: string | null;
}

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) {
          let last = lines[maxLines - 1];
          while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
            last = last.slice(0, -1);
          }
          lines[maxLines - 1] = `${last.trimEnd()}…`;
          return lines;
        }
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawBrandMonogram(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  ringColor: string,
  tailColor: string,
): void {
  if (typeof Path2D === 'undefined') return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = ringColor;
  ctx.fill(new Path2D(BRAND_RING_PATH));
  ctx.fillStyle = tailColor;
  ctx.fill(new Path2D(BRAND_TAIL_PATH));
  ctx.restore();
}

async function decodeBlobToDrawable(
  blob: Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void } | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      return {
        source: bmp,
        width: bmp.width,
        height: bmp.height,
        cleanup: () => bmp.close?.(),
      };
    } catch {
      // fall through to HTMLImageElement
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode error'));
        el.src = url;
      });
      return {
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(url),
      };
    } catch {
      URL.revokeObjectURL(url);
      return null;
    }
  }

  return null;
}

export function shareCardFilename(question: Question): string {
  const subj = subjectById(question.subjectId);
  const raw = `questmark-${question.exam}-${subj?.short ?? question.subjectId}-kart`;
  const trMap: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    I: 'i',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  const slug = raw
    .replace(/[çğıİöşüÇĞIOÖŞÜ]/g, (ch) => trMap[ch] ?? ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'questmark-soru-karti'}.png`;
}

/**
 * Pure HTML5 Canvas editorial 1080×1350 PNG card renderer for sharing YKS questions
 * cleanly on WhatsApp, Telegram, Instagram Stories, or print archives.
 */
export async function renderShareableQuestionCard(
  question: Question,
  questionBlob: Blob | null,
  opts: ShareCardOptions = {},
): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas ortamı kullanılamıyor');
  }

  const theme: ShareCardTheme = opts.theme ?? 'light';
  const isDark = theme === 'dark';

  const palette = isDark
    ? {
        bg: '#111315',
        card: '#181B1E',
        surface2: '#202428',
        border: '#30363C',
        ink: '#E7E5DF',
        muted: '#9CA3AF',
        emerald: '#2F7A6B',
        amber: '#E0A63F',
        amberBg: '#2A2215',
        amberBorder: '#694F21',
        matBg: '#FFFFFF',
      }
    : {
        bg: '#F6F5F1',
        card: '#FFFFFF',
        surface2: '#EFEDE7',
        border: '#DEDAD0',
        ink: '#1E2227',
        muted: '#5A6270',
        emerald: '#2F7A6B',
        amber: '#C98A1E',
        amberBg: '#FBF2DE',
        amberBorder: '#E5C686',
        matBg: '#FFFFFF',
      };

  const W = SHARE_CARD_WIDTH;
  const H = SHARE_CARD_HEIGHT;
  const padX = 56;
  const contentW = W - padX * 2;
  const uiFont = '"Inter", "Noto Sans", system-ui, -apple-system, sans-serif';

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D Canvas bağlamı oluşturulamadı');
  }

  // 1. Background canvas
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, H);

  // 2. Emerald Header Bar (#2F7A6B)
  const headerH = 138;
  ctx.fillStyle = palette.emerald;
  ctx.fillRect(0, 0, W, headerH);

  // Subtle decorative circles on top right of emerald header
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, headerH);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.beginPath();
  ctx.arc(W - 60, 24, 130, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(W - 150, 128, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Questmark geometric vector monogram inside header
  drawBrandMonogram(ctx, padX, 32, 74, '#F6F5F1', '#E0A63F');

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 34px ${uiFont}`;
  ctx.fillText('Questmark', padX + 92, 36);

  ctx.fillStyle = '#D5EBE4';
  ctx.font = `600 18px ${uiFont}`;
  ctx.fillText('YKS KİŞİSEL SORU KARTI', padX + 94, 80);

  // Right Exam Pill inside header
  const examPillW = 128;
  const examPillH = 50;
  const examPillX = W - padX - examPillW;
  const examPillY = 44;
  drawRoundedRect(ctx, examPillX, examPillY, examPillW, examPillH, 25);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 24px ${uiFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(question.exam, examPillX + examPillW / 2, examPillY + examPillH / 2 + 1);

  // 3. Subject & Topic Chips Section
  const subj = subjectById(question.subjectId);
  const topic = topicById(question.topicId);
  const subjColor = subj?.color ?? palette.emerald;
  const subjLabel = subj?.name ?? question.subjectId;
  const intentLabel = INTENT_LABELS[question.intent];
  const sourceLabel = opts.denemeName
    ? `${opts.denemeName}${question.questionNo != null ? ` · S.${question.questionNo}` : ''}`
    : question.source ?? '';

  let curY = headerH + 34;

  // Draw pill chips horizontally
  const chips: { text: string; bg: string; color: string; dot?: string }[] = [
    { text: subjLabel, bg: palette.surface2, color: palette.ink, dot: subjColor },
    { text: intentLabel, bg: palette.surface2, color: palette.muted },
  ];
  if (sourceLabel) {
    chips.push({ text: sourceLabel, bg: palette.surface2, color: palette.muted });
  }

  let chipX = padX;
  const chipH = 42;
  ctx.font = `700 20px ${uiFont}`;
  for (const ch of chips) {
    const dotPad = ch.dot ? 22 : 0;
    const textW = ctx.measureText(ch.text).width;
    const w = Math.min(contentW, textW + 34 + dotPad);
    if (chipX + w > W - padX) break;

    drawRoundedRect(ctx, chipX, curY, w, chipH, 21);
    ctx.fillStyle = ch.bg;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (ch.dot) {
      ctx.beginPath();
      ctx.arc(chipX + 20, curY + chipH / 2, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = ch.dot;
      ctx.fill();
    }

    ctx.fillStyle = ch.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch.text, chipX + 17 + dotPad, curY + chipH / 2 + 1);
    chipX += w + 12;
  }

  curY += chipH + 20;

  // Topic headline
  ctx.fillStyle = palette.ink;
  ctx.font = `800 32px ${uiFont}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const topicText = topic?.name ?? `${question.exam} ${subjLabel} Sorusu`;
  const topicLines = wrapCanvasText(ctx, topicText, contentW, 2);
  topicLines.forEach((line, idx) => {
    ctx.fillText(line, padX, curY + idx * 40);
  });
  curY += topicLines.length * 40 + 22;

  // Determine optional Golden Rule box text & height
  const goldenRuleText =
    question.goldenRule?.trim() ||
    opts.aiTakeaway?.trim() ||
    extractRuleFromAiNote(question.aiNote) ||
    '';

  const footerH = 82;
  const bottomLimit = H - footerH - 20;

  let ruleBoxH = 0;
  let ruleLines: string[] = [];
  if (goldenRuleText) {
    ctx.font = `600 24px ${uiFont}`;
    ruleLines = wrapCanvasText(ctx, goldenRuleText, contentW - 64, 4);
    ruleBoxH = 74 + ruleLines.length * 34 + 18;
  }

  const ruleGap = goldenRuleText ? 24 : 0;
  const imgAreaY = curY;
  const imgAreaH = Math.max(360, bottomLimit - imgAreaY - ruleBoxH - ruleGap);

  // 4. Framed Question Image Container (clean paper mat so questions stay crisp in Dark Mode too)
  ctx.save();
  drawRoundedRect(ctx, padX, imgAreaY, contentW, imgAreaH, 24);
  ctx.fillStyle = palette.matBg;
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(30,34,39,0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, padX, imgAreaY, contentW, imgAreaH, 24);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  const imgPad = 24;
  const innerImgW = contentW - imgPad * 2;
  const innerImgH = imgAreaH - imgPad * 2;

  const decoded = questionBlob ? await decodeBlobToDrawable(questionBlob) : null;
  if (decoded && decoded.width > 0 && decoded.height > 0) {
    try {
      const scale = Math.min(innerImgW / decoded.width, innerImgH / decoded.height);
      const drawW = Math.round(decoded.width * scale);
      const drawH = Math.round(decoded.height * scale);
      const drawX = padX + imgPad + Math.round((innerImgW - drawW) / 2);
      const drawY = imgAreaY + imgPad + Math.round((innerImgH - drawH) / 2);

      ctx.save();
      drawRoundedRect(ctx, padX + 8, imgAreaY + 8, contentW - 16, imgAreaH - 16, 18);
      ctx.clip();
      ctx.drawImage(decoded.source, drawX, drawY, drawW, drawH);
      ctx.restore();
    } finally {
      decoded.cleanup();
    }
  } else {
    ctx.fillStyle = '#8A8F98';
    ctx.font = `600 24px ${uiFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Soru Görseli', padX + contentW / 2, imgAreaY + imgAreaH / 2);
  }

  // 5. Optional Amber Golden Rule Box (#C98A1E)
  if (goldenRuleText && ruleLines.length > 0) {
    const ruleY = imgAreaY + imgAreaH + ruleGap;
    ctx.save();
    drawRoundedRect(ctx, padX, ruleY, contentW, ruleBoxH, 20);
    ctx.fillStyle = palette.amberBg;
    ctx.fill();
    ctx.strokeStyle = palette.amberBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Left amber vertical accent bar clipped inside rounded card
    ctx.clip();
    ctx.fillStyle = palette.amber;
    ctx.fillRect(padX, ruleY, 12, ruleBoxH);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.amber;
    ctx.font = `800 18px ${uiFont}`;
    ctx.fillText('ALTIN KURAL', padX + 34, ruleY + 24);

    ctx.fillStyle = palette.ink;
    ctx.font = `600 24px ${uiFont}`;
    ruleLines.forEach((line, idx) => {
      ctx.fillText(line, padX + 34, ruleY + 56 + idx * 34);
    });
  }

  // 6. Editorial Footer Strip
  const footerY = H - footerH;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footerY);
  ctx.lineTo(W - padX, footerY);
  ctx.stroke();

  drawBrandMonogram(ctx, padX, footerY + 22, 34, palette.emerald, palette.amber);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = palette.muted;
  ctx.font = `600 19px ${uiFont}`;
  ctx.fillText('questmark · YKS Soru Kasası', padX + 46, footerY + 40);

  const rightMeta = [
    opts.showAnswer && question.correctAnswer ? `Doğru Cevap: ${question.correctAnswer}` : '',
    ...question.tags.slice(0, 2).map((t) => `#${t}`),
    formatTrDate(question.createdAt, 'short'),
  ]
    .filter(Boolean)
    .join('  ·  ');

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.muted;
  ctx.font = `600 18px ${uiFont}`;
  ctx.fillText(rightMeta, W - padX, footerY + 40);

  // Convert canvas to PNG Blob
  const outBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!outBlob) {
    throw new Error('PNG soru kartı oluşturulamadı');
  }
  return outBlob;
}
