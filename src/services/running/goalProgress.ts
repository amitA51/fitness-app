// ============================================================================
// Where the runner stands against their goal.
// ============================================================================
// Three honest measures, each from data the app already has:
//   - finish time: today's equivalent (Riegel from the best recent run) against
//     the target, when there is one;
//   - the long run: the longest of the last 28 days against what the distance
//     needs before race day;
//   - weekly volume: the recent average against the usual range for the distance.

import {
  GOAL_SCALE_NUMBERS,
  type GoalPhase,
  type RunningGoal,
  daysUntil,
  goalPhase,
  goalScale,
  longRunTargetKm,
} from './goals';
import type { PaceReference } from './paceBands';
import type { RunningLoad } from './trainingLoad';

/** Riegel is trusted up to the half; past it a 5K says little about a marathon. */
const PREDICT_MAX_KM = 21.1;

export type FinishVerdict = 'on_track' | 'close' | 'stretch';

export interface GoalProgress {
  goal: RunningGoal;
  phase: GoalPhase;
  daysLeft: number | null;
  /** Today's equivalent finish time, seconds; null when it cannot be estimated. */
  predictedSec: number | null;
  /** Against the target time; null without a target or a prediction. */
  verdict: FinishVerdict | null;
  longRun: { targetKm: number; longestKm: number | null; share: number };
  weekly: {
    lowKm: number;
    highKm: number;
    recentAvgKm: number | null;
    /** Active-week-adjusted prior weekly km average (never diluted by pre-history zero weeks). */
    activePriorAvgKm: number | null;
  };
}

/** Within this much of the target counts as "close". */
const CLOSE = 0.05;

export function goalProgress(
  goal: RunningGoal,
  reference: PaceReference | null,
  load: RunningLoad,
  now: Date = new Date()
): GoalProgress {
  const predictedSec =
    reference && goal.distanceKm > 0 && goal.distanceKm <= PREDICT_MAX_KM
      ? reference.fiveKSec * (goal.distanceKm / 5) ** 1.06
      : null;

  let verdict: FinishVerdict | null = null;
  if (predictedSec && goal.targetSec && goal.targetSec > 0) {
    const over = predictedSec / goal.targetSec - 1;
    verdict = over <= 0 ? 'on_track' : over <= CLOSE ? 'close' : 'stretch';
  }

  const targetKm = longRunTargetKm(goal.distanceKm);
  const longest = load.longestLast28Km;
  const [lowKm, highKm] = GOAL_SCALE_NUMBERS[goalScale(goal.distanceKm)].weeklyKm;

  let recentTotal = 0;
  let activeRecentWeeks = 0;
  const priorEnd = Math.max(0, load.weeklyKm.length - 1);
  for (let i = 0; i < priorEnd; i++) {
    const km = load.weeklyKm[i] ?? 0;
    recentTotal += km;
    if (km > 0) activeRecentWeeks += 1;
  }

  const computedRecentAvg = recentTotal > 0 ? recentTotal / Math.max(1, activeRecentWeeks) : null;
  const activePriorAvgKm = load.activePriorAvgKm ?? computedRecentAvg;

  return {
    goal,
    phase: goalPhase(goal, now),
    daysLeft: goal.raceDate ? daysUntil(goal.raceDate, now) : null,
    predictedSec,
    verdict,
    longRun: {
      targetKm,
      longestKm: longest,
      share: longest && targetKm > 0 ? Math.min(1, longest / targetKm) : 0,
    },
    weekly: {
      lowKm,
      highKm,
      recentAvgKm: computedRecentAvg,
      activePriorAvgKm,
    },
  };
}
