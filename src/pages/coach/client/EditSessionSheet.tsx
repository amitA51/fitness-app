// ============================================================================
// COACH — edit/create a trainee workout session (Fresh Steel / Obsidian)
// ============================================================================

import { Plus, Trash2 } from 'lucide-react';
import { useId, useReducer, useState } from 'react';
import { CardioEffortLine } from '../../../components/cardio/CardioEffortLine';
import { Button } from '../../../components/ui/Button';
import { showToast } from '../../../components/ui/GlobalToast';
import { Input } from '../../../components/ui/Input';
import { Sheet } from '../../../components/ui/Sheet';
import { createClientSession, updateClientSession } from '../../../services/coach/coachApi';
import type { WorkoutSession } from '../../../types';
import type { CardioEffort } from '../../../utils/cardio/session';
import { todayStr } from '../../../utils/dateUtils';
import { generateId } from '../../../utils/id';
import {
  type EditableExercise,
  SECONDS_PER_MINUTE,
  blankSet,
  buildExercises,
  localNoonIso,
  minutesText,
  toEditableExercises,
} from './editSessionUtils';

interface EditSessionSheetProps {
  clientId: string;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Pass an existing session to edit; omit to create a new one. */
  initial?: WorkoutSession;
}

interface SessionFormState {
  title: string;
  date: string;
  durationMin: string;
  exercises: EditableExercise[];
  error: string | null;
  exercisesError: string | null;
}

type SessionFormAction =
  | { type: 'setTitle'; value: string }
  | { type: 'setDate'; value: string }
  | { type: 'setDurationMin'; value: string }
  | { type: 'addExercise' }
  | { type: 'removeExercise'; exId: string }
  | { type: 'setExerciseName'; exId: string; name: string }
  | { type: 'addSet'; exId: string }
  | { type: 'removeSet'; exId: string; setId: string }
  | { type: 'setSetField'; exId: string; setId: string; field: 'reps' | 'weight'; value: string }
  | { type: 'setError'; value: string | null }
  | { type: 'setExercisesError'; value: string | null };

function createSessionFormState(initial?: WorkoutSession): SessionFormState {
  return {
    title: initial?.notes ?? '',
    date: initial?.date ?? todayStr(),
    durationMin: minutesText(initial?.duration),
    exercises: toEditableExercises(initial),
    error: null,
    exercisesError: null,
  };
}

function sessionFormReducer(state: SessionFormState, action: SessionFormAction): SessionFormState {
  switch (action.type) {
    case 'setTitle':
      return { ...state, title: action.value };
    case 'setDate':
      return { ...state, date: action.value };
    case 'setDurationMin':
      return { ...state, durationMin: action.value };
    case 'addExercise':
      return {
        ...state,
        exercises: [...state.exercises, { id: generateId('ex'), name: '', sets: [blankSet()] }],
      };
    case 'removeExercise':
      return {
        ...state,
        exercises: state.exercises.filter((ex) => ex.id !== action.exId),
      };
    case 'setExerciseName':
      return {
        ...state,
        exercises: state.exercises.map((ex) =>
          ex.id === action.exId ? { ...ex, name: action.name } : ex
        ),
      };
    case 'addSet':
      return {
        ...state,
        exercises: state.exercises.map((ex) =>
          ex.id === action.exId ? { ...ex, sets: [...ex.sets, blankSet()] } : ex
        ),
      };
    case 'removeSet':
      return {
        ...state,
        exercises: state.exercises.map((ex) =>
          ex.id === action.exId ? { ...ex, sets: ex.sets.filter((s) => s.id !== action.setId) } : ex
        ),
      };
    case 'setSetField':
      return {
        ...state,
        exercises: state.exercises.map((ex) =>
          ex.id === action.exId
            ? {
                ...ex,
                sets: ex.sets.map((s) =>
                  s.id === action.setId ? { ...s, [action.field]: action.value } : s
                ),
              }
            : ex
        ),
      };
    case 'setError':
      return { ...state, error: action.value };
    case 'setExercisesError':
      return { ...state, exercisesError: action.value };
  }
}

export function EditSessionSheet({
  clientId,
  isOpen,
  onClose,
  onSaved,
  initial,
}: EditSessionSheetProps) {
  const formId = useId();
  const [busy, setBusy] = useState(false);

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={initial?.id ? 'עריכת אימון' : 'הוספת אימון'}
      footer={
        <Button type="submit" form={formId} variant="primary" fullWidth isLoading={busy}>
          שמירה
        </Button>
      }
    >
      {isOpen && (
        <EditSessionForm
          key={initial?.id ?? 'new'}
          formId={formId}
          clientId={clientId}
          initial={initial}
          onClose={onClose}
          onSaved={onSaved}
          onBusyChange={setBusy}
        />
      )}
    </Sheet>
  );
}

