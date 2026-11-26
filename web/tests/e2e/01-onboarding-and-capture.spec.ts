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
    await expect(page.getByRole('heading', { name: 'Soru Kasası' })).toBeVisible();
    await expect(page.getByText('20 aktif soru')).toBeVisible();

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
    await expect(page.getByRole('heading', { name: 'Hızlı Soru Ekle' })).toBeVisible();

    // 1. Upload fixture image
    const sampleImg = `${FIXTURES_DIR}/sample-question.png`;
    await page.getByTestId('capture-gallery-input').setInputFiles(sampleImg);
    await expect(page.getByAltText('Soru görseli önizlemesi')).toBeVisible();

    // 2. Open CropEditor and confirm crop
    await page.getByRole('button', { name: 'Kırp ve Döndür' }).click();
    await expect(page.getByText('Soruyu Kırp ve Döndür')).toBeVisible();
    await expect(page.locator('.qm-crop-canvas')).toBeVisible();
    await page.getByRole('button', { name: 'Kırpmayı Onayla' }).click();
    await expect(page.getByText('Görsel kırpıldı')).toBeVisible();

    // 3. Configure metadata: TYT / Matematik / Problemler / Yanlış
    await page.getByRole('radiogroup', { name: 'Sınav türü' }).getByRole('radio', { name: 'TYT' }).click();
    await page
      .getByRole('radiogroup', { name: 'Ders seçimi' })
      .getByRole('radio', { name: 'Matematik' })
      .click();

    const topicInput = page.getByRole('textbox', { name: 'Konu ara' });
    await topicInput.click();
    await topicInput.fill('Problemler');
    await page.getByRole('option', { name: /Sayı ve Kesir Problemleri/i }).click();
    await expect(topicInput).toHaveValue('Sayı ve Kesir Problemleri');

    // Ensure Yanlış intent is selected
    const intentGroup = page.getByRole('radiogroup', { name: 'Kayıt niyeti' });
    await intentGroup.getByRole('button', { name: 'Yanlış' }).click();

    // 4. Create new deneme "Özdebir TYT TG-4" via PublisherCombo
    await page.getByRole('button', { name: 'Yeni Deneme' }).click();
    const pubInput = page.getByRole('textbox', { name: 'Yayınevi' });
    await pubInput.click();
    await pubInput.fill('Özdebir');
    await page.getByRole('listbox', { name: 'Yayınevi seçenekleri' }).getByRole('option', { name: 'Özdebir', exact: true }).click();

    await page.getByLabel('Kod / Sayı').fill('TG-4');
    await expect(page.getByLabel('Deneme Adı')).toHaveValue('Özdebir TYT TG-4');
    await page.getByRole('button', { name: 'Denemeyi Oluştur ve Seç' }).click();
    await expect(page.getByText('Deneme oluşturuldu: Özdebir TYT TG-4')).toBeVisible();

    // Verify Soru No initialized to 1
    const qnoInput = page.locator('#qm-qno-input');
    await expect(qnoInput).toHaveValue('1');

    // 5. Save & Next Question ("Kaydet & Yeni Soru")
    await page.getByRole('button', { name: 'Kaydet & Yeni Soru' }).click();
    await expect(page.getByText('Soru 1 kaydedildi — Soru 2 hazır')).toBeVisible();

    // Verify sticky metadata kept & Soru No auto-incremented to 2
    await expect(qnoInput).toHaveValue('2');
    await expect(topicInput).toHaveValue('Sayı ve Kesir Problemleri');
    await expect(page.locator('.qm-deneme-selected-meta')).toContainText('Özdebir TYT TG-4');
    await expect(
      page.getByRole('radiogroup', { name: 'Ders seçimi' }).getByRole('radio', { name: 'Matematik' }),
    ).toHaveAttribute('aria-checked', 'true');

    // 6. Upload & save 2nd question
    await page.getByTestId('capture-gallery-input').setInputFiles(sampleImg);
    await expect(page.getByAltText('Soru görseli önizlemesi')).toBeVisible();
    await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
    await expect(page.getByText('Soru kasaya kaydedildi')).toBeVisible();

    // 7. Verify both appear in Vault & Denemeler
    await page.goto('/#/vault');
    await expect(page.getByText('22 aktif soru')).toBeVisible();
    await expect(page.locator('.qm-qcard')).toHaveCount(22);

    const searchInput = page.getByLabel('Sorularda ara');
    await searchInput.fill('Özdebir TYT TG-4');
    await expect(page.locator('.qm-qcard')).toHaveCount(2);
    await expect(page.locator('.qm-qcard').nth(0)).toContainText('Özdebir TYT TG-4');
    await expect(page.locator('.qm-qcard').nth(1)).toContainText('Özdebir TYT TG-4');

    // Verify in Denemeler tab
    await page.goto('/#/vault/denemeler');
    const newDenemeCard = page.locator('.qm-deneme-card', { hasText: 'Özdebir TYT TG-4' });
    await expect(newDenemeCard).toBeVisible();
    await expect(newDenemeCard).toContainText('2 kayıtlı soru');

    errors.assertClean('Flow 2');
  });
});
