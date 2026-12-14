import { expect, test, type Page } from '@playwright/test';
import {
  attachErrorGuard,
  completeOnboardingWithSeed,
  FIXTURES_DIR,
  loadNode,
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

const VIEWPORTS: ViewportSpec[] = [
  { id: 'pixel7', width: 412, height: 915, hasTouch: true, isMobile: true },
  { id: 'desktop', width: 1440, height: 900, hasTouch: false, isMobile: false },
];

const THEMES: Array<'light' | 'dark'> = ['light', 'dark'];

async function assertLayoutHealth(page: Page, vp: ViewportSpec, screenLabel: string, fullscreen = false) {
  const metrics = await page.evaluate(
    ({ isMobile, isFullscreen }) => {
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const bodyOverflow = document.body.scrollWidth - window.innerWidth;
      let navIssue: string | null = null;

      if (!isFullscreen) {
        if (isMobile) {
          const nav = document.querySelector('.qm-bottom-nav');
          const fab = document.querySelector('.qm-nav-fab');
          if (!nav) navIssue = 'missing .qm-bottom-nav';
          else {
            const nr = nav.getBoundingClientRect();
            if (nr.right > window.innerWidth + 1 || nr.left < -1) {
              navIssue = `bottom nav horizontal bounds invalid: ${nr.left}..${nr.right}`;
            }
          }
          if (!fab) navIssue = navIssue ?? 'missing .qm-nav-fab';
        } else {
          const rail = document.querySelector('.qm-rail');
          const pageEl = document.querySelector('.qm-page');
          if (!rail) navIssue = 'missing .qm-rail on desktop';
          else if (pageEl) {
            const rr = rail.getBoundingClientRect();
            const pr = pageEl.getBoundingClientRect();
            if (pr.left < rr.right - 2) {
              navIssue = `desktop rail (${rr.right}) overlaps .qm-page (${pr.left})`;
            }
          }
        }
      }
      return { docOverflow, bodyOverflow, navIssue };
    },
    { isMobile: vp.isMobile, isFullscreen: fullscreen },
  );

  expect(
    metrics.docOverflow,
    `[${vp.id} ${screenLabel}] Horizontal overflow on <html>: +${metrics.docOverflow}px`,
  ).toBeLessThanOrEqual(2);
  expect(
    metrics.bodyOverflow,
    `[${vp.id} ${screenLabel}] Horizontal overflow on <body>: +${metrics.bodyOverflow}px`,
  ).toBeLessThanOrEqual(2);
  expect(metrics.navIssue, `[${vp.id} ${screenLabel}] Navigation issue`).toBeNull();
}

test.describe('Flow 10: Visual Screenshot Audit (Pixel-7 & Desktop × Light & Dark)', () => {
  test.setTimeout(240_000);

  for (const vp of VIEWPORTS) {
    test(`Capture & audit all main screens on ${vp.id} (${vp.width}×${vp.height}) in Light & Dark themes`, async ({
      browser,
    }) => {
      const { fs } = await loadNode();
      fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.hasTouch,
        isMobile: vp.isMobile,
      });
      const page = await context.newPage();
      const errors = attachErrorGuard(page);

      try {
        await completeOnboardingWithSeed(page);
        // Wait for initial seed toast to disappear so screenshots are clean and unobstructed
        await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 10_000 }).catch(() => {});

        for (const theme of THEMES) {
          await setThemeViaSettings(page, theme);
          const prefix = `${SCREENSHOTS_DIR}/${vp.id}-${theme}`;

          // 1. Settings
          await page.goto('/#/account/settings');
          await expect(page.getByTestId('settings-home')).toBeVisible();
          await page.waitForTimeout(150);
          await assertLayoutHealth(page, vp, `${theme} settings`);
          await page.screenshot({ path: `${prefix}-08-settings.png`, fullPage: false });

          // 2. Review Setup
          await page.goto('/#/review');
          await expect(page.getByTestId('preset-due')).toBeVisible();
          await page.waitForTimeout(150);
          await assertLayoutHealth(page, vp, `${theme} review-setup`);
          await page.screenshot({ path: `${prefix}-01-review-setup.png`, fullPage: false });

          // 3. Review Active Card (Fullscreen)
          await page.getByTestId('preset-due').click();
          await expect(page.getByTestId('active-swipe-card')).toBeVisible();
          await page.waitForTimeout(250);
          await assertLayoutHealth(page, vp, `${theme} review-card`, true);
          await page.screenshot({ path: `${prefix}-02-review-card.png`, fullPage: false });

          // 4. Quick Capture (Focus mode)
          await page.goto('/#/capture');
          await expect(page.getByTestId('capture-gallery-input')).toBeAttached();
          await page.waitForTimeout(150);
          await assertLayoutHealth(page, vp, `${theme} capture`, true);
          await page.screenshot({ path: `${prefix}-03-capture.png`, fullPage: false });

          // 5. Document Scanner (Focus mode: load skewed fixture once in light, or view active scan doc)
          await page.goto('/#/scan');
          await expect(page.getByTestId('scanner-gallery-input')).toBeAttached();
          if (theme === 'light') {
            await page
              .getByTestId('scanner-gallery-input')
              .setInputFiles(`${FIXTURES_DIR}/skewed-exam-page.png`);
            await expect(page.getByTestId('corner-editor')).toBeVisible({ timeout: 25_000 });
          } else {
            // Re-open the recent scan doc or upload if needed so dark screenshot shows active scanner UI
            const recentBtn = page.locator('.qm-recent-scan-main').first();
            if (await recentBtn.isVisible()) {
              await recentBtn.click();
              await page.waitForTimeout(250);
            }
          }
          await page.waitForTimeout(150);
          await assertLayoutHealth(page, vp, `${theme} scanner`, true);
          await page.screenshot({ path: `${prefix}-04-scanner.png`, fullPage: false });

          // 6. Vault (Questions Grid)
          await page.goto('/#/vault');
          await expect(page.locator('.qm-qcard').first()).toBeVisible();
          await page.waitForTimeout(150);
          await assertLayoutHealth(page, vp, `${theme} vault`);
          await page.screenshot({ path: `${prefix}-05-vault.png`, fullPage: false });

          // 7. Vault Analytics
          await page.goto('/#/vault/analytics');
          await expect(page.getByRole('heading', { name: 'Analitik', exact: true })).toBeVisible();
          await page.waitForTimeout(200);
          await assertLayoutHealth(page, vp, `${theme} analytics`);
          await page.screenshot({ path: `${prefix}-06-analytics.png`, fullPage: false });

          // 8. Book Studio
          await page.goto('/#/books');
          await expect(page.getByRole('heading', { name: 'Kitaplar', exact: true })).toBeVisible();
          await page.waitForTimeout(150);
          await assertLayoutHealth(page, vp, `${theme} books`);
          await page.screenshot({ path: `${prefix}-07-books.png`, fullPage: false });
        }

        errors.assertClean(`Flow 10 (${vp.id})`);
      } finally {
        await context.close();
      }
    });
  }
});
