/**
 * useFitnessInsights - Hook for Fitness Hub smart calculations
 * Aggregates workout data to provide insights for the UI
 * Uses DataContext sessions when available to avoid duplicate IndexedDB reads
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  LastWorkoutSummary,
  MuscleGroupLastTrained,
  ProgressDelta,
  StrengthProgressPoint,
} from '../../services/analyticsService';
import { calculateStrengthProgression } from '../../services/analyticsService';
import { onWorkoutSaved } from '../../services/dataEvents';
import { getWorkoutSessions } from '../../services/dataService';
import type { PersonalRecord } from '../../services/prService';
import type { WorkoutSession } from '../../types';
import { logger } from '../../utils/logger';
import { aggregateInsights } from './insightsAggregator';

// ============================================================
// TYPES - For UI agent to use
// ============================================================

export interface FitnessInsightsData {
  loading: boolean;
  error: string | null;

  currentStreak: number;
  longestStreak: number;
  totalWorkouts: number;
  workoutsThisMonth: number;
  workoutsThisWeek: number;

  lastWorkout: LastWorkoutSummary | null;

  muscleGroups: MuscleGroupLastTrained[];
  neglectedMuscles: string[];

  allPRs: PersonalRecord[];
  recentPRs: PersonalRecord[];

  workoutSessions: WorkoutSession[];

  exerciseNames: string[];
  selectedExerciseProgress: StrengthProgressPoint[];
  selectedExerciseDelta: ProgressDelta[] | null;
  /** Week-over-week volume deltas for ALL exercises (locally aggregated). */
  weekOverWeekDeltas: ProgressDelta[];

  refresh: () => Promise<void>;
  selectExercise: (name: string) => void;
}

// ============================================================
// HOOK IMPLEMENTATION
// ============================================================

export function useFitnessInsights(externalSessions?: WorkoutSession[]): FitnessInsightsData {
  const hasExternalSessions = externalSessions !== undefined;
  const [localSessions, setLocalSessions] = useState<WorkoutSession[]>([]);
  const [loading, setLoading] = useState(() => !hasExternalSessions);
  const [error, setError] = useState<string | null>(null);
  const [selectedExercise, setSelectedExercise] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestIdRef.current++;
    };
  }, []);

  const sessions = externalSessions ?? localSessions;

  const loadSessions = useCallback(async () => {
    if (hasExternalSessions) return;
    const reqId = ++requestIdRef.current;
    try {
      setLoading(true);
      setError(null);
      const data = await getWorkoutSessions(100);
      if (!isMountedRef.current || reqId !== requestIdRef.current) return;
      setLocalSessions(data);
    } catch (e) {
      if (!isMountedRef.current || reqId !== requestIdRef.current) return;
      logger.analytics.error('Failed to load workout sessions', e);
      setError('שגיאה בטעינת נתוני האימונים');
    } finally {
      if (isMountedRef.current && reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [hasExternalSessions]);

  useEffect(() => {
    if (hasExternalSessions) return;

    void loadSessions();

    const unsubscribeWorkoutSaved = onWorkoutSaved(() => {
      void loadSessions();
    });
    const onWorkoutCompleted = () => {
      void loadSessions();
    };
    window.addEventListener('WORKOUT_COMPLETED', onWorkoutCompleted);

    return () => {
      requestIdRef.current++;
      unsubscribeWorkoutSaved();
      window.removeEventListener('WORKOUT_COMPLETED', onWorkoutCompleted);
    };
  }, [hasExternalSessions, loadSessions]);

  // Single aggregation pass over sessions - memoized on sessions only
  const aggregated = useMemo(() => aggregateInsights(sessions), [sessions]);

  const computedData = useMemo(
    () => ({
      currentStreak: aggregated.currentStreak,
      longestStreak: aggregated.longestStreak,
      totalWorkouts: aggregated.totalWorkouts,
      workoutsThisMonth: aggregated.workoutsThisMonth,
      workoutsThisWeek: aggregated.workoutsThisWeek,
      lastWorkout: aggregated.lastWorkout,
      muscleGroups: aggregated.muscleGroups as MuscleGroupLastTrained[],
      neglectedMuscles: aggregated.neglectedMuscles as string[],
      allPRs: aggregated.allPRs as PersonalRecord[],
      recentPRs: aggregated.recentPRs as PersonalRecord[],
      exerciseNames: aggregated.exerciseNames as string[],
      weekOverWeekDeltas: aggregated.allDeltas as ProgressDelta[],
    }),
    [aggregated]
  );

  // Derive default selection during render instead of cascading setState in an effect
  const effectiveSelectedExercise = selectedExercise ?? computedData.exerciseNames[0] ?? null;

  const selectedExerciseProgress = useMemo(() => {
    if (!effectiveSelectedExercise || sessions.length === 0) return [];
    return calculateStrengthProgression(sessions, effectiveSelectedExercise);
  }, [sessions, effectiveSelectedExercise]);

  // Cheap lookup into pre-computed map - no re-scan when selection changes
  const selectedExerciseDelta = useMemo(() => {
    if (!effectiveSelectedExercise || sessions.length === 0) return null;
    return (aggregated.weekOverWeekMap.get(effectiveSelectedExercise) as ProgressDelta[]) ?? null;
  }, [aggregated.weekOverWeekMap, effectiveSelectedExercise, sessions.length]);

  return useMemo(
    () => ({
      loading: hasExternalSessions ? false : loading,
      error,
      ...computedData,
      workoutSessions: sessions,
      selectedExerciseProgress,
      selectedExerciseDelta,
      refresh: loadSessions,
      selectExercise: setSelectedExercise,
    }),
    [
      hasExternalSessions,
      loading,
      error,
      computedData,
      sessions,
      selectedExerciseProgress,
      selectedExerciseDelta,
      loadSessions,
    ]
  );
}

export default useFitnessInsights;
