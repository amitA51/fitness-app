// ============================================================================
// Shared fail-closed CORS for browser- and Capacitor-facing Edge Functions
// ----------------------------------------------------------------------------
// • Reads ALLOWED_ORIGIN (comma-separated) for web origins.
// • Always allows Capacitor native shell origins ('capacitor://localhost' on
//   iOS, 'https://localhost' on Android) so native builds keep working without
//   operators having to remember them in ALLOWED_ORIGIN.
// • Falls back to local Vite dev origins ONLY when ALLOWED_ORIGIN is unset.
// • NEVER emits 'Access-Control-Allow-Origin: null' (which opaque origins like
//   sandboxed iframes or data: URIs match): disallowed origins simply omit the
//   header so browsers block the response cleanly.
// ============================================================================

export const NATIVE_CAPACITOR_ORIGINS = [
  'capacitor://localhost',
  'https://localhost',
] as const;

export const DEV_LOCALHOST_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
] as const;

export const DEFAULT_CORS_ALLOW_HEADERS =
  'authorization, x-client-info, apikey, content-type';

const readEnv = (key: string): string => {
  const deno = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno;
  return deno?.env?.get(key) ?? '';
};

const normalizeOrigin = (value: string): string => value.trim().replace(/\/+$/, '');

/**
 * Allowed web origins (ALLOWED_ORIGIN, or local Vite dev servers ONLY when
 * ALLOWED_ORIGIN is unset). Does NOT include Capacitor shell origins because
 * external OAuth/checkout providers cannot redirect a browser back to them.
 */
export function getWebAllowedOrigins(getEnv: (key: string) => string = readEnv): string[] {
  const raw = getEnv('ALLOWED_ORIGIN');
  const configured = raw
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
  if (configured.length > 0) return configured;
  return [...DEV_LOCALHOST_ORIGINS];
}

/**
 * Full CORS origin allowlist: configured web origins (or dev fallback when
 * ALLOWED_ORIGIN is unset) plus native Capacitor shell origins.
 */
export function getAllowedOrigins(getEnv: (key: string) => string = readEnv): string[] {
  const set = new Set<string>([...getWebAllowedOrigins(getEnv), ...NATIVE_CAPACITOR_ORIGINS]);
  return [...set];
}

/**
 * Build fail-closed CORS headers for a request. Omits Access-Control-Allow-Origin
 * completely when the request origin is missing or not in the allowlist.
 */
export function buildCorsHeaders(
  req: Request,
  methods = 'POST, OPTIONS',
  allowHeaders = DEFAULT_CORS_ALLOW_HEADERS,
  getEnv: (key: string) => string = readEnv
): Record<string, string> {
  const origin = normalizeOrigin(req.headers.get('origin') ?? '');
  const allowed = getAllowedOrigins(getEnv);
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowHeaders,
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}
