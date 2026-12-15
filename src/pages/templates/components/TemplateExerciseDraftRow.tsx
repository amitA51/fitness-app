import { m } from 'framer-motion';
import { ArrowDown, ArrowUp, Dumbbell, X } from 'lucide-react';
import { memo } from 'react';
import { splitExerciseName } from '../../../components/workout/core/exerciseDisplayName';
import { isCardioExercise } from '../../../utils/cardio/session';
import type { DraftTemplateExercise } from '../types';
import { type ExerciseNumericPatch, clampInt } from './createTemplateState';
import '../templates.css';

interface TemplateExerciseDraftRowProps {
  exercise: DraftTemplateExercise;
  index: number;
  totalCount: number;
  reduceMotion: boolean;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (clientId: string) => void;
  onUpdate: (clientId: string, patch: ExerciseNumericPatch) => void;
}

export const TemplateExerciseDraftRow = memo(function TemplateExerciseDraftRow({
  exercise,
  index,
  totalCount,
  reduceMotion,
  onMove,
  onRemove,
  onUpdate,
}: TemplateExerciseDraftRowProps) {
  const isCardio = isCardioExercise({ exerciseName: exercise.exerciseName });
  const { primary, secondary } = splitExerciseName(exercise.exerciseName);

  return (
    <m.div
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
      transition={reduceMotion ? { duration: 0 } : undefined}
      className="tpl-draft-row rounded-xl p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span
            dir="ltr"
            className="tpl-draft-index size-6 rounded-md flex items-center justify-center shrink-0 text-xs font-bold kinetic-number"
            aria-hidden="true"
          >
            {index + 1}
          </span>
          <Dumbbell size={14} className="tpl-draft-icon" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <span className="tpl-draft-name block truncate">
              <bdi>{primary}</bdi>
            </span>
            {secondary && (
              <span className="tpl-draft-subname block truncate">
                <bdi dir="ltr" lang="en">
                  {secondary}
                </bdi>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {totalCount > 1 && (
            <>
              <button
                type="button"
                onClick={() => onMove(index, -1)}
                disabled={index === 0}
                aria-label={`הזזת ${primary} למעלה`}
                className="tpl-draft-move-btn rounded-lg flex items-center justify-center focus-ring hover:bg-[var(--fs-surface-2)] disabled:opacity-30"
              >
                <ArrowUp size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onMove(index, 1)}
                disabled={index === totalCount - 1}
                aria-label={`הזזת ${primary} למטה`}
                className="tpl-draft-move-btn rounded-lg flex items-center justify-center focus-ring hover:bg-[var(--fs-surface-2)] disabled:opacity-30"
              >
                <ArrowDown size={15} aria-hidden="true" />
              </button>
            </>
          )}
          <m.button
            whileTap={reduceMotion ? undefined : { scale: 0.94 }}
            type="button"
            onClick={() => onRemove(exercise.clientId)}
            className="tpl-draft-remove-btn flex-shrink-0 rounded-lg flex items-center justify-center focus-ring"
            aria-label={`הסרת ${primary}`}
          >
            <X size={15} aria-hidden="true" />
          </m.button>
        </div>
      </div>

      {/* Inline editable prescription fields */}
      {isCardio ? (
        <div className="tpl-draft-cardio-tag text-xs px-2.5 py-1.5 rounded-lg inline-block">
          זמן ומרחק (אירובי)
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1">
            <span className="tpl-draft-field-label">סטים</span>
            <input
              type="number"
              min={1}
              max={20}
              dir="ltr"
              value={exercise.targetSets}
              aria-label={`סטים עבור ${primary}`}
              onChange={(e) =>
                onUpdate(exercise.clientId, {
                  targetSets: clampInt(e.target.value, exercise.targetSets, 1, 20),
                })
              }
              className="tpl-draft-number-input w-full text-center rounded-lg py-1.5 text-sm font-bold kinetic-number focus-ring [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="tpl-draft-field-label">חזרות</span>
            <input
              type="number"
              min={1}
              max={100}
              dir="ltr"
              value={exercise.targetReps}
              aria-label={`חזרות עבור ${primary}`}
              onChange={(e) =>
                onUpdate(exercise.clientId, {
                  targetReps: clampInt(e.target.value, exercise.targetReps, 1, 100),
                })
              }
              className="tpl-draft-number-input w-full text-center rounded-lg py-1.5 text-sm font-bold kinetic-number focus-ring [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="tpl-draft-field-label">מנוחה (שנ׳)</span>
            <input
              type="number"
              min={0}
              max={600}
              step={15}
              dir="ltr"
              value={exercise.restSeconds}
              aria-label={`מנוחה בשניות עבור ${primary}`}
              onChange={(e) =>
                onUpdate(exercise.clientId, {
                  restSeconds: clampInt(e.target.value, exercise.restSeconds, 0, 600),
                })
              }
              className="tpl-draft-number-input w-full text-center rounded-lg py-1.5 text-sm font-bold kinetic-number focus-ring [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </label>
        </div>
      )}
    </m.div>
  );
});
