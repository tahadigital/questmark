import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { Deneme } from '../../../src/core/types';
import { findDuplicateDeneme } from '../../../src/features/capture/DenemePicker';
import { advanceStickyMeta, DEFAULT_META } from '../../../src/features/capture/MetaForm';
import { buildScanPdfFromImages } from '../../../src/features/scanner/scanPdf';
import { createBlankRGBA, drawQuestionBlock, encodePngRGBA } from './pngHelper';

describe('Scanner PDF export & Capture helpers', () => {
  it('merges multiple scanned PNG pages into a valid multi-page PDF reloadable by pdf-lib', async () => {
    const p1Img = createBlankRGBA(400, 560, 255, 255, 255);
    drawQuestionBlock(p1Img, 20, 20, 360, 240, 1);
    const p2Img = createBlankRGBA(400, 560, 255, 255, 255);
    drawQuestionBlock(p2Img, 20, 20, 360, 240, 2);

    const png1 = encodePngRGBA(p1Img);
    const png2 = encodePngRGBA(p2Img);

    const pdfBlob = await buildScanPdfFromImages([
      { data: png1, mime: 'image/png' },
      { data: png2, mime: 'image/png' },
    ]);
    expect(pdfBlob.type).toBe('application/pdf');

    const ab = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
      reader.readAsArrayBuffer(pdfBlob);
    });
    const bytes = new Uint8Array(ab);
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');

    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(2);
  });

  it('deduplicates Turkish deneme names via norm() normalization', () => {
    const existing: Deneme[] = [
      {
        id: 'd-1',
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
        name: 'Özdebir TYT TG-4',
        publisher: 'Özdebir',
        date: '2026-11-20',
        exam: 'TYT',
        nets: null,
        note: '',
      },
    ];

    expect(findDuplicateDeneme('ozdebir tyt tg 4', 'TYT', existing)?.id).toBe('d-1');
    expect(findDuplicateDeneme('ÖZDEBİR 4', 'TYT', existing)?.id).toBe('d-1');
    expect(findDuplicateDeneme('Özdebir TYT TG-5', 'TYT', existing)).toBeNull();
    expect(findDuplicateDeneme('3D TYT Deneme 4', 'TYT', existing)).toBeNull();
  });

  it('advances sticky meta keeping exam/subject/deneme and auto-incrementing questionNo', () => {
    const cur = {
      ...DEFAULT_META,
      exam: 'TYT' as const,
      subjectId: 'tyt-mat',
      topicId: 'tyt-mat-sayi-kesir-problemleri',
      denemeId: 'd-1',
      source: 'Özdebir',
      questionNo: 27,
      correctAnswer: 'C' as const,
      userAnswer: 'A' as const,
      note: 'İşlem hatası',
      tags: ['hız'],
      difficulty: 4 as const,
    };

    const next = advanceStickyMeta(cur, 1);
    expect(next.exam).toBe('TYT');
    expect(next.subjectId).toBe('tyt-mat');
    expect(next.topicId).toBe('tyt-mat-sayi-kesir-problemleri');
    expect(next.denemeId).toBe('d-1');
    expect(next.source).toBe('Özdebir');
    expect(next.questionNo).toBe(28);
    expect(next.correctAnswer).toBeNull();
    expect(next.userAnswer).toBeNull();
    expect(next.note).toBe('');
    expect(next.tags).toEqual([]);
    expect(next.difficulty).toBeNull();
  });
});
