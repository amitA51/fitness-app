/**
 * JOURNEY: Paywall / Entitlement Gate
 *
 * Tests the paywall route guard (guest/non-admin users must not reach the
 * unreleased admin-gated paywall while VITE_BILLING_LIVE=false) and keeps the
 * full purchase flow stubbed until a live payment sandbox is configured.
 */

import { expect, test } from '@playwright/test';

test.describe('Journey: Paywall / Entitlement Gate', () => {
  test('non-admin guest visiting /paywall is safely redirected away while billing is unreleased', async ({
    page,
  }) => {
    const jsErrors: string[] = [];
    page.on('pageerror', (err) => jsErrors.push(err.message));

    await page.addInitScript(() => {
      localStorage.setItem('skip_auth', 'true');
      localStorage.setItem('onboarding_completed', 'true');
      localStorage.setItem('sparkos_welcome_seen_v1', 'true');
      localStorage.setItem(
        'sparkos_cookie_consent_v1',
        JSON.stringify({ necessary: true, analytics: false, updatedAt: new Date().toISOString() })
      );
    });

    await page.goto('/paywall');

    // AdminGuard redirects non-admins away from /paywall back to the home route
    // without crashing or exposing dead purchase controls.
    await expect(page).not.toHaveURL(/\/paywall/, { timeout: 10_000 });
    await expect(page.locator('#root')).toBeVisible();
    expect(jsErrors).toHaveLength(0);
  });

  test('mock purchase grants entitlement and unlocks feature', async ({ page }) => {
    test.fixme(
      true,
      'Needs VITE_BILLING_LIVE=true + Supabase test account + Paddle sandbox — see DEPLOY-TODO.md step 4'
    );
    await page.goto('/paywall');
  });
});
