// Phase 0 compiling stub — owner: `scanner` worker (Phase 1)
import type { CleanMode, Quad } from '../core/types';

export interface Gray {
  w: number;
  h: number;
  d: Uint8Array;
}

export interface RGBA {
  w: number;
  h: number;
  d: Uint8ClampedArray;
}

export async function detectDocument(_img: Blob): Promise<{
  quad: Quad;
  confidence: number;
  srcW: number;
  srcH: number;
}> {
  return {
    quad: [
      { x: 40, y: 40 },
      { x: 960, y: 40 },
      { x: 960, y: 1360 },
      { x: 40, y: 1360 },
    ],
    confidence: 0,
    srcW: 1000,
    srcH: 1400,
  };
}

export async function processPage(
  img: Blob,
  _quad: Quad | null,
  _rotation: 0 | 90 | 180 | 270,
  _mode: CleanMode,
  _opts?: { maxOutWidth?: number },
): Promise<Blob> {
  return img;
}

export async function suggestQuestionBoxes(
  _page: Blob,
): Promise<{ x: number; y: number; w: number; h: number; score: number }[]> {
  return [];
}
