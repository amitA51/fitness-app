/**
 * COACH WALK — every coach screen, as a signed-in coach, against a faked backend.
 *
 * The coach screens need a signed-in account whose server role is 'coach', and
 * the live project may not be written to. fixtures/fakeSupabase.ts seeds that
 * session and answers every Supabase call from fixtures/coachFixtures.ts, so the
 * shipped app runs unchanged; only its network is canned.
 *
 * Each test opens one coach route, waits for its data, asserts there is no page
 * error and no Hebrew error banner, and writes a light and a dark full-page
 * screenshot to visual-qa/b48/T-153/<screen>-<light|dark>.png for review.
 * fake-supabase.log in the same folder lists every call; UNKNOWN lines are calls
 * the fixtures do not answer yet.
 *
 * Needs a dev server on 127.0.0.1:3153 (override with COACH_WALK_BASE_URL).
 * Set PW_SKIP_WEBSERVER=1 so playwright.config does not also start a preview.
 *   npx vite --port 3153 --strictPort --host 127.0.0.1
 *   npx playwright test e2e/coach-walk.spec.ts --project="Mobile Chrome (Pixel 5)" --global-timeout=600000
 */
import fs from 'node:fs';
import path from 'node:path';
import { type Page, test as base, expect } from '@playwright/test';
import { CLIENT, GROUP_ID } from './fixtures/coachFixtures';
import { type FakeSupabase, installFakeCoach } from './fixtures/fakeSupabase';

const BASE_URL = process.env.COACH_WALK_BASE_URL ?? 'http://127.0.0.1:3153';
// The walk empties this folder of PNGs first, so a later task points it at its
// own folder (COACH_WALK_OUT=visual-qa/b49/T-158) instead of wiping T-153's.
const OUT = process.env.COACH_WALK_OUT
  ? path.resolve(process.env.COACH_WALK_OUT)
  : path.join(process.cwd(), 'visual-qa', 'b48', 'T-153');
const LOG = path.join(OUT, 'fake-supabase.log');

/** Visible copy that means a screen failed: load errors and the error boundaries. */
const ERROR_COPY = /לא ניתן לטעון|משהו השתבש|אירעה שגיאה|טעינת ההודעות נכשלה/;

const test = base.extend<{ fake: FakeSupabase; pageErrors: string[] }>({
  fake: async ({ context }, use, testInfo) => {
    const fake = await installFakeCoach(context, { logFile: LOG, label: testInfo.title });
    await use(fake);
    if (fake.unknown.length > 0) {
      await testInfo.attach('unknown-calls', { body: fake.unknown.join('\n') });
    }
  },
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
    await use(errors);
  },
});

test.use({
  baseURL: BASE_URL,
  viewport: { width: 390, height: 844 },
  actionTimeout: 4_000,
  navigationTimeout: 15_000,
  // A service worker would answer fetches before page.route sees them.
  serviceWorkers: 'block',
});

// One worker, in order; a failure does not skip the rest. No retries, so a
// flaky screen shows up as a failure instead of hiding behind a second try.
test.describe.configure({ mode: 'default', retries: 0, timeout: 60_000 });

test.beforeAll(() => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const file of fs.readdirSync(OUT)) {
    if (file.endsWith('.png')) fs.rmSync(path.join(OUT, file));
  }
  fs.writeFileSync(LOG, `coach walk ${new Date().toISOString()}\n`);
});

/** Wait until the route's page shell is up and no skeleton is left. */
async function settle(page: Page): Promise<void> {
  await page.locator('h1').first().waitFor({ state: 'visible', timeout: 15_000 });
  await page
    .locator('[aria-busy="true"]')
    .first()
    .waitFor({ state: 'detached', timeout: 8_000 })
    .catch(() => {
      /* a skeleton that never goes away shows in the screenshot */
    });
  await page.waitForTimeout(500);
}

async function open(page: Page, route: string): Promise<void> {
  await page.goto(route);
  await settle(page);
  // CoachGuard bounces a non-coach to "/": landing anywhere else means the
  // fake session or the role read is broken, not the screen.
  expect(new URL(page.url()).pathname, 'stayed on the coach route').toBe(route.split('?')[0]);
}

/**
 * Light and dark screenshots. The app scrolls inside <main>, not the document,
 * so a full-page capture would only ever show the first viewport: when <main>
 * scrolls, the rest of the screen is captured as -2, -3, -4 parts.
 */
async function shoot(page: Page, name: string): Promise<void> {
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate(
      (t) => document.documentElement.classList.toggle('dark', t === 'dark'),
      theme
    );
    await page.waitForTimeout(250);
    const parts = await page.evaluate(() => {
      const main = document.querySelector('main');
      if (!main || main.scrollHeight <= main.clientHeight + 8) return 1;
      main.scrollTop = 0;
      return Math.min(4, Math.ceil((main.scrollHeight - 120) / (main.clientHeight - 120)));
    });
    for (let part = 1; part <= parts; part++) {
      if (part > 1) {
        await page.evaluate((i) => {
          const main = document.querySelector('main');
          if (main) main.scrollTop = (i - 1) * (main.clientHeight - 120);
        }, part);
        await page.waitForTimeout(200);
      }
      const suffix = part === 1 ? '' : `-${part}`;
      await page.screenshot({
        path: path.join(OUT, `${name}-${theme}${suffix}.png`),
        fullPage: parts === 1,
        animations: 'disabled',
        timeout: 10_000,
      });
    }
    await page.evaluate(() => {
      const main = document.querySelector('main');
      if (main) main.scrollTop = 0;
    });
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
}

