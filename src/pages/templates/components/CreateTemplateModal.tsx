// ============================================================================
// CreateTemplateModal — the ONE sheet that builds or edits a template.
// ============================================================================
// Supports inline sets/reps/rest customization, exercise reordering, and a
// multi-select picker with muscle-group filters so building a 6-exercise
// workout takes seconds instead of six separate picker round-trips.

import { AnimatePresence, m } from 'framer-motion';
import { Plus } from 'lucide-react';
import { useCallback, useId, useMemo, useReducer } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import { matchesMuscleFilter } from '../../../constants/muscleNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { getPersonalExercises } from '../../../services/workoutDb';
import type { PersonalExercise, WorkoutTemplate } from '../../../types';
import { cn } from '../../../utils/styles';
import type { TemplateExerciseInput } from '../types';
import { MuscleCoverageStrip } from './MuscleCoverageStrip';
import { TemplateExerciseDraftRow } from './TemplateExerciseDraftRow';
import { TemplateExercisePickerPanel } from './TemplateExercisePickerPanel';
import {
  type ExerciseNumericPatch,
  createTemplateReducer,
  estimateTemplateMinutes,
  initCreateTemplateState,
} from './createTemplateState';
import '../templates.css';

export type { TemplateExerciseInput } from '../types';

interface CreateTemplateModalProps {
  /** When provided the sheet edits this template instead of creating a new one. */
  template?: WorkoutTemplate | undefined;
  onClose: () => void;
  onCreate: (name: string, exercises: TemplateExerciseInput[]) => Promise<void>;
}

