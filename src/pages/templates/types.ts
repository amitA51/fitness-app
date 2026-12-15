import type { ProgramExtras } from '../../types';

export type TemplateViewMode = 'grid' | 'wallet';

export interface TemplateExerciseInput {
  exerciseId?: string;
  exerciseName: string;
  targetMuscle?: string;
  muscleGroup?: string;
  targetSets: number;
  targetReps: number;
  targetWeight?: number | null;
  restSeconds: number;
  notes?: string;
  tempo?: string;
  sets?: { reps: number; weight: number }[];
  programExtras?: ProgramExtras;
  /** Cardio prescription from a coach's program — kept through edit/save. */
  targetDurationSec?: number;
  targetDistanceKm?: number;
}

export type DraftTemplateExercise = TemplateExerciseInput & { clientId: string };
