// ============================================================================
// Supabase Edge Function: coach-invite-accept
// ----------------------------------------------------------------------------
// The trusted server-side endpoint for a trainee accepting a coach invite.
// RLS hides other coaches' invite rows from clients, so the lookup-by-code +
// consent + seat enforcement happen here with the service role.
//
// Body: { code: string }
// Returns: { ok: true, coachId } | { ok: false, error: 'invalid'|'expired'|'seat_limit'|'already'|'unauthenticated'|'coaches_cannot_join' }
//
// Deploy:  supabase functions deploy coach-invite-accept
// ============================================================================

// @ts-expect-error Deno runtime import
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
// @ts-expect-error remote ESM import (Deno)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { buildCorsHeaders } from '../_shared/cors.ts';
import { getTrustedClientIp, readBoundedJson } from '../_shared/http.ts';
import { consumeRateLimits } from '../_shared/rateLimit.ts';

// @ts-expect-error Deno global
const env = (k: string): string => (Deno.env.get(k) ?? '') as string;

const MAX_BODY_BYTES = 16 * 1024;

const json = (body: unknown, status: number, req: Request): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...buildCorsHeaders(req) },
  });

const isMissingRpcError = (error: { code?: string; message?: string } | null): boolean => {
  if (!error) return false;
  return (
    error.code === '42883' ||
    error.code === 'PGRST202' ||
    /could not find the function|does not exist/i.test(error.message ?? '')
  );
};

