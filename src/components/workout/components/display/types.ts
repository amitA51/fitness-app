// Shared prop contracts for ExerciseDisplay and its decomposed sub-modules.

import type { Exercise, RpeTag, SetSegment, SetTechnique, WorkoutSet } from '../../../../types';
import type { IntervalResult } from '../../core/intervalTimer';
import type { SupersetGroup, SwapLibraryMeta } from '../../core/workoutTypes';

export interface ExerciseDisplayProps {
  exercise: Exercise;
  displaySetIndex: number;
  currentSet: WorkoutSet;
  prInfo: string;
  onUpdateSet: (field: 'weight' | 'reps', value: number) => void;
  onCompleteSet: () => void;
  onAddSet?: (() => void) | undefined;
  onNextExercise?: (() => void) | undefined;
  hasNextExercise?: boolean | undefined;
  onOpenNumpad: (target: 'weight' | 'reps') => void;
  onRenameExercise?: ((name: string) => void) | undefined;
  onEditSet?: ((setIndex: number, updates: Partial<WorkoutSet>) => void) | undefined;
  nameSuggestions?: string[] | undefined;
  onUpdateRPE?: ((rpe: number | null) => void) | undefined;
  onUpdateRpeTag?: ((tag: RpeTag | null) => void) | undefined;
  onUndo?: (() => void) | undefined;
  /** Skip the active set (warmup opt-out): no rest, no logged volume. */
  onSkipSet?: (() => void) | undefined;
  /** Replace the per-weight legs of a set (drop set / weight changed mid-set). */
  onUpdateSetSegments?: ((setIndex: number, segments: SetSegment[]) => void) | undefined;
  showGhostValues?: boolean | undefined;
  enableQuickWeightButtons?: boolean | undefined;
  enableQuickRepsButtons?: boolean | undefined;
  /** User-configured quick +/- weight step (kg). Same contract as WorkoutPlanScreen. */
  weightIncrement?: number | undefined;
  showVolumePreview?: boolean | undefined;
  supersetGroups?: SupersetGroup[] | undefined;
  onCreateSuperset?: ((exerciseId: string) => void) | undefined;
  onRemoveSuperset?: ((exerciseId: string) => void) | undefined;
  onToggleTechnique?: ((technique: SetTechnique, value: boolean) => void) | undefined;
  onOpenPlateCalc?: (() => void) | undefined;
  /** Insert the auto warm-up ramp (40/60/80%) before this exercise's working sets. */
  onAddWarmupRamp?: ((workingWeight: number) => void) | undefined;
  /** Swap the live exercise's movement for a chosen alternative (bilingual label).
      A library swap also passes the chosen movement's catalog metadata so the
      muscle map, equipment badge and tutorial follow the new movement. Preset
      swaps pass only the name and keep the original targeting. */
  onSwapExercise?:
    | ((exerciseId: string, newName: string, libraryMeta?: SwapLibraryMeta) => void)
    | undefined;
  /** Open the AI coach / exercise guide (surfaced beside the note at the top). */
  onOpenAICoach?: (() => void) | undefined;
  /**
   * Catalogue equipment key for the exercise, resolved by the parent from the
   * exercise library when the live exercise carries none (template-loaded
   * exercises do not). Sets the progression chip's step and loadable grid.
   */
  equipment?: string | undefined;
  /** Log a finished interval-timer block into the workout. Enables the timer tool. */
  onLogInterval?: ((result: IntervalResult) => void) | undefined;
  /** Delete a specific set row by index (used by the desktop inline set table). */
  onDeleteSet?: ((setIndex: number) => void) | undefined;
}
