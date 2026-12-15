// ExerciseLibraryTab - fast, Hebrew-first exercise discovery.

import { AlertCircle, Plus } from 'lucide-react';
import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { translateEquipment } from '../../constants/equipmentNames';
import {
  levelRank,
  mechanicRank,
  translateForce,
  translateLevel,
  translateMechanic,
  translatePrimaryMuscle,
} from '../../constants/exerciseClassification';
import {
  matchesMuscleFilter,
  resolveMuscleKey,
  translateMuscle,
} from '../../constants/muscleNames';
import { WORKOUT } from '../../constants/workoutConstants';
import { searchAliasesFor } from '../../data/exercises/searchAliases';
import * as dataService from '../../services/dataService';
import type { CreatePersonalExerciseInput, PersonalExercise } from '../../types';
import { logger } from '../../utils/logger';
import { DeleteConfirmDialog } from './components/DeleteConfirmDialog';
import { ExerciseFilter } from './components/ExerciseFilter';
import { ExerciseForm } from './components/ExerciseForm';
import { ExerciseList } from './components/ExerciseList';
import './exercise-library.css';

interface ExerciseLibraryTabProps {
  onSelect?: (exercise: PersonalExercise) => void;
  isSelectionMode?: boolean;
  selectedIds?: Set<string>;
}

interface FormData {
  name: string;
  muscleGroup: string;
  category: string;
  equipment: string;
  tempo: string;
  tutorialText: string;
  defaultRestTime: number;
  defaultSets: number;
  notes: string;
}

type LoadStatus = 'loading' | 'ready' | 'error';
type SortMode = 'smart' | 'name' | 'level';

interface FilterState {
  muscleGroup: string;
  equipment: string;
  mechanic: string;
  force: string;
  level: string;
  sortMode: SortMode;
}

interface LibraryUiState {
  exercises: PersonalExercise[];
  loadStatus: LoadStatus;
  operationError: string | null;
  filters: FilterState;
  showAddForm: boolean;
  isSaving: boolean;
  isDeleting: boolean;
  deleteError: string | null;
  exerciseToDelete: PersonalExercise | null;
  formData: FormData;
}

type LibraryAction =
  | { type: 'LOAD_START' }
  | { type: 'LOAD_SUCCESS'; exercises: PersonalExercise[] }
  | { type: 'LOAD_ERROR' }
  | { type: 'SET_FILTER'; key: keyof FilterState; value: string }
  | { type: 'CLEAR_FILTERS' }
  | { type: 'OPEN_ADD_FORM'; initialName?: string }
  | { type: 'CLOSE_ADD_FORM' }
  | { type: 'SET_FORM_DATA'; formData: FormData }
  | { type: 'SAVE_START' }
  | { type: 'SAVE_SUCCESS'; created: PersonalExercise }
  | { type: 'SAVE_ERROR'; message: string }
  | { type: 'REQUEST_DELETE'; exercise: PersonalExercise }
  | { type: 'CANCEL_DELETE' }
  | { type: 'DELETE_START' }
  | { type: 'DELETE_SUCCESS'; id: string }
  | { type: 'DELETE_ERROR'; message: string };

const INITIAL_FILTERS: FilterState = {
  muscleGroup: 'all',
  equipment: 'all',
  mechanic: 'all',
  force: 'all',
  level: 'all',
  sortMode: 'smart',
};

const getInitialFormData = (): FormData => ({
  name: '',
  muscleGroup: '',
  category: 'strength',
  equipment: '',
  tempo: '',
  tutorialText: '',
  defaultRestTime: WORKOUT.DEFAULT_REST_TIME,
  defaultSets: WORKOUT.DEFAULT_SETS,
  notes: '',
});

const createInitialState = (): LibraryUiState => ({
  exercises: [],
  loadStatus: 'loading',
  operationError: null,
  filters: INITIAL_FILTERS,
  showAddForm: false,
  isSaving: false,
  isDeleting: false,
  deleteError: null,
  exerciseToDelete: null,
  formData: getInitialFormData(),
});

