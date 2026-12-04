// @vitest-environment node
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { BookConfig, Question } from '../../../src/core/types';
import {
  DEFAULT_BOOK_CONFIG,
  renderBookPdf,
  type BinaryImageEntry,
  type FontBytes,
  type LayoutQuestionInput,
} from '../../../src/pdf';

const TURKISH_SAMPLE = 'Çalışma Kitabı — ğüşıİöç ĞÜŞIÖÇ';

interface NodeFs {
  readFileSync(p: string): Uint8Array;
  writeFileSync(p: string, data: Uint8Array): void;
  existsSync(p: string): boolean;
  mkdtempSync(prefix: string): string;
  readdirSync(dir: string): string[];
  rmSync(p: string, opts: { recursive: boolean; force: boolean }): void;
}
interface NodePath {
  join(...parts: string[]): string;
  resolve(...parts: string[]): string;
}
interface NodeOs {
  tmpdir(): string;
}
interface NodeZlib {
  deflateSync(buf: Uint8Array): Uint8Array;
  inflateSync(buf: Uint8Array): Uint8Array;
}
interface NodeChildProcess {
  execFileSync(
    file: string,
    args: string[],
    opts: { encoding?: 'utf8'; env?: Record<string, string | undefined> },
  ): string;
}

async function loadNodeBuiltins(): Promise<{
  fs: NodeFs;
  path: NodePath;
  os: NodeOs;
  zlib: NodeZlib;
  cp: NodeChildProcess;
  env: Record<string, string | undefined>;
}> {
  const dynImport = (name: string) => import(/* @vite-ignore */ name);
  const [fsMod, pathMod, osMod, zlibMod, cpMod] = await Promise.all([
    dynImport('node:fs'),
    dynImport('node:path'),
    dynImport('node:os'),
    dynImport('node:zlib'),
    dynImport('node:child_process'),
  ]);
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process;
  return {
    fs: fsMod as NodeFs,
    path: pathMod as NodePath,
    os: osMod as NodeOs,
    zlib: zlibMod as NodeZlib,
    cp: cpMod as NodeChildProcess,
    env: proc?.env ?? {},
  };
}

function concatUint8(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

/**
 * Generates a valid synthetic PNG with dark + light pixels (no browser canvas needed).
 */
function makeSyntheticPng(zlib: NodeZlib, width = 64, height = 40): Uint8Array {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Uint8Array): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    const crc = crc32(out.subarray(4, 8 + data.length));
    dv.setUint32(8 + data.length, crc);
    return out;
  };

  const ihdr = new Uint8Array(13);
  const idv = new DataView(ihdr.buffer);
  idv.setUint32(0, width);
  idv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB

  const raw = new Uint8Array((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (width * 3 + 1);
    raw[rowOff] = 0;
    for (let x = 0; x < width; x++) {
      const p = rowOff + 1 + x * 3;
      const isInk = (x > 6 && x < width - 6 && y > 6 && y < 14) || (x === 10 && y < height - 6);
      raw[p] = isInk ? 30 : 250;
      raw[p + 1] = isInk ? 34 : 249;
      raw[p + 2] = isInk ? 39 : 245;
    }
  }
  const compressed = new Uint8Array(zlib.deflateSync(raw));
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return concatUint8([sig, chunk('IHDR', ihdr), chunk('IDAT', compressed), chunk('IEND', new Uint8Array(0))]);
}

function makeSampleQuestion(id: string, note: string): LayoutQuestionInput {
  const q: Question = {
    id,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: 'tyt-mat-sayi-kesir-problemleri',
    intent: 'yanlis',
    denemeId: null,
    questionNo: 12,
    source: 'Özdebir TYT TG-3',
    imageIds: ['blob-q1'],
    solutionImageIds: ['blob-s1'],
    audioNoteId: null,
    correctAnswer: 'C',
    userAnswer: 'B',
    note,
    aiNote: 'Altın Kural: Önce birim dönüşümünü yap.',
    tags: ['problemler'],
    errorTypes: ['kavram', 'islem'],
    difficulty: 3,
    bookmarked: 1,
    stuckCount: 2,
    favorite: 0,
    archived: 0,
    srs: {
      due: Date.now(),
      stability: 3,
      difficulty: 5,
      elapsedDays: 1,
      scheduledDays: 3,
      reps: 1,
      lapses: 0,
      state: 2,
      lastReview: Date.now(),
    },
    mastery: {
      lastUnderstanding: 'kismen',
      lastOutcome: 'stuck',
      tamStreak: 0,
      lastTamAt: null,
      blindSpotDueAt: null,
      blindSpotChecks: 0,
      blindSpotCatches: 0,
      avgDurationMs: null,
    },
  };
  return {
    question: q,
    imageDims: [{ width: 640, height: 400 }],
    solutionDims: [{ width: 640, height: 320 }],
    denemeName: 'Özdebir TYT TG-3',
  };
}

/**
 * Decodes a rendered PNG from pdftoppm and asserts non-blank ink pixels exist.
 */
