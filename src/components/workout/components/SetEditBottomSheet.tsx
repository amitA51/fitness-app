// SetEditBottomSheet — edit completed/pending sets, built on the foundation <Sheet>.
// Preserves the exact Fresh Steel / Obsidian row border contract pinned by
// fsPrimaryEdgePanelConversion.test.tsx (pending: --fs-surface + 2px --fs-edge;
// completed: --color-check; editing: --fs-accent + 2px --fs-primary).

import { CheckCircle as CheckCircleIcon, Pencil } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useId, useMemo, useState } from 'react';
import type { WorkoutSet } from '../../../types';
import { Sheet } from '../../ui/Sheet';
import { splitExerciseName } from '../core/exerciseDisplayName';

interface SetEditBottomSheetProps {
  isOpen: boolean;
  sets: WorkoutSet[];
  exerciseName: string;
  onClose: () => void;
  onUpdateSet: (setIndex: number, updates: Partial<WorkoutSet>) => void;
  /** Optional 0-based set index to open immediately in edit mode. */
  initialEditIndex?: number | null;
}

const getSetKey = (set: WorkoutSet, index: number): string => {
  if (set.completedAt) return `set-${set.completedAt}`;
  return `set-pending-${index}-${set.weight ?? 0}-${set.reps ?? 0}`;
};

const stepperBaseStyle: React.CSSProperties = {
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  borderRadius: 12,
  cursor: 'pointer',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 18,
};

const stepperAccentStyle: React.CSSProperties = {
  ...stepperBaseStyle,
  background: 'var(--fs-panel)',
  border: '2px solid var(--fs-panel)',
  color: 'var(--color-ink-on-dark)',
};

const stepperNeutralStyle: React.CSSProperties = {
  ...stepperBaseStyle,
  background: 'var(--fs-surface)',
  border: '2px solid var(--fs-edge)',
  color: 'var(--fs-heading)',
};

const editInputStyle: React.CSSProperties = {
  flex: 1,
  height: 44,
  minWidth: 0,
  background: 'var(--fs-surface)',
  border: '2px solid var(--fs-edge)',
  borderRadius: 12,
  textAlign: 'center',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 18,
  color: 'var(--fs-heading)',
};

const editLabelStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  letterSpacing: '-0.01em',
  color: 'var(--color-ink-on-accent)',
  marginBottom: 6,
  fontWeight: 700,
};

const cancelBtnStyle: React.CSSProperties = {
  flex: 1,
  minHeight: 44,
  background: 'var(--fs-surface)',
  border: '2px solid var(--fs-edge)',
  color: 'var(--fs-heading)',
  fontFamily: 'var(--font-body)',
};

const saveBtnStyle: React.CSSProperties = {
  flex: 1,
  minHeight: 44,
  background: 'var(--fs-panel)',
  border: '2px solid var(--fs-panel)',
  color: 'var(--color-ink-on-dark)',
  fontFamily: 'var(--font-body)',
};

const editIconTileStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 8,
  background: 'var(--fs-surface-2)',
  color: 'var(--fs-muted)',
};

const unitSuffixStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--fs-muted)',
  marginInline: 3,
};

