import { memo, useCallback, useMemo, useRef } from 'react';
import type { Exercise, SetTechnique, WorkoutSet } from '../../../types';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { DesktopSetRow } from './desktopTable/DesktopSetRow';
import { DesktopSetTableFooter } from './desktopTable/DesktopSetTableFooter';
import { DesktopSetTableHeader } from './desktopTable/DesktopSetTableHeader';
import {
  EMPTY_SETS,
  buildDesktopSetRows,
  computeExerciseVolume,
  getMinWarmupWeight,
  getNextTechniqueUpdates,
  parseNumericField,
} from './desktopTable/desktopSetTableUtils';
import { useJustCompletedSets } from './setTimeline/useJustCompletedSets';

export interface DesktopSetTableProps {
  exercise: Exercise;
  activeSetIndex: number;
  previousSets?: WorkoutSet[];
  weightIncrement: number;
  isExerciseComplete: boolean;
  showLoadColumn: boolean;
  /** Optional suggested working weight (progression target) so warmup ramp works before set 1 is typed. */
  suggestedWeight?: number;
  /** Optional resolved equipment key for barbell warmup threshold. */
  equipment?: string;
  onUpdateActiveSet: (field: 'weight' | 'reps', value: number) => void;
  onEditSet: (setIndex: number, updates: Partial<WorkoutSet>) => void;
  onCompleteActiveSet: () => void;
  onAddSet?: () => void;
  onDeleteSet?: (setIndex: number) => void;
  onUndo?: () => void;
  onSkipSet?: () => void;
  onToggleTechnique?: (technique: SetTechnique, value: boolean) => void;
  onAddWarmupRamp?: (workingWeight: number) => void;
}

/**
 * Full-width keyboard-first live set table for desktop active workouts (>= 1024px).
 * Displays all sets of the current exercise at once so lifters can type weights,
 * reps, and RPE directly with Tab/Enter, click previous values to copy them,
 * mark warmup/drop/failure tags, and edit completed sets inline without opening modals.
 */
