import type { PersonalExercise, WorkoutTemplate } from '../../../types';
import { isCardioExercise } from '../../../utils/cardio/session';
import type { DraftTemplateExercise, TemplateExerciseInput } from '../types';

export const MUSCLE_FILTERS = [
  { key: 'all', label: 'הכל' },
  { key: 'Chest', label: 'חזה' },
  { key: 'Back', label: 'גב' },
  { key: 'Legs', label: 'רגליים' },
  { key: 'Shoulders', label: 'כתפיים' },
  { key: 'Arms', label: 'ידיים' },
  { key: 'Core', label: 'בטן' },
] as const;

export interface CreateTemplateState {
  name: string;
  isSubmitting: boolean;
  error: string | null;
  exercises: DraftTemplateExercise[];
  showExercisePicker: boolean;
  keepPickerOpen: boolean;
  exerciseSearch: string;
  muscleFilter: string;
  allExercises: PersonalExercise[];
}

export type ExerciseNumericPatch = Partial<
  Pick<TemplateExerciseInput, 'targetSets' | 'targetReps' | 'restSeconds'>
>;

export type CreateTemplateAction =
  | { type: 'SET_NAME'; name: string }
  | { type: 'SET_ERROR'; error: string | null }
  | { type: 'SUBMIT_START' }
  | { type: 'SUBMIT_ERROR'; error: string }
  | { type: 'OPEN_PICKER' }
  | { type: 'CLOSE_PICKER' }
  | { type: 'TOGGLE_KEEP_PICKER_OPEN' }
  | { type: 'SET_EXERCISE_SEARCH'; search: string }
  | { type: 'SET_MUSCLE_FILTER'; muscle: string }
  | { type: 'SET_ALL_EXERCISES'; exercises: PersonalExercise[] }
  | { type: 'ADD_EXERCISE'; exercise: PersonalExercise }
  | { type: 'REMOVE_EXERCISE'; clientId: string }
  | { type: 'UPDATE_EXERCISE'; clientId: string; patch: ExerciseNumericPatch }
  | { type: 'MOVE_EXERCISE'; index: number; direction: -1 | 1 };

function toDraft(template?: WorkoutTemplate): DraftTemplateExercise[] {
  return (template?.exercises ?? []).map((ex) => ({
    clientId: crypto.randomUUID(),
    exerciseId: ex.exerciseId,
    exerciseName: ex.exerciseName,
    targetMuscle: ex.targetMuscle,
    targetSets: ex.targetSets,
    targetReps: ex.targetReps,
    restSeconds: ex.restSeconds,
    ...(ex.muscleGroup ? { muscleGroup: ex.muscleGroup } : {}),
    ...(ex.targetWeight != null ? { targetWeight: ex.targetWeight } : {}),
    ...(ex.notes ? { notes: ex.notes } : {}),
    ...(ex.tempo ? { tempo: ex.tempo } : {}),
    ...(ex.sets && ex.sets.length > 0
      ? { sets: ex.sets.map((s) => ({ reps: s.reps, weight: s.weight })) }
      : {}),
    ...(ex.programExtras ? { programExtras: ex.programExtras } : {}),
    ...(ex.targetDurationSec ? { targetDurationSec: ex.targetDurationSec } : {}),
    ...(ex.targetDistanceKm ? { targetDistanceKm: ex.targetDistanceKm } : {}),
  }));
}

export function initCreateTemplateState(template?: WorkoutTemplate): CreateTemplateState {
  return {
    name: template?.name ?? '',
    isSubmitting: false,
    error: null,
    exercises: toDraft(template),
    showExercisePicker: false,
    keepPickerOpen: false,
    exerciseSearch: '',
    muscleFilter: 'all',
    allExercises: [],
  };
}

