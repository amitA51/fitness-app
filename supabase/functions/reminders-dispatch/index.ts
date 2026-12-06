// ============================================================================
// Supabase Edge Function: reminders-dispatch
// ----------------------------------------------------------------------------
// Server-side reminder delivery so a coach's scheduled reminder reaches the
// trainee even when the app is fully CLOSED (the client-side materializer only
// runs while a tab is open). Intended to be invoked once a minute by pg_cron
// via pg_net — see the matching migration for the (env-specific) schedule.
//
// AUTH: machine-invoked, NOT a user JWT. Deploy with --no-verify-jwt and guard
// with a shared secret: the caller must send  x-dispatch-secret: <CRON_SECRET>.
// If CRON_SECRET is unset the function fails CLOSED (500) so a misconfigured
// deploy never runs unauthenticated.
//
// DEDUP: every (reminder, local-minute) pair is claimed exactly once via an
// INSERT into reminder_deliveries (UNIQUE delivery_key). Overlapping cron runs
// or retries can't double-send.
//
// TZ: schedule.time has no timezone; this app is Israel-only, so "now" is
// evaluated in Asia/Jerusalem (matches how the client fires in local time).
//
// CHANNELS: Web Push to browser subscriptions (push_subscriptions, VAPID; the
// payload is encrypted end to end, so it carries the reminder title/body) AND,
// since batch 50, APNs to the trainee's iPhones (push_devices, ./iphone.ts).
// The iPhone notice is CONTENT-FREE: Apple can read APNs payloads, so it only
// says "תזכורת מהמאמן" and the app shows the reminder itself. Either channel
// may be unconfigured; with neither the function fails closed (500).
//
// Secrets (set once):
//   supabase secrets set CRON_SECRET=...  VAPID_PUBLIC_KEY=...  VAPID_PRIVATE_KEY=...  VAPID_SUBJECT=mailto:you@app
//   supabase secrets set APNS_KEY_P8=... APNS_KEY_ID=... APNS_TEAM_ID=... APNS_ENV=sandbox|production
//   (the same four APNs secrets coach-push-send reads; any missing -> iPhones skipped)
// Deploy:
//   supabase functions deploy reminders-dispatch --no-verify-jwt
// ============================================================================

// @ts-expect-error Deno runtime import
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
// @ts-expect-error remote ESM import (Deno)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
// @ts-expect-error remote ESM import (Deno)
import webpush from 'https://esm.sh/web-push@3.6.7';
import { readApnsConfig } from '../_shared/apns.ts';
import { timingSafeEqual } from '../_shared/auth.ts';
import { fetchWithTimeout } from '../_shared/http.ts';
import { isAllowedPushEndpoint } from '../_shared/pushValidation.ts';
import { sendReminderToIphones } from './iphone.ts';

// @ts-expect-error Deno global
const env = (k: string): string => (Deno.env.get(k) ?? '') as string;

const PUSH_TIMEOUT_MS = 10_000;

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

interface IsraelNow {
  hhmm: string; // 'HH:MM'
  date: string; // 'YYYY-MM-DD'
  day: number; // 0..6, Sun=0 (matches JS getDay / reminder.schedule.days)
}

function israelNow(now: Date): IsraelNow {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(now);
  const get = (t: string): string => parts.find((p) => p.type === t)?.value ?? '';
  // en-GB can emit '24' for midnight; normalise to '00'.
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    hhmm: `${hour}:${get('minute')}`,
    date: `${get('year')}-${get('month')}-${get('day')}`,
    day: WEEKDAY_INDEX[get('weekday')] ?? -1,
  };
}

interface ReminderRow {
  id: string;
  coach_id: string;
  client_id: string | null;
  group_id: string | null;
  title: string;
  body: string | null;
  schedule: { time?: string; days?: number[]; date?: string } | null;
}

