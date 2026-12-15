import { AnimatePresence, Reorder, m, useDragControls } from 'framer-motion';
import {
  Check as CheckCheckIcon,
  ChevronDown as ChevronDownIcon,
  ChevronUp as ChevronUpIcon,
  GripVertical as DragHandleIcon,
  Trash2 as TrashIcon,
} from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import { translateMuscle } from '../../../constants/muscleNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { Exercise } from '../../../types';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { SetEditRow } from './SetEditRow';

export interface ExerciseReorderItemProps {
  exercise: Exercise;
  index: number;
  originalIndex: number;
  /** Total number of items in the list — used for the reorder handle a11y label. */
  total: number;
  isActive: boolean;
  isExpanded: boolean;
  completedSets: number;
  totalSets: number;
  isDeleteConfirm: boolean;
  supersetMembership?: { groupIndex: number; position: number; total: number };
  selectMode?: boolean;
  isSelected?: boolean;
  onSelect: (index: number, id: string) => void;
  onDelete: (index: number, e: React.MouseEvent) => void;
  onToggleExpand: (index: number, e: React.MouseEvent) => void;
  /** Keyboard reorder fallback: framer-motion Reorder has no native keyboard path. */
  onMove: (index: number, direction: 'up' | 'down') => void;
  onEditSet?: (
    exerciseIndex: number,
    setIndex: number,
    updates: { weight?: number; reps?: number }
  ) => void;
  onDeleteSet?: (exerciseIndex: number, setIndex: number) => void;
}

