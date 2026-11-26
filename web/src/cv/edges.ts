import { fallbackQuad, isConvexQuad, orderQuad, quadArea } from './homography';
import type { DetectQuadResult, Gray, Point, Quad, RGBA } from './types';

/**
 * Convert RGBA image to Rec.601 luma Gray buffer.
 */
export function rgbaToGray(src: RGBA): Gray {
  const n = src.w * src.h;
  const out = new Uint8Array(n);
  const d = src.d;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    out[i] = (77 * d[p] + 150 * d[p + 1] + 29 * d[p + 2] + 128) >> 8;
  }
  return { w: src.w, h: src.h, d: out };
}

/**
 * Area-averaged downscale of a grayscale image so its longest side <= maxSide.
 */
export function downscaleGray(src: Gray, maxSide: number): { gray: Gray; scale: number } {
  const longest = Math.max(src.w, src.h);
  if (longest <= maxSide) {
    return { gray: src, scale: 1 };
  }
  const scale = maxSide / longest;
  const nw = Math.max(16, Math.round(src.w * scale));
  const nh = Math.max(16, Math.round(src.h * scale));
  const out = new Uint8Array(nw * nh);

  const rx = src.w / nw;
  const ry = src.h / nh;

  for (let y = 0; y < nh; y++) {
    const sy0 = Math.floor(y * ry);
    const sy1 = Math.min(src.h, Math.max(sy0 + 1, Math.ceil((y + 1) * ry)));
    for (let x = 0; x < nw; x++) {
      const sx0 = Math.floor(x * rx);
      const sx1 = Math.min(src.w, Math.max(sx0 + 1, Math.ceil((x + 1) * rx)));
      let sum = 0;
      let cnt = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        const row = sy * src.w;
        for (let sx = sx0; sx < sx1; sx++) {
          sum += src.d[row + sx];
          cnt++;
        }
      }
      out[y * nw + x] = (sum / cnt + 0.5) | 0;
    }
  }
  return { gray: { w: nw, h: nh, d: out }, scale: nw / src.w };
}

const GAUSS_7 = [0.044368, 0.120985, 0.214017, 0.24126, 0.214017, 0.120985, 0.044368];

/**
 * Separable 7-tap Gaussian blur (sigma ~= 1.4).
 */
export function gaussianBlurGray(src: Gray): Gray {
  const { w, h, d } = src;
  const tmp = new Float32Array(w * h);
  const out = new Uint8Array(w * h);

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -3; k <= 3; k++) {
        const xx = x + k < 0 ? 0 : x + k >= w ? w - 1 : x + k;
        acc += d[row + xx] * GAUSS_7[k + 3];
      }
      tmp[row + x] = acc;
    }
  }

  // Vertical pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -3; k <= 3; k++) {
        const yy = y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k;
        acc += tmp[yy * w + x] * GAUSS_7[k + 3];
      }
      out[row + x] = acc < 0 ? 0 : acc > 255 ? 255 : (acc + 0.5) | 0;
    }
  }

  return { w, h, d: out };
}

/**
 * Otsu global threshold on grayscale buffer.
 */
export function otsuThreshold(gray: Gray): number {
  const hist = new Uint32Array(256);
  const d = gray.d;
  const n = d.length;
  for (let i = 0; i < n; i++) hist[d[i]]++;

  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = n - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const diff = mB - mF;
    const between = wB * wF * diff * diff;
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }
  return threshold;
}

/**
 * Sobel gradient + non-maximum suppression + adaptive hysteresis Canny edge detector + 3x3 dilation.
 */