function assertPngNonBlank(
  fs: NodeFs,
  zlib: NodeZlib,
  pngPath: string,
): { width: number; height: number; nonWhitePixels: number } {
  const buf = new Uint8Array(fs.readFileSync(pngPath));
  expect(buf[0]).toBe(0x89);
  expect(buf[1]).toBe(0x50);
  expect(buf[2]).toBe(0x4e);
  expect(buf[3]).toBe(0x47);

  const asciiDec = new TextDecoder('ascii');
  let pos = 8;
  let width = 0;
  let height = 0;
  let colorType = 2;
  const idatChunks: Uint8Array[] = [];

  while (pos < buf.length) {
    const len = readU32BE(buf, pos);
    const type = asciiDec.decode(buf.subarray(pos + 4, pos + 8));
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = readU32BE(data, 0);
      height = readU32BE(data, 4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data.slice());
    }
    pos += 12 + len;
  }

  expect(width).toBeGreaterThan(100);
  expect(height).toBeGreaterThan(100);

  const inflated = new Uint8Array(zlib.inflateSync(concatUint8(idatChunks)));
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = width * bpp;
  const prev = new Uint8Array(stride);
  const curr = new Uint8Array(stride);
  let nonWhitePixels = 0;

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = inflated[rowStart];
    for (let i = 0; i < stride; i++) {
      const x = inflated[rowStart + 1 + i];
      const a = i >= bpp ? curr[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (x + pr) & 0xff;
      }
      curr[i] = val;
    }
    for (let px = 0; px < width; px++) {
      const r = curr[px * bpp];
      const g = bpp >= 3 ? curr[px * bpp + 1] : r;
      const bl = bpp >= 3 ? curr[px * bpp + 2] : r;
      if (r < 230 || g < 230 || bl < 230) nonWhitePixels += 1;
    }
    prev.set(curr);
  }

  expect(nonWhitePixels).toBeGreaterThan(500);
  return { width, height, nonWhitePixels };
}

