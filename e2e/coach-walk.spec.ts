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
import {
  CLIENT,
  COACH_EMAIL,
  COACH_ID,
  COACH_NAME,
  GROUP_ID,
  buildEmptyCoachFixtures,
} from './fixtures/coachFixtures';
import { type FakeSupabase, installFakeCoach, installFakeUser } from './fixtures/fakeSupabase';

const BASE_URL = process.env.COACH_WALK_BASE_URL ?? 'http://127.0.0.1:3153';
// The walk empties this folder of PNGs first, so a later task points it at its
// own folder (COACH_WALK_OUT=visual-qa/b49/T-158) instead of wiping T-153's.
const OUT = process.env.COACH_WALK_OUT
  ? path.resolve(process.env.COACH_WALK_OUT)
  : path.join(process.cwd(), 'visual-qa', 'b48', 'T-153');
const LOG = path.join(OUT, 'fake-supabase.log');

/** Visible copy that means a screen failed: load errors and the error boundaries. */
const ERROR_COPY = /לא ניתן לטעון|משהו השתבש|אירעה שגיאה|טעינת ההודעות נכשלה/;

const test = base.extend<{ fake: FakeSupabase; emptyCoach: FakeSupabase; pageErrors: string[] }>({
  fake: async ({ context }, use, testInfo) => {
    const fake = await installFakeCoach(context, { logFile: LOG, label: testInfo.title });
    await use(fake);
    if (fake.unknown.length > 0) {
      await testInfo.attach('unknown-calls', { body: fake.unknown.join('\n') });
    }
  },
  // The same coach, approved minutes ago: no trainees, programs or invites.
  emptyCoach: async ({ context }, use, testInfo) => {
    const now = Date.now();
    const fake = await installFakeUser(context, {
      logFile: LOG,
      label: testInfo.title,
      now,
      persona: { id: COACH_ID, email: COACH_EMAIL, name: COACH_NAME, role: 'coach' },
      tables: buildEmptyCoachFixtures(now),
    });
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
  // T-170: the trainee with no display name is "מתאמן 5" (the fifth link the
  // coach made), not one of several identical "מתאמן" rows.
  clients: async (page) => {
    await expect(page.getByText('מתאמן 5', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('מתאמן', { exact: true })).toHaveCount(0);
  },
  // T-170: the newest pending invite says how to send it.
  invites: async (page) => {
    await expect(page.getByRole('button', { name: 'שליחה בוואטסאפ' })).toBeVisible();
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

// ---- A brand-new coach (T-170) ---------------------------------------------

/** What the walk saw leave the app: clipboard writes, share sheets, opened URLs. */
interface Outbox {
  copied: string[];
  shared: Array<{ title?: string; text?: string; url?: string }>;
  opened: string[];
}

/** Record clipboard / share / window.open instead of touching the OS. */
async function captureOutbox(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const box = { copied: [] as string[], shared: [] as unknown[], opened: [] as string[] };
    (window as unknown as { __outbox: typeof box }).__outbox = box;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          box.copied.push(text);
        },
        readText: async () => '',
      },
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: unknown) => {
        box.shared.push(data);
      },
    });
    window.open = ((url?: string | URL) => {
      box.opened.push(String(url ?? ''));
      return null;
    }) as typeof window.open;
  });
}

const outbox = (page: Page): Promise<Outbox> =>
  page.evaluate(() => (window as unknown as { __outbox: Outbox }).__outbox);

/** Text of the page's <main> (the screen, without the bottom nav). */
const screenText = (page: Page): Promise<string> =>
  page.locator('main').first().innerText({ timeout: 4_000 });

/**
 * A coach with nobody yet must not be shown a count of nobody: no lone 0, no
 * "0%", no "0/5". Digits that are part of a bigger number (10, 2026) are fine.
 */
function expectNoZeros(text: string, where: string): void {
  // Soft: one screen failing the bar still lets the walk shoot the rest.
  expect
    .soft(text.match(/(?<![\d.,:/])0(?![\d.,:])/)?.[0] ?? null, `no zero on ${where}`)
    .toBeNull();
}

/** The bar for an empty screen: exactly one button that does the next step. */
async function expectOneAction(page: Page, name: string, where: string): Promise<void> {
  await expect
    .soft(
      page.locator('main').getByRole('button', { name, exact: true }),
      `one "${name}" on ${where}`
    )
    .toHaveCount(1);
}

