// ============================================================================
// insightPicker — pure priority picker for the dashboard insight card.
// ============================================================================

import type { MuscleGroupLastTrained, ProgressDelta } from '../../services/analyticsService';

/** Minimum week-over-week volume gain (%) worth celebrating. */
export const MIN_PROGRESSION_PCT = 10;
/** A muscle counts as neglected from this many days since last trained… */
export const NEGLECT_MIN_DAYS = 7;
/** …and stops being a useful nudge past this (stale guilt, not insight). */
export const NEGLECT_MAX_DAYS = 30;

export type DashboardInsight =
  | { kind: 'progression'; exerciseName: string; changePct: number }
  | { kind: 'neglected'; muscle: string; daysSince: number };

export interface InsightPickerInput {
  /** Week-over-week per-exercise volume deltas (aggregated locally). */
  weekOverWeekDeltas: readonly ProgressDelta[];
  muscleGroups: readonly MuscleGroupLastTrained[];
}

export function pickDashboardInsight(input: InsightPickerInput): DashboardInsight | null {
  // 1. Best positive progression — needs volume in BOTH weeks (a real trend,
  //    not a first appearance) and a meaningful gain.
  let bestDelta: ProgressDelta | null = null;
  for (const d of input.weekOverWeekDeltas) {
    if (d.previousVolume > 0 && d.currentVolume > 0 && d.change >= MIN_PROGRESSION_PCT) {
      if (!bestDelta || d.change > bestDelta.change) bestDelta = d;
    }
  }
  if (bestDelta) {
    return {
      kind: 'progression',
      exerciseName: bestDelta.exerciseName,
      changePct: bestDelta.change,
    };
  }

  // 2. Most-neglected muscle (any group) within the useful window.
  let neglected: MuscleGroupLastTrained | null = null;
  for (const m of input.muscleGroups) {
    if (m.daysSince >= NEGLECT_MIN_DAYS && m.daysSince <= NEGLECT_MAX_DAYS) {
      if (!neglected || m.daysSince > neglected.daysSince) neglected = m;
    }
  }
  if (neglected) {
    return { kind: 'neglected', muscle: neglected.muscle, daysSince: neglected.daysSince };
  }

  // Nothing real qualifies — the caller renders nothing.
  return null;
}
