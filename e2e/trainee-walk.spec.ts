/**
 * TRAINEE WALK — a trainee who has a coach, end to end, against a faked backend.
 *
 * fixtures/fakeSupabase.ts signs the trainee of fixtures/traineeFixtures.ts in
 * (or, for the invite path, lets a brand-new account sign up) and answers every
 * Supabase call from in-memory tables, so the shipped app runs unchanged and
 * nothing reaches the live project. The tables are rebuilt for every test.
 *
 * Each step writes a light and a dark screenshot to visual-qa/b49/T-162/
 * (<step>-<light|dark>.png). fake-supabase.log in the same folder lists every
 * call; UNKNOWN lines are calls the fixtures do not answer yet.
 *
 * Needs a dev server on 127.0.0.1:3162 (override with TRAINEE_WALK_BASE_URL).
 * Set PW_SKIP_WEBSERVER=1 so playwright.config does not also start a preview.
 *   npx vite --port 3162 --strictPort --host 127.0.0.1
 *   npx playwright test e2e/trainee-walk.spec.ts --project="Mobile Chrome (Pixel 5)" --global-timeout=600000
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { type Page, test as base, expect } from '@playwright/test';
import { COACH_ID, COACH_NAME } from './fixtures/coachFixtures';
import { type FakePersona, type FakeSupabase, installFakeUser } from './fixtures/fakeSupabase';
import {
  INVITE_CODE,
  LINK_ID,
  NEW_TRAINEE_EMAIL,
  NEW_TRAINEE_ID,
  NEW_TRAINEE_NAME,
  TODAY_EXERCISES,
  TODAY_SCHEDULE_ID,
  TODAY_WORKOUT_TITLE,
  TRAINEE_EMAIL,
  TRAINEE_ID,
  TRAINEE_NAME,
  buildTraineeFixtures,
} from './fixtures/traineeFixtures';

const BASE_URL = process.env.TRAINEE_WALK_BASE_URL ?? 'http://127.0.0.1:3162';
const OUT = process.env.TRAINEE_WALK_OUT
  ? path.resolve(process.env.TRAINEE_WALK_OUT)
  : path.join(process.cwd(), 'visual-qa', 'b49', 'T-162');
const LOG = path.join(OUT, 'fake-supabase.log');

/** Visible copy that means a screen failed: load errors and the error boundaries. */
const ERROR_COPY = /לא ניתן לטעון|משהו השתבש|אירעה שגיאה|טעינת ההודעות נכשלה|נכשל/;

/** Onboarding's who-are-you question, which an invited trainee must never see. */
const PERSONA_QUESTION = 'איך תשתמשו באפליקציה?';

const TRAINEE: FakePersona = {
  id: TRAINEE_ID,
  email: TRAINEE_EMAIL,
  name: TRAINEE_NAME,
  role: 'trainee',
};
const NEW_TRAINEE: FakePersona = {
  id: NEW_TRAINEE_ID,
  email: NEW_TRAINEE_EMAIL,
  name: NEW_TRAINEE_NAME,
  role: 'trainee',
};

/** CRC-32 of a PNG chunk's type + data. */
function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

/** A solid 8x8 PNG, generated in memory, for the check-in photo. */
function tinyPng(): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const size = 8;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, no interlace
  // Each row: filter byte 0, then RGB pixels.
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, 0x7a)]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const test = base.extend<{ pageErrors: string[] }>({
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

// One worker, in order; no retries, so a flaky step shows up as a failure.
test.describe.configure({ mode: 'default', retries: 0, timeout: 60_000 });

test.beforeAll(() => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const file of fs.readdirSync(OUT)) {
    if (file.endsWith('.png') || file.endsWith('.aria.txt')) fs.rmSync(path.join(OUT, file));
  }
  fs.writeFileSync(LOG, `trainee walk ${new Date().toISOString()}\n`);
});

async function fakeTrainee(
  page: Page,
  title: string,
  persona: FakePersona = TRAINEE,
  extra: { signedIn?: boolean; onboardingDone?: boolean } = {}
): Promise<FakeSupabase> {
  const fake = await installFakeUser(page.context(), {
    persona,
    tables: buildTraineeFixtures(),
    logFile: LOG,
    label: title,
    ...extra,
  });
  expect(fake.host).toContain('supabase');
  return fake;
}

