// Progressive Overload "Beat Last Time" single-step target calculator.
// Given previous session sets for an exercise, computes the cleanest next-step
// overload goal: micro-load (+2.5 kg barbell / +2 kg dumbbell, same reps) once
// all working sets hit the top of the rep range (or >=8 reps) with clean weight;
// otherwise +1 rep at the same weight.

import type { WorkoutSet } from '../../../types';
import { formatWeightNumber } from '../overlays/plateCalculatorLogic';
import { resolveWarmupEquipment } from './warmupGenerator';

export type OverloadStrategy = 'weight' | 'reps';

export interface OverloadTargetInput {
  previousSets: readonly WorkoutSet[] | null | undefined;
  equipment?: string | null | undefined;
  exerciseName?: string | null | undefined;
  repRange?: string | null | undefined;
}

export interface OverloadTarget {
  strategy: OverloadStrategy;
  /** Recommended load in kg, or null for unweighted bodyweight movements. */
  targetWeight: number | null;
  /** Recommended reps per working set. */
  targetReps: number;
  /** Weight micro-load delta in kg (0 for rep progression). */
  weightDelta: number;
  /** Rep delta (+1 for rep progression, 0 for micro-load). */
  repsDelta: number;
  previousWeight: number | null;
  previousReps: number;
  /** Full Hebrew display string, e.g. "יעד היום: 102.5 ק״ג × 8". */
  label: string;
  /** Accessible Hebrew description for the 1-tap apply pill. */
  ariaLabel: string;
}

const DEFAULT_REP_TOP = 8;

const roundKg = (value: number): number => Math.round(value * 100) / 100;

/** Parse the upper bound of a rep range string like "8-12", "6–8", or "10". */
export function parseOverloadRepTop(repRange?: string | null): number | null {
  if (!repRange) return null;
  const nums = (repRange.match(/\d+/g) ?? [])
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 100);
  return nums.length > 0 ? Math.max(...nums) : null;
}

/**
 * Compute the smartest single-step "Beat Last Time" progressive overload goal
 * from the previous session's working sets.
 */
export function computeOverloadTarget(input: OverloadTargetInput): OverloadTarget | null {
  const raw = input.previousSets;
  if (!raw || raw.length === 0) return null;

  const workingSets = raw.filter(
    (s) =>
      s &&
      !s.isWarmup &&
      !s.skipped &&
      typeof s.reps === 'number' &&
      Number.isFinite(s.reps) &&
      s.reps > 0
  );

  if (workingSets.length === 0) return null;

  const repTop = parseOverloadRepTop(input.repRange) ?? DEFAULT_REP_TOP;
  const hasCleanWeight = workingSets.every(
    (s) => typeof s.weight === 'number' && Number.isFinite(s.weight) && s.weight > 0
  );

  // Unweighted / bodyweight movement -> +1 rep progression
  if (!hasCleanWeight) {
    const bestReps = Math.max(...workingSets.map((s) => Math.round(s.reps)));
    const targetReps = bestReps + 1;
    const label = `יעד היום: ${targetReps} חזרות`;
    return {
      strategy: 'reps',
      targetWeight: null,
      targetReps,
      weightDelta: 0,
      repsDelta: 1,
      previousWeight: null,
      previousReps: bestReps,
      label,
      ariaLabel: `${label} — לחיצה מחילה את היעד על הסט הנוכחי`,
    };
  }

  const topWeight = roundKg(Math.max(...workingSets.map((s) => s.weight)));
  const equipmentKind = resolveWarmupEquipment(input.equipment, input.exerciseName, topWeight);
  const allHitTopReps = workingSets.every((s) => s.reps >= repTop);

  if (allHitTopReps) {
    const increment = equipmentKind === 'dumbbell' ? 2 : 2.5;
    const baseReps = Math.min(...workingSets.map((s) => Math.round(s.reps)));
    const targetWeight = roundKg(topWeight + increment);
    const weightStr = formatWeightNumber(targetWeight);
    const label = `יעד היום: ${weightStr} ק״ג × ${baseReps}`;

    return {
      strategy: 'weight',
      targetWeight,
      targetReps: baseReps,
      weightDelta: increment,
      repsDelta: 0,
      previousWeight: topWeight,
      previousReps: baseReps,
      label,
      ariaLabel: `${label} — עלייה מדורגת במשקל. לחיצה מחילה לסט הנוכחי`,
    };
  }

  const setsAtTopWeight = workingSets.filter((s) => Math.abs(s.weight - topWeight) < 0.001);
  const bestRepsAtWeight = Math.max(
    ...(setsAtTopWeight.length > 0 ? setsAtTopWeight : workingSets).map((s) => Math.round(s.reps))
  );
  const targetReps = bestRepsAtWeight + 1;
  const weightStr = formatWeightNumber(topWeight);
  const label = `יעד היום: ${weightStr} ק״ג × ${targetReps}`;

  return {
    strategy: 'reps',
    targetWeight: topWeight,
    targetReps,
    weightDelta: 0,
    repsDelta: 1,
    previousWeight: topWeight,
    previousReps: bestRepsAtWeight,
    label,
    ariaLabel: `${label} — חזרה נוספת באותו משקל. לחיצה מחילה לסט הנוכחי`,
  };
}