// @ts-expect-error Deno global
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: buildCorsHeaders(req) });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405, req);

  const SUPABASE_URL = env('SUPABASE_URL');
  const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
  const ANON_KEY = env('SUPABASE_ANON_KEY');
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
    console.error('[coach-invite-accept] missing required environment configuration');
    return json({ ok: false, error: 'server_misconfigured' }, 503, req);
  }

  // Identify the caller from their JWT via GoTrue.
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return json({ ok: false, error: auth.error }, auth.status, req);
  }
  const caller = auth.user;

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  // Rate-limit accept attempts (brute-forcing invite codes), per-user and
  // per-IP, through the atomic RPC.
  const ip = getTrustedClientIp(req);
  const rateVerdict = await consumeRateLimits(
    admin,
    [
      { bucket: 'invite_accept_user', subject: caller.id, windowSeconds: 60, maxEvents: 8 },
      { bucket: 'invite_accept_ip', subject: ip, windowSeconds: 60, maxEvents: 20 },
    ],
    '[coach-invite-accept]'
  );
  if (!rateVerdict.allowed) {
    // Fail CLOSED on an unavailable limiter (503) vs an exhausted quota (429).
    return json({ ok: false, error: 'rate_limited' }, rateVerdict.unavailable ? 503 : 429, req);
  }

  const parsed = await readBoundedJson<{ code?: unknown }>(req, MAX_BODY_BYTES);
  if (!parsed.ok) {
    return json(
      { ok: false, error: parsed.status === 413 ? 'payload_too_large' : 'invalid' },
      parsed.status,
      req
    );
  }
  const body = parsed.data;
  const code =
    body && typeof body === 'object' ? String(body.code ?? '').trim().toUpperCase() : '';
  if (!code || code.length > 64) return json({ ok: false, error: 'invalid' }, 400, req);

  // Preferred path: atomic SQL RPC locking coach_invites FOR UPDATE to eliminate
  // single-use invite TOCTOU races. Falls back gracefully if the migration has
  // not been applied yet.
  const { data: rpcData, error: rpcError } = await admin.rpc('accept_coach_invite', {
    p_code: code,
    p_client_id: caller.id,
  });

  if (!rpcError && rpcData != null) {
    const result = (Array.isArray(rpcData) ? rpcData[0] : rpcData) as
      | { ok?: boolean; coach_id?: string | null; coachId?: string | null; error?: string | null }
      | undefined;
    if (result?.ok) {
      return json({ ok: true, coachId: result.coachId ?? result.coach_id ?? null }, 200, req);
    }
    return json({ ok: false, error: result?.error ?? 'invalid' }, 200, req);
  }

  if (rpcError && !isMissingRpcError(rpcError)) {
    console.error('[coach-invite-accept] accept_coach_invite RPC failed:', rpcError.message);
    const seat = rpcError.message?.includes('seat_limit_reached');
    if (seat) return json({ ok: false, error: 'seat_limit' }, 200, req);
    return json({ ok: false, error: 'server' }, 500, req);
  }

  // Fallback path when accept_coach_invite migration is not yet applied.
  // Role split: a coach has no coach of their own. Reject coach callers before
  // any invite lookup (service role read — RLS cannot hide the row).
  const { data: callerProfile } = await admin
    .from('profiles')
    .select('role')
    .eq('id', caller.id)
    .maybeSingle();
  if (callerProfile?.role === 'coach') {
    return json({ ok: false, error: 'coaches_cannot_join' }, 200, req);
  }

  // Look up the invite.
  const { data: invite } = await admin
    .from('coach_invites')
    .select('*')
    .eq('code', code)
    .maybeSingle();
  if (!invite || invite.status !== 'pending') {
    return json({ ok: false, error: 'invalid' }, 200, req);
  }
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    await admin
      .from('coach_invites')
      .update({ status: 'expired' })
      .eq('id', invite.id)
      .eq('status', 'pending');
    return json({ ok: false, error: 'expired' }, 200, req);
  }
  if (invite.coach_id === caller.id) return json({ ok: false, error: 'invalid' }, 200, req);

  // Seat enforcement + duplicate-link check run in parallel (independent reads).
  const [{ data: sub }, { count }, { data: existing }] = await Promise.all([
    admin
      .from('coach_subscriptions')
      .select('seat_limit')
      .eq('coach_id', invite.coach_id)
      .maybeSingle(),
    admin
      .from('coach_clients')
      .select('id', { count: 'exact', head: true })
      .eq('coach_id', invite.coach_id)
      .eq('status', 'active'),
    // Re-accepting a coach you're already actively linked to is NOT a new
    // connection — tell the client so it can say "כבר מחוברים" instead of
    // celebrating a fresh link. The invite stays pending (still usable).
    admin
      .from('coach_clients')
      .select('id, status')
      .eq('coach_id', invite.coach_id)
      .eq('client_id', caller.id)
      .maybeSingle(),
  ]);
  const seatLimit = sub?.seat_limit ?? 1;
  if (existing?.status === 'active') {
    return json({ ok: false, error: 'already' }, 200, req);
  }
  if ((count ?? 0) >= seatLimit) {
    return json({ ok: false, error: 'seat_limit' }, 200, req);
  }

  // Conditionally claim the invite before linking so concurrent callers cannot
  // both redeem the same single-use code.
  const { data: claimed, error: claimError } = await admin
    .from('coach_invites')
    .update({ status: 'accepted', client_id: caller.id })
    .eq('id', invite.id)
    .eq('status', 'pending')
    .select('id');
  if (claimError || !claimed || claimed.length === 0) {
    return json({ ok: false, error: 'invalid' }, 200, req);
  }

  // Create / activate the link with consent.
  const { error: upsertError } = await admin.from('coach_clients').upsert(
    {
      coach_id: invite.coach_id,
      client_id: caller.id,
      status: 'active',
      consent_at: new Date().toISOString(),
    },
    { onConflict: 'coach_id,client_id' }
  );
  if (upsertError) {
    // Best-effort rollback of the claimed invite if linking failed.
    await admin
      .from('coach_invites')
      .update({ status: 'pending', client_id: null })
      .eq('id', invite.id)
      .eq('client_id', caller.id);
    const seat = upsertError.message?.includes('seat_limit_reached');
    return json({ ok: false, error: seat ? 'seat_limit' : 'invalid' }, 200, req);
  }

  return json({ ok: true, coachId: invite.coach_id }, 200, req);
});
