import { expect, test, type Page, type Route } from '@playwright/test';
import {
  attachErrorGuard,
  completeOnboardingWithSeed,
  loadNode,
  readQuestmarkDb,
  SCREENSHOTS_DIR,
  setThemeViaSettings,
} from './helpers/app';

interface ViewportSpec {
  id: 'pixel7' | 'desktop';
  width: number;
  height: number;
  hasTouch: boolean;
  isMobile: boolean;
}

const V3_VIEWPORTS: ViewportSpec[] = [
  { id: 'pixel7', width: 412, height: 915, hasTouch: true, isMobile: true },
  { id: 'desktop', width: 1440, height: 900, hasTouch: false, isMobile: false },
];

interface MockPostRow {
  id: string;
  author_name: string;
  category: 'blog' | 'soru' | 'pdf' | 'strateji';
  exam_type: 'TYT' | 'AYT' | 'YDT' | 'Genel';
  subject: string;
  title: string;
  body: string;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  attachment_key: string | null;
  likes: number;
  reports: number;
  comment_count: number;
  created_at: number;
}

interface MockCommentRow {
  id: string;
  post_id: string;
  author_name: string;
  body: string;
  created_at: number;
}

function buildSeedMockCommunityData(): {
  posts: MockPostRow[];
  commentsByPost: Record<string, MockCommentRow[]>;
  deleteTokens: Record<string, string>;
} {
  const now = Date.now();
  const posts: MockPostRow[] = [
    {
      id: 'post-seed-pdf-1',
      author_name: 'Elif · SAY 2026',
      category: 'pdf',
      exam_type: 'TYT',
      subject: 'Fizik',
      title: 'TYT Optik & Kırılma Son 48 Saat Özet PDF (ğüşıİöç)',
      body: 'Işık ortam değiştirirken frekans değişmez, hız ve dalga boyu kırıcılık indisiyle ters orantılıdır. Sınav öncesi tüm formülleri 2 sayfada topladım.',
      attachment_name: 'TYT-Optik-Altin-Ozet.pdf',
      attachment_mime: 'application/pdf',
      attachment_size: 245_760,
      attachment_key: 'mock-optik-ozet.pdf',
      likes: 14,
      reports: 0,
      comment_count: 1,
      created_at: now - 15 * 60_000,
    },
    {
      id: 'post-seed-strat-2',
      author_name: 'Mert · EA',
      category: 'strateji',
      exam_type: 'AYT',
      subject: 'Matematik',
      title: 'AYT Matematikte 90 Saniye Turlama Kuralı',
      body: 'İlk turda 90 saniyeyi geçen türev/integral sorularını işaretleyip sona bırakmak son 3 denemede netimi +5,25 artırdı.',
      attachment_name: null,
      attachment_mime: null,
      attachment_size: null,
      attachment_key: null,
      likes: 9,
      reports: 0,
      comment_count: 0,
      created_at: now - 2 * 3600_000,
    },
  ];

  const commentsByPost: Record<string, MockCommentRow[]> = {
    'post-seed-pdf-1': [
      {
        id: 'cmt-seed-1',
        post_id: 'post-seed-pdf-1',
        author_name: 'Kerem',
        body: 'Özellikle tam yansıma sınır açısı tablosu çok temiz olmuş, eline sağlık!',
        created_at: now - 5 * 60_000,
      },
    ],
  };

  return { posts, commentsByPost, deleteTokens: {} };
}

/**
 * Installs a deterministic in-memory mock for Cloudflare Community API endpoints
 * (`https://questmark.pages.dev/api/posts*` & fallback worker) so E2E never pollutes live D1.
 */
