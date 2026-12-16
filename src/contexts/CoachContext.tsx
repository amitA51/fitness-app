// ============================================================================
// SPARKOS FITNESS - Coach Context
// ============================================================================
// Exposes ONE signal for "which app is this": role / isCoach — the server-side
// SSOT (profiles.role). Coach status is a property of the ACCOUNT, assigned by
// the app owner; everyone defaults to trainee. There is deliberately NO local
// preference that can put a user into the coach shell — the server role decides
// which shell renders AND what the user is allowed to do (RLS-backed).
//
// Lightweight: it only hits the network once when authenticated, and degrades
// gracefully offline/guest.
//
// Never a wall: `loading` clears after at most READ_WAIT_MS even when the
// server does not answer, leaving the cached role from the last visit in place.
// The reads keep running, and a late answer still updates the role.

import type React from 'react';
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
import type { CoachProfile, CoachSubscription, UserRole } from '../types/coach';
import { logger } from '../utils/logger';
import { withTimeout } from '../utils/withTimeout';
import { useAuth } from './AuthContext';

/** First-paint hint so a returning coach doesn't flash the trainee shell while
 * the network resolves. The server (profiles.role) always wins on hydration. */
const CACHED_ROLE_KEY = 'cached_role';
const DISPLAY_NAME_FILLED_PREFIX = 'display_name_filled_v1:';

const loadMyProfile = async () => {
  const { getMyProfile } = await import('../services/coach/profileService');
  return getMyProfile();
};

const loadMyCoachDetails = async () => {
  const { getMyCoachProfile, getMySubscription } = await import(
    '../services/coach/relationshipService'
  );
  return Promise.allSettled([getMyCoachProfile(), getMySubscription()]);
};

/** How long screens that need the role wait for the server before using the cache. */
export const READ_WAIT_MS = 4_000;

const readCachedRole = (): UserRole | null => {
  try {
    const v = localStorage.getItem(CACHED_ROLE_KEY);
    return v === 'coach' || v === 'trainee' ? v : null;
  } catch {
    return null;
  }
};

const writeCachedRole = (role: UserRole | null): void => {
  try {
    if (role) localStorage.setItem(CACHED_ROLE_KEY, role);
    else localStorage.removeItem(CACHED_ROLE_KEY);
  } catch {
    /* best-effort */
  }
};

interface CoachContextValue {
  /** True when the user's server-side role is 'coach'. Decides which shell
   * renders AND what the user may do. */
  isCoach: boolean;
  /** Server-side role (profiles.role); null until resolved (guest/offline). */
  role: UserRole | null;
  coachProfile: CoachProfile | null;
  subscription: CoachSubscription | null;
  /** True until the first server read settles, READ_WAIT_MS at most. While
   * true, `role` / `isCoach` reflect the role cached on the last visit. */
  loading: boolean;
  refresh: () => Promise<void>;
  /** Leave coach mode entirely (server RPC; refuses with active clients). */
  disable: () => Promise<void>;
}

const CoachContext = createContext<CoachContextValue | null>(null);

