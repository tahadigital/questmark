import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  computeHomography,
  invert3x3,
  mat3Mul,
  orderQuad,
  quadOutputSize,
  type Quad,
} from '../../../src/cv';

describe('CV homography', () => {
  it('maps 4 corners with error < 1e-6 and inverse round-trips exactly', () => {
    const src: Quad = [
      { x: 112, y: 84 },
      { x: 740, y: 138 },
      { x: 692, y: 1015 },
      { x: 64, y: 942 },
    ];
    const dst: Quad = [
      { x: 0, y: 0 },
      { x: 640, y: 0 },
      { x: 640, y: 900 },
      { x: 0, y: 900 },
    ];

    const H = computeHomography(src, dst);
    const Hinv = invert3x3(H);

    // Corner forward accuracy < 1e-6
    for (let i = 0; i < 4; i++) {
      const mapped = applyHomography(H, src[i]);
      expect(Math.hypot(mapped.x - dst[i].x, mapped.y - dst[i].y)).toBeLessThan(1e-6);

      // Inverse corner accuracy < 1e-6
      const back = applyHomography(Hinv, dst[i]);
      expect(Math.hypot(back.x - src[i].x, back.y - src[i].y)).toBeLessThan(1e-6);
    }

    // Matrix product H * Hinv = I (up to scale)
    const prod = mat3Mul(H, Hinv);
    const s = prod[8];
    expect(Math.abs(prod[0] / s - 1)).toBeLessThan(1e-6);
    expect(Math.abs(prod[4] / s - 1)).toBeLessThan(1e-6);
    expect(Math.abs(prod[1] / s)).toBeLessThan(1e-6);
    expect(Math.abs(prod[2] / s)).toBeLessThan(1e-6);
    expect(Math.abs(prod[3] / s)).toBeLessThan(1e-6);
    expect(Math.abs(prod[5] / s)).toBeLessThan(1e-6);
    expect(Math.abs(prod[6] / s)).toBeLessThan(1e-6);
    expect(Math.abs(prod[7] / s)).toBeLessThan(1e-6);

    // Interior points round-trip
    const testPts = [
      { x: 350, y: 400 },
      { x: 520, y: 710 },
      { x: 210, y: 260 },
    ];
    for (const p of testPts) {
      const q = applyHomography(H, p);
      const back = applyHomography(Hinv, q);
      expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(1e-6);
    }
  });

  it('orders arbitrarily permuted corners into clockwise [TL, TR, BR, BL]', () => {
    const expected: Quad = [
      { x: 100, y: 80 },
      { x: 500, y: 120 },
      { x: 460, y: 720 },
      { x: 60, y: 680 },
    ];
    const permuted = [expected[2], expected[0], expected[3], expected[1]];
    const ordered = orderQuad(permuted);
    expect(ordered).toEqual(expected);
  });

  it('computes natural output size from opposite edge lengths and respects maxOutWidth', () => {
    const q: Quad = [
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    const sized = quadOutputSize(q, 2000);
    expect(sized.width).toBe(2000);
    expect(sized.height).toBe(2667);
  });
});
