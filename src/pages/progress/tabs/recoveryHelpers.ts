import type { RecoveryLog } from '../../../services/bodyStatsService';

/** Newest recovery log first: by calendar date, then by most recent write timestamp. */
export function compareRecoveryNewestFirst(a: RecoveryLog, b: RecoveryLog): number {
  return (
    b.date.slice(0, 10).localeCompare(a.date.slice(0, 10)) ||
    (b.updatedAt ?? b.createdAt ?? '').localeCompare(a.updatedAt ?? a.createdAt ?? '')
  );
}

/** Pick the single newest log regardless of input sort order (`history` arrives ascending). */
export function pickLatestRecoveryLog(history: readonly RecoveryLog[]): RecoveryLog | null {
  if (history.length === 0) return null;
  let newest = history[0]!;
  for (let i = 1; i < history.length; i++) {
    const candidate = history[i]!;
    if (compareRecoveryNewestFirst(candidate, newest) < 0) {
      newest = candidate;
    }
  }
  return newest;
}

/**
 * Unified Hebrew recovery band label aligned strictly with the RecoveryTab
 * takeaway thresholds (`>= 70` ready for intense training, `>= 45` moderate,
 * `< 45` rest) so a score of 75 never reads "בינונית".
 */
export function recoveryGaugeLabel(score: number): string {
  if (score >= 85) return 'מוכנות מצוינת';
  if (score >= 70) return 'מוכנות גבוהה';
  if (score >= 45) return 'מוכנות בינונית';
  return 'נדרשת מנוחה';
}
