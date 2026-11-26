import { rgbaToGray } from './edges';
import type { EnhanceMode, Gray, RGBA } from './types';

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * Separable 1D max filter (morphological dilation) of window size `2*radius + 1`.
 */
function dilateGray(src: Gray, radius: number): Gray {
  const { w, h, d } = src;
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);

  // Horizontal max
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let mx = 0;
      const x0 = x - radius < 0 ? 0 : x - radius;
      const x1 = x + radius >= w ? w - 1 : x + radius;
      for (let xx = x0; xx <= x1; xx++) {
        const v = d[row + xx];
        if (v > mx) mx = v;
      }
      tmp[row + x] = mx;
    }
  }

  // Vertical max
  for (let y = 0; y < h; y++) {
    const y0 = y - radius < 0 ? 0 : y - radius;
    const y1 = y + radius >= h ? h - 1 : y + radius;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let mx = 0;
      for (let yy = y0; yy <= y1; yy++) {
        const v = tmp[yy * w + x];
        if (v > mx) mx = v;
      }
      out[row + x] = mx;
    }
  }

  return { w, h, d: out };
}

/**
 * Separable box blur of window size `2*radius + 1`.
 */
function boxBlurGray(src: Gray, radius: number): Gray {
  const { w, h, d } = src;
  const tmp = new Float32Array(w * h);
  const out = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = x - radius < 0 ? 0 : x - radius;
      const x1 = x + radius >= w ? w - 1 : x + radius;
      let sum = 0;
      for (let xx = x0; xx <= x1; xx++) sum += d[row + xx];
      tmp[row + x] = sum / (x1 - x0 + 1);
    }
  }

  for (let y = 0; y < h; y++) {
    const y0 = y - radius < 0 ? 0 : y - radius;
    const y1 = y + radius >= h ? h - 1 : y + radius;
    const row = y * w;
    const count = y1 - y0 + 1;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let yy = y0; yy <= y1; yy++) sum += tmp[yy * w + x];
      out[row + x] = clamp255(Math.round(sum / count));
    }
  }

  return { w, h, d: out };
}

/**
 * Bilinear upsample from coarse background grid back to (outW, outH).
 */
function upsampleGrayBilinear(src: Gray, outW: number, outH: number): Gray {
  const out = new Uint8Array(outW * outH);
  const sw = src.w;
  const sh = src.h;
  const sd = src.d;

  const scaleX = sw / outW;
  const scaleY = sh / outH;
  const maxX = sw - 1;
  const maxY = sh - 1;

  for (let y = 0; y < outH; y++) {
    let sy = (y + 0.5) * scaleY - 0.5;
    if (sy < 0) sy = 0;
    else if (sy > maxY) sy = maxY;
    const y0 = sy | 0;
    const y1 = y0 < maxY ? y0 + 1 : maxY;
    const fy = sy - y0;
    const omFy = 1 - fy;
    const r0 = y0 * sw;
    const r1 = y1 * sw;
    const outRow = y * outW;

    for (let x = 0; x < outW; x++) {
      let sx = (x + 0.5) * scaleX - 0.5;
      if (sx < 0) sx = 0;
      else if (sx > maxX) sx = maxX;
      const x0 = sx | 0;
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const fx = sx - x0;
      const omFx = 1 - fx;

      const v =
        sd[r0 + x0] * omFx * omFy +
        sd[r0 + x1] * fx * omFy +
        sd[r1 + x0] * omFx * fy +
        sd[r1 + x1] * fx * fy;
      out[outRow + x] = clamp255(Math.round(v));
    }
  }

  return { w: outW, h: outH, d: out };
}

/**
 * Smooth paper illumination/shadow field estimation:
 * downscale 1/8 -> 7x7 max dilation x2 -> 5x5 box blur x2 -> bilinear upsample.
 */
export function estimateBackground(gray: Gray): Gray {
  const { w, h, d } = gray;
  const minDim = Math.min(w, h);
  const factor = Math.max(2, Math.min(8, Math.floor(minDim / 24) || 1));
  const dw = Math.max(8, Math.ceil(w / factor));
  const dh = Math.max(8, Math.ceil(h / factor));

  // Downscale using local 90th-ish max / block average to preserve paper brightness while ignoring noise
  const small = new Uint8Array(dw * dh);
  const rx = w / dw;
  const ry = h / dh;
  for (let y = 0; y < dh; y++) {
    const sy0 = Math.floor(y * ry);
    const sy1 = Math.min(h, Math.max(sy0 + 1, Math.ceil((y + 1) * ry)));
    for (let x = 0; x < dw; x++) {
      const sx0 = Math.floor(x * rx);
      const sx1 = Math.min(w, Math.max(sx0 + 1, Math.ceil((x + 1) * rx)));
      let mx = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        const row = sy * w;
        for (let sx = sx0; sx < sx1; sx++) {
          const v = d[row + sx];
          if (v > mx) mx = v;
        }
      }
      small[y * dw + x] = mx;
    }
  }

  let bg: Gray = { w: dw, h: dh, d: small };
  const dilateR = Math.max(1, Math.min(3, Math.floor(Math.min(dw, dh) / 16)));
  bg = dilateGray(bg, dilateR);
  if (Math.min(dw, dh) >= 48) {
    bg = dilateGray(bg, Math.max(1, dilateR - 1));
  }
  bg = boxBlurGray(bg, 2); // 5x5 blur
  bg = boxBlurGray(bg, 2); // 5x5 blur for smooth linear/curved shadow gradients

  return upsampleGrayBilinear(bg, w, h);
}

