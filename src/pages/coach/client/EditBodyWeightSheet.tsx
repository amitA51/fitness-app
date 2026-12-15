// ============================================================================
// COACH — edit/create a trainee body-weight entry (Fresh Steel / Obsidian)
// ============================================================================

import { useId, useReducer, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { showToast } from '../../../components/ui/GlobalToast';
import { Input } from '../../../components/ui/Input';
import { Sheet } from '../../../components/ui/Sheet';
import { Textarea } from '../../../components/ui/Textarea';
import { upsertClientBodyWeight } from '../../../services/coach/coachApi';
import { todayStr } from '../../../utils/dateUtils';

export interface EditBodyWeightInitial {
  id?: string;
  date?: string;
  weight?: number;
  notes?: string;
}

interface EditBodyWeightSheetProps {
  clientId: string;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Pass an existing entry to edit; omit to create a new one. */
  initial?: EditBodyWeightInitial;
}

const MIN_WEIGHT_KG = 20;
const MAX_WEIGHT_KG = 400;

interface WeightFormState {
  date: string;
  weight: string;
  notes: string;
  error: string | null;
}

type WeightFormAction =
  | { type: 'setField'; field: 'date' | 'weight' | 'notes'; value: string }
  | { type: 'setError'; value: string | null };

function createWeightFormState(initial?: EditBodyWeightInitial): WeightFormState {
  return {
    date: initial?.date ?? todayStr(),
    weight: initial?.weight != null ? String(initial.weight) : '',
    notes: initial?.notes ?? '',
    error: null,
  };
}

function weightFormReducer(state: WeightFormState, action: WeightFormAction): WeightFormState {
  switch (action.type) {
    case 'setField':
      return { ...state, [action.field]: action.value };
    case 'setError':
      return { ...state, error: action.value };
  }
}

export function EditBodyWeightSheet({
  clientId,
  isOpen,
  onClose,
  onSaved,
  initial,
}: EditBodyWeightSheetProps) {
  const formId = useId();
  const [busy, setBusy] = useState(false);

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={initial?.id ? 'עריכת משקל' : 'הוספת משקל'}
      footer={
        <Button type="submit" form={formId} variant="primary" fullWidth isLoading={busy}>
          שמירה
        </Button>
      }
    >
      {isOpen && (
        <EditBodyWeightForm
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

function EditBodyWeightForm({
  formId,
  clientId,
  initial,
  onClose,
  onSaved,
  onBusyChange,
}: {
  formId: string;
  clientId: string;
  initial?: EditBodyWeightInitial;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [form, dispatch] = useReducer(weightFormReducer, initial, createWeightFormState);

  const save = async () => {
    const w = Number(form.weight);
    if (!form.date) {
      dispatch({ type: 'setError', value: 'יש לבחור תאריך' });
      return;
    }
    if (!Number.isFinite(w) || w < MIN_WEIGHT_KG || w > MAX_WEIGHT_KG) {
      dispatch({
        type: 'setError',
        value: `משקל לא תקין (${MIN_WEIGHT_KG}–${MAX_WEIGHT_KG} ק״ג)`,
      });
      return;
    }
    dispatch({ type: 'setError', value: null });
    onBusyChange(true);
    try {
      const res = await upsertClientBodyWeight(clientId, {
        ...(initial?.id ? { id: initial.id } : {}),
        date: form.date,
        weight: w,
        notes: form.notes.trim() || undefined,
      });
      if (res.error) {
        showToast('השמירה נכשלה', 'error');
        return;
      }
      showToast('המשקל נשמר', 'success');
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
        onChange={(e) => dispatch({ type: 'setField', field: 'date', value: e.target.value })}
      />
      <Input
        label="משקל"
        type="number"
        inputMode="decimal"
        dir="ltr"
        unit="ק״ג"
        step="0.1"
        value={form.weight}
        error={form.error ?? undefined}
        onChange={(e) => dispatch({ type: 'setField', field: 'weight', value: e.target.value })}
      />
      <Textarea
        label="הערה"
        value={form.notes}
        onChange={(e) => dispatch({ type: 'setField', field: 'notes', value: e.target.value })}
        rows={2}
        aria-label="הערה למשקל"
        placeholder="לא חובה"
      />
    </form>
  );
}

export default EditBodyWeightSheet;
