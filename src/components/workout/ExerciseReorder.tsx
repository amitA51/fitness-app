// ExerciseReorder - Fresh Steel / Obsidian
// Continuous sheet chrome · dark masthead header · 1:1 drag dismiss via ModalOverlay.

import { Reorder } from 'framer-motion';
import type React from 'react';
import { memo, useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import type { Exercise } from '../../types';
import { ModalOverlay } from '../ui/ModalOverlay';
import type { SupersetGroup } from './core/workoutTypes';
import { ExerciseReorderHeader } from './reorder/ExerciseReorderHeader';
import { ExerciseReorderItem } from './reorder/ExerciseReorderItem';

interface ExerciseReorderProps {
  exercises: Exercise[];
  currentIndex: number;
  onReorder: (exercises: Exercise[]) => void;
  onSelectExercise: (index: number) => void;
  onDeleteExercise?: (index: number) => void;
  onEditSet?: (
    exerciseIndex: number,
    setIndex: number,
    updates: { weight?: number; reps?: number }
  ) => void;
  onDeleteSet?: (exerciseIndex: number, setIndex: number) => void;
  supersetGroups?: SupersetGroup[];
  onCreateSupersetGroup?: (exerciseIds: string[]) => void;
  onClose: () => void;
}

interface ReorderUiState {
  orderedIds: string[] | null;
  removedIds: ReadonlySet<string>;
  deleteConfirm: number | null;
  expandedExercise: number | null;
  supersetMode: boolean;
  selectedIds: string[];
}

type ReorderAction =
  | { type: 'SET_ORDER'; ids: string[] }
  | { type: 'REMOVE_EXERCISE'; id: string; index: number }
  | { type: 'SET_DELETE_CONFIRM'; index: number | null }
  | { type: 'TOGGLE_EXPAND'; index: number }
  | { type: 'TOGGLE_SUPERSET_MODE' }
  | { type: 'TOGGLE_SELECT_ID'; id: string }
  | { type: 'CLEAR_SUPERSET_SELECTION' };

const EMPTY_SUPERSET_GROUPS: SupersetGroup[] = [];

const INITIAL_UI_STATE: ReorderUiState = {
  orderedIds: null,
  removedIds: new Set(),
  deleteConfirm: null,
  expandedExercise: null,
  supersetMode: false,
  selectedIds: [],
};

function reorderUiReducer(state: ReorderUiState, action: ReorderAction): ReorderUiState {
  switch (action.type) {
    case 'SET_ORDER':
      return { ...state, orderedIds: action.ids };
    case 'REMOVE_EXERCISE': {
      const nextRemoved = new Set(state.removedIds);
      nextRemoved.add(action.id);
      const nextExpanded =
        state.expandedExercise === action.index
          ? null
          : state.expandedExercise !== null && state.expandedExercise > action.index
            ? state.expandedExercise - 1
            : state.expandedExercise;
      return {
        ...state,
        removedIds: nextRemoved,
        orderedIds: state.orderedIds ? state.orderedIds.filter((id) => id !== action.id) : null,
        deleteConfirm: null,
        expandedExercise: nextExpanded,
      };
    }
    case 'SET_DELETE_CONFIRM':
      return { ...state, deleteConfirm: action.index };
    case 'TOGGLE_EXPAND':
      return {
        ...state,
        expandedExercise: state.expandedExercise === action.index ? null : action.index,
      };
    case 'TOGGLE_SUPERSET_MODE': {
      const next = !state.supersetMode;
      return { ...state, supersetMode: next, selectedIds: next ? state.selectedIds : [] };
    }
    case 'TOGGLE_SELECT_ID': {
      const exists = state.selectedIds.includes(action.id);
      return {
        ...state,
        selectedIds: exists
          ? state.selectedIds.filter((x) => x !== action.id)
          : [...state.selectedIds, action.id],
      };
    }
    case 'CLEAR_SUPERSET_SELECTION':
      return { ...state, supersetMode: false, selectedIds: [] };
  }
}

const getCompletedSets = (exercise: Exercise) =>
  exercise.sets?.filter((s) => s.completedAt).length || 0;

const getTotalSets = (exercise: Exercise) => exercise.sets?.length || 0;

const ExerciseReorder: React.FC<ExerciseReorderProps> = ({
  exercises,
  currentIndex,
  onReorder,
  onSelectExercise,
  onDeleteExercise,
  onEditSet,
  onDeleteSet,
  supersetGroups = EMPTY_SUPERSET_GROUPS,
  onCreateSupersetGroup,
  onClose,
}) => {
  const [state, dispatch] = useReducer(reorderUiReducer, INITIAL_UI_STATE);
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    },
    []
  );

  // Derive the displayed list directly from `exercises` + local order/removal overrides
  // so upstream edits (e.g. SetEditRow mutations) stay in sync without syncing state in an effect.
  const items = useMemo(() => {
    const available = exercises.filter((e) => !state.removedIds.has(e.id));
    if (!state.orderedIds) return available;
    const byId = new Map(available.map((e) => [e.id, e]));
    const kept: Exercise[] = [];
    const seen = new Set<string>();
    for (const id of state.orderedIds) {
      const match = byId.get(id);
      if (match) {
        kept.push(match);
        seen.add(id);
      }
    }
    for (const ex of available) {
      if (!seen.has(ex.id)) kept.push(ex);
    }
    return kept;
  }, [exercises, state.orderedIds, state.removedIds]);

  const supersetMembership = useMemo(() => {
    const map = new Map<string, { groupIndex: number; position: number; total: number }>();
    supersetGroups.forEach((group, groupIndex) => {
      group.exercises.forEach((id, position) => {
        map.set(id, { groupIndex, position: position + 1, total: group.exercises.length });
      });
    });
    return map;
  }, [supersetGroups]);

  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    exercises.forEach((e, i) => map.set(e.id, i));
    return map;
  }, [exercises]);

  const toggleSupersetMode = useCallback(() => dispatch({ type: 'TOGGLE_SUPERSET_MODE' }), []);

  const confirmSuperset = useCallback(() => {
    if (state.selectedIds.length < 2 || !onCreateSupersetGroup) return;
    onCreateSupersetGroup(state.selectedIds);
    dispatch({ type: 'CLEAR_SUPERSET_SELECTION' });
  }, [state.selectedIds, onCreateSupersetGroup]);

  const handleReorder = useCallback((newOrder: Exercise[]) => {
    dispatch({ type: 'SET_ORDER', ids: newOrder.map((e) => e.id) });
  }, []);

  const handleMove = useCallback(
    (index: number, direction: 'up' | 'down') => {
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= items.length) return;
      const ids = items.map((e) => e.id);
      const moved = ids[index];
      const swapped = ids[target];
      if (!moved || !swapped) return;
      ids[index] = swapped;
      ids[target] = moved;
      dispatch({ type: 'SET_ORDER', ids });
    },
    [items]
  );

  const handleSave = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onReorder(items);
      onClose();
    },
    [items, onReorder, onClose]
  );

  const handleClose = useCallback(
    (e?: React.MouseEvent) => {
      e?.preventDefault();
      e?.stopPropagation();
      onClose();
    },
    [onClose]
  );

  const handleDelete = useCallback(
    (index: number, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (state.deleteConfirm === index) {
        if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
        const exerciseToDelete = items[index];
        if (exerciseToDelete) {
          dispatch({ type: 'REMOVE_EXERCISE', id: exerciseToDelete.id, index });
          const originalIdx = exercises.findIndex((ex) => ex.id === exerciseToDelete.id);
          if (originalIdx !== -1) {
            onDeleteExercise?.(originalIdx);
          }
        }
      } else {
        dispatch({ type: 'SET_DELETE_CONFIRM', index });
        if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = setTimeout(() => {
          dispatch({ type: 'SET_DELETE_CONFIRM', index: null });
        }, 3000);
      }
    },
    [state.deleteConfirm, items, exercises, onDeleteExercise]
  );

  const handleToggleExpand = useCallback((index: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dispatch({ type: 'TOGGLE_EXPAND', index });
  }, []);

  const handleItemSelect = useCallback(
    (index: number, id: string) => {
      if (state.supersetMode) {
        dispatch({ type: 'TOGGLE_SELECT_ID', id });
      } else {
        onSelectExercise(index);
        onClose();
      }
    },
    [state.supersetMode, onSelectExercise, onClose]
  );

  return (
    <ModalOverlay
      isOpen
      onClose={onClose}
      variant="bottomSheet"
      zLevel="extreme"
      backdropOpacity={60}
      blur="sm"
      trapFocus
      lockScroll
      closeOnBackdropClick
      closeOnEscape
      ariaLabel={state.supersetMode ? 'בחרו תרגילים לסופרסט' : 'סדר תרגילים'}
    >
      <div
        className="w-full flex flex-col overflow-hidden rounded-t-[24px] max-h-[85dvh]"
        style={{
          background: 'var(--fs-surface)',
          borderTop: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-deep)',
        }}
      >
        <ExerciseReorderHeader
          supersetMode={state.supersetMode}
          selectedCount={state.selectedIds.length}
          canCreateSuperset={Boolean(onCreateSupersetGroup) && items.length >= 2}
          onConfirmSuperset={confirmSuperset}
          onToggleSupersetMode={toggleSupersetMode}
          onSave={handleSave}
          onClose={handleClose}
        />

        {/* Exercise List */}
        <div className="p-4 overflow-y-auto overscroll-contain max-h-[calc(85dvh-120px)]">
          <Reorder.Group
            axis="y"
            values={items}
            onReorder={handleReorder}
            className="flex flex-col gap-2"
          >
            {items.map((exercise, index) => {
              const membership = exercise.id ? supersetMembership.get(exercise.id) : undefined;
              const isSelected = state.selectedIds.includes(exercise.id);
              return (
                <ExerciseReorderItem
                  key={exercise.id}
                  exercise={exercise}
                  index={index}
                  originalIndex={indexById.get(exercise.id) ?? -1}
                  total={items.length}
                  isActive={index === currentIndex}
                  isExpanded={state.expandedExercise === index}
                  completedSets={getCompletedSets(exercise)}
                  totalSets={getTotalSets(exercise)}
                  isDeleteConfirm={state.deleteConfirm === index}
                  {...(membership ? { supersetMembership: membership } : {})}
                  selectMode={state.supersetMode}
                  isSelected={isSelected}
                  onSelect={handleItemSelect}
                  onDelete={handleDelete}
                  onToggleExpand={handleToggleExpand}
                  onMove={handleMove}
                  {...(onEditSet ? { onEditSet } : {})}
                  {...(onDeleteSet ? { onDeleteSet } : {})}
                />
              );
            })}
          </Reorder.Group>

          {items.length === 0 && (
            <div className="text-center py-12">
              <p
                className="font-semibold text-lg"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
              >
                אין תרגילים
              </p>
              <p
                className="text-sm mt-1"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                הוסיפו תרגילים באימון
              </p>
            </div>
          )}
        </div>

        <div style={{ height: 'env(safe-area-inset-bottom, 16px)' }} />
      </div>
    </ModalOverlay>
  );
};

export default memo(ExerciseReorder);
