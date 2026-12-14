import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  attachErrorGuard,
  completeOnboardingWithSeed,
  extractPdfTextWithPoppler,
  FIXTURES_DIR,
  loadNode,
  readQuestmarkDb,
  SCREENSHOTS_DIR,
  setThemeViaSettings,
  skipOnboardingEmpty,
} from './helpers/app';

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) {
    if (bytes[i] !== sig[i]) {
      throw new Error(`Invalid PNG signature at byte ${i}: 0x${bytes[i]?.toString(16)}`);
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ihdr = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (ihdr !== 'IHDR') {
    throw new Error(`Expected IHDR chunk, got ${ihdr}`);
  }
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}

/**
 * Installs a deterministic mock for navigator.mediaDevices.getUserMedia + MediaRecorder
 * that outputs a genuine, valid 1-second RIFF/WAVE PCM blob so HTMLAudioElement decodes
 * duration cleanly with zero media console errors.
 */
async function installVoiceRecorderStub(page: Page): Promise<void> {
  await page.addInitScript(() => {
    function buildSilentWav(durationSec = 1, sampleRate = 8000): Uint8Array {
      const numSamples = Math.floor(durationSec * sampleRate);
      const dataSize = numSamples * 2;
      const buf = new ArrayBuffer(44 + dataSize);
      const view = new DataView(buf);
      const writeStr = (off: number, str: string) => {
        for (let i = 0; i < str.length; i += 1) {
          view.setUint8(off + i, str.charCodeAt(i));
        }
      };
      writeStr(0, 'RIFF');
      view.setUint32(4, 36 + dataSize, true);
      writeStr(8, 'WAVE');
      writeStr(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true); // PCM
      view.setUint16(22, 1, true); // mono
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, 'data');
      view.setUint32(40, dataSize, true);
      return new Uint8Array(buf);
    }

    const fakeMediaDevices = {
      getUserMedia: async () => ({
        getTracks: () => [{ kind: 'audio', stop: () => {} }],
        getAudioTracks: () => [{ kind: 'audio', stop: () => {} }],
      }),
    };

    try {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: fakeMediaDevices,
      });
    } catch {
      (navigator as unknown as { mediaDevices: typeof fakeMediaDevices }).mediaDevices =
        fakeMediaDevices;
    }

    class MockMediaRecorder {
      static isTypeSupported(mime: string) {
        return mime.startsWith('audio/wav');
      }

      state: 'inactive' | 'recording' | 'paused' = 'inactive';
      mimeType = 'audio/wav';
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: ((ev: Event) => void) | null = null;

      constructor(_stream: unknown, _opts?: { mimeType?: string }) {
        this.mimeType = 'audio/wav';
      }

      start(_timeslice?: number) {
        this.state = 'recording';
      }

      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        const wavBytes = buildSilentWav(1, 8000);
        const copy = new Uint8Array(wavBytes.byteLength);
        copy.set(wavBytes);
        const blob = new Blob([copy], { type: 'audio/wav' });
        setTimeout(() => {
          this.ondataavailable?.({ data: blob });
          this.onstop?.();
        }, 25);
      }
    }

    Object.defineProperty(window, 'MediaRecorder', {
      configurable: true,
      writable: true,
      value: MockMediaRecorder,
    });
  });
}

interface ViewportSpec {
  id: 'pixel7' | 'desktop';
  width: number;
  height: number;
  hasTouch: boolean;
  isMobile: boolean;
}

const V2_VIEWPORTS: ViewportSpec[] = [
  { id: 'pixel7', width: 412, height: 915, hasTouch: true, isMobile: true },
  { id: 'desktop', width: 1440, height: 900, hasTouch: false, isMobile: false },
];