export function cannyEdges(gray: Gray): { edges: Uint8Array; mag: Float32Array } {
  const { w, h, d } = gray;
  const n = w * h;
  const mag = new Float32Array(n);
  const dir = new Uint8Array(n); // 0: 0deg, 1: 45deg, 2: 90deg, 3: 135deg

  for (let y = 1; y < h - 1; y++) {
    const r0 = (y - 1) * w;
    const r1 = y * w;
    const r2 = (y + 1) * w;
    for (let x = 1; x < w - 1; x++) {
      const gx =
        -d[r0 + x - 1] +
        d[r0 + x + 1] -
        2 * d[r1 + x - 1] +
        2 * d[r1 + x + 1] -
        d[r2 + x - 1] +
        d[r2 + x + 1];
      const gy =
        -d[r0 + x - 1] -
        2 * d[r0 + x] -
        d[r0 + x + 1] +
        d[r2 + x - 1] +
        2 * d[r2 + x] +
        d[r2 + x + 1];

      const idx = r1 + x;
      const m = Math.hypot(gx, gy);
      mag[idx] = m;

      // Quantize angle into 4 sectors
      const angle = (Math.atan2(gy, gx) * (180 / Math.PI) + 180) % 180;
      if (angle < 22.5 || angle >= 157.5) dir[idx] = 0;
      else if (angle < 67.5) dir[idx] = 1;
      else if (angle < 112.5) dir[idx] = 2;
      else dir[idx] = 3;
    }
  }

  // Non-maximum suppression
  const nms = new Float32Array(n);
  const hist = new Uint32Array(256);
  let nonZeroCount = 0;

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const m = mag[idx];
      if (m <= 1) continue;
      let m1 = 0;
      let m2 = 0;
      const q = dir[idx];
      if (q === 0) {
        m1 = mag[idx - 1];
        m2 = mag[idx + 1];
      } else if (q === 1) {
        m1 = mag[idx - w + 1];
        m2 = mag[idx + w - 1];
      } else if (q === 2) {
        m1 = mag[idx - w];
        m2 = mag[idx + w];
      } else {
        m1 = mag[idx - w - 1];
        m2 = mag[idx + w + 1];
      }

      if (m >= m1 && m >= m2) {
        nms[idx] = m;
        const bin = Math.min(255, (m * 0.25) | 0);
        hist[bin]++;
        nonZeroCount++;
      }
    }
  }

  // Estimate gradient distribution for adaptive hysteresis thresholds
  let p75 = 40;
  if (nonZeroCount > 0) {
    const target = Math.floor(nonZeroCount * 0.78);
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= target) {
        p75 = Math.max(16, b * 4);
        break;
      }
    }
  }
  const high = Math.max(36, Math.min(220, p75 * 1.15));
  const low = Math.max(14, high * 0.45);

  // Hysteresis thresholding via DFS stack
  const strong = new Uint8Array(n);
  const stack: number[] = [];

  for (let i = 0; i < n; i++) {
    if (nms[i] >= high) {
      strong[i] = 255;
      stack.push(i);
    }
  }

  while (stack.length > 0) {
    const idx = stack.pop()!;
    const x = idx % w;
    const y = (idx / w) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny <= 0 || ny >= h - 1) continue;
      const nRow = ny * w;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        if (nx <= 0 || nx >= w - 1) continue;
        const nIdx = nRow + nx;
        if (strong[nIdx] === 0 && nms[nIdx] >= low) {
          strong[nIdx] = 255;
          stack.push(nIdx);
        }
      }
    }
  }

  // 3x3 dilation to close micro-gaps along document borders
  const dilated = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      if (strong[row + x]) {
        dilated[row - w + x - 1] = 255;
        dilated[row - w + x] = 255;
        dilated[row - w + x + 1] = 255;
        dilated[row + x - 1] = 255;
        dilated[row + x] = 255;
        dilated[row + x + 1] = 255;
        dilated[row + w + x - 1] = 255;
        dilated[row + w + x] = 255;
        dilated[row + w + x + 1] = 255;
      }
    }
  }

  return { edges: dilated, mag };
}

