import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont } from 'pdf-lib';
import type { PdfFontWeight, TextMeasurer } from './text';

export interface FontBytes {
  regular: Uint8Array;
  bold: Uint8Array;
}

export interface EmbeddedFontPair {
  reg: PDFFont;
  bold: PDFFont;
  measure: TextMeasurer;
}

let cachedFontBytes: FontBytes | null = null;

function resolveFontUrl(filename: string): string {
  const base =
    (typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : './') || './';

  if (typeof window !== 'undefined' && window.location) {
    return new URL(`${base}fonts/${filename}`, window.location.href).toString();
  }
  if (typeof self !== 'undefined' && 'location' in self && self.location) {
    // Inside a bundled worker (e.g. /assets/pdf.worker-xxx.js), go relative to root
    const normalizedBase = base.startsWith('/') ? base : '/';
    return new URL(`${normalizedBase}fonts/${filename}`, self.location.origin || self.location.href).toString();
  }
  return `${base}fonts/${filename}`;
}

/**
 * Fetches static NotoSans Regular & Bold TTF fonts with full Turkish glyph coverage
 * (ğüşıİöç ĞÜŞIÖÇ). Cached in memory after first load.
 */
export async function loadNotoSansFonts(customBytes?: FontBytes): Promise<FontBytes> {
  if (customBytes) {
    return customBytes;
  }
  if (cachedFontBytes) {
    return cachedFontBytes;
  }

  const [regRes, boldRes] = await Promise.all([
    fetch(resolveFontUrl('NotoSans-Regular.ttf')),
    fetch(resolveFontUrl('NotoSans-Bold.ttf')),
  ]);

  if (!regRes.ok) {
    throw new Error(`NotoSans-Regular.ttf yüklenemedi (HTTP ${regRes.status})`);
  }
  if (!boldRes.ok) {
    throw new Error(`NotoSans-Bold.ttf yüklenemedi (HTTP ${boldRes.status})`);
  }

  const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()]);
  cachedFontBytes = {
    regular: new Uint8Array(regBuf),
    bold: new Uint8Array(boldBuf),
  };
  return cachedFontBytes;
}

/**
 * Register @pdf-lib/fontkit and embed both NotoSans weights with subsetting enabled.
 * Never falls back to WinAnsi StandardFonts (which corrupt ğ ş ı İ).
 */
export async function embedNotoSans(pdfDoc: PDFDocument, fonts: FontBytes): Promise<EmbeddedFontPair> {
  pdfDoc.registerFontkit(fontkit);
  const [reg, bold] = await Promise.all([
    pdfDoc.embedFont(fonts.regular, { subset: true }),
    pdfDoc.embedFont(fonts.bold, { subset: true }),
  ]);

  const measure: TextMeasurer = (text: string, weight: PdfFontWeight, size: number) => {
    const f = weight === 'bold' ? bold : reg;
    try {
      return f.widthOfTextAtSize(text, size);
    } catch {
      // Defensive fallback if an exotic emoji appears in a user note
      return text.length * size * 0.55;
    }
  };

  return { reg, bold, measure };
}
