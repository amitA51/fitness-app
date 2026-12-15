// ============================================================================
// SPARKOS FITNESS - Analytics Service: useFitnessInsights hook helpers
// ============================================================================

import type { WorkoutSession } from '../../types';
import { todayStr } from '../../utils/dateUtils';
import { completedSetsVolume, oneRepMax } from '../../utils/workoutMath';
import { computeSessionVolume, countsTowardMuscleWork, parseLocalDate } from './shared';

// ============================================================================
// Additional exports for useFitnessInsights hook
// ============================================================================

export interface LastWorkoutSummary {
  date: string;
  duration: number;
  exerciseCount: number;
  totalVolume: number;
  muscleGroups: string[];
}

export interface MuscleGroupLastTrained {
  muscle: string;
  lastDate: string | null;
  daysSince: number;
}

export interface ProgressDelta {
  exerciseName: string;
  exerciseId: string;
  currentVolume: number;
  previousVolume: number;
  change: number;
}

export interface StrengthProgressPoint {
  date: string;
  estimated1RM: number;
  volume: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const getLastWorkoutSummary = (sessions: WorkoutSession[]): LastWorkoutSummary | null => {
  let last: WorkoutSession | null = null;
  let lastMs = Number.NEGATIVE_INFINITY;
  for (const s of sessions) {
    if (s.status !== 'completed') continue;
    const ms = new Date(s.startTime).getTime();
    if (!last || ms > lastMs) {
      last = s;
      lastMs = ms;
    }
  }
  if (!last) return null;
  // Muscles only — a run or a treadmill warm-up names no muscle to complement.
  const muscles = new Set<string>();
  for (const e of last.exercises) {
    const m = e.muscleGroup || e.targetMuscle;
    if (m && countsTowardMuscleWork(e)) muscles.add(m);
  }
  return {
    date: last.date,
    duration: last.duration,
    exerciseCount: last.exercises.length,
    totalVolume: computeSessionVolume(last),
    muscleGroups: Array.from(muscles),
  };
};

export const getMuscleGroupDaysSince = (sessions: WorkoutSession[]): MuscleGroupLastTrained[] => {
  const muscleLastDate = new Map<string, string>();
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    for (const exercise of session.exercises) {
      // Cardio is not a muscle that can be "neglected".
      if (!countsTowardMuscleWork(exercise)) continue;
      const muscle = exercise.muscleGroup || exercise.targetMuscle;
      if (muscle) {
        const existing = muscleLastDate.get(muscle);
        if (!existing || session.date > existing) {
          muscleLastDate.set(muscle, session.date);
        }
      }
    }
  }
  const todayMs = parseLocalDate(todayStr()).getTime();
  return Array.from(muscleLastDate.entries()).map(([muscle, date]) => ({
    muscle,
    lastDate: date,
    // Math.round avoids a DST off-by-one when a 23h spring-forward day falls in the span.
    daysSince: Math.round((todayMs - parseLocalDate(date).getTime()) / DAY_MS),
  }));
};

export const getAllExerciseNames = (sessions: WorkoutSession[]): string[] => {
  const names = new Set<string>();
  for (const session of sessions) {
    for (const exercise of session.exercises) {
      names.add(exercise.exerciseName);
    }
  }
  return Array.from(names).sort();
};

export const calculateStrengthProgression = (
  sessions: WorkoutSession[],
  exerciseId: string
): StrengthProgressPoint[] => {
  const points: StrengthProgressPoint[] = [];
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    for (const exercise of session.exercises) {
      if (exercise.exerciseId !== exerciseId) continue;
      // Epley 1RM must use weight and reps from the SAME set, so evaluate
      // it per-set and keep the best; taking max(weight) and max(reps)
      // independently across sets inflates the estimate.
      let best1RM = 0;
      for (const set of exercise.sets) {
        if (set.isCompleted && !set.isWarmup) {
          // Canonical Epley (handles reps===1 + 0.1 rounding) so the chart's
          // 1RM matches the PR/AI pipeline for the same set (SM-2).
          const est = oneRepMax(set.weight, set.reps);
          if (est > best1RM) best1RM = est;
        }
      }
      const volume = completedSetsVolume(exercise.sets);
      if (best1RM === 0 && volume === 0) continue;
      points.push({ date: session.date, estimated1RM: best1RM, volume });
    }
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
};