function cross2(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/**
 * Andrew's monotone chain convex hull.
 */
export function convexHull(points: readonly Point[]): Point[] {
  if (points.length <= 3) return [...points];
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross2(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross2(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function pointLineDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

function dpOpen(pts: readonly Point[], eps: number): Point[] {
  if (pts.length <= 2) return [...pts];
  let maxDist = -1;
  let maxIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointLineDist(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > eps) {
    const left = dpOpen(pts.slice(0, maxIdx + 1), eps);
    const right = dpOpen(pts.slice(maxIdx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function approxHullToQuad(hull: readonly Point[]): Quad | null {
  if (hull.length < 4) return null;
  if (hull.length === 4) return orderQuad(hull);

  // Compute hull perimeter
  let perim = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    perim += Math.hypot(b.x - a.x, b.y - a.y);
  }

  // Split closed polygon at the two farthest vertices for stable closed Douglas-Peucker
  let bestPairDist = -1;
  let idxA = 0;
  let idxB = Math.floor(hull.length / 2);
  for (let i = 0; i < hull.length; i++) {
    for (let j = i + 1; j < hull.length; j++) {
      const d = Math.hypot(hull[j].x - hull[i].x, hull[j].y - hull[i].y);
      if (d > bestPairDist) {
        bestPairDist = d;
        idxA = i;
        idxB = j;
      }
    }
  }

  const arc1 = hull.slice(idxA, idxB + 1);
  const arc2 = hull.slice(idxB).concat(hull.slice(0, idxA + 1));

  // Sweep epsilon to find a clean 4-vertex simplification
  for (let step = 1; step <= 24; step++) {
    const eps = perim * (0.005 * step);
    const s1 = dpOpen(arc1, eps);
    const s2 = dpOpen(arc2, eps);
    const merged = s1.slice(0, -1).concat(s2.slice(0, -1));
    if (merged.length === 4) {
      const q = orderQuad(merged);
      if (isConvexQuad(q)) return q;
    }
  }

  // Greedy vertex elimination (Visvalingam-Whyatt style) on convex hull down to 4 vertices
  const work = [...hull];
  while (work.length > 4) {
    let minArea = Infinity;
    let removeIdx = 0;
    for (let i = 0; i < work.length; i++) {
      const prev = work[(i + work.length - 1) % work.length];
      const curr = work[i];
      const next = work[(i + 1) % work.length];
      const triArea = Math.abs(cross2(prev, curr, next)) * 0.5;
      if (triArea < minArea) {
        minArea = triArea;
        removeIdx = i;
      }
    }
    work.splice(removeIdx, 1);
  }

  if (work.length === 4) {
    const q = orderQuad(work);
    if (isConvexQuad(q)) return q;
  }

  // Final fallback: 4 extremal hull vertices (x+y, x-y)
  let tl = hull[0];
  let tr = hull[0];
  let br = hull[0];
  let bl = hull[0];
  for (const p of hull) {
    if (p.x + p.y < tl.x + tl.y) tl = p;
    if (p.x + p.y > br.x + br.y) br = p;
    if (p.x - p.y > tr.x - tr.y) tr = p;
    if (p.x - p.y < bl.x - bl.y) bl = p;
  }
  const q = orderQuad([tl, tr, br, bl]);
  return isConvexQuad(q) ? q : null;
}

interface Line2D {
  nx: number;
  ny: number;
  d: number; // nx*x + ny*y = d
}

/**
 * Total least squares (PCA) 2D line fit.
 */
function fitLinePCA(pts: readonly Point[]): Line2D | null {
  if (pts.length < 3) return null;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= pts.length;
  my /= pts.length;

  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (const p of pts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    cxx += dx * dx;
    cxy += dx * dy;
    cyy += dy * dy;
  }

  // Normal corresponds to eigenvector with SMALLEST eigenvalue
  const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  // Direction of largest variance is (cos(angle), sin(angle)), normal is (-sin, cos)
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const d = nx * mx + ny * my;
  return { nx, ny, d };
}

function intersectLines(l1: Line2D, l2: Line2D): Point | null {
  const det = l1.nx * l2.ny - l1.ny * l2.nx;
  if (Math.abs(det) < 1e-6) return null;
  return {
    x: (l1.d * l2.ny - l1.ny * l2.d) / det,
    y: (l1.nx * l2.d - l1.d * l2.nx) / det,
  };
}

/**
 * Refine rough quad corners to sub-pixel accuracy by fitting lines to nearby boundary pixels
 * along each of the 4 sides and intersecting adjacent lines.
 */
function refineQuadWithBoundary(
  approx: Quad,
  boundaryPts: readonly Point[],
  w: number,
  h: number,
): Quad {
  const lines: (Line2D | null)[] = [null, null, null, null];

  for (let e = 0; e < 4; e++) {
    const a = approx[e];
    const b = approx[(e + 1) % 4];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 10) return approx;

    const tol = Math.max(4, Math.min(14, len * 0.035));
    const ux = dx / len;
    const uy = dy / len;
    const inliers: Point[] = [];

    for (const p of boundaryPts) {
      const px = p.x - a.x;
      const py = p.y - a.y;
      const t = (px * ux + py * uy) / len;
      if (t < 0.08 || t > 0.92) continue;
      const perp = Math.abs(-px * uy + py * ux);
      if (perp <= tol) {
        inliers.push(p);
      }
    }

    if (inliers.length >= 6) {
      lines[e] = fitLinePCA(inliers);
    } else {
      // Fallback exact line through segment endpoints
      const nx = -uy;
      const ny = ux;
      lines[e] = { nx, ny, d: nx * a.x + ny * a.y };
    }
  }

  if (lines.some((l) => l === null)) return approx;
  const L = lines as [Line2D, Line2D, Line2D, Line2D];

  const c0 = intersectLines(L[3], L[0]); // TL
  const c1 = intersectLines(L[0], L[1]); // TR
  const c2 = intersectLines(L[1], L[2]); // BR
  const c3 = intersectLines(L[2], L[3]); // BL
  if (!c0 || !c1 || !c2 || !c3) return approx;

  const refinedPts = [c0, c1, c2, c3];
  const margin = Math.max(w, h) * 0.08;
  for (const p of refinedPts) {
    if (
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      p.x < -margin ||
      p.x > w + margin ||
      p.y < -margin ||
      p.y > h + margin
    ) {
      return approx;
    }
  }

  const clamped: Quad = orderQuad(
    refinedPts.map((p) => ({
      x: Math.max(0, Math.min(w - 1, p.x)),
      y: Math.max(0, Math.min(h - 1, p.y)),
    })),
  );

  if (!isConvexQuad(clamped)) return approx;
  const a0 = quadArea(approx);
  const a1 = quadArea(clamped);
  if (a0 <= 0 || a1 < a0 * 0.7 || a1 > a0 * 1.35) return approx;

  return clamped;
}

/**
 * Score a candidate quad using area ratio, rectangularity, edge support, and interior/exterior contrast.
 */
function scoreQuadCandidate(
  quad: Quad,
  gray: Gray,
  edges: Uint8Array,
  mag: Float32Array,
): number {
  const { w, h, d } = gray;
  if (!isConvexQuad(quad)) return 0;

  const totalArea = w * h;
  const area = quadArea(quad);
  const areaRatio = area / totalArea;
  if (areaRatio < 0.12 || areaRatio > 0.96) return 0;

  // Reject quads whose corners are practically glued to all 4 image corners
  let borderCorners = 0;
  for (const p of quad) {
    if ((p.x <= 2 || p.x >= w - 3) && (p.y <= 2 || p.y >= h - 3)) {
      borderCorners++;
    }
  }
  if (borderCorners >= 4) return 0;

  // Interior angles closeness to 90 degrees
  let angleDevSum = 0;
  for (let i = 0; i < 4; i++) {
    const prev = quad[(i + 3) % 4];
    const curr = quad[i];
    const next = quad[(i + 1) % 4];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 12 || l2 < 12) return 0;
    const cosA = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const deg = (Math.acos(cosA) * 180) / Math.PI;
    if (deg < 42 || deg > 138) return 0;
    angleDevSum += Math.abs(deg - 90);
  }
  const rectScore = Math.max(0, 1 - angleDevSum / (4 * 45));

  // Aspect ratio sanity check
  const topW = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
  const botW = Math.hypot(quad[2].x - quad[3].x, quad[2].y - quad[3].y);
  const leftH = Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y);
  const rightH = Math.hypot(quad[2].x - quad[1].x, quad[2].y - quad[1].y);
  const avgW = (topW + botW) * 0.5;
  const avgH = (leftH + rightH) * 0.5;
  const aspect = avgW / Math.max(1, avgH);
  if (aspect < 0.28 || aspect > 3.5) return 0;

  // Edge support + brightness contrast across all 4 sides
  const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) * 0.25;
  const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) * 0.25;

  const samplesPerEdge = 48;
  let edgeHits = 0;
  let contrastHits = 0;
  let totalSamples = 0;
  let minEdgeHitRatio = 1;

  for (let e = 0; e < 4; e++) {
    const a = quad[e];
    const b = quad[(e + 1) % 4];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 10) return 0;

    // Outward normal away from quad centroid
    let nx = dy / len;
    let ny = -dx / len;
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    if (nx * (midX - cx) + ny * (midY - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }

    let sideHits = 0;
    for (let s = 2; s < samplesPerEdge - 2; s++) {
      const t = s / samplesPerEdge;
      const px = Math.round(a.x + dx * t);
      const py = Math.round(a.y + dy * t);
      totalSamples++;

      // Check 5x5 window for edge or strong gradient
      let hit = false;
      for (let oy = -2; oy <= 2 && !hit; oy++) {
        const yy = py + oy;
        if (yy < 0 || yy >= h) continue;
        const row = yy * w;
        for (let ox = -2; ox <= 2; ox++) {
          const xx = px + ox;
          if (xx < 0 || xx >= w) continue;
          if (edges[row + xx] > 0 || mag[row + xx] > 70) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        edgeHits++;
        sideHits++;
      }

      // Check inside vs outside brightness difference
      const ix = Math.round(px - nx * 6);
      const iy = Math.round(py - ny * 6);
      const ox = Math.round(px + nx * 6);
      const oy = Math.round(py + ny * 6);
      if (ix >= 0 && ix < w && iy >= 0 && iy < h && ox >= 0 && ox < w && oy >= 0 && oy < h) {
        const diff = d[iy * w + ix] - d[oy * w + ox];
        if (Math.abs(diff) >= 18) {
          contrastHits += diff > 0 ? 1 : 0.65;
        }
      }
    }
    const sideRatio = sideHits / (samplesPerEdge - 4);
    if (sideRatio < minEdgeHitRatio) minEdgeHitRatio = sideRatio;
  }

  const edgeSupport = totalSamples > 0 ? edgeHits / totalSamples : 0;
  const contrastSupport = totalSamples > 0 ? contrastHits / totalSamples : 0;
  if (minEdgeHitRatio < 0.35 && contrastSupport < 0.45) return 0;

  const areaScore = Math.pow(areaRatio, 0.42);
  const support = 0.65 * edgeSupport + 0.35 * contrastSupport;
  return Math.min(1, areaScore * (0.45 + 0.55 * rectScore) * support * 1.35);
}

/**
 * Extract largest connected components from a binary mask.
 */
function findLargestComponents(
  mask: Uint8Array,
  w: number,
  h: number,
  maxComponents: number,
  minBBoxRatio: number,
  extractBoundaryOnly: boolean,
): Point[][] {
  const visited = new Uint8Array(w * h);
  const minBBoxArea = w * h * minBBoxRatio;
  const comps: { bboxArea: number; pts: Point[] }[] = [];
  const queue = new Int32Array(w * h);

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const start = row + x;
      if (mask[start] === 0 || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      const pts: Point[] = [];
      let count = 0;

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % w;
        const cy = (idx / w) | 0;
        count++;

        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        let isBoundary = true;
        if (extractBoundaryOnly) {
          isBoundary =
            cx <= 1 ||
            cx >= w - 2 ||
            cy <= 1 ||
            cy >= h - 2 ||
            mask[idx - 1] === 0 ||
            mask[idx + 1] === 0 ||
            mask[idx - w] === 0 ||
            mask[idx + w] === 0;
        }
        if (isBoundary) {
          pts.push({ x: cx, y: cy });
        }

        // 4-connected neighbors
        const n1 = idx - 1;
        if (cx > 0 && mask[n1] && !visited[n1]) {
          visited[n1] = 1;
          queue[tail++] = n1;
        }
        const n2 = idx + 1;
        if (cx < w - 1 && mask[n2] && !visited[n2]) {
          visited[n2] = 1;
          queue[tail++] = n2;
        }
        const n3 = idx - w;
        if (cy > 0 && mask[n3] && !visited[n3]) {
          visited[n3] = 1;
          queue[tail++] = n3;
        }
        const n4 = idx + w;
        if (cy < h - 1 && mask[n4] && !visited[n4]) {
          visited[n4] = 1;
          queue[tail++] = n4;
        }
      }

      const bboxArea = (maxX - minX + 1) * (maxY - minY + 1);
      if (bboxArea >= minBBoxArea && pts.length >= 20 && count >= 40) {
        comps.push({ bboxArea, pts });
      }
    }
  }

  comps.sort((a, b) => b.bboxArea - a.bboxArea);
  return comps.slice(0, maxComponents).map((c) => c.pts);
}

/**
 * 3x3 binary morphological erosion / dilation helpers.
 */
function morphBinary(mask: Uint8Array, w: number, h: number, dilate: boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    const r0 = (y - 1) * w;
    const r1 = y * w;
    const r2 = (y + 1) * w;
    for (let x = 1; x < w - 1; x++) {
      if (dilate) {
        if (
          mask[r0 + x - 1] ||
          mask[r0 + x] ||
          mask[r0 + x + 1] ||
          mask[r1 + x - 1] ||
          mask[r1 + x] ||
          mask[r1 + x + 1] ||
          mask[r2 + x - 1] ||
          mask[r2 + x] ||
          mask[r2 + x + 1]
        ) {
          out[r1 + x] = 255;
        }
      } else {
        if (
          mask[r0 + x - 1] &&
          mask[r0 + x] &&
          mask[r0 + x + 1] &&
          mask[r1 + x - 1] &&
          mask[r1 + x] &&
          mask[r1 + x + 1] &&
          mask[r2 + x - 1] &&
          mask[r2 + x] &&
          mask[r2 + x + 1]
        ) {
          out[r1 + x] = 255;
        }
      }
    }
  }
  return out;
}

