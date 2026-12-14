import { expect, test } from '@playwright/test';
import {
  attachErrorGuard,
  completeOnboardingWithSeed,
  FIXTURES_DIR,
  readQuestmarkDb,
} from './helpers/app';

test.describe('Flow 1 & 2: First-Run Onboarding + Quick Capture', () => {
  test('Flow 1: fresh context → 3-slide onboarding → "Örnek verilerle dene" → Vault shows 20 seeded cards', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);

    await completeOnboardingWithSeed(page);

    // Navigate to Vault (Kasa)
    await page.goto('/#/vault');
    await expect(page.getByRole('heading', { name: 'Kasa', exact: true })).toBeVisible();

    const cards = page.locator('.qm-qcard');
    await expect(cards).toHaveCount(20);

    // Verify IndexedDB holds 20 active questions & 3 denemeler
    const dbState = await readQuestmarkDb(page);
    const activeQs = dbState.questions.filter((q) => q.deletedAt === null);
    const activeDenemeler = dbState.denemeler.filter((d) => d.deletedAt === null);
    expect(activeQs.length).toBe(20);
    expect(activeDenemeler.length).toBe(3);

    errors.assertClean('Flow 1');
  });

  test('Flow 2: Quick Capture upload → crop → TYT/Matematik/Problemler/Yanlış/new deneme "Özdebir TYT TG-4" → sticky meta & Soru No auto-increment → Vault & Denemeler', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    await page.goto('/#/capture');
    await expect(page.getByTestId('capture-screen')).toBeVisible();
    await expect(page.getByTestId('capture-step-1')).toBeVisible();

    // 1. Upload fixture image -> auto-advances to Step 2 (Kırp)
    const sampleImg = `${FIXTURES_DIR}/sample-question.png`;
    await page.getByTestId('capture-gallery-input').setInputFiles(sampleImg);
    await expect(page.getByTestId('capture-step-2')).toBeVisible();
    await expect(page.locator('.qm-crop-canvas')).toBeVisible();

    // 2. Confirm crop -> advances to Step 3 (Bilgi)
    await page.getByRole('button', { name: 'Devam', exact: true }).click();
    await expect(page.getByText('Görsel kırpıldı')).toBeVisible();
    await expect(page.getByTestId('capture-step-3')).toBeVisible();
    await expect(page.getByAltText('Soru görseli önizlemesi')).toBeVisible();

    // 3. Configure metadata: TYT / Matematik / Problemler / Yanlış
    await page.getByRole('radiogroup', { name: 'Sınav türü' }).getByRole('radio', { name: 'TYT' }).click();
    await page
      .getByRole('radiogroup', { name: 'Ders seçimi' })
      .getByRole('radio', { name: 'Matematik' })
      .click();

    // Ensure Yanlış intent is selected
    const intentGroup = page.getByRole('radiogroup', { name: 'Kayıt niyeti' });
    await intentGroup.getByRole('button', { name: 'Yanlış' }).click();

    // Expand "Detay" for topic, deneme, and Soru No
    await page.getByTestId('meta-details-toggle').click();

    const topicInput = page.getByRole('textbox', { name: 'Konu ara' });
    await topicInput.click();
    await topicInput.fill('Problemler');
    await page.getByRole('option', { name: /Sayı ve Kesir Problemleri/i }).click();
    await expect(topicInput).toHaveValue('Sayı ve Kesir Problemleri');

    // 4. Create new deneme "Özdebir TYT TG-4" via PublisherCombo
    await page.getByRole('button', { name: 'Yeni Deneme' }).click();
    const pubInput = page.getByRole('textbox', { name: 'Yayınevi' });
    await pubInput.click();
    await pubInput.fill('Özdebir');
    await page
      .getByRole('listbox', { name: 'Yayınevi seçenekleri' })
      .getByRole('option', { name: 'Özdebir', exact: true })
      .click();

    await page.getByLabel('Kod / Sayı').fill('TG-4');
    await expect(page.getByLabel('Deneme Adı')).toHaveValue('Özdebir TYT TG-4');
    await page.getByRole('button', { name: 'Oluştur', exact: true }).click();
    await expect(page.getByText('Deneme oluşturuldu: Özdebir TYT TG-4')).toBeVisible();

    // Verify Soru No initialized to 1
    const qnoInput = page.locator('#qm-qno-input');
    await expect(qnoInput).toHaveValue('1');

    // 5. Save & Next Question ("Kaydet & Yeni") -> returns to Step 1
    await page.getByTestId('capture-save-next-btn').click();
    await expect(page.getByText('Soru 1 kaydedildi — Soru 2 hazır')).toBeVisible();
    await expect(page.getByTestId('capture-step-1')).toBeVisible();

    // 6. Upload 2nd question -> skip crop -> verify sticky meta & Soru No=2 -> Save
    await page.getByTestId('capture-gallery-input').setInputFiles(sampleImg);
    await expect(page.getByTestId('capture-step-2')).toBeVisible();
    await page.getByRole('button', { name: 'Atla', exact: true }).click();
    await expect(page.getByTestId('capture-step-3')).toBeVisible();

    await expect(
      page.getByRole('radiogroup', { name: 'Ders seçimi' }).getByRole('radio', { name: 'Matematik' }),
    ).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('meta-details-toggle').click();
    await expect(page.locator('#qm-qno-input')).toHaveValue('2');
    await expect(page.getByRole('textbox', { name: 'Konu ara' })).toHaveValue(
      'Sayı ve Kesir Problemleri',
    );
    await expect(page.locator('.qm-deneme-selected-meta')).toContainText('Özdebir TYT TG-4');

    await page.getByTestId('capture-save-btn').click();
    await expect(page.getByText('Soru kasaya kaydedildi')).toBeVisible();
    await expect(page.getByTestId('capture-step-4')).toBeVisible();

    // 7. Verify both appear in Vault & Denemeler
    await page.goto('/#/vault');
    await expect(page.locator('.qm-qcard')).toHaveCount(22);

    const searchInput = page.getByLabel('Sorularda ara');
    await searchInput.fill('Özdebir TYT TG-4');
    await expect(page.locator('.qm-qcard')).toHaveCount(2);
    await expect(page.locator('.qm-qcard').nth(0)).toContainText('Özdebir TYT TG-4');
    await expect(page.locator('.qm-qcard').nth(1)).toContainText('Özdebir TYT TG-4');

    // Verify in Denemeler page
    await page.goto('/#/vault/denemeler');
    const newDenemeCard = page.locator('.qm-deneme-card', { hasText: 'Özdebir TYT TG-4' });
    await expect(newDenemeCard).toBeVisible();
    await expect(newDenemeCard).toContainText('2 soru');

    errors.assertClean('Flow 2');
  });
});
