// ============================================================================
// COACH PLATFORM — Invite + consent service
// ============================================================================
// Coach creates invites (email + shareable code). The trainee accepts by code,
// which routes through the `coach-invite-accept` edge function (service role):
// RLS hides other coaches' invite rows, and the function is the trusted place
// to validate the code, enforce seats, and record consent atomically.

import type { CoachClient, CoachInvite, Profile } from '../../types/coach';
import { logger } from '../../utils/logger';
import { isNativePlatform } from '../../utils/platform';
import { PUBLIC_SITE_ORIGIN } from '../../utils/publicSite';
import { getCurrentUser } from '../supabaseAuth';
import { notifyCoachLinksChanged } from './coachLinkEvents';
import { requireClient, toInvite } from './mappers';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 30 chars, no ambiguous
const REJECT_THRESHOLD = 240; // 30 * 8 = 240; reject bytes >= 240 to eliminate modulo bias
const generateCode = (len = 8): string => {
  let out = '';
  while (out.length < len) {
    const bytes = new Uint8Array(len - out.length);
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (out.length >= len) break;
      if (byte < REJECT_THRESHOLD) out += ALPHABET[byte % ALPHABET.length] ?? '';
    }
  }
  return out;
};

const DEFAULT_TTL_DAYS = 14;

/** Coach creates an invite. Returns the invite (with its shareable code). */
export const createInvite = async (email?: string): Promise<CoachInvite> => {
  const supabase = requireClient();
  const user = await getCurrentUser();
  if (!user) throw new Error('unauthenticated');

  const expiresAt = new Date(Date.now() + DEFAULT_TTL_DAYS * 86_400_000).toISOString();

  // Retry once on the (extremely unlikely) code collision.
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateCode();
    const { data, error } = await supabase
      .from('coach_invites')
      .insert({
        coach_id: user.id,
        email: email?.trim() || null,
        code,
        // The column default, sent explicitly: the screen offers share / copy
        // only on a 'pending' row, so the returned row must carry it.
        status: 'pending',
        expires_at: expiresAt,
      })
      .select('*')
      .single();
    if (!error && data) return toInvite(data);
    // Server-side seat enforcement (trg_enforce_invite_seat_limit): a full
    // coach may not mint new pending codes. Surface a typed error the UI maps
    // to a specific message instead of the generic create-failure toast.
    if (error?.message?.includes('invite_seat_limit_reached')) {
      throw new Error('seat_limit');
    }
    if (error && error.code !== '23505') throw error; // 23505 = unique_violation
  }
  throw new Error('could_not_generate_invite_code');
};

export const listInvites = async (): Promise<CoachInvite[]> => {
  const supabase = requireClient();
  const user = await getCurrentUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from('coach_invites')
    .select('*')
    .eq('coach_id', user.id)
    .order('created_at', { ascending: false });
  if (error) {
    logger.db.error('listInvites failed', error);
    // Throw so the invites screen shows its error state, not a fake empty list.
    throw new Error(error.message);
  }
  return (data ?? []).map(toInvite);
};

export const revokeInvite = async (id: string): Promise<{ error: string | null }> => {
  const supabase = requireClient();
  const { error } = await supabase.from('coach_invites').update({ status: 'revoked' }).eq('id', id);
  if (error) logger.db.error('revokeInvite failed', error);
  return { error: error?.message ?? null };
};

export interface AcceptResult {
  ok: boolean;
  error?:
    | 'invalid'
    | 'expired'
    | 'seat_limit'
    | 'already'
    | 'offline'
    | 'server'
    | 'rate_limited'
    | 'unauthenticated'
    | 'unknown'
    | 'coaches_cannot_join';
  coachId?: string;
}

/** HTTP status of a failed edge-function call (FunctionsHttpError.context is the Response). */
export function httpStatusOf(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('context' in error)) return null;
  const context = (error as { context: unknown }).context;
  if (!context || typeof context !== 'object' || !('status' in context)) return null;
  const status = (context as { status: unknown }).status;
  return typeof status === 'number' ? status : null;
}