/**
 * Detect document quadrilateral corners from a grayscale image.
 * Combines Canny-edge connected components AND Otsu bright-paper silhouette detection,
 * refined via PCA line fitting + line intersection for sub-pixel corner precision.
 */
export function detectQuadFromGray(srcGray: Gray): DetectQuadResult {
  const { gray: small, scale } = downscaleGray(srcGray, 640);
  const { w, h } = small;
  const blurred = gaussianBlurGray(small);
  const { edges, mag } = cannyEdges(blurred);

  let bestQuad: Quad | null = null;
  let bestScore = 0;

  const evaluateComponent = (pts: Point[]) => {
    const hull = convexHull(pts);
    const approx = approxHullToQuad(hull);
    if (!approx) return;

    const refined = refineQuadWithBoundary(approx, pts, w, h);
    for (const cand of [refined, approx]) {
      const score = scoreQuadCandidate(cand, blurred, edges, mag);
      if (score > bestScore) {
        bestScore = score;
        bestQuad = cand;
      }
    }
  };

  // Strategy 1: Canny edge connected components
  const edgeComponents = findLargestComponents(edges, w, h, 5, 0.12, false);
  for (const pts of edgeComponents) {
    evaluateComponent(pts);
  }

  // Strategy 2: Bright foreground paper mask (highly resilient on textured dark backgrounds)
  const otsu = otsuThreshold(blurred);
  const thresholds = [otsu, Math.max(40, otsu - 15)];
  for (const thresh of thresholds) {
    const bright = new Uint8Array(w * h);
    let brightCount = 0;
    for (let i = 0; i < blurred.d.length; i++) {
      if (blurred.d[i] >= thresh) {
        bright[i] = 255;
        brightCount++;
      }
    }
    const ratio = brightCount / (w * h);
    if (ratio < 0.10 || ratio > 0.94) continue;

    // Morphological open (remove bright specks in background) + close (fill dark text inside page)
    let cleaned = morphBinary(bright, w, h, false);
    cleaned = morphBinary(cleaned, w, h, true);
    cleaned = morphBinary(cleaned, w, h, true);
    cleaned = morphBinary(cleaned, w, h, false);

    const brightComps = findLargestComponents(cleaned, w, h, 3, 0.12, true);
    for (const pts of brightComps) {
      evaluateComponent(pts);
    }
  }

  if (!bestQuad || bestScore < 0.35) {
    return {
      quad: fallbackQuad(srcGray.w, srcGray.h, 0.04),
      confidence: bestScore,
      isFallback: true,
    };
  }

  // Scale back to original coordinates
  const invScale = 1 / scale;
  const scaled: Quad = orderQuad(
    (bestQuad as Quad).map((p) => ({
      x: Math.max(0, Math.min(srcGray.w - 1, Math.round(p.x * invScale))),
      y: Math.max(0, Math.min(srcGray.h - 1, Math.round(p.y * invScale))),
    })),
  );

  return {
    quad: scaled,
    confidence: Math.min(1, bestScore),
    isFallback: false,
  };
}

/**
 * Detect document quadrilateral corners from an RGBA image.
 */
export function detectQuad(src: RGBA): DetectQuadResult {
  return detectQuadFromGray(rgbaToGray(src));
}