/** Wait until the screen has a heading and no skeleton is left. */
async function settle(page: Page): Promise<void> {
  await page.locator('h1, h2').first().waitFor({ state: 'visible', timeout: 15_000 });
  await page
    .locator('[aria-busy="true"]')
    .first()
    .waitFor({ state: 'detached', timeout: 8_000 })
    .catch(() => {
      /* a skeleton that never goes away shows in the screenshot */
    });
  await page.waitForTimeout(400);
}

/**
 * Light and dark screenshots of the current screen, plus its accessibility
 * tree (<name>.aria.txt) so a reviewer can read what a screen reader hears.
 * The app scrolls inside <main>: when it scrolls, the rest of the screen is
 * captured as -2, -3, -4 parts (as in coach-walk.spec.ts).
 */
async function shoot(page: Page, name: string): Promise<void> {
  const startTop = await page.evaluate(() => document.querySelector('main')?.scrollTop ?? 0);
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate(
      (t) => document.documentElement.classList.toggle('dark', t === 'dark'),
      theme
    );
    await page.waitForTimeout(250);
    const parts = await page.evaluate((top) => {
      const main = document.querySelector('main');
      // A screen scrolled on purpose (a form's lower half) is shot as it stands.
      if (!main || top > 0 || main.scrollHeight <= main.clientHeight + 8) return 1;
      return Math.min(4, Math.ceil((main.scrollHeight - 120) / (main.clientHeight - 120)));
    }, startTop);
    for (let part = 1; part <= parts; part++) {
      if (part > 1) {
        await page.evaluate((i) => {
          const main = document.querySelector('main');
          if (main) main.scrollTop = (i - 1) * (main.clientHeight - 120);
        }, part);
        await page.waitForTimeout(200);
      }
      await page.screenshot({
        path: path.join(OUT, `${name}-${theme}${part === 1 ? '' : `-${part}`}.png`),
        animations: 'disabled',
        timeout: 10_000,
      });
    }
    await page.evaluate((top) => {
      const main = document.querySelector('main');
      if (main) main.scrollTop = top;
    }, startTop);
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  const aria = await page
    .locator('body')
    .ariaSnapshot({ timeout: 4_000 })
    .catch((e: unknown) => String(e));
  fs.writeFileSync(path.join(OUT, `${name}.aria.txt`), aria);
}

async function expectHealthy(page: Page, pageErrors: string[]): Promise<void> {
  expect(pageErrors, 'no uncaught page error').toEqual([]);
  const text = await page.locator('body').innerText({ timeout: 4_000 });
  expect(text.match(ERROR_COPY)?.[0] ?? null, 'no error banner on screen').toBeNull();
}

/** Poll the fake tables until `check` holds (the app writes in the background). */
async function waitForRow(read: () => boolean, label: string, timeoutMs = 10_000): Promise<void> {
  await expect.poll(read, { message: label, timeout: timeoutMs, intervals: [200] }).toBe(true);
}

/** The "today" card on home, with the coach's workout in it. */
async function openHome(page: Page) {
  await page.goto('/');
  await settle(page);
  const card = page.getByRole('region', { name: 'האימון של היום' });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card.getByText(TODAY_WORKOUT_TITLE)).toBeVisible();
  return card;
}

const scheduleRow = (fake: FakeSupabase) =>
  fake.tables.workout_schedule?.find((r) => r.id === TODAY_SCHEDULE_ID);

test('home shows the coach workout first', async ({ page, pageErrors }) => {
  await fakeTrainee(page, 'home');
  const card = await openHome(page);
  // The coach's plan is the first card under the greeting.
  const firstCard = page.locator('main [role="region"]').first();
  await expect(firstCard).toHaveAttribute('aria-labelledby', 'todays-workout-title');
  await expect(
    card.getByRole('button', { name: `התחילו את ${TODAY_WORKOUT_TITLE}` })
  ).toBeVisible();
  await shoot(page, '01-home');
  await expectHealthy(page, pageErrors);
});

