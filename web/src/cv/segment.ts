import { otsuThreshold, rgbaToGray } from './edges';
import { divideBackground, estimateBackground } from './enhance';
import type { Gray, QuestionBox, RGBA } from './types';

interface Span {
  start: number;
  end: number; // inclusive
}

interface ColumnRange {
  x0: number;
  x1: number; // exclusive
}

/**
 * Build a binary ink mask (1 = ink, 0 = background) that tolerates mild shadows.
 */
function buildInkMask(gray: Gray): Uint8Array {
  const { w, h, d } = gray;
  // Normalize illumination if background isn't already pure B&W
  let isAlreadyBinary = true;
  const step = Math.max(1, Math.floor(d.length / 4000));
  let midCount = 0;
  let sampleCount = 0;
  for (let i = 0; i < d.length; i += step) {
    sampleCount++;
    if (d[i] > 30 && d[i] < 225) midCount++;
  }
  if (midCount / Math.max(1, sampleCount) > 0.08) {
    isAlreadyBinary = false;
  }

  const work = isAlreadyBinary ? gray : divideBackground(gray, estimateBackground(gray));
  const otsu = otsuThreshold(work);
  const thresh = Math.max(70, Math.min(210, otsu));

  const ink = new Uint8Array(w * h);
  const wd = work.d;
  for (let i = 0; i < wd.length; i++) {
    if (wd[i] < thresh) ink[i] = 1;
  }

  // Strip dark desk/frame slivers connected to the outer border (within 2.5% of image edge)
  const maxBorderBand = Math.max(8, Math.round(Math.min(w, h) * 0.025));
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const seedBorder = (x: number, y: number) => {
    const idx = y * w + x;
    if (ink[idx] === 1) {
      ink[idx] = 0;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    seedBorder(x, 0);
    seedBorder(x, 1);
    seedBorder(x, h - 1);
    seedBorder(x, h - 2);
  }
  for (let y = 0; y < h; y++) {
    seedBorder(0, y);
    seedBorder(1, y);
    seedBorder(w - 1, y);
    seedBorder(w - 2, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const cx = idx % w;
    const cy = (idx / w) | 0;
    const nearEdge =
      cx < maxBorderBand ||
      cx >= w - maxBorderBand ||
      cy < maxBorderBand ||
      cy >= h - maxBorderBand;
    if (!nearEdge) continue;

    if (cx > 0 && ink[idx - 1] === 1) {
      ink[idx - 1] = 0;
      queue[tail++] = idx - 1;
    }
    if (cx < w - 1 && ink[idx + 1] === 1) {
      ink[idx + 1] = 0;
      queue[tail++] = idx + 1;
    }
    if (cy > 0 && ink[idx - w] === 1) {
      ink[idx - w] = 0;
      queue[tail++] = idx - w;
    }
    if (cy < h - 1 && ink[idx + w] === 1) {
      ink[idx + w] = 0;
      queue[tail++] = idx + w;
    }
  }

  return ink;
}

/**
 * Detect whether the page has 1 column or 2 columns (ÖSYM exam layout).
 * Supports both pure whitespace center gutter AND a thin vertical divider rule flanked by whitespace.
 */
function detectColumns(ink: Uint8Array, w: number, h: number): ColumnRange[] {
  const yStart = Math.floor(h * 0.08);
  const yEnd = Math.ceil(h * 0.92);
  const bandH = Math.max(1, yEnd - yStart);

  const vProj = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    let cnt = 0;
    for (let y = yStart; y < yEnd; y++) {
      cnt += ink[y * w + x];
    }
    vProj[x] = cnt / bandH;
  }

  const searchLeft = Math.floor(w * 0.35);
  const searchRight = Math.ceil(w * 0.65);
  const minGutterW = Math.max(8, Math.round(w * 0.012));

  // Candidate A: widest clean whitespace gutter in central 30% band
  let bestStart = -1;
  let bestEnd = -1;
  let bestWidth = 0;
  let curStart = -1;

  for (let x = searchLeft; x <= searchRight; x++) {
    const isEmpty = x < searchRight && vProj[x] < 0.006;
    if (isEmpty) {
      if (curStart === -1) curStart = x;
    } else if (curStart !== -1) {
      const spanW = x - curStart;
      if (spanW > bestWidth) {
        bestWidth = spanW;
        bestStart = curStart;
        bestEnd = x - 1;
      }
      curStart = -1;
    }
  }

  // Candidate B: ÖSYM vertical center rule (1..16px wide stripe flanked on both sides by whitespace)
  let ruleLeft = -1;
  let ruleRight = -1;
  let ruleScore = 0;
  for (let x = searchLeft + 6; x < searchRight - 6; x++) {
    if (vProj[x] > 0.14) {
      let rx = x;
      while (rx < searchRight && vProj[rx] > 0.04) rx++;
      const ruleW = rx - x;
      if (ruleW >= 1 && ruleW <= 16) {
        // Count clean whitespace to the left and right of the vertical rule
        let lSpace = 0;
        for (let lx = x - 1; lx >= searchLeft && vProj[lx] < 0.01; lx--) lSpace++;
        let rSpace = 0;
        for (let rr = rx; rr < searchRight && vProj[rr] < 0.01; rr++) rSpace++;
        const minFlank = Math.max(5, Math.round(w * 0.006));
        if (lSpace >= minFlank && rSpace >= minFlank) {
          const total = lSpace + rSpace + ruleW;
          if (total > ruleScore) {
            ruleScore = total;
            ruleLeft = x - lSpace;
            ruleRight = rx + rSpace - 1;
          }
        }
      }
      x = rx;
    }
  }

  let gutterLeft = -1;
  let gutterRight = -1;
  if (ruleScore > 0 && ruleScore >= bestWidth) {
    gutterLeft = ruleLeft;
    gutterRight = ruleRight;
  } else if (bestWidth >= minGutterW) {
    gutterLeft = bestStart;
    gutterRight = bestEnd;
  }

  if (gutterLeft >= 0 && gutterRight > gutterLeft) {
    // Verify BOTH halves carry meaningful ink content
    let leftInk = 0;
    let rightInk = 0;
    for (let x = 0; x < gutterLeft; x++) leftInk += vProj[x];
    for (let x = gutterRight + 1; x < w; x++) rightInk += vProj[x];

    const leftRatio = leftInk / Math.max(1, gutterLeft);
    const rightRatio = rightInk / Math.max(1, w - 1 - gutterRight);
    if (leftRatio >= 0.003 && rightRatio >= 0.003) {
      return [
        { x0: 0, x1: gutterLeft },
        { x0: gutterRight + 1, x1: w },
      ];
    }
  }

  return [{ x0: 0, x1: w }];
}

/**
 * Segment one column vertically using horizontal ink projection profiles.
 */
function segmentColumn(ink: Uint8Array, w: number, h: number, col: ColumnRange): QuestionBox[] {
  const colW = col.x1 - col.x0;
  if (colW < 16) return [];

  const rowInk = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let cnt = 0;
    for (let x = col.x0; x < col.x1; x++) {
      cnt += ink[row + x];
    }
    rowInk[y] = cnt / colW;
  }

  // Find contiguous ink spans separated by empty whitespace runs >= sepGap
  const sepGap = Math.max(18, Math.round(h * 0.018));
  const inkThresh = 0.0035;

  // First collect raw active ink runs
  const rawSpans: Span[] = [];
  let inInk = false;
  let spanStart = 0;
  for (let y = 0; y < h; y++) {
    if (rowInk[y] >= inkThresh) {
      if (!inInk) {
        inInk = true;
        spanStart = y;
      }
    } else if (inInk) {
      rawSpans.push({ start: spanStart, end: y - 1 });
      inInk = false;
    }
  }
  if (inInk) {
    rawSpans.push({ start: spanStart, end: h - 1 });
  }
  if (rawSpans.length === 0) return [];

  // Merge spans separated by whitespace smaller than sepGap
  const merged: Span[] = [{ ...rawSpans[0] }];
  for (let i = 1; i < rawSpans.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = rawSpans[i];
    const gap = curr.start - prev.end - 1;
    if (gap < sepGap) {
      prev.end = curr.end;
    } else {
      merged.push({ ...curr });
    }
  }

  // Merge segments shorter than 5.5% of column height into adjacent segment
  const minSegH = Math.max(24, Math.round(h * 0.055));
  const consolidated: Span[] = [];
  for (let i = 0; i < merged.length; i++) {
    const seg = merged[i];
    const segH = seg.end - seg.start + 1;
    if (segH < minSegH) {
      // Ignore tiny page header / footer slivers at extreme top/bottom of page
      if (
        (i === 0 && seg.end < h * 0.065 && merged.length > 1) ||
        (i === merged.length - 1 && seg.start > h * 0.93 && consolidated.length > 0)
      ) {
        continue;
      }
      if (consolidated.length > 0) {
        // Merge into closer neighbor (previous vs next)
        const prev = consolidated[consolidated.length - 1];
        const gapPrev = seg.start - prev.end;
        const next = merged[i + 1];
        const gapNext = next ? next.start - seg.end : Infinity;
        if (gapPrev <= gapNext) {
          prev.end = seg.end;
        } else if (next) {
          next.start = seg.start;
        } else {
          prev.end = seg.end;
        }
      } else if (merged[i + 1]) {
        merged[i + 1].start = seg.start;
      } else {
        consolidated.push(seg);
      }
    } else {
      consolidated.push(seg);
    }
  }

  // Tighten horizontally and vertically to actual ink pixels, then apply 8px padding
  const pad = 8;
  const boxes: QuestionBox[] = [];
  const minArea = w * h * 0.004;

  for (const seg of consolidated) {
    let minX = col.x1;
    let maxX = col.x0 - 1;
    let minY = seg.end + 1;
    let maxY = seg.start - 1;
    let inkPixels = 0;

    for (let y = seg.start; y <= seg.end; y++) {
      const row = y * w;
      for (let x = col.x0; x < col.x1; x++) {
        if (ink[row + x]) {
          inkPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX || maxY <= minY) continue;

    const bx0 = Math.max(col.x0, minX - pad);
    const by0 = Math.max(0, minY - pad);
    const bx1 = Math.min(col.x1 - 1, maxX + pad);
    const by1 = Math.min(h - 1, maxY + pad);
    const bw = bx1 - bx0 + 1;
    const bh = by1 - by0 + 1;

    if (bw * bh < minArea || bw < 24 || bh < 24) continue;

    const density = inkPixels / (bw * bh);
    if (density < 0.005) continue;

    // Score prefers realistic text ink density (2%..35%) and well-proportioned boxes
    const densityScore = Math.min(1, density / 0.06);
    const aspect = bw / bh;
    const aspectScore = aspect >= 0.25 && aspect <= 5 ? 1 : 0.6;
    const score = Number((0.4 + 0.6 * densityScore * aspectScore).toFixed(3));

    boxes.push({
      x: bx0,
      y: by0,
      w: bw,
      h: bh,
      score,
    });
  }

  return boxes;
}

/**
 * Suggest question bounding boxes on a grayscale exam page (supports 1-col and 2-col ÖSYM layouts).
 * Returns pixel coordinates ordered in reading order (left column top->bottom, then right column top->bottom).
 */
export function suggestQuestionBoxesFromGray(gray: Gray): QuestionBox[] {
  if (gray.w < 32 || gray.h < 32) return [];
  const ink = buildInkMask(gray);
  const cols = detectColumns(ink, gray.w, gray.h);

  const boxes: QuestionBox[] = [];
  for (const col of cols) {
    boxes.push(...segmentColumn(ink, gray.w, gray.h, col));
  }
  return boxes;
}

/**
 * Suggest question bounding boxes on an RGBA exam page.
 */
export function suggestQuestionBoxesFromRGBA(src: RGBA): QuestionBox[] {
  return suggestQuestionBoxesFromGray(rgbaToGray(src));
}
