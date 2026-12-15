// QuickExerciseForm - Fresh Steel / Obsidian
// Sharp corners · Navy border · Bone background
// VISION: Bold · Editorial · Confident · Narrative · Printed

import { X as CloseIcon } from 'lucide-react';
import type React from 'react';
import { memo, useId, useRef, useState } from 'react';
import { MUSCLE_FILTER_KEYS, translateMuscle } from '../../constants/muscleNames';
import { Z_INDEX } from '../../constants/zIndex';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import * as dataService from '../../services/dataService';
import { type CreatePersonalExerciseInput, type Exercise, createWorkoutSet } from '../../types';
import { logger } from '../../utils/logger';

interface QuickExerciseFormProps {
  onAdd: (exercise: Exercise) => void;
  onClose: () => void;
}

const MUSCLE_GROUP_OPTIONS: ReadonlyArray<{ value: string; label: string }> =
  MUSCLE_FILTER_KEYS.map((value) => ({
    value,
    label: translateMuscle(value),
  }));

const labelClass = 'block text-xs font-semibold tracking-[-0.01em] text-[var(--fs-muted)] mb-1.5';
const inputClass =
  'w-full rounded-xl px-3.5 py-3 text-[15px] text-[var(--fs-ink)] bg-[var(--fs-surface)] focus-ring text-start';

