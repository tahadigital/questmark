import { getBlob } from '../core/db/blobs';
import { db } from '../core/db/db';
import { Denemeler } from '../core/db/repos';
import type { BookConfig, Question } from '../core/types';
import type { FontBytes } from './fonts';
import type { ImageDim, LayoutPlan, LayoutQuestionInput } from './layout';
import type { PdfWorkerMessage, PdfWorkerRequest } from './pdf.worker';
import type { BinaryImageEntry, PdfRenderProgress } from './render';

export interface GenerateBookOptions {
  tonerSaver?: boolean;
  generatedAt?: number;
  answerUnderQuestion?: boolean;
  fonts?: FontBytes;
  forceMainThread?: boolean;
}

export interface GeneratedBookResult {
  blob: Blob;
  bytes: Uint8Array;
  pageCount: number;
  plan: LayoutPlan;
}

async function blobToBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Blob okunamadı'));
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buf);
}

/**
 * Downsamples & optionally converts image to grayscale (toner-saver mode)
 * when browser canvas APIs are available. Falls back cleanly in Node/Vitest.
 */
async function prepareImageBlob(
  blob: Blob,
  tonerSaver: boolean,
  maxSide: number,
): Promise<{ bytes: Uint8Array; mime: string; width: number | null; height: number | null }> {
  const origMime = blob.type || 'image/jpeg';

  // If no image decoding API (e.g. Node/jsdom), pass through raw bytes
  if (typeof createImageBitmap !== 'function') {
    return { bytes: await blobToBytes(blob), mime: origMime, width: null, height: null };
  }

  try {
    const bmp = await createImageBitmap(blob);
    const origW = bmp.width;
    const origH = bmp.height;
    const longest = Math.max(origW, origH);
    const needsResize = longest > maxSide;
    const needsReencode =
      tonerSaver ||
      needsResize ||
      (!origMime.includes('jpeg') && !origMime.includes('jpg') && !origMime.includes('png'));

    if (!needsReencode) {
      bmp.close?.();
      return { bytes: await blobToBytes(blob), mime: origMime, width: origW, height: origH };
    }

    const scale = needsResize ? maxSide / longest : 1;
    const w = Math.max(1, Math.round(origW * scale));
    const h = Math.max(1, Math.round(origH * scale));

    let outBlob: Blob | null = null;
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        if (tonerSaver) {
          ctx.filter = 'grayscale(100%) contrast(115%)';
        }
        ctx.drawImage(bmp, 0, 0, w, h);
        const targetMime = origMime.includes('png') && !tonerSaver ? 'image/png' : 'image/jpeg';
        outBlob = await canvas.convertToBlob({
          type: targetMime,
          quality: targetMime === 'image/jpeg' ? (tonerSaver ? 0.72 : 0.82) : undefined,
        });
      }
    } else if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        if (tonerSaver) {
          ctx.filter = 'grayscale(100%) contrast(115%)';
        }
        ctx.drawImage(bmp, 0, 0, w, h);
        const targetMime = origMime.includes('png') && !tonerSaver ? 'image/png' : 'image/jpeg';
        outBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), targetMime, targetMime === 'image/jpeg' ? (tonerSaver ? 0.72 : 0.82) : undefined),
        );
      }
    }

    bmp.close?.();
    if (outBlob) {
      return {
        bytes: await blobToBytes(outBlob),
        mime: outBlob.type || 'image/jpeg',
        width: w,
        height: h,
      };
    }
  } catch {
    // Fall back to original bytes if decode fails
  }

  return { bytes: await blobToBytes(blob), mime: origMime, width: null, height: null };
}

/**
 * Loads dimensions and deneme names from IndexedDB so LayoutPreview & PDF engine
 * share the exact same LayoutQuestionInput.
 */
export async function buildLayoutInputsFromDb(
  questions: Question[],
): Promise<{ items: LayoutQuestionInput[]; denemeNames: Map<string, string> }> {
  const denemeler = await Denemeler.list();
  const denemeNames = new Map(denemeler.map((d) => [d.id, d.name]));

  const blobIds = new Set<string>();
  for (const q of questions) {
    for (const id of q.imageIds) blobIds.add(id);
    for (const id of q.solutionImageIds) blobIds.add(id);
  }

  const dimMap = new Map<string, ImageDim>();
  await Promise.all(
    Array.from(blobIds).map(async (id) => {
      const rec = await getBlob(id);
      if (rec && rec.width && rec.height) {
        dimMap.set(id, { width: rec.width, height: rec.height });
      }
    }),
  );

  const items: LayoutQuestionInput[] = questions.map((q) => ({
    question: q,
    imageDims: q.imageIds.map((id) => dimMap.get(id) ?? { width: 840, height: 520 }),
    solutionDims: q.solutionImageIds.map((id) => dimMap.get(id) ?? { width: 840, height: 420 }),
    denemeName: q.denemeId ? (denemeNames.get(q.denemeId) ?? null) : null,
  }));

  return { items, denemeNames };
}

let workerReqSeq = 1;

function runInPdfWorker(
  payload: Omit<PdfWorkerRequest, 'id'>,
  onProgress?: (p: PdfRenderProgress) => void,
): Promise<{ bytes: Uint8Array; pageCount: number; plan: LayoutPlan }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' });
    const reqId = workerReqSeq++;

    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent<PdfWorkerMessage>) => {
      const msg = event.data;
      if (msg.id !== reqId) return;
      if (msg.type === 'progress') {
        onProgress?.(msg.progress);
      } else if (msg.type === 'done') {
        cleanup();
        resolve({ bytes: msg.bytes, pageCount: msg.pageCount, plan: msg.plan });
      } else if (msg.type === 'error') {
        cleanup();
        reject(new Error(msg.message));
      }
    };

    worker.onerror = (err) => {
      cleanup();
      reject(new Error(err.message || 'PDF worker hatası'));
    };

    const req: PdfWorkerRequest = { id: reqId, ...payload };
    worker.postMessage(req);
  });
}

