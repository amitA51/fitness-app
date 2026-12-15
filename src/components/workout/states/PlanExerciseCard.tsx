// PlanExerciseCard — single exercise planning card inside WorkoutPlanScreen.

import {
  ArrowDown as ArrowDownIcon,
  ArrowUp as ArrowUpIcon,
  Plus as PlusIcon,
  Trash2 as TrashIcon,
  Wand2 as WandIcon,
} from 'lucide-react';
import type React from 'react';
import { translateMuscle } from '../../../constants/muscleNames';
import type { ActiveExercise } from '../../../types';
import PlanSetRow from '../components/PlanSetRow';
import { splitExerciseName } from '../core/exerciseDisplayName';

// Shared grid template so card column headers line up with PlanSetRow cells.
const SET_GRID = '28px 1fr 1fr 32px';

interface PreviousSetSnapshot {
  weight?: number;
  reps?: number;
}

export interface PlanExerciseCardProps {
  exercise: ActiveExercise;
  exerciseIndex: number;
  totalExercises: number;
  weightIncrement: number;
  showGhostValues: boolean;
  previousSets?: readonly PreviousSetSnapshot[];
  onUpdateSet: (exIdx: number, setIdx: number, field: 'weight' | 'reps', value: number) => void;
  onAddSet: (exIdx: number) => void;
  onRemoveSet: (exIdx: number, setIdx: number) => void;
  onMoveExercise: (exIdx: number, direction: -1 | 1) => void;
  onRemoveExercise: (exIdx: number) => void;
  onFillFromPrevious: (exIdx: number) => void;
}

export const PlanExerciseCard: React.FC<PlanExerciseCardProps> = ({
  exercise,
  exerciseIndex,
  totalExercises,
  weightIncrement,
  showGhostValues,
  previousSets,
  onUpdateSet,
  onAddSet,
  onRemoveSet,
  onMoveExercise,
  onRemoveExercise,
  onFillFromPrevious,
}) => {
  const sets = exercise.sets ?? [];
  const hasPrevious = Boolean(previousSets?.length);
  const displayName = splitExerciseName(exercise.name).primary || 'תרגיל ללא שם';

  return (
    <div
      className="px-3.5 pt-3.5 pb-3"
      style={{
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: '20px 14px 20px 14px',
        boxShadow: 'var(--shadow-card), inset 0 1px 0 var(--fs-surface-shine-subtle)',
      }}
    >
      {/* Card header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex items-start gap-2.5">
          <div
            className="size-7 rounded-[9px] flex items-center justify-center shrink-0 font-bold text-[13px]"
            style={{
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
              fontFamily: 'var(--font-display)',
            }}
            aria-hidden="true"
          >
            {exerciseIndex + 1}
          </div>
          <div className="min-w-0">
            <p
              className="truncate font-bold text-base leading-tight"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
            >
              {displayName}
            </p>
            {exercise.muscleGroup && (
              <span
                className="inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-semibold"
                style={{
                  fontFamily: 'var(--font-body)',
                  background: 'var(--fs-surface-2)',
                  color: 'var(--fs-muted)',
                }}
              >
                {translateMuscle(exercise.muscleGroup)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {totalExercises > 1 && (
            <>
              <button
                type="button"
                onClick={() => onMoveExercise(exerciseIndex, -1)}
                disabled={exerciseIndex === 0}
                aria-label={`הזזת ${displayName} למעלה`}
                className="size-11 flex items-center justify-center cursor-pointer focus-ring rounded-xl hover:bg-[var(--fs-surface-2)] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                style={{ color: 'var(--fs-muted)' }}
              >
                <ArrowUpIcon aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => onMoveExercise(exerciseIndex, 1)}
                disabled={exerciseIndex === totalExercises - 1}
                aria-label={`הזזת ${displayName} למטה`}
                className="size-11 flex items-center justify-center cursor-pointer focus-ring rounded-xl hover:bg-[var(--fs-surface-2)] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                style={{ color: 'var(--fs-muted)' }}
              >
                <ArrowDownIcon aria-hidden="true" className="size-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onRemoveExercise(exerciseIndex)}
            aria-label={`הסרת ${displayName} מהתוכנית`}
            className="size-11 flex items-center justify-center shrink-0 cursor-pointer focus-ring rounded-xl hover:bg-[var(--fs-surface-2)] transition-colors"
            style={{ color: 'var(--fs-muted)' }}
          >
            <TrashIcon aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      {/* Column labels */}
      <div className="grid mt-2 mb-1 gap-2" style={{ gridTemplateColumns: SET_GRID }}>
        <span />
        <span
          className="text-center text-xs font-semibold tracking-[-0.01em]"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          משקל (ק״ג)
        </span>
        <span
          className="text-center text-xs font-semibold tracking-[-0.01em]"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          חזרות
        </span>
        <span />
      </div>

      {sets.map((s, setIdx) => {
        const ghostWeight = showGhostValues ? previousSets?.[setIdx]?.weight : undefined;
        const ghostReps = showGhostValues ? previousSets?.[setIdx]?.reps : undefined;
        return (
          <PlanSetRow
            key={s.id}
            index={setIdx}
            weight={s.weight}
            reps={s.reps}
            weightIncrement={weightIncrement}
            {...(ghostWeight !== undefined ? { ghostWeight } : {})}
            {...(ghostReps !== undefined ? { ghostReps } : {})}
            canRemove={sets.length > 1}
            onChange={(field, value) => onUpdateSet(exerciseIndex, setIdx, field, value)}
            onRemove={() => onRemoveSet(exerciseIndex, setIdx)}
          />
        );
      })}

      {/* Per-card actions */}
      <div className="flex items-center gap-2 mt-2.5">
        <button
          type="button"
          onClick={() => onAddSet(exerciseIndex)}
          className="flex-1 min-h-11 px-3 py-2 rounded-full flex items-center justify-center gap-1.5 text-[13px] font-bold cursor-pointer focus-ring transition-[background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.98]"
          style={{
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-heading)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <PlusIcon aria-hidden="true" className="size-3.5" />
          הוספת סט
        </button>

        {hasPrevious && (
          <button
            type="button"
            onClick={() => onFillFromPrevious(exerciseIndex)}
            className="min-h-11 px-3 py-2 rounded-full flex items-center justify-center gap-1.5 text-[13px] font-bold cursor-pointer focus-ring transition-[background-color,transform] duration-150 active:scale-[0.98]"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 10%, transparent)',
              color: 'var(--fs-accent-text)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 40%, transparent)',
              fontFamily: 'var(--font-body)',
            }}
            aria-label={`מילוי מהקודם: משקל וחזרות של ${displayName}`}
          >
            <WandIcon aria-hidden="true" className="size-3.5" />
            מילוי מהקודם
          </button>
        )}
      </div>
    </div>
  );
};
