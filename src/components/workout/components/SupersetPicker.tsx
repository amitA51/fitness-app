// SupersetPicker — bottom sheet for building a superset / giant set.
// Built on <ModalOverlay variant="bottomSheet"> with [data-sheet-drag-handle]
// on the navy masthead so drag-to-dismiss tracks 1:1.

import { Check, X as CloseIcon, Link2 } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useMemo, useState } from 'react';
import { triggerHaptic } from '../../../utils/haptics';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { splitExerciseName } from '../core/exerciseDisplayName';
import type { SupersetGroup } from '../core/workoutTypes';

interface SupersetPickerExercise {
  id: string;
  name?: string;
}

interface SupersetPickerProps {
  isOpen: boolean;
  exercises: SupersetPickerExercise[];
  anchorExerciseId: string | null;
  existingGroups: SupersetGroup[];
  onConfirm: (exerciseIds: string[]) => void;
  onClose: () => void;
}

const checkboxBaseStyle: React.CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 6,
  color: 'var(--color-ink-on-accent)',
};

const exerciseNameStyle: React.CSSProperties = {
  fontFamily: 'var(--font-display)',
  color: 'var(--fs-heading)',
};

const cancelBtnStyle: React.CSSProperties = {
  background: 'transparent',
  color: 'var(--fs-muted)',
  border: '1px solid var(--fs-edge)',
  borderRadius: 'var(--radius-full)',
  fontFamily: 'var(--font-display)',
  minHeight: 44,
};

