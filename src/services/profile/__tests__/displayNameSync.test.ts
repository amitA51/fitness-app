// ============================================================================
// One name: the public display name (what a coach sees) is filled from the
// local name once, never over a name the user chose, and follows a Settings
// edit. Guests are never touched.
// ============================================================================

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DISPLAY_NAME_UPDATED_EVENT,
  fillDisplayNameOnce,
  isUnsetDisplayName,
  onDisplayNameUpdated,
  pushDisplayNameFromSettings,
} from '../displayNameSync';
import type { ProfilePatch, ProfilePublic } from '../types';

const getMyProfile = vi.hoisted(() => vi.fn<[], Promise<ProfilePublic | null>>());
const updateProfile = vi.hoisted(() =>
  vi.fn((_patch: ProfilePatch) => Promise.resolve({ error: null as string | null }))
);

vi.mock('../profileService', () => ({
  getMyProfile: () => getMyProfile(),
  updateProfile: (patch: ProfilePatch) => updateProfile(patch),
}));

const serverProfile = (displayName: string | null): ProfilePublic => ({
  id: 'u1',
  displayName,
  bio: null,
  avatarUrl: null,
  isPublic: false,
});

const signedIn = { userId: 'u1', email: 'dana.cohen92@example.com', localName: ' דנה כהן ' };

beforeEach(() => {
  localStorage.clear();
  getMyProfile.mockReset();
  updateProfile.mockReset();
  updateProfile.mockResolvedValue({ error: null });
});

describe('isUnsetDisplayName', () => {
  it('treats empty and the sign-up email-prefix default as never chosen', () => {
    expect(isUnsetDisplayName(null, 'a@b.c')).toBe(true);
    expect(isUnsetDisplayName('   ', 'a@b.c')).toBe(true);
    expect(isUnsetDisplayName('Dana.Cohen92', 'dana.cohen92@example.com')).toBe(true);
  });

  it('treats any other name as the user’s own', () => {
    expect(isUnsetDisplayName('Dana Cohen', 'dana.cohen92@example.com')).toBe(false);
    expect(isUnsetDisplayName('דנה', null)).toBe(false);
  });
});

describe('fillDisplayNameOnce', () => {
  it('fills an empty display name from the local name (trimmed)', async () => {
    getMyProfile.mockResolvedValue(serverProfile(null));

    expect(await fillDisplayNameOnce(signedIn)).toBe(true);
    expect(updateProfile).toHaveBeenCalledWith({ displayName: 'דנה כהן' });
  });

  it('replaces the email prefix the sign-up trigger wrote', async () => {
    getMyProfile.mockResolvedValue(serverProfile('dana.cohen92'));

    expect(await fillDisplayNameOnce(signedIn)).toBe(true);
    expect(updateProfile).toHaveBeenCalledWith({ displayName: 'דנה כהן' });
  });

  it('never overwrites a name the user set publicly, and does not ask again', async () => {
    getMyProfile.mockResolvedValue(serverProfile('Dana the Lifter'));

    expect(await fillDisplayNameOnce(signedIn)).toBe(false);
    expect(updateProfile).not.toHaveBeenCalled();

    await fillDisplayNameOnce(signedIn);
    expect(getMyProfile).toHaveBeenCalledTimes(1);
  });

  it('runs once: a second load after a fill does not write again', async () => {
    getMyProfile.mockResolvedValue(serverProfile(null));
    await fillDisplayNameOnce(signedIn);
    await fillDisplayNameOnce(signedIn);

    expect(updateProfile).toHaveBeenCalledTimes(1);
    expect(getMyProfile).toHaveBeenCalledTimes(1);
  });

  it('retries on the next load when the write failed', async () => {
    getMyProfile.mockResolvedValue(serverProfile(null));
    updateProfile.mockResolvedValueOnce({ error: 'network' });

    expect(await fillDisplayNameOnce(signedIn)).toBe(false);
    expect(await fillDisplayNameOnce(signedIn)).toBe(true);
    expect(updateProfile).toHaveBeenCalledTimes(2);
  });

  it('a guest (no user id) is untouched', async () => {
    expect(await fillDisplayNameOnce({ ...signedIn, userId: null })).toBe(false);
    expect(getMyProfile).not.toHaveBeenCalled();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('does nothing without a local name', async () => {
    expect(await fillDisplayNameOnce({ ...signedIn, localName: '  ' })).toBe(false);
    expect(getMyProfile).not.toHaveBeenCalled();
  });

  it('does nothing when the profile cannot be read (offline, migration missing)', async () => {
    getMyProfile.mockResolvedValue(null);
    expect(await fillDisplayNameOnce(signedIn)).toBe(false);
    expect(updateProfile).not.toHaveBeenCalled();
  });
});

describe('pushDisplayNameFromSettings', () => {
  it('updates the display name and announces it to an open public editor', async () => {
    const heard: string[] = [];
    const stop = onDisplayNameUpdated((name) => heard.push(name));

    expect(await pushDisplayNameFromSettings({ userId: 'u1', localName: 'יואב' })).toBe(true);
    expect(updateProfile).toHaveBeenCalledWith({ displayName: 'יואב' });
    expect(heard).toEqual(['יואב']);
    stop();
  });

  it('after a Settings edit the fill never revisits the account', async () => {
    await pushDisplayNameFromSettings({ userId: 'u1', localName: 'יואב' });
    getMyProfile.mockResolvedValue(serverProfile('u1-prefix'));

    await fillDisplayNameOnce({ userId: 'u1', email: 'u1-prefix@x.io', localName: 'יואב' });
    expect(getMyProfile).not.toHaveBeenCalled();
  });

  it('does not push an empty name', async () => {
    expect(await pushDisplayNameFromSettings({ userId: 'u1', localName: '   ' })).toBe(false);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('caps the name at the public editor’s 60 characters', async () => {
    await pushDisplayNameFromSettings({ userId: 'u1', localName: 'א'.repeat(80) });
    expect(updateProfile).toHaveBeenCalledWith({ displayName: 'א'.repeat(60) });
  });

  it('ignores a malformed event', () => {
    const heard: string[] = [];
    const stop = onDisplayNameUpdated((name) => heard.push(name));
    window.dispatchEvent(new CustomEvent(DISPLAY_NAME_UPDATED_EVENT, { detail: 42 }));
    expect(heard).toEqual([]);
    stop();
  });
});
