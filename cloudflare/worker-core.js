/**
 * Questmark v3.0 — Full-Stack Cloudflare Worker & Pages _worker.js Core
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
const REPORT_HIDE_THRESHOLD = 5;
const POST_RATE_LIMIT_MAX = 12;
const POST_RATE_LIMIT_WINDOW_SEC = 600;
const COMMENT_RATE_LIMIT_MAX = 30;
const COMMENT_RATE_LIMIT_WINDOW_SEC = 600;
const FILE_KEY_PATTERN = /^att_[a-zA-Z0-9_-]+\.(pdf|png|jpg|webp)$/;

let seededCheckComplete = false;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Delete-Token, Accept',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin',
};

const PAGE_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function errorResponse(message, status = 400) {
  return jsonResponse({ error: message }, status);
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
    .replace(/[\u0000-\u001F\u007F"<>|:*?]/g, '')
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
    .replace(/["\\/;]/g, '_')
    .trim();
  return ascii || ('questmark-file.' + fallbackExt);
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

async function getClientIpHash(request) {
  const rawIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  const digest = await sha256Hex('qm-rl-v1:' + rawIp.split(',')[0].trim());
  return digest.slice(0, 24);
}

async function checkAndBumpRateLimit(env, scope, ipHash, maxAllowed, windowSec) {
  if (!env.FILES) return { allowed: true };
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
    const seedDeleteHash = await sha256Hex('questmark-seed-protected-v3-2026');

    const starterPosts = [
      {
        id: 'seed-welcome-beta',
        author_name: 'Taha Yasin Altaş',
        category: 'blog',
        exam_type: 'Genel',
        subject: 'Genel',
        title: 'Questmark Açık Beta Topluluk Alanına Hoş Geldin!',
        body:
          'Merhaba YKS yolcusu! Questmark 3.0 ile birlikte hesap açmadan kullanabileceğin Açık Beta Topluluk alanını başlattık.\n\n' +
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
          seedDeleteHash,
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
    const likePattern = '%' + rawQ + '%';
    const trLower = '%' + rawQ.toLocaleLowerCase('tr-TR') + '%';
    const trCap =
      rawQ.length > 0
        ? '%' + rawQ[0].toLocaleUpperCase('tr-TR') + rawQ.slice(1).toLocaleLowerCase('tr-TR') + '%'
        : likePattern;

    whereClauses.push(
      '(p.title LIKE ? OR p.body LIKE ? OR p.subject LIKE ? OR p.author_name LIKE ? ' +
        'OR p.title LIKE ? OR p.body LIKE ? OR p.title LIKE ? OR p.body LIKE ?)'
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

  const ipHash = await getClientIpHash(request);
  const rl = await checkAndBumpRateLimit(env, 'post', ipHash, POST_RATE_LIMIT_MAX, POST_RATE_LIMIT_WINDOW_SEC);
  if (!rl.allowed) {
    return errorResponse('Çok sık paylaşım yapıldı. Lütfen birkaç dakika bekleyip tekrar dene.', 429);
  }

  const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
  let authorName = '';
  let categoryRaw = '';
  let examRaw = '';
  let subject = '';
  let title = '';
  let body = '';
  let uploadedFile = null;

  if (contentType.includes('multipart/form-data')) {
    let form;
    try {
      form = await request.formData();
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
    let payload;
    try {
      payload = await request.json();
    } catch (e) {
      return errorResponse('Geçersiz JSON gövdesi.', 400);
    }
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
  const key = decodeURIComponent(rawKey || '');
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

  const mime = (metadata && metadata.mime) || (key.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
  const ext = key.split('.').pop() || 'bin';
  const origName = (metadata && metadata.name) || ('questmark-file.' + ext);
  const asciiName = toAsciiFilename(origName, ext);
  const encodedName = encodeURIComponent(origName);
  const isImage = mime.startsWith('image/');
  const dispositionType = isImage ? 'inline' : 'attachment';

  return new Response(value, {
    status: 200,
    headers: {
      'Content-Type': mime,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
      'Content-Disposition': `${dispositionType}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

async function handleCreateComment(postId, request, env) {
  await ensureSeeded(env);

  const ipHash = await getClientIpHash(request);
  const rl = await checkAndBumpRateLimit(env, 'cmt', ipHash, COMMENT_RATE_LIMIT_MAX, COMMENT_RATE_LIMIT_WINDOW_SEC);
  if (!rl.allowed) {
    return errorResponse('Çok sık yorum gönderildi. Lütfen biraz bekleyip tekrar dene.', 429);
  }

  const existing = await env.DB.prepare('SELECT id FROM posts WHERE id = ? AND reports < ?')
    .bind(postId, REPORT_HIDE_THRESHOLD)
    .first();
  if (!existing) {
    return errorResponse('Paylaşım bulunamadı.', 404);
  }

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return errorResponse('Geçersiz JSON gövdesi.', 400);
  }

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

async function handleLikePost(postId, env) {
  await ensureSeeded(env);

  const res = await env.DB.prepare('UPDATE posts SET likes = likes + 1 WHERE id = ? AND reports < ?')
    .bind(postId, REPORT_HIDE_THRESHOLD)
    .run();

  const updated = await env.DB.prepare('SELECT likes FROM posts WHERE id = ? AND reports < ?')
    .bind(postId, REPORT_HIDE_THRESHOLD)
    .first();

  if (!updated) {
    return errorResponse('Paylaşım bulunamadı.', 404);
  }

  return jsonResponse({ id: postId, likes: Number(updated.likes || 0) }, 200);
}

async function handleReportPost(postId, request, env) {
  await ensureSeeded(env);

  const ipHash = await getClientIpHash(request);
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

  const row = await env.DB.prepare('SELECT id, delete_hash, attachment_key FROM posts WHERE id = ?')
    .bind(postId)
    .first();
  if (!row) {
    return errorResponse('Paylaşım bulunamadı.', 404);
  }

  const incomingHash = await sha256Hex(token);
  if (!constantTimeEqual(incomingHash, row.delete_hash)) {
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
      version: '3.0.0-beta',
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

  const postMatch = pathname.match(/^\/api\/posts\/([a-zA-Z0-9_-]+)(?:\/(comments|like|report))?$/);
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
      return handleLikePost(postId, env);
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
          '/community.js': 'application/javascript; charset=utf-8',
          '/assets/favicon.svg': 'image/svg+xml; charset=utf-8',
          '/assets/logo-mark.svg': 'image/svg+xml; charset=utf-8',
          '/assets/logo-mark-dark.svg': 'image/svg+xml; charset=utf-8',
          '/assets/og-banner.svg': 'image/svg+xml; charset=utf-8',
        };

        if (mappedKey && staticAssets[mappedKey]) {
          const entry = staticAssets[mappedKey];
          const body = entry.encoding === 'base64' ? decodeBase64ToBytes(entry.body) : entry.body;
          return new Response(request.method === 'HEAD' ? null : body, {
            status: 200,
            headers: {
              'Content-Type': entry.contentType,
              'Cache-Control': entry.cacheControl || 'public, max-age=300',
              ...PAGE_SECURITY_HEADERS,
            },
          });
        }

        // 2b. KV-backed static site assets (used by worker-slim.js on Workers & Pages _worker.js)
        if (mappedKey && mimeByKey[mappedKey] && env && env.FILES) {
          const kvBody = await env.FILES.get('site:' + mappedKey);
          if (kvBody !== null) {
            const isAsset = mappedKey.startsWith('/assets/');
            return new Response(request.method === 'HEAD' ? null : kvBody, {
              status: 200,
              headers: {
                'Content-Type': mimeByKey[mappedKey],
                'Cache-Control': isAsset ? 'public, max-age=86400' : 'public, max-age=180',
                ...PAGE_SECURITY_HEADERS,
              },
            });
          }
        }

        // 2c. Full Questmark v3.0 Web App (/app/) & Direct Installers (/downloads/*)
        if (pathname === '/app') {
          return new Response(null, {
            status: 301,
            headers: {
              Location: '/app/' + (url.search || ''),
              'Cache-Control': 'public, max-age=300',
              ...PAGE_SECURITY_HEADERS,
            },
          });
        }

        if (pathname.startsWith('/app/') || pathname.startsWith('/downloads/')) {
          if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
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

              if (pathname === '/app/sw.js') {
                headers.set('Cache-Control', 'no-cache');
                headers.set('Service-Worker-Allowed', '/app/');
              } else if (pathname === '/app/' || pathname === '/app/index.html') {
                headers.set('Cache-Control', 'public, max-age=120');
              } else if (pathname.startsWith('/app/assets/')) {
                headers.set('Cache-Control', 'public, max-age=31536000, immutable');
              } else if (pathname.startsWith('/downloads/')) {
                const filename = pathname.slice('/downloads/'.length);
                if (filename.endsWith('.apk')) {
                  headers.set('Content-Type', 'application/vnd.android.package-archive');
                  headers.set('Content-Disposition', `attachment; filename="${toAsciiFilename(filename, 'apk')}"`);
                  headers.set('Cache-Control', 'public, max-age=3600');
                } else if (filename.endsWith('.dmg')) {
                  headers.set('Content-Type', 'application/x-apple-diskimage');
                  headers.set('Content-Disposition', `attachment; filename="${toAsciiFilename(filename, 'dmg')}"`);
                  headers.set('Cache-Control', 'public, max-age=3600');
                } else if (filename.endsWith('.txt')) {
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
                ...PAGE_SECURITY_HEADERS,
              },
            });
          }
        }

        // 3. Fallback to Cloudflare Pages ASSETS binding if present (e.g. extra icons/assets)
        if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
          const assetRes = await env.ASSETS.fetch(request);
          if (assetRes && assetRes.status !== 404) {
            return assetRes;
          }
        }

        // 4. Clean Branded 404 Page
        const notFoundHtml = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Sayfa Bulunamadı — Questmark</title>
  <link rel="icon" type="image/svg+xml" href="/assets/favicon.svg" />
  <link rel="stylesheet" href="/styles.css" />
</head>
<body>
  <div class="ambient-aura" aria-hidden="true"></div>
  <main class="doc-shell">
    <div class="container">
      <div class="doc-card" style="text-align:center;max-width:560px;">
        <span class="chip chip-amber" style="margin-bottom:12px;">404</span>
        <h1>Bu sayfa bulunamadı.</h1>
        <p>Aradığın sayfa taşınmış veya silinmiş olabilir. Ana sayfaya ya da Açık Beta Topluluk alanına dönebilirsin.</p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:20px;">
          <a class="btn btn-primary" href="/">Ana Sayfa</a>
          <a class="btn btn-secondary" href="/app/">Web Uygulaması</a>
          <a class="btn btn-secondary" href="/topluluk">Topluluk · Beta</a>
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
