/**
 * Questmark v3.1 — Full-Stack Cloudflare Worker & Pages _worker.js Core
 *
 * Works identically on:
 *   1. Cloudflare Pages (`https://questmark.pages.dev`) as `_worker.js` with `DB` (D1) + `FILES` (KV)
 *   2. Cloudflare Workers (`https://questmark.mavie.workers.dev`) as `worker.js` with `DB` (D1) + `FILES` (KV)
 *
 * Developer: Taha Yasin Altaş <tahayasinaltas25@gmail.com>
 */

const CANONICAL_URL = 'https://questmark.pages.dev';
const CONTACT_EMAIL = 'tahayasinaltas25@gmail.com';
const ALLOWED_CATEGORIES = new Set(['blog', 'soru', 'pdf', 'strateji']);
const ALLOWED_EXAMS = new Set(['TYT', 'AYT', 'YDT', 'Genel']);
const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_MULTIPART_BODY_BYTES = 6 * 1024 * 1024;
const MAX_JSON_BODY_BYTES = 64 * 1024;
const REPORT_HIDE_THRESHOLD = 5;
const POST_RATE_LIMIT_MAX = 12;
const POST_RATE_LIMIT_WINDOW_SEC = 600;
const COMMENT_RATE_LIMIT_MAX = 30;
const COMMENT_RATE_LIMIT_WINDOW_SEC = 600;
const LIKE_RATE_LIMIT_MAX = 60;
const LIKE_RATE_LIMIT_WINDOW_SEC = 600;
const DELETE_FAIL_RATE_LIMIT_MAX = 10;
const DELETE_FAIL_RATE_LIMIT_WINDOW_SEC = 600;
const FILE_KEY_PATTERN = /^att_[a-zA-Z0-9_-]{1,80}\.(pdf|png|jpg|webp)$/;
const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/i;
const PROTECTED_SEED_SENTINEL = 'protected:seed';
const PROTECTED_SEED_IDS = new Set([
  'seed-welcome-beta',
  'seed-tyt-matematik-paragraf',
  'seed-ayt-turev-soru',
]);

const FILE_MIME_BY_EXT = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

let seededCheckComplete = false;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Delete-Token, Accept',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin',
};

const LANDING_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob: https://questmark.pages.dev https://questmark.mavie.workers.dev",
  "font-src 'self'",
  "connect-src 'self' https://questmark.pages.dev https://questmark.mavie.workers.dev",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://questmark.pages.dev https://questmark.mavie.workers.dev",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' https: http://127.0.0.1:* http://localhost:*",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

const BASE_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

const PAGE_SECURITY_HEADERS = {
  ...BASE_SECURITY_HEADERS,
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': LANDING_CSP,
};

const ASSET_SECURITY_HEADERS = {
  ...BASE_SECURITY_HEADERS,
  'X-Frame-Options': 'SAMEORIGIN',
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...BASE_SECURITY_HEADERS,
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function errorResponse(message, status = 400, extraHeaders = {}) {
  return jsonResponse({ error: message }, status, extraHeaders);
}

function randomHex(byteLength) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function decodeBase64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Reads a request body into a Uint8Array while enforcing a hard byte cap
 * BEFORE buffering full multipart or JSON payloads (prevents chunked OOM DoS).
 */
async function readBoundedBytes(request, maxBytes) {
  const rawLen = request.headers.get('Content-Length');
  if (rawLen !== null) {
    const parsedLen = Number(rawLen);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      return { ok: false, status: 413 };
    }
  }

  if (!request.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch (e) {}
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } catch (e) {
    return { ok: false, status: 400 };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  return { ok: true, bytes: merged };
}

async function readBoundedJsonObject(request, maxBytes) {
  const bounded = await readBoundedBytes(request, maxBytes);
  if (!bounded.ok) {
    if (bounded.status === 413) {
      return { ok: false, status: 413, error: 'İstek gövdesi izin verilen boyut sınırını aşıyor.' };
    }
    return { ok: false, status: 400, error: 'İstek gövdesi okunamadı.' };
  }

  let payload;
  try {
    const text = new TextDecoder().decode(bounded.bytes);
    payload = JSON.parse(text);
  } catch (e) {
    return { ok: false, status: 400, error: 'Geçersiz JSON gövdesi.' };
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, status: 400, error: 'Geçersiz JSON nesnesi.' };
  }

  return { ok: true, payload };
}

function escapeLikePattern(raw) {
  return String(raw || '').replace(/[\\%_]/g, '\\$&');
}

function normalizeCategory(raw) {
  if (!raw) return 'blog';
  const v = String(raw).trim().toLowerCase();
  if (ALLOWED_CATEGORIES.has(v)) return v;
  if (v.includes('soru')) return 'soru';
  if (v.includes('pdf') || v.includes('not')) return 'pdf';
  if (v.includes('strateji')) return 'strateji';
  if (v.includes('blog') || v.includes('deneyim')) return 'blog';
  return null;
}

function normalizeExam(raw) {
  if (!raw) return 'Genel';
  const v = String(raw).trim().toUpperCase();
  if (v === 'TYT' || v === 'AYT' || v === 'YDT') return v;
  if (v === 'GENEL') return 'Genel';
  return null;
}

function sanitizeFilename(rawName, fallbackExt) {
  const base = String(rawName || '')
    .replace(/[/\\]/g, '_')
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069"<>|:*?;\r\n]/g, '')
    .replace(/^\.+/, '')
    .trim();
  let clean = base.slice(0, 110) || ('dosya.' + fallbackExt);
  if (!clean.toLowerCase().endsWith('.' + fallbackExt)) {
    const stem = clean.replace(/\.[^.]+$/, '').slice(0, 100) || 'dosya';
    clean = stem + '.' + fallbackExt;
  }
  return clean;
}