export const DesktopSetTable = memo(function DesktopSetTable({
  exercise,
  activeSetIndex,
  previousSets,
  weightIncrement,
  isExerciseComplete,
  showLoadColumn,
  suggestedWeight,
  equipment,
  onUpdateActiveSet,
  onEditSet,
  onCompleteActiveSet,
  onAddSet,
  onDeleteSet,
  onUndo,
  onSkipSet,
  onToggleTechnique,
  onAddWarmupRamp,
}: DesktopSetTableProps) {
  const sets = exercise.sets ?? EMPTY_SETS;
  const repsRefs = useRef<Array<HTMLInputElement | null>>([]);
  const justCompletedKeys = useJustCompletedSets(exercise.id, sets, false);

  const activeSet = sets[activeSetIndex];
  const completedCount = useMemo(() => sets.filter((s) => s.completedAt).length, [sets]);
  const exerciseVolume = useMemo(() => computeExerciseVolume(sets), [sets]);

  // Previous working sets only (guards against legacy warmups/skipped sets so
  // working set #1 always aligns with previous working set #1 — WS-CRIT-04).
  const workingPreviousSets = useMemo(
    () => previousSets?.filter((s) => !s.isWarmup && !s.skipped),
    [previousSets]
  );
  const rows = useMemo(
    () => buildDesktopSetRows(sets, workingPreviousSets),
    [sets, workingPreviousSets]
  );

  const hasWarmups = useMemo(() => sets.some((s) => s.isWarmup), [sets]);
  const effectiveWorkingWeight =
    (activeSet?.weight ?? 0) || suggestedWeight || workingPreviousSets?.[0]?.weight || 0;
  const minWarmupWeight = getMinWarmupWeight(exercise.name, equipment ?? exercise.equipment);
  const canShowWarmupRamp =
    Boolean(onAddWarmupRamp) &&
    !isExerciseComplete &&
    !hasWarmups &&
    effectiveWorkingWeight >= minWarmupWeight;

  const handleRegisterRepsRef = useCallback((idx: number, el: HTMLInputElement | null) => {
    repsRefs.current[idx] = el;
  }, []);

  const handleFocusReps = useCallback((idx: number) => {
    repsRefs.current[idx]?.focus();
    repsRefs.current[idx]?.select();
  }, []);

  const handleFieldChange = useCallback(
    (setIdx: number, field: 'weight' | 'reps', rawValue: string) => {
      const safeVal = parseNumericField(rawValue);
      if (setIdx === activeSetIndex && !sets[setIdx]?.completedAt) {
        onUpdateActiveSet(field, safeVal);
      } else {
        onEditSet(setIdx, { [field]: safeVal });
      }
    },
    [activeSetIndex, sets, onUpdateActiveSet, onEditSet]
  );

  const handleCopyPrevious = useCallback(
    (setIdx: number, prev: WorkoutSet) => {
      const updates: Partial<WorkoutSet> = {};
      if (typeof prev.weight === 'number' && prev.weight > 0) updates.weight = prev.weight;
      if (typeof prev.reps === 'number' && prev.reps > 0) updates.reps = prev.reps;
      if (Object.keys(updates).length === 0) return;

      if (setIdx === activeSetIndex && !sets[setIdx]?.completedAt) {
        if (updates.weight !== undefined) onUpdateActiveSet('weight', updates.weight);
        if (updates.reps !== undefined) onUpdateActiveSet('reps', updates.reps);
      } else {
        onEditSet(setIdx, updates);
      }
    },
    [activeSetIndex, sets, onUpdateActiveSet, onEditSet]
  );

  const handleCycleBadge = useCallback(
    (setIdx: number, s: WorkoutSet) => {
      if (setIdx === activeSetIndex && onToggleTechnique && !s.completedAt) {
        if (s.isWarmup) {
          onToggleTechnique('warmup', false);
          onToggleTechnique('dropSet', true);
        } else if (s.isDropSet) {
          onToggleTechnique('dropSet', false);
          onToggleTechnique('failure', true);
        } else if (s.isFailure) {
          onToggleTechnique('failure', false);
        } else {
          onToggleTechnique('warmup', true);
        }
        return;
      }
      onEditSet(setIdx, getNextTechniqueUpdates(s));
    },
    [activeSetIndex, onToggleTechnique, onEditSet]
  );

  const handleEditRpe = useCallback(
    (setIdx: number, rpe: number | null) => {
      onEditSet(setIdx, { rpe });
    },
    [onEditSet]
  );

  return (
    <div
      className="flex flex-col gap-3"
      style={{
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        boxShadow: 'var(--shadow-card)',
        overflow: 'hidden',
      }}
    >
      <div className="overflow-x-auto">
        <table
          className="w-full border-collapse"
          aria-label={`טבלת סטים עבור ${splitExerciseName(exercise.name).primary}`}
        >
          <DesktopSetTableHeader showLoadColumn={showLoadColumn} />
          <tbody>
            {rows.map((meta) => {
              const isActive = !isExerciseComplete && meta.index === activeSetIndex;
              const isCompleted = Boolean(meta.set.completedAt);
              const rowStatus = isCompleted ? 'completed' : isActive ? 'active' : 'pending';
              return (
                <DesktopSetRow
                  key={meta.setKey}
                  meta={meta}
                  totalRows={rows.length}
                  rowStatus={rowStatus}
                  weightIncrement={weightIncrement}
                  showLoadColumn={showLoadColumn}
                  isJustCompleted={isCompleted && justCompletedKeys.has(meta.setKey)}
                  onRegisterRepsRef={handleRegisterRepsRef}
                  onFocusReps={handleFocusReps}
                  onFieldChange={handleFieldChange}
                  onCopyPrevious={handleCopyPrevious}
                  onCycleBadge={handleCycleBadge}
                  onEditRpe={handleEditRpe}
                  onCompleteActiveSet={onCompleteActiveSet}
                  onDeleteSet={onDeleteSet}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      <DesktopSetTableFooter
        exerciseVolume={exerciseVolume}
        warmupWorkingWeight={canShowWarmupRamp ? effectiveWorkingWeight : undefined}
        onAddSet={onAddSet}
        onAddWarmupRamp={canShowWarmupRamp ? onAddWarmupRamp : undefined}
        onSkipWarmup={activeSet?.isWarmup && !isExerciseComplete ? onSkipSet : undefined}
        onUndo={completedCount > 0 ? onUndo : undefined}
      />
    </div>
  );
});

export default DesktopSetTable;