export const CoachProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { status, user } = useAuth();
  const [role, setRole] = useState<UserRole | null>(() => readCachedRole());
  const [coachProfile, setCoachProfile] = useState<CoachProfile | null>(null);
  const [subscription, setSubscription] = useState<CoachSubscription | null>(null);
  const [loading, setLoading] = useState(true);
  // Bumped on every refresh, so an answer that lands after a newer refresh (or
  // after sign-out) cannot overwrite the newer state.
  const generationRef = useRef(0);
  // Track last authenticated account so switching users clears stale coach data
  // while transient refresh errors for the SAME user preserve cached state.
  const lastUserIdRef = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    const generation = ++generationRef.current;
    if (status !== 'authenticated') {
      // Guests have no cloud identity → trainee semantics, no coach data.
      lastUserIdRef.current = null;
      setRole(null);
      setCoachProfile(null);
      setSubscription(null);
      setLoading(false);
      return;
    }

    const currentUserId = user?.id ?? null;
    if (
      lastUserIdRef.current !== null &&
      currentUserId !== null &&
      lastUserIdRef.current !== currentUserId
    ) {
      setCoachProfile(null);
      setSubscription(null);
    }
    if (currentUserId !== null) {
      lastUserIdRef.current = currentUserId;
    }

    const cachedRole = readCachedRole();

    const applyCoachResults = (
      coachRes: PromiseSettledResult<CoachProfile | null>,
      subRes: PromiseSettledResult<CoachSubscription | null>
    ): CoachProfile | null => {
      const coachProf = coachRes.status === 'fulfilled' ? coachRes.value : null;
      // Only overwrite coachProfile/subscription when their read fulfilled;
      // a rejected DB/network call preserves existing cached state.
      if (coachRes.status === 'fulfilled') setCoachProfile(coachRes.value);
      if (subRes.status === 'fulfilled') setSubscription(subRes.value);
      if (coachRes.status === 'rejected') {
        logger.app.warn('CoachContext read failed', coachRes.reason);
      }
      if (subRes.status === 'rejected') {
        logger.app.warn('CoachContext read failed', subRes.reason);
      }
      return coachProf;
    };

    const settled = (async () => {
      // Returning coaches fetch profile + coach metadata in parallel (no waterfall).
      // Solo trainees fetch ONLY `profiles` first — eliminating 2 wasted Supabase
      // queries and skipping the coach relationship chunk entirely.
      if (cachedRole === 'coach') {
        const [profileRes, coachDetailsRes] = await Promise.allSettled([
          loadMyProfile(),
          loadMyCoachDetails(),
        ]);
        if (generation === generationRef.current) {
          const profile = profileRes.status === 'fulfilled' ? profileRes.value : null;
          if (profileRes.status === 'rejected') {
            logger.app.warn('CoachContext read failed', profileRes.reason);
          }

          let coachProf: CoachProfile | null = null;
          if (coachDetailsRes.status === 'fulfilled') {
            const [coachRes, subRes] = coachDetailsRes.value;
            if (profile?.role === 'trainee') {
              setCoachProfile(null);
              setSubscription(null);
            } else {
              coachProf = applyCoachResults(coachRes, subRes);
            }
          } else {
            logger.app.warn('CoachContext read failed', coachDetailsRes.reason);
          }

          // Role SSOT is profiles.role; fall back to the coach_profiles row for
          // resilience if the profile read failed but coach data exists.
          const resolvedRole: UserRole | null = profile?.role ?? (coachProf ? 'coach' : null);
          // No role at all means the reads failed (rejected or returned null), not
          // that the account has no role. Keep the cached role in that case —
          // flipping a coach to the trainee shell because the server is struggling
          // would be worse than stale.
          if (resolvedRole) {
            setRole(resolvedRole);
            writeCachedRole(resolvedRole);
          }
        }
        return;
      }

      // Solo / uncached path: read profiles.role first.
      let profile: Awaited<ReturnType<typeof loadMyProfile>> = null;
      try {
        profile = await loadMyProfile();
      } catch (err) {
        logger.app.warn('CoachContext read failed', err);
      }
      if (generation !== generationRef.current) return;

      if (profile?.role) {
        setRole(profile.role);
        writeCachedRole(profile.role);
        if (profile.role !== 'coach') {
          setCoachProfile(null);
          setSubscription(null);
          return;
        }
      }

      // Either `profile.role === 'coach'` (first boot as a newly promoted coach)
      // or `profile === null` (profile read failed — fall back to coach_profiles).
      try {
        const [coachRes, subRes] = await loadMyCoachDetails();
        if (generation === generationRef.current) {
          const coachProf = applyCoachResults(coachRes, subRes);
          if (!profile?.role && coachProf) {
            setRole('coach');
            writeCachedRole('coach');
          }
        }
      } catch (err) {
        logger.app.warn('CoachContext read failed', err);
      }
    })();

    try {
      // Screens gated on the role wait READ_WAIT_MS at most. A slower answer is
      // still applied by `settled` when it lands.
      await withTimeout(settled, READ_WAIT_MS, 'CoachContext.refresh');
    } catch (err) {
      logger.app.warn('CoachContext: server slow, continuing with the cached role', err);
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  }, [status, user?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // One name: a trainee who never opens Settings would otherwise appear to the
  // coach under the email prefix the sign-up trigger writes. The fill runs at
  // most once per account (displayNameSync) and never overwrites a chosen name.
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) return;
    let localName = '';
    try {
      if (localStorage.getItem(`${DISPLAY_NAME_FILLED_PREFIX}${user.id}`) === '1') return;
      const stored = JSON.parse(localStorage.getItem('user_profile') ?? 'null') as {
        name?: unknown;
      } | null;
      localName = typeof stored?.name === 'string' ? stored.name.trim() : '';
    } catch {
      localName = '';
    }
    if (!localName) return;

    let cancelled = false;
    void import('../services/profile/displayNameSync')
      .then(({ fillDisplayNameOnce }) => {
        if (cancelled) return;
        return fillDisplayNameOnce({ userId: user.id, email: user.email ?? null, localName });
      })
      .catch((err) => {
        logger.app.warn('CoachContext displayNameSync failed', err);
      });
    return () => {
      cancelled = true;
    };
  }, [status, user?.id, user?.email]);

  const disable = useCallback(async () => {
    const { leaveCoachMode } = await import('../services/coach/relationshipService');
    await leaveCoachMode();
    setCoachProfile(null);
    await refresh();
  }, [refresh]);

  const value = useMemo<CoachContextValue>(
    () => ({
      isCoach: role === 'coach',
      role,
      coachProfile,
      subscription,
      loading,
      refresh,
      disable,
    }),
    [role, coachProfile, subscription, loading, refresh, disable]
  );

  return <CoachContext.Provider value={value}>{children}</CoachContext.Provider>;
};

export const useCoach = (): CoachContextValue => {
  const ctx = use(CoachContext);
  if (!ctx) {
    throw new Error('useCoach must be used within a CoachProvider');
  }
  return ctx;
};

export default CoachContext;
