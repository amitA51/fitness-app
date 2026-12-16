import type { WorkoutSet } from '../../../../types';
import {
  DEFAULT_BAR_WEIGHT_KG,
  calculateBarbellPlateLoad,
  formatPlateLoad,
  isBarbellExercise,
} from '../../../../utils/plateCalculator';

export const EMPTY_SETS: WorkoutSet[] = [];

export interface PlateLoadPreview {
  formatted: string;
  platesPerSide: number[];
}

export function buildPreviousAriaLabel(weight: number, reps: number): string {
  if (weight > 0 && reps > 0) {
    return `מילוי הסט מהפעם הקודמת: ${weight} ק״ג כפול ${reps} חזרות`;
  }
  if (weight > 0) {
    return `מילוי הסט מהפעם הקודמת: ${weight} ק״ג`;
  }
  return `מילוי הסט מהפעם הקודמת: ${reps} חזרות`;
}

export function buildCompletedRowAriaLabel(setNum: number, weight: number, reps: number): string {
  if (weight > 0 && reps > 0) {
    return `עריכת סט ${setNum}: ${weight} ק״ג כפול ${reps} חזרות`;
  }
  if (weight > 0) {
    return `עריכת סט ${setNum}: ${weight} ק״ג`;
  }
  if (reps > 0) {
    return `עריכת סט ${setNum}: ${reps} חזרות`;
  }
  return `עריכת סט ${setNum}`;
}

export function formatPreviousCompactValue(prevWeight: number, prevReps: number): string {
  if (prevWeight > 0 && prevReps > 0) {
    return `${prevWeight} × ${prevReps}`;
  }
  if (prevWeight > 0) {
    return `${prevWeight} ק״ג`;
  }
  return `${prevReps}`;
}

export function computeSetVolume(set: WorkoutSet): number {
  const weight = set.weight ?? 0;
  const reps = set.reps ?? 0;
  return weight > 0 && reps > 0 ? Math.round(weight * reps) : 0;
}

export function computeBarbellPlateLoad(params: {
  showLoadCard: boolean;
  hasPlateCalcHandler: boolean;
  weight: number | undefined;
  exerciseName: string | undefined;
  resolvedEquipment: string | undefined;
}): PlateLoadPreview | null {
  if (!params.showLoadCard || !params.hasPlateCalcHandler) return null;
  const effectiveWeight = (params.weight || 0) > DEFAULT_BAR_WEIGHT_KG ? (params.weight ?? 0) : 0;
  if (!effectiveWeight || effectiveWeight <= DEFAULT_BAR_WEIGHT_KG) return null;
  if (!isBarbellExercise({ name: params.exerciseName, equipment: params.resolvedEquipment })) {
    return null;
  }
  const load = calculateBarbellPlateLoad(effectiveWeight);
  const formatted = formatPlateLoad(load);
  if (!load || !formatted) return null;
  return { formatted, platesPerSide: load.platesPerSide };
}
