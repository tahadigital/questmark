/// <reference lib="webworker" />
import type { BookConfig } from '../core/types';
import type { FontBytes } from './fonts';
import type { LayoutPlan, LayoutQuestionInput } from './layout';
import { renderBookPdf, type BinaryImageEntry, type PdfRenderProgress } from './render';

export interface PdfWorkerRequest {
  id: number;
  items: LayoutQuestionInput[];
  config: BookConfig;
  blobs: { id: string; bytes: Uint8Array; mime: string }[];
  fonts: FontBytes;
  tonerSaver?: boolean;
  generatedAt?: number;
  answerUnderQuestion?: boolean;
}

export type PdfWorkerMessage =
  | { id: number; type: 'progress'; progress: PdfRenderProgress }
  | { id: number; type: 'done'; bytes: Uint8Array; pageCount: number; plan: LayoutPlan }
  | { id: number; type: 'error'; message: string };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
  const req = event.data;
  try {
    const blobMap = new Map<string, BinaryImageEntry>();
    for (const b of req.blobs) {
      blobMap.set(b.id, { bytes: b.bytes, mime: b.mime });
    }

    const res = await renderBookPdf(req.items, req.config, blobMap, req.fonts, {
      tonerSaver: req.tonerSaver,
      generatedAt: req.generatedAt,
      answerUnderQuestion: req.answerUnderQuestion,
      onProgress: (progress) => {
        const msg: PdfWorkerMessage = { id: req.id, type: 'progress', progress };
        ctx.postMessage(msg);
      },
    });

    const outBuf = res.bytes.slice();
    const doneMsg: PdfWorkerMessage = {
      id: req.id,
      type: 'done',
      bytes: outBuf,
      pageCount: res.pageCount,
      plan: res.plan,
    };
    ctx.postMessage(doneMsg, [outBuf.buffer]);
  } catch (err) {
    const msg: PdfWorkerMessage = {
      id: req.id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
    ctx.postMessage(msg);
  }
};
