import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMUNITY_API_BASE } from '../../../src/core/communityConfig';
import { CommunityScreen } from '../../../src/features/community/CommunityScreen';
import {
  getDeleteToken,
  saveDeleteToken,
} from '../../../src/features/community/communityClient';

// Enable React 18 act() environment flag for jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

function setNativeInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('CommunityScreen UI Integration (XSS, Offline, Composer, Delete Ownership, Comments)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders a calm offline state with Tekrar Dene and zero console.error when network fails', async () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await act(async () => {
      root.render(<CommunityScreen initialCategory="all" />);
    });
    await flushMicrotasks();

    const offlineEl = container.querySelector('[data-testid="community-offline-state"]');
    expect(offlineEl).not.toBeNull();
    expect(offlineEl?.textContent).toContain('Tekrar Dene');
    expect(consoleErrSpy).not.toHaveBeenCalled();
  });

  it('renders posts safely with pure JSX (XSS-escaped), PDF card, and creator-only Sil button', async () => {
    saveDeleteToken('p-owned', 'secret-tok-1');

    fetchMock.mockResolvedValueOnce(
      jsonRes({
        posts: [
          {
            id: 'p-owned',
            author_name: 'Taha <script>alert(1)</script>',
            category: 'pdf',
            exam_type: 'TYT',
            subject: 'Matematik',
            title: '<b>XSS Başlık</b>',
            body: '<img src=x onerror=alert(1)> Güvenli metin içeriği.',
            attachment_name: 'tyt-not.pdf',
            attachment_mime: 'application/pdf',
            attachment_size: 102_400,
            attachment_key: 'att_owned.pdf',
            attachmentUrl: '/api/files/att_owned.pdf',
            likes: 4,
            reports: 0,
            comment_count: 1,
            created_at: Date.now() - 120_000,
          },
          {
            id: 'p-other',
            author_name: 'Başka Öğrenci',
            category: 'blog',
            exam_type: 'Genel',
            subject: 'Genel',
            title: 'Başka Paylaşım',
            body: 'Bu paylaşımın silme anahtarı bizde yok.',
            likes: 2,
            reports: 0,
            comment_count: 0,
            created_at: Date.now() - 240_000,
          },
        ],
        total: 2,
      }),
    );

    await act(async () => {
      root.render(<CommunityScreen initialCategory="all" />);
    });
    await flushMicrotasks();

    const cards = container.querySelectorAll('[data-testid="community-post-card"]');
    expect(cards).toHaveLength(2);

    // Zero injected <script> or onerror attributes in DOM
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('[onerror]')).toBeNull();
    expect(cards[0].textContent).toContain('<script>alert(1)</script>');
    expect(cards[0].textContent).toContain('<b>XSS Başlık</b>');

    // PDF attachment card renders safe link
    const pdfCard = cards[0].querySelector('[data-testid="community-pdf-card"]');
    expect(pdfCard).not.toBeNull();
    const pdfLink = pdfCard?.querySelector('a');
    expect(pdfLink?.getAttribute('href')).toBe(`${COMMUNITY_API_BASE}/api/files/att_owned.pdf`);
    expect(pdfLink?.getAttribute('rel')).toContain('noopener');

    // Creator-only "Sil" button appears ONLY on p-owned, not p-other
    expect(cards[0].querySelector('[data-testid="community-delete-btn"]')).not.toBeNull();
    expect(cards[1].querySelector('[data-testid="community-delete-btn"]')).toBeNull();
  });

  it('publishes a new post from composer, prepends it instantly, saves deleteToken, and supports comments', async () => {
    // 1. Initial empty feed
    fetchMock.mockResolvedValueOnce(jsonRes({ posts: [], total: 0 }));

    await act(async () => {
      root.render(<CommunityScreen initialCategory="all" />);
    });
    await flushMicrotasks();

    // 2. Open composer
    const newBtn = container.querySelector(
      '[data-testid="community-new-post-btn"]',
    ) as HTMLButtonElement;
    expect(newBtn).not.toBeNull();
    await act(async () => {
      newBtn.click();
    });

    const composer = container.querySelector('[data-testid="community-composer"]');
    expect(composer).not.toBeNull();

    const titleInput = composer!.querySelector('#qm-comm-title-input') as HTMLInputElement;
    const bodyInput = composer!.querySelector('#qm-comm-body-input') as HTMLTextAreaElement;

    await act(async () => {
      setNativeInputValue(titleInput, 'AYT Fizik Manyetizma Notu');
      setNativeInputValue(bodyInput, 'Sağ el kuralında başparmak akım yönünü gösterir.');
    });

    // 3. Submit post -> 201 Created
    fetchMock.mockResolvedValueOnce(
      jsonRes(
        {
          post: {
            id: 'qm_new_1',
            author_name: 'Anonim Öğrenci',
            category: 'blog',
            exam_type: 'Genel',
            subject: 'Genel',
            title: 'AYT Fizik Manyetizma Notu',
            body: 'Sağ el kuralında başparmak akım yönünü gösterir.',
            likes: 0,
            reports: 0,
            comment_count: 0,
            created_at: Date.now(),
          },
          deleteToken: 'tok_created_xyz',
        },
        201,
      ),
    );

    const form = composer!.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushMicrotasks();

    // Prepended card appears immediately + deleteToken saved + Sil button shown
    const cards = container.querySelectorAll('[data-testid="community-post-card"]');
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('AYT Fizik Manyetizma Notu');
    expect(getDeleteToken('qm_new_1')).toBe('tok_created_xyz');
    expect(cards[0].querySelector('[data-testid="community-delete-btn"]')).not.toBeNull();

    // 4. Open comments drawer -> lazy fetches getPostDetail
    fetchMock.mockResolvedValueOnce(
      jsonRes({
        post: {
          id: 'qm_new_1',
          author_name: 'Anonim Öğrenci',
          category: 'blog',
          exam_type: 'Genel',
          subject: 'Genel',
          title: 'AYT Fizik Manyetizma Notu',
          body: 'Sağ el kuralında başparmak akım yönünü gösterir.',
          likes: 0,
          reports: 0,
          comment_count: 0,
          created_at: Date.now(),
        },
        comments: [],
      }),
    );

    const cmtToggle = cards[0].querySelector(
      '[data-testid="community-comments-toggle"]',
    ) as HTMLButtonElement;
    await act(async () => {
      cmtToggle.click();
    });
    await flushMicrotasks();

    const cmtPanel = cards[0].querySelector('[data-testid="community-comments-panel"]');
    expect(cmtPanel).not.toBeNull();

    // 5. Submit comment -> 201 Created
    fetchMock.mockResolvedValueOnce(
      jsonRes(
        {
          comment: {
            id: 'cmt_new_1',
            post_id: 'qm_new_1',
            author_name: 'Anonim Öğrenci',
            body: 'Çok açıklayıcı olmuş, teşekkürler!',
            created_at: Date.now(),
          },
        },
        201,
      ),
    );

    const cmtTextarea = cmtPanel!.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => {
      setNativeInputValue(cmtTextarea, 'Çok açıklayıcı olmuş, teşekkürler!');
    });

    const cmtForm = cmtPanel!.querySelector(
      '[data-testid="community-comment-form"]',
    ) as HTMLFormElement;
    await act(async () => {
      cmtForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushMicrotasks();

    expect(cmtPanel!.textContent).toContain('Çok açıklayıcı olmuş, teşekkürler!');
  });
});