function toAsciiFilename(name, fallbackExt) {
  const ascii = String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/["\\/;\r\n]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 110);
  return ascii || ('questmark-file.' + fallbackExt);
}

function encodeRfc5987(value) {
  return encodeURIComponent(String(value || '')).replace(/[!'()*]/g, (c) =>
    '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

/**
 * Inspects file magic bytes to validate genuine PDF, PNG, JPEG, or WebP files.
 * Never trusts client-supplied Content-Type headers or filenames alone.
 */
function detectFileType(bytes) {
  if (!bytes || bytes.length < 5) return null;

  // PDF: %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { mime: 'application/pdf', ext: 'pdf', maxBytes: MAX_PDF_BYTES };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png', maxBytes: MAX_IMAGE_BYTES };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg', maxBytes: MAX_IMAGE_BYTES };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp', maxBytes: MAX_IMAGE_BYTES };
  }

  return null;
}

function serializePostRow(row) {
  const hasAtt = Boolean(row.attachment_key);
  const attUrl = hasAtt ? '/api/files/' + encodeURIComponent(row.attachment_key) : null;
  return {
    id: row.id,
    author_name: row.author_name,
    authorName: row.author_name,
    category: row.category,
    exam_type: row.exam_type,
    examType: row.exam_type,
    subject: row.subject,
    title: row.title,
    body: row.body,
    attachment_name: row.attachment_name || null,
    attachment_mime: row.attachment_mime || null,
    attachment_size: row.attachment_size != null ? Number(row.attachment_size) : null,
    attachment_key: row.attachment_key || null,
    attachmentUrl: attUrl,
    attachment: hasAtt
      ? {
          name: row.attachment_name || 'dosya',
          mime: row.attachment_mime || 'application/octet-stream',
          size: Number(row.attachment_size || 0),
          key: row.attachment_key,
          url: attUrl,
        }
      : null,
    likes: Number(row.likes || 0),
    reports: Number(row.reports || 0),
    commentCount: Number(row.comment_count != null ? row.comment_count : (row.commentCount || 0)),
    created_at: Number(row.created_at),
    createdAt: Number(row.created_at),
  };
}

function serializeCommentRow(row) {
  return {
    id: row.id,
    post_id: row.post_id,
    postId: row.post_id,
    author_name: row.author_name,
    authorName: row.author_name,
    body: row.body,
    created_at: Number(row.created_at),
    createdAt: Number(row.created_at),
  };
}

async function getClientIpHash(request, env) {
  const rawIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  const daySalt = new Date().toISOString().slice(0, 10);
  const secretSalt = (env && env.IP_HASH_SALT) ? String(env.IP_HASH_SALT) : 'qm-rl-v2';
  const digest = await sha256Hex(`${secretSalt}:${daySalt}:${rawIp.split(',')[0].trim()}`);
  return digest.slice(0, 24);
}

async function checkAndBumpRateLimit(env, scope, ipHash, maxAllowed, windowSec) {
  if (!env || !env.FILES) return { allowed: true };
  const bucket = Math.floor(Date.now() / (windowSec * 1000));
  const key = `rl:${scope}:${ipHash}:${bucket}`;
  const currentRaw = await env.FILES.get(key);
  const current = currentRaw ? parseInt(currentRaw, 10) || 0 : 0;
  if (current >= maxAllowed) {
    return { allowed: false, retryAfter: windowSec };
  }
  await env.FILES.put(key, String(current + 1), { expirationTtl: Math.max(60, windowSec) });
  return { allowed: true };
}

async function ensureSeeded(env) {
  if (seededCheckComplete || !env.DB) return;

  try {
    const countRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM posts').first();
    if (countRow && Number(countRow.cnt) > 0) {
      seededCheckComplete = true;
      return;
    }

    if (env.FILES) {
      const marker = await env.FILES.get('meta:seeded_v1');
      if (marker === '1') {
        seededCheckComplete = true;
        return;
      }
    }

    const now = Date.now();

    const starterPosts = [
      {
        id: 'seed-welcome-beta',
        author_name: 'Taha Yasin Altaş',
        category: 'blog',
        exam_type: 'Genel',
        subject: 'Genel',
        title: 'Questmark Açık Beta Topluluk Alanına Hoş Geldin!',
        body:
          'Merhaba YKS yolcusu! Questmark ile birlikte hesap açmadan kullanabileceğin Açık Beta Topluluk alanını başlattık.\n\n' +
          'Burada neler yapabilirsin?\n' +
          '• Çalışma stratejilerini, net artış deneyimlerini ve sınav taktiklerini blog yazısı olarak paylaşabilirsin.\n' +
          '• Takıldığın TYT/AYT/YDT sorularını görsel olarak yükleyip yorumlarda diğer öğrencilerle çözüm tartışabilirsin.\n' +
          '• Kendi hazırladığın özet PDF ders notlarını (5 MB\'a kadar) doğrudan paylaşabilirsin.\n\n' +
          'Kısa kurallar: Saygılı ve yapıcı bir dil kullanalım; telefon, kimlik gibi kişisel bilgiler paylaşmayalım. Bir gönderi oluşturduğunda yalnızca kendi tarayıcında saklanan gizli silme anahtarıyla gönderini istediğin zaman kaldırabilirsin.\n\n' +
          'Geri bildirim, öneri veya hata bildirimi için bana her zaman ulaşabilirsin: tahayasinaltas25@gmail.com',
        likes: 12,
        created_at: now - 1000 * 60 * 180,
      },
      {
        id: 'seed-tyt-matematik-paragraf',
        author_name: 'Zeynep K. · SAY',
        category: 'strateji',
        exam_type: 'TYT',
        subject: 'TYT Matematik',
        title: 'TYT Matematik & Paragraf Süre Yönetimi: 165 Dakikayı Nasıl Bölüyorum?',
        body:
          'Son 4 denemede TYT sürem yetmediği için özellikle son 8 geometri sorusuna bakamıyordum. Şu düzeni 3 haftadır uyguluyorum ve netim 74\'ten 89\'a çıktı:\n\n' +
          '1. Türkçe (40–45 dk): İlk 10 soruda takıldığım uzun paragrafı 60 saniyeyi geçince boş bırakıp yuvarlak içine alıyorum.\n' +
          '2. Sosyal (15 dk) ve Fen (18 dk): Zihnim dağılmadan hızlı net toplama bloğu.\n' +
          '3. Matematik + Geometri (75 dk): Turlama tekniği şart. İlk turda işlem yükü ağır problem sorularını atlayıp kolay-orta 25 soruyu temizliyorum, ikinci turda yıldızlı sorulara dönüyorum.\n' +
          '4. Kalan 12 dk: Boş bıraktığım paragraf ve kritik matematik sorularına son bakış.\n\n' +
          'En büyük farkı yanlışlarımı akşam Questmark\'ta tarayıp FSRS + Kör Nokta ile 3 gün sonra tekrar görmek yarattı. Siz süreyi nasıl bölüyorsunuz?',
        likes: 9,
        created_at: now - 1000 * 60 * 95,
      },
      {
        id: 'seed-ayt-turev-soru',
        author_name: 'Kerem A. · 12. Sınıf',
        category: 'soru',
        exam_type: 'AYT',
        subject: 'AYT Matematik',
        title: 'AYT Türev: f(x) = x³ − 3ax + 2 fonksiyonunun yerel ekstremumu için a aralığı',
        body:
          'Denemede şu klasik ÖSYM tuzağına düştüm, beraber üzerinden geçelim:\n\n' +
          'Soru: f(x) = x³ − 3ax + 2 fonksiyonunun iki farklı yerel ekstremum noktası olması için a gerçek sayısı hangi aralıkta olmalıdır?\n\n' +
          'Ben ilk başta türevi sıfır yapan kök olsun diye a ≥ 0 işaretledim ama cevap a > 0 çıktı. a = 0 durumunda f\'(x) = 3x² oluyor, çift katlı kök geldiği için türev işaret değiştirmiyor mu? Yorumlarda doğrulayabilir misiniz?',
        likes: 7,
        created_at: now - 1000 * 60 * 35,
      },
    ];

    for (const p of starterPosts) {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO posts
          (id, author_name, category, exam_type, subject, title, body,
           attachment_name, attachment_mime, attachment_size, attachment_key,
           likes, reports, delete_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, 0, ?, ?)`
      )
        .bind(
          p.id,
          p.author_name,
          p.category,
          p.exam_type,
          p.subject,
          p.title,
          p.body,
          p.likes,
          PROTECTED_SEED_SENTINEL,
          p.created_at
        )
        .run();
    }

    await env.DB.prepare(
      `INSERT OR IGNORE INTO comments (id, post_id, author_name, body, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(
        'seed-cmt-turev-1',
        'seed-ayt-turev-soru',
        'Elif M. · Mezun',
        'Tam olarak öyle! f\'(x) = 3(x² − a). İki farklı yerel ekstremum için f\'(x) = 0 denkleminin iki farklı gerçek kökü (Δ > 0) ve buralarda işaret değişimi gerekir. a = 0 iken f\'(x) = 3x² ≥ 0 olduğundan fonksiyon daima artandır, yerel ekstremum oluşmaz. Altın kural: Türevin sıfır olması yetmez, tek katlı kök (işaret değişimi) şart.',
        now - 1000 * 60 * 18
      )
      .run();

    if (env.FILES) {
      await env.FILES.put('meta:seeded_v1', '1');
    }
    seededCheckComplete = true;
  } catch (err) {
    // Non-fatal: let actual query surface any schema error cleanly
  }
}

async function handleListPosts(request, env, url) {
  await ensureSeeded(env);

  const rawCategory = url.searchParams.get('category') || '';
  const rawExam = url.searchParams.get('exam') || url.searchParams.get('exam_type') || '';
  const rawQ = (url.searchParams.get('q') || '').trim().slice(0, 120);
  const limit = Math.max(1, Math.min(50, parseInt(url.searchParams.get('limit') || '20', 10) || 20));
  const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10) || 0);

  const whereClauses = ['p.reports < ?'];
  const params = [REPORT_HIDE_THRESHOLD];

  if (rawCategory) {
    const cat = normalizeCategory(rawCategory);
    if (cat) {
      whereClauses.push('p.category = ?');
      params.push(cat);
    }
  }

  if (rawExam) {
    const exam = normalizeExam(rawExam);
    if (exam) {
      whereClauses.push('p.exam_type = ?');
      params.push(exam);
    }
  }

  if (rawQ) {
    const escapedRaw = escapeLikePattern(rawQ);
    const likePattern = '%' + escapedRaw + '%';
    const trLower = '%' + escapeLikePattern(rawQ.toLocaleLowerCase('tr-TR')) + '%';
    const trCap =
      rawQ.length > 0
        ? '%' + escapeLikePattern(rawQ[0].toLocaleUpperCase('tr-TR') + rawQ.slice(1).toLocaleLowerCase('tr-TR')) + '%'
        : likePattern;

    whereClauses.push(
      "(p.title LIKE ? ESCAPE '\\' OR p.body LIKE ? ESCAPE '\\' OR p.subject LIKE ? ESCAPE '\\' OR p.author_name LIKE ? ESCAPE '\\' " +
        "OR p.title LIKE ? ESCAPE '\\' OR p.body LIKE ? ESCAPE '\\' OR p.title LIKE ? ESCAPE '\\' OR p.body LIKE ? ESCAPE '\\')"
    );
    params.push(likePattern, likePattern, likePattern, likePattern, trLower, trLower, trCap, trCap);
  }

  const whereSql = whereClauses.join(' AND ');

  const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM posts p WHERE ${whereSql}`)
    .bind(...params)
    .first();

  const listResult = await env.DB.prepare(
    `SELECT p.id, p.author_name, p.category, p.exam_type, p.subject, p.title, p.body,
            p.attachment_name, p.attachment_mime, p.attachment_size, p.attachment_key,
            p.likes, p.reports, p.created_at,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count
     FROM posts p
     WHERE ${whereSql}
     ORDER BY p.created_at DESC
     LIMIT ? OFFSET ?`
  )
    .bind(...params, limit, offset)
    .all();

  const rows = (listResult && Array.isArray(listResult.results)) ? listResult.results : [];
  return jsonResponse({
    posts: rows.map(serializePostRow),
    total: Number((totalRow && totalRow.total) || 0),
    limit,
    offset,
  });
}

async function handleGetPost(postId, env) {
  await ensureSeeded(env);

  const postRow = await env.DB.prepare(
    `SELECT p.id, p.author_name, p.category, p.exam_type, p.subject, p.title, p.body,
            p.attachment_name, p.attachment_mime, p.attachment_size, p.attachment_key,
            p.likes, p.reports, p.created_at,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count
     FROM posts p
     WHERE p.id = ? AND p.reports < ?`
  )
    .bind(postId, REPORT_HIDE_THRESHOLD)
    .first();

  if (!postRow) {
    return errorResponse('Paylaşım bulunamadı.', 404);
  }

  const commentsResult = await env.DB.prepare(
    `SELECT id, post_id, author_name, body, created_at
     FROM comments
     WHERE post_id = ?
     ORDER BY created_at ASC`
  )
    .bind(postId)
    .all();

  const commentRows = (commentsResult && Array.isArray(commentsResult.results)) ? commentsResult.results : [];
  return jsonResponse({
    post: serializePostRow(postRow),
    comments: commentRows.map(serializeCommentRow),
  });
}

async function handleCreatePost(request, env) {
  await ensureSeeded(env);

  const ipHash = await getClientIpHash(request, env);
  const rl = await checkAndBumpRateLimit(env, 'post', ipHash, POST_RATE_LIMIT_MAX, POST_RATE_LIMIT_WINDOW_SEC);
  if (!rl.allowed) {
    return errorResponse('Çok sık paylaşım yapıldı. Lütfen birkaç dakika bekleyip tekrar dene.', 429, {
      'Retry-After': String(rl.retryAfter || POST_RATE_LIMIT_WINDOW_SEC),
    });
  }

  const rawContentType = request.headers.get('Content-Type') || '';
  const contentType = rawContentType.toLowerCase();
  let authorName = '';
  let categoryRaw = '';
  let examRaw = '';
  let subject = '';
  let title = '';
  let body = '';
  let uploadedFile = null;

  if (contentType.includes('multipart/form-data')) {
    const bounded = await readBoundedBytes(request, MAX_MULTIPART_BODY_BYTES);
    if (!bounded.ok) {
      return errorResponse(
        bounded.status === 413
          ? 'Yükleme boyutu en fazla 6 MB olabilir.'
          : 'Form verisi okunamadı.',
        bounded.status
      );
    }

    let form;
    try {
      const wrapped = new Response(bounded.bytes, {
        headers: { 'Content-Type': rawContentType },
      });
      form = await wrapped.formData();
    } catch (e) {
      return errorResponse('Form verisi okunamadı.', 400);
    }

    authorName = String(form.get('author_name') || form.get('authorName') || '').trim();
    categoryRaw = String(form.get('category') || '').trim();
    examRaw = String(form.get('exam_type') || form.get('examType') || form.get('exam') || '').trim();
    subject = String(form.get('subject') || '').trim();
    title = String(form.get('title') || '').trim();
    body = String(form.get('body') || '').trim();

    const maybeFile = form.get('file') || form.get('attachment');
    if (maybeFile && typeof maybeFile !== 'string' && typeof maybeFile.arrayBuffer === 'function' && maybeFile.size > 0) {
      uploadedFile = maybeFile;
    }
  } else if (contentType.includes('application/json')) {
    const parsed = await readBoundedJsonObject(request, MAX_JSON_BODY_BYTES);
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }
    const payload = parsed.payload;
    authorName = String(payload.author_name || payload.authorName || '').trim();
    categoryRaw = String(payload.category || '').trim();
    examRaw = String(payload.exam_type || payload.examType || payload.exam || '').trim();
    subject = String(payload.subject || '').trim();
    title = String(payload.title || '').trim();
    body = String(payload.body || '').trim();
  } else {
    return errorResponse('Desteklenmeyen içerik türü. application/json veya multipart/form-data gönder.', 415);
  }

  const category = normalizeCategory(categoryRaw || 'blog');
  if (!category) {
    return errorResponse('Geçersiz kategori. İzin verilenler: blog, soru, pdf, strateji.', 400);
  }
  const examType = normalizeExam(examRaw || 'Genel');
  if (!examType) {
    return errorResponse('Geçersiz sınav türü. İzin verilenler: TYT, AYT, YDT, Genel.', 400);
  }

  const safeAuthor = (authorName || 'Anonim Öğrenci').slice(0, 48);
  const safeSubject = (subject || 'Genel').slice(0, 60);

  if (title.length < 3 || title.length > 140) {
    return errorResponse('Başlık 3 ile 140 karakter arasında olmalıdır.', 400);
  }
  if (body.length < 5 || body.length > 6000) {
    return errorResponse('İçerik 5 ile 6000 karakter arasında olmalıdır.', 400);
  }

  const postId = 'qm_' + Date.now().toString(36) + '_' + randomHex(5);
  const deleteToken = randomHex(32);
  const deleteHash = await sha256Hex(deleteToken);
  const createdAt = Date.now();

  let attName = null;
  let attMime = null;
  let attSize = null;
  let attKey = null;

  if (uploadedFile) {
    if (!env.FILES) {
      return errorResponse('Dosya depolama (KV) bağlı değil.', 503);
    }
    if (uploadedFile.size > MAX_PDF_BYTES) {
      return errorResponse('Dosya boyutu en fazla 5 MB olabilir.', 413);
    }
    const buf = await uploadedFile.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const detected = detectFileType(bytes);
    if (!detected) {
      return errorResponse(
        'Desteklenmeyen dosya formatı. Yalnızca gerçek PDF (≤5 MB) veya PNG/JPEG/WebP görsel (≤3 MB) yükleyebilirsin.',
        400
      );
    }
    if (bytes.byteLength > detected.maxBytes) {
      const limitLabel = detected.ext === 'pdf' ? '5 MB' : '3 MB';
      return errorResponse(`Dosya boyutu sınırını (${limitLabel}) aşıyor.`, 413);
    }

    attName = sanitizeFilename(uploadedFile.name, detected.ext);
    attMime = detected.mime;
    attSize = bytes.byteLength;
    attKey = `att_${postId}_${randomHex(4)}.${detected.ext}`;

    await env.FILES.put(attKey, buf, {
      metadata: {
        name: attName,
        mime: attMime,
        size: attSize,
        postId,
      },
    });
  }

  try {
    await env.DB.prepare(
      `INSERT INTO posts
        (id, author_name, category, exam_type, subject, title, body,
         attachment_name, attachment_mime, attachment_size, attachment_key,
         likes, reports, delete_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
    )
      .bind(
        postId,
        safeAuthor,
        category,
        examType,
        safeSubject,
        title,
        body,
        attName,
        attMime,
        attSize,
        attKey,
        deleteHash,
        createdAt
      )
      .run();
  } catch (dbErr) {
    // Clean up orphaned KV blob if D1 insert fails
    if (attKey && env.FILES) {
      try {
        await env.FILES.delete(attKey);
      } catch (cleanupErr) {}
    }
    throw dbErr;
  }

  const post = serializePostRow({
    id: postId,
    author_name: safeAuthor,
    category,
    exam_type: examType,
    subject: safeSubject,
    title,
    body,
    attachment_name: attName,
    attachment_mime: attMime,
    attachment_size: attSize,
    attachment_key: attKey,
    likes: 0,
    reports: 0,
    comment_count: 0,
    created_at: createdAt,
  });

  return jsonResponse({ post, deleteToken }, 201);
}

async function handleGetFile(rawKey, env) {
  let key;
  try {
    key = decodeURIComponent(rawKey || '');
  } catch (e) {
    return errorResponse('Geçersiz dosya anahtarı.', 400);
  }
  if (!FILE_KEY_PATTERN.test(key)) {
    return errorResponse('Geçersiz dosya anahtarı.', 400);
  }
  if (!env.FILES) {
    return errorResponse('Dosya servisi kullanılamıyor.', 503);
  }

  const { value, metadata } = await env.FILES.getWithMetadata(key, { type: 'arrayBuffer' });
  if (!value) {
    return errorResponse('Dosya bulunamadı.', 404);
  }

  // Derive Content-Type strictly from validated extension allowlist (never trust metadata.mime)
  const ext = key.split('.').pop().toLowerCase();
  const mime = FILE_MIME_BY_EXT[ext] || 'application/octet-stream';
  const origName = sanitizeFilename((metadata && metadata.name) || ('questmark-file.' + ext), ext);
  const asciiName = toAsciiFilename(origName, ext);
  const encodedName = encodeRfc5987(origName);
  const isImage = mime.startsWith('image/');
  const dispositionType = isImage ? 'inline' : 'attachment';

  return new Response(value, {
    status: 200,
    headers: {
      'Content-Type': mime,
      ...BASE_SECURITY_HEADERS,
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': `${dispositionType}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}

async function handleCreateComment(postId, request, env) {
  await ensureSeeded(env);

  const ipHash = await getClientIpHash(request, env);
  const rl = await checkAndBumpRateLimit(env, 'cmt', ipHash, COMMENT_RATE_LIMIT_MAX, COMMENT_RATE_LIMIT_WINDOW_SEC);
  if (!rl.allowed) {
    return errorResponse('Çok sık yorum gönderildi. Lütfen biraz bekleyip tekrar dene.', 429, {
      'Retry-After': String(rl.retryAfter || COMMENT_RATE_LIMIT_WINDOW_SEC),
    });
  }

  const existing = await env.DB.prepare('SELECT id FROM posts WHERE id = ? AND reports < ?')
    .bind(postId, REPORT_HIDE_THRESHOLD)
    .first();
  if (!existing) {
    return errorResponse('Paylaşım bulunamadı.', 404);
  }

  const parsed = await readBoundedJsonObject(request, MAX_JSON_BODY_BYTES);
  if (!parsed.ok) {
    return errorResponse(parsed.error, parsed.status);
  }
  const payload = parsed.payload;

  const authorName = String(payload.author_name || payload.authorName || '').trim().slice(0, 48) || 'Anonim Öğrenci';
  const body = String(payload.body || '').trim();
  if (body.length < 2 || body.length > 2000) {
    return errorResponse('Yorum 2 ile 2000 karakter arasında olmalıdır.', 400);
  }

  const commentId = 'cmt_' + Date.now().toString(36) + '_' + randomHex(4);
  const createdAt = Date.now();

  await env.DB.prepare(
    'INSERT INTO comments (id, post_id, author_name, body, created_at) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(commentId, postId, authorName, body, createdAt)
    .run();

  return jsonResponse(
    {
      comment: serializeCommentRow({
        id: commentId,
        post_id: postId,
        author_name: authorName,
        body,
        created_at: createdAt,
      }),
    },
    201
  );
}

async function handleLikePost(postId, request, env) {
  await ensureSeeded(env);

  const ipHash = await getClientIpHash(request, env);
  const rl = await checkAndBumpRateLimit(env, 'like', ipHash, LIKE_RATE_LIMIT_MAX, LIKE_RATE_LIMIT_WINDOW_SEC);
  if (!rl.allowed) {
    return errorResponse('Çok sık beğeni isteği gönderildi. Lütfen biraz bekle.', 429, {
      'Retry-After': String(rl.retryAfter || LIKE_RATE_LIMIT_WINDOW_SEC),
    });
  }

  let alreadyLiked = false;
  if (env.FILES) {
    const dedupeKey = `rl:like:${ipHash}:${postId}`;
    const exists = await env.FILES.get(dedupeKey);
    if (exists) {
      alreadyLiked = true;
    } else {
      await env.FILES.put(dedupeKey, '1', { expirationTtl: 86400 });
    }
  }

  if (!alreadyLiked) {
    await env.DB.prepare('UPDATE posts SET likes = likes + 1 WHERE id = ? AND reports < ?')
      .bind(postId, REPORT_HIDE_THRESHOLD)
      .run();
  }

  const updated = await env.DB.prepare('SELECT likes FROM posts WHERE id = ? AND reports < ?')
    .bind(postId, REPORT_HIDE_THRESHOLD)
    .first();

  if (!updated) {
    return errorResponse('Paylaşım bulunamadı.', 404);
  }

  return jsonResponse({ id: postId, likes: Number(updated.likes || 0), alreadyLiked }, 200);
}

async function handleReportPost(postId, request, env) {
  await ensureSeeded(env);

  const ipHash = await getClientIpHash(request, env);
  if (env.FILES) {
    const dedupeKey = `rl:rep:${ipHash}:${postId}`;
    const already = await env.FILES.get(dedupeKey);
    if (already) {
      return errorResponse('Bu paylaşımı zaten bildirdin.', 409);
    }
    await env.FILES.put(dedupeKey, '1', { expirationTtl: 86400 });
  }

  await env.DB.prepare('UPDATE posts SET reports = reports + 1 WHERE id = ?').bind(postId).run();
  const row = await env.DB.prepare('SELECT reports FROM posts WHERE id = ?').bind(postId).first();
  if (!row) {
    return errorResponse('Paylaşım bulunamadı.', 404);
  }
  const reports = Number(row.reports || 0);
  return jsonResponse({ id: postId, reports, hidden: reports >= REPORT_HIDE_THRESHOLD }, 200);
}

async function handleDeletePost(postId, request, env) {
  const token = (request.headers.get('X-Delete-Token') || '').trim();
  if (!token) {
    return errorResponse('Silme anahtarı (X-Delete-Token) eksik.', 401);
  }

  const ipHash = await getClientIpHash(request, env);
  if (env.FILES) {
    const failBucket = Math.floor(Date.now() / (DELETE_FAIL_RATE_LIMIT_WINDOW_SEC * 1000));
    const failKey = `rl:delfail:${ipHash}:${failBucket}`;
    const currentFails = parseInt((await env.FILES.get(failKey)) || '0', 10) || 0;
    if (currentFails >= DELETE_FAIL_RATE_LIMIT_MAX) {
      return errorResponse('Çok fazla hatalı silme denemesi. Lütfen birkaç dakika bekle.', 429, {
        'Retry-After': String(DELETE_FAIL_RATE_LIMIT_WINDOW_SEC),
      });
    }
  }

  if (PROTECTED_SEED_IDS.has(postId)) {
    return errorResponse('Bu paylaşım korumalıdır ve silinemez.', 403);
  }

  const row = await env.DB.prepare('SELECT id, delete_hash, attachment_key FROM posts WHERE id = ?')
    .bind(postId)
    .first();
  if (!row) {
    return errorResponse('Paylaşım bulunamadı.', 404);
  }

  if (
    row.delete_hash === PROTECTED_SEED_SENTINEL ||
    typeof row.delete_hash !== 'string' ||
    !SHA256_HEX_PATTERN.test(row.delete_hash)
  ) {
    return errorResponse('Bu paylaşım korumalıdır ve silinemez.', 403);
  }

  const incomingHash = await sha256Hex(token);
  if (!constantTimeEqual(incomingHash, row.delete_hash)) {
    await checkAndBumpRateLimit(env, 'delfail', ipHash, DELETE_FAIL_RATE_LIMIT_MAX + 1, DELETE_FAIL_RATE_LIMIT_WINDOW_SEC);
    return errorResponse('Geçersiz silme anahtarı. Yalnızca paylaşımı oluşturan cihaz silebilir.', 403);
  }

  await env.DB.prepare('DELETE FROM comments WHERE post_id = ?').bind(postId).run();
  await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(postId).run();

  if (row.attachment_key && env.FILES) {
    try {
      await env.FILES.delete(row.attachment_key);
    } catch (e) {}
  }

  return jsonResponse({ deleted: true, id: postId }, 200);
}

async function handleApiRequest(request, env, url) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const pathname = url.pathname.replace(/\/+$/, '');

  if (pathname === '/api/health' && request.method === 'GET') {
    return jsonResponse({
      ok: true,
      service: 'questmark-community',
      version: '3.1.0-beta',
      canonicalUrl: CANONICAL_URL,
      appUrl: CANONICAL_URL + '/app/',
      contact: CONTACT_EMAIL,
      dbBound: Boolean(env.DB),
      filesBound: Boolean(env.FILES),
      assetsBound: Boolean(env.ASSETS),
      timestamp: Date.now(),
    });
  }

  if (!env.DB) {
    return errorResponse('Topluluk veritabanı (DB) henüz bağlı değil.', 503);
  }

  if (pathname === '/api/posts') {
    if (request.method === 'GET') return handleListPosts(request, env, url);
    if (request.method === 'POST') return handleCreatePost(request, env);
    return errorResponse('Desteklenmeyen HTTP metodu.', 405);
  }

  if (pathname.startsWith('/api/files/') && request.method === 'GET') {
    const key = pathname.slice('/api/files/'.length);
    return handleGetFile(key, env);
  }

  const postMatch = pathname.match(/^\/api\/posts\/([a-zA-Z0-9_-]{1,64})(?:\/(comments|like|report))?$/);
  if (postMatch) {
    const postId = postMatch[1];
    const subAction = postMatch[2] || '';

    if (!subAction) {
      if (request.method === 'GET') return handleGetPost(postId, env);
      if (request.method === 'DELETE') return handleDeletePost(postId, request, env);
      return errorResponse('Desteklenmeyen HTTP metodu.', 405);
    }
    if (subAction === 'comments' && request.method === 'POST') {
      return handleCreateComment(postId, request, env);
    }
    if (subAction === 'like' && request.method === 'POST') {
      return handleLikePost(postId, request, env);
    }
    if (subAction === 'report' && request.method === 'POST') {
      return handleReportPost(postId, request, env);
    }
    return errorResponse('Desteklenmeyen HTTP metodu.', 405);
  }

  return errorResponse('API uç noktası bulunamadı.', 404);
}

export function createWorkerHandler(staticAssets) {
  return {
    async fetch(request, env) {
      try {
        const url = new URL(request.url);
        const pathname = url.pathname;

        // 1. REST API (/api/*)
        if (pathname === '/api' || pathname.startsWith('/api/')) {
          return await handleApiRequest(request, env, url);
        }

        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return new Response('Method Not Allowed', { status: 405, headers: PAGE_SECURITY_HEADERS });
        }

        // 2. Canonical Static Page & Asset Routes
        const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
        const routeAlias = {
          '/': '/index.html',
          '/index.html': '/index.html',
          '/topluluk': '/topluluk.html',
          '/topluluk.html': '/topluluk.html',
          '/blog': '/topluluk.html',
          '/privacy': '/privacy.html',
          '/privacy.html': '/privacy.html',
          '/styles.css': '/styles.css',
          '/theme.js': '/theme.js',
          '/site.js': '/site.js',
          '/community.js': '/community.js',
          '/favicon.ico': '/assets/favicon.svg',
          '/assets/favicon.svg': '/assets/favicon.svg',
          '/assets/logo-mark.svg': '/assets/logo-mark.svg',
          '/assets/logo-mark-dark.svg': '/assets/logo-mark-dark.svg',
          '/assets/og-banner.svg': '/assets/og-banner.svg',
          '/assets/apple-touch-icon.png': '/assets/apple-touch-icon.png',
          '/assets/og-banner.png': '/assets/og-banner.png',
        };

        const mappedKey = routeAlias[normalized];
        const mimeByKey = {
          '/index.html': 'text/html; charset=utf-8',
          '/topluluk.html': 'text/html; charset=utf-8',
          '/privacy.html': 'text/html; charset=utf-8',
          '/styles.css': 'text/css; charset=utf-8',
          '/theme.js': 'application/javascript; charset=utf-8',
          '/site.js': 'application/javascript; charset=utf-8',
          '/community.js': 'application/javascript; charset=utf-8',
          '/assets/favicon.svg': 'image/svg+xml; charset=utf-8',
          '/assets/logo-mark.svg': 'image/svg+xml; charset=utf-8',
          '/assets/logo-mark-dark.svg': 'image/svg+xml; charset=utf-8',
          '/assets/og-banner.svg': 'image/svg+xml; charset=utf-8',
          '/assets/apple-touch-icon.png': 'image/png',
          '/assets/og-banner.png': 'image/png',
        };

        if (mappedKey && staticAssets[mappedKey]) {
          const entry = staticAssets[mappedKey];
          const isHtml = entry.contentType.startsWith('text/html');
          const body = entry.encoding === 'base64' ? decodeBase64ToBytes(entry.body) : entry.body;
          return new Response(request.method === 'HEAD' ? null : body, {
            status: 200,
            headers: {
              'Content-Type': entry.contentType,
              'Cache-Control': entry.cacheControl || 'public, max-age=300',
              ...(isHtml ? PAGE_SECURITY_HEADERS : ASSET_SECURITY_HEADERS),
            },
          });
        }

        // 2b. KV-backed static site assets (used by worker-slim.js on Workers & Pages _worker.js)
        if (mappedKey && mimeByKey[mappedKey] && env && env.FILES) {
          const mime = mimeByKey[mappedKey];
          const isBinary = mime.startsWith('image/') && !mime.startsWith('image/svg+xml');
          let kvBody = null;

          if (isBinary) {
            const rawBuf = await env.FILES.get('site:' + mappedKey, { type: 'arrayBuffer' });
            if (rawBuf && rawBuf.byteLength > 0) {
              const bytes = new Uint8Array(rawBuf);
              const isRawPng =
                bytes.length >= 8 &&
                bytes[0] === 0x89 &&
                bytes[1] === 0x50 &&
                bytes[2] === 0x4e &&
                bytes[3] === 0x47 &&
                bytes[4] === 0x0d &&
                bytes[5] === 0x0a &&
                bytes[6] === 0x1a &&
                bytes[7] === 0x0a;
              if (isRawPng) {
                kvBody = rawBuf;
              } else {
                const textVal = new TextDecoder().decode(bytes).replace(/\s+/g, '');
                if (textVal.length > 16 && /^[A-Za-z0-9+/=]+$/.test(textVal)) {
                  try {
                    kvBody = decodeBase64ToBytes(textVal);
                  } catch (e) {}
                }
              }
            }
          } else {
            kvBody = await env.FILES.get('site:' + mappedKey);
          }

          if (kvBody !== null) {
            const isAsset = mappedKey.startsWith('/assets/');
            const isHtml = mime.startsWith('text/html');
            return new Response(request.method === 'HEAD' ? null : kvBody, {
              status: 200,
              headers: {
                'Content-Type': mime,
                'Cache-Control': isAsset ? 'public, max-age=86400' : 'public, max-age=180',
                ...(isHtml ? PAGE_SECURITY_HEADERS : ASSET_SECURITY_HEADERS),
              },
            });
          }
        }

        // 2c. Full Questmark v3.1 Web App (/app/) & Direct Installers (/downloads/*)
        if (pathname === '/app') {
          return new Response(null, {
            status: 301,
            headers: {
              Location: '/app/' + (url.search || ''),
              'Cache-Control': 'public, max-age=300',
              ...BASE_SECURITY_HEADERS,
            },
          });
        }

        let checkedAssetsBinding = false;
        if (pathname.startsWith('/app/') || pathname.startsWith('/downloads/')) {
          if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
            checkedAssetsBinding = true;
            let assetRes = await env.ASSETS.fetch(request);

            // SPA fallback for client-side routes under /app/ without a file extension
            if (
              pathname.startsWith('/app/') &&
              assetRes &&
              assetRes.status === 404 &&
              !/\.[a-zA-Z0-9]{1,10}$/.test(pathname)
            ) {
              const fallbackReq = new Request(new URL('/app/index.html', url.origin), {
                method: request.method,
                headers: request.headers,
              });
              assetRes = await env.ASSETS.fetch(fallbackReq);
            }

            if (assetRes && assetRes.status !== 404) {
              const headers = new Headers(assetRes.headers);
              headers.set('X-Content-Type-Options', 'nosniff');
              headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
              headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
              headers.set('X-Frame-Options', 'SAMEORIGIN');

              if (pathname.startsWith('/app/')) {
                headers.set('Content-Security-Policy', APP_CSP);
                headers.set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
              }

              if (pathname === '/app/sw.js') {
                headers.set('Cache-Control', 'no-cache');
                headers.set('Service-Worker-Allowed', '/app/');
              } else if (pathname === '/app/' || pathname === '/app/index.html') {
                headers.set('Cache-Control', 'public, max-age=120');
              } else if (pathname.startsWith('/app/assets/')) {
                headers.set('Cache-Control', 'public, max-age=31536000, immutable');
              } else if (pathname.startsWith('/downloads/')) {
                const rawFilename = pathname.slice('/downloads/'.length);
                let decodedName = rawFilename;
                try {
                  decodedName = decodeURIComponent(rawFilename);
                } catch (e) {}
                const safeBase = decodedName.split('/').pop() || 'questmark-download';
                headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
                if (safeBase.endsWith('.apk')) {
                  headers.set('Content-Type', 'application/vnd.android.package-archive');
                  headers.set('Content-Disposition', `attachment; filename="${toAsciiFilename(safeBase, 'apk')}"`);
                  headers.set('Cache-Control', 'public, max-age=3600');
                } else if (safeBase.endsWith('.dmg')) {
                  headers.set('Content-Type', 'application/x-apple-diskimage');
                  headers.set('Content-Disposition', `attachment; filename="${toAsciiFilename(safeBase, 'dmg')}"`);
                  headers.set('Cache-Control', 'public, max-age=3600');
                } else if (safeBase.endsWith('.txt')) {
                  headers.set('Content-Type', 'text/plain; charset=utf-8');
                  headers.set('Cache-Control', 'public, max-age=300');
                }
              }

              return new Response(request.method === 'HEAD' ? null : assetRes.body, {
                status: assetRes.status,
                statusText: assetRes.statusText,
                headers,
              });
            }
          } else if (url.origin !== CANONICAL_URL) {
            // Backup Worker (questmark.mavie.workers.dev) forwards /app/* and /downloads/*
            // cleanly to Cloudflare Pages (https://questmark.pages.dev) where ASSETS live.
            return new Response(null, {
              status: 302,
              headers: {
                Location: CANONICAL_URL + pathname + (url.search || ''),
                'Cache-Control': 'no-store',
                ...BASE_SECURITY_HEADERS,
              },
            });
          }

          // Graceful branded fallback if /app/ is requested before the PWA static assets bundle is deployed
          if (pathname.startsWith('/app/') && !/\.[a-zA-Z0-9]{1,10}$/.test(pathname)) {
            const appPendingHtml = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>Web Stüdyosu Hazırlanıyor — Questmark</title>
  <link rel="icon" type="image/svg+xml" href="/assets/favicon.svg" />
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />
  <link rel="stylesheet" href="/styles.css" />
  <script src="/theme.js"></script>
</head>
<body>
  <div class="ambient-bg" aria-hidden="true"></div>
  <main class="prose-page">
    <div class="container">
      <div class="prose-card centered-404">
        <span class="chip chip-emerald">Web Stüdyosu · v3.1</span>
        <h1>Web uygulaması yayınlanıyor.</h1>
        <p>Questmark v3.1 çevrimdışı Web/PWA paketi şu anda Cloudflare Pages varlık dağıtımı bekliyor. Bu sırada Android veya macOS uygulamasını indirebilir, Topluluk alanını kullanabilirsin.</p>
        <div class="notfound-actions">
          <a class="btn" href="/#indir">Uygulamayı İndir</a>
          <a class="btn secondary" href="/topluluk">Topluluk (Beta)</a>
          <a class="btn secondary" href="/">Ana Sayfa</a>
        </div>
      </div>
    </div>
  </main>
</body>
</html>`;
            return new Response(request.method === 'HEAD' ? null : appPendingHtml, {
              status: 503,
              headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
                'Retry-After': '300',
                ...PAGE_SECURITY_HEADERS,
              },
            });
          }
        }

        // 3. Fallback to Cloudflare Pages ASSETS binding with hardened security headers
        if (!checkedAssetsBinding && env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
          const assetRes = await env.ASSETS.fetch(request);
          if (assetRes && assetRes.status !== 404) {
            const headers = new Headers(assetRes.headers);
            const ct = (headers.get('Content-Type') || '').toLowerCase();
            headers.set('X-Content-Type-Options', 'nosniff');
            headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
            headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
            if (ct.includes('text/html')) {
              headers.set('X-Frame-Options', 'DENY');
              headers.set('Content-Security-Policy', LANDING_CSP);
              headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
            } else {
              headers.set('X-Frame-Options', 'SAMEORIGIN');
            }
            return new Response(request.method === 'HEAD' ? null : assetRes.body, {
              status: assetRes.status,
              statusText: assetRes.statusText,
              headers,
            });
          }
        }

        // 4. Clean Branded 404 Page (zero inline scripts or inline styles)
        const notFoundHtml = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>Sayfa Bulunamadı — Questmark</title>
  <link rel="icon" type="image/svg+xml" href="/assets/favicon.svg" />
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />
  <link rel="stylesheet" href="/styles.css" />
  <script src="/theme.js"></script>
</head>
<body>
  <div class="ambient-bg" aria-hidden="true"></div>
  <main class="prose-page">
    <div class="container">
      <div class="prose-card centered-404">
        <span class="chip chip-amber">404</span>
        <h1>Bu sayfa bulunamadı.</h1>
        <p>Aradığın sayfa taşınmış veya silinmiş olabilir.</p>
        <div class="notfound-actions">
          <a class="btn" href="/">Ana Sayfa</a>
          <a class="btn secondary" href="/app/">Web'de Aç</a>
          <a class="btn secondary" href="/topluluk">Topluluk</a>
        </div>
      </div>
    </div>
  </main>
</body>
</html>`;
        return new Response(request.method === 'HEAD' ? null : notFoundHtml, {
          status: 404,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            ...PAGE_SECURITY_HEADERS,
          },
        });
      } catch (err) {
        return jsonResponse(
          { error: 'Beklenmeyen bir sunucu hatası oluştu. Lütfen tekrar dene.' },
          500
        );
      }
    },
  };
}
