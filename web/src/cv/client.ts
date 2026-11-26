import { encode, loadBitmap, toImageData } from '../core/image/imageUtils';
import type { CleanMode, Quad } from '../core/types';
import { detectQuad } from './edges';
import { enhanceImage } from './enhance';
import { suggestQuestionBoxesFromRGBA } from './segment';
import type {
  CvWorkerRequest,
  CvWorkerResponse,
  DetectDocumentResult,
  EnhanceMode,
  QuestionBox,
  RGBA,
} from './types';
import { rotateRGBA, warpPerspective } from './warp';

const MAX_PROCESSING_SIDE = 3000;

interface PendingCall {
  resolve: (resp: CvWorkerResponse) => void;
  reject: (err: Error) => void;
}

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<number, PendingCall>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    const w = new Worker(new URL('./cv.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<CvWorkerResponse>) => {
      const resp = ev.data;
      const call = pending.get(resp.id);
      if (!call) return;
      pending.delete(resp.id);
      if (resp.ok) {
        call.resolve(resp);
      } else {
        call.reject(new Error(resp.error));
      }
    };
    w.onerror = (err) => {
      workerFailed = true;
      worker = null;
      const error = new Error(err.message || 'CV Worker failed');
      for (const call of pending.values()) {
        call.reject(error);
      }
      pending.clear();
    };
    worker = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

export function terminateCvWorker(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  for (const call of pending.values()) {
    call.reject(new Error('CV Worker terminated'));
  }
  pending.clear();
}

function callWorker(req: CvWorkerRequest, transfer: Transferable[]): Promise<CvWorkerResponse> {
  const w = getWorker();
  if (!w) {
    return Promise.reject(new Error('Worker unavailable'));
  }
  return new Promise<CvWorkerResponse>((resolve, reject) => {
    pending.set(req.id, { resolve, reject });
    try {
      w.postMessage(req, transfer);
    } catch (err) {
      pending.delete(req.id);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

async function decodeBlobToRGBA(
  img: Blob,
  maxSide = MAX_PROCESSING_SIDE,
): Promise<{ rgba: RGBA; srcW: number; srcH: number }> {
  const bmp = await loadBitmap(img);
  try {
    const srcW = bmp.width;
    const srcH = bmp.height;
    const imgData = await toImageData(bmp, maxSide);
    return {
      rgba: { w: imgData.width, h: imgData.height, d: imgData.data },
      srcW,
      srcH,
    };
  } finally {
    bmp.close?.();
  }
}

function rgbaToImageData(rgba: RGBA): ImageData {
  if (typeof ImageData !== 'undefined') {
    const copy = new Uint8ClampedArray(rgba.d.length);
    copy.set(rgba.d);
    return new ImageData(copy, rgba.w, rgba.h);
  }
  return { width: rgba.w, height: rgba.h, data: rgba.d, colorSpace: 'srgb' } as ImageData;
}

/**
 * Pure synchronous processing helper (also used as main-thread fallback when Web Worker is unavailable).
 */
export function processPageRGBA(
  src: RGBA,
  quad: Quad | null,
  rotation: 0 | 90 | 180 | 270,
  mode: EnhanceMode,
  opts?: { maxOutWidth?: number },
): RGBA {
  let cur: RGBA = src;
  if (quad) {
    cur = warpPerspective(cur, quad, { maxOutWidth: opts?.maxOutWidth ?? 2000 });
  }
  if (rotation !== 0) {
    cur = rotateRGBA(cur, rotation);
  }
  return enhanceImage(cur, mode);
}

/**
 * Detect the document page quadrilateral in an image Blob.
 * Returns corners in the source image's natural pixel coordinates.
 */
export async function detectDocument(img: Blob): Promise<DetectDocumentResult> {
  const { rgba, srcW, srcH } = await decodeBlobToRGBA(img, 1200);
  const scaleX = srcW / rgba.w;
  const scaleY = srcH / rgba.h;

  let quad: Quad;
  let confidence: number;
  let isFallback: boolean;

  const w = getWorker();
  if (w) {
    try {
      const buf = rgba.d.slice().buffer as ArrayBuffer;
      const resp = await callWorker({ id: nextId++, cmd: 'detect', w: rgba.w, h: rgba.h, buffer: buf }, [buf]);
      if (resp.ok && resp.cmd === 'detect') {
        quad = resp.quad;
        confidence = resp.confidence;
        isFallback = resp.isFallback;
      } else {
        throw new Error('Unexpected CV worker response');
      }
    } catch {
      const res = detectQuad(rgba);
      quad = res.quad;
      confidence = res.confidence;
      isFallback = res.isFallback;
    }
  } else {
    const res = detectQuad(rgba);
    quad = res.quad;
    confidence = res.confidence;
    isFallback = res.isFallback;
  }

  const fullQuad: Quad = [
    { x: Math.round(quad[0].x * scaleX), y: Math.round(quad[0].y * scaleY) },
    { x: Math.round(quad[1].x * scaleX), y: Math.round(quad[1].y * scaleY) },
    { x: Math.round(quad[2].x * scaleX), y: Math.round(quad[2].y * scaleY) },
    { x: Math.round(quad[3].x * scaleX), y: Math.round(quad[3].y * scaleY) },
  ];

  return { quad: fullQuad, confidence, srcW, srcH, isFallback };
}

/**
 * Perspective-warp, rotate, and enhance a scanned page Blob.
 * Returns PNG for B&W (crisp & compact) and JPEG q0.85 for color/gray modes.
 */
export async function processPage(
  img: Blob,
  quad: Quad | null,
  rotation: 0 | 90 | 180 | 270,
  mode: CleanMode,
  opts?: { maxOutWidth?: number },
): Promise<Blob> {
  const { rgba, srcW, srcH } = await decodeBlobToRGBA(img, MAX_PROCESSING_SIDE);
  const scaleX = rgba.w / srcW;
  const scaleY = rgba.h / srcH;

  const scaledQuad: Quad | null = quad
    ? [
        { x: quad[0].x * scaleX, y: quad[0].y * scaleY },
        { x: quad[1].x * scaleX, y: quad[1].y * scaleY },
        { x: quad[2].x * scaleX, y: quad[2].y * scaleY },
        { x: quad[3].x * scaleX, y: quad[3].y * scaleY },
      ]
    : null;

  let outRgba: RGBA;
  const w = getWorker();
  if (w) {
    try {
      const buf = rgba.d.slice().buffer as ArrayBuffer;
      const resp = await callWorker(
        {
          id: nextId++,
          cmd: 'process',
          w: rgba.w,
          h: rgba.h,
          buffer: buf,
          quad: scaledQuad,
          rotation,
          mode,
          maxOutWidth: opts?.maxOutWidth ?? 2000,
        },
        [buf],
      );
      if (resp.ok && resp.cmd === 'process') {
        outRgba = { w: resp.w, h: resp.h, d: new Uint8ClampedArray(resp.buffer) };
      } else {
        throw new Error('Unexpected CV worker response');
      }
    } catch {
      outRgba = processPageRGBA(rgba, scaledQuad, rotation, mode, opts);
    }
  } else {
    outRgba = processPageRGBA(rgba, scaledQuad, rotation, mode, opts);
  }

  const mime = mode === 'bw' ? 'image/png' : 'image/jpeg';
  return await encode(rgbaToImageData(outRgba), mime, 0.85);
}

/**
 * Suggest question bounding boxes (in pixel coordinates of `page`) on a cleaned exam sheet.
 */
export async function suggestQuestionBoxes(page: Blob): Promise<QuestionBox[]> {
  const { rgba, srcW, srcH } = await decodeBlobToRGBA(page, 1800);
  const scaleX = srcW / rgba.w;
  const scaleY = srcH / rgba.h;

  let boxes: QuestionBox[];
  const w = getWorker();
  if (w) {
    try {
      const buf = rgba.d.slice().buffer as ArrayBuffer;
      const resp = await callWorker(
        { id: nextId++, cmd: 'segment', w: rgba.w, h: rgba.h, buffer: buf },
        [buf],
      );
      if (resp.ok && resp.cmd === 'segment') {
        boxes = resp.boxes;
      } else {
        throw new Error('Unexpected CV worker response');
      }
    } catch {
      boxes = suggestQuestionBoxesFromRGBA(rgba);
    }
  } else {
    boxes = suggestQuestionBoxesFromRGBA(rgba);
  }

  return boxes.map((b) => ({
    x: Math.round(b.x * scaleX),
    y: Math.round(b.y * scaleY),
    w: Math.round(b.w * scaleX),
    h: Math.round(b.h * scaleY),
    score: b.score,
  }));
}
