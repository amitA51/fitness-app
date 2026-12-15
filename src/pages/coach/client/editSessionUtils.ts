// ============================================================================
// COACH — pure helpers for EditSessionSheet
// ============================================================================

import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import { type CardioEffort, cardioEffortOf, isCardioExercise } from '../../../utils/cardio/session';
import { generateId } from '../../../utils/id';
import { cardioExerciseName } from './sessionCardioUtils';

export const SECONDS_PER_MINUTE = 60;

/** A trimmed-down set the editor manipulates; mapped back to a full WorkoutSet on save. */
export interface EditableSet {
  id: string;
  reps: string;
  weight: string;
  /** The stored set this row edits; undefined for a set the coach added. */
  source?: WorkoutSet;
}

export interface EditableExercise {
  id: string;
  name: string;
  sets: EditableSet[];
  /** The stored exercise this row edits; undefined for an exercise the coach added. */
  source?: WorkoutExercise;
  /** Set for a cardio exercise — shown read-only and saved back unchanged. */
  cardio?: { effort: CardioEffort | null };
}

export const blankSet = (): EditableSet => ({ id: generateId('set'), reps: '', weight: '' });

export const minutesText = (seconds: number | undefined): string =>
  seconds ? String(Math.round(seconds / SECONDS_PER_MINUTE)) : '';

/**
 * Local-noon ISO timestamp for a picked YYYY-MM-DD date. UTC midnight
 * (`${date}T00:00:00.000Z`) is a FUTURE instant for an Israel coach logging
 * "today" before 02:00, rendering nonsense like "לפני -1 ימים"; local noon
 * stays inside the picked calendar day in any reasonable timezone.
 */
export const localNoonIso = (dateStr: string): string =>
  new Date(`${dateStr}T12:00:00`).toISOString();

export const toEditableExercises = (session?: WorkoutSession): EditableExercise[] =>
  (session?.exercises ?? []).map((ex) => {
    const id = ex.id || generateId('ex');
    if (isCardioExercise(ex)) {
      return {
        id,
        name: cardioExerciseName(ex),
        sets: [],
        source: ex,
        cardio: { effort: cardioEffortOf(ex) },
      };
    }
    return {
      id,
      name: ex.exerciseName || ex.name || '',
      source: ex,
      sets:
        ex.sets.length > 0
          ? ex.sets.map((s) => ({
              id: s.id || generateId('set'),
              reps: s.reps ? String(s.reps) : '',
              weight: s.weight ? String(s.weight) : '',
              source: s,
            }))
          : [blankSet()],
    };
  });

/** Defaults for a set / exercise the coach adds (nothing stored to keep). */
const NEW_SET: Omit<WorkoutSet, 'id' | 'setNumber' | 'reps' | 'weight' | 'isCompleted'> = {
  rpe: null,
  isWarmup: false,
  notes: '',
  completedAt: null,
};

/**
 * Build the canonical exercises array (full WorkoutSet shape) from the editor
 * state. `completedAt` stamps sets the coach ADDS — a logged set without one is
 * invisible to every completed-set reader (volume, PRs, "is this a lifting
 * session"), so a lift added to a run would not count as lifting.
 */
export const buildExercises = (
  exercises: EditableExercise[],
  completedAt: string = new Date().toISOString()
): WorkoutExercise[] => {
  const built: WorkoutExercise[] = [];
  for (const ex of exercises) {
    if (!ex.cardio && !ex.name.trim()) continue;
    const order = built.length;
    // Cardio is not editable here — save it back exactly as logged.
    if (ex.cardio && ex.source) {
      built.push({ ...ex.source, order });
      continue;
    }
    const sets: WorkoutSet[] = ex.sets.map((s, i) => ({
      ...(s.source ?? NEW_SET),
      id: s.id,
      setNumber: i + 1,
      reps: Number(s.reps) || 0,
      weight: Number(s.weight) || 0,
      isCompleted: true,
      completedAt: s.source?.completedAt ?? completedAt,
    }));
    const name = ex.name.trim();
    // A renamed exercise is a DIFFERENT movement: keeping the old id / muscle /
    // program data would file squat sets under bench press in every chart.
    const sourceName = (ex.source?.exerciseName || ex.source?.name || '').trim();
    const renamed = !!ex.source && name !== sourceName;
    const base: Omit<WorkoutExercise, 'sets' | 'order'> =
      ex.source && !renamed
        ? ex.source
        : {
            id: ex.id,
            exerciseId: ex.id,
            exerciseName: name,
            targetMuscle: '',
            notes: ex.source?.notes ?? '',
            restSeconds: ex.source?.restSeconds ?? 0,
            isCompleted: true,
            ...(ex.source?.name !== undefined && { name }),
          };
    built.push({
      ...base,
      id: ex.id,
      exerciseName: name,
      ...(base.name !== undefined && { name }),
      sets,
      isCompleted: true,
      order,
    });
  }
  return built;
};
