// ============================================================================
// Questmark v3.0 — Beta Community API Configuration & Shared DTOs
// Live Cloudflare Pages + D1 + KV backend (hesapsız ortak alan).
// ============================================================================

/** Primary Cloudflare Pages deployment (no .mavie. subdomain). */
export const COMMUNITY_API_BASE = 'https://questmark.pages.dev';

/** Backup Cloudflare Workers endpoint backed by the identical D1 + KV store. */
export const COMMUNITY_API_FALLBACK = 'https://questmark.mavie.workers.dev';

/** Public web URL for the Beta Community feed. */
export const COMMUNITY_WEB_URL = `${COMMUNITY_API_BASE}/topluluk`;

/** Maximum PDF attachment size accepted by the Cloudflare KV upload endpoint (5 MB). */
export const COMMUNITY_MAX_PDF_BYTES = 5 * 1024 * 1024;

/** Maximum image (PNG/JPEG/WebP) attachment size accepted by the upload endpoint (3 MB). */
export const COMMUNITY_MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** Alias for maximum overall upload size (5 MB). */
export const COMMUNITY_MAX_FILE_BYTES = COMMUNITY_MAX_PDF_BYTES;

export type CommunityCategory = 'blog' | 'soru' | 'pdf' | 'strateji';

export type CommunityExam = 'TYT' | 'AYT' | 'YDT' | 'Genel';

export const COMMUNITY_CATEGORIES: readonly CommunityCategory[] = [
  'blog',
  'soru',
  'pdf',
  'strateji',
] as const;

export const COMMUNITY_CATEGORY_LABELS: Record<CommunityCategory, string> = {
  blog: 'Blog / Deneyim',
  soru: 'Soru Paylaşımı',
  pdf: 'PDF / Not',
  strateji: 'Strateji',
};

export const COMMUNITY_EXAMS: readonly CommunityExam[] = ['Genel', 'TYT', 'AYT', 'YDT'] as const;

export interface CommunityPost {
  id: string;
  authorName: string;
  category: CommunityCategory;
  examType: CommunityExam;
  subject: string;
  title: string;
  body: string;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSize: number | null;
  attachmentKey: string | null;
  attachmentUrl: string | null;
  likes: number;
  reports: number;
  commentCount: number;
  createdAt: number;
}

export interface CommunityComment {
  id: string;
  postId: string;
  authorName: string;
  body: string;
  createdAt: number;
}

export interface CommunityPostListResponse {
  posts: CommunityPost[];
  total: number;
}

export interface CommunityPostDetailResponse {
  post: CommunityPost;
  comments: CommunityComment[];
}

export interface CreateCommunityPostResponse {
  post: CommunityPost;
  deleteToken: string;
}

const TRUSTED_COMMUNITY_ORIGINS = new Set<string>([
  COMMUNITY_API_BASE.replace(/\/+$/, ''),
  COMMUNITY_API_FALLBACK.replace(/\/+$/, ''),
]);

export function isTrustedCommunityFileUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes('\\') || trimmed.includes('\0')) return false;
  try {
    const parsed = new URL(trimmed, COMMUNITY_API_BASE);
    if (parsed.protocol !== 'https:') return false;
    if (!TRUSTED_COMMUNITY_ORIGINS.has(parsed.origin)) return false;
    const path = parsed.pathname;
    if (!path.startsWith('/api/files/') || path.length <= '/api/files/'.length) return false;
    const lowerPath = path.toLowerCase();
    if (
      path.includes('..') ||
      lowerPath.includes('%2e%2e') ||
      lowerPath.includes('%5c') ||
      lowerPath.includes('%00')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function communityFileUrl(
  attachmentKey: string,
  base: string = COMMUNITY_API_BASE,
): string {
  const cleanBase = base.replace(/\/+$/, '');
  const safeBase = TRUSTED_COMMUNITY_ORIGINS.has(cleanBase) ? cleanBase : COMMUNITY_API_BASE;
  return `${safeBase}/api/files/${encodeURIComponent(attachmentKey)}`;
}

function asCategory(raw: unknown): CommunityCategory {
  if (raw === 'blog' || raw === 'soru' || raw === 'pdf' || raw === 'strateji') {
    return raw;
  }
  return 'blog';
}

function asExam(raw: unknown): CommunityExam {
  if (raw === 'TYT' || raw === 'AYT' || raw === 'YDT' || raw === 'Genel') {
    return raw;
  }
  return 'Genel';
}

function asNullableString(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

function asNullableNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Normalizes a post JSON object returned by the Cloudflare Worker regardless of
 * whether fields are serialized in snake_case (D1 column names) or camelCase.
 */
export function normalizeCommunityPost(
  raw: Record<string, unknown>,
  base: string = COMMUNITY_API_BASE,
): CommunityPost {
  const attachmentKey = asNullableString(raw.attachmentKey ?? raw.attachment_key);
  const rawUrl = asNullableString(raw.attachmentUrl ?? raw.attachment_url);
  const cleanBase = base.replace(/\/+$/, '');
  const safeBase = TRUSTED_COMMUNITY_ORIGINS.has(cleanBase) ? cleanBase : COMMUNITY_API_BASE;

  let attachmentUrl: string | null = null;
  if (rawUrl) {
    const trimmedRaw = rawUrl.trim();
    const candidate = trimmedRaw.startsWith('/api/files/')
      ? `${safeBase}${trimmedRaw}`
      : trimmedRaw;
    if (isTrustedCommunityFileUrl(candidate)) {
      attachmentUrl = candidate;
    }
  }
  if (!attachmentUrl && attachmentKey && !attachmentKey.includes('..') && !attachmentKey.includes('\\')) {
    const built = communityFileUrl(attachmentKey, safeBase);
    if (isTrustedCommunityFileUrl(built)) {
      attachmentUrl = built;
    }
  }

  return {
    id: String(raw.id ?? ''),
    authorName: String(raw.authorName ?? raw.author_name ?? 'Anonim Öğrenci'),
    category: asCategory(raw.category),
    examType: asExam(raw.examType ?? raw.exam_type),
    subject: String(raw.subject ?? 'Genel'),
    title: String(raw.title ?? ''),
    body: String(raw.body ?? ''),
    attachmentName: asNullableString(raw.attachmentName ?? raw.attachment_name),
    attachmentMime: asNullableString(raw.attachmentMime ?? raw.attachment_mime),
    attachmentSize: asNullableNumber(raw.attachmentSize ?? raw.attachment_size),
    attachmentKey,
    attachmentUrl,
    likes: Number(raw.likes ?? 0) || 0,
    reports: Number(raw.reports ?? 0) || 0,
    commentCount: Number(raw.commentCount ?? raw.comment_count ?? 0) || 0,
    createdAt: Number(raw.createdAt ?? raw.created_at ?? Date.now()) || Date.now(),
  };
}

/**
 * Normalizes a comment JSON object returned by the Cloudflare Worker.
 */
export function normalizeCommunityComment(raw: Record<string, unknown>): CommunityComment {
  return {
    id: String(raw.id ?? ''),
    postId: String(raw.postId ?? raw.post_id ?? ''),
    authorName: String(raw.authorName ?? raw.author_name ?? 'Anonim Öğrenci'),
    body: String(raw.body ?? ''),
    createdAt: Number(raw.createdAt ?? raw.created_at ?? Date.now()) || Date.now(),
  };
}
