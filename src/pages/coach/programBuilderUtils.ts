// ============================================================================
// Pure types, constants, and helpers for coach ProgramBuilder
// ============================================================================

import type { WorkoutTemplate, WorkoutTemplateExercise } from '../../types';
import type { CoachProgramTemplate, ProgramTemplateDay } from '../../types/coach';
import { cardioActivityConfig } from '../../utils/cardio/activities';
import { resolveCardioActivity } from '../../utils/cardio/session';

export interface ProgramExercise {
  /** Stable client-only key for React list reconciliation. */
  id: string;
  exerciseName: string;
  /** Canonical library id when the name matches a known exercise, else ''. */
  exerciseId: string;
  targetMuscle: string;
  /** Raw string while editing — empties are allowed mid-edit; coerced in buildTemplate/validation. */
  sets: string;
  reps: string;
  /** Strength rows: optional prescribed load in kg. Blank = the trainee decides. */
  weight?: string;
  /** Cardio rows (treadmill, run…): target minutes / km replace sets × reps. */
  minutes?: string;
  km?: string;
}

/**
 * A library-template row as this builder writes it: the shared shape plus the
 * optional prescribed load (kg). `coach_program_templates.days` is a JSON
 * column, so the extra key round-trips as-is.
 */
export type LibraryTemplateRow = ProgramTemplateDay['exercises'][number] & { weight?: number };

/** The prescribed load stored on a saved library row, if it has a usable one. */
export const libraryRowWeight = (
  row: ProgramTemplateDay['exercises'][number]
): number | undefined =>
  'weight' in row && typeof row.weight === 'number' && Number.isFinite(row.weight) && row.weight > 0
    ? row.weight
    : undefined;

export interface ProgramDay {
  /** Stable client-only key for React list reconciliation. */
  id: string;
  name: string;
  exercises: ProgramExercise[];
}

export const DEFAULT_SETS = '3';
export const DEFAULT_REPS = '10';
/** Floor applied when a raw sets/reps field is blank or non-positive at build time. */
export const MIN_COUNT = 1;
/** Scheduling step bounds — how many consecutive weeks a program may be placed for. */
export const MIN_SCHEDULE_WEEKS = 1;
export const MAX_SCHEDULE_WEEKS = 12;
export const DEFAULT_SCHEDULE_WEEKS = '4';
export const DAYS_PER_WEEK = 7;

/** Hebrew weekday chips (Sunday = 0 … Saturday = 6). */
export const WEEKDAY_CHIPS: readonly { value: number; short: string; full: string }[] = [
  { value: 0, short: 'א׳', full: 'ראשון' },
  { value: 1, short: 'ב׳', full: 'שני' },
  { value: 2, short: 'ג׳', full: 'שלישי' },
  { value: 3, short: 'ד׳', full: 'רביעי' },
  { value: 4, short: 'ה׳', full: 'חמישי' },
  { value: 5, short: 'ו׳', full: 'שישי' },
  { value: 6, short: 'ש׳', full: 'שבת' },
];

let rowIdSeq = 0;

export const nextRowId = (prefix: string): string => `${prefix}-${++rowIdSeq}`;

export const makeBlankExercise = (): ProgramExercise => ({
  id: nextRowId('ex'),
  exerciseName: '',
  exerciseId: '',
  targetMuscle: '',
  sets: DEFAULT_SETS,
  reps: DEFAULT_REPS,
});

export const makeBlankDay = (name: string): ProgramDay => ({
  id: nextRowId('day'),
  name,
  exercises: [],
});

export const freshDays = (): ProgramDay[] => [makeBlankDay('יום A')];

/**
 * Sensible default weekday offsets (0=Sun…6=Sat) so 3-day splits land on
 * Sun/Tue/Thu with recovery gaps instead of consecutive Sun/Mon/Tue.
 */
export function defaultWeekdaysForCount(count: number): number[] {
  if (count === 1) return [0];
  if (count === 2) return [0, 3];
  if (count === 3) return [0, 2, 4];
  if (count === 4) return [0, 1, 3, 4];
  if (count === 5) return [0, 1, 2, 3, 4];
  if (count === 6) return [0, 1, 2, 3, 4, 5];
  return Array.from({ length: count }, (_, i) => i % DAYS_PER_WEEK);
}

/** Build a local YYYY-MM-DD string without UTC conversion (avoids timezone bug). */
export const toLocalDateStr = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/** Add `days` whole days to a YYYY-MM-DD string (local calendar math). */
export const addDaysStr = (dateStr: string, days: number): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  base.setDate(base.getDate() + days);
  return toLocalDateStr(base);
};

/** The next Sunday strictly after today — the default week-start for scheduling. */
export const nextSundayStr = (now: Date = new Date()): string => {
  const d = new Date(now);
  d.setDate(d.getDate() + ((DAYS_PER_WEEK - d.getDay()) % DAYS_PER_WEEK || DAYS_PER_WEEK));
  return toLocalDateStr(d);
};

/** Coerce a raw sets/reps string to a positive integer, falling back to a floor. */
export const toCount = (raw: string): number => {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : MIN_COUNT;
};

