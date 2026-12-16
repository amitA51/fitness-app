/**
 * WorkoutDetail helpers — previous-session derivation, title/template payload
 * builders, heaviest-lift selection, and share-text assembly.
 */

import { cardioEffortText } from '../../components/cardio/CardioEffortLine';
import { splitExerciseName } from '../../components/workout/core/exerciseDisplayName';
import { resolveMuscleKey, translateMuscle } from '../../constants/muscleNames';
import type { WorkoutExercise, WorkoutSession, WorkoutSet, WorkoutTemplate } from '../../types';
import { cardioEffortOf, isCardioSession } from '../../utils/cardio/session';
import { formatDuration, formatHebrewDate, formatVolume } from '../../utils/dateUtils';
import { type ExerciseStats, computeSessionStats, oneRepMax } from '../../utils/workoutMath';

/** Deterministic hidden scratch template ID used by "חזרה על האימון". */
export const REPEAT_WORKOUT_TEMPLATE_ID = 'repeat-workout-session-scratch';

export const GOAL_TYPE_LABELS: Record<string, string> = {
  strength: 'כוח',
  hypertrophy: 'נפח ושריר',
  endurance: 'סיבולת',
  maintenance: 'תחזוקה',
};

/** Shared neutral chip styling for muscle tags / highlights. */
export const MUSCLE_COLOR = {
  bg: 'var(--fs-surface-2)',
  text: 'var(--fs-ink)',
  border: 'var(--color-border)',
} as const;

/**
 * Pick the session to compare against: the most recent completed session with
 * the same template that started before `current`, falling back to the nearest
 * prior completed session of any template. Single-pass O(n) scan.
 */
export function derivePreviousSession(
  current: WorkoutSession,
  sessions: WorkoutSession[]
): WorkoutSession | null {
  const currentStart = new Date(current.startTime).getTime();
  // A gym session is never compared with a run (volume 0 would read as a collapse).
  const currentIsCardio = isCardioSession(current);

  let bestSameTemplate: WorkoutSession | null = null;
  let bestSameTemplateTime = Number.NEGATIVE_INFINITY;
  let bestFallback: WorkoutSession | null = null;
  let bestFallbackTime = Number.NEGATIVE_INFINITY;

  for (const s of sessions) {
    if (s.id === current.id || s.status !== 'completed') continue;
    const startMs = new Date(s.startTime).getTime();
    if (startMs >= currentStart) continue;

    if (
      current.templateId &&
      s.templateId === current.templateId &&
      startMs > bestSameTemplateTime
    ) {
      bestSameTemplate = s;
      bestSameTemplateTime = startMs;
    }

    if (isCardioSession(s) === currentIsCardio && startMs > bestFallbackTime) {
      bestFallback = s;
      bestFallbackTime = startMs;
    }
  }

  return bestSameTemplate ?? bestFallback;
}

function deriveWorkingTargetReps(workingSets: readonly WorkoutSet[]): number {
  const positiveReps: number[] = [];
  for (const s of workingSets) {
    if (typeof s.reps === 'number' && Number.isFinite(s.reps) && s.reps > 0) {
      positiveReps.push(s.reps);
    }
  }
  if (positiveReps.length === 0) return 0;
  positiveReps.sort((a, b) => a - b);
  const mid = Math.floor(positiveReps.length / 2);
  return positiveReps[mid] ?? positiveReps[0] ?? 0;
}

export function deriveWorkoutTitle(session: WorkoutSession): string {
  const seen = new Set<string>();
  const translatedMuscles: string[] = [];

  for (const ex of session.exercises ?? []) {
    const label = translateMuscle(resolveMuscleKey(ex));
    if (label && label !== 'אחר' && !seen.has(label)) {
      seen.add(label);
      translatedMuscles.push(label);
      if (translatedMuscles.length === 2) break;
    }
  }

  if (translatedMuscles.length > 0) {
    return translatedMuscles.join(' + ');
  }
  if (session.goalType && GOAL_TYPE_LABELS[session.goalType]) {
    return `אימון ${GOAL_TYPE_LABELS[session.goalType]}`;
  }
  const firstRaw = session.exercises?.[0]?.exerciseName || session.exercises?.[0]?.name;
  if (firstRaw) return splitExerciseName(firstRaw).primary;
  return 'אימון כוח';
}

export function deriveSessionMuscleKeys(session: WorkoutSession): string[] {
  const seen = new Set<string>();
  const muscles: string[] = [];
  for (const ex of session.exercises ?? []) {
    const key = resolveMuscleKey(ex);
    if (key.length > 0 && !seen.has(key)) {
      seen.add(key);
      muscles.push(key);
    }
  }
  return muscles;
}

export function deriveHeaviestLift(
  exerciseStats: readonly ExerciseStats[]
): { exerciseName: string; weight: number; reps: number } | null {
  let heaviest: ExerciseStats | null = null;
  let heaviestWeight = Number.NEGATIVE_INFINITY;

  for (const ex of exerciseStats) {
    if (!ex.bestSet || !ex.name) continue;
    if (ex.bestSet.weight > heaviestWeight) {
      heaviest = ex;
      heaviestWeight = ex.bestSet.weight;
    }
  }

  if (!heaviest?.bestSet || !heaviest.name) return null;
  return {
    exerciseName: splitExerciseName(heaviest.name).primary,
    weight: heaviest.bestSet.weight,
    reps: heaviest.bestSet.reps,
  };
}