async function expectHealthy(page: Page, pageErrors: string[]): Promise<void> {
  expect(pageErrors, 'no uncaught page error').toEqual([]);
  // Still painted: a screen that renders and then blanks out fails here.
  await expect(page.locator('h1').first(), 'page heading still on screen').toBeVisible();
  const text = await page.locator('body').innerText({ timeout: 4_000 });
  expect(text.match(ERROR_COPY)?.[0] ?? null, 'no error banner on screen').toBeNull();
}

/** Route, screenshot name. */
const SCREENS: ReadonlyArray<readonly [string, string]> = [
  ['/coach', 'coach-home'],
  ['/coach/clients', 'clients'],
  [`/coach/clients/${CLIENT.atRisk}`, 'client-at-risk-overview'],
  [`/coach/clients/${CLIENT.fresh}`, 'client-new-overview'],
  [`/coach/clients/${CLIENT.paused}`, 'client-paused-overview'],
  [`/coach/clients/${CLIENT.noName}`, 'client-no-name-overview'],
  [`/coach/clients/${CLIENT.active}/report`, 'client-report'],
  ['/coach/programs', 'programs'],
  ['/coach/invites', 'invites'],
  ['/coach/messages', 'messages'],
  [`/coach/messages/${CLIENT.active}`, 'message-thread'],
  ['/coach/groups', 'groups'],
  [`/coach/groups/${GROUP_ID}/chat`, 'group-thread'],
];

/** Screen-specific checks for defects this walk found and fixed (T-153). */
const CHECKS: Record<string, (page: Page) => Promise<void>> = {
  // The thread header names the trainee, not "הודעות / Messages".
  'message-thread': async (page) => {
    await expect(page.locator('h1').first()).toHaveText('דנה כהן');
  },
  // A paused trainee can be brought back from their own screen, and is not nagged about.
  'client-paused-overview': async (page) => {
    await expect(page.getByRole('button', { name: 'החזרה לפעיל' })).toBeVisible();
    await expect(page.getByText('ימים בלי אימון')).toHaveCount(0);
    await expect(page.getByText('לא פעיל', { exact: true })).toHaveCount(0);
  },
  'client-at-risk-overview': async (page) => {
    // The header no longer says "מצב: פעיל" above a card that says "בסיכון".
    await expect(page.getByText('מצב: פעיל')).toHaveCount(0);
  },
  // No English developer subtitles on the coach tabs.
  programs: async (page) => {
    await expect(page.getByText('Programs', { exact: true })).toHaveCount(0);
  },
  messages: async (page) => {
    await expect(page.getByText('Messages', { exact: true })).toHaveCount(0);
  },
  groups: async (page) => {
    await expect(page.getByText('Groups', { exact: true })).toHaveCount(0);
  },
};

for (const [route, name] of SCREENS) {
  test(name, async ({ page, fake, pageErrors }) => {
    expect(fake.host).toContain('supabase');
    await open(page, route);
    await shoot(page, name);
    await expectHealthy(page, pageErrors);
    await CHECKS[name]?.(page);
  });
}

test('client-detail tabs', async ({ page, fake, pageErrors }) => {
  expect(fake.host).toContain('supabase');
  await open(page, `/coach/clients/${CLIENT.active}`);
  await shoot(page, 'client-overview');
  await expectHealthy(page, pageErrors);
  // Trained yesterday: "אתמול", never "לפני 1 ימים".
  await expect(page.getByText('לפני 1 ימים')).toHaveCount(0);
  for (const tab of ['training', 'nutrition', 'metrics', 'comms'] as const) {
    // The nutrition tab exists only while NUTRITION_TRAINEE_UI_ENABLED is on
    // (T-158), so the walk takes whichever tabs the screen actually has.
    if ((await page.locator(`#client360-tab-${tab}`).count()) === 0) continue;
    await page.locator(`#client360-tab-${tab}`).click();
    await expect(page.locator(`#client360-panel-${tab}`)).toBeVisible();
    await settle(page);
    await shoot(page, `client-${tab}`);
    await expectHealthy(page, pageErrors);
  }
});

test('program builder', async ({ page, fake, pageErrors }) => {
  expect(fake.host).toContain('supabase');
  await open(page, '/coach/programs');
  await page.getByRole('button', { name: 'תוכנית חדשה' }).click();
  await page.waitForTimeout(800);
  await shoot(page, 'program-builder');
  await expectHealthy(page, pageErrors);
});