test('start the coach workout, log a set per exercise, finish: the plan becomes done', async ({
  page,
  pageErrors,
}) => {
  const fake = await fakeTrainee(page, 'workout');
  const card = await openHome(page);
  await card.getByRole('button', { name: `התחילו את ${TODAY_WORKOUT_TITLE}` }).click();
  await expect(page).toHaveURL(/\/workout\//, { timeout: 10_000 });

  // A warm-up screen may come first.
  const skipWarmup = page.getByRole('button', { name: 'דלגו על חימום' });
  if (await skipWarmup.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await shoot(page, '02-warmup');
    await skipWarmup.click();
  }

  // Opens WITH the coach's exercises: the first one on screen, the second next.
  await expect(page.getByText(TODAY_EXERCISES[0]).first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(TODAY_EXERCISES[1]).first()).toBeAttached();
  await shoot(page, '03-workout-open');

  for (const [i, name] of TODAY_EXERCISES.entries()) {
    await expect(page.getByText(name).first()).toBeVisible();
    await page.getByRole('button', { name: 'הגדלת משקל' }).click();
    // The swipe rail also completes the set on Enter.
    await page.getByRole('button', { name: /^החליקו לסיום סט/ }).press('Enter');
    await page.waitForTimeout(600);
    await shoot(page, `04-set-done-${i + 1}`);
    if (i < TODAY_EXERCISES.length - 1) {
      // A rest timer may cover the controls; the exercise nav stays reachable.
      await page.getByRole('button', { name: 'תרגיל הבא' }).click();
      await page.waitForTimeout(400);
    }
  }

  await page.getByRole('button', { name: 'סיום אימון' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'סיום אימון' });
  await expect(dialog).toBeVisible();
  await shoot(page, '05-finish-confirm');
  await dialog.getByRole('button', { name: 'סיום ושמירה' }).click();
  // The walk takes under a minute, so the app asks whether to record it.
  const record = dialog.getByRole('button', { name: 'כן, רשמו אותו' });
  if (await record.isVisible({ timeout: 2_000 }).catch(() => false)) await record.click();
  await page.waitForTimeout(1_000);
  await shoot(page, '06-summary');

  // The end-to-end proof of the batch-48 fix: the coach's planned row is now
  // done and points at the session that was just saved.
  await waitForRow(() => scheduleRow(fake)?.status === 'done', 'workout_schedule row is done');
  const row = scheduleRow(fake);
  expect(row?.session_id, 'the done row names the saved session').toEqual(expect.any(String));
  expect(row?.completed_at, 'the done row has a completion time').toEqual(expect.any(String));
  expect(
    fake.calls.some(
      (c) => c.startsWith('PATCH /rest/v1/workout_schedule') && c.includes(TODAY_SCHEDULE_ID)
    ),
    'the app sent the schedule update'
  ).toBe(true);
  await waitForRow(
    () => (fake.tables.workout_sessions ?? []).some((s) => s.id === row?.session_id),
    'the linked session reached the cloud',
    15_000
  );
  // The other planned day is untouched.
  expect(
    fake.tables.workout_schedule?.filter((r) => r.status === 'planned').length,
    'only today was marked'
  ).toBe(1);
  expect(pageErrors, 'no uncaught page error').toEqual([]);

  // Back home the coach's workout reads as done.
  await page.goto('/');
  await settle(page);
  const after = page.getByRole('region', { name: 'האימון של היום' });
  await expect(after.getByLabel('האימון בוצע')).toBeVisible({ timeout: 10_000 });
  await shoot(page, '07-home-after-done');
  await expectHealthy(page, pageErrors);
});

test('skip the scheduled workout: the plan becomes skipped', async ({ page, pageErrors }) => {
  const fake = await fakeTrainee(page, 'skip');
  const card = await openHome(page);
  await card.getByRole('button', { name: `דלגו על ${TODAY_WORKOUT_TITLE}` }).click();
  await waitForRow(
    () => scheduleRow(fake)?.status === 'skipped',
    'workout_schedule row is skipped'
  );
  expect(scheduleRow(fake)?.session_id ?? null).toBeNull();
  expect(scheduleRow(fake)?.completed_at ?? null).toBeNull();
  await expect(card.getByText('דולג')).toBeVisible();
  await shoot(page, '08-home-skipped');
  await expectHealthy(page, pageErrors);
});

test('my coach: program, coach note, messages read and sent', async ({ page, pageErrors }) => {
  const fake = await fakeTrainee(page, 'my-coach');
  await page.goto('/my-coach');
  await settle(page);
  await expect(page.locator('h1').first()).toHaveText('המאמן שלי');
  await expect(page.getByText(COACH_NAME).first()).toBeVisible({ timeout: 10_000 });
  // The weekly check-in is due: the last one was 10 days ago.
  await expect(page.getByText('עדיין לא שלחתם צ׳ק-אין השבוע', { exact: false })).toBeVisible();
  // The assigned program, startable day by day, and the coach's note.
  await expect(page.getByText('מתחילים, 3 ימים בשבוע').first()).toBeVisible();
  await expect(page.getByRole('button', { name: TODAY_WORKOUT_TITLE })).toBeVisible();
  await expect(page.getByText('חממו את הברכיים', { exact: false })).toBeVisible();
  await shoot(page, '09-my-coach');
  await expectHealthy(page, pageErrors);

  await page.getByRole('button', { name: 'שליחת הודעה למאמן' }).click();
  await expect(page).toHaveURL(new RegExp(`/my-coach/messages/${COACH_ID}`));
  await settle(page);
  await expect(page.getByText('קבעתי לך להיום את יום A', { exact: false })).toBeVisible();
  await expect(page.getByText('הצ׳ק-אין השבועי', { exact: false })).toBeVisible();
  // Opening the thread marks the coach's messages read.
  await waitForRow(
    () =>
      (fake.tables.messages ?? [])
        .filter((m) => m.sender_id === COACH_ID)
        .every((m) => m.read_at != null),
    'coach messages marked read'
  );
  await shoot(page, '10-thread');

  const text = 'הלך מצוין, הסקוואט הרגיש יציב';
  await page.getByRole('textbox', { name: 'כתיבת הודעה' }).fill(text);
  await page.getByRole('textbox', { name: 'כתיבת הודעה' }).press('Enter');
  await waitForRow(
    () =>
      (fake.tables.messages ?? []).some(
        (m) =>
          m.body === text &&
          m.sender_id === TRAINEE_ID &&
          m.coach_id === COACH_ID &&
          m.client_id === TRAINEE_ID
      ),
    'the message reached the thread'
  );
  await expect(page.getByText(text)).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, '11-thread-sent');
  await expectHealthy(page, pageErrors);
});