// @ts-expect-error Deno global
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);

  const SECRET = env('CRON_SECRET');
  if (!SECRET) return json({ ok: false, error: 'no_secret' }, 500); // fail closed
  const providedSecret = req.headers.get('x-dispatch-secret') ?? '';
  if (!timingSafeEqual(providedSecret, SECRET)) {
    return json({ ok: false, error: 'forbidden' }, 403);
  }

  const SUPABASE_URL = env('SUPABASE_URL');
  const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!SUPABASE_URL || !SERVICE_KEY) {
    console.error('[reminders-dispatch] missing required Supabase environment configuration');
    return json({ ok: false, error: 'server_misconfigured' }, 503);
  }

  const VAPID_PUBLIC = env('VAPID_PUBLIC_KEY');
  const VAPID_PRIVATE = env('VAPID_PRIVATE_KEY');
  const VAPID_SUBJECT = env('VAPID_SUBJECT') || 'mailto:admin@sparkos.app';
  const hasVapid = Boolean(VAPID_PUBLIC && VAPID_PRIVATE);
  const apns = readApnsConfig(env);
  if (!hasVapid && !apns) return json({ ok: false, error: 'no_vapid' }, 500);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  const t = israelNow(new Date());

  // Candidate reminders: same minute-of-day. Day/date constraints filtered below.
  const { data: candidates, error } = await admin
    .from('reminders')
    .select('id, coach_id, client_id, group_id, title, body, schedule')
    .eq('schedule->>time', t.hhmm);
  if (error) {
    console.error('[reminders-dispatch] reminders query failed:', error.message);
    return json({ ok: false, error: 'reminders_query_failed' }, 500);
  }

  const due = (candidates ?? []).filter((r: ReminderRow) => {
    const s = r.schedule ?? {};
    if (s.date && s.date !== t.date) return false;
    if (Array.isArray(s.days) && s.days.length > 0 && !s.days.includes(t.day)) return false;
    return true;
  });

  if (hasVapid) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);

  let sent = 0;
  let ios = 0;
  let dispatched = 0;

  for (const r of due as ReminderRow[]) {
    if (!r.coach_id) continue;

    // Resolve candidate target users: a single client, or every member of a group.
    let candidateTargets: string[] = [];
    if (r.client_id) {
      candidateTargets = [r.client_id];
    } else if (r.group_id) {
      const { data: members, error: membersErr } = await admin
        .from('client_group_members')
        .select('client_id')
        .eq('group_id', r.group_id);
      if (membersErr) {
        console.error('[reminders-dispatch] group members query failed:', membersErr.message);
        continue;
      }
      candidateTargets = (members ?? []).map((m: { client_id: string }) => m.client_id);
    }
    if (candidateTargets.length === 0) continue;

    // Enforce active coaching relationship: disconnected/paused trainees must
    // never receive pushes from a former coach's stale reminders.
    const { data: activeLinks, error: activeLinksErr } = await admin
      .from('coach_clients')
      .select('client_id')
      .eq('coach_id', r.coach_id)
      .eq('status', 'active')
      .in('client_id', candidateTargets);
    if (activeLinksErr) {
      console.error(
        '[reminders-dispatch] active coach_clients lookup failed:',
        activeLinksErr.message
      );
      continue;
    }
    const activeSet = new Set(
      (activeLinks ?? []).map((row: { client_id: string }) => row.client_id)
    );
    const targets = candidateTargets.filter((id) => activeSet.has(id));
    if (targets.length === 0) continue;

    // Claim this (reminder, minute) exactly once. A conflict means another run
    // already handled it — skip without sending.
    const deliveryKey = `${r.id}:${t.date}T${t.hhmm}`;
    const { data: claim, error: claimErr } = await admin
      .from('reminder_deliveries')
      .upsert(
        { reminder_id: r.id, delivery_key: deliveryKey },
        {
          onConflict: 'delivery_key',
          ignoreDuplicates: true,
        }
      )
      .select('id');
    if (claimErr || !claim || claim.length === 0) continue; // already dispatched
    dispatched++;

    if (hasVapid) {
      const payload = JSON.stringify({
        title: r.title,
        body: r.body ?? '',
        url: '/my-coach',
        // Stable per-reminder-per-day tag so a client-side local notification for
        // the same reminder coalesces with this push instead of double-showing.
        tag: `reminder:${r.id}:${t.date}`,
      });

      const { data: subs } = await admin
        .from('push_subscriptions')
        .select('id, endpoint, keys')
        .in('user_id', targets);

      await Promise.all(
        (subs ?? []).map(
          async (sub: { id: string; endpoint: string; keys: Record<string, string> }) => {
            if (!isAllowedPushEndpoint(sub.endpoint)) {
              console.warn('[reminders-dispatch] skipping disallowed push endpoint:', sub.id);
              return;
            }
            try {
              await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, {
                timeout: PUSH_TIMEOUT_MS,
              });
              sent++;
            } catch (err) {
              const status = (err as { statusCode?: number }).statusCode;
              if (status === 404 || status === 410) {
                await admin.from('push_subscriptions').delete().eq('id', sub.id);
              }
            }
          }
        )
      );
    }

    // iPhones: APNs directly, the fixed "תזכורת מהמאמן" only (./iphone.ts).
    // r.title / r.body are deliberately not passed: Apple could read them.
    if (apns) {
      const outcome = await sendReminderToIphones(targets, apns, {
        listDevices: async (userIds) => {
          const { data, error: readError } = await admin
            .from('push_devices')
            .select('id, token')
            .in('user_id', userIds)
            .eq('platform', 'ios');
          return { devices: data ?? [], error: readError ? String(readError.message) : null };
        },
        fetch: (u, init) => fetchWithTimeout(u, init, PUSH_TIMEOUT_MS),
        nowSeconds: () => Math.floor(Date.now() / 1000),
        removeDevice: async (id) => {
          await admin.from('push_devices').delete().eq('id', id);
        },
        timeoutMs: PUSH_TIMEOUT_MS,
      });
      ios += outcome.sent;
      if (outcome.readError) {
        console.error('[reminders-dispatch] push_devices read failed:', outcome.readError);
      } else if (outcome.failed > 0) {
        console.error(
          `[reminders-dispatch] APNs: ${outcome.failed} failed, ${outcome.removedIds.length} removed:`,
          outcome.reasons.join(', ')
        );
      }
    }
  }

  return json({ ok: true, due: due.length, dispatched, sent: sent + ios, ios }, 200);
});
