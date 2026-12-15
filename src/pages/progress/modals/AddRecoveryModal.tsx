// ============================================================================
// AddRecoveryModal — daily recovery-report sheet.
// ============================================================================
// Built on the foundation <Sheet> (drag handle, header + 44px close, scroll,
// sticky footer, focus trap, scroll lock, Esc/backdrop dismiss). Form state is
// managed by a single reducer and reset on each open.

import { memo, useEffect, useId, useReducer } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import { TIGHTNESS_AREAS } from '../../../services/bodyStatsService';
import type { RecoveryLog } from '../../../services/bodyStatsService';
import { todayStr } from '../../../utils/dateUtils';
import { SliderInput } from '../components/SliderInput';
import { SaveButton } from './AddWeightModal';
import './progress-modals.css';

type Rating = 1 | 2 | 3 | 4 | 5;

interface RecoveryFormState {
  sleepHours: number;
  sleepQuality: Rating;
  sorenessLevel: Rating;
  energyLevel: Rating;
  stressLevel: Rating;
  tightAreas: string[];
  notes: string;
  saving: boolean;
  error: string | null;
}

type RecoveryAction =
  | { type: 'reset' }
  | { type: 'setSleepHours'; value: number }
  | {
      type: 'setRating';
      field: 'sleepQuality' | 'sorenessLevel' | 'energyLevel' | 'stressLevel';
      value: Rating;
    }
  | { type: 'toggleArea'; area: string }
  | { type: 'setNotes'; value: string }
  | { type: 'setSaving'; saving: boolean }
  | { type: 'setError'; error: string | null };

const INITIAL_RECOVERY_STATE: RecoveryFormState = {
  sleepHours: 7,
  sleepQuality: 3,
  sorenessLevel: 3,
  energyLevel: 3,
  stressLevel: 3,
  tightAreas: [],
  notes: '',
  saving: false,
  error: null,
};

function recoveryReducer(state: RecoveryFormState, action: RecoveryAction): RecoveryFormState {
  switch (action.type) {
    case 'reset':
      return INITIAL_RECOVERY_STATE;
    case 'setSleepHours':
      return { ...state, sleepHours: action.value };
    case 'setRating':
      return { ...state, [action.field]: action.value };
    case 'toggleArea': {
      const exists = state.tightAreas.includes(action.area);
      return {
        ...state,
        tightAreas: exists
          ? state.tightAreas.filter((a) => a !== action.area)
          : [...state.tightAreas, action.area],
      };
    }
    case 'setNotes':
      return { ...state, notes: action.value };
    case 'setSaving':
      return { ...state, saving: action.saving };
    case 'setError':
      return { ...state, error: action.error };
  }
}

export const AddRecoveryModal = memo(function AddRecoveryModal({
  isOpen,
  onSave,
  onClose,
}: {
  isOpen: boolean;
  onSave: (r: Omit<RecoveryLog, 'id' | 'createdAt'>) => Promise<void>;
  onClose: () => void;
}) {
  const [state, dispatch] = useReducer(recoveryReducer, INITIAL_RECOVERY_STATE);
  const notesId = useId();

  // Fresh report on every open.
  useEffect(() => {
    if (!isOpen) return;
    dispatch({ type: 'reset' });
  }, [isOpen]);

  const handleSave = async () => {
    if (state.saving) return;
    dispatch({ type: 'setSaving', saving: true });
    dispatch({ type: 'setError', error: null });
    try {
      await onSave({
        date: todayStr(),
        sleepHours: state.sleepHours,
        sleepQuality: state.sleepQuality,
        sorenessLevel: state.sorenessLevel,
        energyLevel: state.energyLevel,
        stressLevel: state.stressLevel,
        tightAreas: state.tightAreas,
        notes: state.notes,
      });
    } catch {
      dispatch({ type: 'setError', error: 'שמירת הדיווח נכשלה. נסו שוב.' });
    } finally {
      dispatch({ type: 'setSaving', saving: false });
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="דיווח התאוששות"
      footer={
        <SaveButton
          onClick={handleSave}
          disabled={state.saving}
          saving={state.saving}
          label="שמירה"
        />
      }
    >
      <div className="space-y-6">
        <SliderInput
          label="שעות שינה"
          value={state.sleepHours}
          onChange={(value) => dispatch({ type: 'setSleepHours', value })}
          min={0}
          max={12}
          step={0.5}
          unit=" שע׳"
          color="var(--fs-accent)"
        />
        <SliderInput
          label="איכות שינה"
          value={state.sleepQuality}
          onChange={(v) =>
            dispatch({ type: 'setRating', field: 'sleepQuality', value: v as Rating })
          }
          min={1}
          max={5}
          step={1}
          unit=""
          color="var(--fs-accent)"
          labels={['גרוע', 'עלוב', 'בסדר', 'טוב', 'מעולה']}
        />
        <SliderInput
          label="רמת כאב"
          value={state.sorenessLevel}
          onChange={(v) =>
            dispatch({ type: 'setRating', field: 'sorenessLevel', value: v as Rating })
          }
          min={1}
          max={5}
          step={1}
          unit=""
          color="var(--fs-warn)"
          labels={['כואב מאוד', 'כואב', 'בסדר', 'טוב', 'רענן']}
        />
        <SliderInput
          label="רמת אנרגיה"
          value={state.energyLevel}
          onChange={(v) =>
            dispatch({ type: 'setRating', field: 'energyLevel', value: v as Rating })
          }
          min={1}
          max={5}
          step={1}
          unit=""
          // Neutral accent — lime (--fs-signal) is reserved for PR celebration,
          // not a routine metric slider (matches RecoveryTab's energy bar).
          color="var(--fs-accent)"
          labels={['מותש', 'נמוכה', 'בסדר', 'טובה', 'מלא אנרגיה']}
        />
        <SliderInput
          label="רמת לחץ"
          value={state.stressLevel}
          onChange={(v) =>
            dispatch({ type: 'setRating', field: 'stressLevel', value: v as Rating })
          }
          min={1}
          max={5}
          step={1}
          unit=""
          color="var(--fs-accent)"
          labels={['מלחיץ מאוד', 'מלחיץ', 'בסדר', 'רגוע', 'רגוע לחלוטין']}
        />

        <fieldset className="pm-section-fieldset">
          <legend className="pm-section-legend">אזורים תפוסים</legend>
          <div className="flex flex-wrap gap-2">
            {TIGHTNESS_AREAS.map((area) => {
              const active = state.tightAreas.includes(area);
              return (
                <button
                  type="button"
                  key={area}
                  aria-pressed={active}
                  onClick={() => dispatch({ type: 'toggleArea', area })}
                  className="pm-tight-chip focus-ring"
                >
                  {area}
                </button>
              );
            })}
          </div>
        </fieldset>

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
            placeholder="איך הגוף מרגיש היום?"
            className="pm-input focus-ring"
          />
        </div>

        {state.error && (
          <p role="alert" className="pm-error pm-error--flush">
            {state.error}
          </p>
        )}
      </div>
    </Sheet>
  );
});

export default AddRecoveryModal;
