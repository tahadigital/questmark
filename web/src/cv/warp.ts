import { computeHomography, orderQuad, quadOutputSize } from './homography';
import type { Quad, RGBA } from './types';

/**
 * Perspective warp extracting the quadrilateral `quad` from `src` into an axis-aligned rectangle.
 * Uses incremental projective stepping + bilinear interpolation with edge clamping.
 */
export function warpPerspective(
  src: RGBA,
  quad: Quad,
  opts?: { width?: number; height?: number; maxOutWidth?: number },
): RGBA {
  const ordered = orderQuad(quad);
  const natural = quadOutputSize(ordered, opts?.maxOutWidth ?? 2000);
  const outW = Math.max(1, Math.round(opts?.width ?? natural.width));
  const outH = Math.max(1, Math.round(opts?.height ?? natural.height));

  const dstRect: Quad = [
    { x: 0, y: 0 },
    { x: outW, y: 0 },
    { x: outW, y: outH },
    { x: 0, y: outH },
  ];

  // Inverse mapping: canonical output space -> source image space
  const H = computeHomography(dstRect, ordered);
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = H;

  const out = new Uint8ClampedArray(outW * outH * 4);
  const sData = src.d;
  const sw = src.w;
  const sh = src.h;
  const maxX = sw - 1;
  const maxY = sh - 1;

  for (let v = 0; v < outH; v++) {
    const vy = v + 0.5;
    let numX = h0 * 0.5 + h1 * vy + h2;
    let numY = h3 * 0.5 + h4 * vy + h5;
    let den = h6 * 0.5 + h7 * vy + h8;

    let outIdx = v * outW * 4;

    for (let u = 0; u < outW; u++) {
      const invD = Math.abs(den) > 1e-12 ? 1 / den : 1;
      let sx = numX * invD - 0.5;
      let sy = numY * invD - 0.5;

      if (sx < 0) sx = 0;
      else if (sx > maxX) sx = maxX;
      if (sy < 0) sy = 0;
      else if (sy > maxY) sy = maxY;

      const x0 = sx | 0;
      const y0 = sy | 0;
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const y1 = y0 < maxY ? y0 + 1 : maxY;
      const fx = sx - x0;
      const fy = sy - y0;
      const omFx = 1 - fx;
      const omFy = 1 - fy;

      const w00 = omFx * omFy;
      const w10 = fx * omFy;
      const w01 = omFx * fy;
      const w11 = fx * fy;

      const row0 = y0 * sw;
      const row1 = y1 * sw;
      const i00 = (row0 + x0) << 2;
      const i10 = (row0 + x1) << 2;
      const i01 = (row1 + x0) << 2;
      const i11 = (row1 + x1) << 2;

      out[outIdx] =
        sData[i00] * w00 + sData[i10] * w10 + sData[i01] * w01 + sData[i11] * w11 + 0.5;
      out[outIdx + 1] =
        sData[i00 + 1] * w00 +
        sData[i10 + 1] * w10 +
        sData[i01 + 1] * w01 +
        sData[i11 + 1] * w11 +
        0.5;
      out[outIdx + 2] =
        sData[i00 + 2] * w00 +
        sData[i10 + 2] * w10 +
        sData[i01 + 2] * w01 +
        sData[i11 + 2] * w11 +
        0.5;
      out[outIdx + 3] = 255;

      outIdx += 4;
      numX += h0;
      numY += h3;
      den += h6;
    }
  }

  return { w: outW, h: outH, d: out };
}

/**
 * Lossless clockwise 90-degree multiple rotation on RGBA buffer.
 */
export function rotateRGBA(src: RGBA, rotation: 0 | 90 | 180 | 270): RGBA {
  if (rotation === 0) {
    return { w: src.w, h: src.h, d: new Uint8ClampedArray(src.d) };
  }

  const { w, h, d } = src;
  const swap = rotation === 90 || rotation === 270;
  const outW = swap ? h : w;
  const outH = swap ? w : h;
  const out = new Uint8ClampedArray(outW * outH * 4);

  if (rotation === 90) {
    for (let y = 0; y < h; y++) {
      const dx = h - 1 - y;
      for (let x = 0; x < w; x++) {
        const si = (y * w + x) << 2;
        const di = (x * outW + dx) << 2;
        out[di] = d[si];
        out[di + 1] = d[si + 1];
        out[di + 2] = d[si + 2];
        out[di + 3] = d[si + 3];
      }
    }
  } else if (rotation === 180) {
    const total = w * h;
    for (let i = 0; i < total; i++) {
      const si = i << 2;
      const di = (total - 1 - i) << 2;
      out[di] = d[si];
      out[di + 1] = d[si + 1];
      out[di + 2] = d[si + 2];
      out[di + 3] = d[si + 3];
    }
  } else {
    // 270 CW (90 CCW)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dy = w - 1 - x;
        const si = (y * w + x) << 2;
        const di = (dy * outW + y) << 2;
        out[di] = d[si];
        out[di + 1] = d[si + 1];
        out[di + 2] = d[si + 2];
        out[di + 3] = d[si + 3];
      }
    }
  }

  return { w: outW, h: outH, d: out };
}