export function clampInt(raw: string, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function estimateTemplateMinutes(exercises: readonly DraftTemplateExercise[]): number {
  if (exercises.length === 0) return 0;
  let totalSets = 0;
  let totalRestTime = 0;
  for (const ex of exercises) {
    totalSets += ex.targetSets;
    totalRestTime += Math.max(0, ex.targetSets - 1) * ex.restSeconds;
  }
  const avgSetTime = 45;
  const transitionTime = exercises.length * 60;
  return Math.round((totalSets * avgSetTime + totalRestTime + transitionTime) / 60);
}

function applyExercisePatch(
  ex: DraftTemplateExercise,
  patch: ExerciseNumericPatch
): DraftTemplateExercise {
  const next: DraftTemplateExercise = { ...ex, ...patch };
  // Keep stored per-set weights/reps in sync when targetSets or targetReps is edited.
  if (next.sets && next.sets.length > 0) {
    let nextSets = next.sets.map((s) => ({
      weight: s.weight,
      reps: patch.targetReps !== undefined ? patch.targetReps : s.reps,
    }));
    if (patch.targetSets !== undefined && patch.targetSets !== nextSets.length) {
      if (patch.targetSets < nextSets.length) {
        nextSets = nextSets.slice(0, patch.targetSets);
      } else {
        const tail = nextSets[nextSets.length - 1];
        const padWeight = tail?.weight ?? next.targetWeight ?? 0;
        const padReps = next.targetReps;
        while (nextSets.length < patch.targetSets) {
          nextSets.push({ reps: padReps, weight: padWeight });
        }
      }
    }
    next.sets = nextSets;
  }
  return next;
}

export function createTemplateReducer(
  state: CreateTemplateState,
  action: CreateTemplateAction
): CreateTemplateState {
  switch (action.type) {
    case 'SET_NAME':
      return { ...state, name: action.name };
    case 'SET_ERROR':
      return { ...state, error: action.error };
    case 'SUBMIT_START':
      return { ...state, isSubmitting: true, error: null };
    case 'SUBMIT_ERROR':
      return { ...state, isSubmitting: false, error: action.error };
    case 'OPEN_PICKER':
      return { ...state, showExercisePicker: true };
    case 'CLOSE_PICKER':
      return {
        ...state,
        showExercisePicker: false,
        exerciseSearch: '',
        muscleFilter: 'all',
      };
    case 'TOGGLE_KEEP_PICKER_OPEN':
      return { ...state, keepPickerOpen: !state.keepPickerOpen };
    case 'SET_EXERCISE_SEARCH':
      return { ...state, exerciseSearch: action.search };
    case 'SET_MUSCLE_FILTER':
      return { ...state, muscleFilter: action.muscle };
    case 'SET_ALL_EXERCISES':
      return { ...state, allExercises: action.exercises };
    case 'ADD_EXERCISE': {
      const exercise = action.exercise;
      const exName = exercise.name || 'תרגיל';
      const nextExercises: DraftTemplateExercise[] = [
        ...state.exercises,
        {
          clientId: crypto.randomUUID(),
          exerciseId: exercise.id,
          exerciseName: exName,
          targetMuscle: exercise.targetMuscle ?? exercise.muscleGroup ?? '',
          targetSets: exercise.defaultSets ?? 3,
          targetReps: isCardioExercise(exercise) ? 0 : 10,
          restSeconds: exercise.defaultRestTime ?? 60,
        },
      ];
      if (state.keepPickerOpen) {
        return { ...state, exercises: nextExercises };
      }
      return {
        ...state,
        exercises: nextExercises,
        showExercisePicker: false,
        exerciseSearch: '',
        muscleFilter: 'all',
      };
    }
    case 'REMOVE_EXERCISE':
      return {
        ...state,
        exercises: state.exercises.filter((ex) => ex.clientId !== action.clientId),
      };
    case 'UPDATE_EXERCISE':
      return {
        ...state,
        exercises: state.exercises.map((ex) =>
          ex.clientId === action.clientId ? applyExercisePatch(ex, action.patch) : ex
        ),
      };
    case 'MOVE_EXERCISE': {
      const target = action.index + action.direction;
      if (target < 0 || target >= state.exercises.length) return state;
      const next = [...state.exercises];
      const curr = next[action.index];
      const swap = next[target];
      if (!curr || !swap) return state;
      next[action.index] = swap;
      next[target] = curr;
      return { ...state, exercises: next };
    }
  }
}
