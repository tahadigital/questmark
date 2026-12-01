import {
  COMMUNITY_API_BASE,
  COMMUNITY_API_FALLBACK,
  COMMUNITY_MAX_IMAGE_BYTES,
  COMMUNITY_MAX_PDF_BYTES,
  normalizeCommunityComment,
  normalizeCommunityPost,
  type CommunityCategory,
  type CommunityComment,
  type CommunityExam,
  type CommunityPost,
  type CommunityPostDetailResponse,
  type CommunityPostListResponse,
  type CreateCommunityPostResponse,
} from '../../core/communityConfig';

export const COMMUNITY_DELETE_TOKENS_KEY = 'qm_community_delete_tokens';
export const COMMUNITY_LIKED_POSTS_KEY = 'qm_community_liked_posts';

export const COMMUNITY_TITLE_MIN = 3;
export const COMMUNITY_TITLE_MAX = 140;
export const COMMUNITY_BODY_MIN = 5;
export const COMMUNITY_BODY_MAX = 6000;
export const COMMUNITY_COMMENT_MIN = 2;
export const COMMUNITY_COMMENT_MAX = 2000;
export const COMMUNITY_AUTHOR_MAX = 48;
export const COMMUNITY_SUBJECT_MAX = 60;

export const COMMUNITY_ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const COMMUNITY_ALLOWED_PDF_MIME = 'application/pdf';

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);

const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 30_000;

export class CommunityApiError extends Error {
  readonly status?: number;
  readonly isNetworkError: boolean;
  readonly isConflict: boolean;

  constructor(
    message: string,
    opts?: { status?: number; isNetworkError?: boolean },
  ) {
    super(message);
    this.name = 'CommunityApiError';
    this.status = opts?.status;
    this.isNetworkError = Boolean(opts?.isNetworkError);
    this.isConflict = opts?.status === 409;
  }
}

export interface ListPostsParams {
  category?: CommunityCategory | 'all' | '';
  exam?: CommunityExam | 'all' | '';
  q?: string;
  limit?: number;
  offset?: number;
  signal?: AbortSignal;
}

export interface CreateCommunityPostInput {
  authorName?: string;
  category: CommunityCategory;
  examType: CommunityExam;
  subject: string;
  title: string;
  body: string;
  file?: File | null;
}

export interface AddCommentInput {
  authorName?: string;
  body: string;
}

export interface LikePostResponse {
  id: string;
  likes: number;
}

export interface ReportPostResponse {
  id: string;
  reports: number;
  hidden: boolean;
}

export interface DeletePostResponse {
  deleted: true;
  id: string;
}

export interface FileValidationResult {
  ok: boolean;
  kind?: 'pdf' | 'image';
  error?: string;
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx < 0) return '';
  return name.slice(idx + 1).trim().toLowerCase();
}

/**
 * Validates a community attachment (PDF <= 5 MB or PNG/JPEG/WebP <= 3 MB)
 * with clear Turkish error messages before uploading to Cloudflare KV.
 */
export function validateCommunityFile(file: File | null | undefined): FileValidationResult {
  if (!file) {
    return { ok: true };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: 'Seçilen dosya boş görünüyor. Lütfen geçerli bir dosya seç.',
    };
  }

  const mime = (file.type || '').trim().toLowerCase();
  const ext = getFileExtension(file.name || '');

  const isPdf =
    mime === COMMUNITY_ALLOWED_PDF_MIME ||
    ((mime === '' || mime === 'application/octet-stream') && ext === 'pdf');

  if (isPdf) {
    if (file.size > COMMUNITY_MAX_PDF_BYTES) {
      return {
        ok: false,
        error: 'PDF dosyası en fazla 5 MB olabilir.',
      };
    }
    return { ok: true, kind: 'pdf' };
  }

  const isImage =
    COMMUNITY_ALLOWED_IMAGE_MIMES.has(mime) ||
    ((mime === '' || mime === 'application/octet-stream') && IMAGE_EXTENSIONS.has(ext));

  if (isImage) {
    if (file.size > COMMUNITY_MAX_IMAGE_BYTES) {
      return {
        ok: false,
        error: 'Görsel dosyası en fazla 3 MB olabilir.',
      };
    }
    return { ok: true, kind: 'image' };
  }

  return {
    ok: false,
    error:
      'Desteklenmeyen dosya türü. Yalnızca PDF (en fazla 5 MB) veya PNG, JPEG, WebP görsel (en fazla 3 MB) yükleyebilirsin.',
  };
}

export function isSafeCommunityUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || trimmed.startsWith('/api/files/');
}

