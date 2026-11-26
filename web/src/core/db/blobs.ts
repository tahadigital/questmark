import { useEffect, useState } from 'react';
import { newId } from '../ids';
import type { BlobKind, StoredBlob } from '../types';
import { db } from './db';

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
  const record: StoredBlob = {
    id: newId(),
    kind,
    mime: data.type || 'application/octet-stream',
    width: dims ? dims.width : null,
    height: dims ? dims.height : null,
    size: data.size,
    sha256,
    createdAt: Date.now(),
    data,
  };
  await db.blobs.put(record);
  return record;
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