export function buildTemplatePayloadFromSession(
  session: WorkoutSession,
  name: string
): Omit<WorkoutTemplate, 'id' | 'createdAt'> {
  return {
    name,
    description: '',
    exercises: (session.exercises ?? []).map((ex: WorkoutExercise, idx: number) => {
      const allSets = ex.sets ?? [];
      const completedWorking: WorkoutSet[] = [];
      const fallbackWorking: WorkoutSet[] = [];

      for (const s of allSets) {
        if (s.isWarmup || s.skipped) continue;
        fallbackWorking.push(s);
        if (Boolean(s.completedAt) || s.isCompleted) {
          completedWorking.push(s);
        }
      }

      const workingSets = completedWorking.length > 0 ? completedWorking : fallbackWorking;
      const targetSets = Math.max(1, workingSets.length);
      const targetReps = deriveWorkingTargetReps(workingSets);

      return {
        id: ex.id || `ex_${idx}`,
        exerciseId: ex.exerciseId || ex.id || `exercise_${idx}`,
        exerciseName: ex.exerciseName || ex.name || 'תרגיל',
        targetMuscle: ex.targetMuscle || ex.muscleGroup || 'Other',
        targetSets,
        targetReps,
        targetWeight: null,
        restSeconds: ex.targetRestTime || ex.restSeconds || 90,
        order: idx,
        notes: ex.notes ?? '',
        ...(ex.name !== undefined ? { name: ex.name } : {}),
        ...(ex.muscleGroup !== undefined ? { muscleGroup: ex.muscleGroup } : {}),
        ...(ex.targetRestTime !== undefined ? { targetRestTime: ex.targetRestTime } : {}),
        ...(ex.tempo ? { tempo: ex.tempo } : {}),
        ...(ex.programExtras ? { programExtras: ex.programExtras } : {}),
        sets: workingSets.map((s) => ({
          reps: s.reps,
          weight: s.weight,
        })),
      };
    }),
    muscleGroups: deriveSessionMuscleKeys(session),
    isBuiltin: false,
    updatedAt: new Date().toISOString(),
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
  };
}

/** Upper rep bound for Epley e1RM display (above 15 reps the estimate loses accuracy). */
const MAX_E1RM_REPS = 15;

/**
 * Derive an exercise's best estimated 1RM (rounded to whole kg) across completed
 * working sets using the canonical Epley `oneRepMax` SSOT. Warmup, skipped,
 * incomplete, zero-weight, or >15-rep sets are excluded.
 */
export function deriveBestExerciseE1RM(sets: readonly WorkoutSet[]): number | null {
  let best = 0;
  for (const set of sets) {
    const isCompleted = set.isCompleted === true || Boolean(set.completedAt);
    if (!isCompleted || set.isWarmup || set.skipped) continue;
    const legs =
      Array.isArray(set.segments) && set.segments.length > 0
        ? set.segments
        : [{ weight: set.weight, reps: set.reps }];
    for (const leg of legs) {
      const weight = typeof leg.weight === 'number' && Number.isFinite(leg.weight) ? leg.weight : 0;
      const reps = typeof leg.reps === 'number' && Number.isFinite(leg.reps) ? leg.reps : 0;
      if (weight > 0 && reps >= 1 && reps <= MAX_E1RM_REPS) {
        const estimate = oneRepMax(weight, reps);
        if (estimate > best) best = estimate;
      }
    }
  }
  return best > 0 ? Math.round(best) : null;
}

/** Format RPE compactly without trailing `.0` (e.g. `8`, `8.5`). */
export function formatRpeValue(rpe: number): string {
  const rounded = Math.round(rpe * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Build the Hebrew share string for a completed session. Set/rep totals come
 * from the canonical computeSessionStats so the shared text agrees with the
 * rest of the app.
 */
export function buildShareText(session: WorkoutSession): string {
  const date = formatHebrewDate(session.date || session.startTime);
  const duration = formatDuration(session.duration);
  const volume = formatVolume(session.totalVolume);
  // Warmups are ramp-ups, not working sets — exclude them from the shared tally
  // so it agrees with the live summary and the workout-detail screen.
  const { totalSets, totalReps } = computeSessionStats(session, { excludeWarmup: true });

  const exerciseLines = session.exercises
    .map((ex) => {
      const displayName = splitExerciseName(ex.exerciseName || ex.name).primary;
      const cardio = cardioEffortOf(ex);
      if (cardio) return `• ${displayName} - ${cardioEffortText(cardio)}`;
      const completedSets = ex.sets.filter((s) => s.isCompleted).length;
      return `• ${displayName} - ${completedSets} סטים`;
    })
    .join('\n');

  return [
    `סיכום אימון - ${date}`,
    `משך: ${duration}`,
    `נפח כולל: ${volume} ק״ג`,
    `סטים: ${totalSets} | חזרות: ${totalReps}`,
    '',
    'תרגילים:',
    exerciseLines,
  ].join('\n');
}
