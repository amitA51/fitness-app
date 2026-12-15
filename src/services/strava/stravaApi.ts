// ============================================================================
// Strava — calls to the `strava` edge function
// ============================================================================
// The app never talks to strava.com and never holds a Strava token: every call
// goes through the edge function, which answers with trimmed activities.

import { invokePublicFunction, supabase } from '../../lib/supabase';
import type { StravaActivityDetail, StravaActivitySummary } from './stravaMapping';

export type StravaCallError =
  | 'not_configured'
  | 'offline'
  | 'unauthenticated'
  | 'rate_limited'
  | 'strava_rate_limited'
  | 'invalid'
  | 'expired'
  | 'denied'
  | 'scope'
  | 'failed';

export type StravaResult<T> = ({ ok: true } & T) | { ok: false; error: StravaCallError };

const KNOWN_ERRORS: ReadonlySet<string> = new Set<StravaCallError>([
  'not_configured',
  'unauthenticated',
  'rate_limited',
  'strava_rate_limited',
  'invalid',
  'expired',
  'denied',
  'scope',
]);

const asKnownError = (value: unknown): StravaCallError | undefined =>
  typeof value === 'string' && KNOWN_ERRORS.has(value) ? (value as StravaCallError) : undefined;

async function call<T>(body: Record<string, unknown>): Promise<StravaResult<T>> {
  if (!supabase) return { ok: false, error: 'not_configured' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, error: 'offline' };
  }
  let data: unknown;
  let error: unknown;
  try {
    const response = await supabase.functions.invoke('strava', { body });
    data = response.data;
    error = response.error;
  } catch {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return { ok: false, error: offline ? 'offline' : 'failed' };
  }
  const res = (data ?? null) as ({ ok?: boolean; error?: string } & T) | null;
  if (error || !res) {
    // A non-2xx answer still carries the function's JSON error code.
    const context = (error as { context?: Response } | null)?.context;
    const reader = context && typeof context.clone === 'function' ? context.clone() : context;
    const code = await reader
      ?.json()
      .then((b: { error?: unknown }) => b?.error)
      .catch(() => undefined);
    const known = asKnownError(code);
    if (known) return { ok: false, error: known };
    if (context?.status === 401) return { ok: false, error: 'unauthenticated' };
    if (context?.status === 429) return { ok: false, error: 'rate_limited' };
    if (context?.status === 503) return { ok: false, error: 'not_configured' };
    return { ok: false, error: 'failed' };
  }
  if (!res.ok) {
    return { ok: false, error: asKnownError(res.error) ?? 'failed' };
  }
  return { ...res, ok: true };
}

/** The Strava page to send the user to. `mobile` opens the Strava app when installed. */
export const startStravaConnect = (redirectUri: string, mobile: boolean) =>
  call<{ url: string }>({ action: 'start', redirectUri, mobile });

/**
 * Finish a connect from the redirect page — no user session needed. Sent as
 * nobody on purpose: the page may run in a browser holding a stale session,
 * and the one-time `state` is what ties the code to the user.
 */
export const finishStravaConnect = async (
  code: string,
  state: string,
  scope: string
): Promise<StravaResult<{ athleteName: string | null }>> => {
  if (!supabase) return { ok: false, error: 'not_configured' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, error: 'offline' };
  }
  try {
    const { status, data } = await invokePublicFunction<{
      ok?: boolean;
      error?: string;
      athleteName?: string | null;
    } | null>('strava', { action: 'exchange', code, state, scope });
    if (data?.ok) return { ok: true, athleteName: data.athleteName ?? null };
    const known = asKnownError(data?.error);
    if (known) return { ok: false, error: known };
    if (status === 429) return { ok: false, error: 'rate_limited' };
    if (status === 503) return { ok: false, error: 'not_configured' };
    return { ok: false, error: 'failed' };
  } catch {
    return { ok: false, error: 'failed' };
  }
};

export interface StravaStatus {
  connected: boolean;
  athleteName: string | null;
  connectedAt: string | null;
  lastSyncAt: string | null;
}

export const fetchStravaStatus = () => call<StravaStatus>({ action: 'status' });

export interface StravaSyncPage {
  connected: boolean;
  activities?: StravaActivitySummary[];
  hasMore?: boolean;
  newestEpoch?: number;
  rateLimited?: boolean;
}

/** Activities that started after the saved cursor, oldest first. */
export const fetchNewStravaActivities = () => call<StravaSyncPage>({ action: 'sync' });

/** Move the cursor past what the app has saved, and hand back every id it was given. */
export const ackStravaActivities = (cursorEpoch: number, ids: number[]) =>
  call<Record<string, never>>({ action: 'ack', cursorEpoch, ids });

export interface StravaDetailsPage {
  connected: boolean;
  details?: StravaActivityDetail[];
  rateLimited?: boolean;
}

/** Calories and km splits of up to 30 activities. */
export const fetchStravaDetails = (ids: number[]) =>
  call<StravaDetailsPage>({ action: 'details', ids });

export const disconnectStrava = () => call<Record<string, never>>({ action: 'disconnect' });
