// useExercisePowerTools — state & derivations for Smart Warm-Up Generator,
// RPE/RIR Target Load Calculator, and "Beat Last Time" progressive overload pill.

import { useCallback, useMemo, useReducer } from 'react';
import { useMountWhileOpen } from '../../../../hooks/useMountWhileOpen';
import type { CardioActivity, Exercise, WorkoutSet } from '../../../../types';
import { type OverloadTarget, computeOverloadTarget } from '../../core/overloadTarget';
import { deriveSeedE1RM, rpeToRir } from '../../core/rpeCalculator';
import type { WarmupSetPayload } from '../../overlays/WarmupSetsSheet';

interface PowerToolsUiState {
  showWarmupSheet: boolean;
  showRpeLoadSheet: boolean;
}

type PowerToolsUiAction =
  | { type: 'OPEN_WARMUP' }
  | { type: 'CLOSE_WARMUP' }
  | { type: 'OPEN_RPE_LOAD' }
  | { type: 'CLOSE_RPE_LOAD' };

function powerToolsUiReducer(
  state: PowerToolsUiState,
  action: PowerToolsUiAction
): PowerToolsUiState {
  switch (action.type) {
    case 'OPEN_WARMUP':
      return state.showWarmupSheet ? state : { ...state, showWarmupSheet: true };
    case 'CLOSE_WARMUP':
      return !state.showWarmupSheet ? state : { ...state, showWarmupSheet: false };
    case 'OPEN_RPE_LOAD':
      return state.showRpeLoadSheet ? state : { ...state, showRpeLoadSheet: true };
    case 'CLOSE_RPE_LOAD':
      return !state.showRpeLoadSheet ? state : { ...state, showRpeLoadSheet: false };
  }
}

export interface OverloadGoalBanner {
  target: OverloadTarget;
  applied: boolean;
  onApply: () => void;
}

export interface UseExercisePowerToolsParams {
  exercise: Exercise;
  currentSet: WorkoutSet;
  previousSets?: readonly WorkoutSet[] | undefined;
  resolvedEquipment?: string | undefined;
  effectiveWorkingWeight: number;
  hasWarmups: boolean;
  isExerciseComplete: boolean;
  activeIsWarmup: boolean;
  cardioActivity: CardioActivity | null;
  timedHold: boolean;
  showCoachWeightMark: boolean;
  /** Suppresses upward overload chip when a low-readiness load-reduction banner is active. */
  suppressOverloadGoal?: boolean | undefined;
  onUpdateSet: (field: 'weight' | 'reps', value: number) => void;
  onPrependWarmupSets?: ((sets: ReadonlyArray<WarmupSetPayload>) => void) | undefined;
  onAddWarmupRamp?: ((workingWeight: number) => void) | undefined;
  onLightHaptic: () => void;
}

