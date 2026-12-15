// ============================================================================
// CHECKOUT SERVICE — the client half of the purchase path
// ============================================================================
// Deliberately thin. The client sends a `priceKey` and nothing else: amount,
// currency, VAT treatment and the provider's price id all live in
// public.billing_prices and are resolved by the billing-checkout edge function.
// That keeps the browser out of the trust boundary for money.
//
// `isBillingLive()` lets the paywall stay on the honest pre-launch waitlist copy
// until the operator has (a) configured a provider and (b) activated at least
// one price. There is no invented price anywhere in the client.
// ============================================================================

import { supabase } from '../../lib/supabase';
import { logger } from '../../utils/logger';

export type CheckoutError =
  | 'unauthenticated'
  | 'forbidden'
  | 'billing_not_configured'
  | 'unknown_price'
  | 'conflict'
  | 'rate_limited'
  | 'provider_unavailable'
  | 'offline'
  | 'server';

export interface BillingPrice {
  priceKey: string;
  scope: 'consumer' | 'coach';
  grantsPlan: string;
  currency: string;
  /** Minor units (agorot / cents). Format with formatPrice(). */
  unitAmount: number;
  taxInclusive: boolean;
  billingInterval: 'month' | 'year';
  trialDays: number;
  seatLimit: number | null;
}

interface PriceRow {
  price_key: string;
  scope: string;
  grants_plan: string;
  currency: string;
  unit_amount: number;
  tax_inclusive: boolean;
  billing_interval: string;
  trial_days: number;
  seat_limit: number | null;
}

function toPrice(row: PriceRow): BillingPrice {
  return {
    priceKey: row.price_key,
    scope: row.scope === 'coach' ? 'coach' : 'consumer',
    grantsPlan: row.grants_plan,
    currency: row.currency,
    unitAmount: row.unit_amount,
    taxInclusive: row.tax_inclusive,
    billingInterval: row.billing_interval === 'year' ? 'year' : 'month',
    trialDays: row.trial_days,
    seatLimit: row.seat_limit,
  };
}

/**
 * Active prices for a scope, straight from the server catalogue. An empty array
 * means "not selling yet" — the caller must fall back to pre-launch copy rather
 * than show a price it made up.
 */
export async function listActivePrices(
  scope: 'consumer' | 'coach' = 'consumer'
): Promise<BillingPrice[]> {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from('billing_prices')
      .select(
        'price_key, scope, grants_plan, currency, unit_amount, tax_inclusive, billing_interval, trial_days, seat_limit'
      )
      .eq('scope', scope)
      .eq('is_active', true)
      .order('unit_amount', { ascending: true });

    if (error) {
      // Table missing (migration not applied) or RLS refusal → treat as not live.
      logger.db.warn('listActivePrices failed; treating billing as not live', error);
      return [];
    }
    return ((data ?? []) as PriceRow[]).map(toPrice);
  } catch (err) {
    logger.db.warn('listActivePrices threw; treating billing as not live', err);
    return [];
  }
}

/**
 * Whether a real purchase can be completed right now. Requires both the
 * VITE_BILLING_LIVE release flag and at least one active price, so a half-done
 * rollout cannot show a buy button that leads nowhere.
 */