async function installCommunityApiMock(page: Page) {
  const state = buildSeedMockCommunityData();
  let seq = 1;
  const recordedDeletes: Array<{ id: string; token: string | null }> = [];

  const handler = async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method().toUpperCase();

    const json = (status: number, payload: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json; charset=utf-8',
        headers: {
          'Access-Control-Allow-Origin': '*',
        },
        body: JSON.stringify(payload),
      });

    if (method === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Accept, X-Delete-Token',
        },
      });
      return;
    }

    // GET /api/posts
    if (method === 'GET' && pathname === '/api/posts') {
      const cat = url.searchParams.get('category') || '';
      const exam = url.searchParams.get('exam') || '';
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();

      const filtered = state.posts.filter((p) => {
        if (cat && p.category !== cat) return false;
        if (exam && p.exam_type !== exam) return false;
        if (q) {
          const hay = `${p.title} ${p.body} ${p.subject} ${p.author_name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      await json(200, {
        posts: filtered,
        total: filtered.length,
        limit: 20,
        offset: 0,
      });
      return;
    }

    // POST /api/posts
    if (method === 'POST' && pathname === '/api/posts') {
      const bodyRaw = req.postDataJSON() as Record<string, unknown>;
      const id = `post-created-${seq++}`;
      const deleteToken = `tok-mock-${id}`;
      const newPost: MockPostRow = {
        id,
        author_name: String(bodyRaw.author_name || 'Anonim Öğrenci'),
        category: (bodyRaw.category as MockPostRow['category']) || 'blog',
        exam_type: (bodyRaw.exam_type as MockPostRow['exam_type']) || 'Genel',
        subject: String(bodyRaw.subject || 'Genel'),
        title: String(bodyRaw.title || ''),
        body: String(bodyRaw.body || ''),
        attachment_name: null,
        attachment_mime: null,
        attachment_size: null,
        attachment_key: null,
        likes: 0,
        reports: 0,
        comment_count: 0,
        created_at: Date.now(),
      };
      state.posts.unshift(newPost);
      state.commentsByPost[id] = [];
      state.deleteTokens[id] = deleteToken;
      await json(201, { post: newPost, deleteToken });
      return;
    }

    // POST /api/posts/:id/like
    const likeMatch = pathname.match(/^\/api\/posts\/([^/]+)\/like$/);
    if (method === 'POST' && likeMatch) {
      const postId = decodeURIComponent(likeMatch[1]);
      const post = state.posts.find((p) => p.id === postId);
      if (!post) {
        await json(404, { error: 'Paylaşım bulunamadı.' });
        return;
      }
      post.likes += 1;
      await json(200, { id: post.id, likes: post.likes });
      return;
    }

    // POST /api/posts/:id/comments
    const commentsMatch = pathname.match(/^\/api\/posts\/([^/]+)\/comments$/);
    if (method === 'POST' && commentsMatch) {
      const postId = decodeURIComponent(commentsMatch[1]);
      const post = state.posts.find((p) => p.id === postId);
      if (!post) {
        await json(404, { error: 'Paylaşım bulunamadı.' });
        return;
      }
      const bodyRaw = req.postDataJSON() as Record<string, unknown>;
      const comment: MockCommentRow = {
        id: `cmt-created-${seq++}`,
        post_id: postId,
        author_name: String(bodyRaw.author_name || 'Anonim Öğrenci'),
        body: String(bodyRaw.body || ''),
        created_at: Date.now(),
      };
      state.commentsByPost[postId] = [...(state.commentsByPost[postId] ?? []), comment];
      post.comment_count = state.commentsByPost[postId].length;
      await json(201, { comment });
      return;
    }

    // GET /api/posts/:id
    const detailMatch = pathname.match(/^\/api\/posts\/([^/]+)$/);
    if (method === 'GET' && detailMatch) {
      const postId = decodeURIComponent(detailMatch[1]);
      const post = state.posts.find((p) => p.id === postId);
      if (!post) {
        await json(404, { error: 'Paylaşım bulunamadı.' });
        return;
      }
      await json(200, {
        post,
        comments: state.commentsByPost[postId] ?? [],
      });
      return;
    }

    // DELETE /api/posts/:id
    if (method === 'DELETE' && detailMatch) {
      const postId = decodeURIComponent(detailMatch[1]);
      const token = req.headers()['x-delete-token'] ?? null;
      recordedDeletes.push({ id: postId, token });
      const expected = state.deleteTokens[postId];
      if (!expected || token !== expected) {
        await json(403, { error: 'Geçersiz silme anahtarı.' });
        return;
      }
      const idx = state.posts.findIndex((p) => p.id === postId);
      if (idx >= 0) state.posts.splice(idx, 1);
      delete state.deleteTokens[postId];
      await json(200, { deleted: true, id: postId });
      return;
    }

    await json(404, { error: 'Mock endpoint bulunamadı.' });
  };

  await page.route('**/api/posts**', handler);
  return { state, recordedDeletes, handler };
}

/**
 * Performs a real horizontal pointer drag across a Play Arcade card (`instants-active-card` or `trap-blitz-card`).
 */
async function dragPlayCard(
  page: Page,
  testId: string,
  direction: 'left' | 'right',
): Promise<void> {
  const card = page.getByTestId(testId);
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  if (!box) throw new Error(`${testId} has no boundingBox`);

  const startX = box.x + box.width * (direction === 'right' ? 0.28 : 0.72);
  const startY = box.y + box.height * 0.45;
  const deltaX = box.width * 0.46 * (direction === 'right' ? 1 : -1);

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(startX + (deltaX * i) / steps, startY);
    await page.waitForTimeout(10);
  }
  await page.mouse.up();
}

function parseTrNumber(raw: string): number {
  const cleaned = raw.replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.');
  const val = Number(cleaned);
  if (!Number.isFinite(val)) {
    throw new Error(`Could not parse Turkish number from "${raw}" (cleaned: "${cleaned}")`);
  }
  return val;
}

async function assertV3LiquidGlassHealth(
  page: Page,
  vp: ViewportSpec,
  label: string,
): Promise<void> {
  const metrics = await page.evaluate(
    ({ isMobile }) => {
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const bodyOverflow = document.body.scrollWidth - window.innerWidth;
      const issues: string[] = [];

      if (isMobile) {
        const nav = document.querySelector('.qm-bottom-nav');
        if (!nav) {
          issues.push('missing .qm-bottom-nav');
        } else {
          const nr = nav.getBoundingClientRect();
          if (nr.left < -1 || nr.right > window.innerWidth + 1) {
            issues.push(`floating bottom dock clipped horizontally: ${nr.left.toFixed(1)}..${nr.right.toFixed(1)} (vw=${window.innerWidth})`);
          }
          if (nr.bottom > window.innerHeight + 2) {
            issues.push(`floating bottom dock clipped vertically: bottom=${nr.bottom.toFixed(1)} > vh=${window.innerHeight}`);
          }
          const style = getComputedStyle(nav);
          if (parseFloat(style.borderTopLeftRadius) < 10) {
            issues.push(`bottom dock missing pill border-radius: ${style.borderTopLeftRadius}`);
          }
        }

        const topbar = document.querySelector('.qm-mobile-topbar');
        if (!topbar) {
          issues.push('missing .qm-mobile-topbar');
        } else {
          const tr = topbar.getBoundingClientRect();
          if (tr.right > window.innerWidth + 1) {
            issues.push(`mobile topbar overflows right edge: ${tr.right.toFixed(1)} > ${window.innerWidth}`);
          }
          const brandSvg = topbar.querySelector('svg.qm-brand-mark');
          if (!brandSvg) {
            issues.push('missing BrandMark SVG in mobile topbar');
          } else {
            const br = brandSvg.getBoundingClientRect();
            if (br.width < 20 || br.height < 20) {
              issues.push(`mobile BrandMark too small: ${br.width}x${br.height}`);
            }
          }

          const pillIds = ['mobile-pill-play', 'mobile-pill-tools', 'mobile-pill-community'];
          const pillRects: Array<{ id: string; rect: DOMRect }> = [];
          for (const id of pillIds) {
            const el = topbar.querySelector(`[data-testid="${id}"]`);
            if (!el) {
              issues.push(`missing mobile topbar pill ${id}`);
            } else {
              const r = el.getBoundingClientRect();
              if (r.width < 36 || r.height < 24) {
                issues.push(`mobile pill ${id} collapsed: ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
              }
              if (r.right > window.innerWidth + 1 || r.left < 0) {
                issues.push(`mobile pill ${id} clipped: ${r.left.toFixed(1)}..${r.right.toFixed(1)}`);
              }
              pillRects.push({ id, rect: r });
            }
          }
          for (let i = 0; i < pillRects.length - 1; i += 1) {
            const a = pillRects[i];
            const b = pillRects[i + 1];
            if (a.rect.right > b.rect.left + 1) {
              issues.push(`mobile pills overlap: ${a.id} (${a.rect.right.toFixed(1)}) > ${b.id} (${b.rect.left.toFixed(1)})`);
            }
          }
        }
      } else {
        const rail = document.querySelector('.qm-rail');
        const pageEl = document.querySelector('.qm-page');
        if (!rail) {
          issues.push('missing .qm-rail on desktop');
        } else {
          const rr = rail.getBoundingClientRect();
          const brandSvg = rail.querySelector('svg.qm-brand-mark');
          if (!brandSvg) {
            issues.push('missing BrandMark SVG in desktop rail');
          } else {
            const br = brandSvg.getBoundingClientRect();
            if (br.width < 24 || br.height < 24) {
              issues.push(`desktop BrandMark too small: ${br.width}x${br.height}`);
            }
          }
          if (pageEl) {
            const pr = pageEl.getBoundingClientRect();
            if (pr.left < rr.right - 2) {
              issues.push(`desktop rail (${rr.right.toFixed(1)}) overlaps .qm-page (${pr.left.toFixed(1)})`);
            }
          }
          const railLinks = Array.from(rail.querySelectorAll<HTMLElement>('.qm-rail-link'));
          for (const link of railLinks) {
            const lr = link.getBoundingClientRect();
            if (lr.right > rr.right + 1) {
              issues.push(`rail link "${link.textContent?.trim()}" overflows rail right edge`);
            }
            const kbd = link.querySelector<HTMLElement>('.qm-kbd');
            if (kbd) {
              const kr = kbd.getBoundingClientRect();
              if (kr.height > 26) {
                issues.push(`rail .qm-kbd wrapped vertically (${kr.height.toFixed(1)}px) on "${link.textContent?.trim()}"`);
              }
            }
          }
        }
      }

      const bodyText = document.body.innerText || '';
      const hasMojibake = /Ã¼|Ã¶|Ã§|Ä±|ÄŸ|ÅŸ/.test(bodyText);

      return { docOverflow, bodyOverflow, issues, hasMojibake };
    },
    { isMobile: vp.isMobile },
  );

  expect(
    metrics.docOverflow,
    `[${vp.id} ${label}] Horizontal overflow on <html>: +${metrics.docOverflow}px`,
  ).toBeLessThanOrEqual(2);
  expect(
    metrics.bodyOverflow,
    `[${vp.id} ${label}] Horizontal overflow on <body>: +${metrics.bodyOverflow}px`,
  ).toBeLessThanOrEqual(2);
  expect(metrics.issues, `[${vp.id} ${label}] Liquid Glass chrome issues`).toEqual([]);
  expect(metrics.hasMojibake, `[${vp.id} ${label}] Turkish mojibake detected`).toBe(false);
}

