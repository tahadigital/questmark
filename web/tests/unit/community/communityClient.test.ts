import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMMUNITY_API_BASE,
  COMMUNITY_API_FALLBACK,
  COMMUNITY_MAX_IMAGE_BYTES,
  COMMUNITY_MAX_PDF_BYTES,
} from '../../../src/core/communityConfig';
import {
  COMMUNITY_DELETE_TOKENS_KEY,
  CommunityApiError,
  addComment,
  createPost,
  deletePost,
  formatFileSize,
  formatRelativeTimeTr,
  getDeleteToken,
  getOwnedPostIds,
  getPostDetail,
  isImageAttachment,
  isPdfAttachment,
  isSafeCommunityUrl,
  likePost,
  listPosts,
  removeDeleteToken,
  reportPost,
  saveDeleteToken,
  validateCommunityFile,
} from '../../../src/features/community/communityClient';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function makeFakeFile(name: string, type: string, size: number): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size, configurable: true });
  return file;
}

describe('Questmark v3.0 Community Beta Client', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('listPosts sends query filters, omits "all", and normalizes snake_case DTOs', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonRes({
        posts: [
          {
            id: 'p-101',
            author_name: 'Zeynep K.',
            category: 'pdf',
            exam_type: 'TYT',
            subject: 'Matematik',
            title: 'TYT Problem Özet Notu',
            body: 'Hız ve yüzde problemleri kısa özet.',
            attachment_name: 'problemler.pdf',
            attachment_mime: 'application/pdf',
            attachment_size: 204_800,
            attachment_key: 'att_p101_abcd.pdf',
            attachmentUrl: '/api/files/att_p101_abcd.pdf',
            likes: 11,
            reports: 0,
            comment_count: 2,
            created_at: 1_735_000_000_000,
          },
        ],
        total: 1,
      }),
    );

    const res = await listPosts({
      category: 'pdf',
      exam: 'TYT',
      q: 'problem',
      limit: 10,
      offset: 5,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).toBe(
      `${COMMUNITY_API_BASE}/api/posts?category=pdf&exam=TYT&q=problem&limit=10&offset=5`,
    );
    expect(calledInit?.method).toBe('GET');

    expect(res.total).toBe(1);
    expect(res.posts).toHaveLength(1);
    expect(res.posts[0]).toMatchObject({
      id: 'p-101',
      authorName: 'Zeynep K.',
      category: 'pdf',
      examType: 'TYT',
      subject: 'Matematik',
      attachmentName: 'problemler.pdf',
      attachmentUrl: `${COMMUNITY_API_BASE}/api/files/att_p101_abcd.pdf`,
      likes: 11,
      commentCount: 2,
    });

    // Calling with 'all' filters omits query parameters
    fetchMock.mockResolvedValueOnce(jsonRes({ posts: [], total: 0 }));
    await listPosts({ category: 'all', exam: 'all', q: '   ' });
    expect(String(fetchMock.mock.calls[1][0])).toBe(`${COMMUNITY_API_BASE}/api/posts`);
  });

  it('getPostDetail fetches post and normalized comments', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonRes({
        post: {
          id: 'p-200',
          author_name: 'Kerem A.',
          category: 'soru',
          exam_type: 'AYT',
          subject: 'AYT Matematik',
          title: 'Türev ekstremum sorusu',
          body: 'Çift katlı kökte işaret değişmiyor mu?',
          likes: 5,
          reports: 0,
          comment_count: 1,
          created_at: 1_735_000_100_000,
        },
        comments: [
          {
            id: 'c-1',
            post_id: 'p-200',
            author_name: 'Elif M.',
            body: 'Evet, işaret değişmediği için ekstremum olmaz.',
            created_at: 1_735_000_200_000,
          },
        ],
      }),
    );

    const detail = await getPostDetail('p-200');
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${COMMUNITY_API_BASE}/api/posts/p-200`);
    expect(detail.post.id).toBe('p-200');
    expect(detail.comments).toHaveLength(1);
    expect(detail.comments[0]).toMatchObject({
      id: 'c-1',
      postId: 'p-200',
      authorName: 'Elif M.',
    });
  });

  it('createPost sends application/json when no file is attached and defaults empty nickname', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonRes(
        {
          post: {
            id: 'qm_json_1',
            author_name: 'Anonim Öğrenci',
            category: 'strateji',
            exam_type: 'TYT',
            subject: 'Türkçe',
            title: 'Paragraf Turlama Taktikleri',
            body: 'Uzun paragraf sorularında 60 saniyeyi geçince işaretleyip devam ediyorum.',
            likes: 0,
            reports: 0,
            comment_count: 0,
            created_at: 1_735_000_300_000,
          },
          deleteToken: 'tok_secret_123',
        },
        201,
      ),
    );

    const created = await createPost({
      authorName: '   ',
      category: 'strateji',
      examType: 'TYT',
      subject: 'Türkçe',
      title: '  Paragraf Turlama Taktikleri  ',
      body: 'Uzun paragraf sorularında 60 saniyeyi geçince işaretleyip devam ediyorum.',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`${COMMUNITY_API_BASE}/api/posts`);
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({
      author_name: 'Anonim Öğrenci',
      category: 'strateji',
      exam_type: 'TYT',
      subject: 'Türkçe',
      title: 'Paragraf Turlama Taktikleri',
      body: 'Uzun paragraf sorularında 60 saniyeyi geçince işaretleyip devam ediyorum.',
    });
    expect(created.deleteToken).toBe('tok_secret_123');
    expect(created.post.id).toBe('qm_json_1');
  });

  it('createPost sends multipart FormData when a valid PDF or image file is attached', async () => {
    const pdfFile = makeFakeFile('tyt-fizik-ozet.pdf', 'application/pdf', 512 * 1024);

    fetchMock.mockResolvedValueOnce(
      jsonRes(
        {
          post: {
            id: 'qm_pdf_1',
            author_name: 'Taha',
            category: 'pdf',
            exam_type: 'TYT',
            subject: 'Fizik',
            title: 'TYT Optik Özet PDF',
            body: 'Aynalar ve mercekler için tek sayfalık özet PDF.',
            attachment_name: 'tyt-fizik-ozet.pdf',
            attachment_mime: 'application/pdf',
            attachment_size: 512 * 1024,
            attachment_key: 'att_qm_pdf_1_aaaa.pdf',
            attachmentUrl: '/api/files/att_qm_pdf_1_aaaa.pdf',
            likes: 0,
            reports: 0,
            comment_count: 0,
            created_at: 1_735_000_400_000,
          },
          deleteToken: 'tok_pdf_999',
        },
        201,
      ),
    );

    const created = await createPost({
      authorName: 'Taha',
      category: 'pdf',
      examType: 'TYT',
      subject: 'Fizik',
      title: 'TYT Optik Özet PDF',
      body: 'Aynalar ve mercekler için tek sayfalık özet PDF.',
      file: pdfFile,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.body).toBeInstanceOf(FormData);
    // Browser must set multipart boundary automatically (no explicit Content-Type header)
    expect((init?.headers as Record<string, string>)['Content-Type']).toBeUndefined();

    const form = init?.body as FormData;
    expect(form.get('author_name')).toBe('Taha');
    expect(form.get('category')).toBe('pdf');
    expect(form.get('exam_type')).toBe('TYT');
    expect(form.get('subject')).toBe('Fizik');
    expect(form.get('title')).toBe('TYT Optik Özet PDF');
    const uploaded = form.get('file') as File;
    expect(uploaded.name).toBe('tyt-fizik-ozet.pdf');

    expect(created.post.attachmentUrl).toBe(
      `${COMMUNITY_API_BASE}/api/files/att_qm_pdf_1_aaaa.pdf`,
    );
    expect(created.deleteToken).toBe('tok_pdf_999');
  });

  it('validates PDF/image size & MIME types cleanly and blocks invalid createPost calls client-side', async () => {
    const validPdf = makeFakeFile('not.pdf', 'application/pdf', COMMUNITY_MAX_PDF_BYTES);
    expect(validateCommunityFile(validPdf)).toEqual({ ok: true, kind: 'pdf' });

    const validPng = makeFakeFile('soru.png', 'image/png', COMMUNITY_MAX_IMAGE_BYTES);
    expect(validateCommunityFile(validPng)).toEqual({ ok: true, kind: 'image' });

    const fallbackExtWebp = makeFakeFile('soru.webp', '', 120_000);
    expect(validateCommunityFile(fallbackExtWebp)).toEqual({ ok: true, kind: 'image' });

    const bigPdf = makeFakeFile('dev.pdf', 'application/pdf', COMMUNITY_MAX_PDF_BYTES + 1);
    const bigPdfRes = validateCommunityFile(bigPdf);
    expect(bigPdfRes.ok).toBe(false);
    expect(bigPdfRes.error).toContain('5 MB');

    const bigImg = makeFakeFile('dev.jpg', 'image/jpeg', COMMUNITY_MAX_IMAGE_BYTES + 1);
    const bigImgRes = validateCommunityFile(bigImg);
    expect(bigImgRes.ok).toBe(false);
    expect(bigImgRes.error).toContain('3 MB');

    const badMime = makeFakeFile('script.svg', 'image/svg+xml', 1024);
    expect(validateCommunityFile(badMime).ok).toBe(false);

    const spoofedMime = makeFakeFile('sahte.pdf', 'text/plain', 1024);
    expect(validateCommunityFile(spoofedMime).ok).toBe(false);

    const emptyFile = makeFakeFile('bos.pdf', 'application/pdf', 0);
    expect(validateCommunityFile(emptyFile).ok).toBe(false);

    // Invalid file or short title rejects before invoking fetch
    await expect(
      createPost({
        category: 'pdf',
        examType: 'TYT',
        subject: 'Genel',
        title: 'Geçerli Başlık',
        body: 'Geçerli içerik gövdesi.',
        file: bigImg,
      }),
    ).rejects.toThrow(/3 MB/);

    await expect(
      createPost({
        category: 'blog',
        examType: 'Genel',
        subject: 'Genel',
        title: 'Az',
        body: 'Yeterince uzun bir gövde.',
      }),
    ).rejects.toThrow(/3 ile 140/);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('supports addComment, likePost, reportPost (including 409 conflict), and deletePost with X-Delete-Token', async () => {
    // addComment
    fetchMock.mockResolvedValueOnce(
      jsonRes(
        {
          comment: {
            id: 'cmt_1',
            post_id: 'p-1',
            author_name: 'Deniz',
            body: 'Harika anlatım olmuş!',
            created_at: 1_735_000_500_000,
          },
        },
        201,
      ),
    );
    const cmt = await addComment('p-1', { authorName: 'Deniz', body: 'Harika anlatım olmuş!' });
    expect(cmt).toMatchObject({ id: 'cmt_1', postId: 'p-1', authorName: 'Deniz' });
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${COMMUNITY_API_BASE}/api/posts/p-1/comments`);

    // likePost
    fetchMock.mockResolvedValueOnce(jsonRes({ id: 'p-1', likes: 14 }, 200));
    const liked = await likePost('p-1');
    expect(liked).toEqual({ id: 'p-1', likes: 14 });
    expect(String(fetchMock.mock.calls[1][0])).toBe(`${COMMUNITY_API_BASE}/api/posts/p-1/like`);

    // reportPost success
    fetchMock.mockResolvedValueOnce(jsonRes({ id: 'p-1', reports: 1, hidden: false }, 200));
    const reported = await reportPost('p-1');
    expect(reported).toEqual({ id: 'p-1', reports: 1, hidden: false });

    // reportPost 409 duplicate — must NOT retry fallback
    fetchMock.mockResolvedValueOnce(jsonRes({ error: 'Bu paylaşımı zaten bildirdin.' }, 409));
    await expect(reportPost('p-1')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof CommunityApiError && err.status === 409 && err.isConflict === true,
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // deletePost sends X-Delete-Token header
    fetchMock.mockResolvedValueOnce(jsonRes({ deleted: true, id: 'p-1' }, 200));
    const deleted = await deletePost('p-1', 'my-secret-delete-token');
    expect(deleted).toEqual({ deleted: true, id: 'p-1' });
    const [delUrl, delInit] = fetchMock.mock.calls[4];
    expect(String(delUrl)).toBe(`${COMMUNITY_API_BASE}/api/posts/p-1`);
    expect(delInit?.method).toBe('DELETE');
    expect((delInit?.headers as Record<string, string>)['X-Delete-Token']).toBe(
      'my-secret-delete-token',
    );
  });

  it('automatically falls back to COMMUNITY_API_FALLBACK on network error and 5xx responses, but not on 4xx', async () => {
    // Case 1: Network failure on primary -> fallback succeeds and resolves file URL against fallback base
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        jsonRes({
          posts: [
            {
              id: 'p-fb-1',
              author_name: 'Ayşe',
              category: 'soru',
              exam_type: 'AYT',
              subject: 'Kimya',
              title: 'Denge sorusu',
              body: 'Kc değişir mi?',
              attachment_key: 'att_fb_1.png',
              attachment_mime: 'image/png',
              attachmentUrl: '/api/files/att_fb_1.png',
              likes: 2,
              reports: 0,
              comment_count: 0,
              created_at: 1_735_000_600_000,
            },
          ],
          total: 1,
        }),
      );

    const listFromFallback = await listPosts();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${COMMUNITY_API_BASE}/api/posts`);
    expect(String(fetchMock.mock.calls[1][0])).toBe(`${COMMUNITY_API_FALLBACK}/api/posts`);
    expect(listFromFallback.posts[0].attachmentUrl).toBe(
      `${COMMUNITY_API_FALLBACK}/api/files/att_fb_1.png`,
    );

    // Case 2: 503 on primary -> fallback 200 succeeds
    fetchMock
      .mockResolvedValueOnce(jsonRes({ error: 'Geçici hata' }, 503))
      .mockResolvedValueOnce(jsonRes({ id: 'p-fb-1', likes: 3 }, 200));

    const likeFallback = await likePost('p-fb-1');
    expect(likeFallback.likes).toBe(3);
    expect(String(fetchMock.mock.calls[2][0])).toBe(`${COMMUNITY_API_BASE}/api/posts/p-fb-1/like`);
    expect(String(fetchMock.mock.calls[3][0])).toBe(
      `${COMMUNITY_API_FALLBACK}/api/posts/p-fb-1/like`,
    );

    // Case 3: 403 on primary -> fails immediately WITHOUT hitting fallback
    fetchMock.mockResolvedValueOnce(jsonRes({ error: 'Geçersiz silme anahtarı.' }, 403));
    await expect(deletePost('p-fb-1', 'wrong-token')).rejects.toMatchObject({
      status: 403,
      message: 'Geçersiz silme anahtarı.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);

    // Case 4: Both primary and fallback fail offline -> throws network CommunityApiError
    fetchMock
      .mockRejectedValueOnce(new TypeError('Offline'))
      .mockRejectedValueOnce(new TypeError('Offline'));
    await expect(listPosts()).rejects.toSatisfy(
      (err: unknown) => err instanceof CommunityApiError && err.isNetworkError === true,
    );
  });

  it('manages localStorage delete-token lifecycle safely including private-mode errors and bad JSON', () => {
    expect(getDeleteToken('p-1')).toBeNull();

    saveDeleteToken('p-1', 'tok-1');
    saveDeleteToken('p-2', 'tok-2');
    expect(getDeleteToken('p-1')).toBe('tok-1');
    expect(getDeleteToken('p-2')).toBe('tok-2');
    expect(Array.from(getOwnedPostIds()).sort()).toEqual(['p-1', 'p-2']);

    const rawStored = localStorage.getItem(COMMUNITY_DELETE_TOKENS_KEY);
    expect(rawStored).toBeTruthy();
    expect(JSON.parse(rawStored!)).toEqual({ 'p-1': 'tok-1', 'p-2': 'tok-2' });

    removeDeleteToken('p-1');
    expect(getDeleteToken('p-1')).toBeNull();
    expect(getDeleteToken('p-2')).toBe('tok-2');

    // Corrupted JSON does not throw
    localStorage.setItem(COMMUNITY_DELETE_TOKENS_KEY, '{not-valid-json');
    expect(getDeleteToken('p-2')).toBeNull();

    // Throwing localStorage (private mode) does not crash
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(() => saveDeleteToken('p-3', 'tok-3')).not.toThrow();
    expect(getDeleteToken('p-3')).toBeNull();
    expect(() => removeDeleteToken('p-3')).not.toThrow();

    getSpy.mockRestore();
    setSpy.mockRestore();
  });

  it('formats sizes, relative Turkish timestamps, and enforces safe attachment URLs', () => {
    expect(formatFileSize(500)).toBe('500 B');
    expect(formatFileSize(48 * 1024)).toBe('48 KB');
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1,50 MB');

    const now = 1_750_000_000_000;
    expect(formatRelativeTimeTr(now - 10_000, now)).toBe('Az önce');
    expect(formatRelativeTimeTr(now - 5 * 60_000, now)).toBe('5 dk önce');
    expect(formatRelativeTimeTr(now - 3 * 3_600_000, now)).toBe('3 sa önce');
    expect(formatRelativeTimeTr(now - 2 * 86_400_000, now)).toBe('2 gün önce');

    expect(isSafeCommunityUrl('https://questmark.pages.dev/api/files/a.pdf')).toBe(true);
    expect(isSafeCommunityUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeCommunityUrl('data:text/html,<script>alert(1)</script>')).toBe(false);

    expect(
      isImageAttachment({
        attachmentMime: 'image/png',
        attachmentName: 'soru.png',
        attachmentUrl: 'https://questmark.pages.dev/api/files/att_1.png',
      }),
    ).toBe(true);
    expect(
      isImageAttachment({
        attachmentMime: 'image/png',
        attachmentName: 'evil.png',
        attachmentUrl: 'javascript:alert(1)',
      }),
    ).toBe(false);
    expect(
      isPdfAttachment({
        attachmentMime: 'application/pdf',
        attachmentName: 'ozet.pdf',
        attachmentUrl: 'https://questmark.pages.dev/api/files/att_2.pdf',
      }),
    ).toBe(true);
  });
});
