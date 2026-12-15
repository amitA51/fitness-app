// ============================================================================
// COACH PLATFORM — coach-account requests (the "I am a coach" funnel)
// ============================================================================
// Schema: supabase/migrations/20261028000100_coach_requests.sql.
//   coach_requests                          — own row: INSERT + SELECT
//   admin_list_coach_requests(_status)      — admin-only queue with identity
//   admin_decide_coach_request(_user, _approve) — admin-only, approve calls
//                                              admin_set_coach()
//
// Nothing here can make anyone a coach: a trainee files a request, the app
// owner decides. Every function resolves (never rejects).
//
// The migration may not be applied yet on a given project. A missing table or
// RPC reads as `unavailable` / `missing`, which the UI turns into "show
// nothing" — never an error toast.
// ============================================================================

import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { logger } from '../../utils/logger';
import { getCurrentUser } from '../supabaseAuth';

const log = logger.db;
const TABLE = 'coach_requests';

export type CoachRequestStatus = 'pending' | 'approved' | 'rejected';

export interface CoachRequest {
  userId: string;
  businessName: string;
  phone: string | null;
  message: string | null;
  status: CoachRequestStatus;
  createdAt: string | null;
  decidedAt: string | null;
}

/** A request as the admin queue sees it: plus who is asking. */
export interface AdminCoachRequest extends CoachRequest {
  email: string | null;
  displayName: string | null;
}

/**
 * The signed-in user's request state.
 * `unavailable` — hide the card: not configured, signed out, the migration is
 * not applied, or the read failed. Showing a form that cannot be sent is worse
 * than showing nothing.
 */
export type MyCoachRequestState =
  | { kind: 'unavailable' }
  | { kind: 'none' }
  | { kind: 'request'; request: CoachRequest };

export type SubmitCoachRequestError =
  | 'invalid'
  | 'already'
  | 'rate_limited'
  | 'offline'
  | 'unavailable'
  | 'server';

export type SubmitCoachRequestResult =
  | { ok: true; request: CoachRequest }
  | { ok: false; error: SubmitCoachRequestError };

export interface CoachRequestInput {
  businessName: string;
  phone?: string;
  message?: string;
}

/** Same bounds as the table CHECKs, so the form refuses before the server does. */
export const COACH_REQUEST_LIMITS = {
  businessNameMin: 2,
  businessNameMax: 80,
  phoneMin: 7,
  phoneMax: 20,
  messageMax: 500,
} as const;

export interface CoachRequestFieldErrors {
  businessName?: 'required' | 'too_short' | 'too_long';
  phone?: 'invalid';
  message?: 'too_long';
}

const PHONE_PATTERN = /^[0-9+\-\s()]+$/;

/** Field validation mirroring the server CHECKs. Pure. */
export function validateCoachRequest(input: CoachRequestInput): CoachRequestFieldErrors {
  const errors: CoachRequestFieldErrors = {};
  const name = input.businessName.trim();
  if (name.length === 0) errors.businessName = 'required';
  else if (name.length < COACH_REQUEST_LIMITS.businessNameMin) errors.businessName = 'too_short';
  else if (name.length > COACH_REQUEST_LIMITS.businessNameMax) errors.businessName = 'too_long';

  const phone = (input.phone ?? '').trim();
  if (
    phone.length > 0 &&
    (phone.length < COACH_REQUEST_LIMITS.phoneMin ||
      phone.length > COACH_REQUEST_LIMITS.phoneMax ||
      !PHONE_PATTERN.test(phone))
  ) {
    errors.phone = 'invalid';
  }

  if ((input.message ?? '').trim().length > COACH_REQUEST_LIMITS.messageMax) {
    errors.message = 'too_long';
  }
  return errors;
}

type PgError = { code?: string; message?: string } | null;
type Row = Record<string, unknown>;

/**
 * True when the migration is not applied: Postgres undefined_table /
 * undefined_function, or PostgREST's schema-cache misses (PGRST205 table,
 * PGRST202 function).
 */
export function isCoachRequestBackendMissing(error: PgError): boolean {
  const code = error?.code;
  return code === '42P01' || code === '42883' || code === 'PGRST205' || code === 'PGRST202';
}

function isNotAppAdmin(error: PgError): boolean {
  if (!error) return false;
  if (error.code === '42501' || error.code === 'insufficient_privilege') return true;
  return (error.message ?? '').includes('not_app_admin');
}

const asString = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

const toStatus = (v: unknown): CoachRequestStatus =>
  v === 'approved' || v === 'rejected' ? v : 'pending';

export function toCoachRequest(row: Row): CoachRequest {
  return {
    userId: asString(row.user_id) ?? '',
    businessName: asString(row.business_name) ?? '',
    phone: asString(row.phone),
    message: asString(row.message),
    status: toStatus(row.status),
    createdAt: asString(row.created_at),
    decidedAt: asString(row.decided_at),
  };
}

