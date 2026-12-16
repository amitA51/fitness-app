// Live-session callbacks, telemetry, superset picker, swipe navigation & keyboard shortcuts
// extracted from ActiveWorkoutNew so WorkoutContent and WorkoutLiveView stay lean.
import type React from 'react';
import { useCallback, useRef } from 'react';
import type { WorkoutSettings } from '../../../types';
import { triggerHaptic } from '../../../utils/haptics';
import { showToast } from '../../ui/GlobalToast';
import type { useWorkoutDerived } from '../core/WorkoutContext';
import { type IntervalResult, intervalResultEntry } from '../core/intervalTimer';
import type { SwapLibraryMeta, WorkoutAction, WorkoutState } from '../core/workoutTypes';
import type { useExerciseSuggestions } from '../hooks/useExerciseSuggestions';
import { usePersonalRecords } from '../hooks/usePersonalRecords';
import { usePreviousData } from '../hooks/usePreviousData';
import { getWorkingSetIndex } from '../hooks/usePreviousSetData';
import { useSupersetMode } from '../hooks/useSupersetMode';
import { useSwipeNavigation } from '../hooks/useSwipeNavigation';
import type { useWorkoutHandlers } from './useWorkoutHandlers';
import { useWorkoutKeyboardShortcuts } from './useWorkoutKeyboardShortcuts';
import { useWorkoutLiveTelemetry } from './useWorkoutLiveTelemetry';

const COMPLETE_SET_COOLDOWN_MS = 650;

export interface UseWorkoutLiveActionsParams {
  state: WorkoutState;
  dispatch: React.Dispatch<WorkoutAction>;
  derived: ReturnType<typeof useWorkoutDerived>;
  isDesktop: boolean;
  workoutSettings: Partial<WorkoutSettings>;
  showGhostValues: boolean;
  hasLiveSession: boolean;
  showFinishConfirm: boolean;
  handlers: ReturnType<typeof useWorkoutHandlers>;
  personalExerciseLibrary: ReturnType<typeof useExerciseSuggestions>['personalExerciseLibrary'];
}

