import { expect, type Page } from '@playwright/test';

export interface NodeFsLike {
  readFileSync(path: string): Uint8Array;
  writeFileSync(path: string, data: Uint8Array): void;
  statSync(path: string): { size: number };
  existsSync(path: string): boolean;
  mkdirSync(path: string, opts?: { recursive?: boolean }): void;
  mkdtempSync(prefix: string): string;
  rmSync(path: string, opts?: { recursive?: boolean; force?: boolean }): void;
}

export interface NodePathLike {
  join(...parts: string[]): string;
  resolve(...parts: string[]): string;
  dirname(p: string): string;
}

export interface NodeOsLike {
  tmpdir(): string;
}

export interface NodeChildProcessLike {
  execFileSync(
    file: string,
    args: string[],
    opts: { encoding: 'utf8'; env?: Record<string, string | undefined> },
  ): string;
}

export interface NodeBuiltins {
  fs: NodeFsLike;
  path: NodePathLike;
  os: NodeOsLike;
  cp: NodeChildProcessLike;
  env: Record<string, string | undefined>;
}

export async function loadNode(): Promise<NodeBuiltins> {
  const dyn = (m: string) => import(/* @vite-ignore */ m);
  const [fsMod, pathMod, osMod, cpMod] = await Promise.all([
    dyn('node:fs'),
    dyn('node:path'),
    dyn('node:os'),
    dyn('node:child_process'),
  ]);
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
    .process;
  return {
    fs: fsMod as NodeFsLike,
    path: pathMod as NodePathLike,
    os: osMod as NodeOsLike,
    cp: cpMod as NodeChildProcessLike,
    env: proc?.env ?? {},
  };
}

export const WEB_ROOT = '/Users/tahay/Documents/projelerim/Questmark/web';
export const FIXTURES_DIR = `${WEB_ROOT}/tests/fixtures`;
export const SCREENSHOTS_DIR = `${WEB_ROOT}/tests/e2e/screenshots`;
export const DEFAULT_POPPLER_ROOT =
  '/Users/tahay/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler';

export interface ErrorGuard {
  consoleErrors: string[];
  pageErrors: string[];
  assertClean(contextLabel?: string): void;
}

/**
 * Attaches strict console.error & uncaught pageerror listeners to a Playwright page.
 */
