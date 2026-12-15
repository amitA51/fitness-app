// ============================================================================
// SPARKOS FITNESS - Auth Context
// Wraps Supabase auth state changes in a proper React context.
// Replaces the legacy window-event bus (`supabase_auth_change`, `skip_auth`).
// ============================================================================

import type { Session, User } from '@supabase/supabase-js';
import {
  type ReactNode,
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { markGuestClaimPending } from '../services/guestClaim';
import { logger } from '../utils/logger';
import { AuthNoticeBar } from './AuthNoticeBar';
import { useAuthSessionSync } from './useAuthSessionSync';

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

export type AuthStatus = 'loading' | 'authenticated' | 'guest' | 'unauthenticated';

/**
 * A one-line explanation of an auth change the user did not ask for, or could
 * not see happen. Rendered by the provider itself: the app's toast container
 * lives inside the signed-in shell, which unmounts at exactly these moments.
 *   session_ended   — the session ended without a sign-out on this device
 *                     (expired, signed out everywhere, account deleted).
 *   guest_data_kept — a guest signed in for the first time and what they had
 *                     saved here now belongs to the account.
 */
export type AuthNotice = 'session_ended' | 'guest_data_kept';

export const AUTH_NOTICE_TEXT: Readonly<Record<AuthNotice, string>> = {
  session_ended: 'החיבור לחשבון הסתיים. התחברו שוב כדי להמשיך.',
  guest_data_kept: 'הנתונים ששמרתם כאורח עברו לחשבון שלכם.',
};

/** The confirmation goes away on its own; the session notice waits for the user. */
const GUEST_DATA_NOTICE_MS = 6_000;

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  status: AuthStatus;
  /** True when the user has explicitly chosen to use the app without auth. */
  isGuest: boolean;
  /** The auth notice on screen, if any. */
  notice: AuthNotice | null;
  /** Skip auth for this device — enables local-only mode. */
  skipAuth: () => void;
  /** Clear guest mode (used before sending user back to login). */
  clearGuest: () => void;
  /** Close the auth notice. */
  dismissNotice: () => void;
}

const SKIP_AUTH_STORAGE_KEY = 'skip_auth';

function readInitialGuest(): boolean {
  try {
    return localStorage.getItem(SKIP_AUTH_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ----------------------------------------------------------------------------
// Provider
// ----------------------------------------------------------------------------

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(readInitialGuest);
  const [status, setStatus] = useState<AuthStatus>(() =>
    !isSupabaseConfigured() || !supabase
      ? readInitialGuest()
        ? 'guest'
        : 'unauthenticated'
      : 'loading'
  );

  // Keep a ref to the guest flag so onAuthStateChange can read latest value
  // without needing to re-subscribe on every change.
  const isGuestRef = useRef(isGuest);
  useEffect(() => {
    isGuestRef.current = isGuest;
  }, [isGuest]);

  // Read by the start-up fallbacks, which run long after the effect captured
  // its closure.
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  // Who the last auto-pull was for, and when. Null whenever nobody is signed
  // in, so the next sign-in always counts as new and pulls.
  const lastPullRef = useRef<{ userId: string; at: number } | null>(null);

  const [notice, setNotice] = useState<AuthNotice | null>(null);
  // Who is painted as signed in right now. A SIGNED_OUT only needs explaining
  // when somebody was.
  const appliedUserIdRef = useRef<string | null>(null);

  useAuthSessionSync({
    isGuestRef,
    statusRef,
    lastPullRef,
    appliedUserIdRef,
    setSession,
    setIsGuest,
    setStatus,
    setNotice,
  });

  // Listen for auth:session-expired events dispatched by API layers or token
  // refresh failures. Resets auth state to unauthenticated so the login screen
  // is shown, with a notice saying why. (It used to be a toast, but the toast
  // container lives in the signed-in shell, which unmounts right here — so the
  // message was never seen.)
  useEffect(() => {
    const handler = () => {
      logger.auth.info('Session expired — signing out');
      lastPullRef.current = null;
      appliedUserIdRef.current = null;
      setSession(null);
      setIsGuest(false);
      setStatus('unauthenticated');
      setNotice('session_ended');
    };
    window.addEventListener('auth:session-expired', handler);
    return () => window.removeEventListener('auth:session-expired', handler);
  }, []);

  // The guest-data confirmation is a one-liner; it leaves on its own.
  useEffect(() => {
    if (notice !== 'guest_data_kept') return;
    const timer = setTimeout(() => setNotice(null), GUEST_DATA_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const skipAuth = useCallback(() => {
    try {
      localStorage.setItem(SKIP_AUTH_STORAGE_KEY, 'true');
    } catch {
      // ignore storage errors
    }
    setIsGuest(true);
    setNotice(null);
    if (!session) setStatus('guest');
  }, [session]);

  const clearGuest = useCallback(() => {
    // Leaving guest mode to sign in: the first account adopts what the guest
    // saved here, instead of the sign-in wiping it (services/guestClaim).
    if (isGuestRef.current) markGuestClaimPending();
    try {
      localStorage.removeItem(SKIP_AUTH_STORAGE_KEY);
    } catch {
      // ignore
    }
    setIsGuest(false);
    if (!session) setStatus('unauthenticated');
  }, [session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      status,
      isGuest,
      notice,
      skipAuth,
      clearGuest,
      dismissNotice,
    }),
    [session, status, isGuest, notice, skipAuth, clearGuest, dismissNotice]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {notice && (
        <AuthNoticeBar
          tone={notice === 'guest_data_kept' ? 'accent' : 'neutral'}
          message={AUTH_NOTICE_TEXT[notice]}
          onDismiss={dismissNotice}
        />
      )}
    </AuthContext.Provider>
  );
}

// ----------------------------------------------------------------------------
// Hook
// ----------------------------------------------------------------------------

export function useAuth(): AuthContextValue {
  const ctx = use(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
