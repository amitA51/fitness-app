// ============================================================================
// COACH PLATFORM — Relationship service
// ============================================================================
// Coach-mode state (read + voluntary exit), entitlements/seats, and the
// coach<->client links (roster, consent, disconnect). Coach status itself is
// assigned server-side — there is no client path into it. All online (direct
// Supabase).

import type { CoachClient, CoachProfile, CoachSubscription } from '../../types/coach';
import { logger } from '../../utils/logger';
import { getCurrentUser } from '../supabaseAuth';
import { notifyCoachLinksChanged } from './coachLinkEvents';
import {
  DEFAULT_SEAT_LIMIT,
  requireClient,
  toCoachClient,
  toCoachProfile,
  toSubscription,
} from './mappers';

// Embed profiles via the FKs that target public.profiles (the *_id_fkey
// constraints point at auth.users, which PostgREST cannot embed) — see
// migration 20260608000400_coach_clients_profile_fk.
const CLIENT_WITH_PROFILE = '*, client_profile:profiles!coach_clients_client_id_profile_fkey(*)';
const COACH_WITH_PROFILE = '*, coach_profile:profiles!coach_clients_coach_id_profile_fkey(*)';

// ---- Coach mode (coach_profiles) -------------------------------------------

/** Whether the current user has enabled coach mode. */
export const isCoachEnabled = async (): Promise<boolean> => {
  return (await getMyCoachProfile()) !== null;
};

export const getMyCoachProfile = async (): Promise<CoachProfile | null> => {
  let supabase: ReturnType<typeof requireClient>;
  try {
    supabase = requireClient();
  } catch {
    return null;
  }
  const user = await getCurrentUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('coach_profiles')
    .select('id, business_name, bio, settings, created_at, updated_at')
    .eq('id', user.id)
    .maybeSingle();
  if (error) {
    logger.db.error('getMyCoachProfile failed', error);
    // Throw on genuine DB errors so CoachContext preserves cached state instead
    // of overwriting an active coach's profile with null.
    throw new Error(error.message);
  }
  return data ? toCoachProfile(data) : null;
};

/**
 * Leave coach mode via the atomic `leave_coach_mode` RPC. Coach status itself is
 * granted server-side (there is no client path INTO coach mode); this is only
 * the voluntary exit. The server refuses while active/pending client links exist
 * (end those from the roster first). Idempotent.
 */
export const leaveCoachMode = async (): Promise<void> => {
  const supabase = requireClient();
  const user = await getCurrentUser();
  if (!user) throw new Error('unauthenticated');

  const { error } = await supabase.rpc('leave_coach_mode');
  if (error) {
    logger.db.error('leaveCoachMode failed', error);
    throw error;
  }
};

// ---- Entitlements ----------------------------------------------------------

const fetchSubscriptionFor = async (
  supabase: ReturnType<typeof requireClient>,
  userId: string
): Promise<CoachSubscription | null> => {
  const { data, error } = await supabase
    .from('coach_subscriptions')
    .select('coach_id, plan, seat_limit, status, created_at')
    .eq('coach_id', userId)
    .maybeSingle();
  if (error) {
    logger.db.error('getMySubscription failed', error);
    // Throw on genuine DB errors so getSeatUsage never collapses a paid
    // coach's seat limit to 1 and CoachContext keeps its last known plan.
    throw new Error(error.message);
  }
  return data ? toSubscription(data) : null;
};

export const getMySubscription = async (): Promise<CoachSubscription | null> => {
  let supabase: ReturnType<typeof requireClient>;
  try {
    supabase = requireClient();
  } catch {
    return null;
  }
  const user = await getCurrentUser();
  if (!user) return null;
  return fetchSubscriptionFor(supabase, user.id);
};

