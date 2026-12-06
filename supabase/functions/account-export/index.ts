// ============================================================================
// Supabase Edge Function: account-export (DSAR / Data Portability)
// ----------------------------------------------------------------------------
// Fulfils GDPR Art. 15/20 and Israeli Privacy Protection Law (Amendment 13)
// Subject Access & Portability requests by returning a complete JSON bundle of
// the signed-in user's cloud personal data plus 1-hour signed download URLs
// for all Storage media stored under `${user.id}/`.
//
// Security & privacy posture:
//   • JWT-verified via GoTrue (`requireAuthenticatedUser`); the user id comes
//     solely from the verified session, never from the request body.
//   • Fail-closed rate limit: 3 exports per 24 hours per user.
//   • Strictly strips OAuth tokens / secrets (`strava_connections` exports only
//     non-secret metadata; raw webhook snapshots are omitted).
//   • Strictly enforces privacy boundaries: `coach_notes` exports only notes
//     authored by the caller (`coach_id = uid`), `user_blocks` only blocks
//     created by the caller (`blocker_id = uid`), and `group_messages` only
//     messages sent by the caller (`sender_id = uid`).
//   • Response carries `Cache-Control: no-store`.
//
// Deploy:  supabase functions deploy account-export
// ============================================================================

// @ts-expect-error Deno runtime import
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
// @ts-expect-error remote ESM import (Deno)
import { type SupabaseClient, createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { buildCorsHeaders } from '../_shared/cors.ts';
import { consumeRateLimits } from '../_shared/rateLimit.ts';

// @ts-expect-error Deno global
const env = (k: string): string => (Deno.env.get(k) ?? '') as string;

const USER_STORAGE_BUCKETS = ['progress-photos', 'avatars'] as const;
const SIGNED_URL_TTL_SECONDS = 3600;
const PAGE_SIZE = 1000;
const MAX_PAGES_PER_TABLE = 50;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Record<string, unknown>;

interface StorageEntry {
  name: string;
  id: string | null;
}

interface SignedMediaItem {
  bucket: (typeof USER_STORAGE_BUCKETS)[number];
  path: string;
  signedUrl: string;
  expiresInSeconds: number;
}

interface TableQuerySpec {
  table: string;
  columns?: string;
  filter: { kind: 'eq'; column: string } | { kind: 'or'; build: (uid: string) => string };
}

const EXPORT_TABLES: readonly TableQuerySpec[] = [
  { table: 'profiles', filter: { kind: 'eq', column: 'id' } },
  { table: 'workout_sessions', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'workout_templates', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'personal_exercises', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'personal_records', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'body_weight', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'body_measurements', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'recovery_logs', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'nutrition_logs', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'water_logs', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'ai_conversations', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'user_settings', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'check_ins', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'workout_schedule', filter: { kind: 'eq', column: 'user_id' } },
  {
    table: 'assignments',
    filter: { kind: 'or', build: (uid) => `client_id.eq.${uid},coach_id.eq.${uid}` },
  },
  {
    table: 'messages',
    filter: { kind: 'or', build: (uid) => `coach_id.eq.${uid},client_id.eq.${uid}` },
  },
  { table: 'group_messages', filter: { kind: 'eq', column: 'sender_id' } },
  {
    table: 'coach_clients',
    filter: { kind: 'or', build: (uid) => `coach_id.eq.${uid},client_id.eq.${uid}` },
  },
  { table: 'coach_profiles', filter: { kind: 'eq', column: 'id' } },
  // Private coach notes: only notes AUTHORED by the requester, never notes written about them.
  { table: 'coach_notes', filter: { kind: 'eq', column: 'coach_id' } },
  { table: 'coach_requests', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'posts', filter: { kind: 'eq', column: 'author_id' } },
  { table: 'post_comments', filter: { kind: 'eq', column: 'author_id' } },
  // Only blocks created by the requester (never reveal who blocked them).
  { table: 'user_blocks', filter: { kind: 'eq', column: 'blocker_id' } },
  { table: 'user_consents', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'user_age_verification', filter: { kind: 'eq', column: 'user_id' } },
  { table: 'entitlements', filter: { kind: 'eq', column: 'user_id' } },
  {
    table: 'billing_subscriptions',
    columns:
      'id, subject_user_id, scope, provider, provider_subscription_id, price_key, status, quantity, seat_limit, current_period_start, current_period_end, cancel_at_period_end, latest_event_at, created_at, updated_at',
    filter: { kind: 'eq', column: 'subject_user_id' },
  },
  // Non-secret metadata ONLY: explicitly excludes access_token, refresh_token, oauth_state.
  {
    table: 'strava_connections',
    columns: 'user_id, athlete_id, athlete_name, scope, connected_at, last_sync_at, updated_at',
    filter: { kind: 'eq', column: 'user_id' },
  },
  { table: 'audit_log', filter: { kind: 'eq', column: 'subject_user_id' } },
];

const json = (body: unknown, status: number, req: Request): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(req),
    },
  });

const isMissingTableError = (error: { code?: string; message?: string } | null): boolean => {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /does not exist|could not find the table/i.test(error.message ?? '')
  );
};

