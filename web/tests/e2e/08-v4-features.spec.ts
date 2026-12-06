import { expect, test, type Page } from '@playwright/test';
import {
  attachErrorGuard,
  completeOnboardingWithSeed,
  loadNode,
  readQuestmarkDb,
  setThemeViaSettings,
} from './helpers/app';

const V4_SHOTS_DIR =
  '/Users/tahay/.gemini/antigravity/brain/4fe45b53-8678-402a-a3c0-b9e8539323c7/scratch/v4_screenshots';

interface StreakStateSeed {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  lastCelebratedDate: string | null;
  unlockedMilestones: number[];
  shieldWeekKey: string | null;
  shieldUsedThisWeek: boolean;
  shieldUsedDates: string[];
  totalActiveDays: number;
}

/**
 * Returns local calendar YYYY-MM-DD shifted by deltaDays inside the browser's timezone.
 */
async function getLocalDateKeyOffset(page: Page, deltaDays: number): Promise<string> {
  return page.evaluate((delta) => {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta, 12, 0, 0, 0);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, deltaDays);
}

/**
 * Writes a key-value entry directly into IndexedDB ("questmark-db", store "kv").
 */
async function putKvRecord(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(
    async ({ k, v }) => {
      const openReq = indexedDB.open('questmark-db');
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        openReq.onsuccess = () => resolve(openReq.result);
        openReq.onerror = () => reject(openReq.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put({ key: k, value: v });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { k: key, v: value },
  );
}

/**
 * Asserts zero horizontal overflow on the current page & viewport.
 */
async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const { scrollWidth, clientWidth, bodyScrollWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(
    scrollWidth,
    `[${label}] documentElement horizontal overflow: scrollWidth=${scrollWidth} > clientWidth=${clientWidth}`,
  ).toBeLessThanOrEqual(clientWidth + 1);
  expect(
    bodyScrollWidth,
    `[${label}] body horizontal overflow: bodyScrollWidth=${bodyScrollWidth} > clientWidth=${clientWidth}`,
  ).toBeLessThanOrEqual(clientWidth + 1);
}

/**
 * Completes Smart Onboarding selecting YKS 2028 (Maarif) and finishes via `Direkt Başla`.
 */
async function completeMaarifOnboardingDirect(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText("Questmark'a Hoş Geldin")).toBeVisible();
  await page.getByTestId('onboarding-year-2028').click();
  await expect(page.getByTestId('onboarding-curriculum-detected')).toContainText(
    'Türkiye Yüzyılı Maarif Modeli',
  );
  await page.getByRole('button', { name: 'Devam' }).click();
  await page.getByRole('button', { name: 'Devam' }).click();
  await page.getByTestId('onboarding-finish-direct').click();
  await expect(page.getByText("Questmark'a Hoş Geldin")).toBeHidden({ timeout: 15_000 });
}

/**
 * Answers all questions in an open TopicQuizModal until `topic-quiz-summary` is visible.
 * Returns whether at least one question displayed a `quiz-trap-note`.
 */
async function completeOpenTopicQuiz(page: Page): Promise<{ sawTrapNote: boolean; count: number }> {
  const modal = page.getByTestId('topic-quiz-modal');
  await expect(modal).toBeVisible();
  await expect(page.getByTestId('quiz-choice-0')).toBeVisible({ timeout: 10_000 });

  let sawTrapNote = false;
  let count = 0;
  for (let step = 0; step < 12; step++) {
    const summary = page.getByTestId('topic-quiz-summary');
    if (await summary.isVisible()) break;

    await page.getByTestId('quiz-choice-0').click();
    const feedback = page.getByTestId('quiz-feedback');
    await expect(feedback).toBeVisible();
    await expect(feedback).toContainText('Çözüm Özeti');
    if (await page.getByTestId('quiz-trap-note').isVisible()) {
      sawTrapNote = true;
    }

    count += 1;
    await page.getByTestId('quiz-next-btn').click();
  }

  await expect(page.getByTestId('topic-quiz-summary')).toBeVisible({ timeout: 10_000 });
  return { sawTrapNote, count };
}

test.describe('Questmark v4.0.0 — Full Feature & Visual Audit Suite', () => {
  test('V4-1: Smart Onboarding (YKS 2028 Auto-Maarif) + 6-Step Interactive App Tour', async ({
    page,
  }) => {
    const guard = attachErrorGuard(page);

    await page.goto('/');
    await expect(page.getByText("Questmark'a Hoş Geldin")).toBeVisible();

    // Step 1: Select YKS 2028 -> assert Türkiye Yüzyılı Maarif Modeli (11. sınıf + TYT 2028)
    const year2028 = page.getByTestId('onboarding-year-2028');
    await year2028.click();
    await expect(year2028).toHaveAttribute('aria-checked', 'true');

    const detectedBox = page.getByTestId('onboarding-curriculum-detected');
    await expect(detectedBox).toBeVisible();
    await expect(detectedBox).toContainText('Türkiye Yüzyılı Maarif Modeli');
    await expect(detectedBox).toContainText('11. sınıf Maarif');
    await expect(detectedBox).toContainText('YKS 2028 TYT');

    // Step 2: Streak reminder opt-in switch present and defaults OFF
    await page.getByRole('button', { name: 'Devam' }).click();
    await expect(page.getByText('2 / 3 · Kör Nokta')).toBeVisible();
    const reminderSwitch = page.getByRole('switch', {
      name: /Günlük seri & motivasyon hatırlatıcısı/i,
    });
    await expect(reminderSwitch).toBeVisible();
    await expect(reminderSwitch).toHaveAttribute('aria-checked', 'false');

    // Step 3: Start 6-step Interactive App Tour
    await page.getByRole('button', { name: 'Devam' }).click();
    await expect(page.getByText('3 / 3 · Yerel & Gizli')).toBeVisible();
    await page.getByTestId('onboarding-start-tour').click();

    await expect(page.getByText("Questmark'a Hoş Geldin")).toBeHidden({ timeout: 15_000 });

    const tour = page.getByTestId('app-tour');
    await expect(tour).toBeVisible({ timeout: 10_000 });

    const expectedSteps = [
      { progress: '1 / 6', title: 'Tekrar & Günlük Seri' },
      { progress: '2 / 6', title: 'Konular & Testler' },
      { progress: '3 / 6', title: 'Program & Kronometre' },
      { progress: '4 / 6', title: 'Soru Kasası & Hızlı Ekle' },
      { progress: '5 / 6', title: 'Instants & Mini Oyunlar' },
      { progress: '6 / 6', title: 'Topluluk & Blog' },
    ];

    for (let i = 0; i < expectedSteps.length; i++) {
      await expect(page.getByTestId('tour-step-progress')).toContainText(expectedSteps[i].progress);
      await expect(tour).toContainText(expectedSteps[i].title);
      await assertNoHorizontalOverflow(page, `V4-1 tour step ${i + 1}`);
      const nextBtn = page.getByTestId('tour-next-btn');
      if (i === expectedSteps.length - 1) {
        await expect(nextBtn).toContainText('Turu Bitir');
      } else {
        await expect(nextBtn).toContainText('İleri');
      }
      await nextBtn.click();
    }

    await expect(tour).toBeHidden();

    // Verify cohort pill reflects YKS 2028 Maarif & appTourDone persisted
    await expect(page.getByTestId('home-cohort-pill')).toContainText('YKS 2028 · Maarif');
    const snap = await readQuestmarkDb(page);
    const tourDoneRow = snap.kv.find((r) => r.key === 'appTourDone');
    expect(tourDoneRow?.value).toBe(true);

    await assertNoHorizontalOverflow(page, 'V4-1 post-tour home');
    guard.assertClean('V4-1');
  });

  test('V4-2: Konu Takip & Testler (#/curriculum) — Maarif 11 + TYT 2028 + Basit/Zor Quizzes + Daily First-Activity Badge Upgrade', async ({
    page,
  }) => {
    const guard = attachErrorGuard(page);

    await completeMaarifOnboardingDirect(page);
    await page.goto('/#/curriculum');
    await expect(page.getByTestId('curriculum-screen')).toBeVisible();

    // Assert YKS 2028 Maarif Modeli & default 11. Sınıf Maarif tab
    await expect(page.getByTestId('curriculum-system-badge')).toContainText(
      'YKS 2028 · Türkiye Yüzyılı Maarif Modeli',
    );
    await expect(page.getByTestId('stage-tab-11')).toHaveAttribute('aria-selected', 'true');

    // Verify 11. Sınıf Maarif topics across Matematik, Fizik, Kimya, Biyoloji
    await expect(page.getByTestId('topic-row-maarif-11-mat-ustel-fonksiyonlar')).toBeVisible();
    await expect(page.getByTestId('topic-row-maarif-11-mat-logaritma')).toBeVisible();
    await expect(page.getByTestId('topic-row-ayt-fiz-11-newton-ivmeli')).toBeVisible();
    await expect(page.getByText('Ünite 1: Kuvvet ve Hareket').first()).toBeVisible();
    await expect(page.getByTestId('topic-row-ayt-kim-11-modern-atom')).toBeVisible();
    await expect(page.getByText('Tema 1: Modern Atom Teorisi').first()).toBeVisible();
    await expect(page.getByTestId('topic-row-ayt-bio-11-sinir-endokrin-duyu')).toBeVisible();
    await expect(page.getByText('Tema 1: İnsan Fizyolojisi').first()).toBeVisible();

    // Verify TYT (YKS 2028) tab
    await page.getByTestId('stage-tab-tyt').click();
    await expect(page.getByTestId('stage-tab-tyt')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('topic-row-tyt-turkce-paragraf')).toBeVisible();

    // Return to 11. Sınıf Maarif and toggle Logaritma to Tamamlandı
    await page.getByTestId('stage-tab-11').click();
    await expect(page.getByTestId('kpi-tamamlandi')).toHaveText('0');
    await page.getByTestId('topic-status-maarif-11-mat-logaritma-tamamlandi').click();
    await expect(page.getByTestId('topic-status-maarif-11-mat-logaritma')).toHaveAttribute(
      'data-status',
      'tamamlandi',
    );
    await expect(page.getByTestId('kpi-tamamlandi')).toHaveText('1');

    // Switch to Eksiklerim tab -> completed topic must be filtered out while missing topics remain
    await page.getByTestId('stage-tab-missing').click();
    await expect(page.getByTestId('curriculum-missing-banner')).toBeVisible();
    await expect(page.getByTestId('topic-row-maarif-11-mat-logaritma')).toHaveCount(0);
    await expect(page.getByTestId('topic-row-maarif-11-mat-ustel-fonksiyonlar')).toBeVisible();

    // Open Basit Tekrar quiz on Üstel Fonksiyonlar -> complete all questions -> assert summary + BadgeUpgradeModal
    await page.getByTestId('stage-tab-11').click();
    await page.getByTestId('quiz-easy-maarif-11-mat-ustel-fonksiyonlar').click();
    const easyRun = await completeOpenTopicQuiz(page);
    expect(easyRun.count).toBeGreaterThanOrEqual(3);

    // First qualifying activity of the day MUST pop BadgeUpgradeModal automatically!
    const badgeModal = page.getByTestId('badge-upgrade-modal');
    await expect(badgeModal).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('streak-upgrade-count')).toContainText('1');
    await page.getByTestId('streak-upgrade-close-btn').click();
    await expect(badgeModal).toBeHidden();

    // Close quiz summary modal cleanly
    await page.getByRole('button', { name: 'Kapat', exact: true }).click();
    await expect(page.getByTestId('topic-quiz-modal')).toBeHidden();
    await expect(page.getByTestId('topic-easy-score-maarif-11-mat-ustel-fonksiyonlar')).toBeVisible();

    // Open Zor Sorular quiz on Üstel Fonksiyonlar -> verify solution & trap note + NO second badge modal
    await page.getByTestId('quiz-hard-maarif-11-mat-ustel-fonksiyonlar').click();
    const hardRun = await completeOpenTopicQuiz(page);
    expect(hardRun.count).toBeGreaterThanOrEqual(3);
    expect(hardRun.sawTrapNote).toBe(true);

    // Second qualifying activity on the same day must NOT re-open BadgeUpgradeModal
    await page.waitForTimeout(350);
    await expect(badgeModal).toHaveCount(0);

    await page.getByRole('button', { name: 'Kapat', exact: true }).click();
    await expect(page.getByTestId('topic-hard-score-maarif-11-mat-ustel-fonksiyonlar')).toBeVisible();

    await assertNoHorizontalOverflow(page, 'V4-2 curriculum');
    guard.assertClean('V4-2');
  });

  test('V4-3: Special Milestone Badge Evolution (9→10 Bronz Alev & 29→30 Gümüş Pusula) + StreakBadgesSheet', async ({
    page,
  }) => {
    const guard = attachErrorGuard(page);

    await completeMaarifOnboardingDirect(page);
    const yesterday = await getLocalDateKeyOffset(page, -1);

    // Seed streakState = 9 days ending yesterday in IndexedDB (db.kv)
    const seed9: StreakStateSeed = {
      currentStreak: 9,
      longestStreak: 9,
      lastActiveDate: yesterday,
      lastCelebratedDate: yesterday,
      unlockedMilestones: [],
      shieldWeekKey: null,
      shieldUsedThisWeek: false,
      shieldUsedDates: [],
      totalActiveDays: 9,
    };
    await putKvRecord(page, 'streakState', seed9);

    // Navigate to #/planner, create two quick daily blocks so we can trigger 9->10 and 29->30 natively
    await page.goto('/#/planner');
    await expect(page.getByTestId('planner-screen')).toBeVisible();

    await page.getByTestId('add-plan-block-btn').click();
    await page.getByTestId('plan-block-day-select').selectOption('-1');
    await page.getByTestId('plan-block-title-input').fill('Seri Test Bloğu 1');
    await page.getByTestId('plan-block-save-btn').click();

    await page.getByTestId('add-plan-block-btn').click();
    await page.getByTestId('plan-block-day-select').selectOption('-1');
    await page.getByTestId('plan-block-title-input').fill('Seri Test Bloğu 2');
    await page.getByTestId('plan-block-save-btn').click();

    // Check off block 1 -> real 9 -> 10 transition (Bronz Alev)
    const checks = page.locator('[data-testid^="plan-check-"]');
    await expect(checks).toHaveCount(2);
    await checks.nth(0).click();

    const modal10 = page.locator(
      '[data-testid="badge-upgrade-modal"][data-special-upgrade="true"][data-milestone="10"]',
    );
    await expect(modal10).toBeVisible({ timeout: 10_000 });
    await expect(modal10).toContainText('Bronz Alev');
    await expect(page.getByTestId('streak-milestone-leap')).toContainText('9');
    await expect(page.getByTestId('streak-milestone-leap')).toContainText('10 gün');

    // Wait for Stage 2 evolved state
    await expect(modal10.locator('.qm-streak-stage[data-stage="evolved"]')).toBeVisible({
      timeout: 5_000,
    });
    await expect(page.getByTestId('streak-upgrade-count')).toContainText('10');

    await page.getByTestId('streak-upgrade-close-btn').click();
    await expect(modal10).toBeHidden();

    // Seed streakState = 29 days ending yesterday and check off block 2 -> real 29 -> 30 transition (Gümüş Pusula)
    const seed29: StreakStateSeed = {
      currentStreak: 29,
      longestStreak: 29,
      lastActiveDate: yesterday,
      lastCelebratedDate: yesterday,
      unlockedMilestones: [10],
      shieldWeekKey: null,
      shieldUsedThisWeek: false,
      shieldUsedDates: [],
      totalActiveDays: 29,
    };
    await putKvRecord(page, 'streakState', seed29);
    await checks.nth(1).click();

    const modal30 = page.locator(
      '[data-testid="badge-upgrade-modal"][data-special-upgrade="true"][data-milestone="30"]',
    );
    await expect(modal30).toBeVisible({ timeout: 10_000 });
    await expect(modal30).toContainText('Gümüş Pusula');
    await expect(page.getByTestId('streak-milestone-leap')).toContainText('29');
    await expect(page.getByTestId('streak-milestone-leap')).toContainText('30 gün');
    await expect(modal30.locator('.qm-streak-stage[data-stage="evolved"]')).toBeVisible({
      timeout: 5_000,
    });
    await page.getByTestId('streak-upgrade-close-btn').click();
    await expect(modal30).toBeHidden();

    // Navigate to Home -> open StreakBadgesSheet via home-streak-pill
    await page.goto('/#/review');
    const streakPill = page.getByTestId('home-streak-pill');
    await expect(streakPill).toBeVisible();
    await expect(streakPill).toContainText('30 gün');
    await streakPill.click();

    const sheet = page.getByTestId('streak-badges-sheet');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('sheet-current-streak')).toContainText('30 gün seri');

    // Assert all 6 milestones (10, 30, 50, 100, 150, 200) + unlock states
    for (const m of [10, 30, 50, 100, 150, 200]) {
      const tile = page.getByTestId(`streak-badge-card-${m}`);
      await expect(tile).toBeVisible();
      await expect(tile).toHaveAttribute('data-unlocked', m <= 30 ? 'true' : 'false');
    }

    // Assert Weekly Streak Shield status
    await expect(page.getByTestId('streak-shield-status')).toContainText(
      'Haftalık Seri Kalkanı: Aktif (1/1)',
    );

    await assertNoHorizontalOverflow(page, 'V4-3 streak badges sheet');
    guard.assertClean('V4-3');
  });

  test('V4-4: Custom Study Schedule Builder + Daily Compliance + Subject Study Stopwatch & Breakdown (#/planner)', async ({
    page,
  }) => {
    const guard = attachErrorGuard(page);

    await completeMaarifOnboardingDirect(page);
    await page.goto('/#/planner');
    await expect(page.getByTestId('planner-screen')).toBeVisible();

    // Create custom study block: Her Gün, AYT Matematik, 45 dk, "Logaritma Tekrar"
    await page.getByTestId('add-plan-block-btn').click();
    await page.getByTestId('plan-block-day-select').selectOption('-1');
    await page.getByTestId('plan-block-duration-input').fill('45');
    await page.getByTestId('plan-block-subject-select').selectOption('ayt-mat');
    await page.getByTestId('plan-block-title-input').fill('Logaritma Tekrar');
    await page.getByTestId('plan-block-save-btn').click();

    const complianceCard = page.getByTestId('today-compliance-card');
    await expect(complianceCard).toContainText('Logaritma Tekrar');
    await expect(page.getByTestId('daily-compliance-pct')).toContainText('%0 uyum');

    // Check off block in Bugünün Programı -> assert BadgeUpgradeModal + 100% compliance
    await page.locator('[data-testid^="plan-check-"]').first().click();

    // First qualifying activity of the day opens BadgeUpgradeModal; wait and close cleanly
    const badgeModal = page.getByTestId('badge-upgrade-modal');
    await expect(badgeModal).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('streak-upgrade-close-btn').click();
    await expect(badgeModal).toBeHidden();

    await expect(page.getByTestId('daily-compliance-pct')).toContainText('%100 uyum');
    await expect(page.getByTestId('daily-compliance-pct')).toContainText('1/1 blok tamamlandı');

    // Switch to Ders Kronometresi tab
    await page.getByRole('radio', { name: 'Ders Kronometresi' }).click();
    await expect(page.getByTestId('stopwatch-display')).toHaveText('00:00:00');

    // Select AYT Matematik, start stopwatch, verify tick, pause
    await page.getByTestId('stopwatch-subject-select').selectOption('ayt-mat');
    await page.getByTestId('stopwatch-label-input').fill('Logaritma soru çözümü');
    await page.getByTestId('stopwatch-start-btn').click();
    await expect(page.getByTestId('stopwatch-pause-btn')).toBeVisible();
    await expect(page.getByTestId('stopwatch-live-badge')).toBeVisible();

    await page.waitForTimeout(1_300);
    await page.getByTestId('stopwatch-pause-btn').click();
    const pausedTime = await page.getByTestId('stopwatch-display').innerText();
    expect(pausedTime).not.toBe('00:00:00');

    // Save short timed session
    await page.getByTestId('stopwatch-save-btn').click();
    await expect(page.getByTestId('stopwatch-display')).toHaveText('00:00:00');

    // Add manual 35 dk study log for AYT Matematik
    await page.getByTestId('manual-study-toggle').click();
    await page.getByTestId('manual-subject-select').selectOption('ayt-mat');
    await page.getByTestId('manual-minutes-input').fill('35');
    await page.getByTestId('manual-label-input').fill('Logaritma fasikül tekrar');
    await page.getByTestId('manual-submit-btn').click();

    // Assert daily-subject-breakdown shows AYT Matematik and accurate duration
    const breakdown = page.getByTestId('daily-subject-breakdown');
    await expect(breakdown).toContainText('AYT · Matematik');
    await expect(breakdown).toContainText('35 dk');
    await expect(page.getByTestId('stopwatch-today-total')).toContainText('35 dk');

    await assertNoHorizontalOverflow(page, 'V4-4 planner stopwatch');
    guard.assertClean('V4-4');
  });

  test('V4-5: Calm Dismissible Community/Blog Banner + Settings v4 Controls', async ({ page }) => {
    const guard = attachErrorGuard(page);

    await completeMaarifOnboardingDirect(page);
    await page.goto('/#/review');

    // Verify community banner renders on #/review
    const banner = page.getByTestId('community-banner');
    await expect(banner).toBeVisible();

    // Dismiss banner -> reload -> verify stays dismissed
    await page.getByTestId('community-banner-dismiss').click();
    await expect(banner).toBeHidden();

    await page.reload();
    await expect(page.getByTestId('home-streak-pill')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(banner).toHaveCount(0);

    // Open #/settings -> verify YKS Year / Maarif-Klasik switcher, Streak Reminders, Tour, Restore Banner
    await page.goto('/#/settings');
    await expect(page.getByRole('heading', { name: 'Ayarlar', exact: true })).toBeVisible();

    const currCard = page.getByTestId('settings-curriculum-card');
    await expect(currCard).toBeVisible();
    await expect(page.getByTestId('settings-active-curriculum-badge')).toContainText('Maarif');

    // Switch curriculum override to Klasik MEB and back to Otomatik Algıla
    await currCard.getByRole('radio', { name: 'Klasik MEB' }).click();
    await expect(page.getByTestId('settings-active-curriculum-badge')).toContainText('Klasik');
    await currCard.getByRole('radio', { name: 'Otomatik Algıla' }).click();
    await expect(page.getByTestId('settings-active-curriculum-badge')).toContainText('Maarif');

    // Verify Streak Reminder controls
    const reminderCard = page.getByTestId('settings-streak-reminders-card');
    await expect(reminderCard).toBeVisible();
    await expect(
      reminderCard.getByRole('switch', { name: /Günlük seri & motivasyon hatırlatıcısı/i }),
    ).toBeVisible();
    await expect(reminderCard.locator('#qm-settings-rem-time')).toBeVisible();
    await expect(reminderCard.getByRole('radio', { name: 'Sakin' })).toBeVisible();
    await expect(reminderCard.getByRole('radio', { name: 'Enerjik' })).toBeVisible();
    await expect(page.getByTestId('send-test-notification-btn')).toBeVisible();

    // Verify "Uygulama Turunu Başlat" & "Topluluk Bannerını Göster"
    await expect(page.getByTestId('settings-start-tour-btn')).toContainText(
      'Uygulama Turunu Başlat',
    );
    const restoreBtn = page.getByTestId('settings-restore-banner-btn');
    await expect(restoreBtn).toContainText('Topluluk Bannerını Göster');
    await restoreBtn.click();

    await page.goto('/#/review');
    await expect(page.getByTestId('community-banner')).toBeVisible();

    await assertNoHorizontalOverflow(page, 'V4-5 settings & banner');
    guard.assertClean('V4-5');
  });

  test('V4-6: Visual Audit Screenshots (Light & Dark × Desktop 1440×900 & Pixel-7 412×915)', async ({
    browser,
  }) => {
    const { fs, path } = await loadNode();
    fs.mkdirSync(V4_SHOTS_DIR, { recursive: true });

    // -------------------------------------------------------------------------
    // Phase A: Fresh Onboarding (Maarif) + Interactive App Tour screenshots
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const guard = attachErrorGuard(page);

      await page.goto('/');
      await expect(page.getByText("Questmark'a Hoş Geldin")).toBeVisible();
      await page.getByTestId('onboarding-year-2028').click();
      await expect(page.getByTestId('onboarding-curriculum-detected')).toContainText(
        'Türkiye Yüzyılı Maarif Modeli',
      );
      await page.waitForTimeout(200);
      await assertNoHorizontalOverflow(page, '11-onboarding-maarif');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '11-onboarding-maarif.png'),
        fullPage: false,
      });

      // Step through to Start Tour & capture Step 2 (Konular & Testler spotlight)
      await page.getByRole('button', { name: 'Devam' }).click();
      await page.getByRole('button', { name: 'Devam' }).click();
      await page.getByTestId('onboarding-start-tour').click();
      await expect(page.getByTestId('app-tour')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('tour-next-btn').click();
      await expect(page.getByTestId('tour-step-progress')).toContainText('2 / 6');
      await page.waitForTimeout(350);
      await assertNoHorizontalOverflow(page, '12-app-tour-step');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '12-app-tour-step.png'),
        fullPage: false,
      });

      guard.assertClean('V4-6 Phase A');
      await context.close();
    }

    // -------------------------------------------------------------------------
    // Phase B: Populated Desktop 1440×900 (Light & Dark) Screenshots
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const guard = attachErrorGuard(page);

      // Seed demo data via onboarding selecting YKS 2028 Maarif
      await page.goto('/');
      await expect(page.getByText("Questmark'a Hoş Geldin")).toBeVisible();
      await page.getByTestId('onboarding-year-2028').click();
      await page.getByRole('button', { name: 'Devam' }).click();
      await page.getByRole('button', { name: 'Devam' }).click();
      await page.getByRole('button', { name: 'Örnek verilerle dene', exact: true }).click();
      await expect(page.getByTestId('preset-due')).toBeVisible({ timeout: 20_000 });

      // Seed realistic 12-day active streak so Home pill & Badges sheet look authentic
      const today = await getLocalDateKeyOffset(page, 0);
      const activeStreak12: StreakStateSeed = {
        currentStreak: 12,
        longestStreak: 12,
        lastActiveDate: today,
        lastCelebratedDate: today,
        unlockedMilestones: [10],
        shieldWeekKey: null,
        shieldUsedThisWeek: false,
        shieldUsedDates: [],
        totalActiveDays: 12,
      };
      await putKvRecord(page, 'streakState', activeStreak12);
      await page.reload();
      await expect(page.getByTestId('home-streak-pill')).toContainText('12 gün');
      await page.waitForTimeout(250);

      // 01: Home Light Desktop
      await assertNoHorizontalOverflow(page, '01-home-light-desktop');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '01-home-light-desktop.png'),
        fullPage: false,
      });

      // 08: Streak Badges Sheet (Light Desktop)
      await page.getByTestId('home-streak-pill').click();
      await expect(page.getByTestId('streak-badges-sheet')).toBeVisible();
      await page.waitForTimeout(300);
      await assertNoHorizontalOverflow(page, '08-streak-badges-sheet');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '08-streak-badges-sheet.png'),
        fullPage: false,
      });

      // 07: Badge Upgrade Modal — Special Milestone 10 (Bronz Alev evolved Stage 2)
      await page.getByTestId('preview-milestone-10').click();
      const milestone10Modal = page.locator(
        '[data-testid="badge-upgrade-modal"][data-special-upgrade="true"][data-milestone="10"]',
      );
      await expect(milestone10Modal).toBeVisible();
      // Wait past Stage 1 charging (650ms) into full Stage 2 evolved Bronz Alev shield + starburst
      await page.waitForTimeout(900);
      await expect(milestone10Modal.locator('.qm-streak-stage[data-stage="evolved"]')).toBeVisible({
        timeout: 5_000,
      });
      await expect(milestone10Modal.getByTestId('streak-upgrade-count')).toContainText('10');
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, '07-badge-upgrade-milestone10');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '07-badge-upgrade-milestone10.png'),
        fullPage: false,
      });
      await page.getByTestId('streak-upgrade-close-btn').click();
      await expect(milestone10Modal).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('streak-badges-sheet')).toBeHidden();

      // 04: Curriculum Maarif Light (mark 2 realistic statuses, scroll to top for Hero KPI framing)
      await page.goto('/#/curriculum');
      await expect(page.getByTestId('curriculum-screen')).toBeVisible();
      await page.getByTestId('topic-status-maarif-11-mat-logaritma-tamamlandi').click();
      await page.getByTestId('topic-status-maarif-11-mat-ustel-fonksiyonlar-calisiliyor').click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, '04-curriculum-maarif-light');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '04-curriculum-maarif-light.png'),
        fullPage: false,
      });

      // 06: Topic Quiz Hard Modal with Q1 answered showing solution & trap note in full
      await page.getByTestId('quiz-hard-maarif-11-mat-ustel-fonksiyonlar').click();
      await expect(page.getByTestId('topic-quiz-modal')).toBeVisible();
      await page.getByTestId('quiz-choice-2').click();
      const quizFeedback = page.getByTestId('quiz-feedback');
      await expect(quizFeedback).toBeVisible();
      await quizFeedback.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, '06-topic-quiz-hard');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '06-topic-quiz-hard.png'),
        fullPage: false,
      });
      await page.getByRole('button', { name: 'Testi kapat' }).click();
      await expect(page.getByTestId('topic-quiz-modal')).toBeHidden();

      // 09: Planner Schedule Light (load Maarif 11 starter template & check off first block)
      await page.goto('/#/planner');
      await expect(page.getByTestId('planner-screen')).toBeVisible();
      await page.getByTestId('template-maarif-11-balanced').click();
      await expect(page.locator('[data-testid^="plan-check-"]').first()).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-testid^="plan-check-"]').first().click();
      await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 6_000 }).catch(() => {});
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
      await assertNoHorizontalOverflow(page, '09-planner-schedule-light');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '09-planner-schedule-light.png'),
        fullPage: false,
      });

      // Add two realistic study logs on Stopwatch tab before switching to Dark theme
      await page.getByRole('radio', { name: 'Ders Kronometresi' }).click();
      await page.getByTestId('manual-study-toggle').click();
      await page.getByTestId('manual-subject-select').selectOption('ayt-mat');
      await page.getByTestId('manual-minutes-input').fill('55');
      await page.getByTestId('manual-label-input').fill('Logaritma + Trigonometri tekrar');
      await page.getByTestId('manual-submit-btn').click();

      await page.getByTestId('manual-study-toggle').click();
      await page.getByTestId('manual-subject-select').selectOption('ayt-fiz');
      await page.getByTestId('manual-minutes-input').fill('35');
      await page.getByTestId('manual-label-input').fill('Kuvvet ve Hareket deneme analizi');
      await page.getByTestId('manual-submit-btn').click();

      await expect(page.getByTestId('daily-subject-breakdown')).toContainText('1 sa 30 dk');

      // Switch to Dark Theme via Settings & let toasts settle cleanly
      await setThemeViaSettings(page, 'dark');
      await expect(page.locator('.qm-toast')).toHaveCount(0, { timeout: 6_000 }).catch(() => {});

      // 02: Home Dark Desktop
      await page.goto('/#/review');
      await expect(page.getByTestId('home-streak-pill')).toBeVisible();
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, '02-home-dark-desktop');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '02-home-dark-desktop.png'),
        fullPage: false,
      });

      // 05: Curriculum Maarif Dark
      await page.goto('/#/curriculum');
      await expect(page.getByTestId('curriculum-screen')).toBeVisible();
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, '05-curriculum-maarif-dark');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '05-curriculum-maarif-dark.png'),
        fullPage: false,
      });

      // 10: Planner Stopwatch Dark
      await page.goto('/#/planner?tab=stopwatch');
      await expect(page.getByTestId('daily-subject-breakdown')).toBeVisible();
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, '10-planner-stopwatch-dark');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '10-planner-stopwatch-dark.png'),
        fullPage: false,
      });

      guard.assertClean('V4-6 Phase B');
      await context.close();
    }

    // -------------------------------------------------------------------------
    // Phase C: Pixel-7 Mobile 412×915 (Light & Dark overflow audit + Home Light Mobile shot)
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({
        viewport: { width: 412, height: 915 },
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      const guard = attachErrorGuard(page);

      await completeOnboardingWithSeed(page);
      const today = await getLocalDateKeyOffset(page, 0);
      await putKvRecord(page, 'streakState', {
        currentStreak: 12,
        longestStreak: 12,
        lastActiveDate: today,
        lastCelebratedDate: today,
        unlockedMilestones: [10],
        shieldWeekKey: null,
        shieldUsedThisWeek: false,
        shieldUsedDates: [],
        totalActiveDays: 12,
      } satisfies StreakStateSeed);

      await page.reload();
      await expect(page.getByTestId('home-streak-pill')).toContainText('12 gün');
      await page.waitForTimeout(250);

      // 03: Home Light Mobile (412×915)
      await assertNoHorizontalOverflow(page, '03-home-light-mobile');
      await page.screenshot({
        path: path.join(V4_SHOTS_DIR, '03-home-light-mobile.png'),
        fullPage: false,
      });

      // Verify zero horizontal overflow across key v4 routes on mobile (Light & Dark)
      for (const route of ['/#/curriculum', '/#/planner', '/#/planner?tab=stopwatch', '/#/settings']) {
        await page.goto(route);
        await page.waitForTimeout(200);
        await assertNoHorizontalOverflow(page, `mobile-light ${route}`);
      }

      await setThemeViaSettings(page, 'dark');
      for (const route of ['/#/review', '/#/curriculum', '/#/planner', '/#/planner?tab=stopwatch']) {
        await page.goto(route);
        await page.waitForTimeout(200);
        await assertNoHorizontalOverflow(page, `mobile-dark ${route}`);
      }

      guard.assertClean('V4-6 Phase C');
      await context.close();
    }

    // Assert all 12 required screenshots exist and are non-empty PNGs
    const expectedFiles = [
      '01-home-light-desktop.png',
      '02-home-dark-desktop.png',
      '03-home-light-mobile.png',
      '04-curriculum-maarif-light.png',
      '05-curriculum-maarif-dark.png',
      '06-topic-quiz-hard.png',
      '07-badge-upgrade-milestone10.png',
      '08-streak-badges-sheet.png',
      '09-planner-schedule-light.png',
      '10-planner-stopwatch-dark.png',
      '11-onboarding-maarif.png',
      '12-app-tour-step.png',
    ];
    for (const file of expectedFiles) {
      const fullPath = path.join(V4_SHOTS_DIR, file);
      expect(fs.existsSync(fullPath), `Missing screenshot ${file}`).toBe(true);
      expect(fs.statSync(fullPath).size, `Empty screenshot ${file}`).toBeGreaterThan(5_000);
    }
  });
});
