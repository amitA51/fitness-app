// Fresh Steel / Obsidian design system — assignment-creation box (note + nutrition-target form)

import { useReducer } from 'react';
import { Button } from '../../../components/ui/Button';
import { showToast } from '../../../components/ui/GlobalToast';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../../constants/featureFlags';
import { createAssignment } from '../../../services/coach/assignmentService';
import { Section } from '../_shared';

interface AssignFormState {
  note: string;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  noteError: string | null;
  caloriesError: string | null;
  busyNote: boolean;
  busyTarget: boolean;
}

const INITIAL_ASSIGN_STATE: AssignFormState = {
  note: '',
  calories: '',
  protein: '',
  carbs: '',
  fat: '',
  noteError: null,
  caloriesError: null,
  busyNote: false,
  busyTarget: false,
};

type AssignAction =
  | { type: 'setNote'; value: string }
  | { type: 'setCalories'; value: string }
  | { type: 'setMacro'; field: 'protein' | 'carbs' | 'fat'; value: string }
  | { type: 'setNoteError'; value: string | null }
  | { type: 'setCaloriesError'; value: string | null }
  | { type: 'setBusyNote'; value: boolean }
  | { type: 'setBusyTarget'; value: boolean }
  | { type: 'resetNote' }
  | { type: 'resetTarget' };

function assignReducer(state: AssignFormState, action: AssignAction): AssignFormState {
  switch (action.type) {
    case 'setNote':
      return { ...state, note: action.value, noteError: null };
    case 'setCalories':
      return { ...state, calories: action.value, caloriesError: null };
    case 'setMacro':
      return { ...state, [action.field]: action.value };
    case 'setNoteError':
      return { ...state, noteError: action.value };
    case 'setCaloriesError':
      return { ...state, caloriesError: action.value };
    case 'setBusyNote':
      return { ...state, busyNote: action.value };
    case 'setBusyTarget':
      return { ...state, busyTarget: action.value };
    case 'resetNote':
      return { ...state, note: '', noteError: null };
    case 'resetTarget':
      return { ...state, calories: '', protein: '', carbs: '', fat: '', caloriesError: null };
  }
}

export function AssignBox({ clientId }: { clientId: string }) {
  const [form, dispatch] = useReducer(assignReducer, INITIAL_ASSIGN_STATE);

  const sendNote = async () => {
    if (!form.note.trim()) {
      dispatch({ type: 'setNoteError', value: 'יש להזין טקסט להמלצה' });
      return;
    }
    dispatch({ type: 'setNoteError', value: null });
    dispatch({ type: 'setBusyNote', value: true });
    try {
      await createAssignment({
        kind: 'note',
        title: 'המלצה',
        payload: { text: form.note.trim() },
        clientId,
      });
      dispatch({ type: 'resetNote' });
      showToast('ההמלצה נשלחה', 'success');
    } catch {
      showToast('השליחה נכשלה', 'error');
    } finally {
      dispatch({ type: 'setBusyNote', value: false });
    }
  };

  const sendTarget = async () => {
    const kcal = Number(form.calories);
    if (!form.calories.trim() || !Number.isFinite(kcal) || kcal <= 0) {
      dispatch({ type: 'setCaloriesError', value: 'יש להזין כמות קלוריות תקינה' });
      return;
    }
    dispatch({ type: 'setCaloriesError', value: null });
    dispatch({ type: 'setBusyTarget', value: true });
    try {
      const payload: Record<string, number> = { calories: kcal };
      const p = Number(form.protein);
      const c = Number(form.carbs);
      const f = Number(form.fat);
      if (p > 0) payload.protein = p;
      if (c > 0) payload.carbs = c;
      if (f > 0) payload.fat = f;
      await createAssignment({
        kind: 'nutrition_target',
        title: 'יעד תזונה',
        payload,
        clientId,
      });
      dispatch({ type: 'resetTarget' });
      showToast('יעד התזונה שויך', 'success');
    } catch {
      showToast('השליחה נכשלה', 'error');
    } finally {
      dispatch({ type: 'setBusyTarget', value: false });
    }
  };

  return (
    <Section title="שיוך והמלצות">
      <div className="mb-2">
        <Textarea
          value={form.note}
          onChange={(e) => dispatch({ type: 'setNote', value: e.target.value })}
          placeholder="כתבו המלצה למתאמן…"
          rows={2}
          aria-label="המלצה למתאמן"
        />
        {form.noteError && (
          <p
            role="alert"
            className="mt-1 mb-0 font-body text-xs font-semibold text-[var(--color-error-fg)]"
          >
            {form.noteError}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="primary"
        fullWidth
        isLoading={form.busyNote}
        onClick={sendNote}
      >
        שלחו המלצה
      </Button>
      {NUTRITION_TRAINEE_UI_ENABLED && (
        <div className="mt-3">
          <div className="flex gap-2 items-end mb-2">
            <div className="flex-1">
              <label
                htmlFor="assign-calories"
                className="block font-body text-xs text-[var(--fs-muted)] mb-1"
              >
                קלוריות
              </label>
              <Input
                id="assign-calories"
                type="number"
                inputMode="numeric"
                dir="ltr"
                value={form.calories}
                onChange={(e) => dispatch({ type: 'setCalories', value: e.target.value })}
                placeholder="קק״ל"
                aria-label="יעד קלוריות"
                error={form.caloriesError ?? undefined}
              />
            </div>
            <div className="flex-1">
              <label
                htmlFor="assign-protein"
                className="block font-body text-xs text-[var(--fs-muted)] mb-1"
              >
                חלבון (ג׳)
              </label>
              <Input
                id="assign-protein"
                type="number"
                inputMode="numeric"
                dir="ltr"
                value={form.protein}
                onChange={(e) =>
                  dispatch({ type: 'setMacro', field: 'protein', value: e.target.value })
                }
                placeholder="ג׳"
                aria-label="יעד חלבון בגרמים"
              />
            </div>
          </div>
          <div className="flex gap-2 items-end mb-2">
            <div className="flex-1">
              <label
                htmlFor="assign-carbs"
                className="block font-body text-xs text-[var(--fs-muted)] mb-1"
              >
                פחמימות (ג׳)
              </label>
              <Input
                id="assign-carbs"
                type="number"
                inputMode="numeric"
                dir="ltr"
                value={form.carbs}
                onChange={(e) =>
                  dispatch({ type: 'setMacro', field: 'carbs', value: e.target.value })
                }
                placeholder="ג׳"
                aria-label="יעד פחמימות בגרמים"
              />
            </div>
            <div className="flex-1">
              <label
                htmlFor="assign-fat"
                className="block font-body text-xs text-[var(--fs-muted)] mb-1"
              >
                שומן (ג׳)
              </label>
              <Input
                id="assign-fat"
                type="number"
                inputMode="numeric"
                dir="ltr"
                value={form.fat}
                onChange={(e) =>
                  dispatch({ type: 'setMacro', field: 'fat', value: e.target.value })
                }
                placeholder="ג׳"
                aria-label="יעד שומן בגרמים"
              />
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            fullWidth
            isLoading={form.busyTarget}
            onClick={sendTarget}
          >
            שייכו יעד תזונה
          </Button>
        </div>
      )}
    </Section>
  );
}