function EditSessionForm({
  formId,
  clientId,
  initial,
  onClose,
  onSaved,
  onBusyChange,
}: {
  formId: string;
  clientId: string;
  initial?: WorkoutSession;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [form, dispatch] = useReducer(sessionFormReducer, initial, createSessionFormState);

  const save = async () => {
    if (!form.date) {
      dispatch({ type: 'setError', value: 'יש לבחור תאריך' });
      return;
    }
    dispatch({ type: 'setError', value: null });
    const builtExercises = buildExercises(
      form.exercises,
      initial?.endTime ?? initial?.startTime ?? new Date().toISOString()
    );
    if (builtExercises.length === 0) {
      dispatch({ type: 'setExercisesError', value: 'יש להוסיף לפחות תרגיל אחד' });
      return;
    }
    dispatch({ type: 'setExercisesError', value: null });
    onBusyChange(true);
    try {
      const durationUnchanged = !!initial && form.durationMin === minutesText(initial.duration);
      const durationSeconds = durationUnchanged
        ? initial.duration
        : form.durationMin
          ? Number(form.durationMin) * SECONDS_PER_MINUTE
          : 0;
      const keepTimes = !!initial?.startTime && form.date === initial.date;
      const patch: Partial<WorkoutSession> = {
        notes: form.title.trim(),
        date: form.date,
        startTime: keepTimes ? initial.startTime : localNoonIso(form.date),
        endTime: keepTimes ? (initial.endTime ?? initial.startTime) : localNoonIso(form.date),
        duration: Number.isFinite(durationSeconds) ? durationSeconds : 0,
        exercises: builtExercises,
      };
      const res = initial?.id
        ? await updateClientSession(clientId, initial.id, patch)
        : await createClientSession(clientId, patch);
      if (res.error) {
        showToast('השמירה נכשלה', 'error');
        return;
      }
      showToast('האימון נשמר', 'success');
      onSaved();
      onClose();
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <form
      id={formId}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex flex-col gap-4"
    >
      <Input
        label="כותרת"
        value={form.title}
        onChange={(e) => dispatch({ type: 'setTitle', value: e.target.value })}
        placeholder="לדוגמה: אימון רגליים"
      />
      <div className="grid grid-cols-2 gap-2">
        <Input
          label="תאריך"
          type="date"
          dir="ltr"
          value={form.date}
          max={todayStr()}
          error={form.error ?? undefined}
          onChange={(e) => dispatch({ type: 'setDate', value: e.target.value })}
        />
        <Input
          label="משך"
          type="number"
          inputMode="numeric"
          dir="ltr"
          unit="דק׳"
          value={form.durationMin}
          onChange={(e) => dispatch({ type: 'setDurationMin', value: e.target.value })}
        />
      </div>

      {/* Per-exercise editable set rows */}
      <div className="flex flex-col gap-3">
        {form.exercises.map((ex) =>
          ex.cardio ? (
            <CardioExerciseRow
              key={ex.id}
              name={ex.name}
              effort={ex.cardio.effort}
              onRemove={() => dispatch({ type: 'removeExercise', exId: ex.id })}
            />
          ) : (
            <div
              key={ex.id}
              className="flex flex-col gap-2 p-3 border border-[var(--color-border)] rounded-[var(--radius-xl)] bg-[var(--fs-surface)]"
            >
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <Input
                    label="תרגיל"
                    value={ex.name}
                    onChange={(e) =>
                      dispatch({ type: 'setExerciseName', exId: ex.id, name: e.target.value })
                    }
                    placeholder="שם התרגיל"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => dispatch({ type: 'removeExercise', exId: ex.id })}
                  aria-label="מחיקת תרגיל"
                  className="shrink-0"
                >
                  <Trash2 size={18} aria-hidden="true" />
                </Button>
              </div>

              {ex.sets.map((s, i) => (
                <div key={s.id} className="flex items-end gap-2">
                  <span
                    className="font-mono text-xs text-[var(--fs-muted)] min-w-6 pb-3.5"
                    dir="ltr"
                  >
                    {i + 1}
                  </span>
                  <div className="flex-1">
                    <Input
                      label="חזרות"
                      type="number"
                      inputMode="numeric"
                      dir="ltr"
                      value={s.reps}
                      onChange={(e) =>
                        dispatch({
                          type: 'setSetField',
                          exId: ex.id,
                          setId: s.id,
                          field: 'reps',
                          value: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="flex-1">
                    <Input
                      label="משקל"
                      type="number"
                      inputMode="decimal"
                      dir="ltr"
                      unit="ק״ג"
                      value={s.weight}
                      onChange={(e) =>
                        dispatch({
                          type: 'setSetField',
                          exId: ex.id,
                          setId: s.id,
                          field: 'weight',
                          value: e.target.value,
                        })
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => dispatch({ type: 'removeSet', exId: ex.id, setId: s.id })}
                    aria-label="מחיקת סט"
                    className="shrink-0"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </Button>
                </div>
              ))}

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => dispatch({ type: 'addSet', exId: ex.id })}
              >
                <Plus size={14} aria-hidden="true" /> הוספת סט
              </Button>
            </div>
          )
        )}
      </div>

      <Button
        type="button"
        variant="secondary"
        fullWidth
        onClick={() => dispatch({ type: 'addExercise' })}
      >
        <Plus size={16} aria-hidden="true" /> הוספת תרגיל
      </Button>

      {form.exercisesError && (
        <p
          role="alert"
          className="m-0 font-body text-[13px] font-semibold text-[var(--color-error-fg)]"
        >
          {form.exercisesError}
        </p>
      )}
    </form>
  );
}

/** A run / treadmill block: its time and distance, read-only, removable. */
function CardioExerciseRow({
  name,
  effort,
  onRemove,
}: {
  name: string;
  effort: CardioEffort | null;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-2 p-3 border border-[var(--color-border)] rounded-[var(--radius-xl)] bg-[var(--fs-surface)]">
      <div className="flex-1 min-w-0">
        <p className="m-0 font-body text-sm font-semibold text-[var(--fs-ink)]">
          <bdi>{name}</bdi>
        </p>
        <p className="mt-0.5 mb-0 font-body text-[13px] text-[var(--fs-muted)]">
          {effort ? <CardioEffortLine effort={effort} /> : 'לא תועדו זמן או מרחק'}
        </p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onRemove}
        aria-label={`מחיקת ${name}`}
        className="shrink-0"
      >
        <Trash2 size={18} aria-hidden="true" />
      </Button>
    </div>
  );
}

export default EditSessionSheet;