/** A cardio row's optional target: positive number, else undefined. */
export const toTarget = (raw: string | undefined): number | undefined => {
  const n = Number((raw ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export const isCardioRow = (ex: { exerciseName: string }): boolean =>
  resolveCardioActivity({ exerciseName: ex.exerciseName.trim() }) !== null;

/** Swim and row distances are typed in metres, everything else in km. */
export const rowInMetres = (exerciseName: string): boolean => {
  const activity = resolveCardioActivity({ exerciseName: exerciseName.trim() });
  return activity !== null && cardioActivityConfig(activity).distanceUnit === 'm';
};

/** The row's typed distance (km or m) → km. */
export const rowDistanceKm = (ex: { exerciseName: string; km?: string }): number | undefined => {
  const typed = toTarget(ex.km);
  if (typed === undefined) return undefined;
  return rowInMetres(ex.exerciseName) ? typed / 1000 : typed;
};

/** Stored km → the text the row shows (metres for swim / row). */
export const rowDistanceText = (exerciseName: string, km: number | undefined): string => {
  if (!km) return '';
  return rowInMetres(exerciseName) ? String(Math.round(km * 1000)) : String(km);
};

/** Immutably swap two items in an array; returns the same array reference when out of range. */
export const swap = <T>(items: T[], a: number, b: number): T[] => {
  if (a < 0 || b < 0 || a >= items.length || b >= items.length) return items;
  const next = [...items];
  const tmp = next[a];
  next[a] = next[b] as T;
  next[b] = tmp as T;
  return next;
};

/** Map a saved library template's days into the builder's editable string shape. */
export function templateToEditableDays(tpl: CoachProgramTemplate): ProgramDay[] {
  if (tpl.days.length === 0) return freshDays();
  return tpl.days.map((day) => ({
    id: nextRowId('day'),
    name: day.name,
    exercises: day.exercises.map((ex) => ({
      id: nextRowId('ex'),
      exerciseName: ex.exerciseName,
      exerciseId: ex.exerciseId,
      targetMuscle: ex.targetMuscle,
      sets: String(ex.sets),
      reps: String(ex.reps),
      weight: String(libraryRowWeight(ex) ?? ''),
      minutes: ex.minutes ? String(ex.minutes) : '',
      km: rowDistanceText(ex.exerciseName, ex.km),
    })),
  }));
}

/** Single-pass validation summary for builder days. */
export function validateProgramDays(days: readonly ProgramDay[]): {
  canAssign: boolean;
  canSaveLibrary: boolean;
  firstInvalidDay: number | null;
  hasExercises: boolean;
} {
  let firstInvalidDay: number | null = null;
  let canSaveLibrary = false;
  let hasExercises = false;
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    if (!day) continue;
    if (day.exercises.length > 0) hasExercises = true;
    let dayHasNamed = false;
    for (const ex of day.exercises) {
      if (ex.exerciseName.trim().length > 0) {
        dayHasNamed = true;
        canSaveLibrary = true;
        break;
      }
    }
    if (firstInvalidDay === null && (day.name.trim().length === 0 || !dayHasNamed)) {
      firstInvalidDay = i;
    }
  }
  return {
    canAssign: days.length > 0 && firstInvalidDay === null,
    canSaveLibrary,
    firstInvalidDay,
    hasExercises,
  };
}

/** Convert an editable day into a persisted trainee WorkoutTemplate. */
export function buildTemplate(
  day: ProgramDay,
  programName: string,
  stableId?: string
): WorkoutTemplate {
  const exercises: WorkoutTemplateExercise[] = [];
  for (const ex of day.exercises) {
    const trimmed = ex.exerciseName.trim();
    if (!trimmed) continue;
    const order = exercises.length;
    if (isCardioRow(ex)) {
      const minutes = toTarget(ex.minutes);
      const km = rowDistanceKm(ex);
      exercises.push({
        id: crypto.randomUUID(),
        exerciseId: ex.exerciseId ?? '',
        exerciseName: trimmed,
        targetMuscle: ex.targetMuscle ?? '',
        targetSets: 1,
        targetReps: 0,
        targetWeight: null,
        restSeconds: 0,
        order,
        notes: '',
        sets: [{ reps: 0, weight: 0 }],
        ...(minutes ? { targetDurationSec: Math.round(minutes * 60) } : {}),
        ...(km ? { targetDistanceKm: km } : {}),
      });
    } else {
      const setCount = toCount(ex.sets);
      const repCount = toCount(ex.reps);
      const weight = toTarget(ex.weight);
      exercises.push({
        id: crypto.randomUUID(),
        exerciseId: ex.exerciseId ?? '',
        exerciseName: trimmed,
        targetMuscle: ex.targetMuscle ?? '',
        targetSets: setCount,
        targetReps: repCount,
        targetWeight: weight ?? null,
        restSeconds: 60,
        order,
        notes: '',
        sets: Array.from({ length: setCount }, () => ({ reps: repCount, weight: weight ?? 0 })),
      });
    }
  }
  const nowIso = new Date().toISOString();
  return {
    id: stableId ?? crypto.randomUUID(),
    name: day.name,
    description: programName || '',
    exercises,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
  };
}

/** Coerce editable days to persisted ProgramTemplateDay rows in a single pass. */
export function toTemplateDays(days: readonly ProgramDay[]): ProgramTemplateDay[] {
  return days.map((day) => {
    const exercises: LibraryTemplateRow[] = [];
    for (const ex of day.exercises) {
      const trimmed = ex.exerciseName.trim();
      if (!trimmed) continue;
      const cardio = isCardioRow(ex);
      const minutes = cardio ? toTarget(ex.minutes) : undefined;
      const km = cardio ? rowDistanceKm(ex) : undefined;
      const weight = !cardio ? toTarget(ex.weight) : undefined;
      exercises.push({
        exerciseName: trimmed,
        exerciseId: ex.exerciseId,
        targetMuscle: ex.targetMuscle,
        sets: toCount(ex.sets),
        reps: toCount(ex.reps),
        ...(minutes ? { minutes } : {}),
        ...(km ? { km } : {}),
        ...(weight ? { weight } : {}),
      });
    }
    return { name: day.name, exercises };
  });
}