export function isImageAttachment(
  post: Pick<CommunityPost, 'attachmentMime' | 'attachmentName' | 'attachmentUrl'>,
): boolean {
  if (!isSafeCommunityUrl(post.attachmentUrl)) return false;
  const mime = (post.attachmentMime || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  const ext = getFileExtension(post.attachmentName || post.attachmentUrl || '');
  return IMAGE_EXTENSIONS.has(ext);
}

export function isPdfAttachment(
  post: Pick<CommunityPost, 'attachmentMime' | 'attachmentName' | 'attachmentUrl'>,
): boolean {
  if (!isSafeCommunityUrl(post.attachmentUrl)) return false;
  const mime = (post.attachmentMime || '').toLowerCase();
  if (mime === COMMUNITY_ALLOWED_PDF_MIME) return true;
  const ext = getFileExtension(post.attachmentName || post.attachmentUrl || '');
  return ext === 'pdf';
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2).replace('.', ',')} MB`;
}

export function formatRelativeTimeTr(timestampMs: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(timestampMs)) return '';
  const diffSec = Math.floor((nowMs - timestampMs) / 1000);
  if (diffSec < 45) return 'Az önce';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} gün önce`;

  const date = new Date(timestampMs);
  const now = new Date(nowMs);
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric',
      month: 'short',
      year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
    }).format(date);
  } catch {
    return `${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`;
  }
}

// ============================================================================
// Local deleteToken & liked-post stores (wrapped in try/catch for private mode)
// ============================================================================

function readTokenMap(): Record<string, string> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(COMMUNITY_DELETE_TOKENS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.length > 0) {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeTokenMap(map: Record<string, string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(COMMUNITY_DELETE_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // ignore private browsing / quota errors
  }
}

export function saveDeleteToken(postId: string, token: string): void {
  if (!postId || !token) return;
  const map = readTokenMap();
  map[postId] = token;
  writeTokenMap(map);
}

export function getDeleteToken(postId: string): string | null {
  if (!postId) return null;
  const map = readTokenMap();
  return map[postId] ?? null;
}

export function removeDeleteToken(postId: string): void {
  if (!postId) return;
  const map = readTokenMap();
  if (!(postId in map)) return;
  delete map[postId];
  writeTokenMap(map);
}

export function getOwnedPostIds(): Set<string> {
  return new Set(Object.keys(readTokenMap()));
}

export function getLikedPostIds(): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(COMMUNITY_LIKED_POSTS_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0));
  } catch {
    return new Set();
  }
}

