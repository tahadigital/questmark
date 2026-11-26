import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import {
  attachErrorGuard,
  completeOnboardingWithSeed,
  extractPdfTextWithPoppler,
  loadNode,
  readQuestmarkDb,
  skipOnboardingEmpty,
} from './helpers/app';

test.describe('Flow 7, 8 & 9: Kitap Atölyesi + .qmark Archive Sync + Settings & AI', () => {
  test('Flow 7: Kitap Atölyesi — "Kitap Seçkim" Çalışma 2-col book_end PDF (>20KB, %PDF, Poppler Turkish ğüşıİöç) + İnceleme Modu', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    const { fs, path, os } = await loadNode();
    await completeOnboardingWithSeed(page);

    await page.goto('/#/books');
    await expect(page.getByRole('heading', { name: 'Kitap Atölyesi' })).toBeVisible();

    // Pick recipe "Kitap Seçkim"
    await page.locator('.qm-recipe-card', { hasText: 'Kitap Seçkim' }).click();
    await expect(page.getByText('Yeni Kitap Oluştur')).toBeVisible();

    // Switch to step 2 ("2. Kapak & Düzen")
    await page.getByRole('tab', { name: /Kapak & Düzen/i }).click();

    const turkishTitle = 'YKS Çalışma Kitabı — ğüşıİöç ĞÜŞIÖÇ';
    await page.getByLabel('Kitap Başlığı').fill(turkishTitle);

    // Configure Çalışma Modu + 2 Sütun + book_end answer key
    await page.getByRole('radio', { name: /Çalışma Modu/i }).click();
    await page.getByRole('radio', { name: /2 Sütun/i }).click();
    await page.getByLabel('Cevap Anahtarı Konumu').selectOption('book_end');

    // Step 3: Önizle & Oluştur -> capture PDF download
    await page.getByRole('tab', { name: /Önizle & Oluştur/i }).click();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-book-e2e-'));
    try {
      const [download1] = await Promise.all([
        page.waitForEvent('download', { timeout: 45_000 }),
        page.getByRole('button', { name: 'PDF Oluştur & Kaydet' }).click(),
      ]);

      const calismaPdfPath = path.join(tmpDir, download1.suggestedFilename() || 'calisma.pdf');
      await download1.saveAs(calismaPdfPath);
      const bytes1 = fs.readFileSync(calismaPdfPath);
      expect(bytes1.byteLength).toBeGreaterThan(20_000);
      expect(new TextDecoder('ascii').decode(bytes1.subarray(0, 5))).toBe('%PDF-');

      // Verify Turkish glyphs extract cleanly via Poppler pdftotext
      const text1 = await extractPdfTextWithPoppler(calismaPdfPath);
      expect(text1).toContain('ğüşıİöç');
      expect(text1).toContain('ĞÜŞIÖÇ');
      expect(text1).toContain('YKS Çalışma Kitabı');
      expect(text1).toContain('CEVAP ANAHTARI');

      // Also verify İnceleme Modu variant succeeds with solutions
      await page.getByRole('button', { name: 'Düzeni Değiştir' }).click();
      const incelemeTitle = 'İnceleme Çözümlü Fasikül — ğüşıİöç';
      await page.getByLabel('Kitap Başlığı').fill(incelemeTitle);
      await page.getByRole('radio', { name: /İnceleme Modu/i }).click();
      await page.getByRole('tab', { name: /Önizle & Oluştur/i }).click();

      const [download2] = await Promise.all([
        page.waitForEvent('download', { timeout: 45_000 }),
        page.getByRole('button', { name: 'PDF Oluştur & Kaydet' }).click(),
      ]);

      const incelemePdfPath = path.join(tmpDir, download2.suggestedFilename() || 'inceleme.pdf');
      await download2.saveAs(incelemePdfPath);
      const bytes2 = fs.readFileSync(incelemePdfPath);
      expect(bytes2.byteLength).toBeGreaterThan(20_000);
      expect(new TextDecoder('ascii').decode(bytes2.subarray(0, 5))).toBe('%PDF-');

      const text2 = await extractPdfTextWithPoppler(incelemePdfPath);
      expect(text2).toContain('İnceleme Çözümlü Fasikül');
      expect(text2).toContain('ğüşıİöç');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    errors.assertClean('Flow 7');
  });

  test('Flow 8: .qmark Archive Backup & Sync — export → fresh context Merge → idempotent re-import → Replace requires typing "SİL"', async ({
    browser,
    page,
  }) => {
    const errors1 = attachErrorGuard(page);
    const { fs, path, os } = await loadNode();
    await completeOnboardingWithSeed(page);

    const origDb = await readQuestmarkDb(page);
    const origActiveQs = origDb.questions.filter((q) => q.deletedAt === null).length;
    const origActiveDenemeler = origDb.denemeler.filter((d) => d.deletedAt === null).length;
    expect(origActiveQs).toBe(20);
    expect(origActiveDenemeler).toBe(3);

    // Export .qmark archive
    await page.goto('/#/settings');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-archive-e2e-'));

    const freshContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page2 = await freshContext.newPage();
    const errors2 = attachErrorGuard(page2);

    try {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 30_000 }),
        page.getByRole('button', { name: 'Yedeği Kaydet (.qmark)' }).click(),
      ]);
      const suggested = download.suggestedFilename();
      expect(suggested.endsWith('.qmark')).toBe(true);
      const qmarkPath = path.join(tmpDir, suggested);
      await download.saveAs(qmarkPath);
      expect(fs.statSync(qmarkPath).size).toBeGreaterThan(10_000);

      // Open fresh browser context, skip onboarding empty
      await skipOnboardingEmpty(page2);
      const emptyDb = await readQuestmarkDb(page2);
      expect(emptyDb.questions.length).toBe(0);

      await page2.goto('/#/settings');

      // Helper to trigger import filechooser cleanly
      const openImportModal = async () => {
        const [fc] = await Promise.all([
          page2.waitForEvent('filechooser'),
          page2.getByRole('button', { name: 'İçe Aktar (.qmark)' }).click(),
        ]);
        await fc.setFiles(qmarkPath);
        await expect(page2.getByText('Yedek Önizleme & İçe Aktarma')).toBeVisible({ timeout: 20_000 });
      };

      // 1. Merge into fresh context
      await openImportModal();
      await page2.getByRole('button', { name: 'Birleştir ve Yükle' }).click();
      await expect(page2.getByText('Yedek Önizleme & İçe Aktarma')).toBeHidden({ timeout: 20_000 });

      const mergedDb = await readQuestmarkDb(page2);
      expect(mergedDb.questions.filter((q) => q.deletedAt === null).length).toBe(origActiveQs);
      expect(mergedDb.denemeler.filter((d) => d.deletedAt === null).length).toBe(origActiveDenemeler);
      expect(mergedDb.reviewLogs.length).toBe(origDb.reviewLogs.length);

      // 2. Re-import same archive with Merge -> idempotency (no duplicates)
      await openImportModal();
      await page2.getByRole('button', { name: 'Birleştir ve Yükle' }).click();
      await expect(page2.getByText('Yedek Önizleme & İçe Aktarma')).toBeHidden({ timeout: 20_000 });
      await expect(page2.locator('.qm-toast').last()).toContainText(
        'Tüm kayıtlar zaten güncel. Yeni değişiklik yapılmadı.',
      );

      const remergedDb = await readQuestmarkDb(page2);
      expect(remergedDb.questions.filter((q) => q.deletedAt === null).length).toBe(origActiveQs);
      expect(remergedDb.denemeler.filter((d) => d.deletedAt === null).length).toBe(origActiveDenemeler);

      // 3. Replace mode requires typing "SİL"
      await openImportModal();
      await page2.getByRole('radio', { name: /Değiştir/i }).click();
      const replaceBtn = page2.getByRole('button', { name: 'Tümünü Değiştir' });
      await expect(replaceBtn).toBeDisabled();

      const confirmInput = page2.getByLabel('Onay için "SİL" yazın');
      await confirmInput.fill('SIL');
      await expect(replaceBtn).toBeDisabled();

      await confirmInput.fill('SİL');
      await expect(replaceBtn).toBeEnabled();

      // Confirm replace (also downloads automatic safety backup)
      const [safetyDl] = await Promise.all([
        page2.waitForEvent('download', { timeout: 30_000 }),
        replaceBtn.click(),
      ]);
      expect(safetyDl.suggestedFilename()).toContain('guvenlik');
      await expect(page2.getByText('Yedek Önizleme & İçe Aktarma')).toBeHidden({ timeout: 20_000 });

      const replacedDb = await readQuestmarkDb(page2);
      expect(replacedDb.questions.filter((q) => q.deletedAt === null).length).toBe(origActiveQs);
      expect(replacedDb.denemeler.filter((d) => d.deletedAt === null).length).toBe(origActiveDenemeler);

      errors1.assertClean('Flow 8 source context');
      errors2.assertClean('Flow 8 target context');
    } finally {
      await freshContext.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Flow 9: Settings & AI — Light/Dark theme persists across reload; AI config saves; mocked connection test OK; exported archive excludes API key by default', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    const { fs, path, os } = await loadNode();
    await completeOnboardingWithSeed(page);

    await page.goto('/#/settings');
    await expect(page.getByRole('heading', { name: 'Ayarlar', exact: true })).toBeVisible();

    // 1. Theme toggle Dark -> reload persists -> Light -> reload persists
    await page.getByRole('radio', { name: 'Karanlık' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('radio', { name: 'Aydınlık' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // 2. Configure OpenAI provider & verify persistence across reload
    const secretKey = 'sk-questmark-e2e-secret-987654';
    await page
      .getByRole('radiogroup', { name: 'AI Sağlayıcı Seçimi' })
      .getByRole('radio', { name: /^OpenAI\b/i })
      .click();

    await page.getByLabel(/^API Anahtarı/).fill(secretKey);
    await page.getByLabel('Model Adı').fill('gpt-4o-mini');
    await page.waitForTimeout(250);

    await page.reload();
    await expect(
      page.getByRole('radiogroup', { name: 'AI Sağlayıcı Seçimi' }).getByRole('radio', { name: /^OpenAI\b/i }),
    ).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByLabel(/^API Anahtarı/)).toHaveValue(secretKey);
    await expect(page.getByLabel('Model Adı')).toHaveValue('gpt-4o-mini');

    // 3. Mock OpenAI chat completions endpoint and run "Bağlantıyı Test Et"
    await page.route('https://api.openai.com/v1/chat/completions', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          choices: [{ message: { content: 'Tamam' } }],
          usage: { prompt_tokens: 6, completion_tokens: 2 },
        }),
      });
    });

    await page.getByRole('button', { name: 'Bağlantıyı Test Et' }).click();
    const resultEl = page.getByTestId('ai-test-result');
    await expect(resultEl).toBeVisible();
    await expect(resultEl).toHaveClass(/\bok\b/);
    await expect(resultEl).toContainText('Bağlantı başarılı');
    await expect(resultEl).toContainText('Tamam');

    // 4. Export .qmark archive with default settings & verify API key is EXCLUDED
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-keycheck-e2e-'));
    try {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 30_000 }),
        page.getByRole('button', { name: 'Yedeği Kaydet (.qmark)' }).click(),
      ]);
      const archivePath = path.join(tmpDir, download.suggestedFilename() || 'backup.qmark');
      await download.saveAs(archivePath);

      const zipBytes = fs.readFileSync(archivePath);
      const entries = unzipSync(zipBytes);
      const dec = new TextDecoder('utf-8');
      const manifest = JSON.parse(dec.decode(entries['manifest.json']));
      expect(manifest.includes.apiKeys).toBe(false);

      const settingsJsonText = dec.decode(entries['data/settings.json']);
      expect(settingsJsonText).not.toContain(secretKey);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    errors.assertClean('Flow 9');
  });
});