async function fetchTableRows(
  admin: SupabaseClient,
  spec: TableQuerySpec,
  uid: string
): Promise<{ rows: Row[]; missing: boolean; truncated: boolean; error: string | null }> {
  const rows: Row[] = [];
  const columns = spec.columns ?? '*';

  for (let page = 0; page < MAX_PAGES_PER_TABLE; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    let query = admin.from(spec.table).select(columns);
    if (spec.filter.kind === 'eq') {
      query = query.eq(spec.filter.column, uid);
    } else {
      query = query.or(spec.filter.build(uid));
    }
    const { data, error } = await query.range(from, to);

    if (error) {
      if (isMissingTableError(error)) {
        return { rows: [], missing: true, truncated: false, error: null };
      }
      return { rows, missing: false, truncated: false, error: error.message };
    }

    const batch = (data ?? []) as Row[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) {
      return { rows, missing: false, truncated: false, error: null };
    }
  }

  return { rows, missing: false, truncated: true, error: null };
}

async function listUserObjects(
  admin: SupabaseClient,
  bucket: string,
  prefix: string
): Promise<{ paths: string[]; error: string | null }> {
  const paths: string[] = [];
  const queue: string[] = [prefix];
  let guard = 0;

  while (queue.length > 0) {
    if (guard++ > 500) return { paths, error: 'storage_tree_too_deep' };
    const current = queue.shift() as string;
    const { data, error } = await admin.storage.from(bucket).list(current, { limit: 1000 });
    if (error) {
      if (/not found|bucket/i.test(error.message ?? '')) {
        return { paths: [], error: null };
      }
      return { paths, error: error.message };
    }
    for (const entry of (data ?? []) as StorageEntry[]) {
      const full = `${current}/${entry.name}`;
      if (entry.id === null) queue.push(full);
      else paths.push(full);
    }
  }

  return { paths, error: null };
}

async function buildSignedMediaLinks(
  admin: SupabaseClient,
  bucket: (typeof USER_STORAGE_BUCKETS)[number],
  uid: string
): Promise<{ items: SignedMediaItem[]; error: string | null }> {
  const { paths, error: listError } = await listUserObjects(admin, bucket, uid);
  if (listError) return { items: [], error: listError };
  if (paths.length === 0) return { items: [], error: null };

  const items: SignedMediaItem[] = [];
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUrls(batch, SIGNED_URL_TTL_SECONDS);
    if (error) return { items, error: error.message };
    for (const entry of data ?? []) {
      if (entry.path && entry.signedUrl) {
        items.push({
          bucket,
          path: entry.path,
          signedUrl: entry.signedUrl,
          expiresInSeconds: SIGNED_URL_TTL_SECONDS,
        });
      }
    }
  }

  return { items, error: null };
}

// @ts-expect-error Deno global
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: buildCorsHeaders(req) });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405, req);

  const SUPABASE_URL = env('SUPABASE_URL');
  const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
  const ANON_KEY = env('SUPABASE_ANON_KEY');
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
    console.error('[account-export] missing required environment configuration');
    return json({ ok: false, error: 'server_misconfigured' }, 503, req);
  }

  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return json({ ok: false, error: auth.error }, auth.status, req);
  }
  const caller = auth.user;
  if (!UUID_RE.test(caller.id)) {
    return json({ ok: false, error: 'unauthenticated' }, 401, req);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  // Rate limit fail CLOSED: 3 DSAR exports per 24 hours per user.
  const rateVerdict = await consumeRateLimits(
    admin,
    [{ bucket: 'account_export_user', subject: caller.id, windowSeconds: 86_400, maxEvents: 3 }],
    '[account-export]'
  );
  if (!rateVerdict.allowed) {
    return json({ ok: false, error: 'rate_limited' }, rateVerdict.unavailable ? 503 : 429, req);
  }

  const tables: Record<string, Row[]> = {};
  const warnings: string[] = [];

  const tableResults = await Promise.all(
    EXPORT_TABLES.map(async (spec) => ({
      table: spec.table,
      result: await fetchTableRows(admin, spec, caller.id),
    }))
  );

  for (const { table, result } of tableResults) {
    if (result.error) {
      console.error(`[account-export] query failed for ${table}:`, result.error);
      return json({ ok: false, error: 'export_failed' }, 500, req);
    }
    tables[table] = result.rows;
    if (result.missing) warnings.push(`table_unavailable:${table}`);
    if (result.truncated) warnings.push(`table_truncated:${table}`);
  }

  const media: Record<(typeof USER_STORAGE_BUCKETS)[number], SignedMediaItem[]> = {
    'progress-photos': [],
    avatars: [],
  };

  for (const bucket of USER_STORAGE_BUCKETS) {
    const { items, error: mediaError } = await buildSignedMediaLinks(admin, bucket, caller.id);
    if (mediaError) {
      console.error(`[account-export] storage export failed for ${bucket}:`, mediaError);
      return json({ ok: false, error: 'storage_failed' }, 500, req);
    }
    media[bucket] = items;
  }

  return json(
    {
      ok: true,
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      account: {
        id: caller.id,
        email: caller.email ?? null,
      },
      tables,
      media: {
        expiresInSeconds: SIGNED_URL_TTL_SECONDS,
        ...media,
      },
      ...(warnings.length > 0 ? { warnings } : {}),
    },
    200,
    req
  );
});