export function markPostLikedLocally(postId: string): void {
  if (!postId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const next = getLikedPostIds();
    next.add(postId);
    const trimmed = Array.from(next).slice(-200);
    localStorage.setItem(COMMUNITY_LIKED_POSTS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

// ============================================================================
// HTTP Transport with Automatic Primary -> Fallback Failover
// ============================================================================

const API_BASES: readonly string[] = [
  COMMUNITY_API_BASE.replace(/\/+$/, ''),
  COMMUNITY_API_FALLBACK.replace(/\/+$/, ''),
];

interface JsonRequestResult {
  data: Record<string, unknown>;
  base: string;
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
  return name === 'AbortError' || message.toLowerCase().includes('aborted');
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await res.json();
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function extractErrorMessage(
  data: Record<string, unknown> | null,
  status: number,
): string {
  if (data && typeof data.error === 'string' && data.error.trim().length > 0) {
    return data.error.trim();
  }
  if (status === 404) return 'Aranan paylaşım bulunamadı.';
  if (status === 409) return 'Bu işlem daha önce yapılmış.';
  if (status === 413) return 'Gönderilen dosya boyut sınırını aşıyor.';
  if (status === 429) return 'Çok sık istek gönderildi. Lütfen biraz bekleyip tekrar dene.';
  if (status >= 500) return 'Topluluk sunucusu geçici olarak yanıt veremiyor. Lütfen tekrar dene.';
  return `İstek başarısız oldu (${status}).`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new CommunityApiError(
        'Bağlantı zaman aşımına uğradı. İnternet bağlantını kontrol edip tekrar dene.',
        { isNetworkError: true },
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function requestCommunityApi(
  path: string,
  buildInit: () => RequestInit,
  opts?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<JsonRequestResult> {
  const timeoutMs = opts?.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const externalSignal = opts?.signal;
  let lastError: CommunityApiError | null = null;

  for (let i = 0; i < API_BASES.length; i += 1) {
    const base = API_BASES[i];
    const url = `${base}${path}`;

    try {
      const res = await fetchWithTimeout(url, buildInit(), timeoutMs, externalSignal);
      const data = await parseJsonSafe(res);

      if (res.ok) {
        return { data: data ?? {}, base };
      }

      const message = extractErrorMessage(data, res.status);
      const apiErr = new CommunityApiError(message, {
        status: res.status,
        isNetworkError: false,
      });

      // Retry on fallback only for 5xx server errors; 4xx errors are authoritative.
      if (res.status >= 500 && i < API_BASES.length - 1) {
        lastError = apiErr;
        continue;
      }

      throw apiErr;
    } catch (err) {
      if (err instanceof CommunityApiError && !err.isNetworkError) {
        throw err;
      }
      if (externalSignal?.aborted && isAbortError(err)) {
        throw err;
      }

      lastError =
        err instanceof CommunityApiError
          ? err
          : new CommunityApiError(
              'Topluluk sunucusuna ulaşılamıyor. İnternet bağlantını kontrol edip tekrar dene.',
              { isNetworkError: true },
            );

      // Continue to fallback base on network errors if available.
      if (i < API_BASES.length - 1) {
        continue;
      }
    }
  }

  throw (
    lastError ??
    new CommunityApiError(
      'Topluluk sunucusuna ulaşılamıyor. İnternet bağlantını kontrol edip tekrar dene.',
      { isNetworkError: true },
    )
  );
}

// ============================================================================
// Public Typed API Methods
// ============================================================================

export async function listPosts(
  params: ListPostsParams = {},
): Promise<CommunityPostListResponse> {
  const qs = new URLSearchParams();
  if (params.category && params.category !== 'all') {
    qs.set('category', params.category);
  }
  if (params.exam && params.exam !== 'all') {
    qs.set('exam', params.exam);
  }
  const trimmedQ = params.q?.trim();
  if (trimmedQ) {
    qs.set('q', trimmedQ);
  }
  if (typeof params.limit === 'number' && Number.isFinite(params.limit)) {
    qs.set('limit', String(Math.max(1, Math.min(50, Math.floor(params.limit)))));
  }
  if (typeof params.offset === 'number' && Number.isFinite(params.offset) && params.offset > 0) {
    qs.set('offset', String(Math.floor(params.offset)));
  }

  const query = qs.toString();
  const path = query ? `/api/posts?${query}` : '/api/posts';

  const { data, base } = await requestCommunityApi(
    path,
    () => ({
      method: 'GET',
      headers: { Accept: 'application/json' },
    }),
    { signal: params.signal },
  );

  const rawPosts = Array.isArray(data.posts) ? data.posts : [];
  const posts: CommunityPost[] = rawPosts
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => normalizeCommunityPost(item, base));

  const total =
    typeof data.total === 'number' && Number.isFinite(data.total)
      ? data.total
      : posts.length;

  return { posts, total };
}

export async function getPostDetail(
  id: string,
  signal?: AbortSignal,
): Promise<CommunityPostDetailResponse> {
  const cleanId = id.trim();
  if (!cleanId) {
    throw new CommunityApiError('Geçersiz paylaşım kimliği.', { status: 400 });
  }

  const { data, base } = await requestCommunityApi(
    `/api/posts/${encodeURIComponent(cleanId)}`,
    () => ({
      method: 'GET',
      headers: { Accept: 'application/json' },
    }),
    { signal },
  );

  const rawPost =
    data.post && typeof data.post === 'object'
      ? (data.post as Record<string, unknown>)
      : null;

  if (!rawPost) {
    throw new CommunityApiError('Paylaşım detayı okunamadı.', { status: 500 });
  }

  const rawComments = Array.isArray(data.comments) ? data.comments : [];
  const comments: CommunityComment[] = rawComments
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => normalizeCommunityComment(item));

  return {
    post: normalizeCommunityPost(rawPost, base),
    comments,
  };
}

export async function createPost(
  input: CreateCommunityPostInput,
): Promise<CreateCommunityPostResponse> {
  const authorName = (input.authorName ?? '').trim().slice(0, COMMUNITY_AUTHOR_MAX) || 'Anonim Öğrenci';
  const subject = (input.subject ?? '').trim().slice(0, COMMUNITY_SUBJECT_MAX) || 'Genel';
  const title = (input.title ?? '').trim();
  const body = (input.body ?? '').trim();

  if (title.length < COMMUNITY_TITLE_MIN || title.length > COMMUNITY_TITLE_MAX) {
    throw new CommunityApiError(
      `Başlık ${COMMUNITY_TITLE_MIN} ile ${COMMUNITY_TITLE_MAX} karakter arasında olmalıdır.`,
      { status: 400 },
    );
  }

  if (body.length < COMMUNITY_BODY_MIN || body.length > COMMUNITY_BODY_MAX) {
    throw new CommunityApiError(
      `İçerik ${COMMUNITY_BODY_MIN} ile ${COMMUNITY_BODY_MAX} karakter arasında olmalıdır.`,
      { status: 400 },
    );
  }

  if (input.file) {
    const validation = validateCommunityFile(input.file);
    if (!validation.ok) {
      throw new CommunityApiError(validation.error ?? 'Dosya doğrulanamadı.', { status: 400 });
    }
  }

  const buildInit = (): RequestInit => {
    if (input.file) {
      const form = new FormData();
      form.append('author_name', authorName);
      form.append('category', input.category);
      form.append('exam_type', input.examType);
      form.append('subject', subject);
      form.append('title', title);
      form.append('body', body);
      form.append('file', input.file, input.file.name);
      return {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: form,
      };
    }

    return {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        author_name: authorName,
        category: input.category,
        exam_type: input.examType,
        subject,
        title,
        body,
      }),
    };
  };

  const { data, base } = await requestCommunityApi('/api/posts', buildInit, {
    timeoutMs: input.file ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
  });

  const rawPost =
    data.post && typeof data.post === 'object'
      ? (data.post as Record<string, unknown>)
      : null;

  if (!rawPost) {
    throw new CommunityApiError('Paylaşım yanıtı alınamadı.', { status: 500 });
  }

  const deleteToken = typeof data.deleteToken === 'string' ? data.deleteToken : '';

  return {
    post: normalizeCommunityPost(rawPost, base),
    deleteToken,
  };
}

export async function addComment(
  postId: string,
  input: AddCommentInput,
): Promise<CommunityComment> {
  const cleanId = postId.trim();
  if (!cleanId) {
    throw new CommunityApiError('Geçersiz paylaşım kimliği.', { status: 400 });
  }

  const authorName = (input.authorName ?? '').trim().slice(0, COMMUNITY_AUTHOR_MAX) || 'Anonim Öğrenci';
  const body = (input.body ?? '').trim();

  if (body.length < COMMUNITY_COMMENT_MIN || body.length > COMMUNITY_COMMENT_MAX) {
    throw new CommunityApiError(
      `Yorum ${COMMUNITY_COMMENT_MIN} ile ${COMMUNITY_COMMENT_MAX} karakter arasında olmalıdır.`,
      { status: 400 },
    );
  }

  const { data } = await requestCommunityApi(
    `/api/posts/${encodeURIComponent(cleanId)}/comments`,
    () => ({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        author_name: authorName,
        body,
      }),
    }),
  );

  const rawComment =
    data.comment && typeof data.comment === 'object'
      ? (data.comment as Record<string, unknown>)
      : null;

  if (!rawComment) {
    throw new CommunityApiError('Yorum yanıtı alınamadı.', { status: 500 });
  }

  return normalizeCommunityComment(rawComment);
}

export async function likePost(postId: string): Promise<LikePostResponse> {
  const cleanId = postId.trim();
  if (!cleanId) {
    throw new CommunityApiError('Geçersiz paylaşım kimliği.', { status: 400 });
  }

  const { data } = await requestCommunityApi(
    `/api/posts/${encodeURIComponent(cleanId)}/like`,
    () => ({
      method: 'POST',
      headers: { Accept: 'application/json' },
    }),
  );

  return {
    id: String(data.id ?? cleanId),
    likes: Number(data.likes ?? 0) || 0,
  };
}

export async function reportPost(postId: string): Promise<ReportPostResponse> {
  const cleanId = postId.trim();
  if (!cleanId) {
    throw new CommunityApiError('Geçersiz paylaşım kimliği.', { status: 400 });
  }

  const { data } = await requestCommunityApi(
    `/api/posts/${encodeURIComponent(cleanId)}/report`,
    () => ({
      method: 'POST',
      headers: { Accept: 'application/json' },
    }),
  );

  return {
    id: String(data.id ?? cleanId),
    reports: Number(data.reports ?? 0) || 0,
    hidden: Boolean(data.hidden),
  };
}

export async function deletePost(
  postId: string,
  deleteToken: string,
): Promise<DeletePostResponse> {
  const cleanId = postId.trim();
  const cleanToken = deleteToken.trim();

  if (!cleanId) {
    throw new CommunityApiError('Geçersiz paylaşım kimliği.', { status: 400 });
  }
  if (!cleanToken) {
    throw new CommunityApiError('Silme anahtarı bulunamadı.', { status: 401 });
  }

  const { data } = await requestCommunityApi(
    `/api/posts/${encodeURIComponent(cleanId)}`,
    () => ({
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        'X-Delete-Token': cleanToken,
      },
    }),
  );

  return {
    deleted: true,
    id: String(data.id ?? cleanId),
  };
}
