/**
 * insightsAggregator - Pure single-pass aggregation for useFitnessInsights
 * Replaces multiple independent passes (streak, last-workout, muscle-days,
 * exercise-names, week-over-week, PRs) with a consolidated traversal.
 */

import { countsTowardMuscleWork } from '../../services/analytics/shared';
import type { WorkoutSession } from '../../types';
import { isCardioExercise } from '../../utils/cardio';
import { completedSetsVolume, setVolume } from '../../utils/workoutMath';

// Re-export types used by the hook (mirrors analyticsService shapes)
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

export interface PersonalRecordEntry {
  id: string;
  exerciseId: string;
  exerciseName: string;
  date: string;
  weight: number;
  reps: number;
  type: 'weight' | 'volume';
  maxWeight?: number;
  value?: number;
}

export interface AggregatedInsights {
  readonly currentStreak: number;
  readonly longestStreak: number;
  readonly totalWorkouts: number;
  readonly workoutsThisMonth: number;
  readonly workoutsThisWeek: number;
  readonly lastWorkout: LastWorkoutSummary | null;
  readonly muscleGroups: MuscleGroupLastTrained[];
  readonly neglectedMuscles: readonly string[];
  readonly allPRs: readonly PersonalRecordEntry[];
  readonly recentPRs: readonly PersonalRecordEntry[];
  readonly exerciseNames: readonly string[];
  /** Pre-computed week-over-week deltas for ALL exercises, keyed by exerciseName */
  readonly weekOverWeekMap: ReadonlyMap<string, readonly ProgressDelta[]>;
  /** Flat array of all deltas (for backward compat) */
  readonly allDeltas: readonly ProgressDelta[];
}

const MS_PER_DAY = 86_400_000;

/** Parse a `YYYY-MM-DD` calendar key into UTC midnight epoch ms (DST-immune). */
function parseCalendarDayUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

const EMPTY: AggregatedInsights = {
  currentStreak: 0,
  longestStreak: 0,
  totalWorkouts: 0,
  workoutsThisMonth: 0,
  workoutsThisWeek: 0,
  lastWorkout: null,
  muscleGroups: [],
  neglectedMuscles: [],
  allPRs: [],
  recentPRs: [],
  exerciseNames: [],
  weekOverWeekMap: new Map(),
  allDeltas: [],
};

/**
 * Single-pass (plus one sort for streak) aggregation over sessions.
 * Computes everything the hook needs from the session list.
 */
