import { useEffect, useState } from 'react';
import { newId } from '../ids';
import type { BlobKind, StoredBlob } from '../types';
import { db } from './db';

const SUPPORTED_AUDIO_MIME_PREFIXES = [
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/mpeg',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
];

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return await blob.arrayBuffer();
  }
  return await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Blob read failed'));
    reader.readAsArrayBuffer(blob);
  });
}

export async function sha256Hex(data: Blob | Uint8Array | ArrayBuffer): Promise<string> {
  let buf: ArrayBuffer;
  if (data instanceof Blob) {
    buf = await blobToArrayBuffer(data);
  } else if (data instanceof Uint8Array) {
    buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  } else {
    buf = data;
  }
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isAudioMime(mime: string | undefined | null): boolean {
  if (!mime) return false;
  const base = mime.toLowerCase().split(';')[0].trim();
  return base.startsWith('audio/') || SUPPORTED_AUDIO_MIME_PREFIXES.includes(base);
}

/**
 * Stores a binary Blob in IndexedDB deduplicated by SHA-256.
 * Audio blobs (`kind === 'audio'`, e.g., audio/webm, audio/mp4, audio/ogg) are stored
 * verbatim without image decoding/compression and always have null width/height.
 */
export async function putBlob(
  data: Blob,
  kind: BlobKind,
  dims?: { width: number; height: number },
): Promise<StoredBlob> {
  const sha256 = await sha256Hex(data);
  const existing = await db.blobs.where('sha256').equals(sha256).first();
  if (existing) {
    return existing;
  }

  const isAudio = kind === 'audio';
  const resolvedMime =
    data.type && data.type.trim().length > 0
      ? data.type.trim()
      : isAudio
        ? 'audio/webm'
        : kind === 'book_pdf' || kind === 'scan_pdf'
          ? 'application/pdf'
          : 'application/octet-stream';

  const record: StoredBlob = {
    id: newId(),
    kind,
    mime: resolvedMime,
    width: !isAudio && dims ? dims.width : null,
    height: !isAudio && dims ? dims.height : null,
    size: data.size,
    sha256,
    createdAt: Date.now(),
    data,
  };
  await db.blobs.put(record);
  return record;
}

/**
 * Convenience helper for storing Feynman voice notes without any image processing.
 */
export async function putAudioBlob(data: Blob): Promise<StoredBlob> {
  const mime = isAudioMime(data.type) ? data.type : 'audio/webm';
  const normalized = data.type === mime ? data : new Blob([data], { type: mime });
  return putBlob(normalized, 'audio');
}

export async function getBlob(id: string): Promise<StoredBlob | undefined> {
  return db.blobs.get(id);
}

export function useBlobUrl(id: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;

    db.blobs
      .get(id)
      .then((rec) => {
        if (!active) return;
        if (!rec) {
          setUrl(null);
          return;
        }
        objectUrl = URL.createObjectURL(rec.data);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (active) setUrl(null);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [id]);

  return url;
}

/**
 * Deletes a single blob if no active (non-deleted) record references it.
 */
export async function deleteBlobIfUnreferenced(blobId: string): Promise<boolean> {
  if (!blobId) return false;
  const [questions, scanDocs, books] = await Promise.all([
    db.questions.toArray(),
    db.scanDocs.toArray(),
    db.books.toArray(),
  ]);

  for (const q of questions) {
    if (q.deletedAt !== null) continue;
    if (
      q.audioNoteId === blobId ||
      q.imageIds.includes(blobId) ||
      q.solutionImageIds.includes(blobId)
    ) {
      return false;
    }
  }
  for (const doc of scanDocs) {
    if (doc.deletedAt !== null) continue;
    if (doc.pages.some((p) => p.rawBlobId === blobId || p.outBlobId === blobId)) {
      return false;
    }
  }
  for (const b of books) {
    if (b.deletedAt !== null) continue;
    if (b.pdfBlobId === blobId) {
      return false;
    }
  }

  const existing = await db.blobs.get(blobId);
  if (!existing) return false;
  await db.blobs.delete(blobId);
  return true;
}

export async function deleteOrphanBlobs(): Promise<number> {
  const referenced = new Set<string>();

  const [questions, scanDocs, books, allBlobs] = await Promise.all([
    db.questions.toArray(),
    db.scanDocs.toArray(),
    db.books.toArray(),
    db.blobs.toArray(),
  ]);

  for (const q of questions) {
    if (q.deletedAt !== null) continue;
    for (const bid of q.imageIds) referenced.add(bid);
    for (const bid of q.solutionImageIds) referenced.add(bid);
    if (q.audioNoteId) referenced.add(q.audioNoteId);
  }

  for (const doc of scanDocs) {
    if (doc.deletedAt !== null) continue;
    for (const p of doc.pages) {
      if (p.rawBlobId) referenced.add(p.rawBlobId);
      if (p.outBlobId) referenced.add(p.outBlobId);
    }
  }

  for (const b of books) {
    if (b.deletedAt !== null) continue;
    if (b.pdfBlobId) referenced.add(b.pdfBlobId);
  }

  const orphanIds = allBlobs.filter((b) => !referenced.has(b.id)).map((b) => b.id);
  if (orphanIds.length > 0) {
    await db.blobs.bulkDelete(orphanIds);
  }
  return orphanIds.length;
}
