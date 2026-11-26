import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  computeHomography,
  rotateRGBA,
  warpPerspective,
  type Quad,
  type RGBA,
} from '../../../src/cv';
import { createBlankRGBA } from './pngHelper';

describe('CV perspective warp & rotation', () => {
  it('recovers uniform squares from a synthetic rotated perspective-warped 8x8 checkerboard (< 3% cell variance)', () => {
    const boardCells = 8;
    const cellPx = 40;
    const canonSize = boardCells * cellPx; // 320x320

    // Destination tilted trapezoid inside a 640x640 canvas
    const srcW = 640;
    const srcH = 640;
    const targetQuad: Quad = [
      { x: 155, y: 95 },
      { x: 475, y: 145 },
      { x: 510, y: 505 },
      { x: 110, y: 455 },
    ];
    const canonQuad: Quad = [
      { x: 0, y: 0 },
      { x: canonSize, y: 0 },
      { x: canonSize, y: canonSize },
      { x: 0, y: canonSize },
    ];

    // Map target image pixels back into canonical checkerboard to render crisp skewed checkerboard
    const Hinv = computeHomography(targetQuad, canonQuad);
    const skewed: RGBA = createBlankRGBA(srcW, srcH, 128, 128, 128);

    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const cp = applyHomography(Hinv, { x: x + 0.5, y: y + 0.5 });
        if (cp.x >= 0 && cp.x < canonSize && cp.y >= 0 && cp.y < canonSize) {
          const cx = Math.floor(cp.x / cellPx);
          const cy = Math.floor(cp.y / cellPx);
          const v = (cx + cy) % 2 === 0 ? 20 : 240;
          const i = (y * srcW + x) << 2;
          skewed.d[i] = v;
          skewed.d[i + 1] = v;
          skewed.d[i + 2] = v;
          skewed.d[i + 3] = 255;
        }
      }
    }

    // Rectify back to canonical 320x320
    const warped = warpPerspective(skewed, targetQuad, { width: canonSize, height: canonSize });
    expect(warped.w).toBe(canonSize);
    expect(warped.h).toBe(canonSize);

    // Verify every cell center matches exact checkerboard polarity
    for (let cy = 0; cy < boardCells; cy++) {
      for (let cx = 0; cx < boardCells; cx++) {
        const px = Math.round((cx + 0.5) * cellPx);
        const py = Math.round((cy + 0.5) * cellPx);
        const val = warped.d[(py * warped.w + px) << 2];
        const expectedDark = (cx + cy) % 2 === 0;
        if (expectedDark) expect(val).toBeLessThan(60);
        else expect(val).toBeGreaterThan(200);
      }
    }

    // Measure horizontal transition positions along row y = cellPx * 1.5 -> recovered cell widths
    const sampleY = Math.round(cellPx * 1.5);
    const transitions: number[] = [0];
    let prevBright = warped.d[(sampleY * warped.w + 2) << 2] > 128;
    for (let x = 3; x < canonSize - 2; x++) {
      const bright = warped.d[(sampleY * warped.w + x) << 2] > 128;
      if (bright !== prevBright) {
        transitions.push(x);
        prevBright = bright;
      }
    }
    transitions.push(canonSize);

    expect(transitions.length).toBe(boardCells + 1);
    const widths: number[] = [];
    for (let i = 0; i < boardCells; i++) {
      widths.push(transitions[i + 1] - transitions[i]);
    }
    const meanW = widths.reduce((a, b) => a + b, 0) / widths.length;
    const maxRelDev = Math.max(...widths.map((w) => Math.abs(w - meanW) / meanW));
    expect(maxRelDev).toBeLessThan(0.03);
  });

  it('rotates RGBA images losslessly across 90/180/270 degrees', () => {
    const img: RGBA = {
      w: 3,
      h: 2,
      d: new Uint8ClampedArray([
        10, 0, 0, 255, 20, 0, 0, 255, 30, 0, 0, 255,
        40, 0, 0, 255, 50, 0, 0, 255, 60, 0, 0, 255,
      ]),
    };

    const r90 = rotateRGBA(img, 90);
    expect(r90.w).toBe(2);
    expect(r90.h).toBe(3);
    // Top-left of r90 should be bottom-left of img (40)
    expect(r90.d[0]).toBe(40);
    expect(r90.d[4]).toBe(10);

    // Four 90-degree rotations equal identity
    const roundTrip = rotateRGBA(rotateRGBA(rotateRGBA(r90, 90), 90), 90);
    expect(roundTrip.w).toBe(img.w);
    expect(roundTrip.h).toBe(img.h);
    expect(Array.from(roundTrip.d)).toEqual(Array.from(img.d));

    // 180 + 180 = identity
    const rt180 = rotateRGBA(rotateRGBA(img, 180), 180);
    expect(Array.from(rt180.d)).toEqual(Array.from(img.d));

    // 90 + 270 = identity
    const rt270 = rotateRGBA(r90, 270);
    expect(Array.from(rt270.d)).toEqual(Array.from(img.d));
  });
});