function libraryReducer(state: LibraryUiState, action: LibraryAction): LibraryUiState {
  switch (action.type) {
    case 'LOAD_START':
      return { ...state, loadStatus: 'loading', operationError: null };
    case 'LOAD_SUCCESS':
      return { ...state, exercises: action.exercises, loadStatus: 'ready' };
    case 'LOAD_ERROR':
      return { ...state, loadStatus: 'error' };
    case 'SET_FILTER':
      return { ...state, filters: { ...state.filters, [action.key]: action.value } };
    case 'CLEAR_FILTERS':
      return { ...state, filters: INITIAL_FILTERS };
    case 'OPEN_ADD_FORM':
      return {
        ...state,
        operationError: null,
        showAddForm: true,
        formData: action.initialName
          ? { ...state.formData, name: action.initialName }
          : state.formData,
      };
    case 'CLOSE_ADD_FORM':
      return state.isSaving ? state : { ...state, showAddForm: false };
    case 'SET_FORM_DATA':
      return { ...state, formData: action.formData };
    case 'SAVE_START':
      return { ...state, isSaving: true, operationError: null };
    case 'SAVE_SUCCESS':
      return {
        ...state,
        isSaving: false,
        showAddForm: false,
        exercises: [action.created, ...state.exercises],
        formData: getInitialFormData(),
      };
    case 'SAVE_ERROR':
      return { ...state, isSaving: false, operationError: action.message };
    case 'REQUEST_DELETE':
      return { ...state, deleteError: null, exerciseToDelete: action.exercise };
    case 'CANCEL_DELETE':
      return state.isDeleting ? state : { ...state, deleteError: null, exerciseToDelete: null };
    case 'DELETE_START':
      return { ...state, isDeleting: true, deleteError: null };
    case 'DELETE_SUCCESS':
      return {
        ...state,
        isDeleting: false,
        exerciseToDelete: null,
        exercises: state.exercises.filter((ex) => ex.id !== action.id),
      };
    case 'DELETE_ERROR':
      return { ...state, isDeleting: false, deleteError: action.message };
  }
}

const formDataToExerciseInput = (formData: FormData): CreatePersonalExerciseInput =>
  ({
    name: formData.name.trim(),
    targetMuscle: formData.muscleGroup || 'Other',
    secondaryMuscles: [],
    equipment: formData.equipment,
    instructions: '',
    videoUrl: null,
    imageUrl: null,
    isCustom: true,
    isTimed: false,
    muscleGroup: formData.muscleGroup || 'Other',
    category: formData.category || 'strength',
    tempo: formData.tempo.trim() || undefined,
    tutorialText: formData.tutorialText.trim() || undefined,
    defaultRestTime: formData.defaultRestTime,
    defaultSets: formData.defaultSets,
    notes: formData.notes.trim() || undefined,
    userId: '',
    lastWeight: null,
    lastReps: null,
    personalRecords: [],
  }) as CreatePersonalExerciseInput;

const normalizeSearch = (value: string | undefined): string =>
  (value ?? '').trim().toLocaleLowerCase('he');

const SORT_LABELS: Record<SortMode, string> = {
  smart: 'מומלץ',
  name: 'שם',
  level: 'רמה',
};

const SKELETON_ROWS = ['row-a', 'row-b', 'row-c', 'row-d'] as const;

function filterAndSortExercises(
  exercises: PersonalExercise[],
  deferredQuery: string,
  filters: FilterState
): PersonalExercise[] {
  const query = normalizeSearch(deferredQuery);

  return exercises
    .filter((exercise) => {
      const muscleKey = resolveMuscleKey(exercise);
      const searchableText = normalizeSearch(
        [
          exercise.name,
          ...searchAliasesFor(exercise.name),
          muscleKey,
          translateMuscle(muscleKey),
          exercise.equipment,
          translateEquipment(exercise.equipment),
          exercise.category,
          exercise.notes,
          translatePrimaryMuscle(exercise.primaryMuscle),
          translateMechanic(exercise.mechanic),
          translateForce(exercise.force),
          translateLevel(exercise.level),
        ]
          .filter(Boolean)
          .join(' ')
      );
      return (
        (!query || searchableText.includes(query)) &&
        matchesMuscleFilter(filters.muscleGroup, exercise) &&
        (filters.equipment === 'all' || exercise.equipment === filters.equipment) &&
        (filters.mechanic === 'all' || exercise.mechanic === filters.mechanic) &&
        (filters.force === 'all' || exercise.force === filters.force) &&
        (filters.level === 'all' || exercise.level === filters.level)
      );
    })
    .sort((a, b) => {
      const aName = normalizeSearch(a.name);
      const bName = normalizeSearch(b.name);
      const byName = () => aName.localeCompare(bName, 'he');

      if (filters.sortMode === 'name') return byName();
      if (filters.sortMode === 'level') {
        const byLevel = levelRank(a.level) - levelRank(b.level);
        return byLevel !== 0 ? byLevel : byName();
      }

      if (query) {
        const aStarts = aName.startsWith(query);
        const bStarts = bName.startsWith(query);
        if (aStarts !== bStarts) return aStarts ? -1 : 1;
        return byName();
      }
      const byMechanic = mechanicRank(a.mechanic) - mechanicRank(b.mechanic);
      if (byMechanic !== 0) return byMechanic;
      const byLevel = levelRank(a.level) - levelRank(b.level);
      if (byLevel !== 0) return byLevel;
      return byName();
    });
}

