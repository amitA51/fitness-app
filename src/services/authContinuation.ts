import { isNativePlatform } from '../utils/platform';
import { PUBLIC_SITE_ORIGIN } from '../utils/publicSite';
import type { UserScopedDataCleanupOptions } from './userScopedLocalData';
import { PENDING_AUTH_REDIRECT_KEY, PENDING_INVITE_CODE_KEY } from './userScopedLocalData';

export const INVITE_CONTINUATION_CHANGED_EVENT = 'auth:invite-continuation-changed';

const normalizeInviteCode = (value: string | null | undefined): string | null => {
  const code = value?.trim().toUpperCase() ?? '';
  return code.length > 0 && code.length <= 64 ? code : null;
};

const invitePath = (code: string): string => `/join?code=${encodeURIComponent(code)}`;

const notifyContinuationChanged = (): void => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(INVITE_CONTINUATION_CHANGED_EVENT));
  }
};

/** Save an invite code and its strictly internal destination before login. */
export const rememberInviteContinuation = (value: string): string | null => {
  const code = normalizeInviteCode(value);
  if (!code || typeof window === 'undefined') return null;

  const redirect = invitePath(code);
  try {
    window.localStorage.setItem(PENDING_INVITE_CODE_KEY, code);
    window.localStorage.setItem(PENDING_AUTH_REDIRECT_KEY, redirect);
    notifyContinuationChanged();
    return redirect;
  } catch {
    return null;
  }
};

export const getPendingInviteCode = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeInviteCode(window.localStorage.getItem(PENDING_INVITE_CODE_KEY));
  } catch {
    return null;
  }
};

const validateInviteRedirect = (value: string | null): string | null => {
  if (!value || typeof window === 'undefined') return null;
  try {
    const url = new URL(value, window.location.origin); // origin-ok: parses an in-app path
    if (url.origin !== window.location.origin || url.pathname !== '/join') return null; // origin-ok: same-origin check
    const code = normalizeInviteCode(url.searchParams.get('code'));
    return code ? invitePath(code) : null;
  } catch {
    return null;
  }
};

/** Return a continuation only when its path and code match the stored invite. */
export const getPendingInviteRedirect = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const redirect = validateInviteRedirect(window.localStorage.getItem(PENDING_AUTH_REDIRECT_KEY));
    const code = getPendingInviteCode();
    if (!redirect || !code) return null;
    return redirect === invitePath(code) ? redirect : null;
  } catch {
    return null;
  }
};

/** Preserve the invite only for the sign-in transition that will consume it. */
export const getInviteContinuationCleanupOptions = (): UserScopedDataCleanupOptions | undefined => {
  if (!getPendingInviteRedirect()) return undefined;
  return {
    preserveLocalStorageKeys: [PENDING_INVITE_CODE_KEY, PENDING_AUTH_REDIRECT_KEY],
  };
};

/** Read the explicit Login ?next= value only if it is a safe invite destination. */
export const getInviteRedirectFromSearch = (search: string): string | null => {
  const requested = new URLSearchParams(search).get('next');
  return validateInviteRedirect(requested) ?? getPendingInviteRedirect();
};

/**
 * Use the invite URL for email-confirmation and OAuth callbacks when one exists.
 *
 * Inside the Android / iOS apps `window.location.origin` is `https://localhost`
 * (or `capacitor://localhost`), which no mail client can open, so an invited
 * trainee who signed up in the app got a confirmation link that went nowhere.
 * There the link points at the public site instead; its /join page finishes
 * the invite, and the App Links filter hands /join back to the installed app.
 */
export const getInviteConfirmationRedirectUrl = (): string | undefined => {
  const redirect = getPendingInviteRedirect();
  if (!redirect || typeof window === 'undefined') return undefined;
  const origin = isNativePlatform() ? PUBLIC_SITE_ORIGIN : window.location.origin;
  return new URL(redirect, origin).toString();
};

export const clearInviteContinuation = (): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PENDING_INVITE_CODE_KEY);
    window.localStorage.removeItem(PENDING_AUTH_REDIRECT_KEY);
  } catch {
    // Best-effort only. The next user-scoped cleanup will retry.
  }
  notifyContinuationChanged();
};

// ---- After the invite: "you joined this coach" -----------------------------
//
// A brand-new account accepts its invite BEFORE it has done onboarding, and the
// app shell (with its toast host) unmounts the moment the continuation above is
// cleared. This marker carries the join across that swap, so onboarding can skip
// the who-are-you question and say who the trainee is linked to. Onboarding
// clears it when it finishes. It names its account, and a different account
// never reads it, so a shared phone cannot show one user's coach to another.

/** localStorage key of the joined-coach marker. */
export const JOINED_COACH_KEY = 'sparkos_joined_coach_v1';

export interface JoinedCoachMarker {
  userId: string;
  coachId: string;
  /** The coach's public name, or null when it could not be read. */
  coachName: string | null;
}

/** Record that `userId` just joined a coach. Best-effort, never throws. */
export const rememberJoinedCoach = (marker: JoinedCoachMarker): void => {
  if (typeof window === 'undefined' || !marker.userId) return;
  try {
    window.localStorage.setItem(JOINED_COACH_KEY, JSON.stringify(marker));
  } catch {
    // Storage full or blocked: onboarding then asks the who question as before.
  }
};

/** The marker for `userId`, or null (none, malformed, or another account's). */
export const getJoinedCoach = (userId: string | null | undefined): JoinedCoachMarker | null => {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(JOINED_COACH_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { userId: owner, coachId, coachName } = parsed as Record<string, unknown>;
    if (owner !== userId || typeof coachId !== 'string') return null;
    const name = typeof coachName === 'string' && coachName.trim() ? coachName.trim() : null;
    return { userId, coachId, coachName: name };
  } catch {
    return null;
  }
};

export const clearJoinedCoach = (): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(JOINED_COACH_KEY);
  } catch {
    // Best-effort only.
  }
};
