// ============================================================================
// COACH — edit/create a trainee daily nutrition log (Fresh Steel / Obsidian)
// ============================================================================

import { useId, useReducer, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { showToast } from '../../../components/ui/GlobalToast';
import { Input } from '../../../components/ui/Input';
import { Sheet } from '../../../components/ui/Sheet';
import { Textarea } from '../../../components/ui/Textarea';
import { upsertClientNutritionLog } from '../../../services/coach/coachApi';
import { todayStr } from '../../../utils/dateUtils';

export interface EditNutritionInitial {
  id?: string;
  date?: string;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  notes?: string;
}

interface EditNutritionSheetProps {
  clientId: string;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Pass an existing log to edit; omit to create a new one. */
  initial?: EditNutritionInitial;
}

const numStr = (v: number | null | undefined): string => (v != null && v > 0 ? String(v) : '');

/** Parse an optional macro input: '' → undefined, otherwise a non-negative number. */
const parseOptionalMacro = (raw: string): number | undefined => {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

interface NutritionFormState {
  date: string;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  notes: string;
  dateError: string | null;
  caloriesError: string | null;
}

type NutritionField = 'date' | 'calories' | 'protein' | 'carbs' | 'fat' | 'notes';

type NutritionFormAction =
  | { type: 'setField'; field: NutritionField; value: string }
  | { type: 'setErrors'; dateError: string | null; caloriesError: string | null };

function createNutritionFormState(initial?: EditNutritionInitial): NutritionFormState {
  return {
    date: initial?.date ?? todayStr(),
    calories: numStr(initial?.calories),
    protein: numStr(initial?.protein),
    carbs: numStr(initial?.carbs),
    fat: numStr(initial?.fat),
    notes: initial?.notes ?? '',
    dateError: null,
    caloriesError: null,
  };
}

function nutritionFormReducer(
  state: NutritionFormState,
  action: NutritionFormAction
): NutritionFormState {
  switch (action.type) {
    case 'setField':
      return { ...state, [action.field]: action.value };
    case 'setErrors':
      return {
        ...state,
        dateError: action.dateError,
        caloriesError: action.caloriesError,
      };
  }
}

export function EditNutritionSheet({
  clientId,
  isOpen,
  onClose,
  onSaved,
  initial,
}: EditNutritionSheetProps) {
  const formId = useId();
  const [busy, setBusy] = useState(false);

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={initial?.id ? 'עריכת יומן תזונה' : 'הוספת יומן תזונה'}
      footer={
        <Button type="submit" form={formId} variant="primary" fullWidth isLoading={busy}>
          שמירה
        </Button>
      }
    >
      {isOpen && (
        <EditNutritionForm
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

function EditNutritionForm({
  formId,
  clientId,
  initial,
  onClose,
  onSaved,
  onBusyChange,
}: {
  formId: string;
  clientId: string;
  initial?: EditNutritionInitial;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [form, dispatch] = useReducer(nutritionFormReducer, initial, createNutritionFormState);

  const save = async () => {
    const kcal = Number(form.calories);
    const nextDateError = !form.date ? 'יש לבחור תאריך' : null;
    const nextCaloriesError =
      !Number.isFinite(kcal) || kcal <= 0 ? 'יש להזין כמות קלוריות תקינה' : null;
    dispatch({
      type: 'setErrors',
      dateError: nextDateError,
      caloriesError: nextCaloriesError,
    });
    if (nextDateError || nextCaloriesError) return;
    onBusyChange(true);
    try {
      const res = await upsertClientNutritionLog(clientId, {
        ...(initial?.id ? { id: initial.id } : {}),
        date: form.date,
        calories: kcal,
        protein: parseOptionalMacro(form.protein),
        carbs: parseOptionalMacro(form.carbs),
        fat: parseOptionalMacro(form.fat),
        notes: form.notes.trim() || undefined,
      });
      if (res.error) {
        showToast('השמירה נכשלה', 'error');
        return;
      }
      showToast('יומן התזונה נשמר', 'success');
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
        label="תאריך"
        type="date"
        dir="ltr"
        value={form.date}
        max={todayStr()}
        error={form.dateError ?? undefined}
        onChange={(e) => dispatch({ type: 'setField', field: 'date', value: e.target.value })}
      />
      <Input
        label="קלוריות"
        type="number"
        inputMode="numeric"
        dir="ltr"
        unit="קק״ל"
        value={form.calories}
        error={form.caloriesError ?? undefined}
        onChange={(e) => dispatch({ type: 'setField', field: 'calories', value: e.target.value })}
      />
      <div className="grid grid-cols-3 gap-2">
        <Input
          label="חלבון"
          type="number"
          inputMode="numeric"
          dir="ltr"
          unit="ג׳"
          value={form.protein}
          onChange={(e) => dispatch({ type: 'setField', field: 'protein', value: e.target.value })}
        />
        <Input
          label="פחמימות"
          type="number"
          inputMode="numeric"
          dir="ltr"
          unit="ג׳"
          value={form.carbs}
          onChange={(e) => dispatch({ type: 'setField', field: 'carbs', value: e.target.value })}
        />
        <Input
          label="שומן"
          type="number"
          inputMode="numeric"
          dir="ltr"
          unit="ג׳"
          value={form.fat}
          onChange={(e) => dispatch({ type: 'setField', field: 'fat', value: e.target.value })}
        />
      </div>
      <Textarea
        label="הערה"
        value={form.notes}
        onChange={(e) => dispatch({ type: 'setField', field: 'notes', value: e.target.value })}
        rows={2}
        aria-label="הערה ליומן התזונה"
        placeholder="לא חובה"
      />
    </form>
  );
}

export default EditNutritionSheet;
