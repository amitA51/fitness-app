import { type FormEvent, useId, useReducer } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import type { WorkoutSession } from '../../../types';
import { RUN_TYPES, RUN_TYPE_LABELS, cardioActivityConfig } from '../../../utils/cardio/activities';
import { UNIT_KM, UNIT_M } from '../../../utils/cardio/format';
import type { CardioEffort } from '../../../utils/cardio/session';
import { DurationField } from '../components/DurationField';
import {
  buildUpdatedCardioSession,
  cardioEditReducer,
  createCardioEditState,
} from './cardioEditForm';

const TACTILE_CLS =
  'transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100';

interface CardioEditSheetProps {
  isOpen: boolean;
  onClose: () => void;
  session: WorkoutSession;
  primary: CardioEffort;
  weightKg: number | null;
  onSaved: (updated: WorkoutSession) => Promise<void>;
}

export function CardioEditSheet({
  isOpen,
  onClose,
  session,
  primary,
  weightKg,
  onSaved,
}: CardioEditSheetProps) {
  const uid = useId();
  const config = cardioActivityConfig(primary.activity);
  const unit = config.distanceUnit;
  const asksDistance = config.distance !== 'none';

  const [state, dispatch] = useReducer(
    cardioEditReducer,
    { session, primary },
    createCardioEditState
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (state.saving) return;

    const result = buildUpdatedCardioSession(state, session, primary, weightKg);
    if (!result.ok) {
      dispatch({ type: 'SET_ERROR', value: result.error });
      return;
    }

    dispatch({ type: 'SET_SAVING', value: true });
    dispatch({ type: 'SET_ERROR', value: null });
    try {
      await onSaved(result.session);
    } catch {
      dispatch({ type: 'SET_ERROR', value: 'שמירת השינויים נכשלה. נסו שוב.' });
    } finally {
      dispatch({ type: 'SET_SAVING', value: false });
    }
  };

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title={`עריכת ${config.label}`} desktopSize="md">
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="page-stack gap-4">
        <div className="cardio-row">
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-date`}>
              תאריך
            </label>
            <input
              id={`${uid}-date`}
              type="date"
              dir="ltr"
              aria-label="תאריך"
              className="input"
              value={state.date}
              max={state.todayMax}
              onChange={(e) => dispatch({ type: 'SET_DATE', value: e.target.value })}
            />
          </div>
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-time`}>
              שעת סיום
            </label>
            <input
              id={`${uid}-time`}
              type="time"
              dir="ltr"
              aria-label="שעת סיום"
              className="input"
              value={state.time}
              onChange={(e) => dispatch({ type: 'SET_TIME', value: e.target.value })}
            />
          </div>
        </div>

        <DurationField
          label="זמן"
          value={state.duration}
          onChange={(value) => dispatch({ type: 'SET_DURATION', value })}
        />

        {asksDistance && (
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-dist`}>
              מרחק
            </label>
            <div className="cardio-unit-input" dir="ltr">
              <input
                id={`${uid}-dist`}
                aria-label="מרחק"
                className="input"
                inputMode="decimal"
                value={state.distance}
                onChange={(e) =>
                  dispatch({
                    type: 'SET_DISTANCE',
                    value: e.target.value.replace(/[^\d.,]/g, ''),
                  })
                }
              />
              <span className="cardio-unit">{unit === 'm' ? UNIT_M : UNIT_KM}</span>
            </div>
          </div>
        )}

        {config.runTypes && (
          <fieldset className="cardio-field cardio-fieldset">
            <legend className="cardio-label p-0 mb-1.5">סוג הריצה</legend>
            <div className="cardio-chips">
              {RUN_TYPES.map((rt) => (
                <button
                  key={rt}
                  type="button"
                  className={`cardio-chip focus-ring min-h-[44px] ${TACTILE_CLS}`}
                  aria-pressed={state.runType === rt}
                  onClick={() => dispatch({ type: 'TOGGLE_RUN_TYPE', value: rt })}
                >
                  {RUN_TYPE_LABELS[rt]}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <div className="cardio-row">
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-hr`}>
              דופק ממוצע
            </label>
            <div className="cardio-unit-input" dir="ltr">
              <input
                id={`${uid}-hr`}
                aria-label="דופק ממוצע"
                className="input"
                inputMode="numeric"
                value={state.avgHr}
                onChange={(e) =>
                  dispatch({ type: 'SET_AVG_HR', value: e.target.value.replace(/\D/g, '') })
                }
              />
              <span className="cardio-unit">bpm</span>
            </div>
          </div>
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-kcal`}>
              קלוריות
            </label>
            <div className="cardio-unit-input" dir="ltr">
              <input
                id={`${uid}-kcal`}
                aria-label="קלוריות"
                className="input"
                inputMode="numeric"
                value={state.calories}
                onChange={(e) =>
                  dispatch({ type: 'SET_CALORIES', value: e.target.value.replace(/\D/g, '') })
                }
              />
              <span className="cardio-unit">קק״ל</span>
            </div>
          </div>
        </div>

        <div className="cardio-field">
          <label className="cardio-label" htmlFor={`${uid}-notes`}>
            הערות
          </label>
          <textarea
            id={`${uid}-notes`}
            aria-label="הערות"
            className="input"
            rows={2}
            maxLength={500}
            dir="auto"
            value={state.notes}
            onChange={(e) => dispatch({ type: 'SET_NOTES', value: e.target.value })}
          />
        </div>

        {state.error && (
          <p className="cardio-error" role="alert">
            {state.error}
          </p>
        )}

        <button
          type="submit"
          className={`start-workout-btn focus-ring min-h-[48px] ${TACTILE_CLS}`}
          disabled={state.saving}
        >
          {state.saving ? 'שומרים…' : 'שמירת שינויים'}
        </button>
      </form>
    </Sheet>
  );
}
