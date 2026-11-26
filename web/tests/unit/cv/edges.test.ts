import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  computeHomography,
  detectQuad,
  orderQuad,
  type Quad,
} from '../../../src/cv';
import { createBlankRGBA, pointInConvexQuad } from './pngHelper';

describe('CV document quadrilateral detection', () => {
  it('detects a 17-degree rotated white document page on a textured dark background within 2% of diagonal', () => {
    const W = 600;
    const H = 800;
    const diag = Math.hypot(W, H); // 1000 px -> 2% = 20 px
    const img = createBlankRGBA(W, H, 45, 40, 36);

    // Add deterministic wood-grain/textured dark desk noise
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const grain =
          Math.sin(y * 0.14 + Math.sin(x * 0.03) * 3) * 14 +
          (((x * 37 + y * 91) % 19) - 9);
        const i = (y * W + x) << 2;
        img.d[i] = Math.max(10, Math.min(95, 52 + grain));
        img.d[i + 1] = Math.max(10, Math.min(90, 46 + grain));
        img.d[i + 2] = Math.max(10, Math.min(85, 40 + grain));
      }
    }

    // 17-degree rotated page centered in canvas
    const cx = W * 0.5;
    const cy = H * 0.5;
    const pageW = 360;
    const pageH = 510;
    const rad = (17 * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const rotPt = (lx: number, ly: number) => ({
      x: cx + lx * cos - ly * sin,
      y: cy + lx * sin + ly * cos,
    });

    const trueQuad: Quad = orderQuad([
      rotPt(-pageW / 2, -pageH / 2),
      rotPt(pageW / 2, -pageH / 2),
      rotPt(pageW / 2, pageH / 2),
      rotPt(-pageW / 2, pageH / 2),
    ]);

    // Render paper + printed horizontal text lines inside the rotated quad
    const canonQuad: Quad = [
      { x: 0, y: 0 },
      { x: pageW, y: 0 },
      { x: pageW, y: pageH },
      { x: 0, y: pageH },
    ];
    const Hinv = computeHomography(trueQuad, canonQuad);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!pointInConvexQuad({ x, y }, trueQuad)) continue;
        const cp = applyHomography(Hinv, { x, y });
        let shade = 242 - Math.round((cp.x / pageW) * 14);
        // Add simulated printed text lines inside margins
        if (
          cp.x > 30 &&
          cp.x < pageW - 30 &&
          cp.y > 40 &&
          cp.y < pageH - 40 &&
          Math.floor(cp.y) % 24 < 6 &&
          Math.floor(cp.x) % 14 < 10
        ) {
          shade = 35;
        }
        const i = (y * W + x) << 2;
        img.d[i] = shade;
        img.d[i + 1] = shade;
        img.d[i + 2] = shade - 3;
      }
    }

    const res = detectQuad(img);
    expect(res.isFallback).toBe(false);
    expect(res.confidence).toBeGreaterThanOrEqual(0.35);

    const detected = orderQuad(res.quad);
    for (let i = 0; i < 4; i++) {
      const err = Math.hypot(detected[i].x - trueQuad[i].x, detected[i].y - trueQuad[i].y);
      expect(err).toBeLessThan(diag * 0.02);
    }
  });

  it('returns safe 4% inset fallback with low confidence on uniform blank image', () => {
    const blank = createBlankRGBA(400, 600, 210, 210, 210);
    const res = detectQuad(blank);
    expect(res.isFallback).toBe(true);
    expect(res.confidence).toBeLessThan(0.35);
    expect(res.quad[0]).toEqual({ x: 16, y: 24 });
    expect(res.quad[2]).toEqual({ x: 384, y: 576 });
  });
});
