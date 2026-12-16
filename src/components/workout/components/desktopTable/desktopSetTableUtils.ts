import type { WorkoutSet } from '../../../../types';
import { isBarbellExercise } from '../../../../utils/plateCalculator';

export const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;
export const EMPTY_SETS: WorkoutSet[] = [];

export type SetTypeBadgeKind = 'warmup' | 'dropSet' | 'failure';

export interface SetTypeBadge {
  kind: SetTypeBadgeKind;
  label: string;
  tone: string;
}

export interface DesktopSetRowMeta {
  set: WorkoutSet;
  setKey: string;
  index: number;
  displayNum: string;
  prev: WorkoutSet | undefined;
  hasPrev: boolean;
  typeBadge: SetTypeBadge | null;
}

export function getSetTypeBadge(s: WorkoutSet): SetTypeBadge | null {
  if (s.isWarmup) {
    return { kind: 'warmup', label: 'חימום', tone: 'var(--fs-warn)' };
  }
  if (s.isDropSet) {
    return { kind: 'dropSet', label: 'דרופ', tone: 'var(--fs-accent-text)' };
  }
  if (s.isFailure) {
    return { kind: 'failure', label: 'כשל', tone: 'var(--color-error)' };
  }
  return null;
}

export function buildDesktopSetRows(
  sets: readonly WorkoutSet[],
  workingPreviousSets: readonly WorkoutSet[] | undefined
): DesktopSetRowMeta[] {
  let workingNumber = 0;
  return sets.map((set, index) => {
    // Map working sets by 0-based working-set index (ignoring warmups)
    // so prepended warmups never shift or pollute ghost previous sets.
    const workingIdx = set.isWarmup ? -1 : workingNumber;
    if (!set.isWarmup) workingNumber += 1;
    const prev = workingIdx >= 0 ? workingPreviousSets?.[workingIdx] : undefined;
    const hasPrev = Boolean(prev && ((prev.weight ?? 0) > 0 || (prev.reps ?? 0) > 0));
    return {
      set,
      setKey: set.id || String(index),
      index,
      displayNum: set.isWarmup ? 'ח' : String(workingNumber),
      prev,
      hasPrev,
      typeBadge: getSetTypeBadge(set),
    };
  });
}

export function parseNumericField(rawValue: string): number {
  const parsed = rawValue === '' ? 0 : Number.parseFloat(rawValue);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function getNextTechniqueUpdates(s: WorkoutSet): {
  isWarmup: boolean;
  isDropSet: boolean;
  isFailure: boolean;
} {
  if (s.isWarmup) {
    return { isWarmup: false, isDropSet: true, isFailure: false };
  }
  if (s.isDropSet) {
    return { isWarmup: false, isDropSet: false, isFailure: true };
  }
  if (s.isFailure) {
    return { isWarmup: false, isDropSet: false, isFailure: false };
  }
  return { isWarmup: true, isDropSet: false, isFailure: false };
}

export function getMinWarmupWeight(
  exerciseName: string | undefined,
  equipment: string | undefined
): number {
  return isBarbellExercise({ name: exerciseName, equipment }) ? 40 : 20;
}

export function computeExerciseVolume(sets: readonly WorkoutSet[]): number {
  return sets.reduce(
    (sum, s) => (s.completedAt && !s.isWarmup ? sum + (s.weight || 0) * (s.reps || 0) : sum),
    0
  );
}
