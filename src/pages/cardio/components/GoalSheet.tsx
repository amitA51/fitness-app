// GoalSheet — set, change or remove the running goal: a distance, an optional
// date and an optional finish time, with the target pace shown as you type.

import { useCallback, useId, useReducer, useRef } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import {
  GOAL_DISTANCES,
  type GoalDistanceId,
  type RunningGoal,
  goalLabelFor,
  writeRunningGoal,
} from '../../../services/running/goals';
import { UNIT_KM, UNIT_PACE_KM, formatClock, formatPace } from '../../../utils/cardio/format';
import { todayIso } from '../coach/coachFormat';
import { GOAL_KM_MAX, GOAL_KM_MIN, customKmFrom, goalTimeError, goalTimeFrom } from './goalForm';
import '../cardio.css';
import '../coach/coach.css';

interface GoalSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** The goal to edit; null starts a new one. */
  goal: RunningGoal | null;
  now?: Date;
}

interface GoalSheetState {
  distanceId: GoalDistanceId;
  customText: string;
  date: string;
  timeText: string;
  touched: { km: boolean; date: boolean; time: boolean };
  confirmRemove: boolean;
}

type GoalSheetAction =
  | { type: 'SET_DISTANCE'; distanceId: GoalDistanceId }
  | { type: 'SET_CUSTOM_TEXT'; value: string }
  | { type: 'SET_DATE'; value: string }
  | { type: 'SET_TIME_TEXT'; value: string }
  | { type: 'TOUCH'; field: 'km' | 'date' | 'time' }
  | { type: 'TOUCH_ALL' }
  | { type: 'SET_CONFIRM_REMOVE'; value: boolean };

function initialDistance(goal: RunningGoal | null): GoalDistanceId {
  if (!goal) return '5k';
  return GOAL_DISTANCES.find((d) => Math.abs(d.km - goal.distanceKm) < 0.05)?.id ?? 'custom';
}

function createInitialState(goal: RunningGoal | null): GoalSheetState {
  const dist = initialDistance(goal);
  return {
    distanceId: dist,
    customText: goal && dist === 'custom' ? String(goal.distanceKm) : '',
    date: goal?.raceDate ?? '',
    timeText: goal?.targetSec ? formatClock(goal.targetSec) : '',
    touched: { km: false, date: false, time: false },
    confirmRemove: false,
  };
}

function goalSheetReducer(state: GoalSheetState, action: GoalSheetAction): GoalSheetState {
  switch (action.type) {
    case 'SET_DISTANCE':
      return { ...state, distanceId: action.distanceId };
    case 'SET_CUSTOM_TEXT':
      return { ...state, customText: action.value };
    case 'SET_DATE':
      return { ...state, date: action.value };
    case 'SET_TIME_TEXT':
      return { ...state, timeText: action.value };
    case 'TOUCH':
      return { ...state, touched: { ...state.touched, [action.field]: true } };
    case 'TOUCH_ALL':
      return { ...state, touched: { km: true, date: true, time: true } };
    case 'SET_CONFIRM_REMOVE':
      return { ...state, confirmRemove: action.value };
  }
}

const DISTANCE_OPTIONS = [...GOAL_DISTANCES, { id: 'custom' as const, label: 'אחר' }];

