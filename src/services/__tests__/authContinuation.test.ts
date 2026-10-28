import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ native: false }));

vi.mock('../../utils/platform', () => ({
  isNativePlatform: () => platform.native,
}));

vi.mock('../../utils/publicSite', () => ({
  PUBLIC_SITE_ORIGIN: 'https://fitness-app-amit.netlify.app',
}));

import {
  clearInviteContinuation,
  getInviteConfirmationRedirectUrl,
  rememberInviteContinuation,
} from '../authContinuation';

describe('getInviteConfirmationRedirectUrl', () => {
  beforeEach(() => {
    platform.native = false;
    clearInviteContinuation();
  });

  afterEach(() => {
    clearInviteContinuation();
  });

  it('returns nothing when no invite is pending', () => {
    expect(getInviteConfirmationRedirectUrl()).toBeUndefined();
  });

  it('keeps the current origin on the web', () => {
    rememberInviteContinuation('ab12cd');
    expect(getInviteConfirmationRedirectUrl()).toBe(`${window.location.origin}/join?code=AB12CD`);
  });

  it('points at the public site inside the apps, where localhost cannot be opened from mail', () => {
    platform.native = true;
    rememberInviteContinuation('ab12cd');
    expect(getInviteConfirmationRedirectUrl()).toBe(
      'https://fitness-app-amit.netlify.app/join?code=AB12CD'
    );
  });
});
