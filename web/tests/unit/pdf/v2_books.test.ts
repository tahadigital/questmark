// @vitest-environment node
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { BookConfig, Question } from '../../../src/core/types';
import {
  DEFAULT_BOOK_CONFIG,
  planBookLayout,
  renderBookPdf,
  type BinaryImageEntry,
  type FontBytes,
  type LayoutQuestionInput,
} from '../../../src/pdf';

const TURKISH_SAMPLE = 'Altın Kural — ğüşıİöç ĞÜŞIÖÇ';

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
  ihdr[9] = 2;

  const raw = new Uint8Array((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (width * 3 + 1);
    raw[rowOff] = 0;
    for (let x = 0; x < width; x++) {
      const p = rowOff + 1 + x * 3;
      const isInk = x > 8 && x < width - 8 && y > 8 && y < 16;
      raw[p] = isInk ? 30 : 250;
      raw[p + 1] = isInk ? 34 : 249;
      raw[p + 2] = isInk ? 39 : 245;
    }
  }
  const compressed = new Uint8Array(zlib.deflateSync(raw));
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return concatUint8([sig, chunk('IHDR', ihdr), chunk('IDAT', compressed), chunk('IEND', new Uint8Array(0))]);
}

function makeItem(
  idx: number,
  overrides: Partial<Question> = {},
  aiTakeaway?: string | null,
): LayoutQuestionInput {
  const now = new Date('2026-11-30T10:00:00Z').getTime();
  const q: Question = {
    id: `v2-q-${idx}`,
    createdAt: now - idx * 3600_000,
    updatedAt: now,
    deletedAt: null,
    exam: idx % 2 === 0 ? 'TYT' : 'AYT',
    subjectId: idx % 2 === 0 ? 'tyt-mat' : 'ayt-fiz',
    topicId: idx % 2 === 0 ? 'tyt-mat-sayi-kesir-problemleri' : 'ayt-fiz-atislar',
    intent: idx % 2 === 0 ? 'kalip_tuzak' : 'yanlis',
    denemeId: null,
    questionNo: idx + 1,
    source: 'Özdebir TG-4',
    imageIds: ['blob-q'],
    solutionImageIds: [],
    audioNoteId: null,
    correctAnswer: (['A', 'B', 'C', 'D', 'E'] as const)[idx % 5],
    userAnswer: 'A',
    note: `Kişisel not ${idx + 1}: İşlem kontrolü yap.`,
    aiNote: '',
    goldenRule:
      idx === 0
        ? `${TURKISH_SAMPLE}: Kalanın kesrini alırken EKOK tabanı seç.`
        : `Kural ${idx + 1}: Eğik atışta yatay hız sabit kalır, düşey hız yerçekimi ile değişir.`,
    tags: ['tuzak', 'hızlı-çözüm'],
    errorTypes: ['dikkat', 'kavram'],
    difficulty: 3,
    bookmarked: 1,
    stuckCount: 1,
    favorite: 0,
    archived: 0,
    srs: {
      due: now,
      stability: 3,
      difficulty: 5,
      elapsedDays: 1,
      scheduledDays: 3,
      reps: 1,
      lapses: 0,
      state: 2,
      lastReview: now - 86400_000,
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
    ...overrides,
  };
  return {
    question: q,
    imageDims: [{ width: 640, height: 400 }],
    solutionDims: [],
    denemeName: 'Özdebir TYT TG-4',
    aiTakeaway: aiTakeaway ?? null,
  };
}

async function extractPdfJsText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    disableFontFace: true,
  }).promise;
  let out = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    out += tc.items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
  }
  await doc.destroy();
  return out.replace(/\s+/g, ' ');
}

