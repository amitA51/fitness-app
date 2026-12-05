// ============================================================================
// Pure types, constants, and helpers for coach ProgramBuilder
// ============================================================================

import type { ProgramTemplateDay } from '../../types/coach';
import { cardioActivityConfig, resolveCardioActivity } from '../../utils/cardio';

export interface ProgramExercise {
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

export const freshDays = (): ProgramDay[] => [{ name: 'יום A', exercises: [] }];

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
