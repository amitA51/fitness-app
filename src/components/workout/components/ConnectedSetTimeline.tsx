import { memo, useCallback, useMemo } from 'react';
import type { Exercise, WorkoutSet } from '../../../types';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { ConnectedActiveSetCard } from './setTimeline/ConnectedActiveSetCard';
import { ConnectedSetRow } from './setTimeline/ConnectedSetRow';
import { EMPTY_SETS, computeBarbellPlateLoad } from './setTimeline/connectedSetUtils';
import { useJustCompletedSets } from './setTimeline/useJustCompletedSets';

export interface ConnectedSetTimelineProps {
  exercise: Exercise;
  activeSetIndex: number;
  currentSet: WorkoutSet;
  previousSet?: WorkoutSet;
  showGhostWeight: boolean;
  showGhostReps: boolean;
  showLoadCard: boolean;
  loadOptional: boolean;
  weightIncrement: number;
  enableQuickWeightButtons: boolean;
  enableQuickRepsButtons: boolean;
  resolvedEquipment?: string;
  showCoachWeightMark?: boolean;
  onTapWeight: () => void;
  onTapReps: () => void;
  onIncrementWeight: () => void;
  onDecrementWeight: () => void;
  onIncrementReps: () => void;
  onDecrementReps: () => void;
  onCopyPreviousBoth?: () => void;
  onCommitGhostWeight?: (value: number) => void;
  onCommitGhostReps?: (value: number) => void;
  onSelectCompletedSet?: (setIndex: number) => void;
  onOpenPlateCalc?: () => void;
}

/**
 * Connected Vertical Set-Timeline Card (Active Workout — Mobile).
 * - Completed sets: check circle + vertical stem + `60 ק״ג × 10 חזרות` + set volume
 * - Current set: glowing warm-copper highlighted card with one-tap ghost "previous"
 *   commit pill (Hevy/Strong style) and >=44px tactile stepper pills for weight & reps
 * - Upcoming sets: neutral circle + target preview (full WCAG AA contrast across
 *   Fresh Steel light, Obsidian dark, and High-Contrast)
 */
export const ConnectedSetTimeline = memo(function ConnectedSetTimeline({
  exercise,
  activeSetIndex,
  currentSet,
  previousSet,
  showGhostWeight,
  showGhostReps,
  showLoadCard,
  loadOptional,
  weightIncrement,
  enableQuickWeightButtons,
  enableQuickRepsButtons,
  resolvedEquipment,
  showCoachWeightMark = false,
  onTapWeight,
  onTapReps,
  onIncrementWeight,
  onDecrementWeight,
  onIncrementReps,
  onDecrementReps,
  onCopyPreviousBoth,
  onCommitGhostWeight,
  onCommitGhostReps,
  onSelectCompletedSet,
  onOpenPlateCalc,
}: ConnectedSetTimelineProps) {
  const sets = exercise.sets ?? EMPTY_SETS;
  const justCompletedKeys = useJustCompletedSets(exercise.id, sets, true);

  const displayWeight = currentSet.weight || (showGhostWeight ? previousSet?.weight : 0) || 0;
  const isGhostW = !currentSet.weight && showGhostWeight && Boolean(previousSet?.weight);
  const displayReps = currentSet.reps || (showGhostReps ? previousSet?.reps : 0) || 0;
  const isGhostR = !currentSet.reps && showGhostReps && Boolean(previousSet?.reps);

  const prevWeight = previousSet?.weight ?? 0;
  const prevReps = previousSet?.reps ?? 0;
  const hasPrevious = Boolean(previousSet && (prevWeight > 0 || prevReps > 0));
  const canCommitPrevious = Boolean(
    hasPrevious &&
      (onCopyPreviousBoth ||
        (prevWeight > 0 && !currentSet.weight && onCommitGhostWeight) ||
        (prevReps > 0 && !currentSet.reps && onCommitGhostReps))
  );

  const handleCommitPrevious = useCallback(() => {
    if (!previousSet) return;
    if (onCopyPreviousBoth) {
      onCopyPreviousBoth();
      return;
    }
    if (prevWeight > 0 && onCommitGhostWeight) {
      onCommitGhostWeight(prevWeight);
    }
    if (prevReps > 0 && onCommitGhostReps) {
      onCommitGhostReps(prevReps);
    }
  }, [
    previousSet,
    onCopyPreviousBoth,
    prevWeight,
    onCommitGhostWeight,
    prevReps,
    onCommitGhostReps,
  ]);

  const plateLoadInfo = useMemo(
    () =>
      computeBarbellPlateLoad({
        showLoadCard,
        hasPlateCalcHandler: Boolean(onOpenPlateCalc),
        weight: currentSet.weight,
        exerciseName: exercise.name,
        resolvedEquipment,
      }),
    [showLoadCard, onOpenPlateCalc, currentSet.weight, exercise.name, resolvedEquipment]
  );

  const weightField = useMemo(
    () =>
      showLoadCard
        ? {
            currentValue: currentSet.weight || 0,
            displayValue: displayWeight,
            isGhost: isGhostW,
            enableQuickButtons: enableQuickWeightButtons,
            increment: weightIncrement,
            loadOptional,
            onTap: onTapWeight,
            onIncrement: onIncrementWeight,
            onDecrement: onDecrementWeight,
          }
        : undefined,
    [
      showLoadCard,
      currentSet.weight,
      displayWeight,
      isGhostW,
      enableQuickWeightButtons,
      weightIncrement,
      loadOptional,
      onTapWeight,
      onIncrementWeight,
      onDecrementWeight,
    ]
  );

  const repsField = useMemo(
    () => ({
      currentValue: currentSet.reps || 0,
      displayValue: displayReps,
      isGhost: isGhostR,
      enableQuickButtons: enableQuickRepsButtons,
      onTap: onTapReps,
      onIncrement: onIncrementReps,
      onDecrement: onDecrementReps,
    }),
    [
      currentSet.reps,
      displayReps,
      isGhostR,
      enableQuickRepsButtons,
      onTapReps,
      onIncrementReps,
      onDecrementReps,
    ]
  );

  if (sets.length === 0) return null;

  return (
    <section
      data-atmo="strength"
      className="set-timeline-card"
      aria-label={`ציר סטים עבור ${splitExerciseName(exercise.name).primary}`}
    >
      <div className="flex flex-col">
        {sets.map((s, idx) => {
          const isCompleted = Boolean(s.completedAt) && !s.skipped;
          const isSkipped = Boolean(s.skipped);
          const isCurrent = idx === activeSetIndex && !isCompleted && !isSkipped;
          const setKey = s.id || String(idx);

          if (isCurrent) {
            return (
              <ConnectedActiveSetCard
                key={setKey}
                set={s}
                setIndex={idx}
                previousSet={previousSet}
                weightField={weightField}
                repsField={repsField}
                showCoachWeightMark={showCoachWeightMark}
                onCommitPrevious={canCommitPrevious ? handleCommitPrevious : undefined}
                plateLoad={plateLoadInfo}
                onOpenPlateCalc={onOpenPlateCalc}
              />
            );
          }

          return (
            <ConnectedSetRow
              key={setKey}
              set={s}
              index={idx}
              totalSets={sets.length}
              status={isCompleted ? 'completed' : isSkipped ? 'skipped' : 'upcoming'}
              isJustCompleted={isCompleted && justCompletedKeys.has(setKey)}
              onSelectCompleted={onSelectCompletedSet}
            />
          );
        })}
      </div>
    </section>
  );
});

export default ConnectedSetTimeline;