export function aggregateInsights(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): AggregatedInsights {
  if (sessions.length === 0) return EMPTY;

  const nowMs = now.getTime();
  const weekAgoMs = nowMs - 7 * MS_PER_DAY;
  const monthAgoMs = nowMs - 30 * MS_PER_DAY;

  // Week-over-week boundaries
  const thisWeekStart = new Date(weekAgoMs);
  const lastWeekStart = new Date(nowMs - 14 * MS_PER_DAY);
  const thisWeekStartStr = `${thisWeekStart.getFullYear()}-${String(thisWeekStart.getMonth() + 1).padStart(2, '0')}-${String(thisWeekStart.getDate()).padStart(2, '0')}`;
  const lastWeekStartStr = `${lastWeekStart.getFullYear()}-${String(lastWeekStart.getMonth() + 1).padStart(2, '0')}-${String(lastWeekStart.getDate()).padStart(2, '0')}`;

  // Accumulators
  const exerciseNameSet = new Set<string>();
  const muscleLastDate = new Map<string, string>();
  const prMap = new Map<string, PersonalRecordEntry>();
  const thisWeekVolumes = new Map<string, { name: string; volume: number }>();
  const lastWeekVolumes = new Map<string, { name: string; volume: number }>();

  let totalWorkouts = 0;
  let workoutsThisWeek = 0;
  let workoutsThisMonth = 0;
  let latestSession: WorkoutSession | null = null;
  let latestStartMs = 0;

  // Streak dates (unique YYYY-MM-DD from startTime)
  const streakDateSet = new Set<string>();

  // --- SINGLE PASS ---
  for (const session of sessions) {
    const isCompleted =
      session.status === 'completed' ||
      (session.status !== 'cancelled' && Boolean(session.endTime));

    if (isCompleted) {
      totalWorkouts++;
      const startDate = new Date(session.startTime);
      const startMs = startDate.getTime();
      if (Number.isFinite(startMs)) {
        if (startMs >= weekAgoMs) workoutsThisWeek++;
        if (startMs >= monthAgoMs) workoutsThisMonth++;

        if (startMs > latestStartMs) {
          latestStartMs = startMs;
          latestSession = session;
        }

        // Streak: collect unique local calendar dates from completed sessions only
        const dateStr = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;
        streakDateSet.add(dateStr);
      }

      // Week-over-week volume
      const inThisWeek = session.date >= thisWeekStartStr;
      const inLastWeek = session.date >= lastWeekStartStr && session.date < thisWeekStartStr;

      for (const exercise of session.exercises) {
        // A cardio effort (distance + time, 0 kg) still counts the session as a
        // training day above, but has no strength progression, no muscle to
        // neglect and no kg week-over-week delta — skip the per-exercise work.
        if (isCardioExercise(exercise)) continue;
        exerciseNameSet.add(exercise.exerciseName);

        // Muscle last-trained (the Cardio bucket is not a muscle)
        const muscle = countsTowardMuscleWork(exercise)
          ? exercise.muscleGroup || exercise.targetMuscle
          : '';
        if (muscle) {
          const existing = muscleLastDate.get(muscle);
          if (!existing || session.date > existing) {
            muscleLastDate.set(muscle, session.date);
          }
        }

        // PRs (weight + volume) — deterministic IDs keep React keys stable across recomputes
        for (const set of exercise.sets) {
          if (!set.completedAt || set.isWarmup) continue;
          const key = exercise.exerciseId || exercise.id;

          if (set.weight > 0) {
            const wKey = `${key}-weight`;
            const existing = prMap.get(wKey);
            if (!existing || set.weight > existing.weight) {
              prMap.set(wKey, {
                id: wKey,
                exerciseId: key,
                exerciseName: exercise.exerciseName || 'Unknown',
                date: session.date || session.startTime,
                weight: set.weight,
                reps: set.reps,
                type: 'weight',
                maxWeight: set.weight,
              });
            }
          }

          const vol = setVolume(set);
          if (vol > 0) {
            const vKey = `${key}-volume`;
            const existing = prMap.get(vKey);
            if (!existing || vol > (existing.value ?? 0)) {
              prMap.set(vKey, {
                id: vKey,
                exerciseId: key,
                exerciseName: exercise.exerciseName || 'Unknown',
                date: session.date || session.startTime,
                weight: set.weight,
                reps: set.reps,
                type: 'volume',
                value: vol,
                maxWeight: set.weight,
              });
            }
          }
        }

        // Week-over-week exercise volumes
        if (inThisWeek || inLastWeek) {
          const exVol = completedSetsVolume(exercise.sets);
          const target = inThisWeek ? thisWeekVolumes : lastWeekVolumes;
          const existing = target.get(exercise.exerciseId);
          target.set(exercise.exerciseId, {
            name: exercise.exerciseName,
            volume: (existing?.volume || 0) + exVol,
          });
        }
      }
    }
  }

  // --- POST-PASS: streak computation (requires sorted unique dates) ---
  const { currentStreak, longestStreak } = computeStreak(streakDateSet, now);

  // --- POST-PASS: last workout summary ---
  let lastWorkout: LastWorkoutSummary | null = null;
  if (latestSession) {
    const muscles = new Set<string>();
    let totalVolume = 0;
    for (const exercise of latestSession.exercises) {
      const m = exercise.muscleGroup || exercise.targetMuscle;
      if (m && countsTowardMuscleWork(exercise)) muscles.add(m);
      totalVolume += completedSetsVolume(exercise.sets);
    }
    lastWorkout = {
      date: latestSession.date,
      duration: latestSession.duration,
      exerciseCount: latestSession.exercises.length,
      totalVolume,
      muscleGroups: Array.from(muscles),
    };
  }

  // --- POST-PASS: muscle groups days-since ---
  const todayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const muscleGroups: MuscleGroupLastTrained[] = [];
  const neglectedMuscles: string[] = [];
  for (const [muscle, date] of muscleLastDate) {
    const daysSince = Math.floor((todayUtcMs - parseCalendarDayUtcMs(date)) / MS_PER_DAY);
    muscleGroups.push({ muscle, lastDate: date, daysSince });
    if (daysSince >= 7) neglectedMuscles.push(muscle);
  }

  // --- POST-PASS: PRs ---
  const allPRs: PersonalRecordEntry[] = [];
  const recentPRs: PersonalRecordEntry[] = [];
  for (const pr of prMap.values()) {
    allPRs.push(pr);
    if (new Date(pr.date).getTime() >= weekAgoMs) {
      recentPRs.push(pr);
    }
  }

  // --- POST-PASS: week-over-week deltas ---
  const allExerciseIds = new Set([...thisWeekVolumes.keys(), ...lastWeekVolumes.keys()]);
  const allDeltas: ProgressDelta[] = [];
  const weekOverWeekMap = new Map<string, ProgressDelta[]>();

  for (const id of allExerciseIds) {
    const current = thisWeekVolumes.get(id);
    const previous = lastWeekVolumes.get(id);
    const currentVolume = current?.volume || 0;
    const previousVolume = previous?.volume || 0;
    const delta: ProgressDelta = {
      exerciseName: current?.name || previous?.name || 'Unknown',
      exerciseId: id,
      currentVolume,
      previousVolume,
      change:
        previousVolume > 0
          ? Math.round(((currentVolume - previousVolume) / previousVolume) * 100)
          : 0,
    };
    allDeltas.push(delta);
    const existing = weekOverWeekMap.get(delta.exerciseName) || [];
    existing.push(delta);
    weekOverWeekMap.set(delta.exerciseName, existing);
  }

  // --- Exercise names sorted ---
  const exerciseNames = Array.from(exerciseNameSet).sort();

  return {
    currentStreak,
    longestStreak,
    totalWorkouts,
    workoutsThisMonth,
    workoutsThisWeek,
    lastWorkout,
    muscleGroups,
    neglectedMuscles,
    allPRs,
    recentPRs,
    exerciseNames,
    weekOverWeekMap,
    allDeltas,
  };
}

