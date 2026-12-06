// ============================================================================
// Supabase Edge Function: coach-push-send
// ----------------------------------------------------------------------------
// Sends a Web Push notification to a target user's registered devices so a
// coach reminder/message reaches them when the app is CLOSED, and (batch 49)
// the same notice to the target's iPhones through Apple's APNs directly
// (../_shared/apns.ts, no Firebase). Authorization (./policy.ts): the caller is an
// ACTIVE coach of the target, an ACTIVE client of the target (a trainee
// replying to their coach), or the target themselves.
//
// Body: { targetUserId: string, title: string, body?: string, url?: string }
// Web Push carries title/body (encrypted end to end, RFC 8291). The iPhone
// notice NEVER carries them: APNs payloads are readable by Apple, so it gets a
// fixed content-free text chosen here ("הודעה חדשה מהמאמן").
//
// Secrets (set once):
//   supabase secrets set VAPID_PUBLIC_KEY=...  VAPID_PRIVATE_KEY=...  VAPID_SUBJECT=mailto:you@app
//   supabase secrets set APNS_KEY_P8=... APNS_KEY_ID=... APNS_TEAM_ID=... APNS_ENV=sandbox|production
//   (any APNs secret missing -> iPhones are skipped quietly; Web Push unchanged)
// Deploy:  supabase functions deploy coach-push-send
// ============================================================================

// @ts-expect-error Deno runtime import
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
// @ts-expect-error remote ESM import (Deno)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
// @ts-expect-error remote ESM import (Deno)
import webpush from 'https://esm.sh/web-push@3.6.7';
import { readApnsConfig, sendApnsToDevices } from '../_shared/apns.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { buildCorsHeaders } from '../_shared/cors.ts';
import { fetchWithTimeout, readBoundedJson } from '../_shared/http.ts';
import { isAllowedPushEndpoint } from '../_shared/pushValidation.ts';
import { consumeRateLimits } from '../_shared/rateLimit.ts';
import { buildApnsPayload } from './apns.ts';
import { authorizePush, isInternalPushPath } from './policy.ts';

// @ts-expect-error Deno global
const env = (k: string): string => (Deno.env.get(k) ?? '') as string;

const MAX_BODY_BYTES = 16 * 1024;
const PUSH_TIMEOUT_MS = 10_000;

const json = (body: unknown, status: number, req: Request): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...buildCorsHeaders(req) },
  });

