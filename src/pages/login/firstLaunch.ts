/**
 * SPARKOS FITNESS — first launch vs. a returning visitor on the login screen.
 *
 * A brand-new install opens on a short welcome whose main action starts
 * onboarding as a guest; sign-up is offered later, once the user has seen a
 * plan. Everyone who is coming back to sign in (signed out, session ended, a
 * guest who asked to sign in, an invite link) lands on the sign-in choice
 * instead, because for them the welcome would only be one more tap.
 */

import { getPendingInviteRedirect } from '../../services/authContinuation';
import { isGuestClaimPending } from '../../services/guestClaim';
import { LAST_SIGNED_IN_USER_ID_KEY } from '../../services/userScopedLocalData';

/**
 * Device-level, deliberately NOT in USER_SCOPED_STORAGE_REGISTRY: a sign-out
 * wipes the account's data but must still return the person to the sign-in
 * choice, not to the first-launch welcome.
 */
export const WELCOME_SEEN_KEY = 'sparkos_welcome_seen_v1';

/**
 * "Open the sign-up form" — set by the soft offer at the end of onboarding,
 * read once by the login screen. Session-scoped so it never outlives the tab.
 */
export const SIGN_UP_INTENT_KEY = 'sparkos_login_signup_intent';

/** AuthContext's own guest flag (SKIP_AUTH_STORAGE_KEY there). */
const GUEST_MODE_KEY = 'skip_auth';

const read = (storage: Storage, key: string): string | null => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

export function markWelcomeSeen(): void {
  try {
    localStorage.setItem(WELCOME_SEEN_KEY, 'true');
  } catch {
    // Storage unavailable: the welcome shows again next time, nothing breaks.
  }
}

/** True only for a device that has never been past the login screen. */
export function shouldShowWelcome(): boolean {
  if (read(localStorage, WELCOME_SEEN_KEY) === 'true') return false;
  // An account lived here (its session ended or expired): sign in again.
  if (read(localStorage, LAST_SIGNED_IN_USER_ID_KEY)) return false;
  // A guest who tapped "sign in" from inside the app.
  if (isGuestClaimPending()) return false;
  // An invite link needs an account; the choice screen has sign-up on it.
  if (getPendingInviteRedirect()) return false;
  return true;
}

/** The device is in guest mode right now (readable outside AuthProvider). */
export function isGuestDevice(): boolean {
  return read(localStorage, GUEST_MODE_KEY) === 'true';
}

export function requestSignUpForm(): void {
  try {
    sessionStorage.setItem(SIGN_UP_INTENT_KEY, 'true');
  } catch {
    // ignore: the login screen then opens on the choice step
  }
}

export function hasSignUpIntent(): boolean {
  return read(sessionStorage, SIGN_UP_INTENT_KEY) === 'true';
}

/** Read and clear: the form opens once, a later visit starts from the choice. */
export function consumeSignUpIntent(): boolean {
  const pending = hasSignUpIntent();
  if (pending) {
    try {
      sessionStorage.removeItem(SIGN_UP_INTENT_KEY);
    } catch {
      // ignore
    }
  }
  return pending;
}
