// Workout Provider - Main provider component with split state/dispatch/derived contexts
import type React from 'react';
import { useMemo } from 'react';
import { useImmerReducer } from 'use-immer';
import { useOptionalSettings } from '../../../contexts/SettingsContext';
import { createWorkoutSet } from '../../../types';
import { setVolume } from '../../../utils/workoutMath';
import {
  WorkoutDerivedProvider,
  WorkoutDispatchProvider,
  WorkoutStateProvider,
} from './WorkoutContext';
import { useWorkoutProviderEffects } from './useWorkoutProviderEffects';
import { loadFallbackAppSettings, loadSavedWorkoutDraft } from './workoutPersistence';
import { resolveActiveSet, workoutReducer } from './workoutReducer';
import {
  type WorkoutDerivedValue,
  type WorkoutProviderProps,
  createInitialState,
} from './workoutTypes';

export const WorkoutProvider: React.FC<WorkoutProviderProps> = ({ item, children }) => {
  // `appSettings` in localStorage has exactly ONE writer: SettingsProvider.
  // Optional because the workout tree can mount without it (unit tests / fallbacks).
  const appSettingsContext = useOptionalSettings();

  const [state, dispatch] = useImmerReducer(workoutReducer, null, () => {
    const loaded = loadSavedWorkoutDraft();
    const appSettings = appSettingsContext?.settings ?? loadFallbackAppSettings();

    if (loaded) {
      const { draft: savedState, clockStale } = loaded;
      const lastTimestamp =
        savedState.lastPersistedAt || savedState.lastPauseTimestamp || Date.now();
      const closedAppElapsed = clockStale ? 0 : Math.max(0, Date.now() - lastTimestamp);
      const wasPaused = savedState.isPaused === true;

      return {
        ...createInitialState([], 0, appSettings),
        ...savedState,
        appSettings,
        isPaused: wasPaused,
        lastPauseTimestamp: wasPaused ? Date.now() : null,
        startTimestamp: clockStale ? Date.now() : (savedState.startTimestamp ?? Date.now()),
        totalPausedTime: clockStale ? 0 : (savedState.totalPausedTime || 0) + closedAppElapsed,
        pendingHaptic: null,
        finalized: false,
        showConfetti: false,
        showPRCelebration: null,
        showSettings: false,
        showExerciseSelector: false,
        showQuickForm: false,
        showExerciseLibrary: false,
        showPlateCalc: false,
        showGoalSelector: false,
        showWarmup: false,
        showCooldown: false,
        showWaterReminder: false,
        showTutorial: false,
        tutorialExercise: null,
      };
    }

    const exercises = item?.exercises || [];
    return createInitialState(
      exercises.filter((ex) => ex?.name?.trim()),
      item?.workoutDuration || 0,
      appSettings
    );
  });

  useWorkoutProviderEffects({ state, dispatch, appSettingsContext });

  const derived = useMemo<WorkoutDerivedValue>(() => {
    const currentExercise = state.exercises[state.currentExerciseIndex];

    if (!currentExercise) {
      return {
        currentExercise: undefined,
        activeSetIndex: 0,
        currentSet: createWorkoutSet({ reps: 0, weight: 0 }),
        completedSetsCount: 0,
        totalSets: 0,
        totalVolume: 0,
        progressPercent: 0,
      };
    }

    const { activeSetIndex: displaySetIndex } = resolveActiveSet(currentExercise.sets);
    const currentSet =
      currentExercise.sets?.[displaySetIndex] || createWorkoutSet({ reps: 0, weight: 0 });

    let completedSetsCount = 0;
    let totalSets = 0;
    let totalVolume = 0;

    for (const ex of state.exercises) {
      for (const set of ex.sets || []) {
        if (set.isWarmup) continue;
        totalSets++;
        if (set.completedAt) {
          completedSetsCount++;
          totalVolume += setVolume(set);
        }
      }
    }

    const progressPercent = totalSets > 0 ? (completedSetsCount / totalSets) * 100 : 0;

    return {
      currentExercise,
      activeSetIndex: displaySetIndex,
      currentSet,
      completedSetsCount,
      totalSets,
      totalVolume,
      progressPercent,
    };
  }, [state.exercises, state.currentExerciseIndex]);

  return (
    <WorkoutStateProvider value={state}>
      <WorkoutDispatchProvider value={dispatch}>
        <WorkoutDerivedProvider value={derived}>{children}</WorkoutDerivedProvider>
      </WorkoutDispatchProvider>
    </WorkoutStateProvider>
  );
};

export default WorkoutProvider;
