// ============================================================================
// AddWeightModal — body-weight entry sheet.
// ============================================================================
// Built on the foundation <Sheet>: drag handle, header (title + 44px close),
// scrollable body, sticky footer, focus trap, scroll lock, Esc-to-close and
// backdrop-dismiss all come from Sheet/ModalOverlay. Form state is managed by
// a single reducer and seeded on open (or from `initialEntry` when editing).

import { Calendar } from 'lucide-react';
import { memo, useEffect, useId, useReducer } from 'react';
import { GlassDateReel } from '../../../components/liquid-glass/glass-date-reel';
import { Sheet } from '../../../components/ui/Sheet';
import { TunerRulerPicker } from '../../../components/ui/TunerRulerPicker';
import type { BodyWeightEntry } from '../../../services/bodyStatsService';
import { todayStr } from '../../../utils/dateUtils';
import './progress-modals.css';

interface WeightFormState {
  weight: string;
  date: string;
  showDateReel: boolean;
  notes: string;
  saving: boolean;
  error: string | null;
}

type WeightAction =
  | { type: 'reset'; initialEntry: BodyWeightEntry | null }
  | { type: 'setWeight'; value: string }
  | { type: 'setDate'; value: string }
  | { type: 'toggleDateReel' }
  | { type: 'setNotes'; value: string }
  | { type: 'setSaving'; saving: boolean }
  | { type: 'setError'; error: string | null };

function createInitialWeightState(initialEntry: BodyWeightEntry | null): WeightFormState {
  return {
    weight: initialEntry ? String(initialEntry.weight) : '',
    date: initialEntry?.date?.slice(0, 10) || todayStr(),
    showDateReel: false,
    notes: initialEntry?.notes ?? '',
    saving: false,
    error: null,
  };
}

function weightReducer(state: WeightFormState, action: WeightAction): WeightFormState {
  switch (action.type) {
    case 'reset':
      return createInitialWeightState(action.initialEntry);
    case 'setWeight':
      return { ...state, weight: action.value, error: null };
    case 'setDate':
      return { ...state, date: action.value, error: null };
    case 'toggleDateReel':
      return { ...state, showDateReel: !state.showDateReel };
    case 'setNotes':
      return { ...state, notes: action.value };
    case 'setSaving':
      return { ...state, saving: action.saving };
    case 'setError':
      return { ...state, error: action.error };
  }
}

