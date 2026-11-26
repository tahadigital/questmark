import { defineConfig } from '@playwright/test';

const QA_PORT = 4174;
const QA_BASE_URL = `http://127.0.0.1:${QA_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    channel: 'chrome',
    baseURL: QA_BASE_URL,
    acceptDownloads: true,
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `pnpm exec vite preview --outDir /tmp/qm-dist-qa --host 127.0.0.1 --port ${QA_PORT} --strictPort`,
    url: QA_BASE_URL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [
    {
      name: 'questmark-e2e',
      use: {
        channel: 'chrome',
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
});
