import { getBlob, putBlob } from '../../core/db/blobs';
import { slugify } from '../../core/ids';
import { downscale } from '../../core/image/imageUtils';
import { platform } from '../../core/platform';
import { todayIso } from '../../core/time';
import type { ScanDoc, ScanPage } from '../../core/types';

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

export interface ScanPdfPageInput {
  data: Blob | Uint8Array;
  mime?: string;
}

async function toUint8Array(input: Blob | Uint8Array): Promise<Uint8Array> {
  if (input instanceof Uint8Array) return input;
  if (typeof input.arrayBuffer === 'function') {
    return new Uint8Array(await input.arrayBuffer());
  }
  return await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Blob read failed'));
    reader.readAsArrayBuffer(input);
  });
}

/**
 * Pure multi-page PDF builder taking image Blobs or raw PNG/JPEG Uint8Arrays (lazy-loads `pdf-lib`).
 */
export async function buildScanPdfFromImages(items: readonly ScanPdfPageInput[]): Promise<Blob> {
  if (items.length === 0) {
    throw new Error('PDF oluşturmak için en az bir sayfa gerekli');
  }

  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Questmark Tarama Belgesi');
  pdfDoc.setCreator('Questmark');
  pdfDoc.setProducer('Questmark Local Scanner');

  let addedPages = 0;

  for (const item of items) {
    const mime = (
      item.mime ||
      (item.data instanceof Blob ? item.data.type : '') ||
      ''
    ).toLowerCase();

    let embedded;
    if (mime === 'image/png') {
      const bytes = await toUint8Array(item.data);
      embedded = await pdfDoc.embedPng(bytes);
    } else if (mime === 'image/jpeg' || mime === 'image/jpg') {
      const bytes = await toUint8Array(item.data);
      embedded = await pdfDoc.embedJpg(bytes);
    } else if (item.data instanceof Blob) {
      const jpegBlob = await downscale(item.data, 2000, 0.85, 'image/jpeg');
      const bytes = await toUint8Array(jpegBlob);
      embedded = await pdfDoc.embedJpg(bytes);
    } else {
      embedded = await pdfDoc.embedPng(item.data);
    }

    const imgW = embedded.width;
    const imgH = embedded.height;
    const landscape = imgW > imgH * 1.15;
    const pageW = landscape ? A4_HEIGHT_PT : A4_WIDTH_PT;
    const pageH = landscape ? A4_WIDTH_PT : A4_HEIGHT_PT;

    const page = pdfDoc.addPage([pageW, pageH]);
    const scale = Math.min(pageW / imgW, pageH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const dx = (pageW - drawW) / 2;
    const dy = (pageH - drawH) / 2;

    page.drawImage(embedded, {
      x: dx,
      y: dy,
      width: drawW,
      height: drawH,
    });
    addedPages++;
  }

  if (addedPages === 0) {
    throw new Error('PDF içine eklenecek geçerli sayfa bulunamadı');
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  return new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
}

/**
 * Merge scanned pages into a clean multi-page A4 PDF using lazy-loaded `pdf-lib`.
 * Uses lossless PNG embedding for B&W pages and JPEG embedding for color/gray pages.
 */
export async function buildScanPdf(pages: readonly ScanPage[]): Promise<Blob> {
  const inputs: ScanPdfPageInput[] = [];
  for (const p of pages) {
    const blobId = p.outBlobId ?? p.rawBlobId;
    const stored = await getBlob(blobId);
    if (!stored) continue;
    inputs.push({ data: stored.data, mime: stored.mime || stored.data.type });
  }
  return buildScanPdfFromImages(inputs);
}

/**
 * Build, store as `scan_pdf` blob, and save or share a multi-page ScanDoc PDF.
 */
export async function exportScanPdf(
  doc: ScanDoc,
  action: 'save' | 'share' = 'save',
): Promise<{ ok: boolean; blob: Blob; filename: string }> {
  const blob = await buildScanPdf(doc.pages);
  await putBlob(blob, 'scan_pdf');

  const dateTag = todayIso().replace(/-/g, '');
  const filename = `${slugify(doc.title || 'tarama')}-${dateTag}.pdf`;

  if (action === 'share') {
    await platform.shareFile(filename, blob, 'application/pdf');
    return { ok: true, blob, filename };
  }

  const res = await platform.saveFile(filename, blob, 'application/pdf');
  return { ok: res.ok, blob, filename };
}