/**
 * Illumination division normalization: removes shadows by dividing pixel luma by local background.
 */
export function divideBackground(gray: Gray, bg: Gray): Gray {
  const n = gray.w * gray.h;
  const out = new Uint8Array(n);
  const gd = gray.d;
  const bd = bg.d;
  for (let i = 0; i < n; i++) {
    const b = bd[i] > 1 ? bd[i] : 1;
    const v = Math.round((255 * gd[i]) / b);
    out[i] = v > 255 ? 255 : v;
  }
  return { w: gray.w, h: gray.h, d: out };
}

/**
 * Sauvola adaptive thresholding using O(1) integral images with soft anti-aliased edge ramp.
 */
export function sauvolaThreshold(
  normGray: Gray,
  opts?: { k?: number; R?: number; windowSize?: number },
): Gray {
  const { w, h, d } = normGray;
  const k = opts?.k ?? 0.18;
  const R = opts?.R ?? 128;
  const win = opts?.windowSize ?? Math.max(15, Math.round(Math.min(w, h) / 40) | 1);
  const half = (win - 1) >> 1;

  // Integral images of I and I^2 with (w+1) x (h+1) zero padding
  const iw = w + 1;
  const integ = new Float64Array(iw * (h + 1));
  const integSq = new Float64Array(iw * (h + 1));

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    let rowSq = 0;
    const srcRow = y * w;
    const curRow = (y + 1) * iw;
    const prevRow = y * iw;
    for (let x = 0; x < w; x++) {
      const v = d[srcRow + x];
      rowSum += v;
      rowSq += v * v;
      integ[curRow + x + 1] = integ[prevRow + x + 1] + rowSum;
      integSq[curRow + x + 1] = integSq[prevRow + x + 1] + rowSq;
    }
  }

  const out = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    const y0 = y - half < 0 ? 0 : y - half;
    const y1 = y + half >= h ? h - 1 : y + half;
    const r0 = y0 * iw;
    const r1 = (y1 + 1) * iw;
    const dstRow = y * w;

    for (let x = 0; x < w; x++) {
      const x0 = x - half < 0 ? 0 : x - half;
      const x1 = x + half >= w ? w - 1 : x + half;
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);

      const sum = integ[r1 + x1 + 1] - integ[r0 + x1 + 1] - integ[r1 + x0] + integ[r0 + x0];
      const sumSq =
        integSq[r1 + x1 + 1] - integSq[r0 + x1 + 1] - integSq[r1 + x0] + integSq[r0 + x0];

      const mean = sum / area;
      const variance = Math.max(0, sumSq / area - mean * mean);
      const std = Math.sqrt(variance);

      let T = mean * (1 + k * (std / R - 1));
      // Prevent thick solid black glyphs/boxes from hollowing out
      if (mean < 140 && T < 128) {
        T = 128;
      }

      const val = d[dstRow + x];
      if (val >= T + 6) {
        out[dstRow + x] = 255;
      } else if (val <= T - 6) {
        out[dstRow + x] = 0;
      } else {
        // Soft linear ramp keeps anti-aliased text crisp and legible
        out[dstRow + x] = clamp255(Math.round(((val - (T - 6)) / 12) * 255));
      }
    }
  }

  return { w, h, d: out };
}

/**
 * Remove tiny 8-connected dark dust specks smaller than `minBlobPixels`.
 */
export function despeckle(gray: Gray, minBlobPixels = 4): Gray {
  const { w, h } = gray;
  const out = new Uint8Array(gray.d);
  const visited = new Uint8Array(w * h);
  const stack: number[] = [];
  const component: number[] = [];

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const start = row + x;
      if (visited[start] || out[start] >= 128) continue;

      stack.length = 0;
      component.length = 0;
      stack.push(start);
      visited[start] = 1;

      while (stack.length > 0) {
        const idx = stack.pop()!;
        component.push(idx);
        const cx = idx % w;
        const cy = (idx / w) | 0;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= h) continue;
          const nRow = ny * w;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= w) continue;
            const nIdx = nRow + nx;
            if (!visited[nIdx] && out[nIdx] < 128) {
              visited[nIdx] = 1;
              stack.push(nIdx);
            }
          }
        }
      }

      if (component.length < minBlobPixels) {
        for (let i = 0; i < component.length; i++) {
          out[component[i]] = 255;
        }
      }
    }
  }

  return { w, h, d: out };
}

