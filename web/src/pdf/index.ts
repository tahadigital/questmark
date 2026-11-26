// Phase 0 compiling stub — owner: `books` worker (Phase 1)
import type { BookConfig, Question } from '../core/types';

export interface PdfRenderProgress {
  phase: 'images' | 'layout' | 'render';
  done: number;
  total: number;
}

export async function generateBookPdf(
  _questions: Question[],
  _config: BookConfig,
  _onProgress?: (p: PdfRenderProgress) => void,
): Promise<{ blob: Blob; pageCount: number }> {
  return {
    blob: new Blob(['%PDF-1.4\n%%EOF\n'], { type: 'application/pdf' }),
    pageCount: 1,
  };
}
