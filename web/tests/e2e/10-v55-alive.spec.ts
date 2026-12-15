import { expect, test } from '@playwright/test';
import { attachErrorGuard, completeOnboardingWithSeed, FIXTURES_DIR } from './helpers/app';

test.describe('Questmark v5.5 "Canlı & Dokunsal" E2E Suite', () => {
  test('V55-1: Review Home shows daily-quests-card, home-xp-pill, and QuestMascot', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    await expect(page.getByTestId('home-xp-pill')).toBeVisible();
    await expect(page.getByTestId('home-xp-pill')).toContainText(/XP|Sv\./);
    await expect(page.getByTestId('quest-mascot').first()).toBeVisible();

    const questsCard = page.getByTestId('daily-quests-card');
    await expect(questsCard).toBeVisible();
    await expect(page.getByTestId('daily-quest-reviews')).toContainText('5 Tekrar');
    await expect(page.getByTestId('daily-quest-capture')).toContainText('1 Soru Ekle');
    await expect(page.getByTestId('daily-quest-play')).toContainText('1 Oyun');

    errors.assertClean('V55-1 Review Home Alive');
  });

  test('V55-2: Personalize sound effects toggle & live preview + Account/Activity XP & level', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Personalize: Ses Efektleri switch + Dene preview
    await page.goto('/#/account/personalize');
    await expect(page.getByTestId('personalize-screen')).toBeVisible();

    const soundSwitch = page.getByTestId('personalize-sound-switch').getByRole('switch');
    await expect(soundSwitch).toBeVisible();
    await expect(soundSwitch).toHaveAttribute('aria-checked', 'true');

    const previewBtn = page.getByTestId('personalize-sound-preview');
    await expect(previewBtn).toBeVisible();
    await previewBtn.click();

    // Toggle off -> reload persists -> toggle back on
    await soundSwitch.click();
    await expect(soundSwitch).toHaveAttribute('aria-checked', 'false');
    await page.reload();
    await expect(page.getByTestId('personalize-sound-switch').getByRole('switch')).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await page.getByTestId('personalize-sound-switch').getByRole('switch').click();
    await expect(page.getByTestId('personalize-sound-switch').getByRole('switch')).toHaveAttribute(
      'aria-checked',
      'true',
    );

    // Account: QuestMascot + account-level-pill + account-xp-strip
    await page.goto('/#/account');
    await expect(page.getByTestId('account-screen')).toBeVisible();
    await expect(page.getByTestId('quest-mascot').first()).toBeVisible();
    await expect(page.getByTestId('account-level-pill')).toContainText(/Seviye \d+ · \d+ XP/);
    await expect(page.getByTestId('account-xp-strip')).toBeVisible();

    // Activity: XP metric card
    await page.getByTestId('account-tile-activity').click();
    await expect(page.getByTestId('activity-screen')).toBeVisible();
    await expect(page.getByTestId('activity-metric-xp')).toBeVisible();
    await expect(page.getByTestId('activity-metric-xp')).toContainText('XP');

    errors.assertClean('V55-2 Personalize Sound & Account XP');
  });

  test('V55-3: Capture completes "1 Soru Ekle" quest & claim awards XP; Review & Play award XP with zero errors', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // 1. Capture a question -> records capture XP (+15) & completes capture daily quest
    await page.goto('/#/capture');
    await page.getByTestId('capture-gallery-input').setInputFiles(`${FIXTURES_DIR}/sample-question.png`);
    await expect(page.getByTestId('capture-step-2')).toBeVisible();
    await page.getByRole('button', { name: 'Atla', exact: true }).click();
    await expect(page.getByTestId('capture-step-3')).toBeVisible();
    await page.getByTestId('capture-save-btn').click();
    await expect(page.getByTestId('capture-step-4')).toBeVisible();

    // Return to Review Home -> claim "1 Soru Ekle" (+25 XP)
    await page.goto('/#/review');
    const claimCapture = page.getByTestId('quest-claim-capture');
    await expect(claimCapture).toBeVisible({ timeout: 10_000 });
    await claimCapture.click();
    await expect(claimCapture).toBeHidden();

    // XP pill reflects at least 40 XP (15 capture + 25 quest claim)
    await expect(page.getByTestId('home-xp-pill')).toContainText(/40 XP/);

    // 2. Review Session focus mode -> solve 2 cards cleanly (triggers combo sound/XP)
    await page.getByTestId('preset-due').click();
    await expect(page.getByTestId('review-session')).toBeVisible();
    await expect(page.locator('.qm-rail')).toHaveCount(0);

    for (let i = 0; i < 2; i++) {
      await page.getByTestId('action-solved').click();
      await expect(page.getByTestId('stage2-panel')).toBeVisible();
      await page.getByTestId('u-btn-tam').click();
    }

    // 3. Play Arcade Trap Blitz focus mode -> answer & finish -> awards play_round XP
    await page.goto('/#/play');
    await page.getByTestId('mode-card-trap_blitz').click();
    await expect(page.getByTestId('trap-blitz-screen')).toBeVisible();
    await page.getByTestId('trap-btn-false').click();
    await page.waitForTimeout(260);
    await page.getByTestId('trap-finish-btn').click();
    await expect(page.getByTestId('trap-blitz-summary')).toBeVisible();

    // Dismiss daily first-activity streak modal if popped
    const streakClose = page.getByTestId('streak-upgrade-close-btn');
    if (await streakClose.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await streakClose.click();
    }

    // Back to Review Home -> "1 Oyun" quest is now claimable!
    await page.goto('/#/review');
    const claimPlay = page.getByTestId('quest-claim-play');
    await expect(claimPlay).toBeVisible({ timeout: 10_000 });
    await claimPlay.click();
    await expect(claimPlay).toBeHidden();

    errors.assertClean('V55-3 Alive Quest & XP Flow');
  });
});
