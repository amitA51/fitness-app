// ============================================================================
// COACH PLATFORM — Coach-link state probe & cache
// ============================================================================
// Several background features only make sense when somebody else can write to
// this user's data or message them: the unread-messages poll, and the Realtime
// channels that reflect a coach's edits. For a self-guided user — most users —
// they were pure load on an overloaded database (a 30 s poll of 3–5 queries, and
// eight Realtime channels). This answers "is there anyone?" once, cheaply, and
// caches it.

import { readStoredAuthSession } from '../../lib/supabase';
import { logger } from '../../utils/logger';
import { getCurrentUser } from '../supabaseAuth';
import { announceCoachLinkState, coachLinksGeneration } from './coachLinkEvents';
import { requireClient } from './mappers';

/** One ACTIVE coach-client link, in either role. */
export interface CoachLink {
  coachId: string;
  clientId: string;
}

export interface CoachLinkState {
  /** Every active link this user is part of, as coach or as client. */
  links: readonly CoachLink[];
  /** Coaches with an active link where this user is the CLIENT — they can edit this user's data. */
  coachIds: readonly string[];
  /** True when this user coaches at least one active client. */
  hasClients: boolean;
  /** True when this user owns or belongs to at least one group chat. */
  hasGroups: boolean;
}

/** True when the user has anyone to exchange messages with. */
export const hasMessagingPeers = (state: CoachLinkState): boolean =>
  state.links.length > 0 || state.hasGroups;

/**
 * How long a known answer is reused. Links and groups change rarely, and a
 * change made on this device (an invite accepted, a disconnect) drops it at once
 * (notifyCoachLinksChanged in ./coachLinkEvents).
 */
const LINK_STATE_TTL_MS = 10 * 60_000;
/**
 * After failed probes in a row, how long before asking again: 1, 2, then every
 * 5 minutes — the server may be struggling. While the page is visible a timer
 * asks on its own, so a coach-linked user whose first probe failed still gets
 * live coach edits without having to leave and come back to the app.
 */
const LINK_STATE_RETRY_MS = [60_000, 120_000, 300_000] as const;
const LINK_STATE_MAX_RETRY_MS = 300_000;

const retryDelayFor = (failures: number): number =>
  LINK_STATE_RETRY_MS[Math.min(Math.max(failures, 1), LINK_STATE_RETRY_MS.length) - 1] ??
  LINK_STATE_MAX_RETRY_MS;

interface LinkStateCacheEntry {
  userId: string;
  state: CoachLinkState | null;
  at: number;
  /** coachLinksGeneration() when the probe STARTED: a link change since makes it stale. */
  generation: number;
}

let linkStateCache: LinkStateCacheEntry | null = null;
let linkStateInFlight: {
  userId: string;
  generation: number;
  promise: Promise<CoachLinkState | null>;
} | null = null;
/** Probes in a row that could not get an answer (failed, or auth could not name the user). */
let linkProbeFailures = 0;
let linkStateRetryTimer: ReturnType<typeof setTimeout> | null = null;

const clearLinkStateRetry = (): void => {
  if (linkStateRetryTimer !== null) clearTimeout(linkStateRetryTimer);
  linkStateRetryTimer = null;
};

/**
 * The state could not be learned: count it and ask again after the backoff, if
 * the page is on screen then. Counted once per retry, not once per caller — the
 * unread badge, the reflection hook and the day card all ask on mount, and
 * three "unknown"s at once must not jump the backoff to five minutes. A hidden
 * page is left alone: every surface re-reads the state when it comes back to
 * the foreground, and that read probes once the backoff has passed.
 */
const noteLinkStateUnknown = (): void => {
  if (typeof window === 'undefined' || linkStateRetryTimer !== null) return;
  linkProbeFailures++;
  linkStateRetryTimer = setTimeout(() => {
    linkStateRetryTimer = null;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    void getCoachLinkState();
  }, retryDelayFor(linkProbeFailures));
};

/** Forget the cached answer, so the next `getCoachLinkState()` asks the server. */
export const invalidateCoachLinkState = (): void => {
  linkStateCache = null;
  linkProbeFailures = 0;
  clearLinkStateRetry();
};

/**
 * Forget the cached answer only when it says this user has NO link. An open or
 * read thread proves a link exists, so a "nobody" answer is stale; a cached
 * answer that already lists links is right, and dropping it on every incoming
 * message only re-probed the server for nothing.
 */