/** Map coach-invite-accept's non-2xx statuses to the typed accept error. */
export function acceptErrorFromStatus(status: number | null): NonNullable<AcceptResult['error']> {
  switch (status) {
    case 429:
      return 'rate_limited';
    case 401:
      return 'unauthenticated';
    case 400:
      return 'invalid';
    default:
      return 'server';
  }
}

/**
 * Trainee accepts an invite by code, granting the coach access (consent).
 * Delegates to the edge function which validates + records consent atomically.
 */
export const acceptInvite = async (code: string): Promise<AcceptResult> => {
  const supabase = requireClient();
  const normalized = code.trim().toUpperCase();
  if (!normalized) return { ok: false, error: 'invalid' };

  // Offline guard before the round-trip so a known-offline accept doesn't
  // collapse into the misleading 'קוד לא תקין'.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, error: 'offline' };
  }

  let data: unknown;
  let error: unknown;
  try {
    const response = await supabase.functions.invoke('coach-invite-accept', {
      body: { code: normalized },
    });
    data = response.data;
    error = response.error;
  } catch (err) {
    error = err;
  }
  if (error) {
    logger.db.error('acceptInvite failed', error);
    // A transport-level failure (network drop) is NOT an invalid code: map it
    // to 'offline' when the connection is gone. The edge function answers its
    // own refusals with a status code (429 rate limited, 401 signed out, 400
    // malformed); those keep their own message instead of "server error".
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) return { ok: false, error: 'offline' };
    return { ok: false, error: acceptErrorFromStatus(httpStatusOf(error)) };
  }
  const res = data as AcceptResult;
  if (!res?.ok) return { ok: false, error: res?.error ?? 'unknown' };
  // A coach can now edit this user's data: open the live reflection now, not
  // when the cached "no coach" answer expires.
  notifyCoachLinksChanged();
  return { ok: true, coachId: res.coachId };
};

/**
 * Build a shareable invite link for the given code.
 *
 * Inside the Android / iPhone apps the page origin is the shell's own
 * (https://localhost, capacitor://localhost) — a link built from it opens
 * nothing on the trainee's phone. The apps share the public site instead,
 * which serves the same /join screen (same reason as Strava's return page,
 * see utils/publicSite.ts).
 */
export const inviteLink = (code: string): string => {
  const origin = isNativePlatform() ? PUBLIC_SITE_ORIGIN : window.location.origin;
  return `${origin}/join?code=${encodeURIComponent(code)}`;
};

/**
 * The message a coach sends a new trainee: the link (opens the join screen
 * with the code filled in) and the code itself, for someone who installs the
 * app first and types it there.
 */
export const inviteMessage = (code: string): string =>
  [
    'הצטרפו אליי ל-SparkOS Fitness, כדי שאוכל ללוות את האימונים שלכם.',
    `להצטרפות: ${inviteLink(code)}`,
    `קוד ההזמנה: ${code}`,
  ].join('\n');

/** WhatsApp's own share link: opens WhatsApp with the invite message ready to send. */
export const whatsAppInviteUrl = (code: string): string =>
  `https://wa.me/?text=${encodeURIComponent(inviteMessage(code))}`;

// ---- Names for trainees with no display name -------------------------------
// A trainee who never set a name showed as "מתאמן" on every row, so five of
// them could not be told apart. The coach can already read one thing they
// know each trainee by: the label they typed on the invite the trainee
// accepted (the edge function stamps client_id on it). The trainee's account
// email is NOT used: it lives in auth.users, and sharing it was never part of
// the trainee's consent.

/** The invite columns the fallback reads. */
export interface InviteLabelRow {
  client_id: string | null;
  email: string | null;
  created_at?: string | null;
}

/** One coach_clients link, for the order trainees joined in. */
export interface JoinOrderRow {
  client_id: string;
  created_at?: string | null;
}

/** "dana.cohen@gmail.com" -> "dana.cohen"; anything that is not an email -> null. */
const emailLocalPart = (value: string): string | null =>
  /^([^\s@]+)@[^\s@]+\.[^\s@]+$/.exec(value)?.[1] ?? null;

