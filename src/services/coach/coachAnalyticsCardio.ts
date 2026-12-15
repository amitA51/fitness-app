// ============================================================================
// COACH PLATFORM — per-client cardio analytics (pure)
// ============================================================================
// A run is stored as an ordinary session with zero lifting volume. Volume
// sums stay lifting-only (a 0 adds nothing to a sum); the cardio side of the
// same period is reported here as distance + time instead.

import type { WorkoutSession } from '../../types';
import { type DatedEffort, datedEfforts, totalsByDiscipline } from '../../utils/cardio';
import { type CardioPeriodTotal, DAY_MS } from './coachAnalyticsTypes';

/**
 * Sum the completed cardio efforts that pass `include`, one row per discipline
 * that has any, the disciplines a coach asks about most first. Pure.
 */
export function summarizeCardio(
  sessions: readonly WorkoutSession[],
  include: (effort: DatedEffort) => boolean
): CardioPeriodTotal[] {
  return totalsByDiscipline(datedEfforts(sessions).filter((e) => include(e)));
}

/** Cardio of the trailing `weeks` × 7 days — the same window as `volumeByWeek`. */
export function cardioLastWeeks(
  sessions: readonly WorkoutSession[],
  weeks = 4,
  now: number = Date.now()
): CardioPeriodTotal[] {
  return summarizeCardio(sessions, (e) => e.at <= now && now - e.at < weeks * 7 * DAY_MS);
}