export async function isBillingLive(scope: 'consumer' | 'coach' = 'consumer'): Promise<boolean> {
  if (import.meta.env.VITE_BILLING_LIVE !== 'true') return false;
  const prices = await listActivePrices(scope);
  return prices.length > 0;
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

const KNOWN_CHECKOUT_ERRORS: ReadonlySet<string> = new Set<CheckoutError>([
  'unauthenticated',
  'forbidden',
  'billing_not_configured',
  'unknown_price',
  'conflict',
  'rate_limited',
  'provider_unavailable',
]);

const CHECKOUT_ERROR_ALIASES: Readonly<Record<string, CheckoutError>> = {
  coach_required: 'forbidden',
  not_authorized: 'forbidden',
  price_not_found: 'unknown_price',
  not_found: 'unknown_price',
  already_subscribed: 'conflict',
  duplicate_subscription: 'conflict',
};

function mapCheckoutError(code: string | null, status: number | null): CheckoutError {
  if (code) {
    if (KNOWN_CHECKOUT_ERRORS.has(code)) return code as CheckoutError;
    const aliased = CHECKOUT_ERROR_ALIASES[code];
    if (aliased) return aliased;
  }
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'unknown_price';
  if (status === 409) return 'conflict';
  if (status === 429) return 'rate_limited';
  if (status === 502 || status === 503) return 'provider_unavailable';
  const offline = status === null && typeof navigator !== 'undefined' && navigator.onLine === false;
  return offline ? 'offline' : 'server';
}

/**
 * Start a hosted checkout. Resolves with the provider URL; the caller is
 * responsible for navigating to it (a redirect must be a direct consequence of
 * the user's click, so we do not navigate from inside the service).
 */
export async function createCheckout(
  priceKey: string,
  quantity = 1
): Promise<{ ok: true; url: string } | { ok: false; error: CheckoutError }> {
  if (!supabase) return { ok: false, error: 'billing_not_configured' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, error: 'offline' };
  }

  let data: unknown;
  let error: unknown;
  try {
    const response = await supabase.functions.invoke('billing-checkout', {
      body: { priceKey, quantity },
    });
    data = response.data;
    error = response.error;
  } catch (err) {
    logger.db.error('createCheckout transport exception', err);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return { ok: false, error: offline ? 'offline' : 'server' };
  }

  if (error) {
    logger.db.error('createCheckout invocation failure', error);
    const { status, code } = await parseFunctionError(error);
    return { ok: false, error: mapCheckoutError(code, status) };
  }

  const res = (data ?? {}) as { ok?: boolean; url?: string; error?: string; code?: string };
  if (res.ok && res.url) return { ok: true, url: res.url };

  const rawCode = res.error ?? res.code ?? null;
  return { ok: false, error: mapCheckoutError(rawCode, null) };
}

/** Hebrew, actionable message per failure. */
export function checkoutErrorMessage(error: CheckoutError): string {
  switch (error) {
    case 'billing_not_configured':
      return 'הרכישה עדיין לא פעילה. הצטרפו לרשימת ההמתנה ונעדכן ברגע שתיפתח.';
    case 'unknown_price':
      return 'המסלול הזה אינו זמין כרגע. רעננו את העמוד ונסו שוב.';
    case 'forbidden':
      return 'אין הרשאה לרכישת מסלול זה בחשבון הנוכחי.';
    case 'conflict':
      return 'כבר קיים מנוי פעיל לחשבון זה. ניתן לנהל את המנוי מההגדרות.';
    case 'rate_limited':
      return 'נשלחו יותר מדי בקשות. נסו שוב בעוד כמה דקות.';
    case 'provider_unavailable':
      return 'ספק התשלומים אינו מגיב כרגע. לא בוצע חיוב. נסו שוב בעוד מספר דקות.';
    case 'offline':
      return 'אין חיבור לאינטרנט. התחברו לרשת ונסו שוב.';
    case 'unauthenticated':
      return 'יש להתחבר לחשבון לפני הרכישה.';
    default:
      return 'לא הצלחנו לפתוח את דף התשלום. לא בוצע חיוב. נסו שוב.';
  }
}

const priceFormatters = new Map<string, Intl.NumberFormat>();

function getPriceFormatter(
  locale: string,
  currency: string,
  minFractionDigits: number
): Intl.NumberFormat {
  const key = `${locale}|${currency}|${minFractionDigits}`;
  let formatter = priceFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: minFractionDigits,
    });
    priceFormatters.set(key, formatter);
  }
  return formatter;
}

/** Format a catalogue price for display, including the VAT disclosure. */
export function formatPrice(price: BillingPrice, locale = 'he-IL'): string {
  const amount = price.unitAmount / 100;
  const formatted = getPriceFormatter(locale, price.currency, amount % 1 === 0 ? 0 : 2).format(
    amount
  );
  const period = price.billingInterval === 'year' ? 'לשנה' : 'לחודש';
  const tax = price.taxInclusive ? 'כולל מע״מ' : 'לא כולל מע״מ';
  return `${formatted} ${period} · ${tax}`;
}