export const invalidateCoachLinkStateIfNoLinks = (): void => {
  if (linkStateCache?.state && linkStateCache.state.links.length === 0) {
    invalidateCoachLinkState();
  }
};

/** A session is stored on this device, so a "no user" from auth is a lookup failure, not a sign-out. */
const isSignedInOnThisDevice = (): boolean => {
  try {
    return readStoredAuthSession() !== null;
  } catch {
    return false;
  }
};

/** Three tiny reads, no automatic retries (the cache decides when to ask again). */
const probeCoachLinkState = async (
  supabase: ReturnType<typeof requireClient>,
  userId: string
): Promise<CoachLinkState | null> => {
  const [links, ownedGroups, memberGroups] = await Promise.all([
    supabase
      .from('coach_clients')
      .select('coach_id, client_id')
      .or(`coach_id.eq.${userId},client_id.eq.${userId}`)
      .eq('status', 'active')
      .retry(false),
    supabase.from('client_groups').select('id').eq('coach_id', userId).limit(1).retry(false),
    supabase
      .from('client_group_members')
      .select('group_id')
      .eq('client_id', userId)
      .limit(1)
      .retry(false),
  ]);
  const failure = links.error ?? ownedGroups.error ?? memberGroups.error;
  if (failure) {
    logger.db.warn('Coach link probe failed', failure);
    return null;
  }

  const active: CoachLink[] = [];
  const coachIdSet = new Set<string>();
  let hasClients = false;
  for (const row of (links.data ?? []) as { coach_id: string; client_id: string }[]) {
    active.push({ coachId: row.coach_id, clientId: row.client_id });
    if (row.client_id === userId) coachIdSet.add(row.coach_id);
    if (row.coach_id === userId) hasClients = true;
  }
  return {
    links: active,
    coachIds: [...coachIdSet],
    hasClients,
    hasGroups: (ownedGroups.data?.length ?? 0) > 0 || (memberGroups.data?.length ?? 0) > 0,
  };
};

/**
 * This user's coach links and groups, cached for LINK_STATE_TTL_MS (per user)
 * and shared by every caller — one probe in flight at a time. Resolves null when
 * it is not known: signed out, offline, or the probe failed (then asked again
 * after 1, 2, 5 minutes — see LINK_STATE_RETRY_MS — and COACH_LINK_STATE_EVENT
 * fires once it is known). Callers treat null as "do nothing new now".
 */
export const getCoachLinkState = async (): Promise<CoachLinkState | null> => {
  let supabase: ReturnType<typeof requireClient>;
  try {
    supabase = requireClient();
  } catch {
    return null;
  }
  const user = await getCurrentUser().catch(() => null);
  if (!user) {
    // Signed in here but auth could not name the user (a refresh cooldown on an
    // overloaded server): unknown, not "nobody" — try again later.
    if (isSignedInOnThisDevice()) noteLinkStateUnknown();
    return null;
  }
  const userId = user.id;
  const generation = coachLinksGeneration();

  const cached = linkStateCache;
  if (cached?.userId === userId && cached.generation === generation) {
    const ttl = cached.state ? LINK_STATE_TTL_MS : retryDelayFor(linkProbeFailures);
    if (Date.now() - cached.at < ttl) return cached.state;
  }
  if (linkStateInFlight?.userId === userId && linkStateInFlight.generation === generation) {
    return linkStateInFlight.promise;
  }

  const promise: Promise<CoachLinkState | null> = probeCoachLinkState(supabase, userId)
    .catch((err) => {
      logger.db.warn('Coach link probe threw', err);
      return null;
    })
    .then((state) => {
      // A link changed while this probe was on the wire: its answer may predate
      // the change, so it must not overwrite the newer probe's.
      if (generation !== coachLinksGeneration()) return state;
      const recovered = state !== null && linkProbeFailures > 0;
      linkStateCache = { userId, state, at: Date.now(), generation };
      if (state === null) {
        noteLinkStateUnknown();
      } else {
        linkProbeFailures = 0;
        clearLinkStateRetry();
        // Surfaces that read null meanwhile are waiting for this answer.
        if (recovered) announceCoachLinkState();
      }
      return state;
    })
    .finally(() => {
      if (linkStateInFlight?.promise === promise) linkStateInFlight = null;
    });
  linkStateInFlight = { userId, generation, promise };
  return promise;
};
