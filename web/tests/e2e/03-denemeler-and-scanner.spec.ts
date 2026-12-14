import { expect, test } from '@playwright/test';
import {
  attachErrorGuard,
  completeOnboardingWithSeed,
  FIXTURES_DIR,
  loadNode,
  readQuestmarkDb,
  skipOnboardingEmpty,
} from './helpers/app';

test.describe('Flow 5 & 6: Denemeler Flow + Document Scanner', () => {
  test('Flow 5: Denemeler → "Hatalarına Dön" opens filtered Vault; "Hatalarını Çalış" launches Review Session with ONLY that deneme\'s mistakes', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Go to Vault -> Denemeler page
    await page.goto('/#/vault/denemeler');
    await expect(page.getByRole('heading', { name: 'Denemeler', exact: true })).toBeVisible();

    const targetDenemeName = 'Orijinal TYT Deneme 1';
    const denemeCard = page.locator('.qm-deneme-card', { hasText: targetDenemeName });
    await expect(denemeCard).toBeVisible();

    // 1. "Sorular" opens filtered Vault showing ONLY this deneme's questions
    await denemeCard.getByRole('button', { name: 'Sorular', exact: true }).click();
    await expect(page.locator('.qm-active-chips')).toContainText(targetDenemeName);

    const dbState = await readQuestmarkDb(page);
    const targetDeneme = dbState.denemeler.find((d) => d.name === targetDenemeName);
    expect(targetDeneme).toBeDefined();
    const expectedAllForDeneme = dbState.questions.filter(
      (q) => q.deletedAt === null && q.denemeId === targetDeneme!.id,
    );
    expect(expectedAllForDeneme.length).toBeGreaterThanOrEqual(4);

    const visibleVaultCards = page.locator('.qm-qcard');
    await expect(visibleVaultCards).toHaveCount(expectedAllForDeneme.length);
    for (let i = 0; i < expectedAllForDeneme.length; i++) {
      await expect(visibleVaultCards.nth(i)).toContainText(targetDenemeName);
    }

    // 2. Return to Denemeler page -> "Çalış" launches Review Session with ONLY this deneme's mistakes
    await page.goto('/#/vault/denemeler');
    const cardAgain = page.locator('.qm-deneme-card', { hasText: targetDenemeName });
    await cardAgain.getByRole('button', { name: 'Çalış', exact: true }).click();
    await expect(page.getByTestId('review-session')).toBeVisible();

    // Compute exact mistake count for Orijinal TYT Deneme 1
    const expectedMistakes = expectedAllForDeneme.filter(
      (q) => q.intent === 'yanlis' || q.mastery.lastOutcome === 'stuck' || q.errorTypes.length > 0,
    );
    expect(expectedMistakes.length).toBeGreaterThanOrEqual(3);

    // Step through EVERY card in the deck and assert it belongs strictly to Orijinal TYT Deneme 1!
    const progressEl = page.getByTestId('session-progress-text');
    const firstCounter = (await progressEl.textContent()) ?? '';
    const match = firstCounter.match(/(\d+)\s*\/\s*(\d+)/);
    expect(match).not.toBeNull();
    const deckSize = Number(match![2]);

    // Deck must NOT contain extra cards injected from other denemeler
    expect(deckSize).toBe(expectedMistakes.length);

    for (let idx = 0; idx < deckSize; idx++) {
      await expect(page.getByTestId('active-swipe-card')).toBeVisible();
      const sourceRow = page.locator('.qm-card-source-row');
      await expect(sourceRow).toContainText(targetDenemeName);
      // Advance to next card by solving
      await page.getByTestId('action-solved').click();
      await expect(page.getByTestId('stage2-panel')).toBeVisible();
      await page.getByTestId('u-btn-tam').click();
    }

    // Session summary appears after completing all mistakes of that deneme
    await expect(page.getByText(/Oturum Tamamlandı|Tekrar Özeti/i)).toBeVisible();

    errors.assertClean('Flow 5');
  });

  test('Flow 6: Document Scanner — skewed page auto-detects corners, B&W clean, multi-page PDF download, Sorulara Böl >= 2 boxes, batch save with shared deneme meta', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    const { fs, path, os } = await loadNode();
    await skipOnboardingEmpty(page);

    await page.goto('/#/scan');
    await expect(page.getByTestId('scanner-screen')).toBeVisible();

    // 1. Upload skewed exam page fixture
    const skewedPath = `${FIXTURES_DIR}/skewed-exam-page.png`;
    await page.getByTestId('scanner-gallery-input').setInputFiles(skewedPath);

    // Wait for CornerEditor with auto-detected corners
    const cornerEditor = page.getByTestId('corner-editor');
    await expect(cornerEditor).toBeVisible({ timeout: 25_000 });
    await expect(cornerEditor).toHaveAttribute('data-is-fallback', 'false');

    const cornersRaw = await cornerEditor.getAttribute('data-corners');
    expect(cornersRaw).toBeTruthy();
    const corners = JSON.parse(cornersRaw!) as Array<{ x: number; y: number }>;
    expect(corners).toHaveLength(4);

    // Verify corners are genuinely skewed / NOT stuck at default rectangular 4% inset
    const topTilt = Math.abs(corners[0].y - corners[1].y);
    const leftTilt = Math.abs(corners[0].x - corners[3].x);
    expect(topTilt + leftTilt).toBeGreaterThan(15);

    // 2. Apply perspective warp & verify B&W clean filter
    await page.getByTestId('corner-apply-btn').click();
    await expect(page.getByAltText('Temizlenmiş belge önizlemesi')).toBeVisible({ timeout: 25_000 });

    const bwRadio = page.getByTestId('filter-bw');
    await bwRadio.click();
    await expect(bwRadio).toHaveAttribute('aria-checked', 'true');
    // Wait for processing overlay (if any) to clear
    await expect(page.locator('.qm-scan-busy-overlay')).toBeHidden({ timeout: 20_000 });

    // 3. Export Multi-Page PDF and verify valid %PDF header
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-scan-e2e-'));
    try {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('scanner-export-pdf').click(),
      ]);
      const pdfPath = path.join(tmpDir, download.suggestedFilename() || 'scan.pdf');
      await download.saveAs(pdfPath);
      const pdfBytes = fs.readFileSync(pdfPath);
      expect(pdfBytes.byteLength).toBeGreaterThan(2_000);
      const header = new TextDecoder('ascii').decode(pdfBytes.subarray(0, 5));
      expect(header).toBe('%PDF-');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    // 4. "Sorulara Böl" detects >= 2 question boxes
    await page.getByTestId('scanner-split-questions').click();
    const splitEditor = page.getByTestId('split-editor');
    await expect(splitEditor).toBeVisible({ timeout: 25_000 });

    const boxes = splitEditor.locator('[data-testid^="split-box-"]');
    await expect(async () => {
      const cnt = await boxes.count();
      expect(cnt).toBeGreaterThanOrEqual(2);
    }).toPass({ timeout: 20_000 });
    const detectedCount = await boxes.count();

    // 5. Advance to Meta step -> assign shared Deneme metadata & batch save
    await page.getByTestId('split-next-meta').click();
    await splitEditor.getByRole('button', { name: 'Yeni Deneme' }).click();
    await splitEditor.getByLabel('Deneme Adı').fill('Tarama TYT Deneme 1');
    await splitEditor.getByRole('button', { name: 'Oluştur', exact: true }).click();
    await expect(splitEditor.locator('.qm-deneme-selected-meta')).toContainText('Tarama TYT Deneme 1');

    await page.getByTestId('split-save-all').click();
    await expect(page.locator('.qm-toast').last()).toContainText(`${detectedCount}`);

    // 6. Verify all created questions exist in IndexedDB with shared denemeId
    const dbState = await readQuestmarkDb(page);
    const createdDeneme = dbState.denemeler.find((d) => d.name === 'Tarama TYT Deneme 1');
    expect(createdDeneme).toBeDefined();
    const activeQs = dbState.questions.filter((q) => q.deletedAt === null);
    expect(activeQs.length).toBe(detectedCount);
    for (const q of activeQs) {
      expect(q.denemeId).toBe(createdDeneme!.id);
    }

    errors.assertClean('Flow 6');
  });
});
