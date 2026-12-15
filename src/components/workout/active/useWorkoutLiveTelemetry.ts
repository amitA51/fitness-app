// Derived live telemetry, numpad context, plate-calc seed weight, and confirm
// dialog stats — extracted from ActiveWorkoutNew for cleaner reconciliation.
import { useMemo } from 'react';
import { type PersonalRecord, normalizeExerciseName } from '../../../services/prService';
import type { PersonalExercise, WorkoutSet } from '../../../types';
import type { WorkoutDerivedValue, WorkoutState } from '../core/workoutTypes';
import { getWorkingSetIndex } from '../hooks/usePreviousSetData';
import { formatTime } from '../hooks/useWorkoutTimer';

interface UseWorkoutLiveTelemetryParams {
  state: WorkoutState;
  derived: WorkoutDerivedValue;
  showFinishConfirm: boolean;
  showGhostValues: boolean;
  currentPreviousSets: WorkoutSet[] | null;
  personalExerciseLibrary: PersonalExercise[];
  getPRForExercise: (exerciseName: string) => PersonalRecord | undefined;
}

export function useWorkoutLiveTelemetry({
  state,
  derived,
  showFinishConfirm,
  showGhostValues,
  currentPreviousSets,
  personalExerciseLibrary,
  getPRForExercise,
}: UseWorkoutLiveTelemetryParams) {
  const liveExerciseName = derived.currentExercise?.name;
  const currentOwnEquipment = derived.currentExercise?.equipment;

  const currentEquipment = useMemo(() => {
    if (currentOwnEquipment) return currentOwnEquipment;
    const key = normalizeExerciseName(liveExerciseName);
    if (!key) return undefined;
    const match = personalExerciseLibrary.find((pe) => normalizeExerciseName(pe.name) === key);
    return match?.equipment || undefined;
  }, [currentOwnEquipment, liveExerciseName, personalExerciseLibrary]);

  const nextSetHint = useMemo(() => {
    if (derived.activeSetIndex >= 0) {
      return `הסט הבא · ${String(derived.activeSetIndex + 1).padStart(2, '0')}`;
    }
    return undefined;
  }, [derived.activeSetIndex]);

  const nextSetTargets = useMemo(() => {
    if (derived.activeSetIndex < 0) return undefined;
    const nextSet = derived.currentExercise?.sets?.[derived.activeSetIndex];
    if (!nextSet) return undefined;
    return { weight: nextSet.weight ?? 0, reps: nextSet.reps ?? 0 };
  }, [derived.activeSetIndex, derived.currentExercise]);

  const prInfo = useMemo(() => {
    if (!derived.currentExercise) return '';
    const pr = getPRForExercise(derived.currentExercise.name ?? '');
    if (!pr) return '';
    return `שיא \u2066${pr.maxWeight}\u2069 ק״ג`;
  }, [derived.currentExercise, getPRForExercise]);

  const workoutStats = useMemo(() => {
    if (!showFinishConfirm) {
      return {
        completedSets: 0,
        totalVolume: 0,
        duration: '00:00',
        pendingSets: 0,
      };
    }
    const elapsed = Math.floor((Date.now() - state.startTimestamp - state.totalPausedTime) / 1000);
    let pendingSets = 0;
    for (const ex of state.exercises) {
      for (const s of ex.sets ?? []) {
        if (!s.completedAt && !s.isWarmup && ((s.weight ?? 0) > 0 || (s.reps ?? 0) > 0)) {
          pendingSets += 1;
        }
      }
    }
    return {
      completedSets: derived.completedSetsCount,
      totalVolume: derived.totalVolume,
      duration: formatTime(elapsed),
      pendingSets,
    };
  }, [
    showFinishConfirm,
    state.startTimestamp,
    state.totalPausedTime,
    state.exercises,
    derived.completedSetsCount,
    derived.totalVolume,
  ]);

  const plateCalcInitialWeight = useMemo(() => {
    const curSet = derived.currentSet;
    if (curSet && (curSet.weight ?? 0) > 0) {
      return curSet.weight;
    }
    const curEx = derived.currentExercise;
    if (
      showGhostValues &&
      curEx &&
      curSet &&
      !curSet.isWarmup &&
      currentPreviousSets &&
      currentPreviousSets.length > 0
    ) {
      const workingIdx = getWorkingSetIndex(curEx.sets ?? [], derived.activeSetIndex);
      const prevMatch =
        workingIdx >= 0
          ? (currentPreviousSets[workingIdx] ?? currentPreviousSets[currentPreviousSets.length - 1])
          : undefined;
      if (prevMatch && (prevMatch.weight ?? 0) > 0) {
        return prevMatch.weight;
      }
    }
    const sets = curEx?.sets ?? [];
    for (let i = sets.length - 1; i >= 0; i--) {
      const w = sets[i]?.weight ?? 0;
      if (w > 0) return w;
    }
    return 60;
  }, [
    derived.currentSet,
    derived.currentExercise,
    derived.activeSetIndex,
    showGhostValues,
    currentPreviousSets,
  ]);

  const lastCompletedWorkingSet = useMemo(() => {
    let best: {
      exerciseIndex: number;
      setIndex: number;
      completedAt: string;
      rpe: number | null;
    } | null = null;
    for (let exIdx = 0; exIdx < state.exercises.length; exIdx++) {
      const sets = state.exercises[exIdx]?.sets ?? [];
      for (let setIdx = 0; setIdx < sets.length; setIdx++) {
        const s = sets[setIdx];
        if (!s || !s.completedAt || s.isWarmup || s.skipped) continue;
        if (!best || s.completedAt > best.completedAt) {
          best = {
            exerciseIndex: exIdx,
            setIndex: setIdx,
            completedAt: s.completedAt,
            rpe: s.rpe ?? null,
          };
        }
      }
    }
    return best;
  }, [state.exercises]);

  const supersetNextExerciseName = useMemo(() => {
    const cur = derived.currentExercise;
    if (!cur?.id || state.supersetGroups.length === 0) return undefined;
    const inGroup = state.supersetGroups.some((g) => g.exercises.includes(cur.id));
    if (!inGroup) return undefined;
    const hasOpenSet = (cur.sets ?? []).some((s) => !s.completedAt);
    return hasOpenSet ? cur.name : undefined;
  }, [derived.currentExercise, state.supersetGroups]);

  const { completedWorkingSets, totalWorkingSets, currentExerciseVolume, totalSetsInWorkout } =
    useMemo(() => {
      let done = 0;
      let total = 0;
      let allSetsCount = 0;
      for (const ex of state.exercises) {
        const exSets = ex.sets ?? [];
        allSetsCount += exSets.length;
        for (const s of exSets) {
          if (s.isWarmup || s.skipped) continue;
          total += 1;
          if (s.completedAt) done += 1;
        }
      }
      let exVol = 0;
      for (const s of derived.currentExercise?.sets ?? []) {
        if (s.completedAt && !s.isWarmup && !s.skipped) {
          exVol += (s.weight || 0) * (s.reps || 0);
        }
      }
      return {
        completedWorkingSets: done,
        totalWorkingSets: total,
        currentExerciseVolume: exVol,
        totalSetsInWorkout: allSetsCount,
      };
    }, [state.exercises, derived.currentExercise?.sets]);

  const numpadContext = useMemo(() => {
    if (!state.numpad.isOpen || !state.numpad.target) {
      return {
        exerciseName: undefined,
        previousValue: undefined,
        lastWorkoutValue: undefined,
        currentValue: undefined,
        recentValues: undefined,
      };
    }
    const field = state.numpad.target;
    const sets = derived.currentExercise?.sets ?? [];
    const curSet = derived.currentSet;
    const currentValue = field === 'reps' ? curSet?.reps || 0 : curSet?.weight || 0;

    let previousValue: number | undefined;
    for (let i = derived.activeSetIndex - 1; i >= 0; i--) {
      const candidate = sets[i];
      if (!candidate || (!curSet?.isWarmup && candidate.isWarmup)) continue;
      const val = field === 'reps' ? candidate.reps : candidate.weight;
      if (typeof val === 'number' && val > 0) {
        previousValue = val;
        break;
      }
    }

    const workingIdx = curSet?.isWarmup ? -1 : getWorkingSetIndex(sets, derived.activeSetIndex);
    const lastPrevSet = workingIdx >= 0 ? currentPreviousSets?.[workingIdx] : undefined;
    const rawLast = lastPrevSet
      ? field === 'reps'
        ? lastPrevSet.reps
        : lastPrevSet.weight
      : undefined;
    const lastWorkoutValue = typeof rawLast === 'number' && rawLast > 0 ? rawLast : undefined;

    const recentSet = new Set<number>();
    for (const s of sets) {
      if (s.isWarmup) continue;
      const val = field === 'reps' ? s.reps : s.weight;
      if (typeof val === 'number' && val > 0) recentSet.add(val);
    }
    for (const s of currentPreviousSets ?? []) {
      if (s.isWarmup) continue;
      const val = field === 'reps' ? s.reps : s.weight;
      if (typeof val === 'number' && val > 0) recentSet.add(val);
    }

    return {
      exerciseName: derived.currentExercise?.name,
      previousValue,
      lastWorkoutValue,
      currentValue,
      recentValues: recentSet.size > 0 ? Array.from(recentSet).slice(0, 6) : undefined,
    };
  }, [
    state.numpad.isOpen,
    state.numpad.target,
    derived.currentExercise,
    derived.currentSet,
    derived.activeSetIndex,
    currentPreviousSets,
  ]);

  return {
    currentEquipment,
    nextSetHint,
    nextSetTargets,
    prInfo,
    workoutStats,
    plateCalcInitialWeight,
    lastCompletedWorkingSet,
    supersetNextExerciseName,
    completedWorkingSets,
    totalWorkingSets,
    currentExerciseVolume,
    totalSetsInWorkout,
    numpadContext,
  };
}
