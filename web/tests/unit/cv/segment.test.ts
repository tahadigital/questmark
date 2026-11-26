import { describe, expect, it } from 'vitest';
import { suggestQuestionBoxesFromRGBA } from '../../../src/cv';
import { boxIoU, createBlankRGBA, drawQuestionBlock, fillRect } from './pngHelper';

describe('CV multi-question segmentation', () => {
  it('segments a 2-column 6-question synthetic exam sheet into 6 boxes with IoU >= 0.8 each', () => {
    const W = 1000;
    const H = 1400;
    const page = createBlankRGBA(W, H, 255, 255, 255);

    const gtBoxes = [
      // Left column (3 questions)
      { x: 40, y: 60, w: 420, h: 360 },
      { x: 40, y: 490, w: 420, h: 380 },
      { x: 40, y: 940, w: 420, h: 370 },
      // Right column (3 questions)
      { x: 540, y: 60, w: 420, h: 370 },
      { x: 540, y: 500, w: 420, h: 360 },
      { x: 540, y: 930, w: 420, h: 380 },
    ];

    gtBoxes.forEach((b, idx) => drawQuestionBlock(page, b.x, b.y, b.w, b.h, idx + 1));

    const detected = suggestQuestionBoxesFromRGBA(page);
    expect(detected.length).toBe(6);

    for (let i = 0; i < 6; i++) {
      const iou = boxIoU(detected[i], gtBoxes[i]);
      expect(iou).toBeGreaterThanOrEqual(0.8);
      expect(detected[i].score).toBeGreaterThan(0.3);
    }
  });

  it('handles ÖSYM-style 2-column sheet with a vertical center divider rule', () => {
    const W = 1000;
    const H = 1400;
    const page = createBlankRGBA(W, H, 255, 255, 255);

    // Draw ÖSYM vertical divider rule down the center
    fillRect(page, 499, 50, 2, 1300, 40, 40, 40);

    const gtBoxes = [
      { x: 40, y: 70, w: 420, h: 360 },
      { x: 40, y: 510, w: 420, h: 360 },
      { x: 40, y: 950, w: 420, h: 360 },
      { x: 540, y: 70, w: 420, h: 360 },
      { x: 540, y: 510, w: 420, h: 360 },
      { x: 540, y: 950, w: 420, h: 360 },
    ];

    gtBoxes.forEach((b, idx) => drawQuestionBlock(page, b.x, b.y, b.w, b.h, idx + 10));

    const detected = suggestQuestionBoxesFromRGBA(page);
    expect(detected.length).toBe(6);

    for (let i = 0; i < 6; i++) {
      expect(boxIoU(detected[i], gtBoxes[i])).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('segments a 1-column 3-question worksheet cleanly', () => {
    const W = 800;
    const H = 1200;
    const page = createBlankRGBA(W, H, 255, 255, 255);

    const gtBoxes = [
      { x: 60, y: 60, w: 680, h: 300 },
      { x: 60, y: 440, w: 680, h: 310 },
      { x: 60, y: 830, w: 680, h: 300 },
    ];

    gtBoxes.forEach((b, idx) => drawQuestionBlock(page, b.x, b.y, b.w, b.h, idx + 20));

    const detected = suggestQuestionBoxesFromRGBA(page);
    expect(detected.length).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect(boxIoU(detected[i], gtBoxes[i])).toBeGreaterThanOrEqual(0.8);
    }
  });
});
