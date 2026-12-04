/**
 * Error classification for the offline mutation queue and syncEngine.
 * Distinguishes transient outages (network, timeout, 5xx, 429, SQLSTATE 40/08/53)
 * from permanent client/schema/constraint refusals so outages never dead-letter
 * valid writes and permanent failures never waste retry cycles.
 */

// Status codes that indicate a permanent failure — never retry these.
// 409 Conflict is deliberately NOT here: SQLSTATE tells unique violations apart
// from serialization/deadlock conflicts (40001 / 40P01).
const NON_RETRIABLE_STATUS = new Set<number>([400, 401, 403, 404, 413, 415, 422]);

/**
 * SQLSTATEs that are TRANSIENT despite being well-formed Postgres errors
 * (serialization/deadlock, lock unavailable, statement timeout, capacity, connection).
 */
const RETRIABLE_SQLSTATES = new Set<string>([
  '40001', // serialization_failure
  '40P01', // deadlock_detected
  '55P03', // lock_not_available
  '57014', // query_canceled (statement timeout)
  '53000', // insufficient_resources
  '53100', // disk_full
  '53200', // out_of_memory
  '53300', // too_many_connections
  '08000', // connection_exception
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08004', // sqlserver_rejected_establishment_of_sqlconnection
  '57P01', // admin_shutdown (database restarting)
  '57P02', // crash_shutdown (database recovering from a crash)
  '57P03', // cannot_connect_now (database starting up)
]);

/**
 * PostgREST codes that mean "not now", never "not this write".
 * PGRST000-003: database unreachable / pool exhausted; PGRST303: expired JWT.
 */
const TRANSIENT_POSTGREST_CODES = new Set<string>([
  'PGRST000',
  'PGRST001',
  'PGRST002',
  'PGRST003',
  'PGRST303',
]);

/**
 * Gateway / browser network wording when postgrest-js wraps a failure without
 * an HTTP status or SQLSTATE code. Only consulted when the error carries no code.
 */
const TRANSIENT_MESSAGE =
  /failed to fetch|load failed|networkerror|network ?error|network request failed|fetch failed|session could not be refreshed|token refresh is backing off|timeout|timed out|time-out|did not answer|gateway|upstream|temporarily|unavailable|overloaded|rate limit|too many (connections|requests|clients)|remaining connection slots|connection (reset|refused|terminated|closed|lost|failure|timed out)|econnreset|econnrefused|etimedout|server closed the connection|terminating connection|could not connect|error code: 52\d|jwt expired|^(AbortError|TimeoutError):/i;

/** A 3-digit HTTP status written as a string — never a SQLSTATE (5) or a PGRST code. */
const HTTP_STATUS_TEXT = /^[1-5]\d\d$/;

interface ErrorShape {
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
  name?: unknown;
  message?: unknown;
  error?: unknown;
}

/**
 * Extract an HTTP status from `status`, `statusCode`, or gateway-style `code`.
 */
function httpStatusOf(e: ErrorShape): number | undefined {
  for (const value of [e.status, e.statusCode, e.code]) {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599) {
      return value;
    }
    if (typeof value === 'string' && HTTP_STATUS_TEXT.test(value)) return Number(value);
  }
  return undefined;
}

/**
 * True when a failure says nothing about the write itself — the server could not
 * be reached or could not answer in time. Retried with backoff without counting
 * toward MAX_RETRIES.
 */
export function isTransientError(err: unknown): boolean {
  if (err == null || typeof err !== 'object') return false;
  const e = err as ErrorShape;
  const message = typeof e.message === 'string' ? e.message : '';

  const rawCode = typeof e.code === 'string' ? e.code : '';
  const code = HTTP_STATUS_TEXT.test(rawCode) ? '' : rawCode;
  if (code) {
    if (TRANSIENT_POSTGREST_CODES.has(code)) return true;
    // Older PostgREST answered an expired token with PGRST301.
    if (code === 'PGRST301') return /jwt expired/i.test(message);
    if (RETRIABLE_SQLSTATES.has(code)) return true;
    return /^(40|08|53)[0-9A-Z]{3}$/.test(code);
  }

  const status = httpStatusOf(e);
  if (status !== undefined) {
    return status >= 500 || status === 429 || status === 408;
  }

  const name = typeof e.name === 'string' ? e.name : '';
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  // Some gateways word the failure in `error` rather than `message`.
  const text = typeof e.error === 'string' ? `${message} ${e.error}` : message;
  return TRANSIENT_MESSAGE.test(text);
}

/**
 * Returns true if the error looks transient/retriable, false for permanent
 * 4xx/SQLSTATE refusals that will never succeed on retry.
 * Default for unknown shapes: retriable, so we never silently drop user data.
 */
export function isRetriableError(err: unknown): boolean {
  if (err == null) return true;
  // Checked first so transient PGRST000-003 / PGRST303 aren't caught by generic PGRST rule.
  if (isTransientError(err)) return true;

  const anyErr = err as ErrorShape;
  const status = httpStatusOf(anyErr);

  // Checked BEFORE HTTP status: SQLSTATE distinguishes 409 serialization (40001)
  // from 409 unique violation (23505).
  const code = typeof anyErr.code === 'string' ? anyErr.code : undefined;
  if (code) {
    if (RETRIABLE_SQLSTATES.has(code)) return true;
    if (/^(40|08|53)[0-9A-Z]{3}$/.test(code)) return true;
    if (code.startsWith('PGRST')) return false;
    if (/^[0-9A-Z]{5}$/.test(code)) return false;
  }

  if (typeof status === 'number') {
    if (NON_RETRIABLE_STATUS.has(status)) return false;
    if (status === 409) return false;
    return true;
  }

  const name = typeof anyErr.name === 'string' ? anyErr.name : '';
  const message = typeof anyErr.message === 'string' ? anyErr.message : '';
  if (
    name === 'TypeError' ||
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    /failed to fetch|network|timeout|fetch failed/i.test(message)
  ) {
    return true;
  }

  return true;
}