export function CreateTemplateModal({ template, onClose, onCreate }: CreateTemplateModalProps) {
  const isEditing = template != null;
  const templateNameId = useId();
  const reduceMotion = useReducedMotion() ?? false;
  const [state, dispatch] = useReducer(createTemplateReducer, template, initCreateTemplateState);

  const openPicker = useCallback(() => {
    dispatch({ type: 'OPEN_PICKER' });
    if (state.allExercises.length === 0) {
      getPersonalExercises()
        .then((exs) => dispatch({ type: 'SET_ALL_EXERCISES', exercises: exs }))
        .catch(() => {
          /* non-blocking */
        });
    }
  }, [state.allExercises.length]);

  const closePicker = useCallback(() => {
    dispatch({ type: 'CLOSE_PICKER' });
  }, []);

  const handleDismiss = useCallback((): void => {
    if (state.showExercisePicker) {
      dispatch({ type: 'CLOSE_PICKER' });
      return;
    }
    onClose();
  }, [state.showExercisePicker, onClose]);

  const addedCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ex of state.exercises) {
      const key = ex.exerciseId || ex.exerciseName;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [state.exercises]);

  const filteredExercises = useMemo(() => {
    const q = state.exerciseSearch.trim().toLowerCase();
    return state.allExercises.filter((ex) => {
      const nameMatch = !q || (ex.name || '').toLowerCase().includes(q);
      if (!nameMatch) return false;
      if (state.muscleFilter === 'all') return true;
      return matchesMuscleFilter(state.muscleFilter, ex);
    });
  }, [state.allExercises, state.exerciseSearch, state.muscleFilter]);

  const estimatedMinutes = useMemo(
    () => estimateTemplateMinutes(state.exercises),
    [state.exercises]
  );

  const handleAddExercise = useCallback((exercise: PersonalExercise) => {
    dispatch({ type: 'ADD_EXERCISE', exercise });
  }, []);

  const handleRemoveExercise = useCallback((clientId: string) => {
    dispatch({ type: 'REMOVE_EXERCISE', clientId });
  }, []);

  const handleUpdateExercise = useCallback((clientId: string, patch: ExerciseNumericPatch) => {
    dispatch({ type: 'UPDATE_EXERCISE', clientId, patch });
  }, []);

  const handleMoveExercise = useCallback((index: number, direction: -1 | 1) => {
    dispatch({ type: 'MOVE_EXERCISE', index, direction });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = state.name.trim();
    if (!trimmed) {
      dispatch({ type: 'SET_ERROR', error: 'תנו שם לתבנית' });
      return;
    }
    dispatch({ type: 'SUBMIT_START' });
    try {
      await onCreate(
        trimmed,
        state.exercises.map(({ clientId: _clientId, ...exercise }) => exercise)
      );
    } catch {
      dispatch({
        type: 'SUBMIT_ERROR',
        error: isEditing
          ? 'לא הצלחנו לשמור את השינויים. נסו שוב.'
          : 'לא הצלחנו ליצור את התבנית. נסו שוב.',
      });
    }
  };

  return (
    <Sheet
      isOpen
      onClose={handleDismiss}
      title={isEditing ? 'עריכת תבנית' : 'תבנית חדשה'}
      initialFocusSelector="[data-template-name-input]"
      desktopSize="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5" dir="rtl">
        {/* Name Input */}
        <div>
          <label htmlFor={templateNameId} className="tpl-modal-label">
            שם התבנית
          </label>
          <input
            id={templateNameId}
            type="text"
            dir="auto"
            value={state.name}
            onChange={(e) => dispatch({ type: 'SET_NAME', name: e.target.value })}
            placeholder="למשל: אימון חזה + כתפיים"
            data-template-name-input
            className="tpl-modal-input focus-ring"
          />
          {state.error && (
            <m.p
              role="alert"
              initial={reduceMotion ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduceMotion ? { duration: 0 } : undefined}
              className="tpl-modal-error"
            >
              {state.error}
            </m.p>
          )}
        </div>

        {/* Exercise Builder Section */}
        <div>
          <span className="tpl-modal-label">
            תרגילים
            {state.exercises.length > 0 && (
              <span className="tpl-modal-count ms-2 kinetic-number" dir="ltr">
                {state.exercises.length}
              </span>
            )}
          </span>

          {state.exercises.length > 0 && (
            <div className="flex flex-col gap-2.5 mb-3">
              {state.exercises.map((ex, idx) => (
                <TemplateExerciseDraftRow
                  key={ex.clientId}
                  exercise={ex}
                  index={idx}
                  totalCount={state.exercises.length}
                  reduceMotion={reduceMotion}
                  onMove={handleMoveExercise}
                  onRemove={handleRemoveExercise}
                  onUpdate={handleUpdateExercise}
                />
              ))}
            </div>
          )}

          {/* Add Exercise button */}
          <m.button
            type="button"
            whileTap={reduceMotion ? undefined : { scale: 0.97 }}
            onClick={openPicker}
            className="tpl-add-exercise-btn w-full flex items-center justify-center gap-2 focus-ring"
          >
            <Plus size={16} aria-hidden="true" />
            {state.exercises.length === 0 ? 'הוספת תרגיל ראשון' : 'הוספת תרגילים נוספים'}
          </m.button>
        </div>

        {/* Multi-select Exercise Picker Overlay */}
        <AnimatePresence>
          {state.showExercisePicker && (
            <TemplateExercisePickerPanel
              search={state.exerciseSearch}
              muscleFilter={state.muscleFilter}
              keepPickerOpen={state.keepPickerOpen}
              filteredExercises={filteredExercises}
              addedCounts={addedCounts}
              reduceMotion={reduceMotion}
              onSearchChange={(search) => dispatch({ type: 'SET_EXERCISE_SEARCH', search })}
              onMuscleFilterChange={(muscle) => dispatch({ type: 'SET_MUSCLE_FILTER', muscle })}
              onToggleKeepOpen={() => dispatch({ type: 'TOGGLE_KEEP_PICKER_OPEN' })}
              onAddExercise={handleAddExercise}
              onClose={closePicker}
            />
          )}
        </AnimatePresence>

        {state.exercises.length > 0 && (
          <div className="flex flex-col gap-3">
            <MuscleCoverageStrip exercises={state.exercises} variant="builder" />
            <div className="tpl-duration-summary">
              <span className="tpl-duration-label">זמן משוער</span>
              <span className="tpl-duration-value">
                <span dir="ltr" className="kinetic-number">
                  ~{estimatedMinutes}
                </span>{' '}
                דק׳
              </span>
            </div>
          </div>
        )}

        <m.button
          type="submit"
          disabled={state.isSubmitting}
          whileTap={reduceMotion || state.isSubmitting ? undefined : { scale: 0.98 }}
          className={cn(
            'start-workout-btn focus-ring',
            state.isSubmitting && 'tpl-submit-btn--busy'
          )}
        >
          {state.isSubmitting ? (
            <>
              <span className="tpl-submit-spinner" aria-hidden="true" />
              <span className="sr-only">שומר...</span>
            </>
          ) : (
            <>{isEditing ? 'שמירת תבנית' : 'יצירת תבנית'}</>
          )}
        </m.button>
      </form>
    </Sheet>
  );
}