function toAdminCoachRequest(row: Row): AdminCoachRequest {
  return {
    ...toCoachRequest(row),
    email: asString(row.email),
    displayName: asString(row.display_name),
  };
}

const isOffline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

// ---- Trainee side ----------------------------------------------------------

/** The signed-in user's own request, if any. */
export async function getMyCoachRequest(): Promise<MyCoachRequestState> {
  if (!isSupabaseConfigured() || !supabase) return { kind: 'unavailable' };
  try {
    const user = await getCurrentUser();
    if (!user) return { kind: 'unavailable' };

    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      if (isCoachRequestBackendMissing(error)) {
        log.warn('coach_requests unavailable (migration not applied)', error);
      } else {
        log.error('getMyCoachRequest failed', error);
      }
      return { kind: 'unavailable' };
    }
    return data ? { kind: 'request', request: toCoachRequest(data as Row) } : { kind: 'none' };
  } catch (err) {
    log.error('getMyCoachRequest threw', err);
    return { kind: 'unavailable' };
  }
}

/** File the signed-in user's request. Validates first; the server re-checks. */
export async function submitCoachRequest(
  input: CoachRequestInput
): Promise<SubmitCoachRequestResult> {
  if (Object.keys(validateCoachRequest(input)).length > 0) return { ok: false, error: 'invalid' };
  if (!isSupabaseConfigured() || !supabase) return { ok: false, error: 'unavailable' };
  if (isOffline()) return { ok: false, error: 'offline' };

  try {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: 'unavailable' };

    const phone = (input.phone ?? '').trim();
    const message = (input.message ?? '').trim();
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        user_id: user.id,
        business_name: input.businessName.trim(),
        phone: phone.length > 0 ? phone : null,
        message: message.length > 0 ? message : null,
      })
      .select('*')
      .single();

    if (error) {
      if (isCoachRequestBackendMissing(error)) return { ok: false, error: 'unavailable' };
      if (error.code === '23505') return { ok: false, error: 'already' };
      if ((error.message ?? '').includes('coach_request_rate_limited')) {
        return { ok: false, error: 'rate_limited' };
      }
      if (error.code === '23514') return { ok: false, error: 'invalid' };
      log.error('submitCoachRequest failed', error);
      return { ok: false, error: isOffline() ? 'offline' : 'server' };
    }
    return { ok: true, request: toCoachRequest(data as Row) };
  } catch (err) {
    log.error('submitCoachRequest threw', err);
    return { ok: false, error: isOffline() ? 'offline' : 'server' };
  }
}

// ---- Admin side ------------------------------------------------------------
// The database is the gate (is_app_admin() inside both RPCs). A missing
// migration is reported as `missing` so the admin screen can hide its
// requests section instead of showing an error.

/**
 * Same codes as the operator user list (not_admin / unavailable / server),
 * plus `missing`: the migration is not applied, so the queue does not exist.
 */
export type CoachRequestAdminError = 'not_admin' | 'unavailable' | 'server' | 'missing';

export type CoachRequestAdminResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: CoachRequestAdminError };

/** Pending requests, oldest first, with the requester's email and name. */
export async function listCoachRequests(
  status: CoachRequestStatus = 'pending'
): Promise<CoachRequestAdminResult<AdminCoachRequest[]>> {
  if (!isSupabaseConfigured() || !supabase) return { ok: false, error: 'unavailable' };
  try {
    const { data, error } = await supabase.rpc('admin_list_coach_requests', { _status: status });
    if (error) {
      if (isCoachRequestBackendMissing(error)) return { ok: false, error: 'missing' };
      log.error('admin_list_coach_requests failed', error);
      return { ok: false, error: isNotAppAdmin(error) ? 'not_admin' : 'server' };
    }
    const items: AdminCoachRequest[] = [];
    for (const row of (data ?? []) as Row[]) {
      const req = toAdminCoachRequest(row);
      if (req.userId !== '') items.push(req);
    }
    return { ok: true, data: items };
  } catch (err) {
    log.error('admin_list_coach_requests threw', err);
    return { ok: false, error: 'server' };
  }
}

/**
 * Approve (promotes through admin_set_coach) or reject a pending request.
 * `server` also covers "this request is no longer pending" — the screen
 * reloads either way.
 */
export async function decideCoachRequest(
  userId: string,
  approve: boolean
): Promise<CoachRequestAdminResult<null>> {
  if (!isSupabaseConfigured() || !supabase) return { ok: false, error: 'unavailable' };
  try {
    const { error } = await supabase.rpc('admin_decide_coach_request', {
      _user: userId,
      _approve: approve,
    });
    if (error) {
      if (isCoachRequestBackendMissing(error)) return { ok: false, error: 'missing' };
      log.error('admin_decide_coach_request failed', error);
      return { ok: false, error: isNotAppAdmin(error) ? 'not_admin' : 'server' };
    }
    return { ok: true, data: null };
  } catch (err) {
    log.error('admin_decide_coach_request threw', err);
    return { ok: false, error: 'server' };
  }
}
