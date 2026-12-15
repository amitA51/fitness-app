// ============================================================================
// AI Error Messages — maps AIError codes to user-facing Hebrew strings
// ============================================================================
// Documented in docs/AI_INTEGRATION.md. UI catch blocks call
// humanizeAIError(err) instead of parsing raw error messages.

import { AIError, type AIErrorCode } from './core';

const MESSAGES: Record<AIErrorCode, string> = {
  config_error: 'שירות ה-AI אינו מוגדר כרגע. נסו שוב מאוחר יותר.',
  auth_error: 'בעיית הרשאה בשירות ה-AI. נסו שוב מאוחר יותר.',
  unauthorized: 'יש להתחבר לחשבון כדי להשתמש בשירות ה-AI.',
  premium_required: 'שירות ה-AI זמין במנוי פעיל.',
  entitlement_unavailable: 'לא ניתן לאמת את המנוי כרגע. נסו שוב בעוד רגע.',
  rate_limit: 'יותר מדי בקשות. המתינו רגע ונסו שוב.',
  payload_too_large: 'ההודעה ארוכה מדי. קצרו מעט ונסו שוב.',
  bad_request: 'לא ניתן היה לעבד את הבקשה. בדקו את הטקסט ונסו שוב.',
  cancelled: 'הבקשה הופסקה.',
  network_error: 'אין חיבור לאינטרנט. בדקו את החיבור ונסו שוב.',
  timeout: 'הבקשה ארכה זמן רב מדי. נסו שוב.',
  provider_down: 'שירות ה-AI אינו זמין כרגע. נסו שוב בעוד רגע.',
  bad_response: 'התקבלה תשובה לא תקינה. נסו שוב.',
  unknown: 'משהו השתבש. נסו שוב.',
};

function formatRateLimitMessage(retryAfterSeconds?: number): string {
  if (
    typeof retryAfterSeconds !== 'number' ||
    !Number.isFinite(retryAfterSeconds) ||
    retryAfterSeconds <= 0
  ) {
    return MESSAGES.rate_limit;
  }
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  if (minutes === 1) {
    return 'הגעתם למגבלת הבקשות. נסו שוב בעוד דקה.';
  }
  return `הגעתם למגבלת הבקשות. נסו שוב בעוד ${minutes} דקות.`;
}

/** Convert any thrown value into a friendly, gender-neutral Hebrew message. */
export function humanizeAIError(error: unknown): string {
  if (error instanceof AIError) {
    if (error.code === 'rate_limit') {
      return formatRateLimitMessage(error.retryAfter);
    }
    return MESSAGES[error.code] ?? MESSAGES.unknown;
  }
  if (error && typeof error === 'object') {
    const name = (error as { name?: unknown }).name;
    if (name === 'AbortError') return MESSAGES.cancelled;
    if (name === 'TimeoutError') return MESSAGES.timeout;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('network') || msg.includes('fetch')) return MESSAGES.network_error;
    if (msg.includes('timeout')) return MESSAGES.timeout;
    if (msg.includes('aborted') || msg.includes('cancelled') || msg.includes('canceled')) {
      return MESSAGES.cancelled;
    }
  }
  return MESSAGES.unknown;
}