// @ts-expect-error Deno global
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: buildCorsHeaders(req) });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405, req);

  const SUPABASE_URL = env('SUPABASE_URL');
  const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
  const ANON_KEY = env('SUPABASE_ANON_KEY');
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
    console.error('[coach-push-send] missing required environment configuration');
    return json({ ok: false, error: 'unavailable' }, 503, req);
  }

  const VAPID_PUBLIC = env('VAPID_PUBLIC_KEY');
  const VAPID_PRIVATE = env('VAPID_PRIVATE_KEY');
  const VAPID_SUBJECT = env('VAPID_SUBJECT') || 'mailto:admin@sparkos.app';
  const hasVapid = Boolean(VAPID_PUBLIC && VAPID_PRIVATE);
  const apns = readApnsConfig(env);
  if (!hasVapid && !apns) return json({ ok: false, error: 'no_vapid' }, 500, req);

  const authResult = await requireAuthenticatedUser(req);
  if (!authResult.ok) {
    return json(
      { ok: false, error: authResult.status === 503 ? 'unavailable' : 'unauthenticated' },
      authResult.status,
      req
    );
  }
  const caller = authResult.user;

  const parsed = await readBoundedJson<{
    targetUserId?: unknown;
    title?: unknown;
    body?: unknown;
    url?: unknown;
  }>(req, MAX_BODY_BYTES);
  if (!parsed.ok) {
    return json(
      { ok: false, error: parsed.status === 413 ? 'payload_too_large' : 'invalid' },
      parsed.status,
      req
    );
  }
  const payload = parsed.data;
  if (!payload || typeof payload !== 'object') {
    return json({ ok: false, error: 'invalid' }, 400, req);
  }
  const targetUserId = String(payload.targetUserId ?? '');
  const title = String(payload.title ?? '').slice(0, 120);
  const bodyText = String(payload.body ?? '').slice(0, 300);

  // Click target: an INTERNAL path only.
  //
  // This used to accept any absolute `https://` URL, and public/push-sw.js opens
  // whatever it is given on tap. That turned an authorized coach account (or a
  // compromised one) into a way to deliver a system notification that opens an
  // arbitrary site — a credible phishing vector, since the notification carries
  // the app's own name and icon. Absolute URLs are now rejected rather than
  // silently rewritten, so a caller sending one gets a clear error instead of a
  // notification that quietly points somewhere else.
  // Also rejects a control character, a backslash, or anything that could be
  // parsed as a scheme (./policy.ts isInternalPushPath, unit-tested).
  const rawUrl = String(payload.url ?? '/');
  if (!isInternalPushPath(rawUrl)) {
    return json({ ok: false, error: 'invalid_url' }, 400, req);
  }
  const url = rawUrl;

  if (!targetUserId || !title) return json({ ok: false, error: 'invalid' }, 400, req);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  // Send quota. Without one, an account can hammer outbound Web Push / APNs
  // requests repeatedly. Cross-user pushes have per-sender and per-target caps;
  // self-pushes have their own dedicated ceiling so they are never unthrottled.
  const quotaRules =
    targetUserId === caller.id
      ? [
          {
            bucket: 'coach_push_self_hour',
            subject: caller.id,
            windowSeconds: 3600,
            maxEvents: 20,
          },
          {
            bucket: 'coach_push_self_day',
            subject: caller.id,
            windowSeconds: 86_400,
            maxEvents: 60,
          },
        ]
      : [
          {
            bucket: 'coach_push_sender_hour',
            subject: caller.id,
            windowSeconds: 3600,
            maxEvents: 60,
          },
          {
            bucket: 'coach_push_sender_day',
            subject: caller.id,
            windowSeconds: 86_400,
            maxEvents: 300,
          },
          {
            bucket: 'coach_push_target_day',
            subject: `${caller.id}:${targetUserId}`,
            windowSeconds: 86_400,
            maxEvents: 10,
          },
        ];

  const quota = await consumeRateLimits(admin, quotaRules, '[coach-push-send]');
  if (!quota.allowed) {
    return json({ ok: false, error: 'rate_limited' }, quota.unavailable ? 503 : 429, req);
  }

  // Authorize: self-push, or an ACTIVE coach<->client link in either direction.
  const auth = await authorizePush(caller.id, targetUserId, async (coachId, clientId) => {
    const { count, error } = await admin
      .from('coach_clients')
      .select('id', { count: 'exact', head: true })
      .eq('coach_id', coachId)
      .eq('client_id', clientId)
      .eq('status', 'active');
    return { active: Boolean(count), error: error ? String(error.message) : null };
  });
  // A failed lookup must not read as "no link" OR as permission: fail closed.
  if (!auth.ok && auth.error === 'unavailable') {
    console.error('[coach-push-send] coach link check failed:', auth.detail);
    return json({ ok: false, error: 'unavailable' }, 503, req);
  }
  if (!auth.ok) return json({ ok: false, error: 'forbidden' }, 403, req);

  let sent = 0;

  if (hasVapid) {
    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('*')
      .eq('user_id', targetUserId);

    if (subs && subs.length > 0) {
      webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
      const body = JSON.stringify({ title, body: bodyText, url });

      await Promise.all(
        subs.map(async (s: { endpoint: string; keys: Record<string, string>; id: string }) => {
          if (!isAllowedPushEndpoint(s.endpoint)) {
            console.warn('[coach-push-send] skipping disallowed push endpoint:', s.id);
            return;
          }
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, {
              timeout: PUSH_TIMEOUT_MS,
            });
            sent++;
          } catch (err) {
            // 404/410 => subscription gone; clean it up.
            const status = (err as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) {
              await admin.from('push_subscriptions').delete().eq('id', s.id);
            }
          }
        })
      );
    }
  }

  // iPhones: APNs directly. Content-free payload built from the DIRECTION only;
  // the caller's title/body never reach Apple.
  let ios = 0;
  if (apns) {
    const { data: devices, error: devicesError } = await admin
      .from('push_devices')
      .select('id, token')
      .eq('user_id', targetUserId)
      .eq('platform', 'ios');
    if (devicesError) {
      console.error('[coach-push-send] push_devices read failed:', devicesError.message);
    } else if (devices && devices.length > 0) {
      const outcome = await sendApnsToDevices(
        devices,
        buildApnsPayload(auth.direction, url),
        apns,
        {
          fetch: (u, init) => fetchWithTimeout(u, init, PUSH_TIMEOUT_MS),
          nowSeconds: () => Math.floor(Date.now() / 1000),
          removeDevice: async (id) => {
            await admin.from('push_devices').delete().eq('id', id);
          },
          timeoutMs: PUSH_TIMEOUT_MS,
        }
      );
      ios = outcome.sent;
      if (outcome.failed > 0) {
        console.error(
          `[coach-push-send] APNs: ${outcome.failed} failed, ${outcome.removedIds.length} removed:`,
          outcome.reasons.join(', ')
        );
      }
    }
  }

  return json({ ok: true, sent: sent + ios, ios }, 200, req);
});