test.describe('Questmark v3.0 Full E2E Suite (Editorial Liquid Glass)', () => {
  test('V3-1: Instants & YKS Mini-Games (#/play) — 4 glass cards, Instants left/right pointer drag & buttons + replay + IndexedDB gameScores, Trap Blitz explanation & score, Memory Match deck switch & 5-pair completion', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Navigate via Desktop Rail tool link to #/play
    await page.getByTestId('rail-tool-play-arcade').click();
    await expect(page).toHaveURL(/#\/play/);
    await expect(page.getByTestId('play-arcade-screen')).toBeVisible();

    // 1. Verify all 4 Liquid Glass mode cards render in the Arcade Hub
    await expect(page.getByTestId('mode-card-instants')).toBeVisible();
    await expect(page.getByTestId('mode-card-trap_blitz')).toBeVisible();
    await expect(page.getByTestId('mode-card-memory_match')).toBeVisible();
    await expect(page.getByTestId('mode-card-flash_hunt')).toBeVisible();

    // 2. Enter YKS Instants
    await page.getByTestId('start-instants-btn').click();
    await expect(page.getByTestId('instants-viewer')).toBeVisible();
    await expect(page.getByTestId('instants-active-card')).toBeVisible();

    // Pause auto-timer so assertions are 100% deterministic
    const pauseBtn = page.getByTestId('instants-pause-btn');
    if (await pauseBtn.isVisible()) {
      await pauseBtn.click();
    }

    // Tap active card to reveal answer panel
    await expect(page.getByTestId('instants-answer-panel')).toBeHidden();
    await page.getByTestId('instants-active-card').click();
    await expect(page.getByTestId('instants-answer-panel')).toBeVisible();

    // Test REAL pointer drag LEFT ("Hâlâ Anlamadım") -> queues card for replay
    await dragPlayCard(page, 'instants-active-card', 'left');
    await expect(page.getByTestId('instants-replay-count')).toContainText('Tekrara eklenen: 1');
    await expect(page.getByTestId('instants-streak')).toContainText('0');

    // Test REAL pointer drag RIGHT ("Anladım / Doğru") -> increments streak to 1
    await dragPlayCard(page, 'instants-active-card', 'right');
    await expect(page.getByTestId('instants-streak')).toContainText('1');

    // Test reveal button toggle on card 3
    await page.getByTestId('instants-reveal-btn').click();
    await expect(page.getByTestId('instants-answer-panel')).toBeVisible();

    // Test explicit Left button ("Hâlâ Anlamadım") -> queues 2nd replay card, resets streak to 0
    await page.getByTestId('instants-swipe-left').click();
    await expect(page.getByTestId('instants-replay-count')).toContainText('Tekrara eklenen: 2');
    await expect(page.getByTestId('instants-streak')).toContainText('0');

    // Complete remaining 7 cards of main deck + 2 replay round cards using Right button ("Anladım")
    for (let step = 0; step < 12; step += 1) {
      if (await page.getByTestId('instants-summary').isVisible()) break;
      await page.getByTestId('instants-swipe-right').click();
      await page.waitForTimeout(260);
    }

    await expect(page.getByTestId('instants-summary')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Harika Tekrar Turu!')).toBeVisible();

    // v4: First qualifying activity of the day pops BadgeUpgradeModal — close it cleanly
    const streakCloseBtn = page.getByTestId('streak-upgrade-close-btn');
    await expect(streakCloseBtn).toBeVisible({ timeout: 5_000 });
    await streakCloseBtn.click();
    await expect(page.getByTestId('badge-upgrade-modal')).toBeHidden();

    // Verify `gameScores` record persisted in IndexedDB `questmark-db`
    await expect(async () => {
      const db = await readQuestmarkDb(page);
      const instantsScores = db.gameScores.filter((s) => s.mode === 'instants');
      expect(instantsScores.length).toBeGreaterThanOrEqual(1);
      expect(instantsScores[0].score).toBeGreaterThan(0);
      expect(instantsScores[0].bestStreak).toBeGreaterThanOrEqual(2);
    }).toPass();

    // Return to Hub & verify recent score strip displays the saved Instants run
    await page.getByRole('button', { name: 'Oyunlara Dön' }).click();
    await expect(page.getByTestId('play-recent-scores')).toContainText('Instants');

    // 3. Enter 60sn Doğru mu Tuzak mı? (Trap Blitz)
    await page.getByTestId('mode-card-trap_blitz').click();
    await expect(page.getByTestId('trap-blitz-screen')).toBeVisible();
    await expect(page.getByTestId('trap-timer')).toBeVisible();
    await expect(page.getByTestId('trap-blitz-card')).toBeVisible();

    // Answer cards until we get a positive score & streak, verifying instant 1-line explanation banner
    let sawPositiveStreak = false;
    for (let i = 0; i < 10; i += 1) {
      // Alternate / favor Tuzak (majority of ÖSYM traps are false statements)
      const btnId = i === 0 ? 'trap-btn-true' : 'trap-btn-false';
      await page.getByTestId(btnId).click();
      await page.waitForTimeout(260);

      const banner = page.getByTestId('trap-feedback-banner');
      await expect(banner).toBeVisible();
      const explanationText = (await banner.locator('.qm-trap-feedback-text').textContent())?.trim() ?? '';
      expect(explanationText.length).toBeGreaterThan(10);

      const streakText = (await page.getByTestId('trap-streak').textContent()) ?? '';
      const streakNum = Number(streakText.replace(/[^0-9]/g, '')) || 0;
      if (streakNum >= 1) {
        sawPositiveStreak = true;
        if (i >= 2) break;
      }
    }
    expect(sawPositiveStreak, 'Expected at least 1 correct answer streak in Trap Blitz').toBe(true);

    // Finish sprint & save score
    await page.getByTestId('trap-finish-btn').click();
    await expect(page.getByTestId('trap-blitz-summary')).toBeVisible();

    await expect(async () => {
      const db = await readQuestmarkDb(page);
      const trapScores = db.gameScores.filter((s) => s.mode === 'trap_blitz');
      expect(trapScores.length).toBeGreaterThanOrEqual(1);
      expect(trapScores[0].totalCards).toBeGreaterThanOrEqual(3);
      expect(trapScores[0].bestStreak).toBeGreaterThanOrEqual(1);
    }).toPass();

    // 4. Enter Kavram & Formül Eşleştirme (Memory Match)
    await page.getByRole('button', { name: 'Oyunlara Dön' }).click();
    await page.getByTestId('mode-card-memory_match').click();
    await expect(page.getByTestId('memory-match-screen')).toBeVisible();
    await expect(page.getByTestId('memory-match-board')).toBeVisible();

    // Select the 2nd deck to verify deck selector works
    const deckChips = page.locator('.qm-match-deck-picker button');
    await expect(deckChips).toHaveCount(5);
    await deckChips.nth(1).click();
    await expect(page.getByTestId('match-progress')).toContainText('0 / 5');

    // Match all 5 pairs cleanly using data-pair-id attributes
    const leftTiles = page.locator('.qm-match-col').first().locator('.qm-match-tile');
    const rightCol = page.locator('.qm-match-col').last();
    await expect(leftTiles).toHaveCount(5);

    const pairIds: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const pid = await leftTiles.nth(i).getAttribute('data-pair-id');
      expect(pid).toBeTruthy();
      pairIds.push(pid!);
    }

    for (let i = 0; i < pairIds.length; i += 1) {
      const pid = pairIds[i];
      await page.locator(`.qm-match-col:first-child .qm-match-tile[data-pair-id="${pid}"]`).click();
      await rightCol.locator(`.qm-match-tile[data-pair-id="${pid}"]`).click();
    }

    // Verify completion summary & IndexedDB gameScores record
    await expect(page.getByTestId('memory-match-summary')).toBeVisible();
    await expect(page.getByTestId('memory-match-summary')).toContainText('%100');

    await expect(async () => {
      const db = await readQuestmarkDb(page);
      const matchScores = db.gameScores.filter((s) => s.mode === 'memory_match');
      expect(matchScores.length).toBeGreaterThanOrEqual(1);
      expect(matchScores[0].accuracy).toBe(100);
      expect(matchScores[0].totalCards).toBe(5);
    }).toPass();

    errors.assertClean('V3-1 Instants & Mini-Games');
  });

  test('V3-2: YKS Student Tools (#/tools) — Focus Timer IndexedDB persistence, Score & Rank Calculator (Son Denememden Doldur, OBP vs Kırık OBP 0.6→0.3, ÖSYM disclaimer) & Exam Checklist db.kv persistence', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Navigate via Desktop Rail tool link to #/tools
    await page.getByTestId('rail-tool-yks-tools').click();
    await expect(page).toHaveURL(/#\/tools/);
    await expect(page.getByTestId('yks-tools-screen')).toBeVisible();

    // 1. Odak Kronometresi
    await expect(page.getByTestId('tools-timer-panel')).toBeVisible();
    await page.getByTestId('preset-chip-pomodoro_25').click();
    await expect(page.getByTestId('timer-display')).toHaveText('25:00');

    await page.getByTestId('timer-label-input').fill('TYT Matematik Odak Turu');
    await page.getByTestId('timer-toggle-btn').click();
    await expect(page.getByTestId('timer-toggle-btn')).toContainText('Duraklat');

    // Let timer tick at least 1 second, then pause
    await expect(page.getByTestId('timer-display')).not.toHaveText('25:00', { timeout: 5_000 });
    await page.getByTestId('timer-toggle-btn').click();
    await expect(page.getByTestId('timer-toggle-btn')).toContainText('Devam Et');

    // Click "Oturumu Bitir & Kaydet" -> verify IndexedDB `focusSessions` record persisted
    await page.getByTestId('timer-save-btn').click();
    await expect(page.getByTestId('focus-session-row').first()).toContainText('TYT Matematik Odak Turu');

    await expect(async () => {
      const db = await readQuestmarkDb(page);
      expect(db.focusSessions.length).toBeGreaterThanOrEqual(1);
      const saved = db.focusSessions[0];
      expect(saved.preset).toBe('pomodoro_25');
      expect(saved.label).toBe('TYT Matematik Odak Turu');
      expect(saved.plannedMin).toBe(25);
      expect(saved.actualSec).toBeGreaterThanOrEqual(1);
    }).toPass();

    // 2. Puan & Sıralama Hesaplayıcı
    await page.getByRole('tab', { name: 'Puan & Sıralama' }).click();
    await expect(page.getByTestId('tools-calculator-panel')).toBeVisible();

    // Click "Son Denememden Doldur" (`fill-from-deneme-btn`)
    await page.getByTestId('fill-from-deneme-btn').click();
    await expect(page.getByTestId('imported-deneme-banner')).toBeVisible();

    // Verify Ham Puan / OBP / Yerleştirme Puanı / Tahmini Sıralama Bandı render
    await expect(page.getByTestId('ham-puan-value')).toBeVisible();
    await expect(page.getByTestId('obp-katki-value')).toBeVisible();
    await expect(page.getByTestId('yerlestirme-puan-value')).toBeVisible();
    await expect(page.getByTestId('rank-band-value')).toBeVisible();

    const hamNormal = parseTrNumber((await page.getByTestId('ham-puan-value').textContent()) ?? '');
    const obpNormal = parseTrNumber((await page.getByTestId('obp-katki-value').textContent()) ?? '');
    const yerlestirmeNormal = parseTrNumber(
      (await page.getByTestId('yerlestirme-puan-value').textContent())?.split('/')[0] ?? '',
    );
    const rankText = (await page.getByTestId('rank-band-value').textContent()) ?? '';
    expect(hamNormal).toBeGreaterThan(200);
    expect(obpNormal).toBeCloseTo(51, 1); // default diploma 85 × 0.6 = 51.00
    expect(yerlestirmeNormal).toBeCloseTo(hamNormal + obpNormal, 1);
    expect(rankText).toMatch(/\d[\d.]*\s*–\s*\d[\d.]*/);

    // Toggle Kırık OBP (0.6 → 0.3) and verify OBP contribution halves exactly
    const kirikSwitch = page.getByRole('switch', { name: /Kırık OBP/i });
    await kirikSwitch.click();
    await expect(kirikSwitch).toHaveAttribute('aria-checked', 'true');

    const obpKirik = parseTrNumber((await page.getByTestId('obp-katki-value').textContent()) ?? '');
    const yerlestirmeKirik = parseTrNumber(
      (await page.getByTestId('yerlestirme-puan-value').textContent())?.split('/')[0] ?? '',
    );
    expect(obpKirik).toBeCloseTo(obpNormal / 2, 2);
    expect(yerlestirmeKirik).toBeCloseTo(hamNormal + obpKirik, 1);

    // Verify mandatory ÖSYM disclaimer is visible
    const disclaimer = page.getByTestId('yks-score-disclaimer');
    await expect(disclaimer).toBeVisible();
    await expect(disclaimer).toContainText('Tahmini sıralama bandı');
    await expect(disclaimer).toContainText('ÖSYM');

    // 3. Sınav Kontrol Listesi
    await page.getByRole('tab', { name: 'Sınav Kontrolü' }).click();
    await expect(page.getByTestId('tools-checklist-panel')).toBeVisible();

    const item1 = page.getByTestId('checklist-item-chk-giris-belgesi').locator('input[type="checkbox"]');
    const item2 = page.getByTestId('checklist-item-chk-kimlik').locator('input[type="checkbox"]');
    await item1.check();
    await item2.check();
    await expect(item1).toBeChecked();
    await expect(item2).toBeChecked();
    await expect(page.getByTestId('tools-checklist-panel')).toContainText('2 / 9 tamamlandı');

    // Wait for IndexedDB write of the second toggle to commit before reloading
    await expect(async () => {
      const dbBeforeReload = await readQuestmarkDb(page);
      const kvBefore = dbBeforeReload.kv.find((row) => row.key === 'yksExamChecklist');
      expect(kvBefore?.value).toEqual({
        'chk-giris-belgesi': true,
        'chk-kimlik': true,
      });
    }).toPass();

    // Reload page and assert checked state persisted in `db.kv`
    await page.reload();
    await expect(page.getByTestId('tools-checklist-panel')).toBeVisible();
    await expect(
      page.getByTestId('checklist-item-chk-giris-belgesi').locator('input[type="checkbox"]'),
    ).toBeChecked();
    await expect(
      page.getByTestId('checklist-item-chk-kimlik').locator('input[type="checkbox"]'),
    ).toBeChecked();

    const dbAfterReload = await readQuestmarkDb(page);
    const kvEntry = dbAfterReload.kv.find((row) => row.key === 'yksExamChecklist');
    expect(kvEntry).toBeDefined();
    expect(kvEntry?.value).toEqual({
      'chk-giris-belgesi': true,
      'chk-kimlik': true,
    });

    errors.assertClean('V3-2 YKS Student Tools');
  });

  test('V3-3: In-App Beta Community (#/community) — mocked API feed & PDF card, composer submit + prepend + deleteToken + Like + Comment + creator-only Sil delete + graceful offline state (0 console.error)', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    const api = await installCommunityApiMock(page);
    await completeOnboardingWithSeed(page);

    // Navigate to #/community
    await page.getByTestId('rail-tool-community-beta').click();
    await expect(page).toHaveURL(/#\/community/);
    await expect(page.getByTestId('community-screen')).toBeVisible();

    // Verify BETA badge & seeded feed + PDF attachment card
    await expect(page.getByText('Topluluk & Not Havuzu · BETA')).toBeVisible();
    const cards = page.getByTestId('community-post-card');
    await expect(cards).toHaveCount(2);
    await expect(page.getByTestId('community-pdf-card')).toBeVisible();
    await expect(page.getByTestId('community-pdf-card')).toContainText('TYT-Optik-Altin-Ozet.pdf');
    await expect(page.getByTestId('community-pdf-card')).toContainText('PDF Aç / İndir');

    // Initially none of the seeded posts belong to this device -> 0 "Sil" buttons
    await expect(page.getByTestId('community-delete-btn')).toHaveCount(0);

    // Open Composer & submit a new post
    await page.getByTestId('community-new-post-btn').click();
    const composer = page.getByTestId('community-composer');
    await expect(composer).toBeVisible();

    await composer.getByRole('button', { name: 'Soru Paylaşımı' }).click();
    await composer.getByRole('button', { name: 'TYT', exact: true }).click();
    await composer.getByLabel('Takma Ad (İsteğe bağlı)').fill('Zeynep YKS');
    await composer.locator('#qm-comm-title-input').fill('TYT Paragraf Turlama Deneyimim');
    await composer
      .locator('#qm-comm-body-input')
      .fill('İlk 40 soruda takıldığım paragrafları işaretleyip geçince 12 dakika kazandım.');

    await page.getByTestId('community-submit-post').click();
    await expect(composer).toBeHidden();

    // Verify prepend (3 posts, newest on top) + deleteToken persisted + creator-only "Sil" button
    await expect(cards).toHaveCount(3);
    const createdCard = cards.first();
    await expect(createdCard).toContainText('TYT Paragraf Turlama Deneyimim');
    await expect(createdCard).toContainText('Zeynep YKS');
    await expect(page.getByTestId('community-delete-btn')).toHaveCount(1);
    await expect(createdCard.getByTestId('community-delete-btn')).toBeVisible();

    const storedTokens = await page.evaluate(() => {
      const raw = localStorage.getItem('qm_community_delete_tokens');
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    });
    const createdPostId = Object.keys(storedTokens)[0];
    expect(createdPostId).toBeTruthy();
    expect(storedTokens[createdPostId]).toMatch(/^tok-mock-/);

    // Test Like on the created post (0 -> 1)
    const likeBtn = createdCard.getByTestId('community-like-btn');
    await expect(likeBtn).toContainText('0');
    await likeBtn.click();
    await expect(likeBtn).toContainText('1');

    // Test Comment drawer + submitting a comment
    await createdCard.getByTestId('community-comments-toggle').click();
    const commentsPanel = createdCard.getByTestId('community-comments-panel');
    await expect(commentsPanel).toBeVisible();
    await commentsPanel.getByLabel('Yorum yaz').fill('Harika taktik, yarınki denemede uygulayacağım!');
    await commentsPanel.getByRole('button', { name: 'Gönder' }).click();
    await expect(commentsPanel).toContainText('Harika taktik, yarınki denemede uygulayacağım!');
    await expect(createdCard.getByTestId('community-comments-toggle')).toContainText('(1)');

    // Test creator-only "Sil" button -> confirm dialog -> removes post & sends X-Delete-Token
    await createdCard.getByTestId('community-delete-btn').click();
    await expect(page.getByRole('dialog')).toContainText('Paylaşımı Sil');
    await page.getByRole('dialog').getByRole('button', { name: 'Kalıcı Olarak Sil' }).click();

    await expect(cards).toHaveCount(2);
    await expect(page.getByText('TYT Paragraf Turlama Deneyimim')).toBeHidden();
    expect(api.recordedDeletes).toHaveLength(1);
    expect(api.recordedDeletes[0].id).toBe(createdPostId);
    expect(api.recordedDeletes[0].token).toBe(storedTokens[createdPostId]);

    const tokensAfterDelete = await page.evaluate(() => {
      const raw = localStorage.getItem('qm_community_delete_tokens');
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    });
    expect(tokensAfterDelete[createdPostId]).toBeUndefined();

    // Test graceful offline state with ZERO console.error
    // Simulate offline fetch rejection in the browser runtime (so Chromium's internal network
    // console logger does not emit synthetic net::ERR_FAILED while testing app offline handling)
    await page.unroute('**/api/posts**', api.handler);
    await page.evaluate(() => {
      const origFetch = window.fetch.bind(window);
      (window as unknown as { __origFetch?: typeof window.fetch }).__origFetch = origFetch;
      window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (urlStr.includes('/api/posts')) {
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return origFetch(input, init);
      };
    });

    // Navigate away and back so initial feed fetch runs offline against empty posts state
    await page.goto('/#/review');
    await expect(page.getByTestId('preset-due')).toBeVisible();
    await page.goto('/#/community');

    await expect(page.getByTestId('community-offline-state')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('community-offline-state')).toContainText(
      'Topluluk akışına şu an ulaşılamıyor',
    );
    await expect(
      page.getByTestId('community-offline-state').getByRole('button', { name: 'Tekrar Dene' }),
    ).toBeVisible();

    // Restore fetch & re-attach mock -> clicking "Tekrar Dene" recovers cleanly
    await page.evaluate(() => {
      const orig = (window as unknown as { __origFetch?: typeof window.fetch }).__origFetch;
      if (orig) window.fetch = orig;
    });
    await page.route('**/api/posts**', api.handler);
    await page.getByTestId('community-offline-state').getByRole('button', { name: 'Tekrar Dene' }).click();
    await expect(cards).toHaveCount(2);

    errors.assertClean('V3-3 In-App Beta Community');
  });

  test('V3-4: Liquid Glass Visual Audit — #/play, #/play?mode=instants, #/tools, #/community & #/review at Pixel-7 & Desktop × Light & Dark', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { fs } = await loadNode();
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

    for (const vp of V3_VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.hasTouch,
        isMobile: vp.isMobile,
      });
      const page = await context.newPage();
      const errors = attachErrorGuard(page);
      await installCommunityApiMock(page);

      try {
        await completeOnboardingWithSeed(page);
        await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 8_000 }).catch(() => {});

        for (const theme of ['light', 'dark'] as const) {
          await setThemeViaSettings(page, theme);
          const prefix = `${SCREENSHOTS_DIR}/v3-${vp.id}-${theme}`;

          // 1. #/play — Liquid Glass Arcade Hub
          await page.goto('/#/play');
          await expect(page.getByTestId('mode-card-instants')).toBeVisible();
          await page.waitForTimeout(180);
          await assertV3LiquidGlassHealth(page, vp, `${theme} play-hub`);
          await page.screenshot({ path: `${prefix}-play.png`, fullPage: false });

          // 2. #/play?mode=instants — Liquid Glass Instants Story Card Viewer
          await page.getByTestId('start-instants-btn').click();
          await expect(page.getByTestId('instants-active-card')).toBeVisible();
          const pauseBtn = page.getByTestId('instants-pause-btn');
          if (await pauseBtn.isVisible()) {
            await pauseBtn.click();
          }
          await page.getByTestId('instants-reveal-btn').click();
          await expect(page.getByTestId('instants-answer-panel')).toBeVisible();
          await page.waitForTimeout(180);
          await assertV3LiquidGlassHealth(page, vp, `${theme} instants`);
          await page.screenshot({ path: `${prefix}-instants.png`, fullPage: false });

          // 3. #/tools — Liquid Glass YKS Student Tools (Focus Timer)
          await page.goto('/#/tools');
          await expect(page.getByTestId('tools-timer-panel')).toBeVisible();
          await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 6_000 }).catch(() => {});
          await page.waitForTimeout(180);
          await assertV3LiquidGlassHealth(page, vp, `${theme} tools-timer`);
          await page.screenshot({ path: `${prefix}-tools.png`, fullPage: false });

          // 4. #/community — In-App Beta Community with mocked Turkish posts & PDF card
          await page.goto('/#/community');
          await expect(page.getByTestId('community-post-card').first()).toBeVisible();
          await expect(page.getByTestId('community-pdf-card')).toBeVisible();
          await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 6_000 }).catch(() => {});
          await page.waitForTimeout(180);
          await assertV3LiquidGlassHealth(page, vp, `${theme} community`);
          await page.screenshot({ path: `${prefix}-community.png`, fullPage: false });

          // 5. #/review — Review Setup with Liquid Glass shell chrome
          await page.goto('/#/review');
          await expect(page.getByTestId('preset-due')).toBeVisible();
          await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 6_000 }).catch(() => {});
          await page.waitForTimeout(180);
          await assertV3LiquidGlassHealth(page, vp, `${theme} review`);
          await page.screenshot({ path: `${prefix}-review.png`, fullPage: false });

          // 6. #/tools?tab=calculator — Verify Calculator net inputs unclipped & layout healthy
          await page.goto('/#/tools?tab=calculator');
          await expect(page.getByTestId('tools-calculator-panel')).toBeVisible();
          await page.getByTestId('fill-from-deneme-btn').click();
          await expect(page.getByTestId('yerlestirme-puan-value')).toBeVisible();
          await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 6_000 }).catch(() => {});
          await page.waitForTimeout(180);
          await assertV3LiquidGlassHealth(page, vp, `${theme} tools-calculator`);
          const netInputClipping = await page.evaluate(() => {
            const inputs = Array.from(
              document.querySelectorAll<HTMLInputElement>('[data-testid^="net-input-"]'),
            );
            return inputs
              .map((el) => {
                const rect = el.getBoundingClientRect();
                return {
                  id: el.dataset.testid ?? el.id,
                  width: Math.round(rect.width),
                  scrollWidth: el.scrollWidth,
                  clientWidth: el.clientWidth,
                };
              })
              .filter((r) => r.width < 100 || r.scrollWidth > r.clientWidth + 2);
          });
          expect(
            netInputClipping,
            `[${vp.id} ${theme} tools-calculator] Clipped or collapsed net inputs`,
          ).toEqual([]);
          await page.screenshot({ path: `${prefix}-tools-calc.png`, fullPage: false });
        }

        errors.assertClean(`V3-4 Liquid Glass Visual Audit (${vp.id})`);
      } finally {
        await context.close();
      }
    }
  });
});
