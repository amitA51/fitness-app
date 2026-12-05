/**
 * JOURNEY: Workout Start → Log Set → Finish → Summary → History (Guest / Offline-First)
 *
 * Exercises the core trainee workout loop end-to-end against the real preview
 * bundle without requiring Supabase credentials:
 *   guest + onboarded → /templates → start built-in template → active workout →
 *   complete a set → finish workout → summary renders → saved in IndexedDB & visible in Progress.
 */

import { type Page, expect, test } from '@playwright/test';

async function seedGuestOnboarded(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('skip_auth', 'true');
    localStorage.setItem('onboarding_completed', 'true');
    localStorage.setItem('sparkos_welcome_seen_v1', 'true');
    localStorage.setItem('guidance_welcome_seen_v1', 'true');
    localStorage.setItem('guidance_hint_dashboard_v1', 'true');
    localStorage.setItem('guidance_hint_workout_v1', 'true');
    localStorage.setItem('guidance_hint_nutrition_v1', 'true');
    localStorage.setItem('sparkos_reduce_motion', 'true');
    // Dismiss cookie banner and first-visit hints so overlays don't intercept clicks.
    localStorage.setItem(
      'sparkos_cookie_consent_v1',
      JSON.stringify({ necessary: true, analytics: false, updatedAt: new Date().toISOString() })
    );
  });
}

async function startFirstBuiltInTemplate(page: Page) {
  await page.goto('/templates');
  // Built-in templates seed automatically on first read; wait for a start CTA.
  const startBtn = page.getByRole('button', { name: /^התחלת אימון:/ }).first();
  await expect(startBtn).toBeVisible({ timeout: 15_000 });
  await startBtn.click();
  await expect(page).toHaveURL(/\/workout\/[^/]+$/, { timeout: 10_000 });
}

test.describe('Journey: Workout Start → Save → Summary', () => {
  test('can start a workout from a template', async ({ page }) => {
    await seedGuestOnboarded(page);
    await startFirstBuiltInTemplate(page);

    // The active workout screen renders the finish button and exercise content.
    await expect(page.getByRole('button', { name: /סיום/ }).first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test('can log a set, finish workout, and see the summary + saved history', async ({ page }) => {
    test.setTimeout(60_000);
    await seedGuestOnboarded(page);
    await startFirstBuiltInTemplate(page);

    // Wait for the workout session UI to hydrate.
    const finishBtn = page.getByRole('button', { name: /סיום/ }).first();
    await expect(finishBtn).toBeVisible({ timeout: 15_000 });

    // Complete set 1 — works on both Desktop (inline check button) and Mobile (SlideToComplete).
    const desktopCompleteBtn = page
      .getByRole('button', { name: /סימון סט 1 כהושלם|השלמת סט 1|סיום סט/ })
      .first();
    const slideBtn = page.getByRole('button', { name: /החליקו לסיום סט/ }).first();

    if (await slideBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await slideBtn.focus();
      await page.keyboard.press('Enter');
    } else if (await desktopCompleteBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await desktopCompleteBtn.click();
    } else {
      // Fallback: click the first unchecked set completion control in the active set area.
      const anySetComplete = page
        .locator('button[aria-label*="סט"][aria-pressed="false"], button[aria-label*="השלמת סט"]')
        .first();
      await expect(anySetComplete).toBeVisible({ timeout: 8_000 });
      await anySetComplete.click();
    }

    // Open finish confirmation overlay.
    await finishBtn.click();

    // Confirm finishing the workout ("סיום ושמירה").
    const confirmSaveBtn = page.getByRole('button', { name: 'סיום ושמירה' });
    await expect(confirmSaveBtn).toBeVisible({ timeout: 10_000 });
    await confirmSaveBtn.click();

    // Sessions under 60s trigger the short-session gate ("כן, רשמו אותו").
    const recordShortBtn = page.getByRole('button', { name: 'כן, רשמו אותו' });
    if (await recordShortBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await recordShortBtn.click();
    }

    // Summary screen renders with the post-workout rating prompt and stats.
    await expect(page.getByText('איך היה האימון?')).toBeVisible({ timeout: 15_000 });

    // Close summary and navigate to Progress to confirm the completed session persisted.
    const doneBtn = page.getByRole('button', { name: /^סיום$/ }).first();
    await expect(doneBtn).toBeVisible({ timeout: 8_000 });
    await doneBtn.click();

    await page.goto('/progress');
    await expect(page.locator('#root')).toBeVisible();
    // Progress reflects at least 1 completed workout (not empty zero-workout onboarding).
    await expect(page.getByText(/אימון אחד|1 אימון|אימונים/).first()).toBeVisible({
      timeout: 10_000,
    });
  });
});