const QuickExerciseForm: React.FC<QuickExerciseFormProps> = memo(({ onAdd, onClose }) => {
  const [formData, setFormData] = useState({
    name: '',
    muscleGroup: '',
    targetRestTime: 90,
    defaultSets: 4,
    saveToLibrary: true,
  });
  const [nameError, setNameError] = useState<string | null>(null);
  const nameId = useId();
  const nameErrorId = `${nameId}-error`;
  const muscleGroupId = useId();
  const restTimeId = useId();
  const setsId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useFocusTrap(dialogRef, {
    isOpen: true,
    onClose,
    closeOnEscape: true,
    lockScroll: true,
    initialFocus: '[data-initial-focus="true"]',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formData.name.trim();
    if (!trimmedName) {
      setNameError('יש להזין שם לתרגיל');
      return;
    }

    const exercise: Exercise = {
      id: `ex-${Date.now()}`,
      name: trimmedName,
      muscleGroup: formData.muscleGroup || undefined,
      targetRestTime: formData.targetRestTime,
      sets: Array(formData.defaultSets)
        .fill(null)
        .map(() => createWorkoutSet({ reps: 0, weight: 0 })),
    };

    onAdd(exercise);
    onClose();

    if (formData.saveToLibrary) {
      try {
        await dataService.createPersonalExercise({
          name: trimmedName,
          muscleGroup: formData.muscleGroup || undefined,
          defaultRestTime: formData.targetRestTime,
          defaultSets: formData.defaultSets,
          targetMuscle: formData.muscleGroup || '',
          secondaryMuscles: [],
          equipment: '',
          instructions: '',
          videoUrl: null,
          imageUrl: null,
          isCustom: true,
          isTimed: false,
          createdAt: new Date().toISOString(),
          userId: '',
          lastWeight: null,
          lastReps: null,
          personalRecords: [],
        } as unknown as CreatePersonalExerciseInput);
      } catch (error) {
        logger.workout.error('Failed to save exercise to library', error);
      }
    }
  };

  const hasName = Boolean(formData.name.trim());

  return (
    <div
      className="fixed inset-0 flex items-end lg:items-center justify-center lg:p-6"
      style={{ zIndex: Z_INDEX.splash }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="סגירת טופס תרגיל חדש"
        onClick={onClose}
        className="scrim-blur fixed inset-0 border-0 p-0 m-0 cursor-default"
        style={{ background: 'var(--color-scrim)' }}
      />
      <dialog
        open
        ref={dialogRef}
        aria-modal="true"
        aria-label="תרגיל חדש"
        className="relative z-10 w-full max-w-lg rounded-t-2xl lg:rounded-2xl overflow-hidden m-0 text-inherit pt-5 px-5 pb-0"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--elevation-3)',
        }}
      >
        {/* Header */}
        <div
          className="flex justify-between items-center mb-5 pb-4"
          style={{ borderBottom: '2px solid var(--fs-edge)' }}
        >
          <h2
            className="font-semibold text-[22px] tracking-[-0.01em]"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            תרגיל חדש
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירה"
            className="focus-ring size-11 flex items-center justify-center rounded-xl cursor-pointer transition-transform active:scale-95"
            style={{
              background: 'var(--fs-surface-2)',
              border: '2px solid var(--fs-edge)',
            }}
          >
            <CloseIcon
              aria-hidden="true"
              className="size-[18px]"
              style={{ color: 'var(--fs-heading)' }}
            />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {/* Name */}
          <div>
            <label
              htmlFor={nameId}
              className={labelClass}
              style={{ fontFamily: 'var(--font-body)' }}
            >
              שם התרגיל *
            </label>
            <input
              id={nameId}
              data-initial-focus="true"
              type="text"
              dir="rtl"
              value={formData.name}
              onChange={(e) => {
                setFormData({ ...formData, name: e.target.value });
                if (nameError) setNameError(null);
              }}
              placeholder="לדוגמה: לחיצת חזה"
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? nameErrorId : undefined}
              className={inputClass}
              style={{
                border: `2px solid ${nameError ? 'var(--color-error)' : 'var(--fs-edge)'}`,
                fontFamily: 'var(--font-body)',
              }}
              required
            />
            {nameError && (
              <p
                id={nameErrorId}
                role="alert"
                className="text-xs font-semibold mt-1"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--color-error-fg)' }}
              >
                {nameError}
              </p>
            )}
          </div>

          {/* Muscle Group */}
          <div>
            <label
              htmlFor={muscleGroupId}
              className={labelClass}
              style={{ fontFamily: 'var(--font-body)' }}
            >
              קבוצת שרירים
            </label>
            <select
              id={muscleGroupId}
              dir="rtl"
              value={formData.muscleGroup}
              onChange={(e) => setFormData({ ...formData, muscleGroup: e.target.value })}
              className={`${inputClass} appearance-none`}
              style={{
                border: '2px solid var(--fs-edge)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <option value="">בחרו (אופציונלי)</option>
              {MUSCLE_GROUP_OPTIONS.map((group) => (
                <option key={group.value} value={group.value}>
                  {group.label}
                </option>
              ))}
            </select>
          </div>

          {/* Sets + Rest */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={restTimeId}
                className={labelClass}
                style={{ fontFamily: 'var(--font-body)' }}
              >
                מנוחה (שניות)
              </label>
              <input
                id={restTimeId}
                type="text"
                dir="ltr"
                inputMode="numeric"
                pattern="[0-9]*"
                value={formData.targetRestTime}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    targetRestTime: Number.parseInt(e.target.value, 10) || 90,
                  })
                }
                className={`${inputClass} text-center`}
                style={{
                  border: '2px solid var(--fs-edge)',
                  fontFamily: 'var(--font-body)',
                }}
              />
            </div>
            <div>
              <label
                htmlFor={setsId}
                className={labelClass}
                style={{ fontFamily: 'var(--font-body)' }}
              >
                מספר סטים
              </label>
              <input
                id={setsId}
                type="text"
                dir="ltr"
                inputMode="numeric"
                pattern="[0-9]*"
                value={formData.defaultSets}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    defaultSets: Number.parseInt(e.target.value, 10) || 4,
                  })
                }
                className={`${inputClass} text-center`}
                style={{
                  border: '2px solid var(--fs-edge)',
                  fontFamily: 'var(--font-body)',
                }}
              />
            </div>
          </div>

          {/* Save to Library */}
          <label
            dir="rtl"
            className="flex items-center gap-3 px-3.5 py-3 rounded-xl cursor-pointer min-h-12"
            style={{ background: 'var(--fs-surface-2)' }}
          >
            <input
              type="checkbox"
              checked={formData.saveToLibrary}
              onChange={(e) => setFormData({ ...formData, saveToLibrary: e.target.checked })}
              className="size-5 focus-ring"
              style={{ accentColor: 'var(--fs-accent)' }}
            />
            <span
              className="text-sm text-[var(--fs-ink)]"
              style={{ fontFamily: 'var(--font-body)' }}
            >
              שמירה לרשימה שלי
            </span>
          </label>

          {/* Buttons */}
          <div className="flex gap-2 pt-2 pb-5">
            <button
              type="submit"
              disabled={!hasName}
              className="flex-1 min-h-12 px-5 py-3.5 rounded-xl text-[13px] font-semibold tracking-[-0.01em] focus-ring transition-transform active:scale-[0.98] disabled:cursor-not-allowed cursor-pointer"
              style={{
                background: hasName ? 'var(--btn-primary-bg)' : 'var(--fs-surface-2)',
                color: hasName ? 'var(--btn-primary-text)' : 'var(--fs-muted)',
                border: hasName ? '2px solid transparent' : '2px solid var(--fs-edge)',
                fontFamily: 'var(--font-display)',
              }}
            >
              הוספת תרגיל
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-12 px-5 py-3.5 rounded-xl text-[13px] font-semibold tracking-[-0.01em] bg-transparent cursor-pointer focus-ring transition-colors hover:bg-[var(--fs-overlay-hover)]"
              style={{
                color: 'var(--fs-muted)',
                border: '2px solid var(--fs-surface-2)',
                fontFamily: 'var(--font-display)',
              }}
            >
              ביטול
            </button>
          </div>
        </form>

        <div
          style={{ height: 'env(safe-area-inset-bottom, 8px)', background: 'var(--fs-surface)' }}
        />
      </dialog>
    </div>
  );
});

QuickExerciseForm.displayName = 'QuickExerciseForm';

// Already wrapped in memo() at its definition above — export directly.
export default QuickExerciseForm;
