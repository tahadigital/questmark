import { expect, test } from '@playwright/test';
import { attachErrorGuard, completeOnboardingWithSeed, skipOnboardingEmpty } from './helpers/app';

test.describe('Questmark v5 "Odak" Redesign E2E Suite', () => {
  test('V5-1: Launch splash appears on fresh load and disappears cleanly without blocking UI', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    // Splash may already be transitioning or visible right after mount; wait for it to disappear cleanly
    const splash = page.getByTestId('launch-splash');
    await expect(splash).toBeHidden({ timeout: 3_000 });

    // Onboarding modal is immediately interactive after splash clears
    await expect(page.getByTestId('onboarding-year-2027')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Atla' }).click();
    await expect(page.getByTestId('onboarding-year-2027')).toBeHidden();

    errors.assertClean('V5-1 Launch Splash');
  });

  test('V5-2: Shell navigation (Tekrar, Kasa, +, Araçlar, Hesap) & 3-choice Add sheet on Desktop and Mobile', async ({
    browser,
  }) => {
    // Desktop rail
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errors = attachErrorGuard(page);
      try {
        await skipOnboardingEmpty(page);

        const rail = page.locator('.qm-rail');
        await expect(rail).toBeVisible();
        await expect(rail.getByTestId('nav-review')).toContainText('Tekrar');
        await expect(rail.getByTestId('nav-vault')).toContainText('Kasa');
        await expect(rail.getByTestId('nav-add')).toContainText('Ekle');
        await expect(rail.getByTestId('nav-hub')).toContainText('Araçlar');
        await expect(rail.getByTestId('nav-account')).toContainText('Hesap');

        // Exactly 4 section nav links in rail (tool list removed)
        await expect(rail.locator('.qm-rail-link')).toHaveCount(4);

        // Open [+] Add sheet -> exactly 3 choices: Fotoğraf, Tara, PDF
        await rail.getByTestId('nav-add').click();
        const choices = page.getByTestId('add-sheet-choices');
        await expect(choices).toBeVisible();
        await expect(choices.locator('button')).toHaveCount(3);
        await expect(page.getByTestId('add-choice-photo')).toContainText('Fotoğraf');
        await expect(page.getByTestId('add-choice-scan')).toContainText('Tara');
        await expect(page.getByTestId('add-choice-pdf')).toContainText('PDF');

        // Clicking Fotoğraf routes to #/capture
        await page.getByTestId('add-choice-photo').click();
        await expect(page).toHaveURL(/#\/capture/);

        // Return to #/review then navigate to Hub via Araçlar
        await page.goto('/#/review');
        await rail.getByTestId('nav-hub').click();
        await expect(page).toHaveURL(/#\/hub/);
        await expect(page.getByTestId('hub-screen')).toBeVisible();
        await expect(page.getByTestId('hub-tile-curriculum')).toBeVisible();
        await expect(page.getByTestId('hub-tile-planner')).toBeVisible();
        await expect(page.getByTestId('hub-tile-play-arcade')).toBeVisible();

        errors.assertClean('V5-2 Desktop Nav');
      } finally {
        await ctx.close();
      }
    }

    // Mobile bottom nav (Pixel 7)
    {
      const ctx = await browser.newContext({
        viewport: { width: 412, height: 915 },
        isMobile: true,
        hasTouch: true,
      });
      const page = await ctx.newPage();
      const errors = attachErrorGuard(page);
      try {
        await skipOnboardingEmpty(page);

        const bottomNav = page.locator('.qm-bottom-nav');
        await expect(bottomNav).toBeVisible();
        await expect(bottomNav.getByTestId('mobile-nav-review')).toContainText('Tekrar');
        await expect(bottomNav.getByTestId('mobile-nav-vault')).toContainText('Kasa');
        await expect(bottomNav.getByTestId('mobile-nav-add')).toBeVisible();
        await expect(bottomNav.getByTestId('mobile-nav-hub')).toContainText('Araçlar');
        await expect(bottomNav.getByTestId('mobile-nav-account')).toContainText('Hesap');

        // Quick pills removed from mobile top bar
        await expect(page.getByTestId('mobile-pill-play')).toHaveCount(0);
        await expect(page.getByTestId('mobile-pill-tools')).toHaveCount(0);
        await expect(page.getByTestId('mobile-pill-community')).toHaveCount(0);

        // Open [+] sheet via mobile FAB
        await bottomNav.getByTestId('mobile-nav-add').click();
        await expect(page.getByTestId('add-sheet-choices').locator('button')).toHaveCount(3);
        await page.getByTestId('add-choice-pdf').click();
        await expect(page).toHaveURL(/#\/scan\?mode=pdf/);

        errors.assertClean('V5-2 Mobile Nav');
      } finally {
        await ctx.close();
      }
    }
  });

  test('V5-3: /account → Aktivite, Kişiselleştir, Ayarlar navigation & /settings redirect', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Navigate via Hesap nav button
    await page.getByTestId('nav-account').click();
    await expect(page).toHaveURL(/#\/account$/);
    await expect(page.getByTestId('account-screen')).toBeVisible();
    await expect(page.getByTestId('account-profile-name')).toBeVisible();
    await expect(page.getByTestId('account-stat-questions')).toContainText('20');

    // 1. Account -> Aktivite
    await page.getByTestId('account-tile-activity').click();
    await expect(page).toHaveURL(/#\/account\/activity/);
    await expect(page.getByTestId('activity-screen')).toBeVisible();
    await expect(page.getByTestId('activity-metric-questions')).toBeVisible();
    await expect(page.getByTestId('activity-metric-reviews')).toBeVisible();
    await expect(page.getByTestId('activity-bar-chart')).toBeVisible();
    await expect(page.getByTestId('activity-heatmap')).toBeVisible();
    // Period switch Hafta / Ay / Tümü
    await page.getByTestId('activity-period-switch').getByRole('radio', { name: 'Tümü' }).click();
    await expect(page.getByTestId('activity-metric-questions')).toContainText('20');

    // 2. Account -> Kişiselleştir
    await page.goto('/#/account');
    await page.getByTestId('account-tile-personalize').click();
    await expect(page).toHaveURL(/#\/account\/personalize/);
    await expect(page.getByTestId('personalize-screen')).toBeVisible();
    await page.getByTestId('accent-swatch-indigo').click();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'indigo');
    await page.getByTestId('personalize-motion').getByRole('radio', { name: 'Az' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    await page.getByTestId('personalize-name-input').fill('Taha');
    await page.goto('/#/account');
    await expect(page.getByTestId('account-profile-name')).toHaveText('Taha');

    // 3. Account -> Ayarlar -> sub-sections
    await page.getByTestId('account-tile-settings').click();
    await expect(page).toHaveURL(/#\/account\/settings$/);
    await expect(page.getByTestId('settings-home')).toBeVisible();
    await expect(page.getByTestId('settings-tile-general')).toBeVisible();
    await expect(page.getByTestId('settings-tile-study')).toBeVisible();
    await expect(page.getByTestId('settings-tile-ai')).toBeVisible();
    await expect(page.getByTestId('settings-tile-backup')).toBeVisible();
    await expect(page.getByTestId('settings-tile-about')).toBeVisible();

    await page.getByTestId('settings-tile-general').click();
    await expect(page).toHaveURL(/#\/account\/settings\/general/);
    await expect(page.getByTestId('settings-curriculum-card')).toBeVisible();

    // 4. Legacy /#/settings redirects to /#/account/settings
    await page.goto('/#/settings');
    await expect(page).toHaveURL(/#\/account\/settings/);
    await expect(page.getByTestId('settings-home')).toBeVisible();

    errors.assertClean('V5-3 Account Navigation');
  });

  test('V5-4: Focus mode hides shell nav on /review/session and /capture', async ({ page }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Non-focus route (/review) shows rail
    await expect(page.locator('.qm-rail')).toHaveCount(1);

    // Enter /review/session -> rail, bottom nav, mobile topbar all hidden
    await page.getByTestId('preset-due').click();
    await expect(page.getByTestId('review-session')).toBeVisible();
    await expect(page.locator('.qm-rail')).toHaveCount(0);
    await expect(page.locator('.qm-bottom-nav')).toHaveCount(0);
    await expect(page.locator('.qm-mobile-topbar')).toHaveCount(0);

    // Navigate to /capture -> focus mode hides all nav chrome
    await page.goto('/#/capture');
    await expect(page.locator('.qm-rail')).toHaveCount(0);
    await expect(page.locator('.qm-bottom-nav')).toHaveCount(0);
    await expect(page.locator('.qm-mobile-topbar')).toHaveCount(0);

    // Navigate back to /vault -> nav chrome restored
    await page.goto('/#/vault');
    await expect(page.locator('.qm-rail')).toHaveCount(1);

    errors.assertClean('V5-4 Focus Mode');
  });

  test('V5-5: Page section color differs between /review and /vault and avoids pure white', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await skipOnboardingEmpty(page);

    const readBg = async () =>
      page.evaluate(() => {
        const html = document.documentElement;
        const shell = document.querySelector('.qm-shell') as HTMLElement | null;
        return {
          htmlSection: html.getAttribute('data-section'),
          shellSection: shell?.getAttribute('data-section') ?? null,
          shellBg: shell ? getComputedStyle(shell).backgroundColor : null,
          bodyBg: getComputedStyle(document.body).backgroundColor,
        };
      });

    await page.goto('/#/review');
    await expect(page.locator('html')).toHaveAttribute('data-section', 'review');
    let reviewBg = '';
    await expect
      .poll(async () => {
        const res = await readBg();
        reviewBg = res.shellBg ?? '';
        return { section: res.shellSection, bg: reviewBg };
      })
      .toEqual({ section: 'review', bg: expect.stringMatching(/^rgb\(/) });

    await page.goto('/#/vault');
    await expect(page.locator('html')).toHaveAttribute('data-section', 'vault');
    // Wait for background-color CSS transition to move away from review section color
    let vaultBg = '';
    await expect
      .poll(async () => {
        const res = await readBg();
        vaultBg = res.shellBg ?? '';
        return vaultBg !== reviewBg && res.shellSection === 'vault';
      })
      .toBe(true);

    expect(reviewBg).not.toBe('rgb(255, 255, 255)');
    expect(vaultBg).not.toBe('rgb(255, 255, 255)');

    errors.assertClean('V5-5 Section Colors');
  });
});
