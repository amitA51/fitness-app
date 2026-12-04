import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ native: false }));

vi.mock('../../utils/platform', () => ({
  isNativePlatform: () => platform.native,
}));

vi.mock('../../utils/publicSite', () => ({
  PUBLIC_SITE_ORIGIN: 'https://fitness-app-amit.netlify.app',
}));

import {
  JOINED_COACH_KEY,
  clearInviteContinuation,
  clearJoinedCoach,
  getInviteConfirmationRedirectUrl,
  getJoinedCoach,
  rememberInviteContinuation,
  rememberJoinedCoach,
} from '../authContinuation';

describe('joined-coach marker', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('is read back only by the account that joined', () => {
    rememberJoinedCoach({ userId: 'u1', coachId: 'c1', coachName: ' יעל כהן ' });
    expect(getJoinedCoach('u1')).toEqual({ userId: 'u1', coachId: 'c1', coachName: 'יעל כהן' });
    expect(getJoinedCoach('u2')).toBeNull();
    expect(getJoinedCoach(null)).toBeNull();
  });

  it('keeps the join when the name could not be read', () => {
    rememberJoinedCoach({ userId: 'u1', coachId: 'c1', coachName: null });
    expect(getJoinedCoach('u1')?.coachName).toBeNull();
  });

  it('ignores a malformed value instead of throwing', () => {
    localStorage.setItem(JOINED_COACH_KEY, '{not json');
    expect(getJoinedCoach('u1')).toBeNull();
    localStorage.setItem(JOINED_COACH_KEY, JSON.stringify({ userId: 'u1' }));
    expect(getJoinedCoach('u1')).toBeNull();
  });

  it('is gone after clearJoinedCoach, and survives clearing the invite continuation', () => {
    rememberJoinedCoach({ userId: 'u1', coachId: 'c1', coachName: 'יעל' });
    clearInviteContinuation();
    expect(getJoinedCoach('u1')).not.toBeNull();
    clearJoinedCoach();
    expect(getJoinedCoach('u1')).toBeNull();
  });
});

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
