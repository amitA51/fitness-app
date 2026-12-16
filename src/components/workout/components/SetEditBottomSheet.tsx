// SetEditBottomSheet — edit completed/pending sets, built on the foundation <Sheet>.
// Preserves the exact Fresh Steel / Obsidian row border contract pinned by
// fsPrimaryEdgePanelConversion.test.tsx (pending: --fs-surface + 2px --fs-edge;
// completed: --color-check; editing: --fs-accent + 2px --fs-primary).

import { memo, useCallback, useId, useMemo, useState } from 'react';
import type { WorkoutSet } from '../../../types';
import { Sheet } from '../../ui/Sheet';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { SetRowEditor } from './setEdit/SetRowEditor';
import { SetRowSummary } from './setEdit/SetRowSummary';
import { countFollowingPendingSets, getRowContainerStyle, getSetKey } from './setEdit/setEditUtils';

export interface SetEditBottomSheetProps {
  isOpen: boolean;
  sets: WorkoutSet[];
  exerciseName: string;
  onClose: () => void;
  onUpdateSet: (setIndex: number, updates: Partial<WorkoutSet>) => void;
  /** Optional 0-based set index to open immediately in edit mode. */
  initialEditIndex?: number | null;
}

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

  const followingCount = useMemo(
    () => countFollowingPendingSets(sets, editingSetIndex),
    [editingSetIndex, sets]
  );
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
          const isCompleted = Boolean(set.completedAt);
          const rowState = isEditing ? 'editing' : isCompleted ? 'completed' : 'pending';

          return (
            <div key={setKeys[index]} style={getRowContainerStyle(rowState)}>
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