async function assertV2LayoutHealth(
  page: Page,
  vp: ViewportSpec,
  label: string,
  fullscreen = false,
): Promise<void> {
  const metrics = await page.evaluate(
    ({ isMobile, isFullscreen }) => {
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const bodyOverflow = document.body.scrollWidth - window.innerWidth;
      let navIssue: string | null = null;
      let brandMarkOk = isFullscreen;

      if (!isFullscreen) {
        if (isMobile) {
          const nav = document.querySelector('.qm-bottom-nav');
          const topbar = document.querySelector('.qm-mobile-topbar');
          if (!nav) navIssue = 'missing .qm-bottom-nav';
          if (!topbar) navIssue = navIssue ?? 'missing .qm-mobile-topbar';
          else {
            const svg = topbar.querySelector('svg.qm-brand-mark');
            if (svg) {
              const r = svg.getBoundingClientRect();
              brandMarkOk = r.width >= 20 && r.height >= 20;
            }
          }
        } else {
          const rail = document.querySelector('.qm-rail');
          const pageEl = document.querySelector('.qm-page');
          if (!rail) navIssue = 'missing .qm-rail';
          else {
            const svg = rail.querySelector('svg.qm-brand-mark');
            if (svg) {
              const r = svg.getBoundingClientRect();
              brandMarkOk = r.width >= 24 && r.height >= 24;
            }
            if (pageEl) {
              const rr = rail.getBoundingClientRect();
              const pr = pageEl.getBoundingClientRect();
              if (pr.left < rr.right - 2) {
                navIssue = `desktop rail (${rr.right}) overlaps .qm-page (${pr.left})`;
              }
            }
          }
        }
      }

      return { docOverflow, bodyOverflow, navIssue, brandMarkOk };
    },
    { isMobile: vp.isMobile, isFullscreen: fullscreen },
  );

  expect(
    metrics.docOverflow,
    `[${vp.id} ${label}] Horizontal overflow on <html>: +${metrics.docOverflow}px`,
  ).toBeLessThanOrEqual(2);
  expect(
    metrics.bodyOverflow,
    `[${vp.id} ${label}] Horizontal overflow on <body>: +${metrics.bodyOverflow}px`,
  ).toBeLessThanOrEqual(2);
  expect(metrics.navIssue, `[${vp.id} ${label}] Navigation issue`).toBeNull();
  expect(metrics.brandMarkOk, `[${vp.id} ${label}] BrandMark SVG missing or zero-sized`).toBe(true);
}

