import { expect, test } from '@playwright/test';
import {
  attachErrorGuard,
  completeOnboardingWithSeed,
  dragSwipeCard,
  readQuestmarkDb,
} from './helpers/app';

test.describe('Flow 3 & 4: Tekrar Stüdyosu (Swipe + Socratic AI + Undo + Scratchpad) & Kör Nokta', () => {
  test('Flow 3A: Desktop Bugünün Tekrarı — swipe drag right, Socratic offline hints + error log, bookmark, skip, undo, scratchpad', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Launch "Bugünün Tekrarı"
    await page.getByTestId('preset-due').click();
    await expect(page.getByTestId('review-session')).toBeVisible();

    // Fullscreen check: shell rail/bottom-nav hidden
    await expect(page.locator('.qm-rail')).toHaveCount(0);
    await expect(page.locator('.qm-bottom-nav')).toHaveCount(0);

    // Progress bar & initial counter
    const progressText = page.getByTestId('session-progress-text');
    await expect(progressText).toContainText('0/');
    await expect(page.getByTestId('active-swipe-card')).toBeVisible();

    // Smoke-test Scratchpad via D key + stroke + close
    await page.keyboard.press('d');
    const scratchpad = page.getByTestId('scratchpad');
    await expect(scratchpad).toBeVisible();
    const canvas = scratchpad.locator('canvas');
    const cbox = await canvas.boundingBox();
    expect(cbox).not.toBeNull();
    if (cbox) {
      await page.mouse.move(cbox.x + 30, cbox.y + 30);
      await page.mouse.down();
      await page.mouse.move(cbox.x + 120, cbox.y + 80, { steps: 6 });
      await page.mouse.up();
    }
    await page.keyboard.press('d');
    await expect(scratchpad).toBeHidden();

    // Drag card right >= 40% width -> Stage 2 reveals solution/notes -> click "Tam Kavradım"
    await dragSwipeCard(page, 'right', 'mouse');
    await expect(page.getByTestId('stage2-panel')).toBeVisible();
    await expect(page.getByText('ÇÖZÜM / NOT')).toBeVisible();
    await page.getByTestId('u-btn-tam').click();

    // Progress advances to 1/N
    await expect(progressText).toContainText('1/');
    await expect(page.getByTestId('active-swipe-card')).toBeVisible();

    // Next card: press ArrowLeft -> SocraticPanel opens with offline micro-hint
    const dbBeforeLeft = await readQuestmarkDb(page);
    const errCountBefore = dbBeforeLeft.errorLog.length;

    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('socratic-panel')).toBeVisible();
    await expect(page.getByText('Çevrimdışı rehber')).toBeVisible();
    await expect(page.getByTestId('socratic-micro-hint')).toBeVisible();

    // Verify finalAnswer is NOT shown yet in hint1
    await expect(page.getByTestId('socratic-final-answer')).toHaveCount(0);

    // Step deeper: "Biraz daha ipucu" (strategy) -> finalAnswer still hidden
    await page.getByRole('button', { name: 'Biraz daha ipucu' }).click();
    await expect(page.getByTestId('socratic-strategy')).toBeVisible();
    await expect(page.getByTestId('socratic-final-answer')).toHaveCount(0);

    // Step deeper: "Adım adım göster" -> step 0 visible, finalAnswer still hidden
    await page.getByRole('button', { name: 'Adım adım göster' }).click();
    await expect(page.getByTestId('socratic-step-0')).toBeVisible();
    await expect(page.getByTestId('socratic-final-answer')).toHaveCount(0);

    // Reveal solution & reflect ("Neden takıldım?")
    await page.getByRole('button', { name: /Çözümü \/ cevabı göster/i }).click();
    await expect(page.getByTestId('socratic-reflect')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Neden takıldım?' })).toBeVisible();

    // Pick "İşlem Hatası" and write a reflection note
    await page.locator('.qm-soc-error-btn', { hasText: 'İşlem Hatası' }).click();
    await page.getByLabel('Tek satırlık not (isteğe bağlı)').fill('İşaret hatası yaptım');
    await page.getByRole('button', { name: 'Kaydet ve Devam Et' }).click();

    // Stage 2 opens showing AI / Takılma Notu; pick understanding
    await expect(page.getByTestId('stage2-panel')).toBeVisible();
    await expect(page.getByTestId('stage2-panel')).toContainText('İşlem Hatası');
    await expect(page.getByTestId('stage2-panel')).toContainText('İşaret hatası yaptım');
    await page.getByTestId('u-btn-kismen').click();
    await expect(progressText).toContainText('2/');

    // Verify errorLog & question aiNote persisted in IndexedDB
    const dbAfterLeft = await readQuestmarkDb(page);
    expect(dbAfterLeft.errorLog.length).toBe(errCountBefore + 1);
    const savedErr = dbAfterLeft.errorLog.find(
      (e) => e.errorType === 'islem' && e.note === 'İşaret hatası yaptım',
    );
    expect(savedErr).toBeDefined();
    const updatedQ = dbAfterLeft.questions.find((q) => q.id === savedErr?.questionId);
    expect(updatedQ?.aiNote).toContain('İşlem Hatası');
    expect(updatedQ?.aiNote).toContain('İşaret hatası yaptım');

    // Test Up (ArrowUp) bookmark + undo toast + U undo
    await expect(page.getByTestId('active-swipe-card')).toBeVisible();
    const posBeforeUp = await progressText.textContent();
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.qm-toast').last()).toContainText(/Kitap seçkisine eklendi|Kitap seçkisinden çıkarıldı/i);
    await expect(page.locator('.qm-toast').last().getByRole('button', { name: 'Geri al' })).toBeVisible();

    // Undo via U key
    await page.keyboard.press('u');
    await expect(page.locator('.qm-toast').last()).toContainText('Son işlem geri alındı');
    await expect(progressText).toHaveText(posBeforeUp ?? '');

    // Test Down (ArrowDown) skip + U undo
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.qm-toast').last()).toContainText(/pas geçildi/i);
    await page.keyboard.press('u');
    await expect(page.locator('.qm-toast').last()).toContainText('Son işlem geri alındı');
    await expect(progressText).toHaveText(posBeforeUp ?? '');

    errors.assertClean('Flow 3A');
  });

  test('Flow 3B: Pixel-7 touch viewport swipe drag right opens Stage 2', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 412, height: 915 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const errors = attachErrorGuard(page);

    try {
      await completeOnboardingWithSeed(page);
      await page.getByTestId('preset-due').click();
      await expect(page.getByTestId('active-swipe-card')).toBeVisible();

      await dragSwipeCard(page, 'right', 'touch');
      await expect(page.getByTestId('stage2-panel')).toBeVisible();
      await page.getByTestId('u-btn-tam').click();
      await expect(page.getByTestId('session-progress-text')).toContainText('1/');

      errors.assertClean('Flow 3B Touch');
    } finally {
      await context.close();
    }
  });

  test('Flow 4: Kör Nokta — backdated tam cards populate deck, badge hidden in Stage 1 & revealed in Stage 2, failing triggers "Kör nokta yakalandı"', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Open Desteler sheet -> Seed has 4 backdated 'tam' cards eligible for Kör Nokta Kontrolü
    await page.getByTestId('open-decks-tile').click();
    const bsPreset = page.getByTestId('preset-blindspot');
    await expect(bsPreset).toBeVisible();
    await expect(bsPreset).toBeEnabled();
    await expect(bsPreset).toContainText('4');

    // Launch Kör Nokta Kontrolü deck
    await bsPreset.click();
    await expect(page.getByTestId('review-session')).toBeVisible();
    await expect(page.getByTestId('active-swipe-card')).toBeVisible();

    // CRITICAL (§5.7): Kör Nokta badge/label MUST NOT reveal in Stage 1!
    await expect(page.getByTestId('blindspot-stage2-badge')).toHaveCount(0);
    await expect(page.getByTestId('review-session')).not.toContainText(/Kör\s*Nokta/i);

    // Fail the Kör Nokta card via ArrowLeft -> Socratic -> reveal -> Stage 2 -> Ezber/Kısmen
    const dbBefore = await readQuestmarkDb(page);
    const totalCatchesBefore = dbBefore.questions.reduce(
      (sum, q) => sum + (q.mastery?.blindSpotCatches ?? 0),
      0,
    );

    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('socratic-panel')).toBeVisible();
    await page.getByRole('button', { name: 'Adım adım göster' }).click();
    await page.getByRole('button', { name: /Çözümü \/ cevabı göster/i }).click();
    await page.getByRole('button', { name: 'Etiketsiz Geç' }).click();

    // Stage 2: Kör Nokta badge MUST now be revealed!
    await expect(page.getByTestId('stage2-panel')).toBeVisible();
    await expect(page.getByTestId('blindspot-stage2-badge')).toBeVisible();
    await expect(page.getByTestId('blindspot-stage2-badge')).toContainText('Kör Nokta Kontrolü');

    // Commit failing understanding ("Ezber / Net Değil") -> triggers "Kör nokta yakalandı"
    await page.getByTestId('u-btn-ezber').click();
    await expect(page.locator('.qm-toast').last()).toContainText('Kör nokta yakalandı');

    // Confirm blindSpotCatches incremented in IndexedDB
    const dbAfter = await readQuestmarkDb(page);
    const totalCatchesAfter = dbAfter.questions.reduce(
      (sum, q) => sum + (q.mastery?.blindSpotCatches ?? 0),
      0,
    );
    expect(totalCatchesAfter).toBe(totalCatchesBefore + 1);

    errors.assertClean('Flow 4');
  });
});