/**
 * What a coach can recognise a nameless trainee by: the invite's label as the
 * coach typed it, or the part before the @ when the label is an email, else
 * "מתאמן <N>" with N = the order the trainee joined in.
 */
export function fallbackClientName(
  inviteLabel: string | null | undefined,
  joinNumber: number
): string {
  const label = inviteLabel?.trim() ?? '';
  if (label) return emailLocalPart(label) ?? label;
  return `מתאמן ${joinNumber}`;
}

const isBlank = (value: string | null | undefined): boolean => !value?.trim();

/**
 * Give every client whose profile has no display name a fallback one (see
 * fallbackClientName). N counts ALL of the coach's links, oldest first, so a
 * trainee keeps the same number on the home screen, the roster and the paused
 * list. Clients with a name are returned untouched.
 */
export function applyFallbackNames(
  clients: CoachClient[],
  invites: readonly InviteLabelRow[],
  links: readonly JoinOrderRow[]
): CoachClient[] {
  // Pick the newest non-blank invite label per client in one O(m) pass.
  const newestByClient = new Map<string, { createdAt: string; label: string }>();
  for (const inv of invites) {
    if (!inv.client_id) continue;
    const label = inv.email?.trim() ?? '';
    if (!label) continue;
    const createdAt = String(inv.created_at ?? '');
    const existing = newestByClient.get(inv.client_id);
    if (!existing || createdAt.localeCompare(existing.createdAt) > 0) {
      newestByClient.set(inv.client_id, { createdAt, label });
    }
  }
  const joinNumber = new Map<string, number>();
  const oldestFirst = [...links].sort((a, b) =>
    String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''))
  );
  for (const link of oldestFirst) {
    if (!joinNumber.has(link.client_id)) joinNumber.set(link.client_id, joinNumber.size + 1);
  }
  // A client missing from `links` (it should not happen) is numbered after them.
  for (const c of clients) {
    if (!joinNumber.has(c.clientId)) joinNumber.set(c.clientId, joinNumber.size + 1);
  }
  return clients.map((c) => {
    if (!isBlank(c.clientProfile?.displayName)) return c;
    const displayName = fallbackClientName(
      newestByClient.get(c.clientId)?.label,
      joinNumber.get(c.clientId) ?? 1
    );
    const profile: Profile = c.clientProfile ?? {
      id: c.clientId,
      displayName: null,
      avatarUrl: null,
      role: 'trainee',
    };
    return { ...c, clientProfile: { ...profile, displayName } };
  });
}

/**
 * applyFallbackNames with the coach's own invites and links read from the
 * server (RLS: coach_invites_all_own, coach_clients own rows). No read at all
 * when every client has a name. Best-effort: on a read error the clients are
 * still numbered, by the order of the list given.
 */
export async function withFallbackNames(clients: CoachClient[]): Promise<CoachClient[]> {
  if (!clients.some((c) => isBlank(c.clientProfile?.displayName))) return clients;
  const fallbackFromList = (): CoachClient[] =>
    applyFallbackNames(
      clients,
      [],
      clients.map((c) => ({
        client_id: c.clientId,
        created_at: c.createdAt ?? null,
      }))
    );
  try {
    const supabase = requireClient();
    const user = await getCurrentUser();
    if (!user) return fallbackFromList();
    const [invites, links] = await Promise.all([
      supabase
        .from('coach_invites')
        .select('client_id, email, created_at')
        .eq('coach_id', user.id)
        .not('client_id', 'is', null),
      supabase.from('coach_clients').select('client_id, created_at').eq('coach_id', user.id),
    ]);
    if (invites.error) throw new Error(invites.error.message);
    if (links.error) throw new Error(links.error.message);
    return applyFallbackNames(
      clients,
      (invites.data ?? []) as InviteLabelRow[],
      (links.data ?? []) as JoinOrderRow[]
    );
  } catch (e) {
    logger.db.error('withFallbackNames failed', e);
    return fallbackFromList();
  }
}
