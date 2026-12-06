// ============================================================================
// ACCOUNT SERVICE — permanent account deletion & cloud DSAR export
// ----------------------------------------------------------------------------
// Settings previously offered only "מחיקת כל הנתונים", which cleared local
// stores plus 11 cloud tables and left the account, the coaching relationships
// and every uploaded photo intact. This is the real erasure path: the
// `account-delete` edge function removes the user's Storage objects and then the
// auth.users row, which cascades every application table.
//
// The confirmation email is verified SERVER-side against the caller's JWT. It is
// sent here only so a mistyped confirmation fails before anything is destroyed.
// ============================================================================

import { clearStoredAuthSession, supabase } from '../lib/supabase';
import { logger } from '../utils/logger';
import { transitionAuthSession } from './authSessionTransition';
import { removeNativePushDevice } from './push/nativePush';

export type DeleteAccountError =
  | 'unauthenticated'
  | 'confirmation_mismatch'
  | 'rate_limited'
  | 'not_found'
  | 'offline'
  | 'server'
  | 'not_configured';

export interface DeleteAccountResult {
  ok: boolean;
  error?: DeleteAccountError;
  /** How many Storage objects the server removed. Useful for the audit copy. */
  storageObjectsRemoved?: number;
}

export type AccountExportErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'rate_limited'
  | 'offline'
  | 'not_configured'
  | 'server';

export interface CloudAccountExportPayload {
  exportedAt?: string;
  userId?: string;
  email?: string | null;
  tables?: Record<string, unknown>;
  storage?: Record<string, unknown>;
  [key: string]: unknown;
}

export type AccountExportResult =
  | { ok: true; data: CloudAccountExportPayload }
  | { ok: false; errorCode: AccountExportErrorCode; message: string };

interface EdgeResponse {
  ok?: boolean;
  error?: string;
  code?: string;
  storageObjectsRemoved?: number;
}

interface ParsedFunctionError {
  status: number | null;
  code: string | null;
}

/**
 * Extract HTTP status and JSON error code from a Supabase `FunctionsHttpError`
 * (where `error.context` holds the non-2xx `Response`).
 */
async function parseFunctionError(error: unknown): Promise<ParsedFunctionError> {
  const ctx =
    error && typeof error === 'object' && 'context' in error
      ? (error as { context?: unknown }).context
      : undefined;

  const isResponse = typeof Response !== 'undefined' && ctx instanceof Response;
  const isResponseLike =
    !isResponse &&
    ctx !== null &&
    typeof ctx === 'object' &&
    typeof (ctx as { status?: unknown }).status === 'number' &&
    typeof (ctx as { json?: unknown }).json === 'function';

  if (!isResponse && !isResponseLike) {
    return { status: null, code: null };
  }

  const response = ctx as Response;
  const status = typeof response.status === 'number' ? response.status : null;
  let code: string | null = null;
  try {
    const reader = typeof response.clone === 'function' ? response.clone() : response;
    const body = (await reader.json()) as { error?: unknown; code?: unknown } | null;
    if (body && typeof body === 'object') {
      if (typeof body.error === 'string' && body.error.length > 0) {
        code = body.error;
      } else if (typeof body.code === 'string' && body.code.length > 0) {
        code = body.code;
      }
    }
  } catch {
    // Non-JSON or empty response body — fall back to HTTP status mapping.
  }

  return { status, code };
}

const KNOWN_DELETE_ERRORS: readonly DeleteAccountError[] = [
  'unauthenticated',
  'confirmation_mismatch',
  'rate_limited',
  'not_found',
  'not_configured',
];

function mapDeleteAccountError(code: string | null, status: number | null): DeleteAccountError {
  if (code) {
    const matched = KNOWN_DELETE_ERRORS.find((k) => k === code);
    if (matched) return matched;
  }
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'confirmation_mismatch';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  const offline = status === null && typeof navigator !== 'undefined' && navigator.onLine === false;
  return offline ? 'offline' : 'server';
}

const KNOWN_EXPORT_ERRORS: readonly AccountExportErrorCode[] = [
  'unauthenticated',
  'forbidden',
  'not_found',
  'rate_limited',
  'not_configured',
];

function mapAccountExportError(code: string | null, status: number | null): AccountExportErrorCode {
  if (code) {
    const matched = KNOWN_EXPORT_ERRORS.find((k) => k === code);
    if (matched) return matched;
  }
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  const offline = status === null && typeof navigator !== 'undefined' && navigator.onLine === false;
  return offline ? 'offline' : 'server';
}

/** Hebrew, actionable messages for every failure the server can return. */
export function deleteAccountErrorMessage(error: DeleteAccountError | undefined): string {
  switch (error) {
    case 'confirmation_mismatch':
      return 'כתובת הדוא״ל שהוזנה אינה תואמת לחשבון. הקלידו את הכתובת המדויקת שאיתה נכנסתם.';
    case 'rate_limited':
      return 'נשלחו יותר מדי בקשות מחיקה. נסו שוב בעוד שעה.';
    case 'not_found':
      return 'שירות מחיקת החשבון אינו זמין כרגע. נסו שוב מאוחר יותר או פנו לתמיכה.';
    case 'offline':
      return 'אין חיבור לאינטרנט. מחיקת חשבון מחייבת חיבור — התחברו לרשת ונסו שוב.';
    case 'unauthenticated':
      return 'הפעולה דורשת התחברות מחדש. התנתקו, התחברו שוב ונסו שוב.';
    case 'not_configured':
      return 'החשבון הזה מקומי בלבד ואין מה למחוק בענן. אפשר למחוק את הנתונים מהמכשיר.';
    default:
      return 'מחיקת החשבון נכשלה ולא בוצע שינוי. נסו שוב, ואם התקלה נמשכת פנו לתמיכה.';
  }
}

