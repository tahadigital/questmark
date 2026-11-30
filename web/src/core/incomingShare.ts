import { newId } from './ids';

export type IncomingShareKind = 'image' | 'pdf' | 'unknown';

export interface IncomingShareEncodedItem {
  name: string;
  mime: string;
  b64: string;
}

export interface IncomingShareEventDetail {
  files?: File[];
  items?: IncomingShareEncodedItem[];
}

export interface IncomingShareBatch {
  id: string;
  files: File[];
  kind: IncomingShareKind;
  receivedAt: number;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i;
const PDF_EXT_RE = /\.pdf$/i;

let queuedBatches: IncomingShareBatch[] = [];
const subscribers = new Set<(batch: IncomingShareBatch) => void>();

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || PDF_EXT_RE.test(file.name);
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name);
}

export function classifyIncomingFiles(files: File[]): {
  pdfs: File[];
  images: File[];
  others: File[];
} {
  const pdfs: File[] = [];
  const images: File[] = [];
  const others: File[] = [];

  for (const file of files) {
    if (isPdfFile(file)) {
      pdfs.push(file);
    } else if (isImageFile(file)) {
      images.push(file);
    } else {
      others.push(file);
    }
  }

  return { pdfs, images, others };
}

function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Extracts File[] from a `qm-incoming-share` CustomEvent.
 * Supports both `{ files: File[] }` (web/tests) and `{ items: [{ name, mime, b64 }] }`
 * (Android/macOS native bridge share intents).
 */
export function filesFromIncomingShareEvent(event: Event): File[] {
  const custom = event as CustomEvent<IncomingShareEventDetail | File[] | null | undefined>;
  const detail = custom.detail;
  if (!detail) return [];

  if (Array.isArray(detail)) {
    return detail.filter((f): f is File => typeof File !== 'undefined' && f instanceof File);
  }

  const out: File[] = [];
  if (Array.isArray(detail.files)) {
    for (const f of detail.files) {
      if (f && typeof f.name === 'string') {
        out.push(f);
      }
    }
  }

  if (Array.isArray(detail.items)) {
    for (const item of detail.items) {
      if (!item || typeof item.b64 !== 'string') continue;
      try {
        const bytes = base64ToUint8Array(item.b64);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const mime = item.mime || 'application/octet-stream';
        const name = item.name || (mime === 'application/pdf' ? 'paylasilan.pdf' : 'paylasilan.jpg');
        out.push(new File([copy], name, { type: mime }));
      } catch (err) {
        console.error('[incomingShare] Failed to decode base64 item:', err);
      }
    }
  }

  return out;
}

/**
 * Enqueues incoming shared files and notifies live listeners.
 */
export function enqueueIncomingShare(files: File[]): IncomingShareBatch | null {
  if (!files || files.length === 0) return null;
  const { pdfs, images } = classifyIncomingFiles(files);
  const kind: IncomingShareKind =
    pdfs.length > 0 ? 'pdf' : images.length > 0 ? 'image' : 'unknown';

  const batch: IncomingShareBatch = {
    id: newId(),
    files: [...files],
    kind,
    receivedAt: Date.now(),
  };

  queuedBatches.push(batch);

  for (const cb of Array.from(subscribers)) {
    try {
      cb(batch);
    } catch (err) {
      console.error('[incomingShare] subscriber error:', err);
    }
  }

  return batch;
}

/**
 * Non-destructively inspects queued incoming files (optionally filtered by kind).
 */
export function peekIncomingShare(kind?: IncomingShareKind): File[] {
  const matching = kind
    ? queuedBatches.filter((b) => b.kind === kind)
    : queuedBatches;
  return matching.flatMap((b) => b.files);
}

/**
 * Consumes and removes queued incoming files (optionally only for a given kind).
 */
export function consumeIncomingShare(kind?: IncomingShareKind): File[] {
  if (!kind) {
    const all = queuedBatches.flatMap((b) => b.files);
    queuedBatches = [];
    return all;
  }

  const matched: File[] = [];
  const remaining: IncomingShareBatch[] = [];
  for (const batch of queuedBatches) {
    if (batch.kind === kind) {
      matched.push(...batch.files);
    } else {
      remaining.push(batch);
    }
  }
  queuedBatches = remaining;
  return matched;
}

export function hasIncomingShare(kind?: IncomingShareKind): boolean {
  return peekIncomingShare(kind).length > 0;
}

export function clearIncomingShare(): void {
  queuedBatches = [];
}

/**
 * Subscribes to newly enqueued incoming share batches so already-mounted screens
 * (CaptureScreen, ScannerScreen) can consume shared files immediately without remounting.
 */
export function subscribeIncomingShare(cb: (batch: IncomingShareBatch) => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}
