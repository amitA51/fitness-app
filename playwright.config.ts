import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E configuration — SparkOS Fitness (Hebrew RTL PWA)
 *
 * Targets the production preview bundle (`npm run preview`).
 * Chromium-only to keep CI lightweight; mobile Pixel 5 project included
 * because this is a mobile-first PWA.
 *
 * Run locally:  npm run test:e2e
 * Debug:        npx playwright test --headed --debug
 * Reports:      npx playwright show-report
 */
export default defineConfig({
  testDir: './e2e',

  /* Visual-QA screenshot generators, scratch captures, and dedicated-port walk
     specs (coach-walk on :3153, trainee-walk on :3162) are manual review tools,
     not CI regression gates — they write PNGs to visual-qa/ or require a
     separately started dev server. Run any of them locally with
     `npx playwright test e2e/<name>.spec.ts`. */
  testIgnore: process.env.CI
    ? [
        '**/*-qa.spec.ts',
        '**/*-walk.spec.ts',
        '**/settings-s20.spec.ts',
        '**/switch-parity-s27.spec.ts',
      ]
    : [],

  /* A stray `test.only` must fail the build rather than silently skip the suite. */
  forbidOnly: !!process.env.CI,

  /* Maximum time for a single test to run (ms). */
  timeout: 30_000,

  /* Expect assertion timeout (ms). */
  expect: {
    timeout: 8_000,
  },

  /* Retry once on CI / first-run failure to reduce flakiness noise. */
  retries: 1,

  /* Run tests in parallel — safe because each test gets an isolated browser context. */
  fullyParallel: true,

  /* Reporter: HTML for interactive review + standard list for console. */
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],

  /* Global artifacts captured per test. */
  use: {
    /* PW_BASE_URL lets an isolated run use its own port, e.g. a worktree's
       `vite preview --port 3169` with PW_SKIP_WEBSERVER=1. */
    baseURL: process.env.PW_BASE_URL || 'http://localhost:4173',

    /* Per-action cap (click / fill / press / hover). Playwright's default is 0 =
       NO TIMEOUT, so a click on an element that never becomes actionable hangs
       the whole run in silence instead of failing. 15s is long enough for a cold
       React.lazy overlay chunk plus its spring entrance on a throttled machine,
       and half the 30s test timeout so the action fails FIRST — the error then
       names the locator that was stuck instead of just "test timed out". */
    actionTimeout: 15_000,

    /* Capture trace on the first retry (great for debugging failures). */
    trace: 'on-first-retry',

    /* Screenshot only when a test fails. */
    screenshot: 'only-on-failure',

    /* Video retained on failure. */
    video: 'retain-on-failure',

    /* Locale / timezone aligned with an Israeli user. */
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
  },

  /* Named browser projects. */
  projects: [
    {
      name: 'Desktop Chrome',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'Mobile Chrome (Pixel 5)',
      use: { ...devices['Pixel 5'] },
    },
  ],

  /* Spin up `npm run preview` automatically before running the suite.
   * reuseExistingServer: true lets developers keep a preview server running
   * manually and skip the startup time.
   * PW_SKIP_WEBSERVER=1 skips it for specs that bring their own server (the
   * coach walk runs against a dev server on 3153): the unused preview crashed
   * one run while starting and, once, outlived its runner and held the
   * caller's shell open. */
  webServer: process.env.PW_SKIP_WEBSERVER
    ? undefined
    : {
        command: 'npm run preview -- --port 4173',
        url: 'http://localhost:4173',
        // Locally this lets a developer keep a preview running; in CI it must always
        // start a fresh server against the freshly built bundle.
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        /* Show preview server stdout only on failure so output is quiet in CI. */
        stdout: 'ignore',
        stderr: 'pipe',
      },
});
