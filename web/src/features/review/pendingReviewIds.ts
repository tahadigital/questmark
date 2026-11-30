/**
 * Lightweight in-memory handoff for launching a ReviewSession with an exact list of
 * question IDs (e.g., wrong questions from an ÖSYM Mini Deneme).
 */
let pendingIds: string[] | null = null;

export function setPendingReviewQuestionIds(ids: string[] | null): void {
  pendingIds = ids && ids.length > 0 ? [...ids] : null;
}

export function consumePendingReviewQuestionIds(): string[] | null {
  const out = pendingIds;
  pendingIds = null;
  return out;
}

/**
 * Reads an optional comma-separated `ids` query parameter from the current URL hash
 * (e.g. `#/review/session?o=...&ids=q1,q2`) so deep links & reloads preserve exact questions.
 */
export function readReviewIdsFromHash(): string[] | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) return null;
  const params = new URLSearchParams(hash.slice(qIdx + 1));
  const raw = params.get('ids');
  if (!raw) return null;
  const ids = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return ids.length > 0 ? ids : null;
}