/** Active-client count vs. seat limit, for gating the invite UI. */
export const getSeatUsage = async (): Promise<{ used: number; limit: number; full: boolean }> => {
  const supabase = requireClient();
  const user = await getCurrentUser();
  if (!user) return { used: 0, limit: 0, full: true };

  const [countRes, sub] = await Promise.all([
    supabase
      .from('coach_clients')
      .select('id', { count: 'exact', head: true })
      .eq('coach_id', user.id)
      .eq('status', 'active'),
    fetchSubscriptionFor(supabase, user.id),
  ]);
  if (countRes.error) {
    logger.db.error('getSeatUsage failed', countRes.error);
    // A failed count must not read as 0 seats used / not-full.
    throw new Error(countRes.error.message);
  }
  const used = countRes.count ?? 0;
  const limit = sub?.seatLimit ?? DEFAULT_SEAT_LIMIT;
  return { used, limit, full: used >= limit };
};

// ---- Roster (coach side) ---------------------------------------------------

export const listClients = async (
  status: CoachClient['status'] | 'all' = 'active'
): Promise<CoachClient[]> => {
  const supabase = requireClient();
  const user = await getCurrentUser();
  if (!user) return [];

  let query = supabase.from('coach_clients').select(CLIENT_WITH_PROFILE).eq('coach_id', user.id);
  if (status !== 'all') query = query.eq('status', status);

  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) {
    logger.db.error('listClients failed', error);
    // Throw so the UI shows its error state — an empty roster on failure
    // renders the misleading "אין מתאמנים" onboarding instead.
    throw new Error(error.message);
  }
  return (data ?? []).map(toCoachClient);
};

export const getClientLink = async (clientId: string): Promise<CoachClient | null> => {
  let supabase: ReturnType<typeof requireClient>;
  try {
    supabase = requireClient();
  } catch {
    return null;
  }
  const user = await getCurrentUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('coach_clients')
    .select(CLIENT_WITH_PROFILE)
    .eq('coach_id', user.id)
    .eq('client_id', clientId)
    .maybeSingle();
  if (error) {
    logger.db.error('getClientLink failed', error);
    // Throw so ClientDetail surfaces SectionError instead of a ghost shell.
    throw new Error(error.message);
  }
  return data ? toCoachClient(data) : null;
};

/** Coach changes a link status (pause/resume/end). */
export const setClientStatus = async (
  linkId: string,
  status: CoachClient['status']
): Promise<{ error: string | null }> => {
  const supabase = requireClient();
  const { error } = await supabase.from('coach_clients').update({ status }).eq('id', linkId);
  if (error) {
    logger.db.error('setClientStatus failed', error);
    return { error: error.message };
  }
  notifyCoachLinksChanged();
  return { error: null };
};

// ---- Trainee side ----------------------------------------------------------

/**
 * The coaches linked to the current user (trainee's "My Coach" view).
 * Pass `throwOnError` where a failed read must not read as "no coach": the
 * screen then shows its error state instead of the connect-a-coach form.
 */
export const listMyCoaches = async (
  status: CoachClient['status'] | 'all' = 'active',
  opts?: { throwOnError?: boolean }
): Promise<CoachClient[]> => {
  const supabase = requireClient();
  const user = await getCurrentUser();
  if (!user) return [];

  let query = supabase.from('coach_clients').select(COACH_WITH_PROFILE).eq('client_id', user.id);
  if (status !== 'all') query = query.eq('status', status);

  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) {
    logger.db.error('listMyCoaches failed', error);
    if (opts?.throwOnError) throw new Error(error.message);
    return [];
  }
  return (data ?? []).map(toCoachClient);
};

/** Trainee disconnects from a coach — instantly revokes the coach's access. */
export const disconnectCoach = async (linkId: string): Promise<{ error: string | null }> => {
  const supabase = requireClient();
  const { error } = await supabase
    .from('coach_clients')
    .update({ status: 'ended' })
    .eq('id', linkId);
  if (error) {
    logger.db.error('disconnectCoach failed', error);
    return { error: error.message };
  }
  // The coach can no longer edit this user's data: close the live reflection now.
  notifyCoachLinksChanged();
  return { error: null };
};