export function useWorkoutLiveActions({
  state,
  dispatch,
  derived,
  isDesktop,
  workoutSettings,
  showGhostValues,
  hasLiveSession,
  showFinishConfirm,
  handlers,
  personalExerciseLibrary,
}: UseWorkoutLiveActionsParams) {
  const handleDismissPRCelebration = useCallback(
    () => dispatch({ type: 'HIDE_PR_CELEBRATION' }),
    [dispatch]
  );

  const superset = useSupersetMode({
    dispatch,
    defaultRestTime: workoutSettings.defaultRestTime,
  });

  const { previousSets: currentPreviousSets } = usePreviousData(derived.currentExercise?.name);
  const { getPRForExercise } = usePersonalRecords(state.exercises, state.currentExerciseIndex);

  const handleLogInterval = useCallback(
    (result: IntervalResult) => {
      dispatch({ type: 'LOG_INTERVAL_RESULT', payload: intervalResultEntry(result) });
      showToast('הטיימר נשמר באימון', { variant: 'success' });
    },
    [dispatch]
  );

  const telemetry = useWorkoutLiveTelemetry({
    state,
    derived,
    showFinishConfirm,
    showGhostValues,
    currentPreviousSets,
    personalExerciseLibrary,
    getPRForExercise,
  });

  const lastCompleteSetAtRef = useRef(0);
  const handleGuardedCompleteSet = useCallback(() => {
    const now = Date.now();
    if (now - lastCompleteSetAtRef.current < COMPLETE_SET_COOLDOWN_MS) return;
    lastCompleteSetAtRef.current = now;

    const curEx = derived.currentExercise;
    const curSet = derived.currentSet;
    if (
      showGhostValues &&
      curEx &&
      curSet &&
      !curSet.isWarmup &&
      curEx.trackingType !== 'cardio' &&
      !curEx.isTimed &&
      currentPreviousSets &&
      currentPreviousSets.length > 0
    ) {
      const workingIdx = getWorkingSetIndex(curEx.sets ?? [], derived.activeSetIndex);
      const prevMatch =
        workingIdx >= 0
          ? (currentPreviousSets[workingIdx] ?? currentPreviousSets[currentPreviousSets.length - 1])
          : undefined;
      if (prevMatch) {
        if ((curSet.weight ?? 0) === 0 && (prevMatch.weight ?? 0) > 0) {
          dispatch({ type: 'UPDATE_SET', payload: { field: 'weight', value: prevMatch.weight } });
        }
        if ((curSet.reps ?? 0) === 0 && (prevMatch.reps ?? 0) > 0) {
          dispatch({ type: 'UPDATE_SET', payload: { field: 'reps', value: prevMatch.reps } });
        }
      }
    }

    handlers.handleCompleteSet();
  }, [
    handlers.handleCompleteSet,
    showGhostValues,
    derived.currentExercise,
    derived.currentSet,
    derived.activeSetIndex,
    currentPreviousSets,
    dispatch,
  ]);

  const handleStartNextSet = useCallback(() => {
    handlers.handleSkipRest();
    handlers.handleOpenNumpad('weight');
  }, [handlers.handleSkipRest, handlers.handleOpenNumpad]);

  const handleSetRestTime = useCallback(
    (seconds: number) => dispatch({ type: 'SET_REST_TIME', payload: seconds }),
    [dispatch]
  );

  const handleStartManualRestTimer = useCallback(() => {
    const restSec =
      derived.currentExercise?.targetRestTime || workoutSettings.defaultRestTime || 90;
    dispatch({ type: 'SET_REST_TIME', payload: Math.max(15, restSec) });
  }, [dispatch, derived.currentExercise?.targetRestTime, workoutSettings.defaultRestTime]);

  const handleApplyPlateWeight = useCallback(
    (weight: number) => {
      handlers.handleUpdateSet('weight', weight);
      handlers.handleClosePlateCalc();
    },
    [handlers.handleUpdateSet, handlers.handleClosePlateCalc]
  );

  const handleOpenPlateCalcFromNumpad = useCallback(() => {
    handlers.handleCloseNumpad();
    handlers.handleOpenPlateCalc();
  }, [handlers.handleCloseNumpad, handlers.handleOpenPlateCalc]);

  const handleRateLastCompletedSet = useCallback(
    (rpe: number | null) => {
      if (!telemetry.lastCompletedWorkingSet) return;
      handlers.handleEditSetInList(
        telemetry.lastCompletedWorkingSet.exerciseIndex,
        telemetry.lastCompletedWorkingSet.setIndex,
        { rpe }
      );
    },
    [telemetry.lastCompletedWorkingSet, handlers.handleEditSetInList]
  );

  const handleSwapExercise = useCallback(
    (exerciseId: string, newName: string, libraryMeta?: SwapLibraryMeta) => {
      dispatch({ type: 'SWAP_EXERCISE', payload: { exerciseId, newName, libraryMeta } });
    },
    [dispatch]
  );

  const handleDeleteCurrentExerciseSet = useCallback(
    (setIndex: number) => handlers.handleDeleteSet(state.currentExerciseIndex, setIndex),
    [handlers.handleDeleteSet, state.currentExerciseIndex]
  );

  const handlePrependWarmupSets = useCallback(
    (steps: ReadonlyArray<{ weight: number; reps: number }>) => {
      if (steps.length === 0) return;
      triggerHaptic('success');
      dispatch({
        type: 'PREPEND_WARMUP_SETS',
        payload: { sets: steps.map((s) => ({ weight: s.weight, reps: s.reps })) },
      });
      showToast(
        steps.length === 1 ? 'נוסף סט חימום אחד לתרגיל' : `נוספו ${steps.length} סטי חימום לתרגיל`,
        { variant: 'success' }
      );
    },
    [dispatch]
  );

  const swipe = useSwipeNavigation({
    currentExerciseIndex: state.currentExerciseIndex,
    exercisesLength: state.exercises.length,
    onChangeExercise: handlers.handleChangeExercise,
  });

  const hasBlockingWorkoutOverlay =
    state.numpad.isOpen ||
    state.showExerciseSelector ||
    state.showQuickForm ||
    state.showSettings ||
    state.showPlateCalc ||
    state.showTutorial ||
    state.isDrawerOpen ||
    showFinishConfirm ||
    superset.supersetPickerOpen;

  useWorkoutKeyboardShortcuts({
    enabled: isDesktop && hasLiveSession && !hasBlockingWorkoutOverlay,
    currentExerciseIndex: state.currentExerciseIndex,
    exercisesLength: state.exercises.length,
    onCompleteSet: handleGuardedCompleteSet,
    onChangeExercise: handlers.handleChangeExercise,
    onOpenSelector: handlers.handleOpenSelector,
  });

  return {
    telemetry,
    superset,
    swipe,
    handleDismissPRCelebration,
    handleLogInterval,
    handleGuardedCompleteSet,
    handleStartNextSet,
    handleSetRestTime,
    handleStartManualRestTimer,
    handleApplyPlateWeight,
    handleOpenPlateCalcFromNumpad,
    handleRateLastCompletedSet,
    handleSwapExercise,
    handleDeleteCurrentExerciseSet,
    handlePrependWarmupSets,
  };
}