export function useExercisePowerTools({
  exercise,
  currentSet,
  previousSets,
  resolvedEquipment,
  effectiveWorkingWeight,
  hasWarmups,
  isExerciseComplete,
  activeIsWarmup,
  cardioActivity,
  timedHold,
  showCoachWeightMark,
  suppressOverloadGoal = false,
  onUpdateSet,
  onPrependWarmupSets,
  onAddWarmupRamp,
  onLightHaptic,
}: UseExercisePowerToolsParams) {
  const [ui, dispatchUi] = useReducer(powerToolsUiReducer, {
    showWarmupSheet: false,
    showRpeLoadSheet: false,
  });

  const warmupSheetMounted = useMountWhileOpen(ui.showWarmupSheet);
  const rpeLoadSheetMounted = useMountWhileOpen(ui.showRpeLoadSheet);

  const openWarmupSheet = useCallback(() => {
    onLightHaptic();
    dispatchUi({ type: 'OPEN_WARMUP' });
  }, [onLightHaptic]);

  const closeWarmupSheet = useCallback(() => {
    dispatchUi({ type: 'CLOSE_WARMUP' });
  }, []);

  const openRpeLoadSheet = useCallback(() => {
    onLightHaptic();
    dispatchUi({ type: 'OPEN_RPE_LOAD' });
  }, [onLightHaptic]);

  const closeRpeLoadSheet = useCallback(() => {
    dispatchUi({ type: 'CLOSE_RPE_LOAD' });
  }, []);

  const canUseWarmupGenerator =
    !isExerciseComplete &&
    !cardioActivity &&
    !timedHold &&
    Boolean(onPrependWarmupSets || onAddWarmupRamp);

  const canUseRpeLoadCalc = !cardioActivity && !timedHold;

  const rpeSeed = useMemo(
    () => deriveSeedE1RM(exercise.sets, previousSets),
    [exercise.sets, previousSets]
  );

  const initialTargetRir = useMemo(() => {
    const rpeTarget = exercise.programExtras?.rpeTarget;
    if (typeof rpeTarget === 'number' && Number.isFinite(rpeTarget)) {
      return Math.round(rpeToRir(rpeTarget));
    }
    return 2;
  }, [exercise.programExtras?.rpeTarget]);

  const initialTargetReps = useMemo(() => {
    if ((currentSet.reps ?? 0) >= 1 && (currentSet.reps ?? 0) <= 12) {
      return Math.round(currentSet.reps);
    }
    const prevReps = previousSets?.[0]?.reps;
    if (typeof prevReps === 'number' && prevReps >= 1 && prevReps <= 12) {
      return Math.round(prevReps);
    }
    return 5;
  }, [currentSet.reps, previousSets]);

  const handleApplyWarmupSets = useCallback(
    (sets: ReadonlyArray<WarmupSetPayload>) => {
      if (onPrependWarmupSets) {
        onPrependWarmupSets(sets);
      } else if (onAddWarmupRamp && effectiveWorkingWeight > 0) {
        onAddWarmupRamp(effectiveWorkingWeight);
      }
    },
    [onPrependWarmupSets, onAddWarmupRamp, effectiveWorkingWeight]
  );

  const handleApplyRpeWeight = useCallback(
    (weightKg: number) => {
      onUpdateSet('weight', weightKg);
    },
    [onUpdateSet]
  );

  const rawOverloadTarget = useMemo(() => {
    if (
      isExerciseComplete ||
      activeIsWarmup ||
      cardioActivity ||
      timedHold ||
      showCoachWeightMark ||
      suppressOverloadGoal
    ) {
      return null;
    }
    return computeOverloadTarget({
      previousSets,
      equipment: resolvedEquipment,
      exerciseName: exercise.name,
      repRange: exercise.programExtras?.repRange,
    });
  }, [
    isExerciseComplete,
    activeIsWarmup,
    cardioActivity,
    timedHold,
    showCoachWeightMark,
    suppressOverloadGoal,
    previousSets,
    resolvedEquipment,
    exercise.name,
    exercise.programExtras?.repRange,
  ]);

  const overloadApplied = useMemo(() => {
    if (!rawOverloadTarget) return false;
    const weightMatches =
      rawOverloadTarget.targetWeight === null ||
      Math.abs((currentSet.weight ?? 0) - rawOverloadTarget.targetWeight) < 0.001;
    const repsMatch = (currentSet.reps ?? 0) === rawOverloadTarget.targetReps;
    return weightMatches && repsMatch;
  }, [rawOverloadTarget, currentSet.weight, currentSet.reps]);

  const handleApplyOverloadTarget = useCallback(() => {
    if (!rawOverloadTarget) return;
    onLightHaptic();
    if (rawOverloadTarget.targetWeight !== null) {
      onUpdateSet('weight', rawOverloadTarget.targetWeight);
    }
    onUpdateSet('reps', rawOverloadTarget.targetReps);
  }, [rawOverloadTarget, onLightHaptic, onUpdateSet]);

  const overloadGoal = useMemo<OverloadGoalBanner | undefined>(() => {
    if (!rawOverloadTarget) return undefined;
    return {
      target: rawOverloadTarget,
      applied: overloadApplied,
      onApply: handleApplyOverloadTarget,
    };
  }, [rawOverloadTarget, overloadApplied, handleApplyOverloadTarget]);

  const warmupSheet = useMemo(
    () => ({
      isOpen: ui.showWarmupSheet,
      mounted: warmupSheetMounted,
      initialWorkingWeight: effectiveWorkingWeight,
      equipment: resolvedEquipment,
      targetReps: initialTargetReps,
      hasExistingWarmups: hasWarmups,
      onClose: closeWarmupSheet,
      onApplyWarmupSets: handleApplyWarmupSets,
    }),
    [
      ui.showWarmupSheet,
      warmupSheetMounted,
      effectiveWorkingWeight,
      resolvedEquipment,
      initialTargetReps,
      hasWarmups,
      closeWarmupSheet,
      handleApplyWarmupSets,
    ]
  );

  const rpeLoadSheet = useMemo(
    () => ({
      isOpen: ui.showRpeLoadSheet,
      mounted: rpeLoadSheetMounted,
      seed: rpeSeed,
      equipment: resolvedEquipment,
      initialTargetReps,
      initialTargetRir,
      onClose: closeRpeLoadSheet,
      onApplyWeight: !isExerciseComplete ? handleApplyRpeWeight : undefined,
    }),
    [
      ui.showRpeLoadSheet,
      rpeLoadSheetMounted,
      rpeSeed,
      resolvedEquipment,
      initialTargetReps,
      initialTargetRir,
      closeRpeLoadSheet,
      isExerciseComplete,
      handleApplyRpeWeight,
    ]
  );

  return {
    canUseWarmupGenerator,
    canUseRpeLoadCalc,
    openWarmupSheet,
    openRpeLoadSheet,
    overloadGoal,
    warmupSheet,
    rpeLoadSheet,
  };
}