function extractPopplerText(
  fs: NodeFs,
  path: NodePath,
  os: NodeOs,
  cp: NodeChildProcess,
  env: Record<string, string | undefined>,
  bytes: Uint8Array,
  filename: string,
): string {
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
  const popplerLib = path.join(popplerRoot, 'poppler/lib');
  expect(pdftotextBin.length > 0 && fs.existsSync(pdftotextBin)).toBe(true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-v2-pdf-'));
  try {
    const pdfPath = path.join(tmpDir, filename);
    fs.writeFileSync(pdfPath, bytes);
    const childEnv = fs.existsSync(popplerLib)
      ? { ...env, DYLD_FALLBACK_LIBRARY_PATH: popplerLib }
      : { ...env };
    return cp.execFileSync(pdftotextBin, [pdfPath, '-'], {
      encoding: 'utf8',
      env: childEnv,
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe('Kitap Atölyesi v2 — BrandMark Covers, ÖSYM Optic Form, Golden Rules Appendix & Pocket Rules PDF', () => {
  it('places Questmark geometric BrandMark on all cover variants and paginates large Optic Forms cleanly', () => {
    const items = Array.from({ length: 4 }, (_, i) => makeItem(i));
    for (const cover of ['minimal', 'band', 'osym', 'grid', 'none'] as const) {
      const plan = planBookLayout(items, {
        ...DEFAULT_BOOK_CONFIG,
        title: `Kapak Marka Testi (${cover})`,
        cover,
        toc: false,
      });
      const firstBoxes = plan.pages[0].boxes;
      expect(firstBoxes.some((b) => b.kind === 'brand_mark')).toBe(true);
    }

    // 85 questions on A4 Optic Form (75/page capacity) -> 2 optic_form pages
    const manyItems = Array.from({ length: 85 }, (_, i) => makeItem(i));
    const opticPlan = planBookLayout(manyItems, {
      ...DEFAULT_BOOK_CONFIG,
      title: 'Büyük Optik Deneme',
      cover: 'none',
      toc: false,
      columns: 2,
      answerKey: 'none',
      includeOpticForm: true,
    });
    const opticPages = opticPlan.pages.filter((p) => p.kind === 'optic_form');
    expect(opticPages.length).toBe(2);
    // Every question 1..85 should have 5 bubbles (425 circles total)
    const circleCount = opticPages.reduce(
      (sum, p) => sum + p.boxes.filter((b) => b.kind === 'circle').length,
      0,
    );
    expect(circleCount).toBe(85 * 5);
  });

  it('renders standard book with ÖSYM Optic Form + Golden Rules Appendix — valid %PDF-, /FontFile2, pdfjs-dist & Poppler Turkish UTF-8', async () => {
    const { fs, path, os, zlib, cp, env } = await loadNodeBuiltins();
    const webRoot = decodeURIComponent(new URL('../../../', import.meta.url).pathname);
    const fontsDir = path.join(webRoot, 'public/fonts');

    const fonts: FontBytes = {
      regular: new Uint8Array(fs.readFileSync(path.join(fontsDir, 'NotoSans-Regular.ttf'))),
      bold: new Uint8Array(fs.readFileSync(path.join(fontsDir, 'NotoSans-Bold.ttf'))),
    };
    const pngBytes = makeSyntheticPng(zlib);
    const blobs = new Map<string, BinaryImageEntry>([['blob-q', { bytes: pngBytes, mime: 'image/png' }]]);

    const items = [
      makeItem(0),
      makeItem(1),
      makeItem(
        2,
        { goldenRule: undefined, subjectId: 'tyt-turkce', topicId: 'tyt-turkce-yazim-kurallari' },
        'AI Rehber Kuralı: "Şey" sözcüğü her zaman ayrı yazılır (ğüşıİöç).',
      ),
    ];

    const config: BookConfig = {
      ...DEFAULT_BOOK_CONFIG,
      title: `ÖSYM Fasikül v2 — ${TURKISH_SAMPLE}`,
      subtitle: 'Optik Form ve Altın Kurallar Ekli Çalışma Kitabı',
      author: 'Şeyma Işık',
      cover: 'band',
      columns: 2,
      toc: true,
      answerKey: 'book_end',
      includeOpticForm: true,
      includeGoldenRulesAppendix: true,
    };

    const res = await renderBookPdf(items, config, blobs, fonts, {
      generatedAt: new Date('2026-11-30T10:00:00Z').getTime(),
    });

    // Header & PDF reload
    expect(new TextDecoder('ascii').decode(res.bytes.subarray(0, 5))).toBe('%PDF-');
    const reloaded = await PDFDocument.load(res.bytes);
    expect(reloaded.getPageCount()).toBe(res.pageCount);

    // Must contain golden_rules & optic_form pages and accurate TOC refs
    expect(res.plan.pages.some((p) => p.kind === 'golden_rules')).toBe(true);
    expect(res.plan.pages.some((p) => p.kind === 'optic_form')).toBe(true);
    const pageNoSet = new Set(res.plan.pages.map((p) => p.pageNo));
    for (const tocEntry of res.plan.toc) {
      expect(pageNoSet.has(tocEntry.pageNo)).toBe(true);
    }

    // Embedded TrueType font check (/FontFile2)
    const rawLatin1 = new TextDecoder('latin1').decode(res.bytes);
    expect(rawLatin1).toContain('/FontFile2');

    // pdfjs-dist extraction
    const pdfJsText = await extractPdfJsText(res.bytes);
    expect(pdfJsText).toContain('ALTIN KURALLAR & KRİTİK NOTLAR EKİ');
    expect(pdfJsText).toContain('ÖSYM TİPİ OPTİK CEVAP FORMU');
    expect(pdfJsText).toContain('DOĞRU (D)');
    expect(pdfJsText).toContain('YANLIŞ (Y)');
    expect(pdfJsText).toContain('BOŞ (B)');
    expect(pdfJsText).toContain('TOPLAM NET');
    expect(pdfJsText).toContain('ğüşıİöç');
    expect(pdfJsText).toContain('ĞÜŞIÖÇ');
    expect(pdfJsText).toContain('"Şey" sözcüğü her zaman ayrı yazılır');

    // Poppler pdftotext extraction
    const popplerText = extractPopplerText(fs, path, os, cp, env, res.bytes, 'v2-optic-appendix.pdf');
    expect(popplerText).toContain('ÖSYM TİPİ OPTİK CEVAP FORMU');
    expect(popplerText).toContain('ALTIN KURALLAR & KRİTİK NOTLAR EKİ');
    expect(popplerText).toContain('DOĞRU (D)');
    expect(popplerText).toContain('YANLIŞ (Y)');
    expect(popplerText).toContain('BOŞ (B)');
    expect(popplerText).toContain('ğüşıİöç');
    expect(popplerText).toContain('ĞÜŞIÖÇ');
  });

  it('renders ultra-compact 2-column Son 48 Saat Cep Özet PDF (presetKind: pocket_rules) verified via pdfjs-dist & Poppler', async () => {
    const { fs, path, os, cp, env } = await loadNodeBuiltins();
    const webRoot = decodeURIComponent(new URL('../../../', import.meta.url).pathname);
    const fontsDir = path.join(webRoot, 'public/fonts');

    const fonts: FontBytes = {
      regular: new Uint8Array(fs.readFileSync(path.join(fontsDir, 'NotoSans-Regular.ttf'))),
      bold: new Uint8Array(fs.readFileSync(path.join(fontsDir, 'NotoSans-Bold.ttf'))),
    };

    const items = Array.from({ length: 8 }, (_, i) => makeItem(i));
    const config: BookConfig = {
      ...DEFAULT_BOOK_CONFIG,
      title: 'Son 48 Saat Cep Özet — ğüşıİöç ĞÜŞIÖÇ',
      subtitle: 'Altın Kurallar ve Kritik Tuzak Notları',
      cover: 'none',
      paper: 'A5',
      columns: 2,
      toc: false,
      presetKind: 'pocket_rules',
    };

    // Works with ZERO image blobs (pure typography pocket summary)
    const res = await renderBookPdf(items, config, new Map(), fonts, {
      generatedAt: new Date('2026-11-30T10:00:00Z').getTime(),
    });

    expect(new TextDecoder('ascii').decode(res.bytes.subarray(0, 5))).toBe('%PDF-');
    const reloaded = await PDFDocument.load(res.bytes);
    expect(reloaded.getPageCount()).toBe(res.pageCount);
    expect(res.plan.pages.every((p) => p.kind === 'pocket_rules')).toBe(true);
    expect(res.plan.pages[0].columnDividerX).toBeDefined();
    expect(res.plan.placements).toHaveLength(8);
    expect(new Set(res.plan.placements.map((p) => p.column)).size).toBe(2);

    // Embedded /FontFile2 check
    expect(new TextDecoder('latin1').decode(res.bytes)).toContain('/FontFile2');

    // pdfjs-dist Turkish UTF-8 check
    const pdfJsText = await extractPdfJsText(res.bytes);
    expect(pdfJsText).toContain('SON 48 SAAT CEP ÖZET');
    expect(pdfJsText).toContain('ğüşıİöç');
    expect(pdfJsText).toContain('ĞÜŞIÖÇ');
    expect(pdfJsText).toContain('EKOK tabanı seç');

    // Poppler pdftotext check
    const popplerText = extractPopplerText(fs, path, os, cp, env, res.bytes, 'v2-pocket-rules.pdf');
    expect(popplerText).toContain('SON 48 SAAT CEP ÖZET');
    expect(popplerText).toContain('ğüşıİöç');
    expect(popplerText).toContain('ĞÜŞIÖÇ');
    expect(popplerText).toContain('Kişisel Altın Kural');
  });
});