const ExerciseLibraryTab: React.FC<ExerciseLibraryTabProps> = ({
  onSelect,
  isSelectionMode = false,
  selectedIds,
}) => {
  const [state, dispatch] = useReducer(libraryReducer, undefined, createInitialState);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const {
    exercises,
    loadStatus,
    operationError,
    filters,
    showAddForm,
    isSaving,
    isDeleting,
    deleteError,
    exerciseToDelete,
    formData,
  } = state;

  const loadExercises = useCallback(async () => {
    dispatch({ type: 'LOAD_START' });
    try {
      const data = await dataService.getPersonalExercises();
      dispatch({ type: 'LOAD_SUCCESS', exercises: data });
    } catch (error) {
      logger.workout.error('Failed to load personal exercises', error);
      dispatch({ type: 'LOAD_ERROR' });
    }
  }, []);

  useEffect(() => {
    void loadExercises();
  }, [loadExercises]);

  const handleDelete = useCallback((exercise: PersonalExercise, e: React.MouseEvent) => {
    e.stopPropagation();
    dispatch({ type: 'REQUEST_DELETE', exercise });
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!exerciseToDelete || isDeleting) return;
    dispatch({ type: 'DELETE_START' });
    try {
      await dataService.deletePersonalExercise(exerciseToDelete.id);
      dispatch({ type: 'DELETE_SUCCESS', id: exerciseToDelete.id });
    } catch (error) {
      logger.workout.error('Failed to delete personal exercise', error);
      dispatch({ type: 'DELETE_ERROR', message: 'לא הצלחנו למחוק את התרגיל. נסו שוב.' });
    }
  }, [exerciseToDelete, isDeleting]);

  const cancelDelete = useCallback(() => dispatch({ type: 'CANCEL_DELETE' }), []);

  const handleCreate = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!formData.name.trim() || isSaving) return;

      dispatch({ type: 'SAVE_START' });
      try {
        const created = await dataService.createPersonalExercise(formDataToExerciseInput(formData));
        dispatch({ type: 'SAVE_SUCCESS', created });
      } catch (error) {
        logger.workout.error('Failed to create personal exercise', error);
        dispatch({
          type: 'SAVE_ERROR',
          message: 'לא הצלחנו לשמור את התרגיל. הפרטים נשארו בטופס.',
        });
      }
    },
    [formData, isSaving]
  );

  const filteredExercises = useMemo(
    () => filterAndSortExercises(exercises, deferredSearchQuery, filters),
    [exercises, deferredSearchQuery, filters]
  );

  const activeFilterCount = [
    filters.muscleGroup,
    filters.equipment,
    filters.mechanic,
    filters.force,
    filters.level,
  ].filter((value) => value !== 'all').length;

  const hasActiveFilters = Boolean(searchQuery.trim()) || activeFilterCount > 0;
  const isFilterStale = searchQuery !== deferredSearchQuery;

  const sectionRef = useRef<HTMLElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const toolbar = toolbarRef.current;
    const section = sectionRef.current;
    if (!toolbar || !section) return;

    const publishHeight = () => {
      section.style.setProperty(
        '--exercise-toolbar-block-size',
        `${Math.round(toolbar.getBoundingClientRect().height)}px`
      );
    };
    publishHeight();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(publishHeight);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);

  const filterSignature = `${deferredSearchQuery}\u0000${filters.muscleGroup}\u0000${filters.equipment}`;
  const lastFilterSignatureRef = useRef(filterSignature);

  useEffect(() => {
    if (lastFilterSignatureRef.current === filterSignature) return;
    lastFilterSignatureRef.current = filterSignature;
    const section = sectionRef.current;
    if (section) section.scrollTop = 0;
  }, [filterSignature]);

  const clearFilters = useCallback(() => {
    setSearchQuery('');
    dispatch({ type: 'CLEAR_FILTERS' });
  }, []);

  const emptyTitle = searchQuery.trim() ? 'לא מצאנו תרגיל מתאים' : 'אין תרגילים בסינון הזה';
  const emptyDescription = searchQuery.trim()
    ? 'נסו שם קצר יותר, שריר או סוג ציוד.'
    : activeFilterCount > 1
      ? 'הסינון צר מדי - נסו להסיר אחד מהתנאים.'
      : 'נקו את הסינון או צרו תרגיל חדש.';

  return (
    <section
      ref={sectionRef}
      className="exercise-library"
      aria-label="ספריית תרגילים"
      aria-busy={loadStatus === 'loading'}
    >
      <div className="exercise-library__toolbar" ref={toolbarRef}>
        <ExerciseFilter
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedMuscleGroup={filters.muscleGroup}
          onMuscleGroupChange={(value) =>
            dispatch({ type: 'SET_FILTER', key: 'muscleGroup', value })
          }
          selectedEquipment={filters.equipment}
          onEquipmentChange={(value) => dispatch({ type: 'SET_FILTER', key: 'equipment', value })}
          selectedMechanic={filters.mechanic}
          onMechanicChange={(value) => dispatch({ type: 'SET_FILTER', key: 'mechanic', value })}
          selectedForce={filters.force}
          onForceChange={(value) => dispatch({ type: 'SET_FILTER', key: 'force', value })}
          selectedLevel={filters.level}
          onLevelChange={(value) => dispatch({ type: 'SET_FILTER', key: 'level', value })}
          exercises={exercises}
          onSuggestionSelect={onSelect}
          resultCount={loadStatus === 'ready' ? filteredExercises.length : null}
          sortMode={filters.sortMode}
          sortLabels={SORT_LABELS}
          onSortChange={(value) => dispatch({ type: 'SET_FILTER', key: 'sortMode', value })}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={clearFilters}
        />
      </div>

      {operationError && (
        <div className="exercise-library__notice" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{operationError}</span>
        </div>
      )}

      {showAddForm && (
        <div className="exercise-library__create-wrap">
          <ExerciseForm
            formData={formData}
            onChange={(next) => dispatch({ type: 'SET_FORM_DATA', formData: next })}
            onSubmit={handleCreate}
            onCancel={() => dispatch({ type: 'CLOSE_ADD_FORM' })}
            isSubmitting={isSaving}
          />
        </div>
      )}

      {!showAddForm &&
        (!isSelectionMode || (loadStatus === 'ready' && filteredExercises.length === 0)) && (
          <div className="exercise-library__create-wrap">
            <button
              type="button"
              className="exercise-library__create-button"
              onClick={() => {
                const trimmed = searchQuery.trim();
                dispatch(
                  trimmed
                    ? { type: 'OPEN_ADD_FORM', initialName: trimmed }
                    : { type: 'OPEN_ADD_FORM' }
                );
              }}
            >
              <Plus aria-hidden="true" />
              {searchQuery.trim() && filteredExercises.length === 0
                ? `צרו תרגיל חדש: «${searchQuery.trim()}»`
                : 'צרו תרגיל חדש'}
            </button>
          </div>
        )}

      <div className="exercise-library__scroll" data-stale={isFilterStale}>
        {loadStatus === 'loading' && (
          <output className="exercise-library-skeleton" aria-label="טוען תרגילים">
            {SKELETON_ROWS.map((row) => (
              <div className="exercise-library-skeleton__row" key={row} aria-hidden="true" />
            ))}
          </output>
        )}

        {loadStatus === 'error' && (
          <div className="exercise-library-empty" role="alert">
            <div className="exercise-library-empty__icon">
              <AlertCircle aria-hidden="true" />
            </div>
            <h2>הספרייה לא נטענה</h2>
            <p>התרגילים השמורים לא נמחקו. נסו לטעון את הספרייה שוב.</p>
            <button type="button" className="exercise-library__retry" onClick={loadExercises}>
              נסו שוב
            </button>
          </div>
        )}

        {loadStatus === 'ready' && (
          <ExerciseList
            exercises={filteredExercises}
            isSelectionMode={isSelectionMode}
            selectedIds={selectedIds}
            onExerciseClick={onSelect}
            onDeleteExercise={handleDelete}
            emptyTitle={emptyTitle}
            emptyDescription={emptyDescription}
          />
        )}
      </div>

      <DeleteConfirmDialog
        exercise={exerciseToDelete}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
        isDeleting={isDeleting}
        errorMessage={deleteError}
      />
    </section>
  );
};

export default React.memo(ExerciseLibraryTab);