const SupersetPickerBody = memo<{
  exercises: SupersetPickerExercise[];
  anchorExerciseId: string | null;
  existingGroups: SupersetGroup[];
  onConfirm: (exerciseIds: string[]) => void;
  onClose: () => void;
}>(({ exercises, anchorExerciseId, existingGroups, onConfirm, onClose }) => {
  const [selected, setSelected] = useState<Set<string>>(() =>
    anchorExerciseId ? new Set([anchorExerciseId]) : new Set()
  );

  const groupedExerciseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const group of existingGroups) {
      for (const exId of group.exercises) {
        ids.add(exId);
      }
    }
    return ids;
  }, [existingGroups]);

  const toggleExercise = useCallback(
    (id: string) => {
      if (id === anchorExerciseId) return;
      triggerHaptic('light');
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [anchorExerciseId]
  );

  const handleConfirm = useCallback(() => {
    const orderedIds: string[] = [];
    for (const ex of exercises) {
      if (selected.has(ex.id)) orderedIds.push(ex.id);
    }
    if (orderedIds.length < 2) return;
    onConfirm(orderedIds);
  }, [exercises, selected, onConfirm]);

  const selectedCount = selected.size;
  const canConfirm = selectedCount >= 2;

  return (
    <div className="w-full flex flex-col" style={{ maxHeight: '85dvh' }}>
      {/* Masthead — doubles as the drag handle */}
      <div data-sheet-drag-handle style={{ background: 'var(--fs-panel)', touchAction: 'none' }}>
        <div className="flex justify-center pt-3 pb-2 cursor-grab" aria-hidden="true">
          <div
            className="w-10 h-1 rounded-full"
            style={{ background: 'var(--color-ink-on-dark)', opacity: 0.45 }}
          />
        </div>
        <div className="px-5 pb-4 flex items-center justify-between">
          <div className="text-start">
            <h2
              className="flex items-center gap-2 m-0 font-bold text-2xl leading-none"
              style={{
                fontFamily: 'var(--font-display)',
                color: 'var(--color-ink-on-dark)',
              }}
            >
              <Link2 size={20} strokeWidth={2.5} aria-hidden="true" />
              {selectedCount >= 3 ? 'מעגל' : 'סופרסט'}
            </h2>
            <p
              className="mt-1 mb-0 text-xs"
              style={{
                fontFamily: 'var(--font-body)',
                letterSpacing: '-0.01em',
                color: 'var(--color-ink-on-dark)',
                opacity: 0.8,
              }}
            >
              בחרו תרגילים לקיבוץ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="size-11 flex items-center justify-center rounded-xl border-0 cursor-pointer focus-ring"
            style={{
              background: 'color-mix(in srgb, var(--color-ink-on-dark) 14%, transparent)',
            }}
            aria-label="סגירה"
          >
            <CloseIcon
              className="size-5"
              aria-hidden="true"
              style={{ color: 'var(--color-ink-on-dark)' }}
            />
          </button>
        </div>
      </div>

      {/* Body — exercise list */}
      <div
        className="flex-1 overflow-y-auto px-3.5 py-3"
        style={{ background: 'var(--fs-surface)' }}
      >
        <div className="flex flex-col gap-2">
          {exercises.map((ex) => {
            const isSelected = selected.has(ex.id);
            const isAnchor = ex.id === anchorExerciseId;
            const inOtherGroup = !isAnchor && groupedExerciseIds.has(ex.id);
            const displayName = splitExerciseName(ex.name).primary;

            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => toggleExercise(ex.id)}
                disabled={isAnchor}
                aria-pressed={isSelected}
                className="focus-ring flex items-center gap-3 py-3.5 px-4 min-h-[56px] text-start rounded-xl"
                style={{
                  cursor: isAnchor ? 'default' : 'pointer',
                  background: isSelected
                    ? 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))'
                    : 'var(--fs-surface)',
                  border: isSelected ? '2px solid var(--fs-accent)' : '1px solid var(--fs-steel)',
                  opacity: isAnchor ? 0.9 : 1,
                }}
              >
                <div
                  className="shrink-0 flex items-center justify-center"
                  style={{
                    ...checkboxBaseStyle,
                    background: isSelected ? 'var(--fs-accent)' : 'transparent',
                    border: isSelected ? 'none' : '2px solid var(--fs-steel)',
                  }}
                >
                  {isSelected && <Check size={16} strokeWidth={3} aria-hidden="true" />}
                </div>
                <span
                  className="flex-1 min-w-0 font-bold text-base truncate"
                  style={exerciseNameStyle}
                >
                  {displayName}
                </span>
                {isAnchor && (
                  <span
                    className="shrink-0 text-xs font-bold"
                    style={{
                      fontFamily: 'var(--font-body)',
                      letterSpacing: '-0.01em',
                      color: 'var(--fs-accent-text)',
                    }}
                  >
                    בסיס
                  </span>
                )}
                {inOtherGroup && (
                  <span
                    className="shrink-0 text-xs font-bold"
                    style={{
                      fontFamily: 'var(--font-body)',
                      letterSpacing: '-0.01em',
                      color: 'var(--fs-muted)',
                    }}
                  >
                    בקבוצה אחרת
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer CTAs */}
      <div
        className="px-5 py-4 flex flex-col gap-2"
        style={{ background: 'var(--fs-surface)', borderTop: '1px solid var(--fs-edge)' }}
      >
        <button
          type="button"
          onClick={handleConfirm}
          disabled={!canConfirm}
          className="w-full py-4 px-6 flex items-center justify-center gap-2 border-0 font-semibold text-base focus-ring"
          style={{
            background: canConfirm ? 'var(--btn-primary-bg)' : 'var(--fs-surface-2)',
            color: canConfirm ? 'var(--btn-primary-text)' : 'var(--fs-muted)',
            borderRadius: 'var(--radius-full)',
            fontFamily: 'var(--font-display)',
            letterSpacing: '-0.01em',
            minHeight: 52,
            cursor: canConfirm ? 'pointer' : 'not-allowed',
          }}
        >
          <Link2 size={18} strokeWidth={2.5} aria-hidden="true" />
          {selectedCount >= 3 ? 'צרו מעגל' : 'צרו סופרסט'} ({selectedCount})
        </button>
        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 px-6 font-semibold text-sm cursor-pointer focus-ring"
          style={cancelBtnStyle}
        >
          ביטול
        </button>
      </div>

      <div
        style={{ height: 'env(safe-area-inset-bottom, 8px)', background: 'var(--fs-surface)' }}
      />
    </div>
  );
});
SupersetPickerBody.displayName = 'SupersetPickerBody';

const SupersetPicker: React.FC<SupersetPickerProps> = ({
  isOpen,
  exercises,
  anchorExerciseId,
  existingGroups,
  onConfirm,
  onClose,
}) => (
  <ModalOverlay
    isOpen={isOpen}
    onClose={onClose}
    variant="bottomSheet"
    zLevel="extreme"
    backdropOpacity={60}
    blur="none"
    trapFocus
    lockScroll={false}
    closeOnBackdropClick
    closeOnEscape
    ariaLabel="בחירת תרגילים לסופרסט"
  >
    <SupersetPickerBody
      key={anchorExerciseId ?? 'none'}
      exercises={exercises}
      anchorExerciseId={anchorExerciseId}
      existingGroups={existingGroups}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  </ModalOverlay>
);

export default SupersetPicker;