/**
 * Streak computation from a set of unique `YYYY-MM-DD` date strings.
 * Uses UTC midnight timestamps (`Date.UTC`) so consecutive-day math is exact
 * across DST spring-forward (23h) and fall-back (25h) calendar transitions.
 */
export function computeStreak(
  dateSet: ReadonlySet<string>,
  now: Date
): { currentStreak: number; longestStreak: number } {
  if (dateSet.size === 0) return { currentStreak: 0, longestStreak: 0 };

  const sortedAscMs: number[] = [];
  for (const dateStr of dateSet) {
    const ms = parseCalendarDayUtcMs(dateStr);
    if (Number.isFinite(ms)) sortedAscMs.push(ms);
  }
  sortedAscMs.sort((a, b) => a - b);

  if (sortedAscMs.length === 0) return { currentStreak: 0, longestStreak: 0 };

  const todayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayUtcMs = todayUtcMs - MS_PER_DAY;
  const latestMs = sortedAscMs[sortedAscMs.length - 1];

  const anchorUtcMs = latestMs === yesterdayUtcMs ? yesterdayUtcMs : todayUtcMs;

  // currentStreak: consecutive UTC calendar days ending at anchor
  let currentStreak = 0;
  for (let i = sortedAscMs.length - 1; i >= 0; i--) {
    const dayMs = sortedAscMs[i];
    if (dayMs === undefined) continue;
    const expectedUtcMs = anchorUtcMs - currentStreak * MS_PER_DAY;
    if (dayMs === expectedUtcMs) {
      currentStreak++;
    } else if (dayMs < expectedUtcMs) {
      break;
    }
  }

  // longestStreak: longest run of consecutive UTC calendar days
  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < sortedAscMs.length; i++) {
    const prevMs = sortedAscMs[i - 1];
    const currMs = sortedAscMs[i];
    if (prevMs === undefined || currMs === undefined) continue;
    if (currMs - prevMs === MS_PER_DAY) {
      run++;
    } else if (currMs !== prevMs) {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
  }

  return { currentStreak, longestStreak };
}