const SetRowEditor = memo<{
  index: number;
  weightId: string;
  repsId: string;
  tempWeight: number;
  tempReps: number;
  followingCount: number;
  applyToFollowing: boolean;
  onChangeWeight: (next: number) => void;
  onChangeReps: (next: number) => void;
  onToggleFollowing: (checked: boolean) => void;
  onCancel: () => void;
  onSave: () => void;
}>(
  ({
    index,
    weightId,
    repsId,
    tempWeight,
    tempReps,
    followingCount,
    applyToFollowing,
    onChangeWeight,
    onChangeReps,
    onToggleFollowing,
    onCancel,
    onSave,
  }) => {
    const handleWeightInput = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value.trim();
      if (raw === '') {
        onChangeWeight(0);
        return;
      }
      const parsed = Number.parseFloat(raw);
      if (Number.isFinite(parsed)) {
        onChangeWeight(Math.max(0, parsed));
      }
    };

    const handleRepsInput = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value.trim();
      if (raw === '') {
        onChangeReps(0);
        return;
      }
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed)) {
        onChangeReps(Math.max(0, parsed));
      }
    };

    return (
      <div className="flex flex-col gap-3">
        <div
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            letterSpacing: '-0.01em',
            color: 'var(--color-ink-on-accent)',
            fontWeight: 700,
            borderBottom:
              '1px solid color-mix(in srgb, var(--color-ink-on-accent) 20%, transparent)',
            paddingBottom: 8,
          }}
        >
          סט{' '}
          <span dir="ltr" className="kinetic-number">
            {index + 1}
          </span>{' '}
          · עריכה
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={weightId} style={editLabelStyle}>
              ק״ג
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeWeight(Math.max(0, tempWeight - 2.5))}
                className="transition-transform active:scale-[0.94] focus-ring"
                style={stepperNeutralStyle}
                aria-label="הפחתת משקל"
              >
                −
              </button>
              <input
                id={weightId}
                type="number"
                inputMode="decimal"
                dir="ltr"
                step="0.25"
                value={tempWeight}
                onChange={handleWeightInput}
                onClick={(e) => e.stopPropagation()}
                aria-label="משקל בקילוגרמים"
                className="kinetic-number focus-ring"
                style={editInputStyle}
              />
              <button
                type="button"
                onClick={() => onChangeWeight(tempWeight + 2.5)}
                className="transition-transform active:scale-[0.94] focus-ring"
                style={stepperAccentStyle}
                aria-label="הגדלת משקל"
              >
                +
              </button>
            </div>
          </div>

          <div>
            <label htmlFor={repsId} style={editLabelStyle}>
              חזרות
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeReps(Math.max(0, tempReps - 1))}
                className="transition-transform active:scale-[0.94] focus-ring"
                style={stepperNeutralStyle}
                aria-label="הפחתת חזרות"
              >
                −
              </button>
              <input
                id={repsId}
                type="number"
                inputMode="numeric"
                dir="ltr"
                value={tempReps}
                onChange={handleRepsInput}
                onClick={(e) => e.stopPropagation()}
                aria-label="מספר חזרות"
                className="kinetic-number focus-ring"
                style={editInputStyle}
              />
              <button
                type="button"
                onClick={() => onChangeReps(tempReps + 1)}
                className="transition-transform active:scale-[0.94] focus-ring"
                style={stepperAccentStyle}
                aria-label="הגדלת חזרות"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {followingCount > 0 && (
          <label className="flex items-center gap-2 cursor-pointer" style={{ minHeight: 44 }}>
            <input
              type="checkbox"
              checked={applyToFollowing}
              onChange={(e) => onToggleFollowing(e.target.checked)}
              className="focus-ring m-0"
              style={{ width: 18, height: 18, accentColor: 'var(--fs-panel)' }}
            />
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--color-ink-on-accent)',
              }}
            >
              החלה על{' '}
              <span dir="ltr" className="kinetic-number">
                {followingCount}
              </span>{' '}
              הסטים {followingCount === 1 ? 'הבא' : 'הבאים'}
            </span>
          </label>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="focus-ring py-3 px-4 rounded-xl cursor-pointer font-bold text-sm"
            style={cancelBtnStyle}
          >
            ביטול
          </button>
          <button
            type="button"
            onClick={onSave}
            className="focus-ring py-3 px-4 rounded-xl cursor-pointer font-bold text-sm"
            style={saveBtnStyle}
          >
            שמירה
          </button>
        </div>
      </div>
    );
  }
);
SetRowEditor.displayName = 'SetRowEditor';

const SetRowSummary = memo<{
  set: WorkoutSet;
  index: number;
  isCompleted: boolean;
  onStartEdit: (index: number) => void;
}>(({ set, index, isCompleted, onStartEdit }) => (
  <button
    type="button"
    className="focus-ring flex items-center justify-between w-full bg-transparent border-0 px-0.5 py-0 cursor-pointer"
    style={{ direction: 'rtl' }}
    onClick={() => onStartEdit(index)}
  >
    <div className="flex items-center gap-2">
      {isCompleted && (
        <CheckCircleIcon
          style={{ width: 20, height: 20, color: 'var(--color-check)' }}
          aria-hidden="true"
        />
      )}
      <span
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: 15,
          color: 'var(--fs-heading)',
        }}
      >
        סט {index + 1}
      </span>
      {!isCompleted && (
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            letterSpacing: '-0.01em',
            color: 'var(--fs-muted)',
          }}
        >
          (טרם הושלם)
        </span>
      )}
    </div>

    <div className="flex items-center gap-2">
      <span
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: 18,
          color: 'var(--fs-heading)',
        }}
      >
        <span dir="ltr" className="kinetic-number">
          {set.weight || 0}
        </span>
        <span style={unitSuffixStyle}>ק״ג</span>
      </span>
      <span style={{ color: 'var(--fs-muted)' }} aria-hidden="true">
        ×
      </span>
      <span
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: 18,
          color: 'var(--fs-heading)',
        }}
      >
        <span dir="ltr" className="kinetic-number">
          {set.reps || 0}
        </span>
        <span style={unitSuffixStyle}>חזרות</span>
      </span>
      <span className="flex items-center justify-center" style={editIconTileStyle}>
        <Pencil size={12} aria-hidden="true" />
      </span>
    </div>
  </button>
));
SetRowSummary.displayName = 'SetRowSummary';