test('weekly check-in with weight and a photo', async ({ page, pageErrors }) => {
  const fake = await fakeTrainee(page, 'check-in');
  await page.goto('/my-coach');
  await settle(page);
  await expect(page.getByText(COACH_NAME).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole('spinbutton', { name: 'משקל' }).fill('77.6');
  // The two 1-5 rows carry their names on screen, not only for a screen reader.
  await expect(page.getByText('מצב רוח', { exact: true })).toBeVisible();
  await expect(page.getByText('אנרגיה', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'מצב רוח 4 מתוך 5' }).click();
  await page.getByRole('button', { name: 'אנרגיה 3 מתוך 5' }).click();
  await page.getByRole('textbox', { name: 'הערות צ׳ק-אין' }).fill('שבוע טוב, ישנתי יותר');
  await page.getByLabel('הוספת תמונות התקדמות', { exact: true }).setInputFiles({
    name: 'front.png',
    mimeType: 'image/png',
    buffer: tinyPng(),
  });
  await expect(page.getByRole('img', { name: 'תמונת התקדמות 1' })).toBeVisible();
  await page.getByRole('button', { name: 'שמירת צ׳ק-אין' }).scrollIntoViewIfNeeded();
  await shoot(page, '12-check-in-filled');
  await page.getByRole('button', { name: 'שמירת צ׳ק-אין' }).click();

  await waitForRow(
    () =>
      (fake.tables.check_ins ?? []).some(
        (c) =>
          c.user_id === TRAINEE_ID &&
          c.weight === 77.6 &&
          Array.isArray(c.photos) &&
          c.photos.length === 1
      ),
    'the check-in row has the weight and the photo'
  );
  const saved = (fake.tables.check_ins ?? []).find((c) => c.weight === 77.6);
  expect(saved?.mood).toBe(4);
  expect(saved?.energy).toBe(3);
  expect(fake.uploads, 'one photo uploaded').toHaveLength(1);
  expect(fake.uploads[0]).toMatch(
    new RegExp(`^progress-photos/${TRAINEE_ID}/${String(saved?.id)}/`)
  );
  // The check-in is dated today on the trainee's own calendar.
  expect(saved?.date).toBe(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date())
  );
  await expect(page.getByText('הצ׳ק-אין נשמר')).toBeVisible();
  // The line at the top now says this week's check-in is in.
  await expect(page.getByText('שלחתם השבוע', { exact: false })).toBeVisible();
  await page.evaluate(() => {
    const main = document.querySelector('main');
    if (main) main.scrollTop = 0;
  });
  await shoot(page, '13-check-in-saved');
  await expectHealthy(page, pageErrors);
});

