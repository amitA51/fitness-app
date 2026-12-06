// ============================================================================
// Shared Edge Function authentication & constant-time secret comparison
// ----------------------------------------------------------------------------
// • requireAuthenticatedUser(req) verifies the caller's JWT against GoTrue via
//   userClient.auth.getUser() using SUPABASE_URL + SUPABASE_ANON_KEY.
//   Fails CLOSED with 503 when required env vars are missing, and 401 when the
//   token is missing, malformed, expired, or revoked.
// • timingSafeEqual(a, b) performs constant-time UTF-8 byte comparison for
//   shared secrets (webhooks, CRON_SECRET) without leaking length or prefix.
// ============================================================================

// @ts-expect-error remote ESM import (Deno)
import { type SupabaseClient, createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const readEnv = (key: string): string => {
  const deno = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno;
  return deno?.env?.get(key) ?? '';
};

export interface AuthenticatedUser {
  id: string;
  email?: string | null;
}

export type AuthResult =
  | { ok: true; user: AuthenticatedUser; userClient: SupabaseClient }
  | { ok: false; status: 401 | 503; error: 'unauthenticated' | 'server_misconfigured' };

/**
 * Verify the caller's Supabase JWT through GoTrue (`auth.getUser()`).
 * Never trusts raw base64 JWT decoding and fails closed (503) if Supabase env
 * configuration is missing or GoTrue returns a 5xx error.
 */
export async function requireAuthenticatedUser(
  req: Request,
  getEnv: (key: string) => string = readEnv
): Promise<AuthResult> {
  const supabaseUrl = getEnv('SUPABASE_URL').trim();
  const anonKey = getEnv('SUPABASE_ANON_KEY').trim();
  if (!supabaseUrl || !anonKey) {
    return { ok: false, status: 503, error: 'server_misconfigured' };
  }

  const authHeader = (req.headers.get('Authorization') ?? '').trim();
  if (!authHeader || !/^Bearer\s+\S+/i.test(authHeader)) {
    return { ok: false, status: 401, error: 'unauthenticated' };
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data, error } = await userClient.auth.getUser();
    if (error) {
      const status = (error as { status?: unknown }).status;
      if (typeof status === 'number' && status >= 500) {
        return { ok: false, status: 503, error: 'server_misconfigured' };
      }
      return { ok: false, status: 401, error: 'unauthenticated' };
    }
    const user = data?.user;
    if (!user?.id) {
      return { ok: false, status: 401, error: 'unauthenticated' };
    }
    return {
      ok: true,
      user: { id: user.id, email: user.email ?? null },
      userClient,
    };
  } catch {
    return { ok: false, status: 503, error: 'server_misconfigured' };
  }
}

/**
 * Constant-time UTF-8 byte comparison for secrets (HMAC signatures, CRON_SECRET).
 * Compares full byte buffers without early-returning on length mismatches.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}