const SetEditSheetBody = memo<{
  sets: WorkoutSet[];
  exerciseName: string;
  initialEditIndex: number | null;
  onUpdateSet: (setIndex: number, updates: Partial<WorkoutSet>) => void;
}>(({ sets, exerciseName, initialEditIndex, onUpdateSet }) => {
  const initialTarget =
    initialEditIndex !== null && initialEditIndex >= 0 ? sets[initialEditIndex] : undefined;

  const [editingSetIndex, setEditingSetIndex] = useState<number | null>(() =>
    initialTarget ? initialEditIndex : null
  );
  const [tempWeight, setTempWeight] = useState<number>(() => initialTarget?.weight || 0);
  const [tempReps, setTempReps] = useState<number>(() => initialTarget?.reps || 0);
  const [applyToFollowing, setApplyToFollowing] = useState(false);
  const weightId = useId();
  const repsId = useId();

  const handleStartEdit = useCallback(
    (index: number) => {
      const target = sets[index];
      if (!target) return;
      setEditingSetIndex(index);
      setTempWeight(target.weight || 0);
      setTempReps(target.reps || 0);
      setApplyToFollowing(false);
    },
    [sets]
  );

  const handleSave = useCallback(() => {
    if (editingSetIndex === null) return;
    onUpdateSet(editingSetIndex, { weight: tempWeight, reps: tempReps });
    if (applyToFollowing) {
      for (let i = editingSetIndex + 1; i < sets.length; i += 1) {
        if (sets[i]?.completedAt) continue;
        onUpdateSet(i, { weight: tempWeight, reps: tempReps });
      }
    }
    setEditingSetIndex(null);
    setApplyToFollowing(false);
  }, [editingSetIndex, tempWeight, tempReps, applyToFollowing, sets, onUpdateSet]);

  const handleCancel = useCallback(() => {
    setEditingSetIndex(null);
    setApplyToFollowing(false);
  }, []);

  const followingCount = useMemo(() => {
    if (editingSetIndex === null) return 0;
    let count = 0;
    for (let i = editingSetIndex + 1; i < sets.length; i += 1) {
      if (!sets[i]?.completedAt) count += 1;
    }
    return count;
  }, [editingSetIndex, sets]);

  const setKeys = useMemo(() => sets.map((set, index) => getSetKey(set, index)), [sets]);
  const displayExerciseName = splitExerciseName(exerciseName).primary;

  return (
    <>
      <p
        className="text-start mb-3 text-xs font-medium"
        style={{
          fontFamily: 'var(--font-body)',
          letterSpacing: '-0.01em',
          color: 'var(--fs-muted)',
        }}
      >
        {displayExerciseName}
      </p>

      <div className="flex flex-col gap-2">
        {sets.map((set, index) => {
          const isEditing = editingSetIndex === index;
          const isCompleted = !!set.completedAt;

          // Pinned by fsPrimaryEdgePanelConversion.test.tsx:
          // pending -> --fs-surface + 2px --fs-edge; completed -> --color-check;
          // editing -> --fs-accent + 2px --fs-primary.
          const rowBorderColor = isEditing
            ? 'var(--fs-primary)'
            : isCompleted
              ? 'var(--color-check)'
              : 'var(--fs-edge)';

          return (
            <div
              key={setKeys[index]}
              style={{
                background: isEditing
                  ? 'var(--fs-accent)'
                  : isCompleted
                    ? 'color-mix(in srgb, var(--color-check) 8%, transparent)'
                    : 'var(--fs-surface)',
                border: `2px solid ${rowBorderColor}`,
                borderRadius: 12,
                padding: 16,
              }}
            >
              {isEditing ? (
                <SetRowEditor
                  index={index}
                  weightId={weightId}
                  repsId={repsId}
                  tempWeight={tempWeight}
                  tempReps={tempReps}
                  followingCount={followingCount}
                  applyToFollowing={applyToFollowing}
                  onChangeWeight={setTempWeight}
                  onChangeReps={setTempReps}
                  onToggleFollowing={setApplyToFollowing}
                  onCancel={handleCancel}
                  onSave={handleSave}
                />
              ) : (
                <SetRowSummary
                  set={set}
                  index={index}
                  isCompleted={isCompleted}
                  onStartEdit={handleStartEdit}
                />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
});
SetEditSheetBody.displayName = 'SetEditSheetBody';

const SetEditBottomSheet = memo<SetEditBottomSheetProps>(
  ({ isOpen, sets, exerciseName, onClose, onUpdateSet, initialEditIndex = null }) => (
    <Sheet isOpen={isOpen} onClose={onClose} title="עריכת סטים" ariaLabel="עריכת סטים">
      <SetEditSheetBody
        key={initialEditIndex ?? 'list'}
        sets={sets}
        exerciseName={exerciseName}
        initialEditIndex={initialEditIndex}
        onUpdateSet={onUpdateSet}
      />
    </Sheet>
  )
);

SetEditBottomSheet.displayName = 'SetEditBottomSheet';

export default SetEditBottomSheet;
