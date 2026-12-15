import { Check as CheckCheckIcon, Edit as EditIcon, Trash2 as TrashIcon } from 'lucide-react';
import type React from 'react';
import { memo, useEffect, useId, useRef, useState } from 'react';
import type { WorkoutSet } from '../../../types';

export interface SetEditRowProps {
  set: WorkoutSet;
  setIndex: number;
  exerciseIndex: number;
  canDelete: boolean;
  onEditSet?: (
    exerciseIndex: number,
    setIndex: number,
    updates: { weight?: number; reps?: number }
  ) => void;
  onDeleteSet?: (exerciseIndex: number, setIndex: number) => void;
}

const stepperBtnClass =
  'w-9 min-h-11 shrink-0 rounded-xl cursor-pointer font-semibold text-base focus-ring transition-transform active:scale-95';
const numInputClass =
  'flex-1 min-w-0 min-h-11 rounded-xl text-center font-semibold text-base focus-ring';

export const SetEditRow: React.FC<SetEditRowProps> = memo(
  ({ set, setIndex, exerciseIndex, canDelete, onEditSet, onDeleteSet }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [tempWeight, setTempWeight] = useState(set.weight || 0);
    const [tempReps, setTempReps] = useState(set.reps || 0);
    const [deleteConfirm, setDeleteConfirm] = useState(false);
    const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const weightId = useId();
    const repsId = useId();

    useEffect(
      () => () => {
        if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
      },
      []
    );

    const isCompleted = Boolean(set.completedAt);

    const handleStartEdit = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setTempWeight(set.weight || 0);
      setTempReps(set.reps || 0);
      setIsEditing(true);
    };

    const handleSave = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onEditSet?.(exerciseIndex, setIndex, { weight: tempWeight, reps: tempReps });
      setIsEditing(false);
    };

    const handleCancel = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsEditing(false);
    };

    const handleDelete = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (deleteConfirm) {
        if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
        onDeleteSet?.(exerciseIndex, setIndex);
        setDeleteConfirm(false);
      } else {
        setDeleteConfirm(true);
        if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = setTimeout(() => setDeleteConfirm(false), 3000);
      }
    };

    if (isEditing) {
      return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: onClick only calls e.stopPropagation(); not an interactive control
        <div
          className="p-3 rounded-xl flex flex-col gap-2.5"
          style={{
            background: 'var(--fs-surface-2)',
            // Pinned by fsPrimaryEdgePanelConversion.test.tsx (edge #1 of 8).
            border: '2px solid var(--fs-edge)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="text-xs font-semibold tracking-[-0.01em]"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-accent-text)' }}
          >
            סט {setIndex + 1}: עריכה
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <div className="min-w-0">
              <label
                htmlFor={weightId}
                className="block text-xs font-semibold tracking-[-0.01em] mb-1"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                ק״ג
              </label>
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  aria-label="הפחתת משקל"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTempWeight((w) => Math.max(0, w - 2.5));
                  }}
                  className={stepperBtnClass}
                  style={{
                    background: 'var(--fs-surface)',
                    // Edge #2 of 8.
                    border: '2px solid var(--fs-edge)',
                    fontFamily: 'var(--font-display)',
                    color: 'var(--fs-heading)',
                  }}
                >
                  −
                </button>
                <input
                  id={weightId}
                  type="number"
                  inputMode="decimal"
                  value={tempWeight}
                  onChange={(e) => {
                    e.stopPropagation();
                    const parsed = Number(e.target.value);
                    setTempWeight(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className={numInputClass}
                  style={{
                    background: 'var(--fs-surface)',
                    // Edge #3 of 8.
                    border: '2px solid var(--fs-edge)',
                    fontFamily: 'var(--font-display)',
                    color: 'var(--fs-heading)',
                  }}
                />
                <button
                  type="button"
                  aria-label="הגדלת משקל"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTempWeight((w) => w + 2.5);
                  }}
                  className={stepperBtnClass}
                  style={{
                    // Primary fill #1 of 2 + edge #4 of 8 (pinned by test).
                    background: 'var(--fs-primary)',
                    border: '2px solid var(--fs-edge)',
                    fontFamily: 'var(--font-display)',
                    color: 'var(--fs-accent)',
                  }}
                >
                  +
                </button>
              </div>
            </div>

            <div className="min-w-0">
              <label
                htmlFor={repsId}
                className="block text-xs font-semibold tracking-[-0.01em] mb-1"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                חזרות
              </label>
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  aria-label="הפחתת חזרות"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTempReps((r) => Math.max(0, r - 1));
                  }}
                  className={stepperBtnClass}
                  style={{
                    background: 'var(--fs-surface)',
                    // Edge #5 of 8.
                    border: '2px solid var(--fs-edge)',
                    fontFamily: 'var(--font-display)',
                    color: 'var(--fs-heading)',
                  }}
                >
                  −
                </button>
                <input
                  id={repsId}
                  type="number"
                  inputMode="numeric"
                  value={tempReps}
                  onChange={(e) => {
                    e.stopPropagation();
                    const parsed = Number(e.target.value);
                    setTempReps(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className={numInputClass}
                  style={{
                    background: 'var(--fs-surface)',
                    // Edge #6 of 8.
                    border: '2px solid var(--fs-edge)',
                    fontFamily: 'var(--font-display)',
                    color: 'var(--fs-heading)',
                  }}
                />
                <button
                  type="button"
                  aria-label="הגדלת חזרות"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTempReps((r) => r + 1);
                  }}
                  className={stepperBtnClass}
                  style={{
                    // Primary fill #2 of 2 + edge #7 of 8 (pinned by test).
                    background: 'var(--fs-primary)',
                    border: '2px solid var(--fs-edge)',
                    fontFamily: 'var(--font-display)',
                    color: 'var(--fs-accent)',
                  }}
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="flex-1 min-h-11 px-4 py-2.5 rounded-xl cursor-pointer font-semibold text-xs tracking-[-0.01em] focus-ring transition-transform active:scale-[0.98]"
              style={{
                background: 'var(--fs-surface-2)',
                // Edge #8 of 8.
                border: '2px solid var(--fs-edge)',
                fontFamily: 'var(--font-display)',
                color: 'var(--fs-heading)',
              }}
            >
              ביטול
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 min-h-11 px-4 py-2.5 rounded-xl cursor-pointer font-semibold text-xs tracking-[-0.01em] focus-ring transition-transform active:scale-[0.98]"
              style={{
                // Pinned mint-filled save button: 1 primary edge + accent fill.
                background: 'var(--fs-accent)',
                border: '2px solid var(--fs-primary)',
                fontFamily: 'var(--font-display)',
                color: 'var(--color-ink-on-accent)',
              }}
            >
              שמירה
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        dir="rtl"
        className="flex items-center justify-between gap-2 px-2 py-1 rounded-xl"
        style={{
          background: isCompleted ? 'var(--color-success-muted)' : 'var(--fs-surface)',
          border: `1px solid ${isCompleted ? 'var(--color-success)' : 'var(--color-border)'}`,
        }}
      >
        <button
          type="button"
          onClick={handleStartEdit}
          aria-label={`עריכת סט ${setIndex + 1}: ${set.weight || 0} ק״ג כפול ${set.reps || 0} חזרות`}
          className="focus-ring flex-1 min-h-11 flex items-center justify-between p-1 bg-transparent border-0 cursor-pointer text-start rounded-lg"
        >
          <span className="flex items-center gap-2">
            {isCompleted && (
              <CheckCheckIcon
                aria-hidden="true"
                className="size-4"
                style={{ color: 'var(--color-check)' }}
              />
            )}
            <span
              className="font-semibold text-[13px]"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
            >
              סט {setIndex + 1}
            </span>
            {!isCompleted && (
              <span
                className="text-xs tracking-[-0.01em]"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                (טרם הושלם)
              </span>
            )}
          </span>

          <span className="flex items-center gap-2.5" dir="ltr">
            <span
              className="font-semibold text-[15px] kinetic-number"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
            >
              {set.weight || 0}
              <span
                className="text-xs ms-0.5 font-normal"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                ק״ג
              </span>
            </span>
            <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
              ×
            </span>
            <span
              className="font-semibold text-[15px] kinetic-number"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
            >
              {set.reps || 0}
              <span
                className="text-xs ms-0.5 font-normal"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                חז׳
              </span>
            </span>
            <EditIcon
              aria-hidden="true"
              className="size-3.5"
              style={{ color: 'var(--fs-muted)' }}
            />
          </span>
        </button>

        {canDelete && (
          <button
            type="button"
            onClick={handleDelete}
            aria-label={deleteConfirm ? 'אישור מחיקת סט' : 'מחיקת סט'}
            className="focus-ring size-11 shrink-0 flex items-center justify-center border-0 rounded-xl cursor-pointer transition-colors"
            style={{
              background: deleteConfirm ? 'var(--color-error-muted)' : 'transparent',
            }}
          >
            <TrashIcon
              aria-hidden="true"
              className="size-4"
              style={{
                color: deleteConfirm ? 'var(--color-error-fg)' : 'var(--fs-muted)',
              }}
            />
          </button>
        )}
      </div>
    );
  }
);

SetEditRow.displayName = 'SetEditRow';
