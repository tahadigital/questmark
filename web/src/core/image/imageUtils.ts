export async function loadBitmap(src: Blob): Promise<ImageBitmap> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(src, { imageOrientation: 'from-image' });
    } catch {
      return await createImageBitmap(src);
    }
  }
  throw new Error('createImageBitmap is not available in this environment');
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
}

export async function toImageData(b: ImageBitmap, maxSide?: number): Promise<ImageData> {
  let w = b.width;
  let h = b.height;
  if (maxSide && Math.max(w, h) > maxSide) {
    const scale = maxSide / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  ctx.drawImage(b, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export async function encode(
  img: ImageData | ImageBitmap | HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png' | 'image/webp',
  quality = 0.85,
): Promise<Blob> {
  let canvas: HTMLCanvasElement;
  if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) {
    canvas = img;
  } else if (typeof ImageData !== 'undefined' && img instanceof ImageData) {
    canvas = makeCanvas(img.width, img.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.putImageData(img, 0, 0);
  } else {
    const bmp = img as ImageBitmap;
    canvas = makeCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.drawImage(bmp, 0, 0);
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode image as ${mime}`));
      },
      mime,
      mime === 'image/png' ? undefined : quality,
    );
  });
}

export async function downscale(
  src: Blob,
  maxSide: number,
  quality = 0.85,
  mime: 'image/jpeg' | 'image/png' | 'image/webp' = 'image/jpeg',
): Promise<Blob> {
  const bmp = await loadBitmap(src);
  try {
    const longest = Math.max(bmp.width, bmp.height);
    const scale = longest > maxSide ? maxSide / longest : 1;
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = makeCanvas(w, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(bmp, 0, 0, w, h);
    return await encode(canvas, mime, quality);
  } finally {
    bmp.close?.();
  }
}

export async function cropRect(
  src: Blob,
  r: { x: number; y: number; w: number; h: number },
  rotation: 0 | 90 | 180 | 270 = 0,
): Promise<Blob> {
  const bmp = await loadBitmap(src);
  try {
    const sx = Math.max(0, Math.min(bmp.width - 1, Math.round(r.x)));
    const sy = Math.max(0, Math.min(bmp.height - 1, Math.round(r.y)));
    const sw = Math.max(1, Math.min(bmp.width - sx, Math.round(r.w)));
    const sh = Math.max(1, Math.min(bmp.height - sy, Math.round(r.h)));

    // Clamp max side to 2000px per storage policy (§4.6)
    const maxSide = 2000;
    const scale = Math.max(sw, sh) > maxSide ? maxSide / Math.max(sw, sh) : 1;
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    const swap = rotation === 90 || rotation === 270;
    const cw = swap ? dh : dw;
    const ch = swap ? dw : dh;

    const canvas = makeCanvas(cw, ch);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cw, ch);

    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(bmp, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);

    return await encode(canvas, 'image/jpeg', 0.85);
  } finally {
    bmp.close?.();
  }
}

export async function makeThumbnail(src: Blob, maxSide = 360): Promise<Blob> {
  return downscale(src, maxSide, 0.78, 'image/jpeg');
}

export async function getImageDimensions(src: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bmp = await loadBitmap(src);
    const dims = { width: bmp.width, height: bmp.height };
    bmp.close?.();
    return dims;
  } catch {
    return null;
  }
}

export async function blobToBase64(b: Blob): Promise<string> {
  if (typeof b.arrayBuffer === 'function') {
    const buf = await b.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Base64 encoding failed'));
    reader.readAsDataURL(b);
  });
}