export const AddWeightModal = memo(function AddWeightModal({
  isOpen,
  onSave,
  onClose,
  initialEntry = null,
  suggestedWeight = null,
}: {
  isOpen: boolean;
  onSave: (weight: number, notes: string, date?: string) => Promise<void>;
  onClose: () => void;
  /** When provided, pre-fills the form to edit an existing weigh-in. */
  initialEntry?: BodyWeightEntry | null;
  /** Latest known weigh-in used to centre the FM-dial ruler for new entries. */
  suggestedWeight?: number | null;
}) {
  const [state, dispatch] = useReducer(weightReducer, initialEntry, createInitialWeightState);
  const weightId = useId();
  const weightErrorId = useId();
  const dateId = useId();
  const notesId = useId();

  // Fresh form on every open (or seed from `initialEntry` when editing).
  useEffect(() => {
    if (!isOpen) return;
    dispatch({ type: 'reset', initialEntry });
  }, [isOpen, initialEntry]);

  // Mirror bodyStatsService validation (0 < weight < 700) so invalid input
  // (e.g. "-5") disables the CTA instead of throwing at save time.
  const parsedWeight = Number.parseFloat(state.weight);
  const isValidWeight = Number.isFinite(parsedWeight) && parsedWeight > 0 && parsedWeight < 700;
  const isInvalidWeight = Boolean(state.weight) && !isValidWeight;
  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(state.date);
  const canSave = Boolean(state.weight) && isValidWeight && isValidDate && !state.saving;
  const rulerValue = isValidWeight
    ? Math.min(220, Math.max(30, parsedWeight))
    : suggestedWeight && suggestedWeight >= 30 && suggestedWeight <= 220
      ? suggestedWeight
      : 75;
  const today = todayStr();
  const formattedDateLabel =
    state.date === today
      ? 'היום'
      : new Date(`${state.date}T12:00:00`).toLocaleDateString('he-IL', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });

  const handleSave = async () => {
    if (!canSave) return;
    dispatch({ type: 'setSaving', saving: true });
    dispatch({ type: 'setError', error: null });
    try {
      await onSave(parsedWeight, state.notes, state.date);
    } catch {
      // Inline, below the input — the sheet stays open so the value isn't lost.
      dispatch({ type: 'setError', error: 'שמירת המשקל נכשלה. נסו שוב.' });
    } finally {
      dispatch({ type: 'setSaving', saving: false });
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={initialEntry ? 'עריכת שקילה' : 'עדכון משקל'}
      footer={
        <SaveButton
          onClick={handleSave}
          disabled={!canSave}
          saving={state.saving}
          label={initialEntry ? 'שמירת שינויים' : 'שמירה'}
        />
      }
    >
      <div className="space-y-5">
        <div className="text-center py-4">
          <label htmlFor={weightId} className="pm-field-label pm-field-label--center">
            משקל
          </label>
          <input
            id={weightId}
            type="number"
            value={state.weight}
            onChange={(e) => dispatch({ type: 'setWeight', value: e.target.value })}
            placeholder="0.0"
            aria-label="משקל בק״ג"
            aria-invalid={isInvalidWeight || undefined}
            aria-describedby={isInvalidWeight ? weightErrorId : undefined}
            className={`pm-weight-input focus-ring${isInvalidWeight ? ' pm-weight-input--error' : ''}`}
            step="0.1"
            inputMode="decimal"
            enterKeyHint="done"
          />
          <div className="pm-weight-unit">ק״ג</div>
          <div className="pm-ruler-wrap">
            <TunerRulerPicker
              value={rulerValue}
              onChange={(next) => dispatch({ type: 'setWeight', value: next.toFixed(1) })}
              min={30}
              max={220}
              step={0.1}
              majorStep={1}
              unit="ק״ג"
              ariaLabel="גלילת סקאלת משקל בק״ג"
            />
          </div>
          {isInvalidWeight && (
            <p id={weightErrorId} role="alert" className="pm-error">
              יש להזין משקל בין 0 ל־700 ק״ג
            </p>
          )}
          {state.error && (
            <p role="alert" className="pm-error">
              {state.error}
            </p>
          )}
        </div>

        <div>
          <div className="pm-date-header">
            <label htmlFor={dateId} className="pm-date-label">
              תאריך השקילה
            </label>
            <button
              type="button"
              onClick={() => dispatch({ type: 'toggleDateReel' })}
              aria-expanded={state.showDateReel}
              className="liquid-glass-pill focus-ring pm-date-pill"
            >
              <Calendar size={14} aria-hidden="true" />
              <span>{formattedDateLabel}</span>
              <span className="pm-date-pill-hint">
                {state.showDateReel ? '· סגירה' : '· גלגלת'}
              </span>
            </button>
          </div>
          {state.showDateReel ? (
            <div className="liquid-glass-rail pm-date-reel-box">
              <div dir="ltr">
                <GlassDateReel
                  mode="date"
                  locale="he-IL"
                  min="2020-01-01"
                  max={today}
                  value={state.date}
                  onValueChange={(next) => {
                    if (next) dispatch({ type: 'setDate', value: next.slice(0, 10) });
                  }}
                  aria-label="בחירת תאריך השקילה"
                />
              </div>
              {state.date !== today && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'setDate', value: today })}
                  className="liquid-glass-pill focus-ring pm-date-pill pm-date-pill--today"
                >
                  חזרה להיום
                </button>
              )}
            </div>
          ) : (
            <input
              id={dateId}
              type="date"
              value={state.date}
              max={today}
              onChange={(e) => dispatch({ type: 'setDate', value: e.target.value })}
              aria-label="תאריך השקילה"
              className="pm-input focus-ring"
            />
          )}
        </div>

        <div>
          <label htmlFor={notesId} className="pm-field-label">
            הערות (אופציונלי)
          </label>
          <input
            id={notesId}
            type="text"
            dir="auto"
            value={state.notes}
            onChange={(e) => dispatch({ type: 'setNotes', value: e.target.value })}
            placeholder="לדוגמה: בוקר לפני ארוחה"
            className="pm-input focus-ring"
          />
        </div>
      </div>
    </Sheet>
  );
});

/** Shared sharp primary save action used by the three Add* sheets. */
export function SaveButton({
  onClick,
  disabled,
  saving,
  label,
}: {
  onClick: () => void;
  disabled: boolean;
  saving: boolean;
  label: string;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="pm-save-btn focus-ring">
      {saving ? 'שומרים…' : label}
    </button>
  );
}

export default AddWeightModal;