test.describe('Questmark v2.0 Full E2E Suite', () => {
  test('V2-1: ÖSYM Mini Deneme — setup, A–E bubbles + blank toggle, finish, ÖSYM Net (D − Y/4) scorecard, IndexedDB persistence & history', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Verify spotlight entry card on ReviewSetupScreen links to #/review/exam
    await expect(page.getByTestId('mini-exam-entry-card')).toBeVisible();
    await page.getByTestId('open-mini-exam-btn').click();
    await expect(page.getByTestId('mini-exam-setup')).toBeVisible();

    // Seed includes 2 completed mini exams in history
    await expect(page.getByTestId('mini-exam-history-item')).toHaveCount(2);

    const dbBefore = await readQuestmarkDb(page);
    const activeBefore = dbBefore.miniExams.filter((m) => m.deletedAt === null);
    expect(activeBefore.length).toBe(2);

    // Configure Karma + 5 Soru
    await page
      .getByRole('radiogroup', { name: 'Mini deneme sınav türü' })
      .getByRole('radio', { name: 'Karma' })
      .click();
    await page.getByTestId('mini-exam-count-5').click();
    await expect(page.getByTestId('mini-exam-match-summary')).toContainText('5 soru');

    // Start exam
    await page.getByTestId('mini-exam-start-btn').click();
    await expect(page.getByTestId('mini-exam-active')).toBeVisible();
    await expect(page.getByTestId('mini-exam-timer')).toBeVisible();

    // Q1: Select A, toggle A off (blank!), then select C
    const choiceA = page.getByTestId('mini-exam-choice-A');
    const choiceC = page.getByTestId('mini-exam-choice-C');
    await choiceA.click();
    await expect(choiceA).toHaveAttribute('aria-pressed', 'true');
    await choiceA.click();
    await expect(choiceA).toHaveAttribute('aria-pressed', 'false');
    await choiceC.click();
    await expect(choiceC).toHaveAttribute('aria-pressed', 'true');

    // Q2: Next -> Select B
    await page.getByTestId('mini-exam-next-btn').click();
    await page.getByTestId('mini-exam-choice-B').click();
    await expect(page.getByTestId('mini-exam-choice-B')).toHaveAttribute('aria-pressed', 'true');

    // Q3: Next -> Select D then toggle D off to intentionally leave blank!
    await page.getByTestId('mini-exam-next-btn').click();
    const choiceD = page.getByTestId('mini-exam-choice-D');
    await choiceD.click();
    await expect(choiceD).toHaveAttribute('aria-pressed', 'true');
    await choiceD.click();
    await expect(choiceD).toHaveAttribute('aria-pressed', 'false');

    // Q4: Next -> Select A
    await page.getByTestId('mini-exam-next-btn').click();
    await page.getByTestId('mini-exam-choice-A').click();

    // Q5: Next -> Select E
    await page.getByTestId('mini-exam-next-btn').click();
    await page.getByTestId('mini-exam-choice-E').click();

    // Finish exam -> unanswered confirmation dialog appears because Q3 is blank
    await page.getByTestId('mini-exam-finish-bottom-btn').click();
    await expect(page.getByText('Sınavı bitir?')).toBeVisible();
    await expect(page.getByText(/4 dolu, 1 boş/)).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Bitir', exact: true }).click();

    // v4: First qualifying activity of the day pops BadgeUpgradeModal — close it cleanly
    const streakCloseBtn = page.getByTestId('streak-upgrade-close-btn');
    await expect(streakCloseBtn).toBeVisible({ timeout: 5_000 });
    await streakCloseBtn.click();
    await expect(page.getByTestId('badge-upgrade-modal')).toBeHidden();

    // Scorecard renders with ÖSYM Net (D − Y/4)
    await expect(page.getByTestId('mini-exam-results')).toBeVisible();
    await expect(page.getByText('NET', { exact: true })).toBeVisible();

    const correctNum = Number(
      await page.getByTestId('mini-exam-correct').locator('.qm-miniexam-kpi-num').textContent(),
    );
    const wrongNum = Number(
      await page.getByTestId('mini-exam-wrong').locator('.qm-miniexam-kpi-num').textContent(),
    );
    const blankNum = Number(
      await page.getByTestId('mini-exam-blank').locator('.qm-miniexam-kpi-num').textContent(),
    );
    const expectedNet = Math.round((correctNum - wrongNum / 4) * 100) / 100;

    expect(blankNum).toBe(1);
    expect(correctNum + wrongNum + blankNum).toBe(5);
    await expect(page.getByTestId('mini-exam-net')).toHaveText(expectedNet.toFixed(2));
    await expect(page.getByTestId('mini-exam-subject-breakdown')).toBeVisible();
    await expect(page.getByTestId('mini-exam-answer-list')).toBeVisible();

    // Verify persistence in IndexedDB `miniExams`
    const dbAfter = await readQuestmarkDb(page);
    const activeAfter = dbAfter.miniExams.filter((m) => m.deletedAt === null);
    expect(activeAfter.length).toBe(3);

    const newest = [...activeAfter].sort((a, b) => b.createdAt - a.createdAt)[0];
    expect(newest.examType).toBe('MIXED');
    expect(newest.questionIds).toHaveLength(5);
    expect(newest.correctCount).toBe(correctNum);
    expect(newest.wrongCount).toBe(wrongNum);
    expect(newest.blankCount).toBe(1);
    expect(newest.net).toBe(expectedNet);

    // Return to setup & reload to verify history displays all 3 attempts
    await page.getByTestId('mini-exam-new').click();
    await expect(page.getByTestId('mini-exam-setup')).toBeVisible();
    await expect(page.getByTestId('mini-exam-history-item')).toHaveCount(3);
    await expect(page.getByTestId('mini-exam-history-item').first()).toContainText(
      expectedNet.toFixed(2),
    );

    await page.reload();
    await expect(page.getByTestId('mini-exam-history-item')).toHaveCount(3);

    errors.assertClean('V2-1 Mini Deneme');
  });

  test('V2-2A: Feynman Sesli Çözüm Notu — stubbed MediaRecorder saves audio blob in Stage 2 & QuestionDetail, renders VoicePlayer', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = attachErrorGuard(page);

    try {
      await installVoiceRecorderStub(page);
      await completeOnboardingWithSeed(page);

      // 1. Test recording & saving inside Stage 2 of Review Session
      await page.getByTestId('preset-due').click();
      await expect(page.getByTestId('active-swipe-card')).toBeVisible();

      await page.getByTestId('action-solved').click();
      await expect(page.getByTestId('stage2-panel')).toBeVisible();
      await expect(page.getByTestId('voice-note-control')).toBeVisible();

      await page.getByTestId('voice-record-btn').click();
      await expect(page.getByTestId('voice-recording-active')).toBeVisible();
      await page.waitForTimeout(300);
      await page.getByTestId('voice-stop-btn').click();

      // VoicePlayer should render with play toggle & delete button
      await expect(page.getByTestId('voice-player')).toBeVisible();
      await expect(page.getByTestId('voice-play-toggle')).toBeEnabled();

      // Verify audio blob stored in IndexedDB `blobs` with kind === 'audio'
      const dbAfterStage2 = await readQuestmarkDb(page);
      const audioBlobs = dbAfterStage2.blobsMeta.filter((b) => b.kind === 'audio');
      expect(audioBlobs.length).toBeGreaterThanOrEqual(1);
      expect(audioBlobs[0].size).toBeGreaterThan(100);
      expect(audioBlobs[0].mime.startsWith('audio/')).toBe(true);

      const questionWithAudio = dbAfterStage2.questions.find(
        (q) => q.audioNoteId === audioBlobs[0].id,
      );
      expect(questionWithAudio).toBeDefined();

      // 2. Navigate to that question's QuestionDetail and confirm VoicePlayer persists (inside "Not" toggle)
      await page.goto(`/#/vault/q/${questionWithAudio!.id}`);
      await page.getByTestId('qdetail-toggle-note').click();
      await expect(page.getByTestId('voice-player')).toBeVisible();
      await expect(page.getByTestId('voice-play-toggle')).toBeEnabled();

      // Test deleting the voice note cleanly
      await page.getByTestId('voice-delete-btn').click();
      await expect(page.getByTestId('voice-record-btn')).toBeVisible();

      const dbAfterDelete = await readQuestmarkDb(page);
      const clearedQ = dbAfterDelete.questions.find((q) => q.id === questionWithAudio!.id);
      expect(clearedQ?.audioNoteId).toBeNull();

      // 3. Record directly from QuestionDetail & verify persistence across reload
      await page.getByTestId('voice-record-btn').click();
      await expect(page.getByTestId('voice-recording-active')).toBeVisible();
      await page.waitForTimeout(250);
      await page.getByTestId('voice-stop-btn').click();
      await expect(page.getByTestId('voice-player')).toBeVisible();

      await page.reload();
      await page.getByTestId('qdetail-toggle-note').click();
      await expect(page.getByTestId('voice-player')).toBeVisible();

      errors.assertClean('V2-2A Feynman Voice Recording');
    } finally {
      await context.close();
    }
  });

  test('V2-2B: Feynman VoiceNote shows graceful Turkish messages when mic is unsupported or permission denied', async ({
    browser,
  }) => {
    // Subcase 1: MediaRecorder unavailable -> unsupported Turkish message
    const ctxUnsupported = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page1 = await ctxUnsupported.newPage();
    const errors1 = attachErrorGuard(page1);
    try {
      await page1.addInitScript(() => {
        Object.defineProperty(window, 'MediaRecorder', {
          configurable: true,
          writable: true,
          value: undefined,
        });
      });
      await completeOnboardingWithSeed(page1);
      await page1.goto('/#/vault/q/seed-q-01');
      await page1.getByTestId('qdetail-toggle-note').click();
      await expect(page1.getByTestId('voice-unsupported')).toBeVisible();
      await expect(page1.getByTestId('voice-unsupported')).toContainText(
        'Bu tarayıcı veya ortam ses kaydını desteklemiyor.',
      );
      errors1.assertClean('V2-2B Voice Unsupported');
    } finally {
      await ctxUnsupported.close();
    }

    // Subcase 2: getUserMedia rejects with NotFoundError -> graceful Turkish mic error
    const ctxDenied = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page2 = await ctxDenied.newPage();
    const errors2 = attachErrorGuard(page2);
    try {
      await page2.addInitScript(() => {
        const rejectingDevices = {
          getUserMedia: async () => {
            const err = new Error('No microphone');
            err.name = 'NotFoundError';
            throw err;
          },
        };
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: rejectingDevices,
        });
      });
      await completeOnboardingWithSeed(page2);
      await page2.goto('/#/vault/q/seed-q-01');
      await page2.getByTestId('qdetail-toggle-note').click();
      await page2.getByTestId('voice-record-btn').click();
      await expect(page2.getByTestId('voice-error')).toBeVisible();
      await expect(page2.getByTestId('voice-error')).toContainText(
        'Cihazda kullanılabilir bir mikrofon bulunamadı.',
      );
      errors2.assertClean('V2-2B Voice Mic Missing');
    } finally {
      await ctxDenied.close();
    }
  });

  test('V2-3: Altın Kurallar — Turkish-insensitive search (isik ↔ ışık), inline edit persistence & Son 48 Saat Cep Özet PDF verified via Poppler', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    const { fs, path, os } = await loadNode();
    await completeOnboardingWithSeed(page);

    await page.goto('/#/vault/rules');
    await expect(page.getByTestId('golden-rules-view')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Altın Kurallar', exact: true })).toBeVisible();

    const allCards = page.getByTestId('golden-rule-card');
    await expect(async () => {
      expect(await allCards.count()).toBeGreaterThanOrEqual(8);
    }).toPass();

    // Turkish-insensitive search: "isik" and "ışık" both match the Optics rule ("Işık...") identically
    const searchInput = page.getByTestId('golden-rules-search');
    await searchInput.fill('isik');
    const opticsCard = allCards.filter({ hasText: /Işık ortam değiştirirken/i });
    await expect(opticsCard).toHaveCount(1);
    const countIsik = await allCards.count();
    expect(countIsik).toBeGreaterThanOrEqual(1);

    // Search with genuine Turkish chars "ışık" matches the exact same set
    await searchInput.fill('ışık');
    await expect(allCards).toHaveCount(countIsik);
    await expect(opticsCard).toHaveCount(1);

    // Inline edit the optics rule with full Turkish UTF-8 characters & verify persistence after reload
    const editedRule =
      'Işık kırılmasında özel kural (ğüşıİöç ĞÜŞIÖÇ): frekans yalnızca kaynağa bağlıdır ve değişmez.';
    await opticsCard.first().getByTestId('edit-golden-rule-btn').click();
    await page.getByTestId('inline-golden-rule-input').fill(editedRule);
    await page.getByTestId('save-golden-rule-btn').click();
    await expect(page.locator('.qm-toast').last()).toContainText('Altın kural güncellendi');

    // Reload to confirm IndexedDB persistence
    await page.reload();
    await expect(page.getByTestId('golden-rules-view')).toBeVisible();
    await page.getByTestId('golden-rules-search').fill('isik');
    await expect(allCards.filter({ hasText: editedRule })).toHaveCount(1);

    // Clear search so all rules export to "Son 48 Saat Cep Özet PDF"
    await page.getByTestId('golden-rules-search').fill('');
    await expect(async () => {
      expect(await allCards.count()).toBeGreaterThanOrEqual(8);
    }).toPass();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-pocket-e2e-'));
    try {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 45_000 }),
        page.getByTestId('export-pocket-rules-pdf').click(),
      ]);
      const pdfPath = path.join(tmpDir, download.suggestedFilename() || 'cep-ozet.pdf');
      await download.saveAs(pdfPath);

      const bytes = fs.readFileSync(pdfPath);
      expect(bytes.byteLength).toBeGreaterThan(5_000);
      expect(new TextDecoder('ascii').decode(bytes.subarray(0, 5))).toBe('%PDF-');

      // Poppler pdftotext verification for crisp Turkish UTF-8 extraction
      const extracted = await extractPdfTextWithPoppler(pdfPath);
      expect(extracted).toContain('ğüşıİöç');
      expect(extracted).toContain('ĞÜŞIÖÇ');
      expect(extracted).toContain('SON 48 SAAT CEP ÖZET');
      expect(extracted).toContain('Işık kırılmasında özel kural');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    errors.assertClean('V2-3 Altın Kurallar & Cep Özet PDF');
  });

  test('V2-4: Müfredat Hakimiyet Haritası — 23 ÖSYM subjects across exam tabs, net targets from Settings & clickable 7-day study schedule', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    await completeOnboardingWithSeed(page);

    // Update YKS Net targets & daily study budget in Settings -> Çalışma
    await page.goto('/#/account/settings/study');
    await expect(page.getByTestId('settings-net-targets-card')).toBeVisible();
    await page.getByLabel('TYT Neti').fill('92.5');
    await page.getByLabel('AYT Neti').fill('64');
    await page.getByLabel('Günlük Süre (dk)').fill('120');
    await page.waitForTimeout(250);

    // Navigate to Curriculum Map (big-tile menu -> Net Hedefi, Ders Haritası, 7 Gün Plan)
    await page.goto('/#/vault/map');
    await expect(page.getByTestId('curriculum-map-view')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Müfredat Haritası', exact: true }),
    ).toBeVisible();

    // 1. Net Hedefi sub-view -> verify Settings net targets & daily study minutes reflected
    await page.getByTestId('cmap-tile-targets').click();
    await expect(page.getByTestId('target-box-tyt')).toContainText('92.5 net');
    await expect(page.getByTestId('target-box-ayt')).toContainText('64 net');
    await expect(page.getByTestId('target-gap-card')).toContainText('120 dk');

    // 2. Ders Haritası sub-view -> verify ALL 23 ÖSYM subjects across TYT/AYT/YDT/Tümü
    await page.getByRole('button', { name: 'Menü', exact: true }).click();
    await page.getByTestId('cmap-tile-heatmap').click();
    const subjectCards = page.getByTestId('curriculum-subject-card');
    await expect(subjectCards).toHaveCount(23);

    const examFilterGroup = page.getByRole('group', { name: 'Müfredat sınav filtresi' });
    await examFilterGroup.getByRole('button', { name: /^TYT\b/ }).click();
    const tytCount = await subjectCards.count();
    expect(tytCount).toBeGreaterThan(0);

    await examFilterGroup.getByRole('button', { name: /^AYT\b/ }).click();
    const aytCount = await subjectCards.count();
    expect(aytCount).toBeGreaterThan(0);

    await examFilterGroup.getByRole('button', { name: /^YDT\b/ }).click();
    const ydtCount = await subjectCards.count();
    expect(ydtCount).toBeGreaterThan(0);

    expect(tytCount + aytCount + ydtCount).toBe(23);

    // Switch back to Tümü and verify topic drill-down
    await examFilterGroup.getByRole('button', { name: /^Tümü\s*\(/ }).click();
    await expect(subjectCards).toHaveCount(23);

    // 3. 7 Gün Plan sub-view -> verify 7 days & clickable deep-link
    await page.getByRole('button', { name: 'Menü', exact: true }).click();
    await page.getByTestId('cmap-tile-plan').click();
    await expect(page.getByTestId('weekly-study-plan')).toBeVisible();
    const planDays = page.getByTestId('study-plan-day');
    await expect(planDays).toHaveCount(7);

    // Click first day's action button and verify navigation to Review Session or Mini Exam
    const firstActionBtn = planDays.first().locator('.qm-plan-block-foot button').first();
    await expect(firstActionBtn).toBeVisible();
    await firstActionBtn.click();
    await expect(page).toHaveURL(/#\/review\/(session|exam)/);

    errors.assertClean('V2-4 Müfredat Haritası & 7 Günlük Plan');
  });

  test('V2-5: Kitap Atölyesi v2 (Optik Form + Altın Kurallar Eki PDF via Poppler) & Paylaşılabilir Soru Kartı PNG (1080×1350)', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    const { fs, path, os } = await loadNode();
    await completeOnboardingWithSeed(page);

    // Part A: Kitap Atölyesi v2 with Optic Form + Golden Rules Appendix
    await page.goto('/#/books');
    await expect(page.getByRole('heading', { name: 'Kitaplar', exact: true })).toBeVisible();
    await page.locator('.qm-recipe-card', { hasText: 'Kitap Seçkim' }).click();

    // Step 2: Tasarla
    await page.getByTestId('book-step-design').click();
    await page.getByLabel('Kitap Başlığı').fill('v2 Optik & Altın Kurallar — ğüşıİöç ĞÜŞIÖÇ');

    // Enable "Optik Form" & "Altın Kurallar Eki"
    const opticSwitch = page.getByTestId('toggle-optic-form').getByRole('switch');
    if ((await opticSwitch.getAttribute('aria-checked')) !== 'true') {
      await opticSwitch.click();
    }
    await expect(opticSwitch).toHaveAttribute('aria-checked', 'true');

    const rulesAppendixSwitch = page.getByTestId('toggle-golden-rules-appendix').getByRole('switch');
    if ((await rulesAppendixSwitch.getAttribute('aria-checked')) !== 'true') {
      await rulesAppendixSwitch.click();
    }
    await expect(rulesAppendixSwitch).toHaveAttribute('aria-checked', 'true');

    // Step 3: Üret -> download PDF
    await page.getByTestId('book-step-preview').click();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-v2-book-e2e-'));
    try {
      const [bookDownload] = await Promise.all([
        page.waitForEvent('download', { timeout: 45_000 }),
        page.getByRole('button', { name: 'PDF Oluştur', exact: true }).click(),
      ]);

      const bookPdfPath = path.join(tmpDir, bookDownload.suggestedFilename() || 'v2-book.pdf');
      await bookDownload.saveAs(bookPdfPath);
      const bookBytes = fs.readFileSync(bookPdfPath);
      expect(bookBytes.byteLength).toBeGreaterThan(20_000);
      expect(new TextDecoder('ascii').decode(bookBytes.subarray(0, 5))).toBe('%PDF-');

      // Poppler pdftotext check for Optic Form + Golden Rules Appendix + Turkish glyphs
      const text = await extractPdfTextWithPoppler(bookPdfPath);
      expect(text).toContain('ÖSYM TİPİ OPTİK CEVAP FORMU');
      expect(text).toContain('TOPLAM NET');
      expect(text).toContain('ALTIN KURALLAR & KRİTİK NOTLAR EKİ');
      expect(text).toContain('ğüşıİöç');
      expect(text).toContain('ĞÜŞIÖÇ');
      expect(text).toContain('EKOK');

      // Part B: Paylaşılabilir Soru Kartı PNG (1080×1350) from QuestionDetail overflow sheet
      await page.goto('/#/vault/q/seed-q-01');
      await page.getByTestId('question-more-btn').click();
      await expect(page.getByTestId('share-question-card-btn')).toBeVisible();

      // Disable OS Web Share sheet in headless macOS Chrome so platform.shareFile uses the browser download fallback
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: undefined,
        });
      });

      const [pngDownload] = await Promise.all([
        page.waitForEvent('download', { timeout: 30_000 }),
        page.getByTestId('share-question-card-btn').click(),
      ]);

      expect(pngDownload.suggestedFilename().endsWith('.png')).toBe(true);
      const pngPath = path.join(tmpDir, pngDownload.suggestedFilename() || 'share-card.png');
      await pngDownload.saveAs(pngPath);

      const pngBytes = fs.readFileSync(pngPath);
      expect(pngBytes.byteLength).toBeGreaterThan(20_000);
      const dims = parsePngDimensions(pngBytes);
      expect(dims.width).toBe(1080);
      expect(dims.height).toBe(1350);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    errors.assertClean('V2-5 Kitap Atölyesi v2 & Soru Kartı PNG');
  });

  test('V2-6: Incoming Share Bridge — base64 PNG routes to #/capture preloaded; base64 PDF routes to #/scanner?mode=pdf loaded', async ({
    page,
  }) => {
    const errors = attachErrorGuard(page);
    const { fs } = await loadNode();
    await skipOnboardingEmpty(page);

    // Start away from capture/scanner
    await page.goto('/#/vault');
    await expect(page.getByRole('heading', { name: 'Kasa', exact: true })).toBeVisible();

    // 1. Dispatch base64 PNG via qm-incoming-share -> routes to #/capture with image preloaded in Kırp step
    const sampleImgBytes = fs.readFileSync(`${FIXTURES_DIR}/sample-question.png`);
    const sampleImgB64 = uint8ToBase64(sampleImgBytes);

    await page.evaluate((b64) => {
      window.dispatchEvent(
        new CustomEvent('qm-incoming-share', {
          detail: {
            items: [{ name: 'whatsapp-soru.png', mime: 'image/png', b64 }],
          },
        }),
      );
    }, sampleImgB64);

    await expect(page).toHaveURL(/#\/capture/);
    await expect(page.getByTestId('capture-step-2')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.qm-crop-canvas')).toBeVisible({ timeout: 15_000 });

    // 2. Dispatch genuine base64 PDF via qm-incoming-share -> routes to #/scanner?mode=pdf with PDF loaded
    const pdfDoc = await PDFDocument.create();
    const pdfPage = pdfDoc.addPage([420, 595]);
    const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    pdfPage.drawText('Questmark TYT Deneme Paylasim Testi', {
      x: 40,
      y: 520,
      size: 16,
      font,
    });
    const pdfBytes = await pdfDoc.save();
    const pdfB64 = uint8ToBase64(pdfBytes);

    await page.evaluate((b64) => {
      window.dispatchEvent(
        new CustomEvent('qm-incoming-share', {
          detail: {
            items: [{ name: 'tyt-deneme-paylasim.pdf', mime: 'application/pdf', b64 }],
          },
        }),
      );
    }, pdfB64);

    await expect(page).toHaveURL(/#\/scanner\?mode=pdf/);
    const pdfImport = page.getByTestId('pdf-import');
    await expect(pdfImport).toBeVisible();
    await expect(pdfImport).toContainText('tyt-deneme-paylasim.pdf', { timeout: 20_000 });
    await expect(pdfImport).toContainText('1 sayfa');
    await expect(pdfImport.getByAltText('Sayfa 1')).toBeVisible({ timeout: 20_000 });

    errors.assertClean('V2-6 Incoming Share Bridge');
  });

  test('V2-7: Visual Audit of v2 screens (Mini Deneme, Altın Kurallar, Müfredat Haritası, Settings About + BrandMark) on Pixel-7 & Desktop × Light & Dark', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { fs } = await loadNode();
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

    for (const vp of V2_VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.hasTouch,
        isMobile: vp.isMobile,
      });
      const page = await context.newPage();
      const errors = attachErrorGuard(page);

      try {
        await completeOnboardingWithSeed(page);
        await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 8_000 }).catch(() => {});

        for (const theme of ['light', 'dark'] as const) {
          await setThemeViaSettings(page, theme);
          const prefix = `${SCREENSHOTS_DIR}/v2-${vp.id}-${theme}`;

          // 1. Settings About + BrandMark
          await page.goto('/#/account/settings/about');
          await expect(page.getByText('%100 Yerel')).toBeVisible();
          await expect(page.getByText('v4.0.0')).toBeVisible();
          await expect(page.getByText('v4.0', { exact: true }).first()).toBeVisible();
          await expect(page.getByTestId('about-developer-card')).toContainText('Taha Yasin Altaş');
          await expect(page.getByTestId('about-developer-card')).toContainText(
            'tahayasinaltas25@gmail.com',
          );
          await page.waitForTimeout(150);
          await assertV2LayoutHealth(page, vp, `${theme} settings-about`);
          await page.screenshot({ path: `${prefix}-settings-about.png`, fullPage: false });

          // 2. Mini Deneme (Focus mode)
          await page.goto('/#/review/exam');
          await expect(page.getByTestId('mini-exam-setup')).toBeVisible();
          await page.waitForTimeout(150);
          await assertV2LayoutHealth(page, vp, `${theme} mini-exam`, true);
          await page.screenshot({ path: `${prefix}-mini-exam.png`, fullPage: false });

          // 3. Altın Kurallar
          await page.goto('/#/vault/rules');
          await expect(page.getByTestId('golden-rules-view')).toBeVisible();
          await page.waitForTimeout(150);
          await assertV2LayoutHealth(page, vp, `${theme} golden-rules`);
          await page.screenshot({ path: `${prefix}-golden-rules.png`, fullPage: false });

          // 4. Müfredat Haritası
          await page.goto('/#/vault/map');
          await expect(page.getByTestId('curriculum-map-view')).toBeVisible();
          await page.waitForTimeout(150);
          await assertV2LayoutHealth(page, vp, `${theme} curriculum-map`);
          await page.screenshot({ path: `${prefix}-curriculum-map.png`, fullPage: false });
        }

        errors.assertClean(`V2-7 Visual Audit (${vp.id})`);
      } finally {
        await context.close();
      }
    }
  });
});
