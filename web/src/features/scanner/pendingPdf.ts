/**
 * Lightweight in-memory handoff for a `.pdf` file dropped on CaptureScreen
 * that immediately routes to ScannerScreen's PDF Importer (`#/scan?mode=pdf`).
 */
let pendingPdf: File | null = null;

export function setPendingPdfFile(file: File | null): void {
  pendingPdf = file;
}

export function consumePendingPdfFile(): File | null {
  const f = pendingPdf;
  pendingPdf = null;
  return f;
}
