// exerciseModes — how a non-cardio exercise is logged: a timed hold (plank,
// wall sit, dead hang), bodyweight reps (push-up, pull-up) or weight × reps.
// ============================================================================
// Pure, dependency-free helpers shared by the reducer, the live set surface,
// the summary and the history list, so all four agree on what a plank is.
//
// The library does not mark holds with `isTimed` — it describes them the way
// the catalog describes every movement: `force: 'static'` plus a hold/isometric
// tempo. Stretches (`force: 'static'`, `tempo: 'hold'`) are holds too. A slow
// static movement that is counted in reps (Dead Bug, Plank Shoulder Tap) has a
// 'slow' tempo and stays a reps exercise.

import type { WorkoutSet } from '../../../types';
import type { SupersetGroup } from './workoutTypes';

/** Fields that describe how an exercise is performed. */
export interface ExerciseModeLike {
  isTimed?: boolean;
  force?: string;
  tempo?: string;
  equipment?: string;
}

const HOLD_TEMPOS = new Set(['hold', 'isometric']);

/** True when the exercise is logged as seconds held, not as reps. */
export const isTimedHoldExercise = (ex: ExerciseModeLike | null | undefined): boolean => {
  if (!ex) return false;
  if (ex.isTimed === true) return true;
  return ex.force === 'static' && HOLD_TEMPOS.has((ex.tempo ?? '').toLowerCase());
};

/** True when the movement is done with the body's own weight (added load optional). */
export const isBodyweightExercise = (ex: ExerciseModeLike | null | undefined): boolean =>
  (ex?.equipment ?? '').toLowerCase() === 'bodyweight';

/** A logged set that carries time held instead of reps (saved sessions have no `force`). */
export const isTimedSet = (
  set: Pick<WorkoutSet, 'duration' | 'reps' | 'distanceKm'> | null | undefined
): boolean => !!set && (set.duration ?? 0) > 0 && !set.reps && !set.distanceKm;

/** Seconds → "0:45" / "1:30". */
export const formatHold = (totalSec: number | null | undefined): string => {
  const sec = Math.max(0, Math.round(Number.isFinite(totalSec) ? (totalSec as number) : 0));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

/**
 * The best completed working set of a hold or a bodyweight exercise, as a short
 * LTR-safe line: "1:30" for a hold, "1:00 · +10 ק״ג" for a loaded hold,
 * "15 חזרות" for reps with no load. Null when the exercise is a plain lift (the
 * caller's weight × reps line applies) or nothing was logged.
 */
export const holdOrBodyweightLine = (
  sets: readonly Pick<
    WorkoutSet,
    'duration' | 'reps' | 'weight' | 'distanceKm' | 'isWarmup' | 'completedAt' | 'skipped'
  >[]
): string | null => {
  const done = sets.filter((s) => !s.isWarmup && !s.skipped && !!s.completedAt);
  if (done.length === 0) return null;
  const timed = done.filter((s) => isTimedSet(s));
  if (timed.length > 0) {
    const best = timed.reduce((a, b) => ((b.duration ?? 0) > (a.duration ?? 0) ? b : a));
    const load = best.weight > 0 ? ` · +${best.weight} ק״ג` : '';
    return `${formatHold(best.duration)}${load}`;
  }
  if (done.every((s) => !s.weight) && done.some((s) => s.reps > 0)) {
    const bestReps = Math.max(...done.map((s) => s.reps || 0));
    return bestReps === 1 ? 'חזרה אחת' : `${bestReps} חזרות`;
  }
  return null;
};

/**
 * Where the user is inside a superset / circuit. Rounds = the most sets any
 * member has; the current round is the active (first open) set of the current
 * exercise, so round-robin navigation reads 1 → 1 → 1 → 2 … Once every member is
 * done it holds at the last round.
 */
export const circuitProgress = (
  group: SupersetGroup | undefined,
  exercises: readonly { id: string; sets?: readonly Pick<WorkoutSet, 'completedAt'>[] }[],
  currentExerciseId: string | undefined
): { round: number; totalRounds: number; position: number; size: number } | null => {
  if (!group || !currentExerciseId) return null;
  const position = group.exercises.indexOf(currentExerciseId) + 1;
  if (position === 0) return null;
  const members = group.exercises
    .map((id) => exercises.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => !!e);
  const totalRounds = Math.max(1, ...members.map((e) => e.sets?.length ?? 0));
  const current = members.find((e) => e.id === currentExerciseId);
  const sets = current?.sets ?? [];
  const firstOpen = sets.findIndex((s) => !s.completedAt);
  const round = Math.min(totalRounds, firstOpen === -1 ? sets.length || 1 : firstOpen + 1);
  return { round, totalRounds, position, size: group.exercises.length };
};