/**
 * Generates a Turkish-safe PDF book from selected Question records and BookConfig.
 * Runs in an ES module Web Worker in the browser, with automatic main-thread fallback in Node/Vitest.
 */
export async function generateBookPdf(
  questions: Question[],
  config: BookConfig,
  onProgress?: (p: PdfRenderProgress) => void,
  options: GenerateBookOptions = {},
): Promise<GeneratedBookResult> {
  const tonerSaver = Boolean(options.tonerSaver);
  const maxSide = config.columns === 2 ? 1100 : 1650;

  // 1. Collect all referenced blob IDs + AI takeaways for golden rules
  const denemeler = await Denemeler.list();
  const denemeNames = new Map(denemeler.map((d) => [d.id, d.name]));

  const aiTakeawayByQ = new Map<string, string>();
  try {
    const aiPacks = await db.aiCache.toArray();
    const newestByQ = new Map<string, { createdAt: number; takeaway: string }>();
    for (const pack of aiPacks) {
      const takeaway = pack.takeaway?.trim();
      if (!takeaway) continue;
      const prev = newestByQ.get(pack.questionId);
      if (!prev || pack.createdAt > prev.createdAt) {
        newestByQ.set(pack.questionId, { createdAt: pack.createdAt, takeaway });
      }
    }
    for (const [qid, entry] of newestByQ.entries()) {
      aiTakeawayByQ.set(qid, entry.takeaway);
    }
  } catch {
    // Graceful fallback if aiCache store unavailable
  }

  const isPocketRules = config.presetKind === 'pocket_rules';
  const blobIds = new Set<string>();
  if (!isPocketRules) {
    for (const q of questions) {
      for (const id of q.imageIds) blobIds.add(id);
      if (config.solutions !== 'none') {
        for (const id of q.solutionImageIds) blobIds.add(id);
      }
    }
  }

  const blobEntries: { id: string; bytes: Uint8Array; mime: string }[] = [];
  const blobMap = new Map<string, BinaryImageEntry>();
  const dimMap = new Map<string, ImageDim>();

  const blobIdList = Array.from(blobIds);
  const totalBlobs = Math.max(1, blobIdList.length);
  onProgress?.({ phase: 'images', done: 0, total: totalBlobs });

  for (let i = 0; i < blobIdList.length; i++) {
    const id = blobIdList[i];
    const rec = await getBlob(id);
    if (rec) {
      const prepared = await prepareImageBlob(rec.data, tonerSaver, maxSide);
      blobEntries.push({ id, bytes: prepared.bytes, mime: prepared.mime });
      blobMap.set(id, { bytes: prepared.bytes, mime: prepared.mime });
      const w = prepared.width ?? rec.width ?? 840;
      const h = prepared.height ?? rec.height ?? 520;
      dimMap.set(id, { width: w, height: h });
    }
    onProgress?.({ phase: 'images', done: i + 1, total: totalBlobs });
  }
  if (blobIdList.length === 0) {
    onProgress?.({ phase: 'images', done: 1, total: 1 });
  }

  const items: LayoutQuestionInput[] = questions.map((q) => ({
    question: q,
    imageDims: q.imageIds.map((id) => dimMap.get(id) ?? { width: 840, height: 520 }),
    solutionDims: q.solutionImageIds.map((id) => dimMap.get(id) ?? { width: 840, height: 420 }),
    denemeName: q.denemeId ? (denemeNames.get(q.denemeId) ?? null) : null,
    aiTakeaway: aiTakeawayByQ.get(q.id) ?? null,
  }));

  const { loadNotoSansFonts } = await import('./fonts');
  const fonts = await loadNotoSansFonts(options.fonts);

  // 2. Render in Web Worker when available in browser, else main thread
  const canUseWorker =
    !options.forceMainThread &&
    typeof Worker !== 'undefined' &&
    typeof window !== 'undefined' &&
    typeof window.document !== 'undefined';

  let result: { bytes: Uint8Array; pageCount: number; plan: LayoutPlan };
  if (canUseWorker) {
    try {
      result = await runInPdfWorker(
        {
          items,
          config,
          blobs: blobEntries,
          fonts,
          tonerSaver,
          generatedAt: options.generatedAt,
          answerUnderQuestion: options.answerUnderQuestion,
        },
        onProgress,
      );
    } catch {
      // Seamless fallback to main thread if worker fails to boot (e.g., restricted WebView)
      const { renderBookPdf } = await import('./render');
      result = await renderBookPdf(items, config, blobMap, fonts, {
        tonerSaver,
        generatedAt: options.generatedAt,
        answerUnderQuestion: options.answerUnderQuestion,
        onProgress,
      });
    }
  } else {
    const { renderBookPdf } = await import('./render');
    result = await renderBookPdf(items, config, blobMap, fonts, {
      tonerSaver,
      generatedAt: options.generatedAt,
      answerUnderQuestion: options.answerUnderQuestion,
      onProgress,
    });
  }

  const copy = new Uint8Array(result.bytes.length);
  copy.set(result.bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  return {
    blob,
    bytes: result.bytes,
    pageCount: result.pageCount,
    plan: result.plan,
  };
}