test('leave the coach and see the confirmation', async ({ page, pageErrors }) => {
  const fake = await fakeTrainee(page, 'leave');
  await page.goto('/my-coach');
  await settle(page);
  await expect(page.getByText(COACH_NAME).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'ניתוק', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await shoot(page, '14-leave-confirm');
  await dialog.getByRole('button', { name: 'ניתוק' }).click();
  await waitForRow(
    () => fake.tables.coach_clients?.find((r) => r.id === LINK_ID)?.status === 'ended',
    'the link is ended'
  );
  await expect(page.getByText('המאמן נותק')).toBeVisible();
  await expect(page.getByText('עדיין אין לכם מאמן')).toBeVisible({ timeout: 10_000 });
  // A check-in would go to nobody now, so it is no longer offered.
  await expect(page.getByRole('button', { name: 'שמירת צ׳ק-אין' })).toHaveCount(0);
  await shoot(page, '15-left-coach');
  await expectHealthy(page, pageErrors);
});

test('invite link: a new user signs up and lands linked', async ({ page, pageErrors }) => {
  const fake = await fakeTrainee(page, 'invite', NEW_TRAINEE, {
    signedIn: false,
    onboardingDone: false,
  });
  // Flags the who-are-you question the moment it is ever in the page: the
  // invite answered it, so a joined trainee must never be shown it (T-163).
  await page.addInitScript((question) => {
    const w = window as unknown as { __sawPersonaQuestion?: boolean };
    new MutationObserver(() => {
      if (document.body?.textContent?.includes(question)) w.__sawPersonaQuestion = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  }, PERSONA_QUESTION);
  await page.goto(`/join?code=${INVITE_CODE}`);
  await settle(page);
  await expect(page.locator('h1').first()).toHaveText('הוזמנתם להתחבר למאמן');
  await shoot(page, '16-join-signed-out');
  await page.getByRole('button', { name: 'הרשמה / התחברות' }).click();
  await page.waitForTimeout(800);
  // The sign-in screen remembers the invite (T-162 finding 9).
  await expect(page.getByText('קוד ההזמנה מהמאמן מחכה לכם.')).toBeVisible();
  await expect(page.getByText(INVITE_CODE, { exact: true })).toBeVisible();
  await shoot(page, '17-login');

  // Into the sign-up form ("הרשמה / יצירת חשבון חדש" on the choice screen).
  await page.getByRole('button', { name: /^הרשמה/ }).click();
  await page.getByLabel('שם מלא').fill(NEW_TRAINEE_NAME);
  await page.getByLabel('דוא"ל').fill(NEW_TRAINEE_EMAIL);
  await page.getByLabel('סיסמה', { exact: true }).fill('Strong1234');
  await page.getByLabel('אישור סיסמה').fill('Strong1234');
  await shoot(page, '18-sign-up');
  await page.getByRole('button', { name: 'יצירת חשבון' }).click();

  await waitForRow(
    () =>
      (fake.tables.coach_clients ?? []).some(
        (r) => r.client_id === NEW_TRAINEE_ID && r.coach_id === COACH_ID && r.status === 'active'
      ),
    'the new account is linked to the coach',
    15_000
  );
  expect(fake.tables.coach_invites?.[0]?.status).toBe('accepted');

  // Onboarding opens on the goal, says who they are linked to, and never asks
  // who-are-you again.
  const linked = page.getByText(`מחוברים ל${COACH_NAME}`);
  await expect(linked).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('מה המטרה שלכם?')).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, '19-after-join');
  // goals, interests, schedule, equipment: skipped with "הבא".
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: /^הבא/ }).click();
    await page.waitForTimeout(250);
  }
  await page.getByLabel('שם', { exact: true }).fill(NEW_TRAINEE_NAME);
  await expect(linked).toBeVisible();
  await shoot(page, '20-onboarding-about');
  await page.getByRole('button', { name: /^הבא/ }).click();
  await expect(page.getByRole('button', { name: 'אחר כך' })).toBeVisible();
  await expect(linked).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, '21-onboarding-first-workout');
  await page.getByRole('button', { name: 'אחר כך' }).click();

  // It ends on "המאמן שלי", with the coach on it.
  await expect(page).toHaveURL(/\/my-coach$/, { timeout: 10_000 });
  await settle(page);
  await expect(page.locator('h1').first()).toHaveText('המאמן שלי');
  await expect(page.getByText(COACH_NAME).first()).toBeVisible({ timeout: 10_000 });
  await shoot(page, '22-my-coach-after-join');
  const sawPersona = await page.evaluate(
    () => (window as unknown as { __sawPersonaQuestion?: boolean }).__sawPersonaQuestion === true
  );
  expect(sawPersona, 'the who-are-you question was never on screen').toBe(false);
  await expectHealthy(page, pageErrors);
});