test('empty coach: first ten minutes', async ({ page, emptyCoach, pageErrors }) => {
  expect(emptyCoach.host).toContain('supabase');
  await captureOutbox(page);

  // 1. Coach home, nobody linked yet: one line, one invite button, no
  //    shortcuts to screens that are empty, no "0/5".
  await open(page, '/coach');
  await shoot(page, 'empty-home');
  await expectHealthy(page, pageErrors);
  expectNoZeros(await screenText(page), 'coach home');
  await expectOneAction(page, 'הזמנת מתאמן', 'coach home');
  await expect.soft(page.getByRole('button', { name: 'קבוצות' })).toHaveCount(0);

  // 2. Invite the first trainee, and send it on WhatsApp.
  await page.locator('main').getByRole('button', { name: 'הזמנת מתאמן' }).click();
  await expect(page).toHaveURL(/\/coach\/invites$/);
  await settle(page);
  await shoot(page, 'empty-invites');
  await expectHealthy(page, pageErrors);
  expectNoZeros(await screenText(page), 'invites');
  await expectOneAction(page, 'יצירת קוד הזמנה', 'invites');

  await page.getByRole('textbox', { name: 'שם או תזכורת למתאמן' }).fill('דנה מהבוקר');
  await page.getByRole('button', { name: 'יצירת קוד הזמנה' }).click();
  await expect.poll(() => emptyCoach.tables.coach_invites?.length ?? 0).toBe(1);
  const code = String(emptyCoach.tables.coach_invites?.[0]?.code ?? '');
  expect(code).toMatch(/^[A-Z0-9]{8}$/);
  const whatsApp = page.getByRole('button', { name: 'שליחה בוואטסאפ' });
  await expect(whatsApp).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, 'empty-invite-created');
  await expectHealthy(page, pageErrors);

  await whatsApp.click();
  await page
    .getByRole('button', { name: `העתקת הקוד ${code}` })
    .first()
    .click();
  await page.getByRole('button', { name: 'העתקת הקישור' }).first().click();
  await page.getByRole('button', { name: 'שיתוף ההזמנה' }).first().click();
  await expect.poll(async () => (await outbox(page)).shared.length).toBe(1);
  const sent = await outbox(page);
  const link = `/join?code=${code}`;
  expect(sent.opened, 'WhatsApp opened once').toHaveLength(1);
  const waUrl = new URL(sent.opened[0] ?? '');
  expect(waUrl.origin).toBe('https://wa.me');
  const waText = waUrl.searchParams.get('text') ?? '';
  expect(waText, 'the WhatsApp message has the link').toContain(link);
  expect(waText, 'the WhatsApp message has the code').toContain(`: ${code}`);
  expect(sent.copied).toEqual([code, expect.stringContaining(link)]);
  expect(sent.shared[0]?.text ?? '').toContain(link);
  expect(sent.shared[0]?.text ?? '').toContain(`: ${code}`);

  // 3. The program library, empty, then the first program.
  await open(page, '/coach/programs');
  await shoot(page, 'empty-programs');
  await expectHealthy(page, pageErrors);
  await expect.soft(page.getByRole('button', { name: 'תוכנית חדשה' })).toHaveCount(0);
  await expectOneAction(page, 'בניית תוכנית', 'programs');
  await page.getByRole('button', { name: 'בניית תוכנית' }).click();
  await page.getByLabel('שם התוכנית').fill('תוכנית ראשונה');
  await page.getByRole('button', { name: 'הוסיפו תרגיל' }).first().click();
  await page.getByLabel('שם תרגיל').first().fill('סקוואט');
  await page.waitForTimeout(300);
  await shoot(page, 'empty-program-builder');
  await page.getByRole('button', { name: 'שמרו בספרייה' }).click();
  await expect.poll(() => emptyCoach.tables.coach_program_templates?.length ?? 0).toBe(1);
  await page.getByRole('button', { name: 'סגירה', exact: true }).first().click();
  await expect(page.locator('main').getByText('תוכנית ראשונה').first()).toBeVisible();
  await settle(page);
  await shoot(page, 'empty-programs-first');
  await expectHealthy(page, pageErrors);

  // 4. The roster, still empty (the trainee has not joined): one line, one
  //    invite button, no search box or sort row over an empty list.
  await open(page, '/coach/clients');
  await shoot(page, 'empty-roster');
  await expectHealthy(page, pageErrors);
  expectNoZeros(await screenText(page), 'roster');
  await expectOneAction(page, 'הזמנת מתאמן', 'roster');
  await expect.soft(page.getByRole('textbox', { name: 'חיפוש מתאמן לפי שם' })).toHaveCount(0);
});
