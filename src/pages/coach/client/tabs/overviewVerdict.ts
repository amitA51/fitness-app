// ============================================================================
// CLIENT 360 — pure overview verdict & activity label helpers
// ============================================================================

import type { ClientAnalytics } from '../../../../services/coach/coachAnalytics';
import type { BodyWeightEntry } from '../../../../types';
import type { CoachClient } from '../../../../types/coach';
import { HE_NOUNS, pluralizeHe } from '../../../../utils/pluralizeHe';

/** Delta (kg) a weight move must reach to be called out (avoids scale wobble noise). */
const WEIGHT_TREND_MIN_DELTA = 1;

export type VerdictAction = 'message' | 'none';

export interface ClientVerdict {
  /** One-line Hebrew summary of the client's current state. */
  sentence: string;
  /** The single most relevant action to surface beside the sentence. */
  action: VerdictAction;
  /** Tone token for the leading severity dot. */
  tone: string;
}

/** Newest-minus-oldest weight delta (kg, 1 dp) across loaded entries, or null. */
function weightDelta(weights: readonly BodyWeightEntry[]): number | null {
  let newest: number | null = null;
  let oldest: number | null = null;
  let count = 0;
  for (const entry of weights) {
    if (!Number.isFinite(entry.weight)) continue;
    if (newest === null) newest = entry.weight;
    oldest = entry.weight;
    count += 1;
  }
  if (count < 2 || newest === null || oldest === null) return null;
  return Math.round((newest - oldest) * 10) / 10;
}

/**
 * Build the overview verdict from analytics + the latest weight trend. Priority:
 * paused link (the coach chose to stop tracking) → inactivity (gravest) → no
 * sessions this week → positive momentum → steady.
 */
export function computeVerdict(
  analytics: ClientAnalytics | null,
  weights: readonly BodyWeightEntry[],
  linkStatus?: CoachClient['status']
): ClientVerdict {
  if (linkStatus === 'paused') {
    return {
      sentence: 'מושהה — אין צורך במעקב עד שתחזירו לפעיל',
      action: 'none',
      tone: 'var(--fs-muted)',
    };
  }
  if (!analytics) {
    return { sentence: 'אין עדיין נתוני פעילות', action: 'none', tone: 'var(--fs-muted)' };
  }
  const days = analytics.daysSinceActivity;
  if (analytics.level === 'new') {
    return {
      sentence: 'עדיין לא נרשם אימון — שלחו ברכת פתיחה',
      action: 'message',
      tone: 'var(--fs-muted)',
    };
  }
  if (analytics.level === 'inactive' && days != null) {
    return {
      sentence: `${days} ימים בלי אימון — שווה לבדוק מה קורה`,
      action: 'message',
      tone: 'var(--fs-warn)',
    };
  }
  if (analytics.level === 'at_risk') {
    return {
      sentence: 'ללא אימון השבוע — שלחו תזכורת',
      action: 'message',
      tone: 'var(--fs-warn)',
    };
  }
  const trend = weightDelta(weights);
  if (trend != null && Math.abs(trend) >= WEIGHT_TREND_MIN_DELTA) {
    const dir = trend < 0 ? 'ירד' : 'עלה';
    return {
      sentence: `${pluralizeHe(analytics.sessionsLast7, HE_NOUNS.workout)} השבוע · המשקל ${dir} ${Math.abs(trend)} ק״ג`,
      action: 'none',
      tone: 'var(--fs-accent)',
    };
  }
  return {
    sentence: `על המסלול · ${pluralizeHe(analytics.sessionsLast7, HE_NOUNS.workout)} השבוע`,
    action: 'none',
    tone: 'var(--fs-accent)',
  };
}

/** "When did they last train", in natural Hebrew: never "לפני 1 ימים". */
export function lastActivityLabel(daysSinceActivity: number | null | undefined): string {
  if (daysSinceActivity == null) return '—';
  if (daysSinceActivity <= 0) return 'היום';
  if (daysSinceActivity === 1) return 'אתמול';
  if (daysSinceActivity === 2) return 'לפני יומיים';
  return `לפני ${daysSinceActivity} ימים`;
}