describe('PDF renderer + Turkish glyph verification (pdf-lib, pdfjs-dist, Poppler)', () => {
  it('embeds Noto Sans (/FontFile2), reloads cleanly, extracts exact Turkish glyphs via pdfjs-dist & Poppler pdftotext, and renders non-blank via pdftoppm', async () => {
    const { fs, path, os, zlib, cp, env } = await loadNodeBuiltins();
    const webRoot = decodeURIComponent(new URL('../../../', import.meta.url).pathname);
    const fontsDir = path.join(webRoot, 'public/fonts');

    const fonts: FontBytes = {
      regular: new Uint8Array(fs.readFileSync(path.join(fontsDir, 'NotoSans-Regular.ttf'))),
      bold: new Uint8Array(fs.readFileSync(path.join(fontsDir, 'NotoSans-Bold.ttf'))),
    };

    const pngBytes = makeSyntheticPng(zlib);
    const blobs = new Map<string, BinaryImageEntry>([
      ['blob-q1', { bytes: pngBytes, mime: 'image/png' }],
      ['blob-s1', { bytes: pngBytes, mime: 'image/png' }],
    ]);

    const items = [
      makeSampleQuestion('q-tr-1', `Türkçe karakter testi: ${TURKISH_SAMPLE}`),
      makeSampleQuestion('q-tr-2', 'İkinci soru — öğleden sonra ışıltılı şafak vakti.'),
    ];

    const config: BookConfig = {
      ...DEFAULT_BOOK_CONFIG,
      title: TURKISH_SAMPLE,
      subtitle: 'TYT–AYT Kişisel Hata ve Tekrar Fasikülü',
      author: 'Şeyma Işık Öğrenci',
      cover: 'minimal',
      columns: 2,
      mode: 'calisma',
      answerKey: 'page_footer_rotated',
      solutions: 'book_end',
      toc: true,
    };

    const result = await renderBookPdf(items, config, blobs, fonts, {
      generatedAt: new Date('2026-11-26T10:00:00Z').getTime(),
    });

    // 1. Valid PDF reloadable by pdf-lib & exact page count
    expect(result.bytes.byteLength).toBeGreaterThan(10_000);
    const reloaded = await PDFDocument.load(result.bytes);
    expect(reloaded.getPageCount()).toBe(result.pageCount);
    expect(result.pageCount).toBeGreaterThanOrEqual(4);

    // 2. Embedded TrueType font check (/FontFile2 present in PDF bytes + reloaded object graph)
    const rawLatin1 = new TextDecoder('latin1').decode(result.bytes);
    expect(rawLatin1).toContain('/FontFile2');
    const hasFontFile2Obj = reloaded.context
      .enumerateIndirectObjects()
      .some(([, obj]) => obj.toString().includes('/FontFile2'));
    expect(hasFontFile2Obj).toBe(true);

    // 3. Turkish glyph extraction via pdfjs-dist legacy build in Node
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(result.bytes),
      useSystemFonts: false,
      disableFontFace: true,
    });
    const doc = await loadingTask.promise;
    expect(doc.numPages).toBe(result.pageCount);

    let extractedPdfJs = '';
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      extractedPdfJs += tc.items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
    }
    await doc.destroy();

    const normalizedPdfJs = extractedPdfJs.replace(/\s+/g, ' ');
    expect(normalizedPdfJs).toContain(TURKISH_SAMPLE);
    expect(normalizedPdfJs).toContain('İÇİNDEKİLER');
    expect(normalizedPdfJs).toContain('ÇÖZÜMLER VE NOTLAR');
    expect(normalizedPdfJs).toContain('CEVAP ANAHTARI');

    // 4. Poppler pdftotext & pdftoppm -r 60 verification (portable macOS bundle or system poppler-utils)
    const popplerRoot =
      env.POPPLER ||
      '/Users/tahay/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler';
    const pdftotextBin =
      [
        path.join(popplerRoot, 'poppler/bin/pdftotext'),
        '/usr/bin/pdftotext',
        '/opt/homebrew/bin/pdftotext',
        '/usr/local/bin/pdftotext',
      ].find((p) => fs.existsSync(p)) || '';
    const pdftoppmBin =
      [
        path.join(popplerRoot, 'bin/pdftoppm'),
        path.join(popplerRoot, 'poppler/bin/pdftoppm'),
        '/usr/bin/pdftoppm',
        '/opt/homebrew/bin/pdftoppm',
        '/usr/local/bin/pdftoppm',
      ].find((p) => fs.existsSync(p)) || '';
    const popplerLib = path.join(popplerRoot, 'poppler/lib');

    expect(pdftotextBin.length > 0 && fs.existsSync(pdftotextBin)).toBe(true);
    expect(pdftoppmBin.length > 0 && fs.existsSync(pdftoppmBin)).toBe(true);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-pdf-test-'));
    try {
      const pdfPath = path.join(tmpDir, 'turkish-book.pdf');
      fs.writeFileSync(pdfPath, result.bytes);

      const childEnv = fs.existsSync(popplerLib)
        ? { ...env, DYLD_FALLBACK_LIBRARY_PATH: popplerLib }
        : { ...env };

      const popplerText = cp.execFileSync(pdftotextBin, [pdfPath, '-'], {
        encoding: 'utf8',
        env: childEnv,
      });
      expect(popplerText).toContain(TURKISH_SAMPLE);
      expect(popplerText).toContain('ğüşıİöç');
      expect(popplerText).toContain('ĞÜŞIÖÇ');
      expect(popplerText).toContain('İÇİNDEKİLER');

      const outPrefix = path.join(tmpDir, 'page');
      cp.execFileSync(pdftoppmBin, ['-r', '60', '-png', '-f', '1', '-l', '1', pdfPath, outPrefix], {
        env: childEnv,
      });

      const renderedFiles = fs
        .readdirSync(tmpDir)
        .filter((f: string) => f.startsWith('page') && f.endsWith('.png'));
      expect(renderedFiles.length).toBe(1);
      const pngStats = assertPngNonBlank(fs, zlib, path.join(tmpDir, renderedFiles[0]));
      expect(pngStats.nonWhitePixels).toBeGreaterThan(500);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('renders all 5 cover variants (minimal, band, osym, grid, none) and İnceleme inline mode without errors', async () => {
    const { fs, path, zlib } = await loadNodeBuiltins();
    const webRoot = decodeURIComponent(new URL('../../../', import.meta.url).pathname);
    const fontsDir = path.join(webRoot, 'public/fonts');

    const fonts: FontBytes = {
      regular: new Uint8Array(fs.readFileSync(path.join(fontsDir, 'NotoSans-Regular.ttf'))),
      bold: new Uint8Array(fs.readFileSync(path.join(fontsDir, 'NotoSans-Bold.ttf'))),
    };
    const pngBytes = makeSyntheticPng(zlib);
    const blobs = new Map<string, BinaryImageEntry>([
      ['blob-q1', { bytes: pngBytes, mime: 'image/png' }],
      ['blob-s1', { bytes: pngBytes, mime: 'image/png' }],
    ]);
    const items = [makeSampleQuestion('q-cov', 'Çözüm notu: ğüşıİöç')];

    for (const cover of ['minimal', 'band', 'osym', 'grid', 'none'] as const) {
      const res = await renderBookPdf(
        items,
        {
          ...DEFAULT_BOOK_CONFIG,
          title: `Kapak Testi (${cover}) — ğüşıİöç`,
          cover,
          mode: cover === 'none' ? 'inceleme' : 'calisma',
          solutions: cover === 'none' ? 'inline' : 'none',
          answerKey: cover === 'grid' ? 'section_end' : 'book_end',
          toc: cover !== 'none',
        },
        blobs,
        fonts,
        { tonerSaver: cover === 'none' },
      );
      const doc = await PDFDocument.load(res.bytes);
      expect(doc.getPageCount()).toBe(res.pageCount);
    }
  });
});
