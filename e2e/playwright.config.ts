import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests for Eventora.
 *
 * Playwright starts two servers unless they are already running:
 * - the committed backend with `spring-boot:test-run` (a throwaway embedded PostgreSQL with the
 *   demo data), on E2E_API_PORT (default 8091), so a development database is never touched;
 * - the production build of the frontend, served by serve.mjs on E2E_WEB_PORT (default 4300),
 *   with /api passed to that backend.
 *
 * Locally, E2E_CHANNEL=msedge (or chrome) uses an installed browser instead of downloading one.
 * See docs/TESTING.md.
 */
const ci = !!process.env.CI;
const apiPort = Number(process.env.E2E_API_PORT ?? 8091);
const webPort = Number(process.env.E2E_WEB_PORT ?? 4300);
const baseURL = `http://127.0.0.1:${webPort}`;
const channel = process.env.E2E_CHANNEL || undefined;
// With a path, so Windows finds it even when it doesn't search the current folder for programs.
const mvnw = process.platform === 'win32' ? '.\\mvnw.cmd' : './mvnw';

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: Number(process.env.E2E_WORKERS ?? 1),
  reporter: ci ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    channel,
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    // The service worker is tested on its own; elsewhere it would only add caching between tests.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1280, height: 800 } },
      grepInvert: /@mobile-only/,
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], channel },
      grep: /@mobile/,
    },
  ],
  webServer: [
    {
      name: 'backend',
      command: `${mvnw} -B -ntp -q spring-boot:test-run`,
      cwd: '../backend',
      url: `http://127.0.0.1:${apiPort}/actuator/health`,
      // EVENTORA_AI_DAILY_LIMIT=0 keeps the AI assistant's model off, so the tests never call
      // Google even when a Gemini key is set on this machine (assistant.spec.ts).
      env: { SERVER_PORT: String(apiPort), EVENTORA_AI_DAILY_LIMIT: '0', MAVEN_OPTS: process.env.MAVEN_OPTS ?? '-Xmx384m' },
      timeout: 300_000,
      reuseExistingServer: !ci,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      name: 'frontend',
      command: 'node serve.mjs',
      url: baseURL,
      env: { E2E_WEB_PORT: String(webPort), E2E_API_PORT: String(apiPort) },
      timeout: 180_000,
      reuseExistingServer: !ci,
      stdout: 'pipe',
      stderr: 'pipe',
    },
  ],
});
