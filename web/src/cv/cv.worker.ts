/// <reference lib="webworker" />
import { detectQuad } from './edges';
import { enhanceImage } from './enhance';
import { suggestQuestionBoxesFromRGBA } from './segment';
import type { CvWorkerRequest, CvWorkerResponse, RGBA } from './types';
import { rotateRGBA, warpPerspective } from './warp';

function handleRequest(req: CvWorkerRequest): { resp: CvWorkerResponse; transfer?: Transferable[] } {
  const src: RGBA = {
    w: req.w,
    h: req.h,
    d: new Uint8ClampedArray(req.buffer),
  };

  if (req.cmd === 'detect') {
    const res = detectQuad(src);
    return {
      resp: {
        id: req.id,
        ok: true,
        cmd: 'detect',
        quad: res.quad,
        confidence: res.confidence,
        isFallback: res.isFallback,
      },
    };
  }

  if (req.cmd === 'process') {
    let cur: RGBA = src;
    if (req.quad) {
      cur = warpPerspective(cur, req.quad, { maxOutWidth: req.maxOutWidth ?? 2000 });
    }
    if (req.rotation !== 0) {
      cur = rotateRGBA(cur, req.rotation);
    }
    cur = enhanceImage(cur, req.mode);

    // Ensure a tight ArrayBuffer for transfer
    const outBuffer =
      cur.d.byteOffset === 0 && cur.d.byteLength === cur.d.buffer.byteLength
        ? (cur.d.buffer as ArrayBuffer)
        : (cur.d.slice().buffer as ArrayBuffer);

    return {
      resp: {
        id: req.id,
        ok: true,
        cmd: 'process',
        w: cur.w,
        h: cur.h,
        buffer: outBuffer,
      },
      transfer: [outBuffer],
    };
  }

  const boxes = suggestQuestionBoxesFromRGBA(src);
  return {
    resp: {
      id: req.id,
      ok: true,
      cmd: 'segment',
      boxes,
    },
  };
}

self.onmessage = (ev: MessageEvent<CvWorkerRequest>) => {
  const req = ev.data;
  try {
    const { resp, transfer } = handleRequest(req);
    if (transfer && transfer.length > 0) {
      self.postMessage(resp, transfer);
    } else {
      self.postMessage(resp);
    }
  } catch (err) {
    const resp: CvWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(resp);
  }
};
