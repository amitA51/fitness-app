// Equipment-aware warm-up ramp generator for active workouts.
//
// Barbell lifts respect the physical bar-weight floor (default 20 kg) so warm-up
// sets never ask for an impossible load lighter than the bar. Non-barbell
// implements (dumbbells, machines, cables, kettlebells) snap every warm-up step
// onto the implement's loading grid from progressionService.getLoadingProfile.

import { getLoadingProfile, snapToGrid } from '../services/progressionService';
import { DEFAULT_BAR_WEIGHT_KG, isBarbellExercise } from './plateCalculator';

export interface WarmupRampInput {
  /** Target top working weight (kg). */
  workingWeight: number;
  /** Catalogue equipment key (e.g. 'barbell', 'dumbbell', 'machine', 'cable'). */
  equipment?: string | null;
  /** Exercise display name — used as barbell detection fallback when equipment is absent. */
  exerciseName?: string | null;
  /** Barbell weight in kg (defaults to 20 kg Olympic bar). */
  barWeight?: number;
  /** Optional explicit reps override applied to every generated step. */
  repsOverride?: number;
}

export interface WarmupStep {
  weight: number;
  reps: number;
  /** Rounded percentage of workingWeight represented by this step. */
  percent: number;
}

interface RawRampStage {
  ratio: number | 'bar';
  reps: number;
}

const BARBELL_STAGE_BAR: RawRampStage = { ratio: 'bar', reps: 10 };
const BARBELL_STAGE_50: RawRampStage = { ratio: 0.5, reps: 6 };
const BARBELL_STAGE_70: RawRampStage = { ratio: 0.7, reps: 4 };
const BARBELL_STAGE_85: RawRampStage = { ratio: 0.85, reps: 2 };

const NON_BARBELL_STAGES: readonly RawRampStage[] = [
  { ratio: 0.5, reps: 8 },
  { ratio: 0.75, reps: 4 },
];

const roundKg = (value: number): number => Math.round(value * 100) / 100;

/**
 * Pick the barbell ramp template scaled by working weight:
 * - <= barWeight: none (cannot warm up below empty bar)
 * - (barWeight, 40): empty bar only (1 set)
 * - 40..60 kg: 2 sets (bar -> 70%×4)
 * - >60..100 kg: 3 sets (bar -> 50%×6 -> 70%×4)
 * - >100 kg: 4 sets (bar -> 50%×6 -> 70%×4 -> 85%×2)
 */
function selectBarbellStages(workingWeight: number, barWeight: number): readonly RawRampStage[] {
  if (workingWeight <= barWeight) return [];
  if (workingWeight < Math.max(40, barWeight * 2)) return [BARBELL_STAGE_BAR];
  if (workingWeight <= 60) return [BARBELL_STAGE_BAR, BARBELL_STAGE_70];
  if (workingWeight <= 100) return [BARBELL_STAGE_BAR, BARBELL_STAGE_50, BARBELL_STAGE_70];
  return [BARBELL_STAGE_BAR, BARBELL_STAGE_50, BARBELL_STAGE_70, BARBELL_STAGE_85];
}

/**
 * Generate a deduplicated, strictly increasing, loadable warm-up ramp strictly
 * lighter than `workingWeight`.
 */
export function generateWarmupRamp(input: WarmupRampInput): WarmupStep[] {
  const { workingWeight, equipment, exerciseName, repsOverride } = input;

  if (!Number.isFinite(workingWeight) || workingWeight <= 0) {
    return [];
  }

  const profile = getLoadingProfile(equipment, workingWeight);
  if (profile.repsOnly) {
    return [];
  }

  const grid = profile.grid > 0 ? profile.grid : 2.5;
  const barbell = isBarbellExercise({
    equipment: equipment ?? undefined,
    name: exerciseName ?? '',
  });
  const explicitReps =
    typeof repsOverride === 'number' && Number.isFinite(repsOverride) && repsOverride > 0
      ? Math.round(repsOverride)
      : null;

  if (barbell) {
    const barWeight =
      typeof input.barWeight === 'number' && Number.isFinite(input.barWeight) && input.barWeight > 0
        ? roundKg(input.barWeight)
        : DEFAULT_BAR_WEIGHT_KG;

    const stages = selectBarbellStages(workingWeight, barWeight);
    if (stages.length === 0) return [];

    const steps: WarmupStep[] = [];
    let prevWeight = 0;

    for (const stage of stages) {
      let weight: number;
      if (stage.ratio === 'bar') {
        weight = barWeight;
      } else {
        const snapped = snapToGrid(workingWeight * stage.ratio, grid, 'nearest');
        // Never allow a barbell warm-up step below the bar weight itself.
        weight = Math.max(barWeight, snapped);
        if (weight <= barWeight) continue;
      }

      if (weight >= workingWeight || weight <= prevWeight) continue;

      steps.push({
        weight,
        reps: explicitReps ?? stage.reps,
        percent: Math.round((weight / workingWeight) * 100),
      });
      prevWeight = weight;
    }

    return steps;
  }

  // Non-barbell implements (dumbbell, machine, cable, kettlebell, plate, etc.)
  const steps: WarmupStep[] = [];
  let prevWeight = 0;

  for (const stage of NON_BARBELL_STAGES) {
    if (stage.ratio === 'bar') continue;
    const weight = snapToGrid(workingWeight * stage.ratio, grid, 'nearest');
    if (weight <= 0 || weight >= workingWeight || weight <= prevWeight) continue;

    steps.push({
      weight,
      reps: explicitReps ?? stage.reps,
      percent: Math.round((weight / workingWeight) * 100),
    });
    prevWeight = weight;
  }

  return steps;
}