function percentileBounds(values: Uint8Array, lowPct: number, highPct: number): [number, number] {
  const hist = new Uint32Array(256);
  const n = values.length;
  for (let i = 0; i < n; i++) hist[values[i]]++;

  const lowTarget = Math.floor(n * lowPct);
  const highTarget = Math.floor(n * highPct);

  let lo = 0;
  let acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= lowTarget) {
      lo = i;
      break;
    }
  }

  let hi = 255;
  acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= highTarget) {
      hi = i;
      break;
    }
  }

  if (hi <= lo + 4) return [0, 255];
  return [lo, hi];
}

function grayToRGBA(gray: Gray): RGBA {
  const n = gray.w * gray.h;
  const out = new Uint8ClampedArray(n * 4);
  const gd = gray.d;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const v = gd[i];
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
    out[p + 3] = 255;
  }
  return { w: gray.w, h: gray.h, d: out };
}

/**
 * Apply document enhancement filter:
 * - 'original': clean copy
 * - 'enhanced' | 'magic': illumination/shadow division + percentile contrast stretch + gamma + unsharp mask
 * - 'gray': shadow-normalized high-contrast grayscale
 * - 'bw': background shadow division + Sauvola adaptive threshold + despeckle (crisp white paper)
 */
export function enhanceImage(src: RGBA, mode: EnhanceMode): RGBA {
  if (mode === 'original') {
    return { w: src.w, h: src.h, d: new Uint8ClampedArray(src.d) };
  }

  const gray = rgbaToGray(src);

  if (mode === 'bw') {
    const bg = estimateBackground(gray);
    const norm = divideBackground(gray, bg);
    const bin = sauvolaThreshold(norm);
    const clean = despeckle(bin, 4);
    return grayToRGBA(clean);
  }

  if (mode === 'gray') {
    const bg = estimateBackground(gray);
    const norm = divideBackground(gray, bg);
    const [lo, hi] = percentileBounds(norm.d, 0.005, 0.995);
    const span = hi - lo;
    const stretched = new Uint8Array(norm.d.length);
    for (let i = 0; i < norm.d.length; i++) {
      const v = Math.round(((norm.d[i] - lo) * 255) / span);
      stretched[i] = clamp255(v);
    }
    return grayToRGBA({ w: src.w, h: src.h, d: stretched });
  }

  // 'enhanced' / 'magic': shadow division on RGB + percentile stretch + gamma 0.95 + subtle unsharp mask
  const bg = estimateBackground(gray);
  const { w, h, d } = src;
  const n = w * h;
  const rCh = new Uint8Array(n);
  const gCh = new Uint8Array(n);
  const bCh = new Uint8Array(n);

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const bgVal = bg.d[i] > 24 ? bg.d[i] : 24;
    // Smooth illumination compensation preserves colors while lifting shadows to clean white
    const gain = Math.min(3.4, 255 / bgVal);
    rCh[i] = clamp255(Math.round(d[p] * gain));
    gCh[i] = clamp255(Math.round(d[p + 1] * gain));
    bCh[i] = clamp255(Math.round(d[p + 2] * gain));
  }

  const [rLo, rHi] = percentileBounds(rCh, 0.005, 0.995);
  const [gLo, gHi] = percentileBounds(gCh, 0.005, 0.995);
  const [bLo, bHi] = percentileBounds(bCh, 0.005, 0.995);

  const buildLut = (lo: number, hi: number): Uint8Array => {
    const lut = new Uint8Array(256);
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < 256; i++) {
      const t = Math.max(0, Math.min(1, (i - lo) / span));
      const gamma = Math.pow(t, 0.95);
      lut[i] = clamp255(Math.round(gamma * 255));
    }
    return lut;
  };

  const rLut = buildLut(rLo, rHi);
  const gLut = buildLut(gLo, gHi);
  const bLut = buildLut(bLo, bHi);

  for (let i = 0; i < n; i++) {
    rCh[i] = rLut[rCh[i]];
    gCh[i] = gLut[gCh[i]];
    bCh[i] = bLut[bCh[i]];
  }

  // Subtle unsharp mask on luma for crisp printed ink
  const baseLuma = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    baseLuma[i] = (77 * rCh[i] + 150 * gCh[i] + 29 * bCh[i] + 128) >> 8;
  }
  const blurLuma = boxBlurGray({ w, h, d: baseLuma }, 1);
  const amount = 0.5;
  const out = new Uint8ClampedArray(n * 4);

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const detail = (baseLuma[i] - blurLuma.d[i]) * amount;
    out[p] = clamp255(Math.round(rCh[i] + detail));
    out[p + 1] = clamp255(Math.round(gCh[i] + detail));
    out[p + 2] = clamp255(Math.round(bCh[i] + detail));
    out[p + 3] = 255;
  }

  return { w, h, d: out };
}