export function GoalSheet({ isOpen, onClose, goal, now }: GoalSheetProps) {
  const uid = useId();
  const [state, dispatch] = useReducer(goalSheetReducer, goal, createInitialState);
  const focusTargetRef = useRef<'custom' | 'keep' | 'remove' | null>(null);
  const today = todayIso(now);

  const customInputRef = useCallback((node: HTMLInputElement | null) => {
    if (node && focusTargetRef.current === 'custom') {
      focusTargetRef.current = null;
      node.focus();
    }
  }, []);

  const keepButtonRef = useCallback((node: HTMLButtonElement | null) => {
    if (node && focusTargetRef.current === 'keep') {
      focusTargetRef.current = null;
      node.focus();
    }
  }, []);

  const removeButtonRef = useCallback((node: HTMLButtonElement | null) => {
    if (node && focusTargetRef.current === 'remove') {
      focusTargetRef.current = null;
      node.focus();
    }
  }, []);

  const named = GOAL_DISTANCES.find((d) => d.id === state.distanceId);
  const km = named ? named.km : customKmFrom(state.customText);
  const kmError =
    !named && km === null ? `כתבו מרחק בין ${GOAL_KM_MIN} ל-${GOAL_KM_MAX} ק״מ.` : null;
  const dateError = state.date && state.date < today ? 'בחרו תאריך מהיום והלאה.' : null;
  const timeError = goalTimeError(state.timeText, km);
  const targetSec = state.timeText.trim() && !timeError ? goalTimeFrom(state.timeText, km) : null;
  const pace = km && targetSec ? formatPace(targetSec / km) : null;

  const save = () => {
    dispatch({ type: 'TOUCH_ALL' });
    if (km === null || kmError || dateError || timeError) return;
    writeRunningGoal({
      distanceKm: km,
      label: named ? named.label : goalLabelFor(km),
      raceDate: state.date || null,
      targetSec,
      createdAt: goal?.createdAt ?? new Date().toISOString(),
    });
    onClose();
  };

  const remove = () => {
    writeRunningGoal(null);
    onClose();
  };

  const err = (id: string, text: string | null, show: boolean) =>
    text && show ? (
      <p id={id} className="cardio-error" role="alert">
        {text}
      </p>
    ) : null;

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={goal ? 'עריכת המטרה' : 'מטרה חדשה'}
      initialFocusSelector='[data-goal-initial="true"]'
      footer={
        <div className="grid gap-1">
          <button type="button" className="start-workout-btn focus-ring" onClick={save}>
            שמירת המטרה
          </button>
          <button type="button" className="cta-ghost focus-ring" onClick={onClose}>
            ביטול
          </button>
        </div>
      }
    >
      <div className="grid gap-5">
        <fieldset className="cardio-field cardio-fieldset">
          <legend className="cardio-label p-0 mb-1.5">לאיזה מרחק?</legend>
          <div className="cardio-chips">
            {DISTANCE_OPTIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                className="cardio-chip focus-ring"
                aria-pressed={state.distanceId === d.id}
                data-goal-initial={state.distanceId === d.id ? 'true' : undefined}
                onClick={() => {
                  if (d.id === 'custom') focusTargetRef.current = 'custom';
                  dispatch({ type: 'SET_DISTANCE', distanceId: d.id });
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
          {state.distanceId === 'custom' && (
            <div className="cardio-field mt-1.5">
              <label htmlFor={`${uid}-km`} className="cardio-label">
                כמה קילומטרים?
              </label>
              <div className="cardio-unit-input" dir="ltr">
                <input
                  ref={customInputRef}
                  id={`${uid}-km`}
                  className={`input${kmError && state.touched.km ? ' input-error' : ''}`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={state.customText}
                  onChange={(e) =>
                    dispatch({
                      type: 'SET_CUSTOM_TEXT',
                      value: e.target.value.replace(/[^\d.,]/g, ''),
                    })
                  }
                  onBlur={() => dispatch({ type: 'TOUCH', field: 'km' })}
                  aria-label="כמה קילומטרים?"
                  aria-invalid={kmError && state.touched.km ? true : undefined}
                  aria-describedby={kmError && state.touched.km ? `${uid}-km-err` : undefined}
                />
                <span className="cardio-unit">{UNIT_KM}</span>
              </div>
              {err(`${uid}-km-err`, kmError, state.touched.km)}
            </div>
          )}
        </fieldset>

        <div className="cardio-field">
          <label htmlFor={`${uid}-date`} className="cardio-label">
            תאריך המרוץ (לא חובה)
          </label>
          <input
            id={`${uid}-date`}
            type="date"
            className={`input${dateError && state.touched.date ? ' input-error' : ''}`}
            dir="ltr"
            min={today}
            value={state.date}
            onChange={(e) => dispatch({ type: 'SET_DATE', value: e.target.value })}
            onBlur={() => dispatch({ type: 'TOUCH', field: 'date' })}
            aria-label="תאריך המרוץ (לא חובה)"
            aria-invalid={dateError && state.touched.date ? true : undefined}
            aria-describedby={
              dateError && state.touched.date ? `${uid}-date-err` : `${uid}-date-hint`
            }
          />
          {err(`${uid}-date-err`, dateError, state.touched.date) ?? (
            <span id={`${uid}-date-hint`} className="cardio-hint">
              בלי תאריך מתאמנים בקצב שלכם, בלי לחץ של מועד.
            </span>
          )}
        </div>

        <div className="cardio-field">
          <label htmlFor={`${uid}-time`} className="cardio-label">
            זמן יעד (לא חובה)
          </label>
          <input
            id={`${uid}-time`}
            className={`input${timeError && state.touched.time ? ' input-error' : ''}`}
            dir="ltr"
            autoComplete="off"
            placeholder="50:00"
            value={state.timeText}
            onChange={(e) =>
              dispatch({
                type: 'SET_TIME_TEXT',
                value: e.target.value.replace(/[^\d:.,]/g, ''),
              })
            }
            onBlur={() => dispatch({ type: 'TOUCH', field: 'time' })}
            aria-label="זמן יעד (לא חובה)"
            aria-invalid={timeError && state.touched.time ? true : undefined}
            aria-describedby={
              timeError && state.touched.time ? `${uid}-time-err` : `${uid}-time-hint`
            }
          />
          {err(`${uid}-time-err`, timeError, state.touched.time) ?? (
            <span id={`${uid}-time-hint`} className="cardio-hint">
              למשל 25:00 ל-5 ק״מ, או 1:55:00 לחצי מרתון. בלי זמן, המטרה היא לסיים.
            </span>
          )}
        </div>

        {pace && targetSec && (
          <p className="cardio-preview m-0" aria-live="polite">
            <span>
              זמן{' '}
              <strong className="kinetic-number" dir="ltr">
                {formatClock(targetSec)}
              </strong>
            </span>
            <span>
              קצב יעד{' '}
              <strong className="kinetic-number" dir="ltr">
                {pace}
              </strong>{' '}
              {UNIT_PACE_KM}
            </span>
          </p>
        )}

        {goal &&
          (state.confirmRemove ? (
            <section className="rc-confirm" aria-labelledby={`${uid}-rm`}>
              <p id={`${uid}-rm`} className="rc-body font-semibold">
                להסיר את המטרה? ההמלצות יחזרו להיות כלליות.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="cta-secondary focus-ring rc-danger flex-1"
                  onClick={remove}
                >
                  כן, להסיר
                </button>
                <button
                  ref={keepButtonRef}
                  type="button"
                  className="cta-secondary focus-ring flex-1"
                  onClick={() => {
                    focusTargetRef.current = 'remove';
                    dispatch({ type: 'SET_CONFIRM_REMOVE', value: false });
                  }}
                >
                  להשאיר
                </button>
              </div>
            </section>
          ) : (
            <button
              ref={removeButtonRef}
              type="button"
              className="cta-ghost focus-ring rc-danger justify-self-start px-0"
              onClick={() => {
                focusTargetRef.current = 'keep';
                dispatch({ type: 'SET_CONFIRM_REMOVE', value: true });
              }}
            >
              הסרת המטרה
            </button>
          ))}
      </div>
    </Sheet>
  );
}
