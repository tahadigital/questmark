import type { CleanMode, Point, Quad } from '../core/types';

export type { CleanMode, Point, Quad };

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

export type Mat3 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export type EnhanceMode = CleanMode | 'magic';

export interface QuestionBox {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
}

export interface DetectQuadResult {
  quad: Quad;
  confidence: number;
  isFallback: boolean;
}

export interface DetectDocumentResult {
  quad: Quad;
  confidence: number;
  srcW: number;
  srcH: number;
  isFallback?: boolean;
}

export type CvWorkerRequest =
  | {
      id: number;
      cmd: 'detect';
      w: number;
      h: number;
      buffer: ArrayBuffer;
    }
  | {
      id: number;
      cmd: 'process';
      w: number;
      h: number;
      buffer: ArrayBuffer;
      quad: Quad | null;
      rotation: 0 | 90 | 180 | 270;
      mode: EnhanceMode;
      maxOutWidth?: number;
    }
  | {
      id: number;
      cmd: 'segment';
      w: number;
      h: number;
      buffer: ArrayBuffer;
    };

export type CvWorkerResponse =
  | {
      id: number;
      ok: true;
      cmd: 'detect';
      quad: Quad;
      confidence: number;
      isFallback: boolean;
    }
  | {
      id: number;
      ok: true;
      cmd: 'process';
      w: number;
      h: number;
      buffer: ArrayBuffer;
    }
  | {
      id: number;
      ok: true;
      cmd: 'segment';
      boxes: QuestionBox[];
    }
  | {
      id: number;
      ok: false;
      error: string;
    };
