import { describe, expect, it } from 'vitest';
import {
  detectQuad,
  enhanceImage,
  orderQuad,
  suggestQuestionBoxesFromRGBA,
  warpPerspective,
} from '../../../src/cv';
import { decodePngRGBA } from './pngHelper';

interface NodeFsSubset {
  readFileSync(path: string): Uint8Array;
}

async function readFixture(name: string): Promise<Uint8Array> {
  const modName = `node:${'fs'}`;
  const fs = (await import(/* @vite-ignore */ modName)) as NodeFsSubset;
  const cwd = (globalThis as { process?: { cwd(): string } }).process?.cwd() ?? '.';
  return new Uint8Array(fs.readFileSync(`${cwd}/tests/fixtures/${name}`));
}

describe('CV end-to-end pipeline on PNG fixtures', () => {
  it('detects corners, warps, cleans B&W, and segments skewed-exam-page.png into 6 questions', async () => {
    const bytes = await readFixture('skewed-exam-page.png');
    const metaBytes = await readFixture('fixtures-meta.json');
    const meta = JSON.parse(new TextDecoder().decode(metaBytes)) as {
      skewedExamPage: {
        width: number;
        height: number;
        corners: { x: number; y: number }[];
      };
    };

    const img = decodePngRGBA(bytes);
    expect(img.w).toBe(meta.skewedExamPage.width);
    expect(img.h).toBe(meta.skewedExamPage.height);

    // 1. Detect document corners
    const det = detectQuad(img);
    expect(det.isFallback).toBe(false);
    expect(det.confidence).toBeGreaterThanOrEqual(0.35);

    const diag = Math.hypot(img.w, img.h);
    const detected = orderQuad(det.quad);
    const expected = orderQuad(meta.skewedExamPage.corners);
    for (let i = 0; i < 4; i++) {
      const err = Math.hypot(detected[i].x - expected[i].x, detected[i].y - expected[i].y);
      expect(err).toBeLessThan(diag * 0.02);
    }

    // 2. Perspective warp
    const warped = warpPerspective(img, detected);
    expect(warped.w).toBeGreaterThan(400);
    expect(warped.h).toBeGreaterThan(500);

    // 3. B&W shadow cleaning
    const bw = enhanceImage(warped, 'bw');
    let whiteCount = 0;
    for (let i = 0; i < bw.w * bw.h; i++) {
      if (bw.d[i << 2] > 200) whiteCount++;
    }
    expect(whiteCount / (bw.w * bw.h)).toBeGreaterThan(0.75);

    // 4. Question segmentation
    const boxes = suggestQuestionBoxesFromRGBA(bw);
    expect(boxes.length).toBe(6);
  });

  it('decodes sample-question.png and shadowed-page.png fixtures cleanly', async () => {
    const qBytes = await readFixture('sample-question.png');
    const qImg = decodePngRGBA(qBytes);
    expect(qImg.w).toBe(800);
    expect(qImg.h).toBe(520);

    const sBytes = await readFixture('shadowed-page.png');
    const sImg = decodePngRGBA(sBytes);
    const cleaned = enhanceImage(sImg, 'bw');
    const boxes = suggestQuestionBoxesFromRGBA(cleaned);
    expect(boxes.length).toBe(6);
  });
});
