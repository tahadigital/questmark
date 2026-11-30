import { sha256Hex } from '../core/db/blobs';
import { SCHEMA_VERSION } from '../core/db/db';
import type { BlobKind, QmarkManifest } from '../core/types';
import { ArchiveError, SUPPORTED_FORMAT_VERSION } from './types';

export const DATA_FILES = [
  'data/questions.json',
  'data/denemeler.json',
  'data/reviewLogs.json',
  'data/errorLog.json',
  'data/books.json',
  'data/scanDocs.json',
  'data/sessions.json',
  'data/settings.json',
  'data/aiCache.json',
] as const;

export const OPTIONAL_DATA_FILES = ['data/customTopics.json', 'data/miniExams.json'] as const;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
};

export function extensionForMime(mime: string, kind?: BlobKind): string {
  const normalized = (mime || '').toLowerCase().split(';')[0].trim();
  if (MIME_TO_EXT[normalized]) {
    return MIME_TO_EXT[normalized];
  }
  if (kind === 'book_pdf' || kind === 'scan_pdf') return 'pdf';
  if (kind === 'audio') return 'webm';
  if (normalized.startsWith('image/')) {
    const sub = normalized.slice('image/'.length).replace(/[^a-z0-9]/g, '');
    return sub || 'bin';
  }
  return 'bin';
}

export function blobArchivePath(sha256: string, mime: string, kind?: BlobKind): string {
  const safeSha = sha256.toLowerCase().replace(/[^a-f0-9]/g, '');
  return `blobs/${safeSha}.${extensionForMime(mime, kind)}`;
}

export async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  return sha256Hex(bytes);
}

export function validateManifest(raw: unknown): QmarkManifest {
  if (!raw || typeof raw !== 'object') {
    throw new ArchiveError('INVALID_ARCHIVE', 'Arşiv manifest dosyası okunamadı.');
  }
  const m = raw as Partial<QmarkManifest>;

  if (m.format !== 'questmark-archive') {
    throw new ArchiveError(
      'INVALID_ARCHIVE',
      'Bu dosya geçerli bir Questmark (.qmark) yedek arşivi değil.',
    );
  }

  if (typeof m.formatVersion !== 'number' || !Number.isInteger(m.formatVersion) || m.formatVersion < 1) {
    throw new ArchiveError('INVALID_ARCHIVE', 'Arşiv biçim sürümü geçersiz.');
  }

  if (m.formatVersion > SUPPORTED_FORMAT_VERSION) {
    throw new ArchiveError(
      'UNSUPPORTED_FORMAT',
      `Bu yedek daha yeni bir arşiv biçimiyle (v${m.formatVersion}) oluşturulmuş. Uygulamayı güncelle.`,
    );
  }

  if (typeof m.schemaVersion !== 'number' || !Number.isInteger(m.schemaVersion) || m.schemaVersion < 1) {
    throw new ArchiveError('INVALID_ARCHIVE', 'Arşiv veritabanı şema sürümü geçersiz.');
  }

  if (m.schemaVersion > SCHEMA_VERSION) {
    throw new ArchiveError(
      'UNSUPPORTED_SCHEMA',
      `Bu yedek daha yeni bir şema sürümüyle (v${m.schemaVersion}) oluşturulmuş. Uygulamayı güncelle.`,
    );
  }

  if (!m.checksums || typeof m.checksums !== 'object') {
    throw new ArchiveError('INVALID_ARCHIVE', 'Arşiv doğrulama özetleri (checksums) eksik.');
  }

  if (!Array.isArray(m.blobs)) {
    throw new ArchiveError('INVALID_ARCHIVE', 'Arşiv medya listesi eksik veya bozuk.');
  }

  if (!m.counts || typeof m.counts !== 'object') {
    throw new ArchiveError('INVALID_ARCHIVE', 'Arşiv kayıt sayıları eksik.');
  }

  if (!m.includes || typeof m.includes !== 'object') {
    throw new ArchiveError('INVALID_ARCHIVE', 'Arşiv kapsam bilgisi eksik.');
  }

  return m as QmarkManifest;
}
