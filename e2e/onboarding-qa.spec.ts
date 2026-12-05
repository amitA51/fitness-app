/**
 * VISUAL QA — ONBOARDING WIZARD (T-141)
 * Walks the trainee flow (who → goal → what you train → schedule → where → about
 * → first workout) and the two short branches (invite code → /join, coach →
 * home), in light and dark, at 390×844. Output: ./visual-qa/b47/T-141/*.png
 * Run: npx playwright test e2e/onboarding-qa.spec.ts --project="Mobile Chrome (Pixel 5)"
 */
import { type Page, expect, test } from '@playwright/test';

type Theme = 'light' | 'dark';
const OUT = 'visual-qa/b47/T-141';

async function setTheme(page: Page, theme: Theme) {
  await page.evaluate(
    (t) => document.documentElement.classList.toggle('dark', t === 'dark'),
    theme
  );
  await page.waitForTimeout(250);
}

async function shoot(page: Page, screen: string, theme: Theme) {
  await page.screenshot({ path: `${OUT}/${screen}-${theme}-390.png`, fullPage: false });
}

/** Guest with onboarding NOT completed: the wizard is the first screen. */
async function enterWizard(page: Page, theme: Theme) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('skip_auth', 'true');
  });
  await page.reload();
  await setTheme(page, theme);
  await expect(page.getByRole('button', { name: /מתאמן\/ת לבד/ })).toBeVisible();
}

const next = (page: Page) => page.getByRole('button', { name: /^הבא/ }).click();

for (const theme of ['light', 'dark'] as const) {
  test(`trainee flow ends on a first workout (${theme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await enterWizard(page, theme);
    await shoot(page, '01-who', theme);

    await page.getByRole('button', { name: /מתאמן\/ת לבד/ }).click();
    await next(page);
    await shoot(page, '02-goal', theme);

    await page.getByRole('button', { name: /בניית שריר/ }).click();
    await page.getByRole('button', { name: 'כוח / חדר כושר' }).click();
    await page.getByRole('button', { name: 'ריצה' }).click();
    await shoot(page, '03-interests', theme);
    await next(page);

    await page.getByRole('button', { name: 'בינוני' }).click();
    await page.getByRole('button', { name: '4', exact: true }).click();
    await page.getByRole('button', { name: '45', exact: true }).click();
    await shoot(page, '04-schedule', theme);
    await next(page);

    await page.getByRole('button', { name: /^חדר כושר/ }).click();
    await shoot(page, '05-equipment', theme);
    await next(page);

    await page.getByLabel('שם').fill('דנה');
    await page.getByLabel('משקל').fill('68');
    await shoot(page, '06-about', theme);
    await next(page);

    await expect(page.getByText('האימון הראשון שלכם', { exact: true })).toBeVisible();
    await shoot(page, '07-first-workout', theme);

    await page.getByRole('button', { name: /התחילו עכשיו/ }).click();
    await expect(page).toHaveURL(/\/workout\/[^/]+$/);
    await page.waitForTimeout(1500);
    await shoot(page, '08-after-start', theme);
  });

  test(`invite code ends on /join (${theme})`, async ({ page }) => {
    await enterWizard(page, theme);
    await page.getByRole('button', { name: /יש לי מאמן/ }).click();
    await page.getByLabel('קוד ההזמנה').fill('AB12CD');
    await shoot(page, '11-who-invite', theme);
    await next(page);
    for (let i = 0; i < 4; i++) await next(page);
    await page.getByLabel('שם').fill('מאיה');
    await page.getByRole('button', { name: /^סיום/ }).click();
    await expect(page).toHaveURL(/\/join\?code=AB12CD$/);
    await page.waitForTimeout(1500);
    await shoot(page, '12-after-invite', theme);
  });

  test(`coach answers the name only (${theme})`, async ({ page }) => {
    await enterWizard(page, theme);
    await page.getByRole('button', { name: /אני מאמן\/ת/ }).click();
    await shoot(page, '21-who-coach', theme);
    await next(page);
    await page.getByLabel('שם').fill('רון');
    await shoot(page, '22-coach-about', theme);
    await page.getByRole('button', { name: /^סיום/ }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('coach_intent'))).toBe('true');
    await page.waitForTimeout(1500);
    await shoot(page, '23-after-coach', theme);
  });
}
