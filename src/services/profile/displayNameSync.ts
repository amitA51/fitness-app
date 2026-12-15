// ============================================================================
// ONE NAME — keeps the public `profiles.display_name` (what a coach sees for
// this trainee) in step with the local name (`user_profile.name`: the greeting,
// typed in onboarding and Settings › פרטים אישיים).
//
//   • Fill once: a signed-in user whose display name was never chosen gets the
//     local name. "Never chosen" = empty, OR the email prefix that the sign-up
//     trigger `handle_new_user()` writes when the auth metadata has no name
//     (20260529000000_coach_platform.sql) — that default is what made an email
//     sign-up appear to the coach as `dana.cohen92`. A name the user set in the
//     public editor is never overwritten by the fill.
//   • Settings edit: changing the local name while signed in updates both.
//   • Guests have only the local name; nothing here runs without a session.
// ============================================================================

import { logger } from '../../utils/logger';
import { getMyProfile, updateProfile } from './profileService';

/** The public editor's own cap (ProfileEditSection `maxLength`). */
export const DISPLAY_NAME_MAX = 60;

/** Window event carrying the new display name, so an open public editor follows. */
export const DISPLAY_NAME_UPDATED_EVENT = 'PROFILE_DISPLAY_NAME_UPDATED';

const FILLED_KEY_PREFIX = 'display_name_filled_v1:';

const filledKey = (userId: string): string => `${FILLED_KEY_PREFIX}${userId}`;

const hasFilled = (userId: string): boolean => {
  try {
    return localStorage.getItem(filledKey(userId)) === '1';
  } catch {
    return false;
  }
};

const markFilled = (userId: string): void => {
  try {
    localStorage.setItem(filledKey(userId), '1');
  } catch {
    // Storage unavailable — the fill may run again, and finds the name set.
  }
};

const normalizeName = (name: unknown): string =>
  typeof name === 'string' ? name.trim().slice(0, DISPLAY_NAME_MAX) : '';

/**
 * Whether a display name was never chosen by the user: empty, or exactly the
 * email prefix the sign-up trigger defaults it to.
 */
export function isUnsetDisplayName(
  displayName: string | null | undefined,
  email: string | null | undefined
): boolean {
  const current = (displayName ?? '').trim();
  if (!current) return true;
  const prefix = (email ?? '').split('@')[0]?.trim() ?? '';
  return prefix.length > 0 && current.toLowerCase() === prefix.toLowerCase();
}

const announce = (displayName: string): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(DISPLAY_NAME_UPDATED_EVENT, { detail: displayName }));
};

/** Subscribe to display-name changes made outside the public editor. Returns unsubscribe. */
export function onDisplayNameUpdated(listener: (displayName: string) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<unknown>).detail;
    if (typeof detail === 'string') listener(detail);
  };
  window.addEventListener(DISPLAY_NAME_UPDATED_EVENT, handler);
  return () => window.removeEventListener(DISPLAY_NAME_UPDATED_EVENT, handler);
}

/**
 * Fill an unset display name from the local name, at most once per account.
 * Returns true when it wrote. A failed read or write is retried on the next
 * load (nothing is marked); a display name the user chose marks the account
 * done, so the fill can never overwrite it later.
 */
export async function fillDisplayNameOnce(input: {
  userId: string | null | undefined;
  email: string | null | undefined;
  localName: string;
}): Promise<boolean> {
  const { userId, email } = input;
  const name = normalizeName(input.localName);
  if (!userId || !name || hasFilled(userId)) return false;
  try {
    const profile = await getMyProfile();
    // null = unconfigured / signed out / migration missing / read failed.
    if (!profile || profile.id !== userId) return false;
    if (!isUnsetDisplayName(profile.displayName, email)) {
      markFilled(userId);
      return false;
    }
    const { error } = await updateProfile({ displayName: name });
    if (error) return false;
    markFilled(userId);
    announce(name);
    return true;
  } catch (err) {
    logger.db.warn('fillDisplayNameOnce failed', err);
    return false;
  }
}

/**
 * The user changed the local name in Settings while signed in: make it the
 * public display name too. An empty name is not pushed (the public editor
 * requires one). Returns true when the server accepted it.
 */
export async function pushDisplayNameFromSettings(input: {
  userId: string;
  localName: string;
}): Promise<boolean> {
  const name = normalizeName(input.localName);
  if (!name) return false;
  try {
    const { error } = await updateProfile({ displayName: name });
    if (error) return false;
    // The user has now chosen a public name; the fill must never revisit it.
    markFilled(input.userId);
    announce(name);
    return true;
  } catch (err) {
    logger.db.warn('pushDisplayNameFromSettings failed', err);
    return false;
  }
}
