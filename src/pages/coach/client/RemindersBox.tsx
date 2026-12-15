// Fresh Steel / Obsidian design system — coach reminders box
// Coach creates / deletes reminders for a specific client.

import { Trash2 } from 'lucide-react';
import { useReducer } from 'react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { Input } from '../../../components/ui/Input';
import {
  createReminder,
  deleteReminder,
  listCoachReminders,
} from '../../../services/coach/reminderService';
import type { Reminder } from '../../../types/coach';
import { InlineEmpty, ListRow, ListSkeleton, Section, SectionError } from '../_shared';
import { EMPTY_DASH } from '../_sharedUtils';
import { useAsyncData } from '../useAsyncData';

// Hebrew short weekday names matching JS getDay() indices (0=Sun … 6=Sat)
const WEEKDAY_HE = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'] as const;
const WEEKDAY_FULL_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'] as const;
const WEEKDAY_INDICES = [0, 1, 2, 3, 4, 5, 6] as const;

function scheduleLabel(schedule: Reminder['schedule']): string {
  const parts: string[] = [];
  if (schedule.time) parts.push(schedule.time);
  if (schedule.date) parts.push(schedule.date);
  if (schedule.days && schedule.days.length > 0) {
    parts.push(schedule.days.map((d) => WEEKDAY_HE[d] ?? String(d)).join(' '));
  }
  return parts.join(' · ') || EMPTY_DASH;
}

interface DayChipProps {
  day: number;
  selected: boolean;
  onToggle: (day: number) => void;
}

function DayChip({ day, selected, onToggle }: DayChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`יום ${WEEKDAY_FULL_HE[day]}`}
      onClick={() => onToggle(day)}
      className={`focus-ring min-w-[44px] min-h-[44px] px-1.5 font-body text-[13px] rounded-[var(--radius-md)] cursor-pointer active:scale-[0.96] motion-reduce:active:scale-100 transition-[background-color,border-color,color,transform] duration-150 ${
        selected
          ? 'font-bold border-2 border-[var(--fs-accent)] bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)]'
          : 'font-medium border border-[var(--color-border-strong)] bg-[var(--fs-surface)] text-[var(--fs-ink)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'
      }`}
    >
      {WEEKDAY_HE[day]}
    </button>
  );
}

interface RemindersState {
  title: string;
  time: string;
  selectedDays: number[];
  formError: string | null;
  busy: boolean;
  deleteId: string | null;
}

const INITIAL_REMINDERS_STATE: RemindersState = {
  title: '',
  time: '',
  selectedDays: [],
  formError: null,
  busy: false,
  deleteId: null,
};

type RemindersAction =
  | { type: 'setTitle'; value: string }
  | { type: 'setTime'; value: string }
  | { type: 'toggleDay'; day: number }
  | { type: 'setError'; value: string | null }
  | { type: 'setBusy'; value: boolean }
  | { type: 'resetForm' }
  | { type: 'askDelete'; id: string | null };

function remindersReducer(state: RemindersState, action: RemindersAction): RemindersState {
  switch (action.type) {
    case 'setTitle':
      return { ...state, title: action.value };
    case 'setTime':
      return { ...state, time: action.value };
    case 'toggleDay':
      return {
        ...state,
        selectedDays: state.selectedDays.includes(action.day)
          ? state.selectedDays.filter((d) => d !== action.day)
          : [...state.selectedDays, action.day],
      };
    case 'setError':
      return { ...state, formError: action.value };
    case 'setBusy':
      return { ...state, busy: action.value };
    case 'resetForm':
      return { ...state, title: '', time: '', selectedDays: [], formError: null };
    case 'askDelete':
      return { ...state, deleteId: action.id };
  }
}

