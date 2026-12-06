// usePreviousSetData — single source for "ghost" / previous-set derivation on
// the active-workout surface.
//
// Wraps {@link usePreviousData} (which fetches + caches the most recent session
// for an exercise) and folds in the per-set ghost logic that previously lived
// inline in ExerciseDisplay: pick the previous set at the current index, then
// decide whether the weight/reps fields should show their ghost (placeholder)
// value. SetInputCard still owns how it *renders* a ghost value it's handed;
// this hook owns the data decision of what that value is and whether to show it.

import type { WorkoutSet } from '../../../types';
import { usePreviousData } from './usePreviousData';

export interface PreviousSetData {
  /** The matching working set from the previous session (ignoring prepended warmups), if any. */
  previousSet: WorkoutSet | undefined;
  /** All working sets from the previous session for this exercise (for desktop multi-set tables). */
  previousSets: WorkoutSet[] | undefined;
  /** Show the ghost weight: ghosts enabled, not a warmup, no current weight, previous exists. */
  showGhostWeight: boolean;
  /** Show the ghost reps: ghosts enabled, not a warmup, no current reps, previous exists. */
  showGhostReps: boolean;
  /** Whether the previous data is still loading (no cached value yet). */
  isLoading: boolean;
  /** 0-based working-set index (excluding warmups), or -1 when the active set is a warmup. */
  workingSetIndex: number;
}

/**
 * Compute the 0-based working-set index at `displaySetIndex`, ignoring any
 * prepended warm-up sets so working set #1 always aligns with previousSets[0].
 */
export function getWorkingSetIndex(
  sets: readonly Pick<WorkoutSet, 'isWarmup'>[] | undefined,
  displaySetIndex: number
): number {
  if (!sets || sets.length === 0) return Math.max(0, displaySetIndex);
  let workingIndex = 0;
  const limit = Math.min(Math.max(0, displaySetIndex), sets.length);
  for (let i = 0; i < limit; i++) {
    if (!sets[i]?.isWarmup) workingIndex++;
  }
  return workingIndex;
}

/**
 * Derive previous-set ghost data for the active set.
 *
 * @param exerciseName  Current exercise name (cache key for previous data).
 * @param displaySetIndex  Raw index of the set currently being logged.
 * @param currentSet  The live set, used to suppress ghosts on warmups or once filled.
 * @param showGhostValues  User setting — master switch for ghost display.
 * @param sets  Optional full set list for the exercise, used to ignore prepended warmups.
 */
export function usePreviousSetData(
  exerciseName: string | undefined,
  displaySetIndex: number,
  currentSet: Pick<WorkoutSet, 'weight' | 'reps'> & Partial<Pick<WorkoutSet, 'isWarmup'>>,
  showGhostValues: boolean,
  sets?: readonly Pick<WorkoutSet, 'isWarmup'>[]
): PreviousSetData {
  const { previousSets, isLoading } = usePreviousData(exerciseName);
  const isWarmup = Boolean(currentSet.isWarmup ?? sets?.[displaySetIndex]?.isWarmup);
  const workingSetIndex = isWarmup ? -1 : getWorkingSetIndex(sets, displaySetIndex);
  const previousSet =
    !isWarmup && workingSetIndex >= 0 ? previousSets?.[workingSetIndex] : undefined;

  const showGhostWeight =
    !isWarmup && showGhostValues && !currentSet.weight && !!previousSet?.weight;
  const showGhostReps = !isWarmup && showGhostValues && !currentSet.reps && !!previousSet?.reps;

  return {
    previousSet,
    previousSets: previousSets ?? undefined,
    showGhostWeight,
    showGhostReps,
    isLoading,
    workingSetIndex,
  };
}

export default usePreviousSetData;
