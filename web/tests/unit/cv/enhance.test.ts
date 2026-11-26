import { describe, expect, it } from 'vitest';
import { enhanceImage } from '../../../src/cv';
import { createBlankRGBA, drawQuestionBlock } from './pngHelper';

describe('CV document enhancement & shadow removal', () => {
  it('recovers >= 97% agreement with ground-truth mask under strong 40%->100% linear shadow gradient in B&W mode', () => {
    const W = 480;
    const H = 640;

    // Ground truth crisp white paper with dark text strokes
    const clean = createBlankRGBA(W, H, 255, 255, 255);
    drawQuestionBlock(clean, 30, 30, W - 60, 260, 1);
    drawQuestionBlock(clean, 30, 330, W - 60, 270, 2);

    // Record ground-truth binary mask (1 = paper/white, 0 = ink/black)
    const gtWhite = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      gtWhite[i] = clean.d[i << 2] > 128 ? 1 : 0;
    }

    // Apply strong linear illumination shadow gradient across page: 40% brightness on left -> 100% on right
    const shadowed = createBlankRGBA(W, H, 255, 255, 255);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const illum = 0.4 + 0.6 * (x / (W - 1));
        const idx = (y * W + x) << 2;
        shadowed.d[idx] = Math.round(clean.d[idx] * illum);
        shadowed.d[idx + 1] = Math.round(clean.d[idx + 1] * illum);
        shadowed.d[idx + 2] = Math.round(clean.d[idx + 2] * illum);
      }
    }

    const bw = enhanceImage(shadowed, 'bw');
    expect(bw.w).toBe(W);
    expect(bw.h).toBe(H);

    let agree = 0;
    let totalBg = 0;
    let recoveredBg = 0;
    for (let i = 0; i < W * H; i++) {
      const isWhite = bw.d[i << 2] >= 128 ? 1 : 0;
      if (isWhite === gtWhite[i]) agree++;
      if (gtWhite[i] === 1) {
        totalBg++;
        if (isWhite === 1) recoveredBg++;
      }
    }

    const overallAgreement = agree / (W * H);
    const whiteRecovery = recoveredBg / totalBg;

    expect(overallAgreement).toBeGreaterThanOrEqual(0.97);
    expect(whiteRecovery).toBeGreaterThanOrEqual(0.97);
  });

  it('supports original, enhanced/magic, and gray modes cleanly and flattens shadow variance', () => {
    const W = 240;
    const H = 300;
    const src = createBlankRGBA(W, H, 255, 255, 255);
    drawQuestionBlock(src, 20, 20, 200, 240, 3);

    // Apply linear shadow 50% -> 100%
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const illum = 0.5 + 0.5 * (x / (W - 1));
        const idx = (y * W + x) << 2;
        src.d[idx] = Math.round(src.d[idx] * illum);
        src.d[idx + 1] = Math.round(src.d[idx + 1] * illum);
        src.d[idx + 2] = Math.round(src.d[idx + 2] * illum);
      }
    }

    const orig = enhanceImage(src, 'original');
    expect(Array.from(orig.d)).toEqual(Array.from(src.d));

    const magic = enhanceImage(src, 'magic');
    const enhanced = enhanceImage(src, 'enhanced');
    expect(Array.from(magic.d)).toEqual(Array.from(enhanced.d));

    // Left paper margin (x=6, y=10) should be lifted close to bright white (> 210)
    const leftPaper = enhanced.d[(10 * W + 6) << 2];
    const rightPaper = enhanced.d[(10 * W + (W - 8)) << 2];
    expect(leftPaper).toBeGreaterThan(210);
    expect(rightPaper).toBeGreaterThan(220);

    const gray = enhanceImage(src, 'gray');
    expect(gray.d[0]).toBe(gray.d[1]);
    expect(gray.d[1]).toBe(gray.d[2]);
    expect(gray.d[(10 * W + 6) << 2]).toBeGreaterThan(210);
  });
});
