import { unzlibSync, zlibSync } from 'fflate';
import type { Point, Quad, RGBA } from '../../../src/cv/types';

// ===== CRC32 & minimal RGBA PNG encoder/decoder (Node built-in zlib only) =====
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

export function encodePngRGBA(img: RGBA): Uint8Array {
  const { w, h, d } = img;
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, w, false);
  ihdrView.setUint32(4, h, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = w * 4;
  const raw = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    raw.set(d.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const compressed = zlibSync(raw, { level: 6 });

  const chunks = [
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', new Uint8Array(0)),
  ];
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

export function decodePngRGBA(png: Uint8Array): RGBA {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let offset = 8;
  let w = 0;
  let h = 0;
  let colorType = 6;
  const idatParts: Uint8Array[] = [];

  while (offset + 8 <= png.length) {
    const len = view.getUint32(offset, false);
    const type = String.fromCharCode(
      png[offset + 4],
      png[offset + 5],
      png[offset + 6],
      png[offset + 7],
    );
    const body = png.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      const bView = new DataView(body.buffer, body.byteOffset, body.byteLength);
      w = bView.getUint32(0, false);
      h = bView.getUint32(4, false);
      colorType = body[9];
    } else if (type === 'IDAT') {
      idatParts.push(body);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }

  const totalIdat = idatParts.reduce((s, p) => s + p.length, 0);
  const idat = new Uint8Array(totalIdat);
  let pos = 0;
  for (const p of idatParts) {
    idat.set(p, pos);
    pos += p.length;
  }

  const raw = unzlibSync(idat);
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = w * bpp;
  const recon = new Uint8Array(h * stride);

  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const f = raw[srcOff + x];
      const left = x >= bpp ? recon[dstOff + x - bpp] : 0;
      const up = y > 0 ? recon[dstOff - stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? recon[dstOff - stride + x - bpp] : 0;
      let val = f;
      if (filter === 1) val = (f + left) & 0xff;
      else if (filter === 2) val = (f + up) & 0xff;
      else if (filter === 3) val = (f + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (f + paeth(left, up, upLeft)) & 0xff;
      recon[dstOff + x] = val;
    }
  }

  const out = new Uint8ClampedArray(w * h * 4);
  if (bpp === 4) {
    out.set(recon);
  } else if (bpp === 3) {
    for (let i = 0, s = 0, d = 0; i < w * h; i++, s += 3, d += 4) {
      out[d] = recon[s];
      out[d + 1] = recon[s + 1];
      out[d + 2] = recon[s + 2];
      out[d + 3] = 255;
    }
  } else {
    for (let i = 0, d = 0; i < w * h; i++, d += 4) {
      const v = recon[i];
      out[d] = v;
      out[d + 1] = v;
      out[d + 2] = v;
      out[d + 3] = 255;
    }
  }
  return { w, h, d: out };
}

// ===== Synthetic drawing utilities for deterministic CV tests =====
export function createBlankRGBA(w: number, h: number, r = 255, g = 255, b = 255): RGBA {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = 255;
  }
  return { w, h, d };
}

export function fillRect(
  img: RGBA,
  x: number,
  y: number,
  rw: number,
  rh: number,
  r: number,
  g: number,
  b: number,
): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(img.w, Math.ceil(x + rw));
  const y1 = Math.min(img.h, Math.ceil(y + rh));
  for (let yy = y0; yy < y1; yy++) {
    const row = yy * img.w;
    for (let xx = x0; xx < x1; xx++) {
      const idx = (row + xx) << 2;
      img.d[idx] = r;
      img.d[idx + 1] = g;
      img.d[idx + 2] = b;
      img.d[idx + 3] = 255;
    }
  }
}

export function drawLine(
  img: RGBA,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  r: number,
  g: number,
  b: number,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  const half = Math.max(0.5, thickness * 0.5);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;
    fillRect(img, cx - half, cy - half, thickness, thickness, r, g, b);
  }
}

/**
 * Draw realistic simulated question text block + options inside a bounding box.
 */
export function drawQuestionBlock(
  img: RGBA,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
): void {
  // Bold question number square badge
  fillRect(img, x + 6, y + 8, 20, 18, 20, 22, 26);
  fillRect(img, x + 11, y + 12, 10, 10, 245, 245, 245);
  fillRect(img, x + 14, y + 14, 4, 6, 20, 22, 26);

  // Simulated text lines (dense realistic stroke clusters)
  let cy = y + 12;
  let lineIdx = 0;
  const optionsY = y + h - 54;
  while (cy + 10 < optionsY) {
    const startX = lineIdx < 2 ? x + 34 : x + 8;
    const maxW = x + w - 10;
    let cx = startX;
    let word = 0;
    while (cx + 18 < maxW) {
      const pseudo = ((seed * 31 + lineIdx * 17 + word * 13) % 7) + 3;
      const wordW = Math.min(maxW - cx, pseudo * 7);
      // Draw glyph-like strokes (not one giant solid bar)
      for (let gx = cx; gx < cx + wordW - 2; gx += 6) {
        const gh = 8 + ((gx + lineIdx) % 3);
        fillRect(img, gx, cy, 4, gh, 24, 26, 30);
      }
      cx += wordW + 8;
      word++;
    }
    cy += 18;
    lineIdx++;
    // Leave room for a small triangle diagram on odd seeds
    if (seed % 2 === 1 && lineIdx === 3 && cy + 75 < optionsY) {
      const gx = x + w * 0.28;
      const gy = cy + 6;
      const gw = Math.min(130, w * 0.44);
      const gh = 62;
      drawLine(img, gx, gy + gh, gx + gw, gy + gh, 3, 22, 24, 28);
      drawLine(img, gx, gy + gh, gx + gw * 0.35, gy, 3, 22, 24, 28);
      drawLine(img, gx + gw * 0.35, gy, gx + gw, gy + gh, 3, 22, 24, 28);
      cy += gh + 16;
    }
  }

  // A - E option circles + short labels in 2 compact rows
  const optRow1 = y + h - 42;
  const optRow2 = y + h - 20;
  const colStep = Math.max(46, Math.floor((w - 24) / 3));
  for (let o = 0; o < 5; o++) {
    const ox = x + 10 + (o % 3) * colStep;
    const oy = o < 3 ? optRow1 : optRow2;
    fillRect(img, ox, oy, 11, 11, 25, 28, 32);
    fillRect(img, ox + 3, oy + 3, 5, 5, 246, 246, 246);
    fillRect(img, ox + 16, oy + 2, 26, 7, 32, 34, 38);
  }
}

export function pointInConvexQuad(p: Point, q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(c) < 1e-9) continue;
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

export function boxIoU(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): number {
  const ix0 = Math.max(a.x, b.x);
  const iy0 = Math.max(a.y, b.y);
  const ix1 = Math.min(a.x + a.w, b.x + b.w);
  const iy1 = Math.min(a.y + a.h, b.y + b.h);
  const iw = Math.max(0, ix1 - ix0);
  const ih = Math.max(0, iy1 - iy0);
  const inter = iw * ih;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}