export function attachErrorGuard(page: Page): ErrorGuard {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedUrls: string[] = [];

  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedUrls.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const detail = failedUrls.length > 0 ? ` [HTTP: ${failedUrls.join(', ')}]` : '';
      consoleErrors.push(`${msg.text()}${detail}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(`${err.name}: ${err.message}\n${err.stack ?? ''}`);
  });

  return {
    consoleErrors,
    pageErrors,
    assertClean(contextLabel = 'test') {
      expect(
        pageErrors,
        `[${contextLabel}] Uncaught pageerror(s):\n${pageErrors.join('\n---\n')}`,
      ).toEqual([]);
      expect(
        consoleErrors,
        `[${contextLabel}] console.error(s):\n${consoleErrors.join('\n---\n')}`,
      ).toEqual([]);
    },
  };
}

/**
 * Fresh context flow: open app, step through 3 onboarding slides, click "Örnek Veri".
 */
export async function completeOnboardingWithSeed(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('onboarding-year-2027')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('1 / 3')).toBeVisible();

  await page.getByRole('button', { name: 'Devam' }).click();
  await expect(page.getByText('2 / 3')).toBeVisible();

  await page.getByRole('button', { name: 'Devam' }).click();
  await expect(page.getByText('3 / 3')).toBeVisible();

  await page.getByRole('button', { name: /Örnek Veri|Örnek verilerle dene/i }).click();

  // Wait for onboarding modal to close and review home to render with seeded cards
  await expect(page.getByTestId('onboarding-finish-direct')).toBeHidden({ timeout: 20_000 });
  await expect(page.getByTestId('preset-due')).toBeVisible({ timeout: 20_000 });
}

/**
 * Fresh context flow: skip onboarding without loading seed data.
 */
export async function skipOnboardingEmpty(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('onboarding-year-2027')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Atla' }).click();
  await expect(page.getByTestId('onboarding-year-2027')).toBeHidden({ timeout: 15_000 });
}

/**
 * Switch theme cleanly via Personalize screen (/account/personalize) and verify html[data-theme].
 */
export async function setThemeViaSettings(page: Page, mode: 'light' | 'dark'): Promise<void> {
  await page.goto('/#/account/personalize');
  await expect(page.getByTestId('personalize-screen')).toBeVisible();
  const label = mode === 'dark' ? 'Karanlık' : 'Aydınlık';
  await page.getByTestId('personalize-theme').getByRole('radio', { name: label }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
}

export interface QuestmarkDbSnapshot {
  questions: Array<{
    id: string;
    exam: string;
    subjectId: string;
    topicId: string | null;
    intent: string;
    denemeId: string | null;
    questionNo: number | null;
    correctAnswer: string | null;
    note: string;
    aiNote: string;
    goldenRule?: string;
    audioNoteId: string | null;
    bookmarked: number;
    errorTypes: string[];
    deletedAt: number | null;
    mastery: {
      lastUnderstanding: string | null;
      lastOutcome: string | null;
      blindSpotDueAt: number | null;
      blindSpotChecks: number;
      blindSpotCatches: number;
    };
  }>;
  denemeler: Array<{ id: string; name: string; exam: string; deletedAt: number | null }>;
  reviewLogs: Array<{ id: string; questionId: string; outcome: string; isBlindSpot: number }>;
  errorLog: Array<{ id: string; questionId: string; errorType: string; note: string }>;
  books: Array<{ id: string; title: string; deletedAt: number | null }>;
  miniExams: Array<{
    id: string;
    title: string;
    examType: string;
    questionIds: string[];
    choices: Record<string, string | null>;
    timeLimitSec: number;
    elapsedSec: number;
    correctCount: number;
    wrongCount: number;
    blankCount: number;
    net: number;
    wrongQuestionIds: string[];
    createdAt: number;
    deletedAt: number | null;
  }>;
  gameScores: Array<{
    id: string;
    mode: string;
    score: number;
    accuracy: number;
    bestStreak: number;
    totalCards: number;
    durationSec: number;
    detail?: string;
    createdAt: number;
  }>;
  focusSessions: Array<{
    id: string;
    preset: string;
    label: string;
    plannedMin: number;
    actualSec: number;
    subjectId?: string;
    completed: boolean;
    completedAt: number;
  }>;
  kv: Array<{ key: string; value: unknown }>;
  blobsMeta: Array<{ id: string; kind: string; mime: string; size: number }>;
  blobsCount: number;
}

/**
 * Reads live record counts & details straight from Questmark's IndexedDB ("questmark-db").
 */
export async function readQuestmarkDb(page: Page): Promise<QuestmarkDbSnapshot> {
  return (await page.evaluate(async () => {
    const openReq = indexedDB.open('questmark-db');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      openReq.onsuccess = () => resolve(openReq.result);
      openReq.onerror = () => reject(openReq.error);
    });

    const hasStore = (name: string) => db.objectStoreNames.contains(name);

    const readAll = <T>(storeName: string): Promise<T[]> => {
      if (!hasStore(storeName)) return Promise.resolve([]);
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result as T[]);
        req.onerror = () => reject(req.error);
      });
    };

    const readBlobsMeta = (): Promise<Array<{ id: string; kind: string; mime: string; size: number }>> => {
      if (!hasStore('blobs')) return Promise.resolve([]);
      return new Promise((resolve, reject) => {
        const tx = db.transaction('blobs', 'readonly');
        const req = tx.objectStore('blobs').getAll();
        req.onsuccess = () => {
          const rows = req.result as Array<{
            id: string;
            kind: string;
            mime: string;
            size?: number;
            data?: Blob;
          }>;
          resolve(
            rows.map((r) => ({
              id: r.id,
              kind: r.kind,
              mime: r.mime,
              size: typeof r.size === 'number' ? r.size : (r.data?.size ?? 0),
            })),
          );
        };
        req.onerror = () => reject(req.error);
      });
    };

    const [
      questions,
      denemeler,
      reviewLogs,
      errorLog,
      books,
      miniExams,
      gameScores,
      focusSessions,
      kv,
      blobsMeta,
    ] = await Promise.all([
      readAll<Record<string, unknown>>('questions'),
      readAll<Record<string, unknown>>('denemeler'),
      readAll<Record<string, unknown>>('reviewLogs'),
      readAll<Record<string, unknown>>('errorLog'),
      readAll<Record<string, unknown>>('books'),
      readAll<Record<string, unknown>>('miniExams'),
      readAll<Record<string, unknown>>('gameScores'),
      readAll<Record<string, unknown>>('focusSessions'),
      readAll<Record<string, unknown>>('kv'),
      readBlobsMeta(),
    ]);
    db.close();

    return {
      questions,
      denemeler,
      reviewLogs,
      errorLog,
      books,
      miniExams,
      gameScores,
      focusSessions,
      kv,
      blobsMeta,
      blobsCount: blobsMeta.length,
    };
  })) as QuestmarkDbSnapshot;
}

/**
 * Extracts text from a PDF file using cached Poppler pdftotext.
 */
export async function extractPdfTextWithPoppler(pdfPath: string): Promise<string> {
  const { fs, path, cp, env } = await loadNode();
  const popplerRoot = env.POPPLER || DEFAULT_POPPLER_ROOT;
  const candidateBins = [
    path.join(popplerRoot, 'bin/pdftotext'),
    path.join(popplerRoot, 'poppler/bin/pdftotext'),
  ];
  const pdftotextBin = candidateBins.find((p) => fs.existsSync(p));
  if (!pdftotextBin) {
    throw new Error(`Poppler pdftotext not found in ${candidateBins.join(' or ')}`);
  }
  const popplerLib = path.join(popplerRoot, 'poppler/lib');
  return cp.execFileSync(pdftotextBin, [pdfPath, '-'], {
    encoding: 'utf8',
    env: {
      ...env,
      DYLD_FALLBACK_LIBRARY_PATH: popplerLib,
    },
  });
}

/**
 * Performs a real horizontal drag across the active swipe card (>= 45% width).
 * Supports both mouse pointer drag and touch-emulated pointer drag.
 */
export async function dragSwipeCard(
  page: Page,
  direction: 'right' | 'left',
  mode: 'mouse' | 'touch' = 'mouse',
): Promise<void> {
  const card = page.getByTestId('active-swipe-card');
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  if (!box) throw new Error('active-swipe-card has no boundingBox');

  const startX = box.x + box.width * (direction === 'right' ? 0.3 : 0.7);
  const startY = box.y + box.height * 0.45;
  const deltaX = box.width * 0.48 * (direction === 'right' ? 1 : -1);
  const endX = startX + deltaX;

  if (mode === 'mouse') {
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(startX + (deltaX * i) / steps, startY);
      await page.waitForTimeout(12);
    }
    await page.mouse.up();
  } else {
    // Dispatch touch-typed PointerEvents with smooth incremental movement
    await card.evaluate(
      async (el, pts) => {
        const send = (type: string, x: number, y: number, buttons: number) => {
          el.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 42,
              pointerType: 'touch',
              isPrimary: true,
              clientX: x,
              clientY: y,
              buttons,
              pressure: buttons ? 0.5 : 0,
            }),
          );
        };
        send('pointerdown', pts.startX, pts.startY, 1);
        const steps = 12;
        for (let i = 1; i <= steps; i++) {
          const x = pts.startX + ((pts.endX - pts.startX) * i) / steps;
          send('pointermove', x, pts.startY, 1);
          await new Promise((r) => setTimeout(r, 12));
        }
        send('pointerup', pts.endX, pts.startY, 0);
      },
      { startX, startY, endX },
    );
  }
}