export const ExerciseReorderItem: React.FC<ExerciseReorderItemProps> = memo(
  ({
    exercise,
    index,
    originalIndex,
    total,
    isActive,
    isExpanded,
    completedSets,
    totalSets,
    isDeleteConfirm,
    supersetMembership,
    selectMode,
    isSelected,
    onSelect,
    onDelete,
    onToggleExpand,
    onMove,
    onEditSet,
    onDeleteSet,
  }) => {
    const dragControls = useDragControls();
    const reduceMotion = useReducedMotion();
    const isComplete = completedSets === totalSets && totalSets > 0;
    const inSuperset = Boolean(supersetMembership);
    const displayName = splitExerciseName(exercise.name).primary || 'תרגיל ללא שם';

    return (
      <Reorder.Item
        value={exercise}
        dragListener={false}
        dragControls={dragControls}
        className="relative rounded-xl overflow-hidden"
        whileDrag={{
          scale: 1.02,
          boxShadow: 'var(--shadow-elevated)',
          zIndex: 50,
        }}
        layout
      >
        <div
          className="flex items-center gap-3 px-4 py-3"
          style={{
            background:
              selectMode && isSelected
                ? 'color-mix(in srgb, var(--fs-accent) 14%, transparent)'
                : isActive
                  ? 'var(--fs-surface)'
                  : 'var(--fs-surface-2)',
            border: `2px solid ${(selectMode && isSelected) || isActive || inSuperset ? 'var(--fs-accent)' : 'var(--fs-edge)'}`,
          }}
        >
          {/* Drag Handle — also the keyboard reorder control (Arrow Up/Down),
              since framer-motion Reorder offers no native keyboard path. */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              dragControls.start(e);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (index > 0) onMove(index, 'up');
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (index < total - 1) onMove(index, 'down');
              }
            }}
            aria-label={`גררו או השתמשו בחצים לשינוי סדר — תרגיל ${index + 1} מתוך ${total}`}
            className="focus-ring cursor-grab min-w-11 min-h-11 flex items-center justify-center -me-2 rounded-xl bg-transparent border-0"
            style={{ touchAction: 'none' }}
          >
            <DragHandleIcon
              aria-hidden="true"
              className="size-5 block"
              style={{ color: 'var(--fs-muted)' }}
            />
          </button>

          {/* Number */}
          <div
            className="size-8 rounded-xl flex items-center justify-center shrink-0 font-semibold text-sm"
            style={{
              background: isComplete
                ? 'color-mix(in srgb, var(--color-success) 16%, transparent)'
                : isActive
                  ? 'var(--fs-accent)'
                  : 'var(--fs-surface)',
              color: isComplete
                ? 'var(--color-success)'
                : isActive
                  ? 'var(--color-ink-on-accent)'
                  : 'var(--fs-muted)',
              fontFamily: 'var(--font-display)',
              border: `2px solid ${isComplete ? 'var(--color-success)' : isActive ? 'var(--fs-accent)' : 'var(--fs-surface-2)'}`,
            }}
          >
            {isComplete ? <CheckCheckIcon aria-hidden="true" className="size-4" /> : index + 1}
          </div>

          {/* Exercise Info */}
          <button
            type="button"
            dir="rtl"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelect(index, exercise.id);
            }}
            className="focus-ring flex-1 min-w-0 text-start bg-transparent border-0 cursor-pointer rounded-lg py-1"
          >
            <div
              className="font-semibold text-sm truncate"
              style={{
                fontFamily: 'var(--font-display)',
                color: isActive ? 'var(--fs-link)' : 'var(--fs-ink)',
              }}
            >
              {displayName}
            </div>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <span
                className="text-xs tracking-[-0.01em]"
                style={{
                  fontFamily: 'var(--font-body)',
                  color: isComplete ? 'var(--color-success-fg)' : 'var(--fs-muted)',
                }}
              >
                <span dir="ltr" className="kinetic-number">
                  {completedSets}/{totalSets}
                </span>{' '}
                סטים
              </span>
              {exercise.muscleGroup && (
                <>
                  <span
                    aria-hidden="true"
                    className="size-1 rounded-full inline-block"
                    style={{ background: 'var(--fs-muted)' }}
                  />
                  <span
                    className="text-xs tracking-[-0.01em]"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
                  >
                    {translateMuscle(exercise.muscleGroup)}
                  </span>
                </>
              )}
              {supersetMembership && (
                <>
                  <span
                    aria-hidden="true"
                    className="size-1 rounded-full inline-block"
                    style={{ background: 'var(--fs-accent)' }}
                  />
                  <span
                    className="text-xs font-bold tracking-[-0.01em] rounded-md px-1.5 py-0.5"
                    style={{
                      fontFamily: 'var(--font-body)',
                      color: 'var(--color-ink-on-accent)',
                      background: 'var(--fs-accent)',
                    }}
                  >
                    סופרסט{' '}
                    <span dir="ltr" className="kinetic-number">
                      {supersetMembership.position}/{supersetMembership.total}
                    </span>
                  </span>
                </>
              )}
            </div>
          </button>

          {/* Expand */}
          <button
            type="button"
            aria-expanded={isExpanded}
            className="focus-ring size-11 shrink-0 flex items-center justify-center rounded-xl cursor-pointer transition-[background-color,transform] duration-150 active:scale-95"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => onToggleExpand(index, e)}
            style={{
              background: isExpanded ? 'var(--fs-accent)' : 'var(--fs-surface)',
              color: isExpanded ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
              border: `2px solid ${isExpanded ? 'var(--fs-accent)' : 'var(--fs-edge)'}`,
            }}
            aria-label={isExpanded ? 'כיווץ' : 'הרחבה'}
          >
            {isExpanded ? (
              <ChevronUpIcon aria-hidden="true" className="size-[18px]" />
            ) : (
              <ChevronDownIcon aria-hidden="true" className="size-[18px]" />
            )}
          </button>

          {/* Delete */}
          <button
            type="button"
            className="focus-ring size-11 shrink-0 flex items-center justify-center rounded-xl cursor-pointer transition-[background-color,transform] duration-150 active:scale-95"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => onDelete(index, e)}
            style={{
              background: isDeleteConfirm ? 'var(--color-error-muted)' : 'var(--fs-surface)',
              color: isDeleteConfirm ? 'var(--color-error-fg)' : 'var(--fs-muted)',
              border: `2px solid ${isDeleteConfirm ? 'var(--color-error)' : 'var(--fs-edge)'}`,
            }}
            aria-label="מחיקת תרגיל"
          >
            <TrashIcon aria-hidden="true" className="size-4" />
          </button>
        </div>

        {/* Expanded Sets */}
        <AnimatePresence>
          {isExpanded && (
            <m.div
              initial={reduceMotion ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -2 }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { duration: 0.16, ease: [0.16, 1, 0.3, 1] as const }
              }
              className="overflow-hidden"
            >
              <div
                className="px-4 pt-2 pb-4 flex flex-col gap-1.5"
                style={{
                  background: 'var(--fs-surface)',
                  border: '2px solid var(--fs-edge)',
                  borderTop: 'none',
                }}
              >
                {exercise.sets && exercise.sets.length > 0 ? (
                  exercise.sets.map((set, setIndex) => (
                    <SetEditRow
                      key={set.id}
                      set={set}
                      setIndex={setIndex}
                      exerciseIndex={originalIndex}
                      canDelete={(exercise.sets?.length || 0) > 1}
                      {...(onEditSet ? { onEditSet } : {})}
                      {...(onDeleteSet ? { onDeleteSet } : {})}
                    />
                  ))
                ) : (
                  <div
                    className="text-center py-3 text-xs tracking-[-0.01em]"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
                  >
                    אין סטים בתרגיל זה
                  </div>
                )}
              </div>
            </m.div>
          )}
        </AnimatePresence>

        {/* Delete confirm overlay */}
        {isDeleteConfirm && (
          <div
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
            style={{ background: 'var(--color-error-muted)' }}
          >
            <span
              className="text-xs font-semibold tracking-[-0.01em] px-3 py-1 rounded-xl"
              style={{
                fontFamily: 'var(--font-body)',
                color: 'var(--color-error-fg)',
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-error)',
              }}
            >
              לחצו שוב למחיקה
            </span>
          </div>
        )}
      </Reorder.Item>
    );
  }
);

ExerciseReorderItem.displayName = 'ExerciseReorderItem';
