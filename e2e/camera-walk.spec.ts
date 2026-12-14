/**
 * CAMERA WALK — the live camera form check, end to end, on a real video.
 *
 * Chromium plays a video file as the webcam, so the shipped app runs
 * unchanged: MediaPipe loads, the camera loop counts, sets save themselves,
 * the rest starts, and when the exercise is done the camera moves on to the
 * next one. Unit tests mock all of that out; this is the check that it holds
 * together in a real browser.
 *
 * The video must be MJPEG or Y4M (Chromium's fake-camera formats) and should
 * show the trainee standing still (5 s), one set, then a still pause long enough for the set to end and save
 * (25 s+); Chromium loops it, so each loop is one more set. For example:
 *   ffmpeg -i squat.mp4 -vf "scale=360:640,fps=30,tpad=start_mode=clone:start_duration=5:stop_mode=clone:stop_duration=24" \
 *     -q:v 5 -f mjpeg squat-sets.mjpeg
 *
 * Starts the built-in "אימון כללי" (squat first, 4 sets of 8, then bench).
 * Needs a dev server; screenshots go to visual-qa/camera-walk/.
 *   npx vite --port 3171 --strictPort --host 127.0.0.1
 *   CAMERA_WALK_VIDEO=/abs/path/squat-sets.mjpeg CAMERA_WALK_REPS=8 PW_SKIP_WEBSERVER=1 \
 *   CAMERA_WALK_CHANNEL=chrome \
 *     npx playwright test e2e/camera-walk.spec.ts --project="Desktop Chrome"
 */
import fs from 'node:fs';
import path from 'node:path';
import { type Page, expect, test } from '@playwright/test';

const BASE_URL = process.env.CAMERA_WALK_BASE_URL ?? 'http://127.0.0.1:3171';
const VIDEO = process.env.CAMERA_WALK_VIDEO ?? '';
/** Reps in one loop of the video. */
const REPS = Number(process.env.CAMERA_WALK_REPS ?? 8);
/** Sets of the first exercise in the template. */
const SETS = 4;
const OUT = path.join(process.cwd(), 'visual-qa', 'camera-walk');

test.skip(!VIDEO, 'set CAMERA_WALK_VIDEO to an MJPEG/Y4M clip');
test.use({
  baseURL: BASE_URL,
  // e.g. "chrome" to use the installed Google Chrome instead of Playwright's build.
  channel: process.env.CAMERA_WALK_CHANNEL || undefined,
  permissions: ['camera'],
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${VIDEO}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
});

async function seedGuest(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('skip_auth', 'true');
    localStorage.setItem('onboarding_completed', 'true');
    localStorage.setItem('sparkos_welcome_seen_v1', 'true');
    localStorage.setItem('guidance_welcome_seen_v1', 'true');
    localStorage.setItem('guidance_hint_dashboard_v1', 'true');
    localStorage.setItem('guidance_hint_workout_v1', 'true');
    localStorage.setItem('guidance_hint_nutrition_v1', 'true');
    localStorage.setItem('sparkos_reduce_motion', 'true');
    localStorage.setItem(
      'sparkos_cookie_consent_v1',
      JSON.stringify({ necessary: true, analytics: false, updatedAt: new Date().toISOString() })
    );
  });
}

interface SavedCheck {
  exercise: string;
  reps: number;
  faults: string[];
  /** The working-set number in the workout. */
  set?: number;
}

const savedChecks = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem('form_check_history_v1') ?? '[]') as SavedCheck[]
  );

test('the camera counts every set, saves it, and moves on to the next exercise', async ({
  page,
}) => {
  test.setTimeout(8 * 60_000);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });

  await seedGuest(page);
  // Dev server: record every analysed frame (see devTrace in session.ts).
  await page.addInitScript(() => {
    (window as unknown as { __formCheckTrace: unknown[] }).__formCheckTrace = [];
  });
  await page.goto('/templates');
  const start = page.getByRole('button', { name: /^התחלת אימון: אימון כללי/ }).first();
  await expect(start).toBeVisible({ timeout: 20_000 });
  await start.click();
  await expect(page).toHaveURL(/\/workout\/[^/]+$/, { timeout: 15_000 });

  await page
    .getByRole('button', { name: /בדיקת תנועה במצלמה — ספירת חזרות/ })
    .first()
    .click();
  const camera = page.getByRole('dialog', { name: /בדיקת תנועה במצלמה/ });
  await camera.getByRole('button', { name: /להפעיל מצלמה/ }).click();
  await expect(camera.getByRole('button', { name: 'סיום סט', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await page.screenshot({ path: path.join(OUT, '1-running.png') });

  // Mid-set: the count is on screen (and, mid-rep, the depth gauge).
  await expect(camera.getByText(/^[1-9]$/).first()).toBeVisible({ timeout: 30_000 });
  for (let i = 0; i < 4; i++) {
    await page.screenshot({ path: path.join(OUT, `2-counting-${i}.png`) });
    await page.waitForTimeout(450);
  }

  // Every set saves itself; after the last one the camera moves on.
  const perSet = 50_000;
  const bench = page.getByRole('dialog', { name: /בדיקת תנועה במצלמה: לחיצת חזה/ });
  await expect(bench).toBeVisible({ timeout: SETS * perSet + 30_000 });
  await expect(bench.getByText(/התרגיל הבא: לחיצת חזה/).first()).toBeVisible();
  await page.screenshot({ path: path.join(OUT, '3-next-exercise.png') });

  const trace = await page.evaluate(
    () => (window as unknown as { __formCheckTrace?: unknown[] }).__formCheckTrace ?? []
  );
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'trace.json'), JSON.stringify(trace));
  const checks = await savedChecks(page);
  const squats = checks.filter((c) => c.exercise.startsWith('סקוואט'));
  expect(squats.map((c) => c.reps)).toEqual(Array.from({ length: SETS }, () => REPS));
  expect(squats.flatMap((c) => c.faults)).toEqual([]);
  // Newest first: sets 4…1 of the workout.
  expect(squats.map((c) => c.set)).toEqual(Array.from({ length: SETS }, (_, i) => SETS - i));

  // Finish the workout: the summary says what the camera saw.
  await bench.getByRole('button', { name: 'סגירת המצלמה' }).click();
  await expect(bench).toBeHidden({ timeout: 10_000 });
  await page.getByRole('button', { name: /סיום/ }).first().click();
  await page.getByRole('button', { name: 'סיום ושמירה' }).click();
  const short = page.getByRole('button', { name: 'כן, רשמו אותו' });
  if (await short.isVisible({ timeout: 3_000 }).catch(() => false)) await short.click();
  const review = page.getByRole('region', { name: 'מה המצלמה ראתה' });
  await expect(review).toBeVisible({ timeout: 15_000 });
  await expect(
    review.getByText(Array.from({ length: SETS }, () => REPS).join(' · '))
  ).toBeVisible();
  await review.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, '4-summary.png') });
  expect(problems).toEqual([]);
});
