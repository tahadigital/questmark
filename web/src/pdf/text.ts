export type PdfFontWeight = 'reg' | 'bold';

export type TextMeasurer = (text: string, font: PdfFontWeight, size: number) => number;

/**
 * Deterministic stub width estimator for pure layout calculations and unit tests
 * when a real embedded font handle is not yet loaded.
 */
export function createStubMeasurer(): TextMeasurer {
  return (text: string, font: PdfFontWeight, size: number): number => {
    const boldFactor = font === 'bold' ? 1.06 : 1.0;
    let units = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === ' ') units += 0.28;
      else if ('iIlİı1.,:;!\'|'.includes(ch)) units += 0.28;
      else if ('mwMWĞÜÖŞÇ'.includes(ch)) units += 0.72;
      else if (ch >= 'A' && ch <= 'Z') units += 0.64;
      else units += 0.54;
    }
    return units * size * boldFactor;
  };
}

/**
 * Locale-aware Turkish uppercase conversion (i -> İ, ı -> I).
 */
export function toTrUpperPdf(text: string): string {
  return text.toLocaleUpperCase('tr-TR');
}

/**
 * Clean control characters while preserving Turkish letters, punctuation,
 * and common Unicode math symbols supported by Noto Sans.
 */
export function sanitizePdfText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '  ')
    // Replace zero-width or unsupported control characters except newline
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F\u200B-\u200D\uFEFF]/g, '');
}

function breakLongToken(
  token: string,
  maxWidth: number,
  font: PdfFontWeight,
  size: number,
  measure: TextMeasurer,
): string[] {
  if (token.length <= 1 || measure(token, font, size) <= maxWidth) {
    return [token];
  }
  const chunks: string[] = [];
  let current = '';
  for (const ch of token) {
    const candidate = current + ch;
    if (current.length > 0 && measure(candidate, font, size) > maxWidth) {
      chunks.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * Deterministic word wrap without hyphenation; hard-breaks overly long tokens.
 * Respects explicit '\n' paragraph breaks.
 */
export function wrapText(
  rawText: string,
  maxWidth: number,
  font: PdfFontWeight,
  size: number,
  measure: TextMeasurer,
): string[] {
  const text = sanitizePdfText(rawText);
  if (!text) return [];
  const safeMaxWidth = Math.max(size, maxWidth);
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      if (!currentLine) {
        if (measure(word, font, size) <= safeMaxWidth) {
          currentLine = word;
        } else {
          const broken = breakLongToken(word, safeMaxWidth, font, size, measure);
          for (let i = 0; i < broken.length - 1; i++) {
            lines.push(broken[i]);
          }
          currentLine = broken[broken.length - 1] ?? '';
        }
        continue;
      }

      const candidate = `${currentLine} ${word}`;
      if (measure(candidate, font, size) <= safeMaxWidth) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        if (measure(word, font, size) <= safeMaxWidth) {
          currentLine = word;
        } else {
          const broken = breakLongToken(word, safeMaxWidth, font, size, measure);
          for (let i = 0; i < broken.length - 1; i++) {
            lines.push(broken[i]);
          }
          currentLine = broken[broken.length - 1] ?? '';
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines;
}

/**
 * Truncate a single line with ellipsis if it exceeds maxWidth.
 */
export function truncateLine(
  rawText: string,
  maxWidth: number,
  font: PdfFontWeight,
  size: number,
  measure: TextMeasurer,
): string {
  const clean = sanitizePdfText(rawText).replace(/\n+/g, ' ').trim();
  if (measure(clean, font, size) <= maxWidth) return clean;
  const ellipsis = '…';
  let out = '';
  for (const ch of clean) {
    if (measure(out + ch + ellipsis, font, size) > maxWidth) break;
    out += ch;
  }
  return `${out.trimEnd()}${ellipsis}`;
}