/** Hebrew, actionable messages for cloud DSAR export failures. */
export function accountExportErrorMessage(errorCode: AccountExportErrorCode): string {
  switch (errorCode) {
    case 'unauthenticated':
      return 'יש להתחבר לחשבון כדי לייצא נתונים מהענן.';
    case 'forbidden':
      return 'אין הרשאה לייצא את נתוני החשבון.';
    case 'not_found':
      return 'שירות ייצוא הנתונים מהענן אינו זמין כרגע. נסו שוב מאוחר יותר.';
    case 'rate_limited':
      return 'הגעתם למגבלת ייצוא הנתונים להיום. נסו שוב מחר.';
    case 'offline':
      return 'אין חיבור לאינטרנט. ייצוא מהענן מחייב חיבור — התחברו לרשת ונסו שוב.';
    case 'not_configured':
      return 'החשבון הזה מקומי בלבד ואין נתונים לייצוא מהענן.';
    default:
      return 'ייצוא נתוני החשבון מהענן נכשל. נסו שוב מאוחר יותר.';
  }
}

/**
 * Permanently delete the signed-in account. On success the local device is also
 * wiped, because the account it belonged to no longer exists.
 */
export async function deleteAccount(confirmEmail: string): Promise<DeleteAccountResult> {
  if (!supabase) return { ok: false, error: 'not_configured' };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, error: 'offline' };
  }

  // While the session is still valid, unregister this device's native push
  // token so the phone stops receiving notices for the deleted account.
  try {
    await removeNativePushDevice();
  } catch (err) {
    logger.app.warn('deleteAccount: push device removal failed', err);
  }

  let data: unknown;
  let error: unknown;
  try {
    const response = await supabase.functions.invoke('account-delete', {
      body: { confirmEmail: confirmEmail.trim().toLowerCase() },
    });
    data = response.data;
    error = response.error;
  } catch (err) {
    logger.db.error('deleteAccount transport exception', err);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return { ok: false, error: offline ? 'offline' : 'server' };
  }

  if (error) {
    logger.db.error('deleteAccount invocation failure', error);
    const { status, code } = await parseFunctionError(error);
    return { ok: false, error: mapDeleteAccountError(code, status) };
  }

  const res = (data ?? {}) as EdgeResponse;
  if (!res.ok) {
    const rawCode = res.error ?? res.code ?? null;
    return { ok: false, error: mapDeleteAccountError(rawCode, null) };
  }

  // The cloud account is gone. Run a forced session transition so IndexedDB,
  // user-scoped browser storage, the `SparkOS_Queue` offline mutation/dead-letter
  // stores, and `sparkos_last_user_id` are all wiped cleanly.
  try {
    await transitionAuthSession(null, { forceCleanup: true });
  } catch (err) {
    logger.app.warn('deleteAccount: local cleanup incomplete after server deletion', err);
  }

  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch (err) {
    logger.auth.warn('deleteAccount: sign-out after deletion failed', err);
  }
  // The account no longer exists, so nothing of its session may stay on the
  // device whatever the sign-out call answered: the app paints a stored session
  // at start-up, before the server is asked, and would show the deleted user.
  clearStoredAuthSession();

  return { ok: true, storageObjectsRemoved: res.storageObjectsRemoved ?? 0 };
}

/**
 * Request a full server-side DSAR export of the signed-in account's cloud data
 * and Storage download URLs via the `account-export` Edge Function.
 */
export async function exportCloudAccountData(): Promise<AccountExportResult> {
  if (!supabase) {
    return {
      ok: false,
      errorCode: 'not_configured',
      message: accountExportErrorMessage('not_configured'),
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      errorCode: 'offline',
      message: accountExportErrorMessage('offline'),
    };
  }

  let data: unknown;
  let error: unknown;
  try {
    const response = await supabase.functions.invoke('account-export', { body: {} });
    data = response.data;
    error = response.error;
  } catch (err) {
    logger.db.error('exportCloudAccountData transport exception', err);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const errorCode: AccountExportErrorCode = offline ? 'offline' : 'server';
    return { ok: false, errorCode, message: accountExportErrorMessage(errorCode) };
  }

  if (error) {
    logger.db.error('exportCloudAccountData invocation failure', error);
    const { status, code } = await parseFunctionError(error);
    const errorCode = mapAccountExportError(code, status);
    return { ok: false, errorCode, message: accountExportErrorMessage(errorCode) };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return {
      ok: false,
      errorCode: 'server',
      message: accountExportErrorMessage('server'),
    };
  }

  const res = data as Record<string, unknown>;
  if (res.ok === false) {
    const rawCode =
      typeof res.error === 'string' ? res.error : typeof res.code === 'string' ? res.code : null;
    const errorCode = mapAccountExportError(rawCode, null);
    return { ok: false, errorCode, message: accountExportErrorMessage(errorCode) };
  }

  const nested = res.data;
  if (res.ok === true && nested && typeof nested === 'object' && !Array.isArray(nested)) {
    return { ok: true, data: nested as CloudAccountExportPayload };
  }

  const payload: CloudAccountExportPayload = {};
  for (const [key, value] of Object.entries(res)) {
    if (key !== 'ok') payload[key] = value;
  }
  return { ok: true, data: payload };
}