export function RemindersBox({ clientId }: { clientId: string }) {
  const {
    data: reminders,
    loading,
    error,
    reload,
  } = useAsyncData(() => listCoachReminders(clientId), [] as Reminder[], [clientId]);

  const [state, dispatch] = useReducer(remindersReducer, INITIAL_REMINDERS_STATE);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    dispatch({ type: 'setError', value: null });
    if (!state.title.trim()) {
      dispatch({ type: 'setError', value: 'נא להזין כותרת לתזכורת' });
      return;
    }
    if (!state.time) {
      dispatch({ type: 'setError', value: 'נא לבחור שעה לתזכורת' });
      return;
    }
    dispatch({ type: 'setBusy', value: true });
    try {
      const schedule = {
        time: state.time,
        ...(state.selectedDays.length > 0 ? { days: state.selectedDays } : {}),
      };
      await createReminder({ title: state.title.trim(), schedule, clientId });
      dispatch({ type: 'resetForm' });
      showToast('התזכורת נשמרה', 'success');
      reload();
    } catch {
      showToast('שמירת התזכורת נכשלה', 'error');
    } finally {
      dispatch({ type: 'setBusy', value: false });
    }
  };

  const handleDelete = async () => {
    const id = state.deleteId;
    dispatch({ type: 'askDelete', id: null });
    if (!id) return;
    const { error: err } = await deleteReminder(id);
    if (err) {
      showToast('המחיקה נכשלה', 'error');
      return;
    }
    reload();
  };

  return (
    <Section title="תזכורות">
      {loading ? (
        <ListSkeleton rows={2} />
      ) : error ? (
        <SectionError onRetry={reload} />
      ) : reminders.length === 0 ? (
        <InlineEmpty>אין תזכורות עדיין</InlineEmpty>
      ) : (
        reminders.map((r) => (
          <ListRow key={r.id} label={r.title} meta={scheduleLabel(r.schedule)}>
            <button
              type="button"
              aria-label="מחיקת תזכורת"
              onClick={() => dispatch({ type: 'askDelete', id: r.id })}
              className="focus-ring min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center bg-transparent border-0 cursor-pointer text-[var(--color-error-fg)] rounded-[var(--radius-md)] active:scale-[0.96] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </ListRow>
        ))
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-3">
        <div className="mb-3">
          <label
            htmlFor="reminder-title"
            className="block font-body text-[13px] text-[var(--fs-muted)] mb-1"
          >
            כותרת תזכורת
          </label>
          <Input
            id="reminder-title"
            value={state.title}
            onChange={(e) => dispatch({ type: 'setTitle', value: e.target.value })}
            placeholder="לדוגמה: שתה מים"
            aria-required="true"
          />
        </div>

        <div className="mb-3">
          <label
            htmlFor="reminder-time"
            className="block font-body text-[13px] text-[var(--fs-muted)] mb-1"
          >
            שעה
          </label>
          <input
            id="reminder-time"
            type="time"
            dir="ltr"
            value={state.time}
            onChange={(e) => dispatch({ type: 'setTime', value: e.target.value })}
            aria-required="true"
            className="focus-ring w-full min-h-[44px] px-3 rounded-[var(--radius-md)] font-mono text-[15px] bg-[var(--fs-surface)] border border-[var(--color-border-strong)] text-[var(--fs-ink)]"
          />
        </div>

        <div className="mb-3">
          <p className="font-body text-[13px] text-[var(--fs-muted)] mb-1.5 mt-0">
            ימים (בלי בחירה: כל יום)
          </p>
          <div className="flex gap-1 flex-wrap">
            {WEEKDAY_INDICES.map((day) => (
              <DayChip
                key={day}
                day={day}
                selected={state.selectedDays.includes(day)}
                onToggle={(d) => dispatch({ type: 'toggleDay', day: d })}
              />
            ))}
          </div>
        </div>

        {state.formError && (
          <p
            role="alert"
            className="mb-2 mt-0 font-body text-[13px] font-semibold text-[var(--color-error-fg)]"
          >
            {state.formError}
          </p>
        )}

        <Button type="submit" variant="secondary" fullWidth isLoading={state.busy}>
          הוסיפו תזכורת
        </Button>
      </form>

      <ConfirmDialog
        isOpen={state.deleteId !== null}
        variant="warning"
        title="מחיקת תזכורת"
        description="התזכורת תוסר מהמתאמן."
        confirmLabel="מחיקה"
        cancelLabel="חזרה"
        onConfirm={handleDelete}
        onCancel={() => dispatch({ type: 'askDelete', id: null })}
      />
    </Section>
  );
}
